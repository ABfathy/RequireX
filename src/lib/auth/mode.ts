/**
 * Auth mode, shared by server and client code.
 *
 * - "clerk" (default): hosted Clerk auth — what the deployed app uses.
 * - "local": single-user mode for self-hosting/local dev. No sign-in; every
 *   request acts as {@link LOCAL_USER}. Do not expose a local-mode instance to
 *   the public internet.
 *
 * NEXT_PUBLIC_* values are inlined at build time, so changing the mode requires
 * a rebuild (the Docker image takes it as a build arg).
 */
export type AuthMode = "clerk" | "local";

export const AUTH_MODE: AuthMode =
  process.env.NEXT_PUBLIC_AUTH_MODE === "local" ? "local" : "clerk";

export const isLocalAuth = AUTH_MODE === "local";

export const LOCAL_USER = {
  id: "local-user",
  name: "Local User",
  email: "local@localhost",
  imageUrl: null as string | null,
} as const;
