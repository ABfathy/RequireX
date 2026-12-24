import { NextResponse } from "next/server";

import {
  assertPublicMutationRateLimit,
  getRequestClientIp,
} from "@/server/auth/public";
import { apiRoute, readJson } from "@/server/http/route";
import { createPublicFollowUpAnswer } from "@/server/services/public-review";
import { PublicFollowUpAnswerInputSchema } from "@/server/validators";

type Ctx = { params: Promise<{ shareToken: string }> };

export const POST = apiRoute<Ctx>(
  "api.public.answers.post",
  async (request, { params }) => {
    const { shareToken } = await params;
    assertPublicMutationRateLimit({
      action: "answer",
      ip: getRequestClientIp(request.headers),
      shareToken,
    });

    const body = await readJson(request, PublicFollowUpAnswerInputSchema);
    const answer = await createPublicFollowUpAnswer(shareToken, body);
    return NextResponse.json({ answer }, { status: 201 });
  },
  {
    fallbackMessage:
      "Something went wrong submitting your response. Please try again.",
  },
);
