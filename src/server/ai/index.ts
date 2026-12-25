import { resolveAIConfig } from "./config";
import { GoogleProvider } from "./providers/google";
import { OpenAICompatibleProvider } from "./providers/openai-compatible";
import { withThinkingFallback } from "./thinking";
import type { AIProvider } from "./types";

export type * from "./types";

let cached: AIProvider | null = null;

/**
 * The configured AI provider (lazily created, cached for the process).
 * Throws an AIProviderError of kind "config" when nothing is configured.
 */
export function getAIProvider(): AIProvider {
  if (cached) return cached;

  const config = resolveAIConfig();
  cached = withThinkingFallback(
    config.provider === "gemini" || config.provider === "vertex"
      ? new GoogleProvider(config)
      : new OpenAICompatibleProvider(config),
  );

  console.info({
    scope: "ai",
    message: "Initialized AI provider.",
    provider: config.provider,
    models: config.models,
  });

  return cached;
}
