/** Provider-neutral request/response types for structured AI generation. */

export type AIProviderName =
  | "gemini"
  | "vertex"
  | "openrouter"
  | "openai-compatible";

/** What a call is for — lets each task use its own model. */
export type AITask =
  | "brief"
  | "revision"
  | "finalized"
  | "transcription"
  | "diagram";

export type AIPart =
  | { text: string }
  | { media: { mimeType: string; data: string /* base64 */ } };

export type AIMessage = {
  role: "user" | "model";
  parts: AIPart[];
};

/** JSON Schema, in the Gemini `Type` dialect (uppercase types) or standard. */
export type AIJsonSchema = Record<string, unknown>;

export type StructuredRequest = {
  task: AITask;
  system: string;
  messages: AIMessage[];
  schema: AIJsonSchema;
  /** Short identifier used as the json_schema name for OpenAI-style APIs. */
  schemaName: string;
  temperature: number;
  /** Limit for the answer itself; room for thinking is added on top. */
  maxOutputTokens: number;
  /** Let the model think first: slower but more careful. Off by default. */
  thinking?: boolean;
};

export type FinishReason = "stop" | "length" | "safety" | "other";

export type FinishInfo = {
  finishReason: FinishReason | null;
  /** The provider's own finish-reason string, for logs. */
  rawFinishReason: string | null;
  finishMessage: string | null;
  totalTokens: number | null;
  outputTokens: number | null;
};

export type AIResponse = FinishInfo & {
  text: string;
  provider: AIProviderName;
  model: string;
};

export interface AIProvider {
  readonly name: AIProviderName;
  modelFor(task: AITask): string;
  generate(request: StructuredRequest): Promise<AIResponse>;
  /** Yields text deltas; returns finish info when the stream ends. */
  stream(request: StructuredRequest): AsyncGenerator<string, FinishInfo>;
}
