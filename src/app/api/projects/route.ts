import { NextResponse } from "next/server";

import { requireInternalAuth } from "@/server/auth";
import { apiRoute } from "@/server/http/route";
import {
  ensureWorkspaceForUser,
  listBundledProjectsForUser,
} from "@/server/services/projects";

export const GET = apiRoute(
  "api.projects.get",
  async () => {
    const { clerkUserId } = await requireInternalAuth();
    await ensureWorkspaceForUser(clerkUserId);
    const { bundledProjects } = await listBundledProjectsForUser(clerkUserId);
    return NextResponse.json({ projects: bundledProjects });
  },
  { fallbackMessage: "Failed to load projects." },
);
