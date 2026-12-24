import type { CSSProperties, ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Elevated card that floats over a window in a showcase composition. */
export function FloatingPane({
  className,
  style,
  children,
}: {
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-border bg-surface-2 shadow-lg",
        className,
      )}
      style={style}
    >
      {children}
    </div>
  );
}

/** Main window chrome: rounded frame with a slim header row. */
export function ShowcaseWindow({
  header,
  className,
  children,
}: {
  header: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-border bg-background shadow-lg",
        className,
      )}
    >
      <div className="flex h-9 items-center gap-1.5 border-b border-border px-4 text-[11.5px]">
        {header}
      </div>
      {children}
    </div>
  );
}
