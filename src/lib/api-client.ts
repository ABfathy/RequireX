/**
 * Client-side helpers for calling the app's API routes.
 *
 * API errors have the shape { error: CODE, message, requestId } (see
 * src/server/http/route.ts). These helpers turn any failed response —
 * including non-JSON bodies, network failures, and older `{ error: "text" }`
 * responses — into an {@link ApiError} with a message fit for the UI.
 */

export class ApiError extends Error {
  readonly name = "ApiError";

  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly requestId?: string,
  ) {
    super(message);
  }
}

const STATUS_MESSAGES: Record<number, string> = {
  401: "Your session has expired. Sign in again to continue.",
  403: "You don't have access to this.",
  404: "That item no longer exists. Refresh the page and try again.",
  413: "That file is too large.",
  429: "Too many requests. Wait a moment and try again.",
  502: "An upstream service failed. Please try again.",
  503: "The service is temporarily unavailable. Please try again shortly.",
  504: "The request timed out. Please try again.",
};

const CODE_LIKE = /^[A-Z][A-Z0-9_]+$/;

type ErrorBody = { error?: unknown; message?: unknown; requestId?: unknown };

function messageFromBody(body: ErrorBody | null): string | null {
  if (!body) return null;
  if (typeof body.message === "string" && body.message.trim()) {
    return body.message;
  }
  // Legacy shape: { error: "Human readable text" }
  if (
    typeof body.error === "string" &&
    body.error.trim() &&
    !CODE_LIKE.test(body.error)
  ) {
    return body.error;
  }
  return null;
}

/** Build an ApiError from a non-OK response. Never throws. */
export async function readApiError(
  response: Response,
  fallback = "Something went wrong. Please try again.",
): Promise<ApiError> {
  let body: ErrorBody | null = null;
  try {
    body = (await response.clone().json()) as ErrorBody;
  } catch {
    body = null;
  }

  const message =
    messageFromBody(body) ??
    (response.status >= 500 ? fallback : STATUS_MESSAGES[response.status]) ??
    fallback;
  const code =
    typeof body?.error === "string" && CODE_LIKE.test(body.error)
      ? body.error
      : `HTTP_${response.status}`;
  const requestId =
    typeof body?.requestId === "string" ? body.requestId : undefined;

  return new ApiError(message, response.status, code, requestId);
}

export const NETWORK_ERROR_MESSAGE =
  "Can't reach the server. Check your connection and try again.";

/**
 * fetch() wrapper: resolves the Response when OK, throws ApiError otherwise
 * (including on network failure).
 */
export async function apiFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
  fallback?: string,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(input, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      throw error;
    throw new ApiError(NETWORK_ERROR_MESSAGE, 0, "NETWORK_ERROR");
  }
  if (!response.ok) throw await readApiError(response, fallback);
  return response;
}

/** apiFetch + JSON body. */
export async function apiJson<T>(
  input: RequestInfo | URL,
  init?: RequestInit,
  fallback?: string,
): Promise<T> {
  const response = await apiFetch(input, init, fallback);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** JSON request init helper. */
export function jsonBody(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

/** Best message to show for any caught error. */
export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.name === "AbortError") return fallback;
  if (error instanceof TypeError) return NETWORK_ERROR_MESSAGE;
  if (error instanceof Error && error.message && error.message.length < 300) {
    return error.message;
  }
  return fallback;
}
