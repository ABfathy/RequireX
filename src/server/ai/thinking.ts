import { AsyncLocalStorage } from "node:async_hooks";

import type { AIProvider, StructuredRequest } from "./types";

/**
 * How many tokens the model may think for, added on top of the answer's own
 * limit. The two share one limit, so without this a model can think until
 * nothing is left to answer with.
 */
export const THINKING_TOKENS = 2_048;

const storage = new AsyncLocalStorage<boolean>();

/** Run a request handler with the thinking choice its user made. */
export function runWithThinking<T>(thinking: boolean, run: () => T): T {
  return storage.run(thinking, run);
}

/** Whether the current request's user turned thinking on. */
export function thinkingRequested(): boolean {
  return storage.getStore() ?? false;
}

/**
 * Some models ignore the thinking limit and use up all their output on it.
 * Ask again without thinking instead of failing after a long wait.
 */
export function withThinkingFallback(provider: AIProvider): AIProvider {
  const retryWithoutThinking = (request: StructuredRequest) => {
    console.warn({
      scope: "ai",
      message: "Model returned no answer after thinking; retrying without it.",
      task: request.task,
      model: provider.modelFor(request.task),
    });
    return { ...request, thinking: false };
  };

  return {
    name: provider.name,
    modelFor: (task) => provider.modelFor(task),

    async generate(request) {
      const response = await provider.generate(request);
      if (response.text.trim() || !request.thinking) return response;
      return provider.generate(retryWithoutThinking(request));
    },

    async *stream(request) {
      const stream = provider.stream(request);
      let answered = false;
      let result = await stream.next();
      while (!result.done) {
        answered ||= result.value.trim() !== "";
        yield result.value;
        result = await stream.next();
      }
      if (answered || !request.thinking) return result.value;
      return yield* provider.stream(retryWithoutThinking(request));
    },
  };
}
