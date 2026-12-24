"use client";

import { Check, History, Moon, Sun } from "lucide-react";
import Link from "next/link";

import { RxLogo } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ClientHeaderProps {
  projectName: string;
  /** Follow-up questions still waiting for an answer. */
  openQuestions: number;
  revOpen: boolean;
  theme: "dark" | "light" | null;
  onToggleRev: () => void;
  onToggleTheme: () => void;
  isConfirming?: boolean;
  isConfirmed?: boolean;
  onSubmitConfirmation?: () => void;
  showConfirmationControls?: boolean;
}

const iconButtonClass =
  "inline-grid size-9 shrink-0 place-items-center rounded-md text-fg-3 transition-[color,background-color,scale] duration-fast ease-out-app hover:bg-surface-2 hover:text-fg-1 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ring";

function ClientHeader({
  projectName,
  openQuestions,
  revOpen,
  theme,
  onToggleRev,
  onToggleTheme,
  isConfirming,
  isConfirmed,
  onSubmitConfirmation,
  showConfirmationControls = true,
}: ClientHeaderProps) {
  return (
    <header className="flex h-14 min-w-0 shrink-0 items-center gap-2 border-b border-border bg-background px-3 sm:gap-3 sm:px-6">
      <Link
        href="/"
        aria-label="RequireX home"
        className="flex shrink-0 items-center gap-2 rounded-md p-1 text-[14px] font-semibold tracking-[-0.015em] text-fg-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ring"
      >
        <RxLogo size={22} className="text-accent" />
        <span className="hidden sm:inline" translate="no">
          RequireX
        </span>
      </Link>

      <span aria-hidden="true" className="hidden h-5 w-px bg-border sm:block" />

      <p className="min-w-0 flex-1 truncate text-[14px] text-fg-2">
        {projectName}
      </p>

      {showConfirmationControls && !isConfirmed && openQuestions > 0 && (
        <p className="hidden shrink-0 text-[13px] text-fg-3 tabular-nums md:block">
          {openQuestions} {openQuestions === 1 ? "question" : "questions"} to
          answer
        </p>
      )}

      <button
        type="button"
        aria-label="Revision history"
        aria-pressed={revOpen}
        onClick={onToggleRev}
        className={cn(iconButtonClass, revOpen && "bg-surface-2 text-fg-1")}
      >
        <History size={17} strokeWidth={1.75} aria-hidden="true" />
      </button>

      <button
        type="button"
        aria-label={
          theme === "light" ? "Switch to dark mode" : "Switch to light mode"
        }
        onClick={onToggleTheme}
        className={iconButtonClass}
        suppressHydrationWarning
      >
        {theme === null ? (
          <span aria-hidden="true" className="size-[17px]" />
        ) : theme === "dark" ? (
          <Sun size={17} strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <Moon size={17} strokeWidth={1.75} aria-hidden="true" />
        )}
      </button>

      {showConfirmationControls &&
        (isConfirmed ? (
          <Button variant="secondary" size="md" className="shrink-0" disabled>
            <Check size={15} aria-hidden="true" />
            Confirmed
          </Button>
        ) : (
          <Button
            size="md"
            className="shrink-0"
            disabled={isConfirming}
            aria-busy={isConfirming}
            onClick={onSubmitConfirmation}
          >
            {isConfirming ? (
              "Confirming…"
            ) : (
              <>
                <span className="sm:hidden">Confirm</span>
                <span className="hidden sm:inline">Confirm brief</span>
              </>
            )}
          </Button>
        ))}
    </header>
  );
}

export { ClientHeader };
