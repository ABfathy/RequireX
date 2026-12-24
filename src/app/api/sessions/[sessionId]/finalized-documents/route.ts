import { z } from "zod";

import { requireSessionAccess } from "@/server/auth/access";
import { requireInternalAuth } from "@/server/auth/internal";
import { toStreamError } from "@/server/errors";
import { apiRoute, sseResponse } from "@/server/http/route";
import { createFinalizedDocumentStream } from "@/server/services/finalized-documents";

type Ctx = { params: Promise<{ sessionId: string }> };

const paramsSchema = z.object({ sessionId: z.string().uuid() });

export const POST = apiRoute<Ctx>(
  "api.sessions.finalized-documents.post",
  async (_request, { params }) => {
    const auth = await requireInternalAuth();
    const { sessionId } = paramsSchema.parse(await params);
    await requireSessionAccess(sessionId, auth.clerkUserId);

    return sseResponse<object>(
      "api.sessions.finalized-documents.stream",
      async (send) => {
        send({ type: "start" });
        for await (const event of createFinalizedDocumentStream({
          sessionId,
          requestedBy: auth.clerkUserId,
        })) {
          send(event);
        }
      },
      (error) =>
        toStreamError(
          error,
          "Finalized document generation failed. Please try again.",
        ),
    );
  },
  { fallbackMessage: "Failed to create the finalized document." },
);
