import { NextResponse } from "next/server";
import { z } from "zod";

import { requireInternalAuth } from "@/server/auth";
import { apiRoute, readJson } from "@/server/http/route";
import { deleteProject, updateProject } from "@/server/services/projects";

type Ctx = { params: Promise<{ projectId: string }> };

const patchSchema = z.object({
  name: z.string().max(200).optional(),
  clientName: z.string().max(200).optional(),
});

export const PATCH = apiRoute<Ctx>(
  "api.projects.patch",
  async (request, { params }) => {
    const { clerkUserId } = await requireInternalAuth();
    const { projectId } = await params;
    const body = await readJson(request, patchSchema);

    const updated = await updateProject(projectId, clerkUserId, {
      name: body.name?.trim() || undefined,
      clientName: body.clientName?.trim() || undefined,
    });

    return NextResponse.json(updated);
  },
  { fallbackMessage: "Failed to update the project." },
);

export const DELETE = apiRoute<Ctx>(
  "api.projects.delete",
  async (_request, { params }) => {
    const { clerkUserId } = await requireInternalAuth();
    const { projectId } = await params;
    await deleteProject(projectId, clerkUserId);
    return NextResponse.json({ ok: true });
  },
  { fallbackMessage: "Failed to delete the project." },
);
