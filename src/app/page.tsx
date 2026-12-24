import { Show, SignInButton, SignUpButton, UserButton } from "@clerk/nextjs";
import Link from "next/link";

import { RxLogo } from "@/components/icons";
import {
  FinalizedScreen,
  RevisionsScreen,
} from "@/components/landing/feature-screens";
import { FoldFade } from "@/components/landing/hero-fold";
import { ProductShowcase } from "@/components/landing/product-showcase";
import { PrefetchApp } from "@/components/prefetch-app";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { isLocalAuth } from "@/lib/auth/mode";
import { cn } from "@/lib/utils";

export default function HomePage() {
  return (
    <main className="relative min-h-screen bg-background px-5 pb-24 sm:px-8 sm:pb-32">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <FoldFade />

      {/* Leaves room for the product window to peek above the fold. */}
      <section className="flex min-h-[calc(100svh-clamp(200px,30svh,300px))] flex-col items-center justify-center py-14">
        <div className="w-full max-w-[480px]">
          <div className="mb-8 flex items-center gap-2.5">
            <RxLogo size={28} className="text-accent" />
            <span className="text-[17px] font-semibold tracking-[-0.01em] text-fg-1">
              RequireX
            </span>
          </div>

          <h1 className="mb-4 text-[33px] leading-[1.15] font-semibold tracking-[-0.02em] text-balance text-fg-1">
            Requirements engineering,{" "}
            <span className="text-accent">without the chaos.</span>
          </h1>

          <p className="mb-8 text-[15px] leading-[1.65] text-pretty text-fg-3">
            Ingest PDFs, transcripts, audio, and images. RequireX extracts,
            structures, and traces every requirement, then shares a clean brief
            your clients can actually review.
          </p>

          <div className="flex items-center gap-2">
            {isLocalAuth ? <LocalAuthCtas /> : <ClerkAuthCtas />}
          </div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-[1120px]">
        <ProductShowcase />

        <section
          aria-label="How it works"
          className="mt-20 grid gap-8 sm:mt-28 sm:grid-cols-3 sm:gap-10"
        >
          {STEPS.map((step) => (
            <div key={step.title} className="border-t border-border pt-5">
              <h2 className="text-[14px] font-medium text-fg-1">
                {step.title}
              </h2>
              <p className="mt-2 text-[13.5px] leading-[1.6] text-pretty text-fg-3">
                {step.body}
              </p>
            </div>
          ))}
        </section>

        <FeatureRow
          title="See exactly what changed"
          body="Every regeneration is saved as a revision. Compare any two versions line by line before you send them to the client."
        >
          <RevisionsScreen />
        </FeatureRow>

        <FeatureRow
          reverse
          title="Finalize into a full spec"
          body="Once the client confirms, turn the brief into a finalized document with features, functional and non-functional requirements, ready to export as a PDF."
        >
          <FinalizedScreen />
        </FeatureRow>
      </div>
    </main>
  );
}

function FeatureRow({
  title,
  body,
  reverse,
  children,
}: {
  title: string;
  body: string;
  reverse?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "mt-24 grid items-center gap-10 sm:mt-32 lg:gap-16",
        reverse
          ? "lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]"
          : "lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]",
      )}
    >
      <div className={cn("max-w-[420px]", reverse && "lg:order-2")}>
        <h2 className="text-[21px] leading-[1.25] font-semibold tracking-[-0.01em] text-balance text-fg-1">
          {title}
        </h2>
        <p className="mt-3 text-[15px] leading-[1.65] text-pretty text-fg-3">
          {body}
        </p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

const STEPS = [
  {
    title: "Drop in anything",
    body: "Call recordings, PDFs, chat exports and screenshots. RequireX transcribes and reads all of it.",
  },
  {
    title: "Get a brief you can trace",
    body: "Every requirement links back to the source it came from, and gaps become questions instead of guesses.",
  },
  {
    title: "Review it with your client",
    body: "Share one link. Clients comment, answer open questions and confirm the brief.",
  },
];

function ClerkAuthCtas() {
  return (
    <>
      <Show when="signed-out">
        <SignUpButton mode="redirect">
          <Button
            className="inline-flex items-center justify-center h-[34px] px-4 rounded-[6px] text-[13px] font-medium transition-colors duration-[120ms] hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)] cursor-pointer"
            style={{
              background: "var(--accent)",
              color: "var(--accent-fg)",
              touchAction: "manipulation",
            }}
          >
            Get Started
          </Button>
        </SignUpButton>
        <SignInButton mode="redirect">
          <Button
            className="inline-flex items-center justify-center h-[34px] px-4 rounded-[6px] text-[13px] font-medium transition-colors duration-[120ms] border hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)] cursor-pointer"
            style={{
              background: "transparent",
              color: "var(--fg-secondary)",
              borderColor: "var(--border-strong)",
              touchAction: "manipulation",
            }}
          >
            Sign In
          </Button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <PrefetchApp />
        <Link
          href="/app"
          className="inline-flex items-center justify-center h-[34px] px-4 rounded-[6px] text-[13px] font-medium transition-colors duration-[120ms] hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]"
          style={{
            background: "var(--accent)",
            color: "var(--accent-fg)",
          }}
        >
          Open Workspace
        </Link>
        <UserButton />
      </Show>
    </>
  );
}

/** Local single-user mode: there's nothing to sign in to. */
function LocalAuthCtas() {
  return (
    <>
      <PrefetchApp />
      <Link
        href="/app"
        className="inline-flex items-center justify-center h-[34px] px-4 rounded-[6px] text-[13px] font-medium transition-colors duration-[120ms] hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]"
        style={{
          background: "var(--accent)",
          color: "var(--accent-fg)",
        }}
      >
        Open Workspace
      </Link>
    </>
  );
}
