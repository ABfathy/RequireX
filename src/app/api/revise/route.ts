import { z } from "zod";

import {
  requireSessionAccess,
  requireSnapshotAccess,
} from "@/server/auth/access";
import { requireInternalAuth } from "@/server/auth/internal";
import { NotFoundError, toStreamError } from "@/server/errors";
import { apiRoute, readJson, sseResponse } from "@/server/http/route";
import {
  runBriefRevisionStream,
  type StreamEvent,
} from "@/server/services/brief-revision";

const reviseRequestSchema = z.object({
  sessionId: z.string().uuid(),
  snapshotId: z.string().uuid(),
  userMessage: z.string().min(1).max(2000),
  selectionText: z.string().max(500).optional(),
  selectedItemId: z.string().uuid().optional(),
});

export const POST = apiRoute(
  "api.revise",
  async (request) => {
    const auth = await requireInternalAuth();
    const body = await readJson(request, reviseRequestSchema);
    await requireSessionAccess(body.sessionId, auth.clerkUserId);
    const snapshot = await requireSnapshotAccess(
      body.snapshotId,
      auth.clerkUserId,
    );
    if (snapshot.sessionId !== body.sessionId) {
      throw new NotFoundError("Snapshot", "SNAPSHOT_NOT_FOUND");
    }

    return sseResponse<StreamEvent>(
      "api.revise.stream",
      async (send) => {
        for await (const event of runBriefRevisionStream({
          sessionId: body.sessionId,
          snapshotId: body.snapshotId,
          userMessage: body.userMessage,
          selectionText: body.selectionText,
          selectedItemId: body.selectedItemId,
          requestedBy: auth.clerkUserId,
        })) {
          send(event);
        }
      },
      (error) =>
        toStreamError(error, "Brief revision failed. Please try again."),
    );
  },
  { fallbackMessage: "Failed to revise the brief." },
);
