"use client";

import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useState,
} from "react";

import { cn } from "@/lib/utils";

/** Shared transition for staged reveals; disabled for reduced motion. */
export const REVEAL =
  "transition-[opacity,transform] duration-300 ease-out-app motion-reduce:transition-none";

export function reveal(on: boolean, delayMs = 0): CSSProperties {
  return {
    opacity: on ? 1 : 0,
    transform: on ? "none" : "translateY(6px)",
    transitionDelay: on ? `${delayMs}ms` : "0ms",
  };
}

/** True once the element has scrolled into view (never resets). */
export function useInView(
  ref: RefObject<Element | null>,
  threshold = 0.25,
): boolean {
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setInView(true);
        observer.disconnect();
      },
      { threshold },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, threshold]);

  return inView;
}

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
        REVEAL,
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
