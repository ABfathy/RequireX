import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { requireInternalAuth } from "@/server/auth/internal";
import { AppError, NotFoundError } from "@/server/errors";
import { apiRoute, readJson } from "@/server/http/route";

import { BriefClaimSection } from "../../../../generated/prisma/client";

const postSchema = z.object({
  snapshotId: z.string(),
  section: z.nativeEnum(BriefClaimSection),
  orderIndex: z.number().int().min(0),
  text: z.string().min(1).max(2000),
});

type Ctx = { params: Promise<Record<string, string>> };

export const POST = apiRoute<Ctx>(
  "api.claims.post",
  async (request) => {
    const auth = await requireInternalAuth();
    const body = await readJson(request, postSchema);

    const snapshot = await prisma.briefSnapshot.findUnique({
      where: { id: body.snapshotId },
      select: { id: true, createdBy: true },
    });

    if (!snapshot) {
      throw new NotFoundError("Snapshot", "SNAPSHOT_NOT_FOUND");
    }

    if (snapshot.createdBy !== auth.clerkUserId) {
      throw new AppError("FORBIDDEN", "You can only edit your own briefs.", {
        status: 403,
      });
    }

    const claim = await prisma.$transaction(async (tx) => {
      // PostgreSQL checks unique constraints after each individual row update, so a
      // plain updateMany would violate (snapshotId, section, orderIndex) when shifting
      // e.g. row 2→3 while row 3 still exists. Updating in DESC order (4→5, 3→4, 2→3)
      // ensures each increment lands on a free slot.
      const toShift = await tx.briefClaim.findMany({
        where: {
          snapshotId: body.snapshotId,
          section: body.section,
          orderIndex: { gte: body.orderIndex },
        },
        orderBy: { orderIndex: "desc" },
        select: { id: true, orderIndex: true },
      });
      for (const row of toShift) {
        await tx.briefClaim.update({
          where: { id: row.id },
          data: { orderIndex: row.orderIndex + 1 },
        });
      }
      return tx.briefClaim.create({
        data: {
          snapshotId: body.snapshotId,
          section: body.section,
          orderIndex: body.orderIndex,
          text: body.text,
          confidence: "MEDIUM",
        },
        select: {
          id: true,
          text: true,
          section: true,
          orderIndex: true,
          confidence: true,
        },
      });
    });

    return NextResponse.json(claim, { status: 201 });
  },
  { fallbackMessage: "Failed to add the requirement." },
);
