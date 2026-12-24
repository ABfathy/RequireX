"use client";

import { useSyncExternalStore } from "react";

import { cn } from "@/lib/utils";

function subscribeScroll(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}

/**
 * Soft fade over the bottom of the first screen so the product window peeking
 * below the hero dissolves into the fold instead of looking sliced off. It
 * lifts as soon as the page scrolls.
 */
export function FoldFade() {
  const scrolled = useSyncExternalStore(
    subscribeScroll,
    () => window.scrollY > 16,
    () => false,
  );

  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-0 z-10 h-28 bg-linear-to-t from-background via-background/70 to-transparent transition-opacity duration-500 ease-out-app",
        scrolled && "opacity-0",
      )}
    />
  );
}
