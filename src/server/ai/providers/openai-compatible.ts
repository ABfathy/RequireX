/**
 * OpenAI-compatible Chat Completions provider. Covers OpenRouter (including
 * its free models) and local servers such as Ollama or LM Studio.
 *
 * Structured output support varies by model, especially for free models, so
 * JSON is requested in up to three escalating-compatibility modes:
 *   schema → response_format json_schema (best when supported)
 *   object → response_format json_object
 *   prompt → no response_format; schema is described in the system prompt
 * If the provider rejects response_format, the call is retried once in
 * "prompt" mode. The schema is always also described in the system prompt,
 * and callers validate the output with Zod regardless.
 *
 * Thinking is controlled with OpenRouter's `reasoning` or OpenAI's
 * `reasoning_effort`. A model that can't turn it off is asked again with a
 * limit, and a model that can't think is asked again without the setting.
 */

import { type AIErrorKind, AIProviderError } from "@/server/errors";

import type { AIConfig } from "../config";
import { THINKING_TOKENS } from "../thinking";
import type {
  AIJsonSchema,
  AIMessage,
  AIProvider,
  AIProviderName,
  AIResponse,
  AITask,
  FinishInfo,
  FinishReason,
  StructuredRequest,
} from "../types";

type JsonMode = AIConfig["jsonMode"];

type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } }
  | { type: "input_audio"; input_audio: { data: string; format: string } };

type ChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string | ChatContentPart[] }
  | { role: "assistant"; content: string };

type ChatCompletion = {
  choices?: Array<{
    message?: { content?: string | null };
    finish_reason?: string | null;
  }>;
  usage?: { total_tokens?: number; completion_tokens?: number };
  error?: { message?: string; code?: number | string };
};

type ChatChunk = {
  choices?: Array<{
    delta?: { content?: string | null };
    finish_reason?: string | null;
  }>;
  usage?: { total_tokens?: number; completion_tokens?: number };
  error?: { message?: string; code?: number | string };
};

/** Gemini's Type dialect uses uppercase types; standard JSON Schema doesn't. */
export function toStandardJsonSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toStandardJsonSchema);
  if (!schema || typeof schema !== "object") return schema;
  return Object.fromEntries(
    Object.entries(schema as Record<string, unknown>).map(([key, value]) => {
      if (key === "type" && typeof value === "string") {
        return [key, value.toLowerCase()];
      }
      if (key === "properties" && value && typeof value === "object") {
        return [
          key,
          Object.fromEntries(
            Object.entries(value as Record<string, unknown>).map(([k, v]) => [
              k,
              toStandardJsonSchema(v),
            ]),
          ),
        ];
      }
      return [key, toStandardJsonSchema(value)];
    }),
  );
}

const AUDIO_FORMATS: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/ogg": "ogg",
  "audio/webm": "webm",
  "audio/aac": "aac",
  "audio/flac": "flac",
  "audio/x-flac": "flac",
  "audio/mp4": "m4a",
  "audio/m4a": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aiff": "aiff",
  "audio/x-aiff": "aiff",
};

function toChatMessages(system: string, messages: AIMessage[]): ChatMessage[] {
  const out: ChatMessage[] = [{ role: "system", content: system }];

  for (const message of messages) {
    if (message.role === "model") {
      out.push({
        role: "assistant",
        content: message.parts
          .map((part) => ("text" in part ? part.text : ""))
          .join(""),
      });
      continue;
    }

    const parts: ChatContentPart[] = message.parts.map((part) => {
      if ("text" in part) return { type: "text", text: part.text };
      const { mimeType, data } = part.media;
      if (mimeType.startsWith("image/")) {
        return {
          type: "image_url",
          image_url: { url: `data:${mimeType};base64,${data}` },
        };
      }
      if (mimeType.startsWith("audio/")) {
        return {
          type: "input_audio",
          input_audio: {
            data,
            format: AUDIO_FORMATS[mimeType] ?? mimeType.split("/")[1] ?? "mp3",
          },
        };
      }
      throw new AIProviderError(
        "unsupported_input",
        "openai-compatible",
        `Unsupported media type for chat completions: ${mimeType}`,
      );
    });

    const allText = parts.every((part) => part.type === "text");
    out.push({
      role: "user",
      content: allText
        ? parts.map((part) => (part as { text: string }).text).join("\n\n")
        : parts,
    });
  }

  return out;
}

function schemaInstruction(schema: AIJsonSchema) {
  return `\n\nRespond with a single JSON object only — no markdown fences, no commentary. It must conform to this JSON Schema:\n${JSON.stringify(toStandardJsonSchema(schema))}`;
}

