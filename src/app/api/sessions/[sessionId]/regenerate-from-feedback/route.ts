import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { requireSessionAccess } from "@/server/auth/access";
import { requireInternalAuth } from "@/server/auth/internal";
import { NotFoundError } from "@/server/errors";
import { apiRoute, readJson } from "@/server/http/route";
import { runBriefRevision } from "@/server/services/brief-revision";
import { reviseFinalizedDocumentFromFeedback } from "@/server/services/finalized-documents";

type Ctx = { params: Promise<{ sessionId: string }> };

const InputSchema = z.object({
  snapshotId: z.string().uuid(),
});

async function buildAcceptedFeedbackMessage(
  snapshotId: string,
): Promise<string> {
  const [answers, comments] = await Promise.all([
    prisma.followUpAnswer.findMany({
      where: { snapshotId, reviewStatus: "ACCEPTED" },
      orderBy: { createdAt: "asc" },
      select: {
        body: true,
        question: { select: { text: true } },
      },
    }),
    prisma.briefComment.findMany({
      where: { snapshotId, reviewStatus: "ACCEPTED" },
      orderBy: { createdAt: "asc" },
      select: { section: true, body: true, authorName: true },
    }),
  ]);

  const lines: string[] = [
    "The editor has reviewed client feedback and selected the following items to incorporate:",
  ];

  if (answers.length > 0) {
    lines.push("\nCLIENT ANSWERS (accepted):");
    for (const a of answers) {
      lines.push(`  Q: ${a.question.text}`);
      lines.push(`  A: ${a.body}`);
    }
  }

  if (comments.length > 0) {
    lines.push("\nCLIENT COMMENTS (accepted):");
    for (const c of comments) {
      const by = c.authorName ? ` (${c.authorName})` : "";
      lines.push(`  [${c.section}]${by}: ${c.body}`);
    }
  }

  if (answers.length === 0 && comments.length === 0) {
    lines.push("\nNo feedback was accepted for incorporation.");
  }

  lines.push(
    "\nPlease update the brief to incorporate the accepted feedback while ignoring any declined items.",
  );

  return lines.join("\n");
}

export const POST = apiRoute<Ctx>(
  "api.sessions.regenerate-from-feedback.post",
  async (request, { params }) => {
    const auth = await requireInternalAuth();
    const { sessionId } = await params;
    await requireSessionAccess(sessionId, auth.clerkUserId);
    const { snapshotId } = await readJson(request, InputSchema);

    const snapshot = await prisma.briefSnapshot.findFirst({
      where: { id: snapshotId, session: { id: sessionId } },
      select: { id: true, documentType: true },
    });
    if (!snapshot) throw new NotFoundError("Snapshot", "SNAPSHOT_NOT_FOUND");

    const userMessage = await buildAcceptedFeedbackMessage(snapshotId);

    const newSnapshot =
      snapshot.documentType === "FINALIZED_DOCUMENT"
        ? await reviseFinalizedDocumentFromFeedback({
            sessionId,
            snapshotId,
            userMessage,
            requestedBy: auth.clerkUserId,
          })
        : await runBriefRevision({
            sessionId,
            snapshotId,
            userMessage,
            requestedBy: auth.clerkUserId,
          });

    return NextResponse.json({ ok: true, snapshotId: newSnapshot.snapshotId });
  },
  { fallbackMessage: "Regeneration failed. Please try again." },
);
