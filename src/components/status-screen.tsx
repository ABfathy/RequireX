import { RxLogo } from "@/components/rx-logo";
import { cn } from "@/lib/utils";

/**
 * Centered full-page message used by error, not-found and invalid-link
 * screens. Deliberately quiet: logo, one heading, one sentence, actions.
 */
export function StatusScreen({
  title,
  message,
  children,
  className,
}: {
  title: string;
  message: string;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <main
      className={cn(
        "flex min-h-dvh items-center justify-center bg-background px-6 py-12",
        className,
      )}
    >
      <div className="flex w-full max-w-sm flex-col items-center text-center">
        <RxLogo size={32} className="text-fg-3" />
        <h1 className="mt-6 text-[19px] font-semibold tracking-[-0.02em] text-fg-1 text-balance">
          {title}
        </h1>
        <p className="mt-2 text-[14px] leading-relaxed text-fg-3 text-pretty">
          {message}
        </p>
        {children && (
          <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
            {children}
          </div>
        )}
      </div>
    </main>
  );
}
