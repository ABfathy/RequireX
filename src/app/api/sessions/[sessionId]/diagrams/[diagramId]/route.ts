import { NextResponse } from "next/server";
import { z } from "zod";

import { requireSessionAccess } from "@/server/auth/access";
import { requireInternalAuth } from "@/server/auth/internal";
import { apiRoute, readJson } from "@/server/http/route";
import {
  deleteDiagram,
  updateDiagram,
} from "@/server/services/diagram-generation";

type Ctx = { params: Promise<{ sessionId: string; diagramId: string }> };

const patchSchema = z
  .object({
    mermaidCode: z.string().min(1).max(10_000).optional(),
    title: z.string().trim().min(1).max(200).optional(),
  })
  .refine(
    (body) => body.mermaidCode !== undefined || body.title !== undefined,
    {
      message: "Nothing to update.",
    },
  );

/** Save a manual edit of a diagram's Mermaid code or title. */
export const PATCH = apiRoute<Ctx>(
  "api.sessions.diagrams.patch",
  async (request, { params }) => {
    const auth = await requireInternalAuth();
    const { sessionId, diagramId } = await params;
    await requireSessionAccess(sessionId, auth.clerkUserId);
    const body = await readJson(request, patchSchema);

    const diagram = await updateDiagram({ diagramId, sessionId, ...body });
    return NextResponse.json({
      ...diagram,
      createdAt: diagram.createdAt.toISOString(),
    });
  },
  { fallbackMessage: "Failed to save the diagram." },
);

export const DELETE = apiRoute<Ctx>(
  "api.sessions.diagrams.delete",
  async (_request, { params }) => {
    const auth = await requireInternalAuth();
    const { sessionId, diagramId } = await params;
    await requireSessionAccess(sessionId, auth.clerkUserId);
    await deleteDiagram({ diagramId, sessionId });
    return new NextResponse(null, { status: 204 });
  },
  { fallbackMessage: "Failed to delete the diagram." },
);
