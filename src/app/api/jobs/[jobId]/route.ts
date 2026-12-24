import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { requireInternalAuth } from "@/server/auth";
import { requireJobAccess } from "@/server/auth/access";
import { apiRoute } from "@/server/http/route";

type Ctx = { params: Promise<{ jobId: string }> };

export const GET = apiRoute<Ctx>(
  "api.jobs.get",
  async (_request, { params }) => {
    const auth = await requireInternalAuth();
    const { jobId } = await params;
    await requireJobAccess(jobId, auth.clerkUserId);

    const job = await prisma.processingJob.findUniqueOrThrow({
      where: { id: jobId },
      // errorMessage is stored user-safe (see brief-pipeline markJobFailed).
      select: { id: true, status: true, errorCode: true, errorMessage: true },
    });
    return NextResponse.json(job);
  },
  { fallbackMessage: "Failed to load job status." },
);
