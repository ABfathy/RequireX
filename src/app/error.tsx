"use client";

import Link from "next/link";
import { useEffect } from "react";

import { StatusScreen } from "@/components/status-screen";
import { buttonVariants } from "@/components/ui/button";

/**
 * Raw error messages can contain internals, so they are only shown in
 * development. The digest is logged to the console for debugging; it is
 * also in the server logs.
 */
export default function RootError({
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
      : "This page hit an unexpected problem. Try again, or head back home.";

  return (
    <StatusScreen title="Something went wrong" message={message}>
      <button
        type="button"
        onClick={reset}
        className={buttonVariants({ size: "md" })}
      >
        Try again
      </button>
      <Link
        href="/"
        className={buttonVariants({ variant: "secondary", size: "md" })}
      >
        Go home
      </Link>
    </StatusScreen>
  );
}
