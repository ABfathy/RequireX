"use client";

import { Check, Download } from "lucide-react";
import { useEffect, useState } from "react";

import {
  type Requirement,
  RequirementCard,
} from "@/components/brief/requirement-card";
import { MermaidDiagram } from "@/components/diagram/mermaid-diagram";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import type { BriefCommentSection } from "../../../generated/prisma/client";

export interface ClientDiagram {
  id: string;
  title: string;
  description: string | null;
  mermaidCode: string;
}

const DIAGRAMS_SECTION = "Diagrams";

function sectionId(section: string) {
  return section.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

/** Tracks which section is currently at the top of the reading area. */
function useActiveSection(ids: string[]) {
  const [active, setActive] = useState<string | null>(ids[0] ?? null);
  const key = ids.join("|");

  useEffect(() => {
    const elements = key
      .split("|")
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-80px 0px -65% 0px" },
    );
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [key]);

  return active;
}

function SectionNav({
  sections,
  active,
  variant,
}: {
  sections: string[];
  active: string | null;
  variant: "sidebar" | "chips";
}) {
  if (variant === "sidebar") {
    return (
      <nav aria-label="Sections" className="sticky top-10">
        <p className="mb-3 text-[12.5px] font-medium text-fg-3">Contents</p>
        <ul className="flex flex-col gap-0.5 border-l border-border">
          {sections.map((section) => {
            const id = sectionId(section);
            const isActive = active === id;
            return (
              <li key={section}>
                <a
                  href={`#${id}`}
                  aria-current={isActive ? "location" : undefined}
                  className={cn(
                    "-ml-px block border-l py-1.5 pl-3 text-[13px] leading-snug transition-[color,border-color] duration-fast ease-out-app",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:rounded-sm",
                    isActive
                      ? "border-accent text-fg-1"
                      : "border-transparent text-fg-3 hover:text-fg-1",
                  )}
                >
                  {section}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <nav
      aria-label="Sections"
      className="sticky top-0 z-10 -mx-5 mb-2 border-b border-border bg-background/90 px-5 backdrop-blur-md sm:-mx-8 sm:px-8 lg:hidden"
    >
      <ul className="no-scrollbar -mr-5 flex gap-1 overflow-x-auto py-2 pr-5 sm:-mr-8 sm:pr-8">
        {sections.map((section) => {
          const id = sectionId(section);
          const isActive = active === id;
          return (
            <li key={section} className="shrink-0">
              <a
                href={`#${id}`}
                aria-current={isActive ? "location" : undefined}
                className={cn(
                  "flex h-8 items-center whitespace-nowrap rounded-full px-3 text-[13px] transition-[color,background-color] duration-fast ease-out-app",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ring",
                  isActive
                    ? "bg-surface-2 text-fg-1"
                    : "text-fg-3 hover:text-fg-1",
                )}
              >
                {section}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

interface ClientDocProps {
  title: string;
  /** One short line under the title, e.g. "Requirements brief · Version 2". */
  subtitle: string;
  requirements: Requirement[];
  diagrams?: ClientDiagram[];
  onSubmitComment?: (
    target: {
      section: BriefCommentSection;
      claimId?: string;
      questionId?: string;
    },
    body: string,
  ) => Promise<void>;
  onSubmitAnswer?: (questionId: string, body: string) => Promise<void>;
  onDownloadPdf?: () => void;
  isConfirming?: boolean;
  isConfirmed?: boolean;
  confirmError?: string | null;
  onSubmitConfirmation?: () => void;
  showConfirmationControls?: boolean;
}

function ClientDoc({
  title,
  subtitle,
  requirements,
  diagrams = [],
  onSubmitComment,
  onSubmitAnswer,
  onDownloadPdf,
  isConfirming,
  isConfirmed,
  confirmError,
  onSubmitConfirmation,
  showConfirmationControls = true,
}: ClientDocProps) {
  const requirementSections = [...new Set(requirements.map((r) => r.section))];
  const sections =
    diagrams.length > 0
      ? [...requirementSections, DIAGRAMS_SECTION]
      : requirementSections;
  const active = useActiveSection(sections.map(sectionId));
  const readOnly = !showConfirmationControls || !!isConfirmed;

  return (
    <div className="mx-auto w-full max-w-[1120px] px-5 pb-24 pt-8 sm:px-8 sm:pt-12 lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-16">
      {sections.length > 1 && (
        <aside className="hidden lg:block">
          <SectionNav sections={sections} active={active} variant="sidebar" />
        </aside>
      )}

      <article className="min-w-0 max-w-[720px]">
        <header className="mb-8">
          <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.025em] text-fg-1 text-balance sm:text-[32px]">
            {title}
          </h1>
          <p className="mt-2 text-[14px] text-fg-3">{subtitle}</p>

          {showConfirmationControls &&
            (isConfirmed ? (
              <p className="mt-6 flex items-start gap-2 rounded-lg bg-success-subtle px-4 py-3 text-[14px] leading-relaxed text-fg-1">
                <Check
                  size={16}
                  className="mt-0.5 shrink-0 text-success"
                  aria-hidden="true"
                />
                You confirmed this brief. The team has been notified.
              </p>
            ) : (
              <p className="mt-6 rounded-lg bg-surface-1 px-4 py-3 text-[14px] leading-relaxed text-fg-2 text-pretty">
                Read through each section and comment on anything that looks
                wrong or missing. Answer the follow-up questions, then confirm
                the brief when you&apos;re happy with it.
              </p>
            ))}
        </header>

        {sections.length > 1 && (
          <SectionNav sections={sections} active={active} variant="chips" />
        )}

        {requirementSections.map((section) => {
          const id = sectionId(section);
          return (
            <section
              key={section}
              id={id}
              aria-labelledby={`${id}-heading`}
              className="scroll-mt-16 pt-8 lg:scroll-mt-8"
            >
              <h2
                id={`${id}-heading`}
                className="text-[18px] font-semibold tracking-[-0.015em] text-fg-1"
              >
                {section}
              </h2>
              <ul className="mt-1">
                {requirements
                  .filter((r) => r.section === section)
                  .map((req) => (
                    <RequirementCard
                      key={req.id}
                      req={req}
                      onSubmitComment={onSubmitComment}
                      onSubmitAnswer={onSubmitAnswer}
                      readOnly={readOnly}
                    />
                  ))}
              </ul>
            </section>
          );
        })}

        {diagrams.length > 0 && (
          <section
            id={sectionId(DIAGRAMS_SECTION)}
            aria-labelledby="diagrams-heading"
            className="scroll-mt-16 pt-8 lg:scroll-mt-8"
          >
            <h2
              id="diagrams-heading"
              className="text-[18px] font-semibold tracking-[-0.015em] text-fg-1"
            >
              {DIAGRAMS_SECTION}
            </h2>
            <div className="mt-4 flex flex-col gap-10">
              {diagrams.map((diagram) => (
                <figure key={diagram.id} className="min-w-0">
                  <MermaidDiagram
                    id={diagram.id}
                    code={diagram.mermaidCode}
                    className="overflow-auto rounded-lg border border-border bg-surface-1 p-4 [&_svg]:mx-auto [&_svg]:max-h-[560px]"
                  />
                  <figcaption className="mt-3">
                    <span className="text-[14px] font-medium text-fg-1">
                      {diagram.title}
                    </span>
                    {diagram.description && (
                      <span className="mt-1 block text-[13.5px] leading-relaxed text-fg-3 text-pretty">
                        {diagram.description}
                      </span>
                    )}
                  </figcaption>
                </figure>
              ))}
            </div>
          </section>
        )}

        <footer className="mt-12 flex flex-col gap-4 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-h-5">
            {confirmError && (
              <p role="alert" className="text-[13.5px] text-danger">
                {confirmError}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2 sm:justify-end">
            <Button
              variant="secondary"
              size="md"
              onClick={onDownloadPdf}
              disabled={!onDownloadPdf}
            >
              <Download size={15} strokeWidth={1.75} aria-hidden="true" />
              Download PDF
            </Button>
            {showConfirmationControls && !isConfirmed && (
              <Button
                size="md"
                disabled={isConfirming}
                aria-busy={isConfirming}
                onClick={onSubmitConfirmation}
              >
                {isConfirming ? "Confirming…" : "Confirm brief"}
              </Button>
            )}
          </div>
        </footer>
      </article>
    </div>
  );
}

export { ClientDoc };
