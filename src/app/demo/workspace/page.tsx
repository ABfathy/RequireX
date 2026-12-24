import { EditorShell } from "@/components/editor/editor-shell";

import { demoWorkspaceData } from "../_data";

// Rendered per request so the demo's timestamps stay current.
export const dynamic = "force-dynamic";

export default function DemoWorkspacePage() {
  const demo = demoWorkspaceData();

  return (
    <EditorShell
      projects={[demo.project]}
      activeProjectId={demo.project.id}
      session={demo.session}
      initialSources={demo.sources}
      initialProjectCache={{
        [demo.project.id]: { session: demo.session, sources: demo.sources },
      }}
      lines={demo.lines}
      hasSnapshot
      initialSnapshotId={demo.snapshotId}
      initialDocumentType="GENERATED_BRIEF"
      initialDiagrams={demo.diagrams}
      initialRevisions={demo.revisions}
      isDemo
    />
  );
}
