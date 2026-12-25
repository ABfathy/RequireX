/**
 * Route-handler wrapper that acts as the API's global exception handler.
 *
 * Next.js has no app-wide error hook for route handlers, so every handler is
 * wrapped with {@link apiRoute}. Thrown errors become a consistent JSON body:
 *
 *   { "error": "<CODE>", "message": "<user-safe text>", "requestId": "<id>" }
 *
 * Internal details are logged with the same requestId so a user-reported id
 * can be matched to the server log line.
 */

import { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";

import { THINKING_HEADER } from "@/lib/thinking";
import { runWithThinking } from "@/server/ai/thinking";
import { BadRequestError, logError, toPublicError } from "@/server/errors";

export type ApiErrorBody = {
  error: string;
  message: string;
  requestId?: string;
};

function newRequestId() {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
}

function retryAfterSeconds(error: unknown) {
  if (error && typeof error === "object" && "retryAfterSeconds" in error) {
    const value = (error as { retryAfterSeconds: unknown }).retryAfterSeconds;
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return null;
}

export function errorResponse(
  scope: string,
  error: unknown,
  fallback?: string,
) {
  const requestId = newRequestId();
  const pub = toPublicError(error, fallback);

  // 4xx are expected (bad input, auth, not found); only log unexpected ones
  // loudly. Still log 4xx at info level for traceability.
  if (pub.status >= 500) {
    logError(scope, error, { requestId, status: pub.status });
  } else {
    console.info({ scope, requestId, status: pub.status, code: pub.code });
  }

  const headers: Record<string, string> = {};
  const retryAfter = retryAfterSeconds(error);
  if (retryAfter !== null) headers["Retry-After"] = String(retryAfter);

  return NextResponse.json<ApiErrorBody>(
    { error: pub.code, message: pub.message, requestId },
    { status: pub.status, headers },
  );
}

export function apiRoute<Ctx = unknown>(
  scope: string,
  handler: (request: NextRequest, context: Ctx) => Promise<Response>,
  options: { fallbackMessage?: string } = {},
) {
  return async (request: Request, context: Ctx): Promise<Response> => {
    try {
      const nextRequest =
        request instanceof NextRequest ? request : new NextRequest(request);
      const thinking = nextRequest.headers.get(THINKING_HEADER) === "on";
      return await runWithThinking(thinking, () =>
        handler(nextRequest, context),
      );
    } catch (error) {
      return errorResponse(scope, error, options.fallbackMessage);
    }
  };
}

/** Parse and validate a JSON body; malformed JSON is a 400, not a 500. */
export async function readJson<T>(request: Request, schema: z.ZodType<T>) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new BadRequestError("Request body must be valid JSON.");
  }
  return schema.parse(raw);
}

/** Build a Server-Sent-Events response from an async event source. */
export function sseResponse<E extends object>(
  scope: string,
  run: (send: (event: E) => void) => Promise<void>,
  onError: (error: unknown) => E | Promise<E>,
) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (event: E) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
          );
        } catch {
          closed = true;
        }
      };
      try {
        await run(send);
      } catch (error) {
        logError(scope, error);
        send(await onError(error));
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // already closed by the client
          }
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
