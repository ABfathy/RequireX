import type { Requirement } from "@/components/brief/requirement-card";
import type { Revision } from "@/components/brief/revision-panel";

import type {
  BriefClaimSection,
  BriefCommentSection,
  BriefQuestionSection,
  RevisionEventType,
} from "../../../../../generated/prisma/client";

const CLAIM_SECTION_LABEL: Record<BriefClaimSection, string> = {
  SUMMARY: "Summary",
  GOALS: "Goals",
  PROJECT_OVERVIEW: "Project Overview",
  PROJECT_GOALS: "Project Goals",
  MAIN_FEATURES: "Main Features",
  FUNCTIONAL_REQUIREMENTS: "Functional Requirements",
  NON_FUNCTIONAL_REQUIREMENTS: "Non-Functional Requirements",
  USER_FLOWS: "User Flows",
};

const CLAIM_SECTION_TO_COMMENT: Record<BriefClaimSection, BriefCommentSection> =
  {
    SUMMARY: "SUMMARY",
    GOALS: "GOALS",
    PROJECT_OVERVIEW: "PROJECT_OVERVIEW",
    PROJECT_GOALS: "PROJECT_GOALS",
    MAIN_FEATURES: "MAIN_FEATURES",
    FUNCTIONAL_REQUIREMENTS: "FUNCTIONAL_REQUIREMENTS",
    NON_FUNCTIONAL_REQUIREMENTS: "NON_FUNCTIONAL_REQUIREMENTS",
    USER_FLOWS: "USER_FLOWS",
  };

const QUESTION_SECTION_LABEL: Record<BriefQuestionSection, string> = {
  AMBIGUITIES: "Ambiguities",
  FOLLOW_UP_QUESTIONS: "Follow-up questions",
};

const QUESTION_SECTION_TO_COMMENT: Record<
  BriefQuestionSection,
  BriefCommentSection
> = {
  AMBIGUITIES: "AMBIGUITIES",
  FOLLOW_UP_QUESTIONS: "FOLLOW_UP_QUESTIONS",
};

export function claimToRequirement(claim: {
  id: string;
  section: BriefClaimSection;
  text: string;
}): Requirement {
  return {
    id: claim.id,
    section: CLAIM_SECTION_LABEL[claim.section],
    commentSection: CLAIM_SECTION_TO_COMMENT[claim.section],
    body: claim.text,
    claimId: claim.id,
  };
}

export function questionToRequirement(question: {
  id: string;
  section: BriefQuestionSection;
  text: string;
  reason: string;
}): Requirement {
  return {
    id: question.id,
    section: QUESTION_SECTION_LABEL[question.section],
    commentSection: QUESTION_SECTION_TO_COMMENT[question.section],
    body: question.reason,
    question: question.text,
    // Only follow-up questions accept answers; ambiguities take comments.
    questionId:
      question.section === "FOLLOW_UP_QUESTIONS" ? question.id : undefined,
  };
}

function formatRelativeTime(date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH}h ago`;
  return `${Math.floor(diffH / 24)}d ago`;
}

export function revisionToRevision(
  rev: {
    id: string;
    type: RevisionEventType;
    summary: string;
    createdAt: Date;
    snapshotVersion: number | null;
    snapshotDocumentType?: string | null;
  },
  currentSnapshotVersion: number,
  currentSnapshotDocumentType?: string | null,
): Revision {
  const prefix =
    rev.snapshotDocumentType === "FINALIZED_DOCUMENT"
      ? "Finalized Version"
      : "Brief Version";
  return {
    id: rev.id,
    label:
      rev.snapshotVersion != null ? `${prefix} ${rev.snapshotVersion}` : "—",
    time: formatRelativeTime(rev.createdAt),
    msg: rev.summary,
    current:
      rev.snapshotVersion === currentSnapshotVersion &&
      rev.snapshotDocumentType === currentSnapshotDocumentType,
  };
}
