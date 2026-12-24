"use client";

import { Check } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/api-client";

interface QuestionBlockProps {
  /** Async handler owned by the page. Throw to surface an inline error. */
  onSubmitAnswer: (answer: string) => Promise<void>;
}

const fieldClass =
  "w-full resize-y rounded-md border border-border bg-surface-1 px-3 py-2 font-sans text-[14px] leading-relaxed text-fg-1 placeholder:text-fg-4 transition-[border-color,box-shadow] duration-fast ease-out-app focus-visible:border-border-focus focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ring disabled:opacity-50";

/** Answer field for a follow-up question. */
function QuestionBlock({ onSubmitAnswer }: QuestionBlockProps) {
  const textareaId = useId();
  const errorId = useId();
  const [answerText, setAnswerText] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = answerText.trim();
    if (!body || isSubmitting) return;

    setError(null);
    setIsSubmitting(true);
    try {
      await onSubmitAnswer(body);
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

  if (submitted) {
    return (
      <div className="mt-4 rounded-md bg-surface-1 px-3 py-2.5">
        <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-success">
          <Check size={14} strokeWidth={2} aria-hidden="true" />
          Answer sent
        </p>
        <p className="mt-1 whitespace-pre-wrap text-[14px] leading-relaxed text-fg-2 break-words">
          {answerText}
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-4">
      <label
        htmlFor={textareaId}
        className="text-[12.5px] font-medium text-fg-3"
      >
        Your answer
      </label>
      <textarea
        id={textareaId}
        className={`${fieldClass} mt-1.5 min-h-[76px]`}
        rows={3}
        placeholder="Type your answer…"
        value={answerText}
        onChange={(e) => setAnswerText(e.target.value)}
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
      {answerText.trim() && (
        <div className="mt-2 flex justify-end">
          <Button
            type="submit"
            size="md"
            disabled={isSubmitting}
            aria-busy={isSubmitting}
          >
            {isSubmitting ? "Sending…" : "Send answer"}
          </Button>
        </div>
      )}
    </form>
  );
}

export { fieldClass, QuestionBlock };
