import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { requireSessionAccess } from "@/server/auth/access";
import { requireInternalAuth } from "@/server/auth/internal";
import { BadRequestError, NotFoundError } from "@/server/errors";
import { apiRoute } from "@/server/http/route";

type Ctx = { params: Promise<{ sessionId: string }> };

export const GET = apiRoute<Ctx>(
  "api.sessions.feedback.get",
  async (req, { params }) => {
    const auth = await requireInternalAuth();
    const { sessionId } = await params;
    await requireSessionAccess(sessionId, auth.clerkUserId);
    const snapshotId = new URL(req.url).searchParams.get("snapshotId");

    if (!snapshotId) {
      throw new BadRequestError("snapshotId query parameter is required.");
    }

    const snapshot = await prisma.briefSnapshot.findFirst({
      where: { id: snapshotId, session: { id: sessionId } },
      select: { id: true },
    });

    if (!snapshot) {
      throw new NotFoundError("Snapshot", "SNAPSHOT_NOT_FOUND");
    }

    const [answers, comments] = await Promise.all([
      prisma.followUpAnswer.findMany({
        where: { snapshotId },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          body: true,
          authorName: true,
          authorEmail: true,
          reviewStatus: true,
          createdAt: true,
          question: { select: { text: true, section: true } },
        },
      }),
      prisma.briefComment.findMany({
        where: { snapshotId },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          body: true,
          authorName: true,
          authorEmail: true,
          section: true,
          anchorType: true,
          reviewStatus: true,
          createdAt: true,
        },
      }),
    ]);

    return NextResponse.json({ answers, comments });
  },
  { fallbackMessage: "Failed to load client feedback." },
);
