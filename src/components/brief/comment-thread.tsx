"use client";

import { Check } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { fieldClass } from "@/components/brief/question-block";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/api-client";

interface CommentThreadProps {
  isOpen: boolean;
  onClose: () => void;
  /** Async handler owned by the page. Throw to surface an inline error. */
  onSubmitComment?: (body: string) => Promise<void>;
}

function CommentThread({
  isOpen,
  onClose,
  onSubmitComment,
}: CommentThreadProps) {
  const textareaId = useId();
  const errorId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [commentText, setCommentText] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Move focus into the field when the composer opens.
  useEffect(() => {
    if (isOpen && !submitted) textareaRef.current?.focus();
  }, [isOpen, submitted]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = commentText.trim();
    if (!body || isSubmitting) return;

    setError(null);
    setIsSubmitting(true);
    try {
      await onSubmitComment?.(body);
      setSubmitted(true);
    } catch (err) {
      setError(
        typeof err === "string"
          ? err
          : errorMessage(err, "Something went wrong. Please try again."),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const cancel = () => {
    if (isSubmitting) return;
    onClose();
    setCommentText("");
    setError(null);
  };

  if (submitted) {
    return (
      <div className="mt-4 rounded-md bg-surface-1 px-3 py-2.5">
        <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-fg-3">
          <Check size={14} strokeWidth={2} aria-hidden="true" />
          Your comment
        </p>
        <p className="mt-1 whitespace-pre-wrap text-[14px] leading-relaxed text-fg-2 break-words">
          {commentText}
        </p>
      </div>
    );
  }

  if (!isOpen) return null;

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={(e) => {
        if (e.key === "Escape") cancel();
      }}
      className="mt-4"
    >
      <label htmlFor={textareaId} className="sr-only">
        Comment
      </label>
      <textarea
        ref={textareaRef}
        id={textareaId}
        className={`${fieldClass} min-h-[76px]`}
        rows={3}
        placeholder="What should change, or what's missing?"
        value={commentText}
        onChange={(e) => setCommentText(e.target.value)}
        autoComplete="off"
        disabled={isSubmitting}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
      />
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-[13px] text-danger">
          {error}
        </p>
      )}
      <div className="mt-2 flex justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="md"
          onClick={cancel}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          size="md"
          disabled={isSubmitting || !commentText.trim()}
          aria-busy={isSubmitting}
        >
          {isSubmitting ? "Sending…" : "Send comment"}
        </Button>
      </div>
    </form>
  );
}

export { CommentThread };
