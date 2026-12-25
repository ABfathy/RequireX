"use client";

import { Icons } from "@/components/icons";
import { useThinking } from "@/lib/hooks/use-thinking";
import { cn } from "@/lib/utils";

/** Lets the AI think before briefs, revisions and diagrams. */
export function ThinkingToggle({ disabled }: { disabled?: boolean }) {
  const [thinking, setThinking] = useThinking();

  return (
    <button
      type="button"
      aria-label="Thinking"
      aria-pressed={thinking}
      title={
        thinking
          ? "Thinking is on: slower, more careful answers"
          : "Thinking is off: fastest answers"
      }
      disabled={disabled}
      onClick={() => setThinking(!thinking)}
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-[4px] px-1.5 transition-[color,background-color] duration-[120ms] cursor-pointer",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-ring)]",
        thinking
          ? "bg-[var(--accent-subtle)] text-[var(--accent)]"
          : "text-[var(--fg-tertiary)] hover:bg-[var(--surface-3)] hover:text-[var(--fg-secondary)]",
      )}
    >
      <Icons.Thinking size={13} aria-hidden="true" />
      <span className="text-[11px]">
        {thinking ? "Thinking on" : "Thinking"}
      </span>
    </button>
  );
}
