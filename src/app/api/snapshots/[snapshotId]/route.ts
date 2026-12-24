import { NextResponse } from "next/server";

import { snapshotToDocLines } from "@/lib/snapshot-to-doclines";
import { requireInternalAuth } from "@/server/auth";
import { requireSnapshotAccess } from "@/server/auth/access";
import { NotFoundError } from "@/server/errors";
import { apiRoute } from "@/server/http/route";
import { getSnapshotById } from "@/server/services/snapshot";

type Ctx = { params: Promise<{ snapshotId: string }> };

export const GET = apiRoute<Ctx>(
  "api.snapshots.get",
  async (_request, { params }) => {
    const auth = await requireInternalAuth();
    const { snapshotId } = await params;
    await requireSnapshotAccess(snapshotId, auth.clerkUserId);

    const snapshot = await getSnapshotById(snapshotId);
    if (!snapshot) throw new NotFoundError("Snapshot", "SNAPSHOT_NOT_FOUND");

    return NextResponse.json({
      lines: snapshotToDocLines(snapshot),
      version: snapshot.version,
      documentType: snapshot.documentType,
      status: snapshot.status,
    });
  },
  { fallbackMessage: "Failed to load the brief." },
);
