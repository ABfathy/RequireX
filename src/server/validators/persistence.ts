type SnapshotTargetInput = {
  snapshotId: string;
  claimId?: string | null;
  claimSnapshotId?: string | null;
  questionId?: string | null;
  questionSnapshotId?: string | null;
};

export function assertCommentSnapshotConsistency(input: SnapshotTargetInput) {
  if (input.claimId && input.claimSnapshotId !== input.snapshotId) {
    throw new Error(
      "BriefComment claim target must belong to the same snapshot.",
    );
  }

  if (input.questionId && input.questionSnapshotId !== input.snapshotId) {
    throw new Error(
      "BriefComment question target must belong to the same snapshot.",
    );
  }
}

export function assertFollowUpAnswerConsistency(input: {
  snapshotId: string;
  questionSnapshotId: string;
  questionSection: string;
}) {
  if (input.questionSnapshotId !== input.snapshotId) {
    throw new Error(
      "FollowUpAnswer question must belong to the same snapshot.",
    );
  }
}
