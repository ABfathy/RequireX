"use client";

import { type CSSProperties, useRef } from "react";

import { Icons } from "@/components/icons";
import { cn } from "@/lib/utils";

import {
  SHOWCASE_COMMENT,
  SHOWCASE_DIFF,
  SHOWCASE_FINALIZED,
  SHOWCASE_REVISIONS,
  type ShowcaseDiffRow,
} from "./showcase-data";
import {
  FloatingPane,
  reveal,
  ShowcaseWindow,
  useInView,
} from "./showcase-primitives";

/* ── Revisions: line diff between two brief versions ─────────────────── */

function diffRowStyle(kind: ShowcaseDiffRow["kind"]): CSSProperties {
  if (kind === "added") {
    return {
      background: "color-mix(in srgb, var(--success) 14%, transparent)",
    };
  }
  if (kind === "removed") {
    return { background: "color-mix(in srgb, var(--danger) 14%, transparent)" };
  }
  return {};
}

const DIFF_SIGN = { same: " ", added: "+", removed: "-" } as const;

export function RevisionsScreen() {
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref);

  return (
    <figure ref={ref} className="relative">
      <figcaption className="sr-only">
        A line-by-line comparison of brief version 1 and version 2, with the
        project&apos;s revision history alongside.
      </figcaption>

      <div
        aria-hidden="true"
        className="relative select-none lg:pt-10 lg:pr-10"
      >
        <ShowcaseWindow
          header={
            <>
              <Icons.GitCompare size={13} className="text-fg-4" />
              <span className="truncate text-fg-2">
                Brief Version 1 vs Brief Version 2
              </span>
              <span className="shrink-0 font-mono text-[10.5px]">
                <span className="text-success">+3</span>{" "}
                <span className="text-danger">−2</span>
              </span>
            </>
          }
        >
          <div className="grid sm:grid-cols-[168px_minmax(0,1fr)]">
            <ul className="hidden border-r border-border p-1.5 sm:block">
              {SHOWCASE_REVISIONS.map((revision) => (
                <li
                  key={revision.title}
                  className={cn(
                    "relative rounded-md px-2.5 py-2",
                    "active" in revision && "bg-surface-1",
                  )}
                >
                  <div
                    className={cn(
                      "truncate text-[11.5px]",
                      "active" in revision
                        ? "font-medium text-fg-1"
                        : "text-fg-2",
                    )}
                  >
                    {revision.title}
                  </div>
                  <div className="mt-0.5 truncate text-[10px] text-fg-4">
                    {revision.meta}
                  </div>
                </li>
              ))}
            </ul>

            <div className="min-w-0 p-3">
              <div className="overflow-hidden rounded-md border border-border font-mono text-[10.5px] leading-[1.6]">
                {SHOWCASE_DIFF.map((row, index) => (
                  <div
                    key={index}
                    className="grid grid-cols-[22px_22px_14px_minmax(0,1fr)] items-start py-px text-fg-2"
                    style={diffRowStyle(row.kind)}
                  >
                    <span className="pr-1 text-right text-fg-4 tabular-nums">
                      {row.old ?? ""}
                    </span>
                    <span className="pr-1 text-right text-fg-4 tabular-nums">
                      {row.new ?? ""}
                    </span>
                    <span
                      className={cn(
                        "pl-0.5",
                        row.kind === "added" && "text-success",
                        row.kind === "removed" && "text-danger",
                      )}
                    >
                      {DIFF_SIGN[row.kind]}
                    </span>
                    <span className="pr-3 break-words whitespace-pre-wrap">
                      {row.text}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </ShowcaseWindow>

        <FloatingPane
          className="relative mt-4 lg:absolute lg:top-0 lg:right-0 lg:mt-0 lg:w-[248px]"
          style={reveal(inView, 250)}
        >
          <div className="p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-fg-3">
              <Icons.MessageSquare size={12} className="text-fg-4" />
              <span className="font-medium text-fg-1">
                {SHOWCASE_COMMENT.author}
              </span>
              commented
            </div>
            <p className="mt-1.5 text-[11.5px] leading-[1.5] text-pretty text-fg-2">
              {SHOWCASE_COMMENT.text}
            </p>
          </div>
        </FloatingPane>
      </div>
    </figure>
  );
}

/* ── Finalized document ───────────────────────────────────────────────── */

export function FinalizedScreen() {
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref);

  return (
    <figure ref={ref} className="relative">
      <figcaption className="sr-only">
        The finalized requirements document for the project, with features,
        functional and non-functional requirements, and a note that the client
        confirmed the brief.
      </figcaption>

      <div
        aria-hidden="true"
        className="relative select-none lg:pr-14 lg:pb-14"
      >
        <ShowcaseWindow
          header={
            <>
              <span className="truncate text-fg-2">
                Halcyon Rover Fleet Console
              </span>
              <Icons.ChevronRight size={12} className="shrink-0 text-fg-4" />
              <span className="shrink-0 font-mono text-[11px] text-accent">
                Finalized Version 1
              </span>
              <span className="ml-auto hidden shrink-0 items-center gap-1 text-fg-3 sm:flex">
                <Icons.Download size={12} />
                Export PDF
              </span>
            </>
          }
        >
          <div className="h-[400px] overflow-hidden px-6 pt-5 [mask-image:linear-gradient(to_bottom,black_80%,transparent)]">
            <div className="text-[16px] font-semibold tracking-[-0.01em] text-fg-1">
              Halcyon Rover Fleet Console
            </div>
            <div className="mt-1 text-[11.5px] text-fg-4">
              Finalized requirements · Version 1
            </div>

            {SHOWCASE_FINALIZED.map((section) => (
              <div key={section.heading} className="mt-5">
                <div className="text-[10.5px] font-semibold tracking-[0.06em] text-fg-3 uppercase">
                  {section.heading}
                </div>
                <ul className="mt-2 space-y-1.5">
                  {section.items.map((item) => (
                    <li
                      key={item.text}
                      className="flex gap-3 text-[12.5px] leading-[1.6] text-fg-2"
                    >
                      {item.id && (
                        <span className="w-11 shrink-0 pt-px font-mono text-[10.5px] leading-[20px] text-fg-4">
                          {item.id}
                        </span>
                      )}
                      <span className="text-pretty">{item.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </ShowcaseWindow>

        <FloatingPane
          className="relative mt-4 lg:absolute lg:right-0 lg:bottom-0 lg:mt-0 lg:w-[236px]"
          style={reveal(inView, 250)}
        >
          <div className="flex items-start gap-2.5 p-3.5">
            <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-success-subtle text-success">
              <Icons.Check size={12} strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <div className="text-[12px] font-medium text-fg-1">
                Brief confirmed
              </div>
              <div className="mt-0.5 text-[11px] leading-[1.5] text-fg-3">
                Mara Okafor approved version 2 from the review link.
              </div>
            </div>
          </div>
        </FloatingPane>
      </div>
    </figure>
  );
}
