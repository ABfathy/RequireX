"use client";

import { MessageSquare } from "lucide-react";
import { useState } from "react";

import { CommentThread } from "@/components/brief/comment-thread";
import { QuestionBlock } from "@/components/brief/question-block";
import { cn } from "@/lib/utils";

import type { BriefCommentSection } from "../../../generated/prisma/client";

export interface Requirement {
  /** Stable key, unique within the brief. */
  id: string;
  /** Display section label, e.g. "Functional Requirements". */
  section: string;
  /** API enum section — maps to the backend BriefCommentSection. */
  commentSection: BriefCommentSection;
  body: string;
  /** Present for ambiguities and follow-up questions. */
  question?: string;
  /** Real UUID when this item maps to a BriefClaim row. */
  claimId?: string;
  /** Real UUID when this item maps to an answerable BriefQuestion row. */
  questionId?: string;
}

interface RequirementCardProps {
  req: Requirement;
  onSubmitComment?: (
    target: {
      section: BriefCommentSection;
      claimId?: string;
      questionId?: string;
    },
    body: string,
  ) => Promise<void>;
  /** Receives the question UUID and answer body. */
  onSubmitAnswer?: (questionId: string, body: string) => Promise<void>;
  /** Hides comment/answer controls once the brief is confirmed or final. */
  readOnly?: boolean;
}

function RequirementCard({
  req,
  onSubmitComment,
  onSubmitAnswer,
  readOnly = false,
}: RequirementCardProps) {
  const [commentOpen, setCommentOpen] = useState(false);
  const [hasComment, setHasComment] = useState(false);

  const handleCommentSubmit = onSubmitComment
    ? async (body: string) => {
        await onSubmitComment(
          {
            section: req.commentSection,
            claimId: req.claimId,
            questionId: req.questionId,
          },
          body,
        );
        setHasComment(true);
      }
    : undefined;

  // Only follow-up questions can be answered; ambiguities take comments.
  const questionId = req.questionId;
  const handleAnswerSubmit =
    !readOnly && onSubmitAnswer && questionId
      ? (body: string) => onSubmitAnswer(questionId, body)
      : undefined;

  const canComment = !readOnly && !!handleCommentSubmit;

  return (
    <li className="group relative border-b border-border py-5 last:border-b-0">
      {hasComment && (
        <span
          aria-hidden="true"
          className="absolute -left-4 top-5 bottom-5 w-0.5 rounded-full bg-accent sm:-left-5"
        />
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-4">
        <div className="min-w-0 flex-1">
          {req.question ? (
            <>
              <p className="text-[15px] font-medium leading-relaxed text-fg-1 text-pretty break-words">
                {req.question}
              </p>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-fg-3 text-pretty break-words">
                {req.body}
              </p>
            </>
          ) : (
            <p className="text-[15px] leading-[1.7] text-fg-2 text-pretty break-words">
              {req.body}
            </p>
          )}
        </div>

        {canComment && (
          <button
            type="button"
            aria-expanded={commentOpen}
            aria-label={commentOpen ? "Close comment" : "Comment on this item"}
            onClick={() => setCommentOpen((open) => !open)}
            className={cn(
              "-ml-2.5 inline-flex h-8 shrink-0 items-center gap-1.5 self-start rounded-md px-2.5 text-[12.5px] text-fg-3 sm:ml-0",
              "transition-[opacity,color,background-color,scale] duration-fast ease-out-app active:scale-[0.96]",
              "hover:bg-surface-2 hover:text-fg-1",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ring",
              // Revealed on hover/focus with a pointer; always visible on touch.
              "sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 sm:focus-visible:opacity-100 [@media(hover:none)]:opacity-100",
              commentOpen && "sm:opacity-100 bg-surface-2 text-fg-1",
            )}
          >
            <MessageSquare size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{commentOpen ? "Close" : "Comment"}</span>
          </button>
        )}
      </div>

      {handleAnswerSubmit && (
        <QuestionBlock onSubmitAnswer={handleAnswerSubmit} />
      )}

      <CommentThread
        isOpen={commentOpen}
        onClose={() => setCommentOpen(false)}
        onSubmitComment={handleCommentSubmit}
      />
    </li>
  );
}

export { RequirementCard };