function mapFinishReason(
  reason: string | null | undefined,
): FinishReason | null {
  if (!reason) return null;
  if (reason === "stop" || reason === "end_turn" || reason === "eos")
    return "stop";
  if (reason === "length" || reason === "max_tokens") return "length";
  if (reason === "content_filter") return "safety";
  return "other";
}

function classify(
  provider: AIProviderName,
  status: number | undefined,
  message: string,
  cause?: unknown,
): AIProviderError {
  const lower = message.toLowerCase();
  let kind: AIErrorKind = "upstream";

  if (status === 401 || status === 403) kind = "auth";
  else if (status === 402) kind = "quota";
  else if (status === 429) kind = "rate_limit";
  else if (status === 404) kind = "model_unavailable";
  else if (status === 408 || status === 504 || status === 524) kind = "timeout";
  else if (status === 502 || status === 503) kind = "model_unavailable";
  else if (
    status === 400 &&
    /(audio|image|modalit|multimodal|input_audio|image_url|vision)/.test(lower)
  ) {
    kind = "unsupported_input";
  } else if (/no endpoints found|model .*not (found|available)/.test(lower)) {
    kind = "model_unavailable";
  } else if (lower.includes("rate limit")) kind = "rate_limit";

  return new AIProviderError(kind, provider, message, {
    cause,
    httpStatus: status,
  });
}

function isResponseFormatRejection(status: number, message: string) {
  return (
    status === 400 &&
    /(response_format|json_schema|json_object|structured output|structured_outputs)/i.test(
      message,
    )
  );
}

/**
 * Turning thinking off fails with "Reasoning is mandatory for this endpoint and
 * cannot be disabled." Turning it on can fail because the model can't think or
 * because the added room exceeds its output limit; wording varies by server.
 */
function isThinkingRejection(
  status: number,
  message: string,
  thinking: boolean,
) {
  if (status !== 400) return false;
  return thinking
    ? /reasoning|thinking|max_tokens|max_completion_tokens/i.test(message)
    : /\breasoning\b.*\b(mandatory|required|disabled?)\b/i.test(message);
}

async function readErrorMessage(response: Response) {
  const text = await response.text().catch(() => "");
  try {
    const json = JSON.parse(text) as { error?: { message?: string } };
    if (json.error?.message) return json.error.message;
  } catch {
    // not JSON
  }
  return text.slice(0, 500) || response.statusText || `HTTP ${response.status}`;
}

export class OpenAICompatibleProvider implements AIProvider {
  readonly name: "openrouter" | "openai-compatible";

  constructor(private readonly config: AIConfig) {
    this.name =
      config.provider === "openrouter" ? "openrouter" : "openai-compatible";
  }

  modelFor(task: AITask) {
    return this.config.models[task];
  }

  /** How this server is told to think or not, if it has a setting for it. */
  private thinkingParams(thinking: boolean) {
    if (this.name === "openrouter") {
      return {
        reasoning: thinking
          ? { max_tokens: THINKING_TOKENS }
          : { enabled: false },
      };
    }
    return thinking ? { reasoning_effort: "low" } : null;
  }

  private body(
    request: StructuredRequest,
    mode: JsonMode,
    stream: boolean,
    thinking: boolean,
    thinkingParams: Record<string, unknown> | null,
  ) {
    const body: Record<string, unknown> = {
      model: this.modelFor(request.task),
      messages: toChatMessages(
        request.system + schemaInstruction(request.schema),
        request.messages,
      ),
      temperature: request.temperature,
      max_tokens: request.maxOutputTokens + (thinking ? THINKING_TOKENS : 0),
      stream,
      ...thinkingParams,
    };
    if (stream) body.stream_options = { include_usage: true };
    if (mode === "schema") {
      body.response_format = {
        type: "json_schema",
        json_schema: {
          name: request.schemaName,
          strict: false,
          schema: toStandardJsonSchema(request.schema),
        },
      };
    } else if (mode === "object") {
      body.response_format = { type: "json_object" };
    }
    return body;
  }

  private async post(body: Record<string, unknown>) {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (this.config.apiKey)
      headers.Authorization = `Bearer ${this.config.apiKey}`;
    if (this.name === "openrouter") headers["X-Title"] = "RequireX";

    try {
      return await fetch(
        `${this.config.baseUrl!.replace(/\/$/, "")}/chat/completions`,
        {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(this.config.timeoutMs),
        },
      );
    } catch (error) {
      const isTimeout =
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError");
      throw new AIProviderError(
        isTimeout ? "timeout" : "upstream",
        this.name,
        error instanceof Error
          ? error.message
          : "Network error calling AI provider.",
        { cause: error },
      );
    }
  }

