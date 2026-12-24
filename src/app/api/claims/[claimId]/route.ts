import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { requireInternalAuth } from "@/server/auth/internal";
import { AppError, NotFoundError } from "@/server/errors";
import { apiRoute, readJson } from "@/server/http/route";

type Ctx = { params: Promise<{ claimId: string }> };

const patchSchema = z.object({
  text: z.string().trim().min(1).max(2000),
});

export const PATCH = apiRoute<Ctx>(
  "api.claims.patch",
  async (request, { params }) => {
    const auth = await requireInternalAuth();
    const { claimId } = await params;
    const body = await readJson(request, patchSchema);

    const claim = await prisma.briefClaim.findUnique({
      where: { id: claimId },
      select: { id: true, snapshot: { select: { createdBy: true } } },
    });

    if (!claim) throw new NotFoundError("Claim");
    if (claim.snapshot.createdBy !== auth.clerkUserId) {
      throw new AppError("FORBIDDEN", "You can only edit your own briefs.", {
        status: 403,
      });
    }

    const updated = await prisma.briefClaim.update({
      where: { id: claimId },
      data: { text: body.text },
      select: { id: true, text: true, section: true, confidence: true },
    });

    return NextResponse.json(updated);
  },
  { fallbackMessage: "Failed to update the claim." },
);
