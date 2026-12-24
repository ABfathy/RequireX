import { z } from "zod";

import { serverEnv } from "@/lib/env/server";
import { prisma } from "@/lib/prisma";
import { requireSessionAccess } from "@/server/auth/access";
import { requireInternalAuth } from "@/server/auth/internal";
import { toPublicError, toStreamError } from "@/server/errors";
import { apiRoute, readJson, sseResponse } from "@/server/http/route";
import {
  processSessionFileSourcesWithInngest,
  requestBriefGeneration,
} from "@/server/services/brief-generation";
import {
  runBriefGenerationStream,
  type StreamEvent,
} from "@/server/services/brief-pipeline";

const generateRequestSchema = z.object({
  sessionId: z.string().uuid(),
});

const GENERATION_FAILED = "Brief generation failed. Please try again.";

function log(
  level: "info" | "error",
  message: string,
  details: Record<string, unknown>,
) {
  const payload = { scope: "api.generate", message, ...details };
  if (level === "error") console.error(payload);
  else console.info(payload);
}

/**
 * Generate a brief from the session's sources, streaming tokens over SSE.
 * Events: start → token* → complete | error. Error events carry a
 * user-safe message; internals are logged server-side.
 */
export const POST = apiRoute(
  "api.generate",
  async (request) => {
    const auth = await requireInternalAuth();
    const { sessionId } = await readJson(request, generateRequestSchema);
    await requireSessionAccess(sessionId, auth.clerkUserId);

    const runMode =
      serverEnv.BRIEF_GENERATION_ASYNC === "1" ? "async-stream" : "sync";
    const requestedBy = auth.clerkUserId;

    const job = await requestBriefGeneration({
      sessionId,
      requestedBy,
      runMode,
    });
    log("info", "Created processing job.", {
      sessionId,
      jobId: job.id,
      runMode,
    });

    const useInngestForFiles = runMode === "async-stream";

    return sseResponse<StreamEvent | { type: "start"; jobId: string }>(
      "api.generate.stream",
      async (send) => {
        send({ type: "start", jobId: job.id });

        if (useInngestForFiles) {
          await processSessionFileSourcesWithInngest({
            sessionId,
            requestedBy,
            requestedAt: new Date().toISOString(),
            jobId: job.id,
          });
        }

        for await (const event of runBriefGenerationStream({
          jobId: job.id,
          sessionId,
          requestedBy,
          processFileSources: !useInngestForFiles,
        })) {
          send(event);
          if (event.type === "complete") {
            log("info", "Brief generation succeeded.", {
              jobId: job.id,
              snapshotId: event.snapshotId,
              version: event.version,
            });
          }
        }
      },
      // Failures before the pipeline's own error handling (e.g. Inngest
      // dispatch) still need the job marked failed.
      async (error) => {
        const pub = toPublicError(error, GENERATION_FAILED);
        await prisma.processingJob
          .update({
            where: { id: job.id },
            data: {
              status: "FAILED",
              completedAt: new Date(),
              errorCode: pub.code,
              errorMessage: pub.message,
            },
          })
          .catch(() => undefined);
        return toStreamError(error, GENERATION_FAILED);
      },
    );
  },
  { fallbackMessage: "Failed to start brief generation." },
);
