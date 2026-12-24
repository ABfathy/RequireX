/**
 * Ownership checks for internal (signed-in) routes.
 *
 * Every internal resource hangs off a Workspace whose `createdBy` is the
 * owning user. A resource the caller doesn't own is reported as 404 (not 403)
 * so IDs can't be probed for existence.
 */

import { prisma } from "@/lib/prisma";
import { NotFoundError } from "@/server/errors";

const ownedBy = (userId: string) => ({ workspace: { createdBy: userId } });

export async function requireSessionAccess(sessionId: string, userId: string) {
  const session = await prisma.intakeSession.findFirst({
    where: { id: sessionId, project: ownedBy(userId) },
    select: { id: true, projectId: true },
  });
  if (!session) throw new NotFoundError("Session", "SESSION_NOT_FOUND");
  return session;
}

export async function requireSnapshotAccess(
  snapshotId: string,
  userId: string,
) {
  const snapshot = await prisma.briefSnapshot.findFirst({
    where: { id: snapshotId, project: ownedBy(userId) },
    select: { id: true, sessionId: true, projectId: true },
  });
  if (!snapshot) throw new NotFoundError("Snapshot", "SNAPSHOT_NOT_FOUND");
  return snapshot;
}

export async function requireAssetAccess(assetId: string, userId: string) {
  const asset = await prisma.sourceAsset.findFirst({
    where: { id: assetId, session: { project: ownedBy(userId) } },
    select: { id: true, sessionId: true },
  });
  if (!asset) throw new NotFoundError("Source", "ASSET_NOT_FOUND");
  return asset;
}

export async function requireJobAccess(jobId: string, userId: string) {
  const job = await prisma.processingJob.findFirst({
    where: { id: jobId, session: { project: ownedBy(userId) } },
    select: { id: true, sessionId: true },
  });
  if (!job) throw new NotFoundError("Job", "JOB_NOT_FOUND");
  return job;
}
