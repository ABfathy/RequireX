import { afterEach, describe, expect, it, vi } from "vitest";

import type { ServerEnv } from "@/lib/env/server";
import { inferProvider, resolveAIConfig } from "@/server/ai/config";
import {
  OpenAICompatibleProvider,
  toStandardJsonSchema,
} from "@/server/ai/providers/openai-compatible";
import type { StructuredRequest } from "@/server/ai/types";
import { AIProviderError } from "@/server/errors";

const baseEnv = {
  NODE_ENV: "test",
  BRIEF_GENERATION_ASYNC: "0",
} as ServerEnv;

describe("AI config", () => {
  it("infers the provider from available credentials", () => {
    expect(inferProvider({ ...baseEnv, OPENROUTER_API_KEY: "k" })).toBe(
      "openrouter",
    );
    expect(inferProvider({ ...baseEnv, GEMINI_API_KEY: "k" })).toBe("gemini");
    // Existing Vertex deployments keep working with no new variables.
    expect(inferProvider({ ...baseEnv, GOOGLE_CLOUD_PROJECT: "p" })).toBe(
      "vertex",
    );
    expect(inferProvider(baseEnv)).toBeNull();
  });

  it("lets AI_PROVIDER override inference", () => {
    expect(
      inferProvider({
        ...baseEnv,
        AI_PROVIDER: "gemini",
        OPENROUTER_API_KEY: "k",
      }),
    ).toBe("gemini");
  });

  it("applies per-task model overrides", () => {
    const config = resolveAIConfig({
      ...baseEnv,
      OPENROUTER_API_KEY: "k",
      AI_MODEL: "meta/llama:free",
      AI_TRANSCRIPTION_MODEL: "google/gemini-flash",
    });
    expect(config.models.brief).toBe("meta/llama:free");
    expect(config.models.diagram).toBe("meta/llama:free");
    expect(config.models.transcription).toBe("google/gemini-flash");
    expect(config.baseUrl).toBe("https://openrouter.ai/api/v1");
  });

  it("raises a config error naming the missing variable", () => {
    expect(() =>
      resolveAIConfig({ ...baseEnv, AI_PROVIDER: "openrouter" }),
    ).toThrow(/OPENROUTER_API_KEY/);
    try {
      resolveAIConfig(baseEnv);
    } catch (error) {
      expect(error).toBeInstanceOf(AIProviderError);
      expect((error as AIProviderError).kind).toBe("config");
    }
  });
});

describe("toStandardJsonSchema", () => {
  it("lowercases Gemini Type names recursively", () => {
    expect(
      toStandardJsonSchema({
        type: "OBJECT",
        properties: {
          type: { type: "STRING" },
          items: { type: "ARRAY", items: { type: "NUMBER" } },
        },
      }),
    ).toEqual({
      type: "object",
      properties: {
        type: { type: "string" },
        items: { type: "array", items: { type: "number" } },
      },
    });
  });
});

const request: StructuredRequest = {
  task: "brief",
  system: "You are helpful.",
  messages: [{ role: "user", parts: [{ text: "hello" }] }],
  schema: { type: "OBJECT", properties: { ok: { type: "BOOLEAN" } } },
  schemaName: "test",
  temperature: 0,
  maxOutputTokens: 100,
};

function provider(jsonMode: "schema" | "object" | "prompt" = "schema") {
  return new OpenAICompatibleProvider({
    provider: "openrouter",
    models: {
      brief: "m",
      revision: "m",
      finalized: "m",
      transcription: "m",
      diagram: "m",
    },
    timeoutMs: 5_000,
    jsonMode,
    apiKey: "sk-test",
    baseUrl: "https://openrouter.test/api/v1",
  });
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("OpenAICompatibleProvider", () => {
  it("sends json_schema response_format and parses the completion", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        choices: [
          { message: { content: '{"ok":true}' }, finish_reason: "stop" },
        ],
        usage: { total_tokens: 10, completion_tokens: 3 },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await provider().generate(request);

    expect(result).toMatchObject({
      text: '{"ok":true}',
      finishReason: "stop",
      totalTokens: 10,
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://openrouter.test/api/v1/chat/completions");
    const body = JSON.parse(init.body);
    expect(body.response_format.type).toBe("json_schema");
    expect(body.response_format.json_schema.schema.type).toBe("object");
    expect(body.messages[0]).toMatchObject({ role: "system" });
    expect(init.headers.Authorization).toBe("Bearer sk-test");
  });

  it("falls back to prompt-only JSON when response_format is rejected", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          {
            error: {
              message: "response_format is not supported by this model",
            },
          },
          400,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          choices: [{ message: { content: "{}" }, finish_reason: "stop" }],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await provider().generate(request);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const retryBody = JSON.parse(fetchMock.mock.calls[1]![1].body);
    expect(retryBody.response_format).toBeUndefined();
    expect(retryBody.messages[0].content).toContain("JSON Schema");
  });

  it.each([
    [401, "auth"],
    [402, "quota"],
    [429, "rate_limit"],
    [404, "model_unavailable"],
    [503, "model_unavailable"],
  ])("classifies HTTP %i as %s", async (status, kind) => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({ error: { message: "nope" } }, status),
        ),
    );
    await expect(provider("prompt").generate(request)).rejects.toMatchObject({
      kind,
    });
  });

  it("maps image and audio parts to OpenAI content parts", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        choices: [{ message: { content: "{}" }, finish_reason: "stop" }],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await provider().generate({
      ...request,
      messages: [
        {
          role: "user",
          parts: [
            { text: "look" },
            { media: { mimeType: "image/png", data: "AAA" } },
            { media: { mimeType: "audio/mpeg", data: "BBB" } },
          ],
        },
      ],
    });

    const content = JSON.parse(fetchMock.mock.calls[0]![1].body).messages[1]
      .content;
    expect(content[1]).toEqual({
      type: "image_url",
      image_url: { url: "data:image/png;base64,AAA" },
    });
    expect(content[2]).toEqual({
      type: "input_audio",
      input_audio: { data: "BBB", format: "mp3" },
    });
  });

  it("streams SSE deltas, ignoring keep-alive comments, and reports finish", async () => {
    const frames = [
      ": OPENROUTER PROCESSING\n\n",
      'data: {"choices":[{"delta":{"content":"{\\"ok\\""}}]}\n\n',
      'data: {"choices":[{"delta":{"content":":true}"},"finish_reason":"stop"}]}\n',
      "\ndata: [DONE]\n\n",
    ];
    const stream = new ReadableStream({
      start(controller) {
        const encoder = new TextEncoder();
        for (const frame of frames) controller.enqueue(encoder.encode(frame));
        controller.close();
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(stream, { status: 200 })),
    );

    const gen = provider().stream(request);
    let text = "";
    let result = await gen.next();
    while (!result.done) {
      text += result.value;
      result = await gen.next();
    }

    expect(text).toBe('{"ok":true}');
    expect(result.value.finishReason).toBe("stop");
  });

  it("surfaces mid-stream provider errors", async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            'data: {"error":{"code":429,"message":"Rate limit exceeded"}}\n\n',
          ),
        );
        controller.close();
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(stream, { status: 200 })),
    );

    const gen = provider().stream(request);
    await expect(gen.next()).rejects.toMatchObject({ kind: "rate_limit" });
  });
});
