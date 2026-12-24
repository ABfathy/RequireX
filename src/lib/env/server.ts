import { z } from "zod";

const optionalString = z
  .string()
  .optional()
  .transform((value) => (value?.trim() ? value.trim() : undefined));

/** `FOO=` in a .env file means "unset", not an invalid enum value. */
function optionalEnum<const T extends readonly [string, ...string[]]>(
  values: T,
) {
  return z.preprocess(
    (value) => (typeof value === "string" ? value.trim() || undefined : value),
    z.enum(values).optional(),
  );
}

const serverEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  NEXT_PUBLIC_APP_URL: z.preprocess(
    (value) => (typeof value === "string" && value.trim() ? value : undefined),
    z.url().optional(),
  ),
  DATABASE_URL: optionalString,

  // Auth ("clerk" default, or "local" single-user mode)
  NEXT_PUBLIC_AUTH_MODE: optionalEnum(["clerk", "local"]),
  CLERK_SECRET_KEY: optionalString,
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: optionalString,

  // File storage — UploadThing when a token is set, otherwise local disk.
  STORAGE_DRIVER: optionalEnum(["uploadthing", "local"]),
  UPLOADTHING_TOKEN: optionalString,
  LOCAL_STORAGE_DIR: optionalString,

  // AI provider
  AI_PROVIDER: optionalEnum([
    "gemini",
    "vertex",
    "openrouter",
    "openai-compatible",
  ]),
  AI_MODEL: optionalString,
  AI_TRANSCRIPTION_MODEL: optionalString,
  AI_DIAGRAM_MODEL: optionalString,
  AI_JSON_MODE: optionalEnum(["schema", "object", "prompt"]),
  AI_REASONING: optionalEnum(["off", "on"]),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().optional(),
  AI_BASE_URL: optionalString,
  AI_API_KEY: optionalString,
  GEMINI_API_KEY: optionalString,
  GOOGLE_API_KEY: optionalString,
  OPENROUTER_API_KEY: optionalString,
  GOOGLE_CLOUD_PROJECT: optionalString,
  GOOGLE_CLOUD_LOCATION: optionalString,
  GOOGLE_APPLICATION_CREDENTIALS: optionalString,
  GOOGLE_SERVICE_ACCOUNT_JSON: optionalString,

  // Background jobs
  BRIEF_GENERATION_ASYNC: z.preprocess(
    (value) => (typeof value === "string" ? value.trim() || undefined : value),
    z.enum(["0", "1"]).default("0"),
  ),
  INNGEST_EVENT_KEY: optionalString,
  INNGEST_SIGNING_KEY: optionalString,
});

const keys = Object.keys(serverEnvSchema.shape) as Array<
  keyof typeof serverEnvSchema.shape
>;

export const serverEnv = serverEnvSchema.parse(
  Object.fromEntries(keys.map((key) => [key, process.env[key]])),
);

export type ServerEnv = typeof serverEnv;
