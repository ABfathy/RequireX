/**
 * One fictional engagement shared by both demo pages, so the internal
 * workspace and the client review show the same brief. Shapes mirror what
 * the real app produces for a generated brief (Summary, Goals, Ambiguities,
 * Follow-up Questions). Timestamps are relative to the request time.
 */
import type { DiagramItem } from "@/components/editor/diagrams-shell";
import type { DocLineData } from "@/components/editor/doc-view";
import type { SnapshotSummary } from "@/components/editor/editor-shell";
import type { ProjectListItem } from "@/components/editor/project-sidebar";
import type { SourceItem } from "@/components/editor/right-pane";
import type { PublicBriefViewData } from "@/server/services/public-review";

import type {
  BriefClaimSection,
  BriefConfidence,
  BriefQuestionSection,
} from "../../../generated/prisma/client";

const MINUTE = 60_000;

const PROJECT = {
  id: "demo-proj-1",
  name: "Softworks Retail App",
  clientName: "Softworks",
};
const SESSION = { id: "demo-session", title: "Retail ordering intake" };
const SNAPSHOT_ID = "demo-snap-2";
const SNAPSHOT_VERSION = 2;

const SOURCES = [
  {
    id: "demo-src-1",
    label: "Client WhatsApp summary",
    sourceType: "TEXT",
    minutesAgo: 190,
  },
  {
    id: "demo-src-2",
    label: "Retail requirements deck.pdf",
    sourceType: "PDF",
    minutesAgo: 186,
  },
  {
    id: "demo-src-3",
    label: "Voice note from Priya",
    sourceType: "AUDIO",
    minutesAgo: 181,
  },
  {
    id: "demo-src-4",
    label: "Current spreadsheet flow.png",
    sourceType: "IMAGE",
    minutesAgo: 178,
  },
] as const satisfies ReadonlyArray<{
  id: string;
  label: string;
  sourceType: SourceItem["sourceType"];
  minutesAgo: number;
}>;

type SourceId = (typeof SOURCES)[number]["id"];
type Evidence = { source: SourceId; quote: string };

const CLAIMS: Array<{
  id: string;
  section: BriefClaimSection;
  text: string;
  confidence: BriefConfidence;
  evidence: Evidence[];
}> = [
  {
    id: "demo-claim-1",
    section: "SUMMARY",
    text: "Softworks wants a mobile-first ordering app that lets store managers and sales staff place, approve, and track product orders across all of their store locations.",
    confidence: "HIGH",
    evidence: [
      {
        source: "demo-src-1",
        quote:
          "They want something the store managers can actually use on their phones to order stock.",
      },
    ],
  },
  {
    id: "demo-claim-2",
    section: "SUMMARY",
    text: "It replaces a shared spreadsheet and email approval chain, and must keep working offline in stores with unreliable Wi-Fi, syncing when the connection returns.",
    confidence: "HIGH",
    evidence: [
      {
        source: "demo-src-4",
        quote: "Orders tab → manager emails approval → head office re-keys it.",
      },
      {
        source: "demo-src-3",
        quote: "Half our warehouses lose Wi-Fi every afternoon.",
      },
    ],
  },
  {
    id: "demo-claim-3",
    section: "SUMMARY",
    text: "Core features: order creation with product search and supplier selection, a configurable approval workflow, live stock levels per store, and weekly sales and order reports.",
    confidence: "MEDIUM",
    evidence: [
      {
        source: "demo-src-2",
        quote: "Phase 1 scope: ordering, approvals, stock view, reporting.",
      },
    ],
  },
  {
    id: "demo-claim-4",
    section: "GOALS",
    text: "Cut the time to place an order from about 45 minutes to under 5 by removing manual spreadsheet entry and email approvals.",
    confidence: "HIGH",
    evidence: [
      {
        source: "demo-src-3",
        quote: "Right now an order takes the better part of an hour.",
      },
    ],
  },
  {
    id: "demo-claim-5",
    section: "GOALS",
    text: "Give managers real-time stock visibility across every location so they can reorder without calling head office.",
    confidence: "HIGH",
    evidence: [
      {
        source: "demo-src-2",
        quote: "Managers should see stock for every store, not just theirs.",
      },
    ],
  },
  {
    id: "demo-claim-6",
    section: "GOALS",
    text: "Success means pages load in under 2 seconds for 200 concurrent users, with 99.5% monthly uptime.",
    confidence: "MEDIUM",
    evidence: [
      {
        source: "demo-src-2",
        quote: "Target: <2s response at peak, 99.5% availability.",
      },
    ],
  },
];

