import { afterEach, describe, expect, it, vi } from "vitest";

import type { ServerEnv } from "@/lib/env/server";
import {
  type AIConfig,
  inferProvider,
  resolveAIConfig,
} from "@/server/ai/config";
import { GoogleProvider } from "@/server/ai/providers/google";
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

function provider(
  jsonMode: "schema" | "object" | "prompt" = "schema",
  overrides: Partial<AIConfig> = {},
) {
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
    ...overrides,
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
    ["openrouter", false, { reasoning: { enabled: false } }, 100],
    ["openrouter", true, { reasoning: { max_tokens: 2_048 } }, 2_148],
    ["openai-compatible", false, {}, 100],
    ["openai-compatible", true, { reasoning_effort: "low" }, 2_148],
  ] as const)(
    "%s with thinking=%s sends %o",
    async (name, thinking, expected, maxTokens) => {
      const fetchMock = vi.fn().mockResolvedValue(
        jsonResponse({
          choices: [{ message: { content: "{}" }, finish_reason: "stop" }],
        }),
      );
      vi.stubGlobal("fetch", fetchMock);

      await provider("schema", { provider: name }).generate({
        ...request,
        thinking,
      });

      const { reasoning, reasoning_effort, max_tokens } = JSON.parse(
        fetchMock.mock.calls[0]![1].body,
      );
      expect({ reasoning, reasoning_effort }).toEqual(expected);
      expect(max_tokens).toBe(maxTokens);
    },
  );

  it("answers without thinking when the model can't think", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { message: '"llama3.1" does not support thinking' } },
          400,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          choices: [{ message: { content: "{}" }, finish_reason: "stop" }],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await provider("schema", { provider: "openai-compatible" }).generate({
      ...request,
      thinking: true,
    });

    const retryBody = JSON.parse(fetchMock.mock.calls[1]![1].body);
    expect(retryBody.reasoning_effort).toBeUndefined();
    expect(retryBody.max_tokens).toBe(100);
  });

  it("limits thinking when the model can't turn it off", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          {
            error: {
              message:
                "Reasoning is mandatory for this endpoint and cannot be disabled.",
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

    await expect(provider().generate(request)).resolves.toMatchObject({
      text: "{}",
    });

    const retryBody = JSON.parse(fetchMock.mock.calls[1]![1].body);
    expect(retryBody.reasoning).toEqual({ max_tokens: 2_048 });
    expect(retryBody.max_tokens).toBe(2_148);
    expect(retryBody.response_format.type).toBe("json_schema");
  });

  it("relaxes both options when the model rejects each in turn", async () => {
    const reject = (message: string) =>
      jsonResponse({ error: { message } }, 400);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reject("response_format is not supported"))
      .mockResolvedValueOnce(
        reject("Reasoning is mandatory for this endpoint."),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          choices: [{ message: { content: "{}" }, finish_reason: "stop" }],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await provider().generate(request);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const lastBody = JSON.parse(fetchMock.mock.calls[2]![1].body);
    expect(lastBody.response_format).toBeUndefined();
    expect(lastBody.reasoning).toEqual({ max_tokens: 2_048 });
  });

  it("does not retry an unrelated 400 that mentions reasoning", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async () =>
        jsonResponse(
          { error: { message: "Invalid model ID: example/reasoning-typo" } },
          400,
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(provider().generate(request)).rejects.toThrow(
      /Invalid model ID/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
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

describe("GoogleProvider", () => {
  function google(model: string) {
    return new GoogleProvider({
      provider: "gemini",
      models: {
        brief: model,
        revision: model,
        finalized: model,
        transcription: model,
        diagram: model,
      },
      timeoutMs: 5_000,
      jsonMode: "schema",
      apiKey: "test",
    });
  }
  const answer = () =>
    jsonResponse({
      candidates: [
        { content: { parts: [{ text: "{}" }] }, finishReason: "STOP" },
      ],
    });

  it.each([
    ["gemini-2.5-flash", false, { thinkingBudget: 0 }, 100],
    ["gemini-2.5-flash", true, { thinkingBudget: 2_048 }, 2_148],
    ["gemini-2.5-pro", false, { thinkingBudget: 2_048 }, 2_148],
    ["gemini-3-flash", false, { thinkingLevel: "LOW" }, 2_148],
    ["gemini-3-flash", true, { thinkingLevel: "LOW" }, 2_148],
  ] as const)(
    "%s with thinking=%s sends thinking config %o",
    async (model, thinking, expected, maxTokens) => {
      const fetchMock = vi.fn().mockResolvedValue(answer());
      vi.stubGlobal("fetch", fetchMock);

      await google(model).generate({ ...request, thinking });

      const { generationConfig } = JSON.parse(fetchMock.mock.calls[0]![1].body);
      expect(generationConfig.thinkingConfig).toEqual(expected);
      expect(generationConfig.maxOutputTokens).toBe(maxTokens);
    },
  );

  it("drops a thinking setting the model rejects", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          {
            error: {
              code: 400,
              message: "Thinking level is not supported for this model.",
              status: "INVALID_ARGUMENT",
            },
          },
          400,
        ),
      )
      .mockResolvedValueOnce(answer());
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      google("gemini-2.0-flash").generate({ ...request, thinking: true }),
    ).resolves.toMatchObject({ text: "{}" });

    const { generationConfig } = JSON.parse(fetchMock.mock.calls[1]![1].body);
    expect(generationConfig.thinkingConfig).toBeUndefined();
    expect(generationConfig.maxOutputTokens).toBe(100);
  });
});
