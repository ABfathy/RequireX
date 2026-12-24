"use client";

export type ExtractStatus = "idle" | "queued" | "running" | "failed";

interface StatusBarProps {
  extractStatus?: ExtractStatus;
}

const STATUS: Record<
  Exclude<ExtractStatus, "idle">,
  { label: string; color: string }
> = {
  queued: { label: "Queued for generation…", color: "var(--info)" },
  running: { label: "Generating brief…", color: "var(--warning)" },
  failed: { label: "Generation failed", color: "var(--danger)" },
};

/**
 * Slim desktop status strip. It only appears while something is happening
 * (queued, generating, failed); at rest the editor has no status chrome.
 */
export function StatusBar({ extractStatus = "idle" }: StatusBarProps) {
  if (extractStatus === "idle") return null;
  const status = STATUS[extractStatus];

  return (
    <div
      role="status"
      className="flex h-6 shrink-0 items-center gap-2 border-t border-border bg-background px-3.5 text-[11px] text-fg-3 max-md:hidden"
    >
      <span
        className="size-1.5 shrink-0 rounded-full"
        style={{ background: status.color }}
        aria-hidden="true"
      />
      {status.label}
    </div>
  );
}
