"use client";

import "./globals.css";

import { useEffect } from "react";

import { StatusScreen } from "@/components/status-screen";
import { buttonVariants } from "@/components/ui/button";

/** Replaces the root layout when it fails, so it renders its own html/body. */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const message =
    process.env.NODE_ENV === "development" && error.message
      ? error.message.slice(0, 300)
      : "RequireX couldn't load. Please try again in a moment.";

  return (
    <html lang="en" data-theme="dark" style={{ colorScheme: "dark" }}>
      <body className="antialiased font-sans">
        <StatusScreen title="Something went wrong" message={message}>
          <button
            type="button"
            onClick={reset}
            className={buttonVariants({ size: "md" })}
          >
            Try again
          </button>
        </StatusScreen>
      </body>
    </html>
  );
}
