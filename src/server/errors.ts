/**
 * Application error model.
 *
 * Every error that can reach a client is turned into a {@link PublicError}: a
 * stable machine-readable `code`, an HTTP `status`, and a `message` that is
 * safe to show to an end user. Raw provider/database/stack messages never leave
 * the server — they are logged instead.
 */

import { ZodError } from "zod";

export type PublicError = {
  code: string;
  message: string;
  status: number;
};

type AppErrorOptions = {
  status?: number;
  cause?: unknown;
  /**
   * Whether `message` is safe to show to users. Defaults to true for 4xx and
   * false for 5xx (5xx messages are often internal; a generic or code-mapped
   * message is shown instead).
   */
  expose?: boolean;
  /** Extra context for server logs only. Never serialized to clients. */
  details?: Record<string, unknown>;
};

export class AppError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: Record<string, unknown>;
  readonly expose: boolean;

  constructor(code: string, message: string, options: AppErrorOptions = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = "AppError";
    this.code = code;
    this.status = options.status ?? 500;
    this.details = options.details;
    this.expose = options.expose ?? this.status < 500;
  }
}

export class NotFoundError extends AppError {
  constructor(resource = "Resource", code = "NOT_FOUND") {
    super(code, `${resource} not found.`, { status: 404 });
    this.name = "NotFoundError";
  }
}

export class BadRequestError extends AppError {
  constructor(message = "Invalid request.", code = "INVALID_REQUEST") {
    super(code, message, { status: 400 });
    this.name = "BadRequestError";
  }
}

