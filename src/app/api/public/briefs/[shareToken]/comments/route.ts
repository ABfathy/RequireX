import { NextResponse } from "next/server";

import {
  assertPublicMutationRateLimit,
  getRequestClientIp,
} from "@/server/auth/public";
import { apiRoute, readJson } from "@/server/http/route";
import { createPublicComment } from "@/server/services/public-review";
import { PublicCommentInputSchema } from "@/server/validators";

type Ctx = { params: Promise<{ shareToken: string }> };

export const POST = apiRoute<Ctx>(
  "api.public.comments.post",
  async (request, { params }) => {
    const { shareToken } = await params;
    assertPublicMutationRateLimit({
      action: "comment",
      ip: getRequestClientIp(request.headers),
      shareToken,
    });

    const body = await readJson(request, PublicCommentInputSchema);
    const comment = await createPublicComment(shareToken, body);
    return NextResponse.json({ comment }, { status: 201 });
  },
  {
    fallbackMessage:
      "Something went wrong submitting your response. Please try again.",
  },
);
