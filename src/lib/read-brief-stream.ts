import type { DocLineData } from "@/components/editor/doc-view";
import { StreamingBriefParser } from "@/lib/streaming-brief-parser";

type DocumentType = "GENERATED_BRIEF" | "FINALIZED_DOCUMENT";

type SseEvent =
  | { type: "start"; jobId?: string }
  | { type: "token"; text: string }
  | {
      type: "complete";
      snapshotId: string;
      version: number;
      documentType?: DocumentType;
    }
  | { type: "error"; code: string; message: string };

export type BriefStreamResult = {
  snapshotId: string;
  version: number;
  documentType?: DocumentType;
};

/**
 * Read a generation SSE stream, reporting the document lines parsed so far.
 *
 * Each network chunk is parsed as soon as it arrives and rendering is capped
 * at one update per animation frame, so the UI never lags behind the model.
 */
export async function readBriefStream(
  body: ReadableStream<Uint8Array>,
  onLines: (lines: DocLineData[]) => void,
  onJobId?: (jobId: string) => void,
): Promise<BriefStreamResult> {
  const parser = new StreamingBriefParser();
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let result: BriefStreamResult | null = null;
  let frame: number | null = null;

  const render = () => {
    frame = null;
    const lines = parser.getSnapshot();
    if (lines.length > 0) onLines(lines);
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const parts = buf.split("\n\n");
      buf = parts.pop() ?? "";
      for (const part of parts) {
        if (!part.startsWith("data: ")) continue;
        let evt: SseEvent;
        try {
          evt = JSON.parse(part.slice(6)) as SseEvent;
        } catch {
          continue; // ignore malformed/partial frames
        }
        if (evt.type === "start") {
          if (evt.jobId) onJobId?.(evt.jobId);
        } else if (evt.type === "token") {
          parser.feed(evt.text);
          frame ??= requestAnimationFrame(render);
        } else if (evt.type === "complete") {
          result = {
            snapshotId: evt.snapshotId,
            version: evt.version,
            documentType: evt.documentType,
          };
        } else if (evt.type === "error") {
          throw new Error(evt.message);
        }
      }
    }
  } finally {
    // A late frame would bring the streaming view back after the caller has
    // cleared it.
    if (frame !== null) cancelAnimationFrame(frame);
  }

  // Frames are paused in background tabs, so always finish with a render.
  render();

  if (!result) {
    throw new Error(
      "The connection closed before generation finished. Please try again.",
    );
  }
  return result;
}
