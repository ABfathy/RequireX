import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { THINKING_HEADER } from "@/lib/thinking";
import { thinkingRequested, withThinkingFallback } from "@/server/ai/thinking";
import type {
  AIProvider,
  FinishInfo,
  StructuredRequest,
} from "@/server/ai/types";
import { apiRoute, sseResponse } from "@/server/http/route";

const request: StructuredRequest = {
  task: "diagram",
  system: "s",
  messages: [{ role: "user", parts: [{ text: "hi" }] }],
  schema: {},
  schemaName: "test",
  temperature: 0,
  maxOutputTokens: 100,
};

const finish: FinishInfo = {
  finishReason: "stop",
  rawFinishReason: "stop",
  finishMessage: null,
  totalTokens: null,
  outputTokens: null,
};

/** A model that spends everything on thinking unless it is turned off. */
function overthinker() {
  const thinking: StructuredRequest["thinking"][] = [];
  const answerFor = (sent: StructuredRequest) => {
    thinking.push(sent.thinking);
    return sent.thinking ? "" : "answer";
  };
  const provider: AIProvider = {
    name: "openrouter",
    modelFor: () => "m",
    generate: async (sent) => ({
      text: answerFor(sent),
      provider: "openrouter",
      model: "m",
      ...finish,
    }),
    async *stream(sent) {
      const text = answerFor(sent);
      if (text) yield text;
      return text ? finish : { ...finish, finishReason: "length" };
    },
  };
  return { thinking, provider: withThinkingFallback(provider) };
}

async function readStream(stream: AsyncGenerator<string, FinishInfo>) {
  let text = "";
  let result = await stream.next();
  while (!result.done) {
    text += result.value;
    result = await stream.next();
  }
  return { text, finishReason: result.value.finishReason };
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("requested thinking", () => {
  const send = (
    handler: Parameters<typeof apiRoute>[1],
    headers: Record<string, string> = {},
  ) =>
    apiRoute("test", handler)(
      new NextRequest("http://localhost/api/test", { headers }),
      { params: Promise.resolve({}) },
    );

  it("comes from the request header and defaults to off", async () => {
    const handler = async () => Response.json(thinkingRequested());

    const picked = await send(handler, { [THINKING_HEADER]: "on" });
    const missing = await send(handler);

    expect(await picked.json()).toBe(true);
    expect(await missing.json()).toBe(false);
  });

  it("still applies while the response streams", async () => {
    const response = await send(
      async () =>
        sseResponse(
          "test",
          async (emit) => {
            await new Promise((resolve) => setTimeout(resolve, 5));
            emit({ thinking: String(thinkingRequested()) });
          },
          () => ({ thinking: "error" }),
        ),
      { [THINKING_HEADER]: "on" },
    );

    expect(await response.text()).toContain('"thinking":"true"');
  });
});

describe("withThinkingFallback", () => {
  it("asks again without thinking when there is no answer", async () => {
    const { thinking, provider } = overthinker();

    const response = await provider.generate({ ...request, thinking: true });

    expect(response.text).toBe("answer");
    expect(thinking).toEqual([true, false]);
  });

  it("does the same for streams", async () => {
    const { thinking, provider } = overthinker();

    const result = await readStream(
      provider.stream({ ...request, thinking: true }),
    );

    expect(result).toEqual({ text: "answer", finishReason: "stop" });
    expect(thinking).toEqual([true, false]);
  });

  it("does not repeat a request that wasn't thinking", async () => {
    const generate = vi.fn().mockResolvedValue({ text: "", ...finish });
    const provider = withThinkingFallback({
      name: "openrouter",
      modelFor: () => "m",
      generate,
      stream: vi.fn(),
    });

    await provider.generate(request);

    expect(generate).toHaveBeenCalledTimes(1);
  });
});
