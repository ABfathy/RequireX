import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { requireSessionAccess } from "@/server/auth/access";
import { requireInternalAuth } from "@/server/auth/internal";
import { NotFoundError } from "@/server/errors";
import { apiRoute, readJson } from "@/server/http/route";
import { generateDiagram } from "@/server/services/diagram-generation";

type Ctx = { params: Promise<{ sessionId: string }> };

const requestSchema = z.object({
  snapshotId: z.string().uuid(),
  diagramType: z.enum([
    "FLOWCHART",
    "SEQUENCE",
    "ARCHITECTURE",
    "ACTIVITY",
    "USER_JOURNEY",
  ]),
  userContext: z.string().max(1000).optional(),
});

function serialize(d: {
  id: string;
  snapshotId: string;
  diagramType: string;
  title: string;
  mermaidCode: string;
  description: string | null;
  createdAt: Date;
}) {
  return {
    id: d.id,
    snapshotId: d.snapshotId,
    diagramType: d.diagramType,
    title: d.title,
    mermaidCode: d.mermaidCode,
    description: d.description,
    createdAt: d.createdAt.toISOString(),
  };
}

export const GET = apiRoute<Ctx>(
  "api.sessions.diagrams.get",
  async (_request, { params }) => {
    const auth = await requireInternalAuth();
    const { sessionId } = await params;
    await requireSessionAccess(sessionId, auth.clerkUserId);

    const diagrams = await prisma.briefDiagram.findMany({
      where: { sessionId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        snapshotId: true,
        diagramType: true,
        title: true,
        mermaidCode: true,
        description: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ diagrams: diagrams.map(serialize) });
  },
  { fallbackMessage: "Failed to load diagrams." },
);

export const POST = apiRoute<Ctx>(
  "api.sessions.diagrams.post",
  async (request, { params }) => {
    const auth = await requireInternalAuth();
    const { sessionId } = await params;
    await requireSessionAccess(sessionId, auth.clerkUserId);

    const body = await readJson(request, requestSchema);

    const snapshot = await prisma.briefSnapshot.findUnique({
      where: { id: body.snapshotId },
      select: { id: true, sessionId: true },
    });
    if (!snapshot || snapshot.sessionId !== sessionId) {
      throw new NotFoundError("Snapshot", "SNAPSHOT_NOT_FOUND");
    }

    const diagram = await generateDiagram({
      snapshotId: body.snapshotId,
      sessionId,
      diagramType: body.diagramType,
      userContext: body.userContext,
    });

    return NextResponse.json(serialize(diagram));
  },
  { fallbackMessage: "Failed to generate diagram. Please try again." },
);
