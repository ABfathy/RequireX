import { NextResponse } from "next/server";

import { serverEnv } from "@/lib/env/server";
import { requireInternalActor } from "@/server/auth";
import { BadRequestError } from "@/server/errors";
import { apiRoute } from "@/server/http/route";
import { createShareLink, revokeShareLink } from "@/server/services/share-link";

type Ctx = { params: Promise<{ snapshotId: string }> };

/** Prefer the configured public URL: behind proxies/Docker the request origin can be internal. */
function publicOrigin(request: Request) {
  return (serverEnv.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin).replace(
    /\/$/,
    "",
  );
}

export const POST = apiRoute<Ctx>(
  "api.snapshots.share.post",
  async (request, { params }) => {
    const actor = await requireInternalActor();
    const { snapshotId } = await params;

    const shareLink = await createShareLink({
      snapshotId,
      clerkUserId: actor.clerkUserId,
    });

    return NextResponse.json({
      token: shareLink.token,
      url: `${publicOrigin(request)}/brief/${shareLink.token}`,
    });
  },
  { fallbackMessage: "Failed to create the share link." },
);

export const DELETE = apiRoute<Ctx>(
  "api.snapshots.share.delete",
  async (request) => {
    const actor = await requireInternalActor();
    const shareLinkId = new URL(request.url).searchParams.get("shareLinkId");
    if (!shareLinkId) {
      throw new BadRequestError("shareLinkId query parameter is required.");
    }

    await revokeShareLink({ shareLinkId, clerkUserId: actor.clerkUserId });
    return new NextResponse(null, { status: 204 });
  },
  { fallbackMessage: "Failed to revoke the share link." },
);