const QUESTIONS: Array<{
  id: string;
  section: BriefQuestionSection;
  text: string;
  reason: string;
  evidence: Evidence[];
}> = [
  {
    id: "demo-q-1",
    section: "AMBIGUITIES",
    text: "When two devices edit the same stock record offline and then sync, which change should win?",
    reason:
      "Offline sync is required, but no conflict rule was given. This affects the accuracy of shared inventory.",
    evidence: [
      {
        source: "demo-src-3",
        quote: "It just needs to sync up when they're back online.",
      },
    ],
  },
  {
    id: "demo-q-2",
    section: "AMBIGUITIES",
    text: "Does each store keep its own stock count, or do stores draw from one shared warehouse pool?",
    reason:
      "The sources mention both “store inventory” and “central warehouse stock” without saying how they relate.",
    evidence: [
      { source: "demo-src-1", quote: "…check store inventory first…" },
      { source: "demo-src-3", quote: "…pull it from central stock." },
    ],
  },
  {
    id: "demo-q-3",
    section: "FOLLOW_UP_QUESTIONS",
    text: "Which BI tools do regional managers use today, if any, that reports should export to?",
    reason:
      "Reports must be exportable, but no target was named. A native connector is much more work than CSV.",
    evidence: [
      {
        source: "demo-src-2",
        quote: "Reports exportable for regional managers.",
      },
    ],
  },
  {
    id: "demo-q-4",
    section: "FOLLOW_UP_QUESTIONS",
    text: "Who should approve orders above a certain value — the store manager or a regional manager?",
    reason:
      "The approval workflow is “configurable”, but the default approval chain isn't described.",
    evidence: [
      {
        source: "demo-src-4",
        quote: "Manager approves (big orders → regional?)",
      },
    ],
  },
];

const DIAGRAM = {
  id: "demo-diagram-1",
  diagramType: "FLOWCHART" as const,
  title: "Order approval flow",
  description:
    "From draft to dispatch, including the offline queue used when a store loses connection.",
  mermaidCode: `flowchart TD
    staff([Store staff]) -->|Creates order| draft[Draft order]
    draft --> online{Online?}
    online -->|No| queue[(Local queue)]
    queue -->|Syncs on reconnect| review
    online -->|Yes| review[Manager review]
    review -->|Approve| confirmed[Order confirmed]
    review -->|Reject| draft
    confirmed --> dispatch[Sent to supplier]
    dispatch --> stock([Stock updated])`,
};

const SECTION_LABELS: Record<BriefClaimSection | BriefQuestionSection, string> =
  {
    SUMMARY: "Summary",
    GOALS: "Goals",
    PROJECT_OVERVIEW: "Project Overview",
    PROJECT_GOALS: "Project Goals",
    MAIN_FEATURES: "Main Features",
    FUNCTIONAL_REQUIREMENTS: "Functional Requirements",
    NON_FUNCTIONAL_REQUIREMENTS: "Non-Functional Requirements",
    USER_FLOWS: "User Flows",
    AMBIGUITIES: "Ambiguities",
    FOLLOW_UP_QUESTIONS: "Follow-up Questions",
  };

const sourceNumber = (id: SourceId) =>
  SOURCES.findIndex((s) => s.id === id) + 1;
const sourceLabel = (id: SourceId) =>
  SOURCES.find((s) => s.id === id)?.label ?? "";

function toEvidence(evidence: Evidence[]) {
  return evidence.map((e) => ({
    sourceId: e.source,
    ref: `S${sourceNumber(e.source)}`,
    quote: e.quote,
    sourceName: sourceLabel(e.source),
  }));
}

const iso = (now: number, minutesAgo: number) =>
  new Date(now - minutesAgo * MINUTE).toISOString();

