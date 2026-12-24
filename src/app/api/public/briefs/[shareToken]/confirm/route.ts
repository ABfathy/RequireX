import { NextResponse } from "next/server";

import {
  assertPublicMutationRateLimit,
  getRequestClientIp,
} from "@/server/auth/public";
import { apiRoute, readJson } from "@/server/http/route";
import { confirmPublicBrief } from "@/server/services/public-review";
import { PublicBriefConfirmInputSchema } from "@/server/validators";

type Ctx = { params: Promise<{ shareToken: string }> };

export const POST = apiRoute<Ctx>(
  "api.public.confirm.post",
  async (request, { params }) => {
    const { shareToken } = await params;
    assertPublicMutationRateLimit({
      action: "confirm",
      ip: getRequestClientIp(request.headers),
      shareToken,
    });

    const body = await readJson(request, PublicBriefConfirmInputSchema);
    const snapshot = await confirmPublicBrief(shareToken, body);
    return NextResponse.json({
      snapshot: { id: snapshot.id, status: snapshot.status },
    });
  },
  {
    fallbackMessage:
      "Something went wrong submitting your response. Please try again.",
  },
);
