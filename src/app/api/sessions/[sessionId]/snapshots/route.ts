import { NextResponse } from "next/server";

import { requireInternalAuth } from "@/server/auth";
import { requireSessionAccess } from "@/server/auth/access";
import { apiRoute } from "@/server/http/route";
import { getAllSnapshots } from "@/server/services/snapshot";

type Ctx = { params: Promise<{ sessionId: string }> };

export const GET = apiRoute<Ctx>(
  "api.sessions.snapshots.get",
  async (_request, { params }) => {
    const auth = await requireInternalAuth();
    const { sessionId } = await params;
    await requireSessionAccess(sessionId, auth.clerkUserId);
    return NextResponse.json({ snapshots: await getAllSnapshots(sessionId) });
  },
  { fallbackMessage: "Failed to load brief versions." },
);
