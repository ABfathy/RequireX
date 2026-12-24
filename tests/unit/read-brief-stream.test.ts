import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DocLineData } from "@/components/editor/doc-view";
import { readBriefStream } from "@/lib/read-brief-stream";

const encoder = new TextEncoder();
const frame = (event: object) => `data: ${JSON.stringify(event)}\n\n`;

function streamOf(...chunks: string[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

const bodyText = (lines: DocLineData[]) =>
  lines.filter((line) => line.type === "body").map((line) => line.text);

let pending: Map<number, () => void>;

beforeEach(() => {
  let id = 0;
  pending = new Map();
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => {
    pending.set((id += 1), callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (handle: number) => {
    pending.delete(handle);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("readBriefStream", () => {
  it("drains a long document without waiting on timers or frames", async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
    const text = "x".repeat(20_000);
    const onLines = vi.fn();
    const onJobId = vi.fn();

    const result = await readBriefStream(
      streamOf(
        frame({ type: "start", jobId: "job-1" }),
        frame({ type: "token", text: `{"summary":[{"text":"${text}` }),
        frame({ type: "token", text: '"}]}' }),
        frame({ type: "complete", snapshotId: "snap-1", version: 3 }),
      ),
      onLines,
      onJobId,
    );

    expect(result).toMatchObject({ snapshotId: "snap-1", version: 3 });
    expect(onJobId).toHaveBeenCalledWith("job-1");
    // One final render: the many chunks shared a single pending frame.
    expect(onLines).toHaveBeenCalledTimes(1);
    expect(bodyText(onLines.mock.calls[0]![0])).toEqual([text]);
    expect(pending.size).toBe(0);
    expect(setTimeoutSpy).not.toHaveBeenCalled();
    setTimeoutSpy.mockRestore();
  });

  it("renders partial text on the next frame", async () => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const onLines = vi.fn();
    const done = readBriefStream(
      new ReadableStream({ start: (c) => void (controller = c) }),
      onLines,
    );

    const event = frame({ type: "token", text: '{"goals":[{"text":"Half a' });
    // Split mid-event to prove frames are reassembled.
    controller.enqueue(encoder.encode(event.slice(0, 20)));
    controller.enqueue(encoder.encode(event.slice(20)));
    await vi.waitFor(() => expect(pending.size).toBe(1));
    for (const callback of pending.values()) callback();

    expect(bodyText(onLines.mock.calls[0]![0])).toEqual(["Half a"]);

    controller.enqueue(
      encoder.encode(
        frame({ type: "complete", snapshotId: "snap-1", version: 1 }),
      ),
    );
    controller.close();
    await done;
  });

  it("cancels the pending frame when the server reports an error", async () => {
    const onLines = vi.fn();
    await expect(
      readBriefStream(
        streamOf(
          frame({ type: "token", text: '{"goals":[{"text":"Half' }),
          frame({ type: "error", code: "X", message: "Rate limited." }),
        ),
        onLines,
      ),
    ).rejects.toThrow("Rate limited.");
    expect(pending.size).toBe(0);
    expect(onLines).not.toHaveBeenCalled();
  });

  it("fails when the connection closes before completion", async () => {
    await expect(readBriefStream(streamOf(), vi.fn())).rejects.toThrow(
      /connection closed/,
    );
  });
});
