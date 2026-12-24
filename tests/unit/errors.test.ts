import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  AIProviderError,
  AppError,
  NotFoundError,
  toPublicError,
  toStreamError,
} from "@/server/errors";
import { errorResponse } from "@/server/http/route";

describe("toPublicError", () => {
  it("passes through 4xx AppError messages", () => {
    expect(
      toPublicError(new NotFoundError("Session", "SESSION_NOT_FOUND")),
    ).toEqual({
      code: "SESSION_NOT_FOUND",
      status: 404,
      message: "Session not found.",
    });
  });

  it("hides internal 5xx messages unless marked exposable", () => {
    const hidden = toPublicError(
      new AppError("DB_EXPLODED", "connection to 10.0.0.5 refused"),
      "Fallback.",
    );
    expect(hidden.message).toBe("Fallback.");

    const exposed = toPublicError(
      new AppError("FILE_DOWNLOAD_FAILED", "Try again.", {
        status: 502,
        expose: true,
      }),
    );
    expect(exposed.message).toBe("Try again.");
  });

  it("maps AI errors to actionable messages without provider text", () => {
    const pub = toPublicError(
      new AIProviderError("auth", "gemini", "API key not valid: AIza-secret"),
    );
    expect(pub).toMatchObject({ code: "AI_AUTH_FAILED", status: 502 });
    expect(pub.message).not.toContain("AIza");
  });

  it("summarizes the first Zod issue", () => {
    const result = z
      .object({ body: z.string().min(1) })
      .safeParse({ body: "" });
    const pub = toPublicError(result.error);
    expect(pub.status).toBe(400);
    expect(pub.message).toContain('"body"');
  });

  it("never leaks unknown errors", () => {
    expect(toPublicError(new Error("ECONNRESET at pg.js:42"), "Nope.")).toEqual(
      {
        code: "INTERNAL_ERROR",
        status: 500,
        message: "Nope.",
      },
    );
  });

  it("prefers a domain error's publicCode and userMessage", () => {
    const domain = Object.assign(new Error("internal detail"), {
      code: "INVALID_JSON",
      publicCode: "DIAGRAM_JSON_INVALID",
      status: 502,
      userMessage: "The AI returned a malformed diagram response.",
    });
    expect(toPublicError(domain)).toEqual({
      code: "DIAGRAM_JSON_INVALID",
      status: 502,
      message: "The AI returned a malformed diagram response.",
    });
  });
});

describe("toStreamError / errorResponse", () => {
  it("builds SSE error events", () => {
    expect(
      toStreamError(new AIProviderError("rate_limit", "openrouter", "x")),
    ).toMatchObject({ type: "error", code: "AI_RATE_LIMITED" });
  });

  it("sets Retry-After for rate-limit errors and includes a requestId", async () => {
    const error = Object.assign(new Error("slow down"), {
      status: 429,
      code: "RATE_LIMITED",
      retryAfterSeconds: 30,
    });
    const response = errorResponse("test", error);
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("30");
    const body = (await response.json()) as Record<string, string>;
    expect(body).toMatchObject({ error: "RATE_LIMITED", message: "slow down" });
    expect(body.requestId).toMatch(/^[0-9a-f]{12}$/);
  });
});
