import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  FinishReason as GoogleFinishReason,
  type GenerateContentParameters,
  type GenerateContentResponse,
  GoogleGenAI,
  type ThinkingConfig,
  ThinkingLevel,
} from "@google/genai";

import { serverEnv } from "@/lib/env/server";
import { type AIErrorKind, AIProviderError } from "@/server/errors";

import type { AIConfig } from "../config";
import { THINKING_TOKENS } from "../thinking";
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

/** Gemini 2.5 takes a token budget; newer models take a named level. */
function thinkingConfigFor(
  model: string,
  thinking: boolean,
): ThinkingConfig | null {
  if (thinking) {
    return model.startsWith("gemini-2.5")
      ? { thinkingBudget: THINKING_TOKENS }
      : { thinkingLevel: ThinkingLevel.LOW };
  }
  return model.startsWith("gemini-2.5-flash") ? { thinkingBudget: 0 } : null;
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
    // These can't turn thinking off, so limit it instead.
    const alwaysThinks = /^gemini-(2\.5-pro|3)/.test(model);
    const thinking = alwaysThinks || (request.thinking ?? false);
    const thinkingConfig = thinkingConfigFor(model, thinking);
    return {
      model,
      contents: toContents(request.messages),
      config: {
        systemInstruction: request.system,
        temperature: request.temperature,
        maxOutputTokens:
          request.maxOutputTokens + (thinking ? THINKING_TOKENS : 0),
        responseMimeType: "application/json",
        responseJsonSchema: request.schema,
        ...(thinkingConfig ? { thinkingConfig } : {}),
      },
    };
  }

  /** Call the API, dropping the thinking setting if the model rejects it. */
  private async call<T>(
    request: StructuredRequest,
    send: (params: GenerateContentParameters) => Promise<T>,
  ): Promise<T> {
    const params = this.params(request);
    try {
      return await send(params);
    } catch (error) {
      const failure = classifyGoogleError(error, this.name);
      const { thinkingConfig, ...config } = params.config;
      if (
        !thinkingConfig ||
        failure.details?.httpStatus !== 400 ||
        !/thinking/i.test(failure.message)
      ) {
        throw failure;
      }
      console.warn({
        scope: "ai.google",
        message: "Model rejected the thinking setting; using its default.",
        model: params.model,
      });
      return send({
        ...params,
        config: { ...config, maxOutputTokens: request.maxOutputTokens },
      });
    }
  }

  async generate(request: StructuredRequest): Promise<AIResponse> {
    let response: GenerateContentResponse;
    try {
      response = await this.call(request, (params) =>
        this.client.models.generateContent(params),
      );
    } catch (error) {
      throw classifyGoogleError(error, this.name);
    }
    return {
      text: response.text ?? "",
      provider: this.name,
      model: this.modelFor(request.task),
      ...finishInfo(response),
    };
  }

  async *stream(
    request: StructuredRequest,
  ): AsyncGenerator<string, FinishInfo> {
    let last: GenerateContentResponse | null = null;
    try {
      const stream = await this.call(request, (params) =>
        this.client.models.generateContentStream(params),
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
