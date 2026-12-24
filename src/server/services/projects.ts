import { prisma } from "@/lib/prisma";
import { AppError } from "@/server/errors";
import { deleteStoredFiles } from "@/server/storage";

import {
  Prisma,
  type SourceAssetStatus,
} from "../../../generated/prisma/client";

const DEFAULT_WORKSPACE_NAME = "My Workspace";

export type ProjectListItem = {
  id: string;
  name: string;
  clientName: string;
  updatedAt: string;
  pendingFeedbackCount: number;
};

export type ProjectSessionRef = { id: string; title: string } | null;

export type ProjectAssetBundle = {
  id: string;
  sourceType: string;
  status: SourceAssetStatus;
  displayLabel: string | null;
  originalFileName: string | null;
  mimeType: string | null;
  ufsUrl: string | null;
  createdAt: string;
};

export type BundledProject = ProjectListItem & {
  session: ProjectSessionRef;
  assets: ProjectAssetBundle[];
};

export class ProjectNotFoundError extends AppError {
  constructor(projectId: string) {
    super("PROJECT_NOT_FOUND", "Project not found.", {
      status: 404,
      details: { projectId },
    });
    this.name = "ProjectNotFoundError";
  }
}

export class ProjectUploadCleanupError extends AppError {
  constructor(internalMessage?: string) {
    super(
      "UPLOAD_CLEANUP_FAILED",
      "The project's uploaded files couldn't be deleted. Please try again.",
      {
        status: 502,
        expose: true,
        details: { internalMessage: internalMessage ?? null },
      },
    );
    this.name = "ProjectUploadCleanupError";
  }
}

function workspaceSlugForUser(clerkUserId: string) {
  return `ws-${clerkUserId.toLowerCase().replace(/[^a-z0-9]/g, "-")}`;
}

export async function ensureWorkspaceForUser(clerkUserId: string) {
  const slug = workspaceSlugForUser(clerkUserId);
  const existingWorkspace = await prisma.workspace.findUnique({
    where: { slug },
  });

  if (existingWorkspace) {
    return existingWorkspace;
  }

  try {
    return await prisma.workspace.create({
      data: {
        slug,
        name: DEFAULT_WORKSPACE_NAME,
        createdBy: clerkUserId,
      },
    });
  } catch (error) {
    // Concurrent requests can race here during first sign-in. If another
    // request created the workspace first, read it back instead of failing.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const racedWorkspace = await prisma.workspace.findUnique({
        where: { slug },
      });

      if (racedWorkspace) {
        return racedWorkspace;
      }
    }

    throw error;
  }
}

export async function listProjectsForUser(clerkUserId: string) {
  const projects = await prisma.project.findMany({
    where: {
      createdBy: clerkUserId,
      status: "ACTIVE",
    },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      name: true,
      clientName: true,
      updatedAt: true,
    },
  });

  const pendingByProject = await pendingFeedbackCountsByProject(
    projects.map((p) => p.id),
  );

  return projects.map((p) => ({
    ...p,
    pendingFeedbackCount: pendingByProject.get(p.id) ?? 0,
  }));
}

