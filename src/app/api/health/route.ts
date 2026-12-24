import { NextResponse } from "next/server";

import { AUTH_MODE } from "@/lib/auth/mode";
import { prisma } from "@/lib/prisma";
import { describeAIConfig } from "@/server/ai/config";
import { getStorageDriver } from "@/server/storage";

export const dynamic = "force-dynamic";

/**
 * Liveness + configuration probe. Used by the Docker healthcheck and handy
 * for checking a fresh setup. Exposes no secrets — only which drivers are
 * active and whether the AI provider is configured.
 */
export async function GET() {
  let database: "ok" | "unreachable" = "ok";
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    database = "unreachable";
    console.error("[health] database check failed", error);
  }

  const ai = describeAIConfig();

  return NextResponse.json(
    {
      status: database === "ok" ? "ok" : "degraded",
      database,
      auth: AUTH_MODE,
      storage: getStorageDriver(),
      ai: ai.configured
        ? { configured: true, provider: ai.provider, models: ai.models }
        : { configured: false, provider: ai.provider, reason: ai.reason },
    },
    {
      status: database === "ok" ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