export class ConflictError extends AppError {
  constructor(message: string, code = "CONFLICT") {
    super(code, message, { status: 409 });
    this.name = "ConflictError";
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/**
 * Errors raised by AI providers, already classified so we can tell the user
 * something actionable ("rate limited, retry") without leaking provider text.
 */
export type AIErrorKind =
  | "config"
  | "auth"
  | "rate_limit"
  | "quota"
  | "model_unavailable"
  | "unsupported_input"
  | "timeout"
  | "bad_output"
  | "upstream";

const AI_ERROR_PUBLIC: Record<AIErrorKind, PublicError> = {
  config: {
    code: "AI_NOT_CONFIGURED",
    status: 503,
    message:
      "The AI provider is not configured on this server. Check the AI_* settings in your environment.",
  },
  auth: {
    code: "AI_AUTH_FAILED",
    status: 502,
    message:
      "The AI provider rejected this server's credentials. Check the configured API key.",
  },
  rate_limit: {
    code: "AI_RATE_LIMITED",
    status: 429,
    message:
      "The AI provider is rate-limiting requests right now. Wait a few seconds and try again.",
  },
  quota: {
    code: "AI_QUOTA_EXCEEDED",
    status: 429,
    message:
      "The AI provider quota for this server is used up. Try again later or switch models.",
  },
  model_unavailable: {
    code: "AI_MODEL_UNAVAILABLE",
    status: 502,
    message:
      "The configured AI model is unavailable. Try again later or configure a different model.",
  },
  unsupported_input: {
    code: "AI_UNSUPPORTED_INPUT",
    status: 422,
    message:
      "The configured AI model can't process this kind of source (audio or image). Configure a multimodal model or remove the source.",
  },
  timeout: {
    code: "AI_TIMEOUT",
    status: 504,
    message: "The AI provider took too long to respond. Please try again.",
  },
  bad_output: {
    code: "INVALID_MODEL_OUTPUT",
    status: 502,
    message:
      "The AI returned an incomplete or malformed response. Please try again.",
  },
  upstream: {
    code: "AI_REQUEST_FAILED",
    status: 502,
    message: "The AI provider request failed. Please try again.",
  },
};

export class AIProviderError extends AppError {
  readonly kind: AIErrorKind;
  readonly provider: string;

  constructor(
    kind: AIErrorKind,
    provider: string,
    internalMessage: string,
    options: { cause?: unknown; httpStatus?: number } = {},
  ) {
    const pub = AI_ERROR_PUBLIC[kind];
    super(pub.code, internalMessage, {
      status: pub.status,
      expose: false,
      cause: options.cause,
      details: { provider, httpStatus: options.httpStatus ?? null },
    });
    this.name = "AIProviderError";
    this.kind = kind;
    this.provider = provider;
  }

  get publicMessage() {
    return AI_ERROR_PUBLIC[this.kind].message;
  }
}

export function aiErrorPublic(kind: AIErrorKind): PublicError {
  return AI_ERROR_PUBLIC[kind];
}

/** Error-code → safe message for codes produced by legacy domain errors. */
const KNOWN_CODE_MESSAGES: Record<string, string> = {
  INVALID_MODEL_OUTPUT: AI_ERROR_PUBLIC.bad_output.message,
  VERTEX_CALL_FAILED: AI_ERROR_PUBLIC.upstream.message,
  VERTEX_CONFIG_MISSING: AI_ERROR_PUBLIC.config.message,
  AI_REQUEST_FAILED: AI_ERROR_PUBLIC.upstream.message,
  PIPELINE_FAILED: "Brief generation failed. Please try again.",
  GENERATION_STREAM_FAILED: "Brief generation failed. Please try again.",
  AI_NOT_CONFIGURED: AI_ERROR_PUBLIC.config.message,
  FINALIZED_MODEL_FAILED:
    "Finalized document generation failed. Please try again.",
};

/**
 * Codes whose authored messages are already user-safe; anything else that is
 * not an AppError falls back to a generic message.
 */
export function safeMessageForCode(code: string, fallback: string) {
  return KNOWN_CODE_MESSAGES[code] ?? fallback;
}

type DomainErrorShape = {
  code?: unknown;
  publicCode?: unknown;
  status?: unknown;
  userMessage?: unknown;
  publicMessage?: unknown;
  message?: unknown;
};

function hasStatus(error: unknown): error is Error & DomainErrorShape {
  return (
    error instanceof Error &&
    typeof (error as DomainErrorShape).status === "number"
  );
}

function isPrismaNotFound(error: unknown) {
  return (
    !!error &&
    typeof error === "object" &&
    (error as { code?: unknown }).code === "P2025"
  );
}

/**
 * Convert any thrown value into something safe to send to a client.
 *
 * Rules:
 * - AppError / AIProviderError: use their code/status and public message.
 * - Domain errors that carry a numeric `status` and a `code` (the existing
 *   *Error classes in services) are trusted: their messages are authored.
 *   5xx domain errors still get their message replaced unless explicitly safe.
 * - Zod errors → 400 with a generic message.
 * - Everything else → 500 with the fallback message.
 */
export function toPublicError(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): PublicError {
  if (error instanceof AIProviderError) {
    return {
      code: error.code,
      status: error.status,
      message: error.publicMessage,
    };
  }

  if (error instanceof AppError) {
    return {
      code: error.code,
      status: error.status,
      message: error.expose
        ? error.message
        : safeMessageForCode(error.code, fallback),
    };
  }

  if (error instanceof ZodError) {
    const issue = error.issues[0];
    const field = issue?.path.length ? issue.path.join(".") : null;
    return {
      code: "INVALID_REQUEST",
      status: 400,
      message: issue
        ? `Invalid ${field ? `"${field}"` : "request"}: ${issue.message}`
        : "The request was invalid. Check the submitted fields.",
    };
  }

  if (isPrismaNotFound(error)) {
    return { code: "NOT_FOUND", status: 404, message: "Resource not found." };
  }

  if (hasStatus(error)) {
    const status = error.status as number;
    const code =
      typeof error.publicCode === "string"
        ? error.publicCode
        : typeof error.code === "string"
          ? error.code
          : "ERROR";
    const authored =
      typeof error.userMessage === "string"
        ? error.userMessage
        : typeof error.publicMessage === "string"
          ? error.publicMessage
          : error.message;

    if (status < 500) {
      return { code, status, message: authored };
    }

    return {
      code,
      status,
      message:
        typeof error.userMessage === "string"
          ? error.userMessage
          : safeMessageForCode(code, fallback),
    };
  }

  return { code: "INTERNAL_ERROR", status: 500, message: fallback };
}

/** Shape of an `error` event on the app's SSE streams. */
export function toStreamError(
  error: unknown,
  fallback?: string,
): { type: "error"; code: string; message: string } {
  const pub = toPublicError(error, fallback);
  return { type: "error", code: pub.code, message: pub.message };
}

/** Structured server-side log for an error; includes internal details. */
export function logError(
  scope: string,
  error: unknown,
  extra: Record<string, unknown> = {},
) {
  const base: Record<string, unknown> = { scope, ...extra };

  if (error instanceof Error) {
    base.errorName = error.name;
    base.errorMessage = error.message;
    if (error instanceof AppError) {
      base.code = error.code;
      if (error.details) base.details = error.details;
    } else if (typeof (error as DomainErrorShape).code === "string") {
      base.code = (error as DomainErrorShape).code;
    }
    if (process.env.NODE_ENV !== "production" && error.stack) {
      base.stack = error.stack.split("\n").slice(0, 6).join("\n");
    }
    if (error.cause instanceof Error) {
      base.cause = `${error.cause.name}: ${error.cause.message}`;
    }
  } else {
    base.error = error;
  }

  console.error(base);
}
