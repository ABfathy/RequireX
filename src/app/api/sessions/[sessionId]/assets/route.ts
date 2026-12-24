import { NextResponse } from "next/server";

import { requireInternalAuth } from "@/server/auth";
import { requireSessionAccess } from "@/server/auth/access";
import { apiRoute, readJson } from "@/server/http/route";
import { getSessionAssets, persistTextAsset } from "@/server/services/assets";
import { TextAssetInputSchema } from "@/server/validators/assets";

type Ctx = { params: Promise<{ sessionId: string }> };

export const GET = apiRoute<Ctx>(
  "api.sessions.assets.get",
  async (_req, { params }) => {
    const auth = await requireInternalAuth();
    const { sessionId } = await params;
    await requireSessionAccess(sessionId, auth.clerkUserId);
    const assets = await getSessionAssets(sessionId);
    return NextResponse.json({ assets });
  },
  { fallbackMessage: "Failed to save the source." },
);

export const POST = apiRoute<Ctx>(
  "api.sessions.assets.post",
  async (req, { params }) => {
    const auth = await requireInternalAuth();
    const { sessionId } = await params;
    await requireSessionAccess(sessionId, auth.clerkUserId);

    const parsed = { data: await readJson(req, TextAssetInputSchema) };

    const asset = await persistTextAsset({
      sessionId,
      textContent: parsed.data.textContent,
      displayLabel: parsed.data.displayLabel,
    });

    return NextResponse.json({ asset }, { status: 201 });
  },
  { fallbackMessage: "Failed to save the source." },
);
