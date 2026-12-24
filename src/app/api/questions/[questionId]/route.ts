import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { requireInternalAuth } from "@/server/auth/internal";
import { AppError, NotFoundError } from "@/server/errors";
import { apiRoute, readJson } from "@/server/http/route";

type Ctx = { params: Promise<{ questionId: string }> };

const patchSchema = z.object({
  text: z.string().trim().min(1).max(2000),
});

export const PATCH = apiRoute<Ctx>(
  "api.questions.patch",
  async (request, { params }) => {
    const auth = await requireInternalAuth();
    const { questionId } = await params;
    const body = await readJson(request, patchSchema);

    const question = await prisma.briefQuestion.findUnique({
      where: { id: questionId },
      select: { id: true, snapshot: { select: { createdBy: true } } },
    });

    if (!question) throw new NotFoundError("Question");
    if (question.snapshot.createdBy !== auth.clerkUserId) {
      throw new AppError("FORBIDDEN", "You can only edit your own briefs.", {
        status: 403,
      });
    }

    const updated = await prisma.briefQuestion.update({
      where: { id: questionId },
      data: { text: body.text },
      select: { id: true, text: true, section: true, status: true },
    });

    return NextResponse.json(updated);
  },
  { fallbackMessage: "Failed to update the question." },
);
