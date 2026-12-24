-- BriefDiagram was added to schema.prisma without a migration (it was
-- applied with `prisma db push`). Written idempotently so it is safe on
-- databases that already have the table and on fresh ones.

DO $$ BEGIN
    CREATE TYPE "DiagramType" AS ENUM ('FLOWCHART', 'SEQUENCE', 'ARCHITECTURE', 'ACTIVITY', 'USER_JOURNEY');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "BriefDiagram" (
    "id" UUID NOT NULL,
    "snapshotId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "diagramType" "DiagramType" NOT NULL,
    "title" TEXT NOT NULL,
    "mermaidCode" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BriefDiagram_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "BriefDiagram_snapshotId_createdAt_idx" ON "BriefDiagram"("snapshotId", "createdAt");

CREATE INDEX IF NOT EXISTS "BriefDiagram_sessionId_createdAt_idx" ON "BriefDiagram"("sessionId", "createdAt");

DO $$ BEGIN
    ALTER TABLE "BriefDiagram" ADD CONSTRAINT "BriefDiagram_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "BriefSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "BriefDiagram" ADD CONSTRAINT "BriefDiagram_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "IntakeSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