async function pendingFeedbackCountsByProject(
  projectIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (projectIds.length === 0) return counts;

  const [comments, answers] = await Promise.all([
    prisma.briefComment.findMany({
      where: {
        reviewStatus: "PENDING",
        snapshot: { projectId: { in: projectIds } },
      },
      select: { snapshot: { select: { projectId: true } } },
    }),
    prisma.followUpAnswer.findMany({
      where: {
        reviewStatus: "PENDING",
        snapshot: { projectId: { in: projectIds } },
      },
      select: { snapshot: { select: { projectId: true } } },
    }),
  ]);

  for (const row of comments) {
    const id = row.snapshot.projectId;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  for (const row of answers) {
    const id = row.snapshot.projectId;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

export async function listBundledProjectsForUser(
  clerkUserId: string,
  options: { limit?: number } = {},
) {
  const projects = await listProjectsForUser(clerkUserId);
  const orderedProjects = projects.map((project) => ({
    id: project.id,
    name: project.name,
    clientName: project.clientName,
    updatedAt:
      project.updatedAt instanceof Date
        ? project.updatedAt.toISOString()
        : project.updatedAt,
    pendingFeedbackCount: project.pendingFeedbackCount,
  }));

  const bundledProjects = await bundleProjects(
    typeof options.limit === "number"
      ? orderedProjects.slice(0, options.limit)
      : orderedProjects,
  );

  return { projects: orderedProjects, bundledProjects };
}

async function bundleProjects(projects: ProjectListItem[]) {
  if (projects.length === 0) return [] satisfies BundledProject[];

  const projectIds = projects.map((project) => project.id);

  const sessions = await prisma.intakeSession.findMany({
    where: { projectId: { in: projectIds } },
    orderBy: { createdAt: "asc" },
    select: { id: true, title: true, projectId: true },
  });

  const earliestSessionByProject = new Map<
    string,
    NonNullable<ProjectSessionRef>
  >();
  for (const session of sessions) {
    if (!earliestSessionByProject.has(session.projectId)) {
      earliestSessionByProject.set(session.projectId, {
        id: session.id,
        title: session.title,
      });
    }
  }

  const sessionIds = Array.from(earliestSessionByProject.values()).map(
    (session) => session.id,
  );

  const assets =
    sessionIds.length === 0
      ? []
      : await prisma.sourceAsset.findMany({
          where: { sessionId: { in: sessionIds } },
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            sessionId: true,
            sourceType: true,
            status: true,
            displayLabel: true,
            originalFileName: true,
            mimeType: true,
            ufsUrl: true,
            createdAt: true,
          },
        });

  const assetsBySession = new Map<string, ProjectAssetBundle[]>();
  for (const asset of assets) {
    const bucket = assetsBySession.get(asset.sessionId) ?? [];
    bucket.push({
      id: asset.id,
      sourceType: asset.sourceType,
      status: asset.status,
      displayLabel: asset.displayLabel,
      originalFileName: asset.originalFileName,
      mimeType: asset.mimeType,
      ufsUrl: asset.ufsUrl,
      createdAt: asset.createdAt.toISOString(),
    });
    assetsBySession.set(asset.sessionId, bucket);
  }

  return projects.map((project) => {
    const session = earliestSessionByProject.get(project.id) ?? null;
    return {
      ...project,
      session,
      assets: session ? (assetsBySession.get(session.id) ?? []) : [],
    };
  });
}

type CreateProjectParams = {
  workspaceId: string;
  name: string;
  clientName?: string;
  createdBy: string;
};

export async function createProject(params: CreateProjectParams) {
  return prisma.$transaction(async (tx) => {
    const project = await tx.project.create({
      data: {
        workspaceId: params.workspaceId,
        name: params.name,
        clientName: params.clientName ?? params.name,
        status: "ACTIVE",
        createdBy: params.createdBy,
      },
    });

    const session = await tx.intakeSession.create({
      data: {
        projectId: project.id,
        title: "Initial intake",
        status: "DRAFT",
        createdBy: params.createdBy,
      },
    });

    return { project, session };
  });
}

export async function deleteProject(projectId: string, clerkUserId: string) {
  const project = await prisma.project.findFirst({
    where: {
      id: projectId,
      createdBy: clerkUserId,
      status: "ACTIVE",
    },
    select: {
      id: true,
      sessions: {
        select: {
          sourceAssets: {
            where: {
              utKey: {
                not: null,
              },
            },
            select: {
              utKey: true,
            },
          },
        },
      },
    },
  });

  if (!project) {
    throw new ProjectNotFoundError(projectId);
  }

  const uploadThingKeys = project.sessions
    .flatMap((session) => session.sourceAssets)
    .map((asset) => asset.utKey)
    .filter((utKey): utKey is string => Boolean(utKey));

  if (uploadThingKeys.length > 0) {
    try {
      await deleteStoredFiles(uploadThingKeys);
    } catch (error) {
      throw new ProjectUploadCleanupError(
        error instanceof Error ? error.message : undefined,
      );
    }
  }

  await prisma.project.delete({
    where: {
      id: projectId,
    },
  });
}

export async function updateProject(
  projectId: string,
  clerkUserId: string,
  updates: { name?: string; clientName?: string },
) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, createdBy: clerkUserId, status: "ACTIVE" },
    select: { id: true },
  });
  if (!project) throw new ProjectNotFoundError(projectId);

  return prisma.project.update({
    where: { id: projectId },
    data: {
      ...(updates.name !== undefined ? { name: updates.name } : {}),
      ...(updates.clientName !== undefined
        ? { clientName: updates.clientName }
        : {}),
    },
    select: { id: true, name: true, clientName: true, updatedAt: true },
  });
}
