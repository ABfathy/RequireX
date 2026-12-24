import { type ServerEnv, serverEnv } from "@/lib/env/server";
import { AIProviderError } from "@/server/errors";

import type { AIProviderName, AITask } from "./types";

export type AIConfig = {
  provider: AIProviderName;
  models: Record<AITask, string>;
  timeoutMs: number;
  /** OpenAI-compatible providers only. */
  jsonMode: "schema" | "object" | "prompt";
  /**
   * Let models think before answering. Off by default: hidden reasoning takes
   * far longer than the answer and can use up the whole output token budget.
   */
  reasoning: boolean;
  baseUrl?: string;
  apiKey?: string;
  /** Vertex only. */
  vertex?: {
    project: string;
    location: string;
  };
};

const DEFAULT_MODELS: Record<AIProviderName, string> = {
  gemini: "gemini-2.5-flash",
  vertex: "gemini-2.5-flash",
  // OpenRouter's router that picks among currently-free models.
  openrouter: "openrouter/free",
  "openai-compatible": "llama3.1",
};

const DEFAULT_BASE_URLS: Partial<Record<AIProviderName, string>> = {
  openrouter: "https://openrouter.ai/api/v1",
};

const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Pick a provider: explicit AI_PROVIDER wins; otherwise infer from whichever
 * credentials are present. Inference keeps older deployments (Vertex-only env)
 * working with no config changes.
 */
export function inferProvider(env: ServerEnv): AIProviderName | null {
  if (env.AI_PROVIDER) return env.AI_PROVIDER;
  if (env.OPENROUTER_API_KEY) return "openrouter";
  if (env.GEMINI_API_KEY || env.GOOGLE_API_KEY) return "gemini";
  if (env.GOOGLE_CLOUD_PROJECT) return "vertex";
  if (env.AI_BASE_URL) return "openai-compatible";
  return null;
}

export function resolveAIConfig(env: ServerEnv = serverEnv): AIConfig {
  const provider = inferProvider(env);
  if (!provider) {
    throw new AIProviderError(
      "config",
      "none",
      "No AI provider configured. Set GEMINI_API_KEY, OPENROUTER_API_KEY, or AI_PROVIDER (see env.example).",
    );
  }

  const baseModel = env.AI_MODEL ?? DEFAULT_MODELS[provider];
  const models: Record<AITask, string> = {
    brief: baseModel,
    revision: baseModel,
    finalized: baseModel,
    transcription: env.AI_TRANSCRIPTION_MODEL ?? baseModel,
    diagram: env.AI_DIAGRAM_MODEL ?? baseModel,
  };

  const common = {
    provider,
    models,
    timeoutMs: env.AI_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS,
    jsonMode: env.AI_JSON_MODE ?? "schema",
    reasoning: env.AI_REASONING === "on",
  } as const;

  const missing = (what: string) =>
    new AIProviderError(
      "config",
      provider,
      `AI_PROVIDER=${provider} requires ${what}.`,
    );

  switch (provider) {
    case "gemini": {
      const apiKey = env.GEMINI_API_KEY ?? env.GOOGLE_API_KEY ?? env.AI_API_KEY;
      if (!apiKey) throw missing("GEMINI_API_KEY");
      return { ...common, apiKey };
    }
    case "vertex": {
      if (!env.GOOGLE_CLOUD_PROJECT || !env.GOOGLE_CLOUD_LOCATION) {
        throw missing("GOOGLE_CLOUD_PROJECT and GOOGLE_CLOUD_LOCATION");
      }
      return {
        ...common,
        vertex: {
          project: env.GOOGLE_CLOUD_PROJECT,
          location: env.GOOGLE_CLOUD_LOCATION,
        },
      };
    }
    case "openrouter": {
      const apiKey = env.OPENROUTER_API_KEY ?? env.AI_API_KEY;
      if (!apiKey) throw missing("OPENROUTER_API_KEY");
      return {
        ...common,
        apiKey,
        baseUrl: env.AI_BASE_URL ?? DEFAULT_BASE_URLS.openrouter,
      };
    }
    case "openai-compatible": {
      if (!env.AI_BASE_URL) throw missing("AI_BASE_URL");
      return { ...common, apiKey: env.AI_API_KEY, baseUrl: env.AI_BASE_URL };
    }
  }
}

/** Non-secret summary for logs and the health endpoint. */
export function describeAIConfig(env: ServerEnv = serverEnv) {
  try {
    const config = resolveAIConfig(env);
    return {
      configured: true as const,
      provider: config.provider,
      models: config.models,
    };
  } catch (error) {
    return {
      configured: false as const,
      provider: inferProvider(env),
      reason:
        error instanceof Error ? error.message : "Unknown AI config error.",
    };
  }
}
