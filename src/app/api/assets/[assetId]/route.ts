import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { requireInternalAuth } from "@/server/auth";
import { requireAssetAccess } from "@/server/auth/access";
import { NotFoundError } from "@/server/errors";
import { apiRoute, readJson } from "@/server/http/route";
import { deleteAsset, updateAssetLabel } from "@/server/services/assets";
import { UpdateLabelInputSchema } from "@/server/validators/assets";

type Ctx = { params: Promise<{ assetId: string }> };

export const GET = apiRoute<Ctx>(
  "api.assets.get",
  async (_req, { params }) => {
    const auth = await requireInternalAuth();
    const { assetId } = await params;
    await requireAssetAccess(assetId, auth.clerkUserId);
    const asset = await prisma.sourceAsset.findUnique({
      where: { id: assetId },
      select: {
        id: true,
        sourceType: true,
        mimeType: true,
        ufsUrl: true,
        textContent: true,
      },
    });
    if (!asset) {
      throw new NotFoundError("Source", "ASSET_NOT_FOUND");
    }
    return NextResponse.json({ asset });
  },
  { fallbackMessage: "Failed to update the source." },
);

export const DELETE = apiRoute<Ctx>(
  "api.assets.delete",
  async (_req, { params }) => {
    const auth = await requireInternalAuth();
    const { assetId } = await params;
    await requireAssetAccess(assetId, auth.clerkUserId);
    await deleteAsset(assetId);
    return new NextResponse(null, { status: 204 });
  },
  { fallbackMessage: "Failed to update the source." },
);

export const PATCH = apiRoute<Ctx>(
  "api.assets.patch",
  async (req, { params }) => {
    const auth = await requireInternalAuth();
    const { assetId } = await params;
    await requireAssetAccess(assetId, auth.clerkUserId);

    const parsed = { data: await readJson(req, UpdateLabelInputSchema) };

    const asset = await updateAssetLabel(assetId, parsed.data.displayLabel);
    return NextResponse.json({ asset });
  },
  { fallbackMessage: "Failed to update the source." },
);