/** Same line format as snapshotToDocLines() for a generated brief. */
function docLines(): DocLineData[] {
  const lines: DocLineData[] = [];
  let lineNum = 1;

  lines.push({
    lineNum: lineNum++,
    type: "meta",
    text: `Brief Version ${SNAPSHOT_VERSION}`,
    tags: ["shared"],
    small: true,
  });
  lines.push({ lineNum: 0, type: "blank" });

  for (const section of ["SUMMARY", "GOALS"] as const) {
    lines.push({
      lineNum: lineNum++,
      type: "h2",
      text: SECTION_LABELS[section],
    });
    CLAIMS.filter((c) => c.section === section).forEach((claim, index) => {
      lines.push({
        lineNum: lineNum++,
        type: "body",
        text: claim.text,
        reqId: claim.id,
        reqType: "claim",
        section: claim.section,
        orderIndex: index + 1,
        tags: [claim.confidence.toLowerCase()],
        evidence: toEvidence(claim.evidence),
      });
    });
    lines.push({ lineNum: 0, type: "blank" });
  }

  for (const section of ["AMBIGUITIES", "FOLLOW_UP_QUESTIONS"] as const) {
    lines.push({
      lineNum: lineNum++,
      type: "h2",
      text: SECTION_LABELS[section],
    });
    for (const question of QUESTIONS.filter((q) => q.section === section)) {
      lines.push({
        lineNum: lineNum++,
        type: "body",
        text: question.text,
        reqId: question.id,
        reqType: "question",
        tags: ["open"],
        evidence: toEvidence(question.evidence),
      });
      lines.push({
        lineNum: lineNum++,
        type: "body",
        text: question.reason,
        small: true,
      });
    }
    lines.push({ lineNum: 0, type: "blank" });
  }

  return lines;
}

export function demoWorkspaceData(now: number = Date.now()) {
  const sources: SourceItem[] = SOURCES.map((s) => ({
    id: s.id,
    label: s.label,
    sourceType: s.sourceType,
    status: "PROCESSED",
    createdAt: iso(now, s.minutesAgo),
  }));

  const project: ProjectListItem = {
    ...PROJECT,
    updatedAt: iso(now, 12),
  };

  const diagrams: DiagramItem[] = [
    {
      ...DIAGRAM,
      snapshotId: SNAPSHOT_ID,
      createdAt: iso(now, 40),
    },
  ];

  const revisions: SnapshotSummary[] = [
    {
      eventId: "demo-rev-3",
      id: null,
      version: null,
      documentType: null,
      snapshotStatus: null,
      type: "CLIENT_COMMENT_ADDED",
      summary: "Priya commented on Goals.",
      createdAt: iso(now, 12),
      trigger: null,
      userMessage: null,
      feedbackBody:
        "Offline ordering is a must-have for the warehouses, please don't de-scope it.",
      feedbackAuthor: "Priya Raman",
    },
    {
      eventId: "demo-rev-2",
      id: SNAPSHOT_ID,
      version: SNAPSHOT_VERSION,
      documentType: "GENERATED_BRIEF",
      snapshotStatus: "SHARED",
      type: "REGENERATED",
      summary: "Added the voice note and clarified offline requirements.",
      createdAt: iso(now, 45),
      trigger: null,
      userMessage: null,
    },
    {
      eventId: "demo-rev-1",
      id: "demo-snap-1",
      version: 1,
      documentType: "GENERATED_BRIEF",
      snapshotStatus: "DRAFT",
      type: "GENERATED",
      summary: "Generated from the WhatsApp summary and requirements deck.",
      createdAt: iso(now, 170),
      trigger: null,
      userMessage: null,
    },
  ];

  return {
    project,
    session: SESSION,
    sources,
    lines: docLines(),
    snapshotId: SNAPSHOT_ID,
    diagrams,
    revisions,
  };
}

export function demoBriefData(now: number = Date.now()): PublicBriefViewData {
  return {
    shareToken: "demo",
    snapshot: {
      id: SNAPSHOT_ID,
      version: SNAPSHOT_VERSION,
      documentType: "GENERATED_BRIEF",
      status: "SHARED",
      createdAt: new Date(now - 45 * MINUTE),
    },
    project: PROJECT,
    claims: CLAIMS.map((claim, index) => ({
      id: claim.id,
      section: claim.section,
      orderIndex: index + 1,
      text: claim.text,
      confidence: claim.confidence,
    })),
    questions: QUESTIONS.map((question, index) => ({
      id: question.id,
      section: question.section,
      orderIndex: index + 1,
      text: question.text,
      reason: question.reason,
      status: "OPEN",
      answerText: null,
    })),
    comments: [],
    revisions: [
      {
        id: "demo-rev-1",
        type: "GENERATED",
        summary: "Generated from the WhatsApp summary and requirements deck.",
        createdAt: new Date(now - 170 * MINUTE),
        snapshotVersion: 1,
        snapshotDocumentType: "GENERATED_BRIEF",
      },
      {
        id: "demo-rev-2",
        type: "REGENERATED",
        summary: "Added the voice note and clarified offline requirements.",
        createdAt: new Date(now - 45 * MINUTE),
        snapshotVersion: SNAPSHOT_VERSION,
        snapshotDocumentType: "GENERATED_BRIEF",
      },
    ],
    diagrams: [{ ...DIAGRAM, createdAt: new Date(now - 40 * MINUTE) }],
  };
}
