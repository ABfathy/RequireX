import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { requireSessionAccess } from "@/server/auth/access";
import { requireInternalAuth } from "@/server/auth/internal";
import { apiRoute, readJson } from "@/server/http/route";

type Ctx = { params: Promise<{ sessionId: string }> };

const FeedbackReviewSchema = z.object({
  items: z
    .array(
      z.object({
        type: z.enum(["comment", "answer"]),
        id: z.string().uuid(),
        status: z.enum(["PENDING", "ACCEPTED", "DECLINED"]),
      }),
    )
    .min(1),
});

export const PATCH = apiRoute<Ctx>(
  "api.sessions.feedback-review.patch",
  async (req, { params }) => {
    const auth = await requireInternalAuth();
    const { sessionId } = await params;
    await requireSessionAccess(sessionId, auth.clerkUserId);

    const parsed = { data: await readJson(req, FeedbackReviewSchema) };

    const commentItems = parsed.data.items.filter((i) => i.type === "comment");
    const answerItems = parsed.data.items.filter((i) => i.type === "answer");

    if (commentItems.length > 0) {
      const commentIds = commentItems.map((i) => i.id);
      const validComments = await prisma.briefComment.findMany({
        where: {
          id: { in: commentIds },
          snapshot: { session: { id: sessionId } },
        },
        select: { id: true },
      });
      const validIds = new Set(validComments.map((c) => c.id));

      await Promise.all(
        commentItems
          .filter((i) => validIds.has(i.id))
          .map((i) =>
            prisma.briefComment.update({
              where: { id: i.id },
              data: { reviewStatus: i.status },
            }),
          ),
      );
    }

    if (answerItems.length > 0) {
      const answerIds = answerItems.map((i) => i.id);
      const validAnswers = await prisma.followUpAnswer.findMany({
        where: {
          id: { in: answerIds },
          snapshot: { session: { id: sessionId } },
        },
        select: { id: true },
      });
      const validIds = new Set(validAnswers.map((a) => a.id));

      await Promise.all(
        answerItems
          .filter((i) => validIds.has(i.id))
          .map((i) =>
            prisma.followUpAnswer.update({
              where: { id: i.id },
              data: { reviewStatus: i.status },
            }),
          ),
      );
    }

    return NextResponse.json({ ok: true });
  },
  { fallbackMessage: "Failed to update feedback review." },
);
