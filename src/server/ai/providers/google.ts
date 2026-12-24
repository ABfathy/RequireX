import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  FinishReason as GoogleFinishReason,
  type GenerateContentResponse,
  GoogleGenAI,
} from "@google/genai";

import { serverEnv } from "@/lib/env/server";
import { type AIErrorKind, AIProviderError } from "@/server/errors";

import type { AIConfig } from "../config";
import type {
  AIMessage,
  AIProvider,
  AIResponse,
  AITask,
  FinishInfo,
  FinishReason,
  StructuredRequest,
} from "../types";

const TEMP_CREDENTIALS_PATH = join(
  tmpdir(),
  "requirex-google-service-account.json",
);

/**
 * Vertex auth: prefer a credentials file path in dev; on hosts like Vercel
 * where only env vars exist, materialize GOOGLE_SERVICE_ACCOUNT_JSON to a temp
 * file so Google's ADC can pick it up.
 */
function ensureVertexCredentials() {
  // Same precedence as before the provider refactor: in development a local
  // credentials path wins; in production the inline JSON wins.
  const preferPath =
    serverEnv.NODE_ENV !== "production" &&
    Boolean(serverEnv.GOOGLE_APPLICATION_CREDENTIALS);

  if (serverEnv.GOOGLE_SERVICE_ACCOUNT_JSON && !preferPath) {
    try {
      const parsed = JSON.parse(
        serverEnv.GOOGLE_SERVICE_ACCOUNT_JSON,
      ) as unknown;
      writeFileSync(TEMP_CREDENTIALS_PATH, JSON.stringify(parsed), {
        encoding: "utf8",
        mode: 0o600,
      });
      process.env.GOOGLE_APPLICATION_CREDENTIALS = TEMP_CREDENTIALS_PATH;
      return;
    } catch (error) {
      throw new AIProviderError(
        "config",
        "vertex",
        "GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON.",
        { cause: error },
      );
    }
  }

  if (serverEnv.GOOGLE_APPLICATION_CREDENTIALS) {
    process.env.GOOGLE_APPLICATION_CREDENTIALS =
      serverEnv.GOOGLE_APPLICATION_CREDENTIALS;
  }
}

function mapFinishReason(
  reason: string | null | undefined,
): FinishReason | null {
  if (!reason || reason === GoogleFinishReason.FINISH_REASON_UNSPECIFIED) {
    return null;
  }
  if (reason === GoogleFinishReason.STOP) return "stop";
  if (reason === GoogleFinishReason.MAX_TOKENS) return "length";
  if (
    reason === GoogleFinishReason.SAFETY ||
    reason === GoogleFinishReason.PROHIBITED_CONTENT ||
    reason === GoogleFinishReason.BLOCKLIST ||
    reason === GoogleFinishReason.SPII ||
    reason === GoogleFinishReason.RECITATION
  ) {
    return "safety";
  }
  return "other";
}

function finishInfo(response: GenerateContentResponse | null): FinishInfo {
  const candidate = response?.candidates?.[0];
  const raw = candidate?.finishReason ?? null;
  return {
    finishReason: mapFinishReason(raw),
    rawFinishReason: raw,
    finishMessage: candidate?.finishMessage ?? null,
    totalTokens: response?.usageMetadata?.totalTokenCount ?? null,
    outputTokens: response?.usageMetadata?.candidatesTokenCount ?? null,
  };
}

function toContents(messages: AIMessage[]) {
  return messages.map((message) => ({
    role: message.role,
    parts: message.parts.map((part) =>
      "text" in part
        ? { text: part.text }
        : {
            inlineData: {
              mimeType: part.media.mimeType,
              data: part.media.data,
            },
          },
    ),
  }));
}

function classifyGoogleError(
  error: unknown,
  provider: "gemini" | "vertex",
): AIProviderError {
  if (error instanceof AIProviderError) return error;

  const status =
    error && typeof error === "object" && "status" in error
      ? Number((error as { status: unknown }).status)
      : undefined;
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();

  let kind: AIErrorKind = "upstream";
  if (
    error instanceof Error &&
    (error.name === "AbortError" || error.name === "TimeoutError")
  ) {
    kind = "timeout";
  } else if (
    status === 401 ||
    status === 403 ||
    lower.includes("api key not valid") ||
    lower.includes("permission_denied") ||
    lower.includes("could not load the default credentials")
  ) {
    kind = "auth";
  } else if (status === 429 || lower.includes("resource_exhausted")) {
    kind =
      lower.includes("quota") && !lower.includes("per minute")
        ? "quota"
        : "rate_limit";
  } else if (
    status === 404 ||
    lower.includes("not found for api version") ||
    lower.includes("is not found")
  ) {
    kind = "model_unavailable";
  } else if (
    status === 503 ||
    lower.includes("overloaded") ||
    lower.includes("unavailable")
  ) {
    kind = "model_unavailable";
  } else if (status === 504 || lower.includes("deadline")) {
    kind = "timeout";
  } else if (
    status === 400 &&
    (lower.includes("mime") ||
      lower.includes("unsupported") ||
      lower.includes("audio") ||
      lower.includes("image"))
  ) {
    kind = "unsupported_input";
  }

  return new AIProviderError(kind, provider, message, {
    cause: error,
    httpStatus: Number.isFinite(status) ? status : undefined,
  });
}

export class GoogleProvider implements AIProvider {
  readonly name: "gemini" | "vertex";
  private readonly client: GoogleGenAI;

  constructor(private readonly config: AIConfig) {
    this.name = config.provider === "vertex" ? "vertex" : "gemini";
    const httpOptions = { timeout: config.timeoutMs };

    if (this.name === "vertex") {
      ensureVertexCredentials();
      this.client = new GoogleGenAI({
        vertexai: true,
        project: config.vertex!.project,
        location: config.vertex!.location,
        httpOptions,
      });
    } else {
      this.client = new GoogleGenAI({ apiKey: config.apiKey!, httpOptions });
    }
  }

  modelFor(task: AITask) {
    return this.config.models[task];
  }

  private params(request: StructuredRequest) {
    const model = this.modelFor(request.task);
    // Only the 2.5 Flash models support a zero budget; 2.5 Pro and Gemini 3
    // can fail with a 400.
    const disableThinking =
      !this.config.reasoning && model.startsWith("gemini-2.5-flash");
    return {
      model,
      contents: toContents(request.messages),
      config: {
        systemInstruction: request.system,
        temperature: request.temperature,
        maxOutputTokens: request.maxOutputTokens,
        responseMimeType: "application/json",
        responseJsonSchema: request.schema,
        ...(disableThinking ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
      },
    };
  }

  async generate(request: StructuredRequest): Promise<AIResponse> {
    const params = this.params(request);
    let response: GenerateContentResponse;
    try {
      response = await this.client.models.generateContent(params);
    } catch (error) {
      throw classifyGoogleError(error, this.name);
    }
    return {
      text: response.text ?? "",
      provider: this.name,
      model: params.model,
      ...finishInfo(response),
    };
  }

  async *stream(
    request: StructuredRequest,
  ): AsyncGenerator<string, FinishInfo> {
    let last: GenerateContentResponse | null = null;
    try {
      const stream = await this.client.models.generateContentStream(
        this.params(request),
      );
      for await (const chunk of stream) {
        last = chunk;
        const text = chunk.text ?? "";
        if (text) yield text;
      }
    } catch (error) {
      throw classifyGoogleError(error, this.name);
    }
    return finishInfo(last);
  }
}
