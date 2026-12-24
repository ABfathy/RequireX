import { NextResponse } from "next/server";
import { z } from "zod";

import { requireSessionAccess } from "@/server/auth/access";
import { requireInternalAuth } from "@/server/auth/internal";
import { apiRoute, readJson } from "@/server/http/route";
import { repairDiagram } from "@/server/services/diagram-generation";

type Ctx = { params: Promise<{ sessionId: string; diagramId: string }> };

const bodySchema = z.object({
  renderError: z.string().min(1).max(4000),
});

/**
 * Ask the AI to fix a diagram that the browser failed to render, using the
 * browser's Mermaid error message.
 */
export const POST = apiRoute<Ctx>(
  "api.sessions.diagrams.repair",
  async (request, { params }) => {
    const auth = await requireInternalAuth();
    const { sessionId, diagramId } = await params;
    await requireSessionAccess(sessionId, auth.clerkUserId);
    const { renderError } = await readJson(request, bodySchema);

    const diagram = await repairDiagram({ diagramId, sessionId, renderError });
    return NextResponse.json({
      ...diagram,
      createdAt: diagram.createdAt.toISOString(),
    });
  },
  { fallbackMessage: "Failed to repair the diagram." },
);