  /** POST, relaxing whichever optional setting the model rejects. */
  private async request(request: StructuredRequest, stream: boolean) {
    let mode = this.config.jsonMode;
    let thinking = request.thinking ?? false;
    let thinkingParams: Record<string, unknown> | null =
      this.thinkingParams(thinking);

    // Each retry relaxes one setting, so this makes at most four requests.
    while (true) {
      const response = await this.post(
        this.body(request, mode, stream, thinking, thinkingParams),
      );
      if (response.ok) return response;

      const message = await readErrorMessage(response);
      if (
        mode !== "prompt" &&
        isResponseFormatRejection(response.status, message)
      ) {
        console.warn({
          scope: "ai.openai-compatible",
          message:
            "Provider rejected response_format; retrying with prompt-only JSON.",
          model: this.modelFor(request.task),
        });
        mode = "prompt";
      } else if (
        thinkingParams &&
        isThinkingRejection(response.status, message, thinking)
      ) {
        console.warn({
          scope: "ai.openai-compatible",
          message: thinking
            ? "Model rejected the thinking setting; retrying without it."
            : "Model can't turn thinking off; retrying with a limit on it.",
          model: this.modelFor(request.task),
        });
        thinking = !thinking;
        thinkingParams = thinking ? this.thinkingParams(true) : null;
      } else {
        throw classify(this.name, response.status, message);
      }
    }
  }

  async generate(request: StructuredRequest): Promise<AIResponse> {
    const response = await this.request(request, false);
    const json = (await response.json().catch(() => ({}))) as ChatCompletion;

    if (json.error) {
      const status =
        typeof json.error.code === "number" ? json.error.code : undefined;
      throw classify(
        this.name,
        status,
        json.error.message ?? "Provider error.",
      );
    }

    const choice = json.choices?.[0];
    return {
      text: choice?.message?.content ?? "",
      provider: this.name,
      model: this.modelFor(request.task),
      finishReason: mapFinishReason(choice?.finish_reason),
      rawFinishReason: choice?.finish_reason ?? null,
      finishMessage: null,
      totalTokens: json.usage?.total_tokens ?? null,
      outputTokens: json.usage?.completion_tokens ?? null,
    };
  }

  async *stream(
    request: StructuredRequest,
  ): AsyncGenerator<string, FinishInfo> {
    const response = await this.request(request, true);
    if (!response.body) {
      throw new AIProviderError(
        "upstream",
        this.name,
        "Empty streaming response body.",
      );
    }

    const info: FinishInfo = {
      finishReason: null,
      rawFinishReason: null,
      finishMessage: null,
      totalTokens: null,
      outputTokens: null,
    };

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    const handleLine = (line: string): string | null => {
      const trimmed = line.trim();
      // Blank lines separate events; ":" lines are keep-alive comments.
      if (!trimmed || trimmed.startsWith(":") || !trimmed.startsWith("data:")) {
        return null;
      }
      const data = trimmed.slice(5).trim();
      if (data === "[DONE]") return null;

      let chunk: ChatChunk;
      try {
        chunk = JSON.parse(data) as ChatChunk;
      } catch {
        return null;
      }

      if (chunk.error) {
        const status =
          typeof chunk.error.code === "number" ? chunk.error.code : undefined;
        throw classify(
          this.name,
          status,
          chunk.error.message ?? "Provider stream error.",
        );
      }

      const choice = chunk.choices?.[0];
      if (choice?.finish_reason) {
        info.finishReason = mapFinishReason(choice.finish_reason);
        info.rawFinishReason = choice.finish_reason;
      }
      if (chunk.usage) {
        info.totalTokens = chunk.usage.total_tokens ?? info.totalTokens;
        info.outputTokens = chunk.usage.completion_tokens ?? info.outputTokens;
      }
      return choice?.delta?.content || null;
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const text = handleLine(line);
          if (text) yield text;
        }
      }
      const tail = handleLine(buffer);
      if (tail) yield tail;
    } catch (error) {
      if (error instanceof AIProviderError) throw error;
      const isTimeout =
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError");
      throw new AIProviderError(
        isTimeout ? "timeout" : "upstream",
        this.name,
        error instanceof Error ? error.message : "Stream interrupted.",
        { cause: error },
      );
    } finally {
      reader.releaseLock();
    }

    return info;
  }
}
