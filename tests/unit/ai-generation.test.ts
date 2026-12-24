import { describe, expect, it } from "vitest";
import { z } from "zod";

import type { AIResponse } from "@/server/ai";
import { AIProviderError } from "@/server/errors";
import {
  extractJson,
  normalizeBriefOutput,
  parseStructuredResponse,
} from "@/server/services/ai-generation";

const TestSchema = z.object({
  ok: z.boolean(),
});

function createResponse(input: {
  text?: string;
  finishReason?: AIResponse["finishReason"];
  rawFinishReason?: string;
  finishMessage?: string;
}): AIResponse {
  return {
    text: input.text ?? "",
    provider: "gemini",
    model: "test-model",
    finishReason: input.finishReason ?? null,
    rawFinishReason: input.rawFinishReason ?? input.finishReason ?? null,
    finishMessage: input.finishMessage ?? null,
    totalTokens: 42,
    outputTokens: 7,
  };
}

describe("parseStructuredResponse", () => {
  it("parses valid structured JSON when the model stops normally", () => {
    const result = parseStructuredResponse(
      createResponse({ text: '{"ok":true}', finishReason: "stop" }),
      TestSchema,
    );

    expect(result.parsed).toEqual({ ok: true });
    expect(result.metadata.finishReason).toBe("stop");
  });

  it("throws a retryable bad_output error for max-token truncation", () => {
    let caught: unknown;
    try {
      parseStructuredResponse(
        createResponse({
          text: '{"ok":',
          finishReason: "length",
          rawFinishReason: "MAX_TOKENS",
          finishMessage: "Output token limit reached.",
        }),
        TestSchema,
      );
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(AIProviderError);
    expect((caught as AIProviderError).kind).toBe("bad_output");
    expect((caught as AIProviderError).code).toBe("INVALID_MODEL_OUTPUT");
    expect((caught as Error).message).toMatch(/finish reason MAX_TOKENS/i);
  });

  it("throws when structured output text is empty", () => {
    expect(() =>
      parseStructuredResponse(
        createResponse({ text: "", finishReason: "stop" }),
        TestSchema,
      ),
    ).toThrow(/empty response/i);
  });
});

describe("extractJson", () => {
  it("recovers JSON wrapped in prose or fences", () => {
    expect(extractJson('Here you go:\n```json\n{"a":1}\n```')).toEqual({
      a: 1,
    });
  });

  it("throws SyntaxError (mapped to INVALID_MODEL_OUTPUT) for non-JSON", () => {
    expect(() => extractJson("not json at all")).toThrow(SyntaxError);
  });
});

describe("normalizeBriefOutput", () => {
  it("trims oversized generated-brief sections to schema limits", () => {
    const claim = (i: number) => ({
      text: `Claim ${i}`,
      confidence: "HIGH" as const,
      evidence: [],
    });
    const question = (i: number) => ({
      text: `Question ${i}`,
      reason: `Reason ${i}`,
      evidence: [],
    });

    const result = normalizeBriefOutput({
      summary: Array.from({ length: 13 }, (_, i) => claim(i)),
      goals: Array.from({ length: 13 }, (_, i) => claim(i)),
      ambiguities: Array.from({ length: 5 }, (_, i) => question(i)),
      followUpQuestions: Array.from({ length: 5 }, (_, i) => question(i)),
    });

    expect(result.summary).toHaveLength(12);
    expect(result.goals).toHaveLength(12);
    expect(result.ambiguities).toHaveLength(4);
    expect(result.followUpQuestions).toHaveLength(4);
  });
});
