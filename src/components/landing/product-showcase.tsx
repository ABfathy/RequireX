"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

import { Icons, RxLogo } from "@/components/icons";
import { cn } from "@/lib/utils";

import {
  SHOWCASE_CLIENT,
  SHOWCASE_LINES,
  SHOWCASE_PROJECTS,
  SHOWCASE_SOURCES,
  type ShowcaseLine,
  type ShowcaseSourceKind,
} from "./showcase-data";
import { FloatingPane, REVEAL, reveal, useInView } from "./showcase-primitives";

const LINE_STEP_MS = 170;
const GENERATION_MS = SHOWCASE_LINES.length * LINE_STEP_MS + 300;

/**
 * Static, decorative product shot for the landing page: a workspace window
 * generating a brief, with floating diagram and client-review panes. All
 * content is fictional (see showcase-data.ts) and hidden from assistive tech;
 * the figcaption describes it instead.
 */
export function ProductShowcase() {
  const ref = useRef<HTMLElement>(null);
  // The brief starts streaming while the window only peeks above the fold;
  // the floating panes wait until most of the composition is on screen.
  const started = useInView(ref);
  const settled = useInView(ref, 0.55);
  const [generated, setGenerated] = useState(false);

  useEffect(() => {
    if (!started) return;
    const timer = window.setTimeout(() => setGenerated(true), GENERATION_MS);
    return () => window.clearTimeout(timer);
  }, [started]);

  return (
    <figure ref={ref} className="relative">
      <figcaption className="sr-only">
        The RequireX workspace generating a requirements brief from four
        sources, alongside a generated flow diagram and the client review view
        where the client answers an open question.
      </figcaption>

      <div
        aria-hidden="true"
        className="relative select-none md:pb-14 xl:pr-28 xl:pb-24"
      >
        <WorkspaceWindow started={started} generated={generated} />

        <FloatingPane
          className="absolute top-[300px] right-0 hidden w-[264px] xl:block"
          style={reveal(settled && generated, 0)}
        >
          <DiagramPane />
        </FloatingPane>

        <FloatingPane
          className="relative mt-4 md:absolute md:right-6 md:bottom-0 md:mt-0 md:w-[312px] xl:right-auto xl:-left-12 xl:w-[260px]"
          style={reveal(settled && generated, 160)}
        >
          <ClientPane />
        </FloatingPane>
      </div>
    </figure>
  );
}

/* ── Workspace window ─────────────────────────────────────────────────── */

function WorkspaceWindow({
  started,
  generated,
}: {
  started: boolean;
  generated: boolean;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-background shadow-lg">
      <div className="flex h-9 items-center gap-2 border-b border-border px-3.5">
        <RxLogo size={14} className="text-fg-3" />
        <span className="text-[12px] font-medium text-fg-2">RequireX</span>
        <div className="mx-auto hidden h-6 w-[220px] items-center gap-2 rounded-md border border-border bg-background px-2 text-[11px] text-fg-4 sm:flex">
          <Icons.Search size={12} />
          Commands &amp; actions
          <span className="ml-auto font-mono text-[10px]">⌘K</span>
        </div>
        <div className="ml-auto flex items-center gap-2.5 text-fg-1 sm:ml-0">
          <Icons.Sidebar size={13} />
          <Icons.PanelRight size={13} />
        </div>
      </div>

      <div className="grid h-[420px] grid-cols-1 sm:h-[480px] md:grid-cols-[208px_minmax(0,1fr)] lg:grid-cols-[208px_minmax(0,1fr)_232px]">
        <ProjectSidebar generated={generated} />
        <BriefDoc started={started} generated={generated} />
        <SourcesPane started={started} />
      </div>
    </div>
  );
}

function ProjectSidebar({ generated }: { generated: boolean }) {
  return (
    <div className="hidden min-h-0 flex-col border-r border-border md:flex">
      <div className="p-2.5">
        <div className="flex h-7 items-center gap-2 rounded-md border border-border bg-surface-1 px-2 text-[11px] text-fg-4">
          <Icons.Search size={12} />
          Find project…
        </div>
      </div>
      <ul className="min-h-0 flex-1 overflow-hidden">
        {SHOWCASE_PROJECTS.map((project, index) => {
          const active = index === 0;
          return (
            <li
              key={project.name}
              className={cn("relative px-3.5 py-2", active && "bg-surface-1")}
            >
              {active && (
                <span className="absolute inset-y-0 left-0 w-0.5 bg-accent" />
              )}
              <div
                className={cn(
                  "truncate text-[12px]",
                  active ? "font-medium text-fg-1" : "text-fg-2",
                )}
              >
                {project.name}
              </div>
              <div
                className={cn(
                  "mt-0.5 text-[10.5px]",
                  active && !generated ? "text-accent" : "text-fg-4",
                )}
              >
                {active && generated ? "Just now" : project.meta}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex h-10 items-center gap-1.5 border-t border-border px-3.5 text-[11.5px] text-fg-3">
        <Icons.Plus size={13} />
        New project
      </div>
    </div>
  );
}

function BriefDoc({
  started,
  generated,
}: {
  started: boolean;
  generated: boolean;
}) {
  return (
    <div className="flex min-h-0 min-w-0 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-1.5 border-b border-border px-4 text-[11.5px]">
        <span className="hidden truncate text-fg-2 sm:inline">
          Halcyon Rover Fleet Console
        </span>
        <Icons.ChevronRight
          size={12}
          className="hidden shrink-0 text-fg-4 sm:inline"
        />
        <span className="shrink-0 font-mono text-[11px] text-accent">
          Brief Version 2
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          <span
            className={cn(
              "hidden h-[26px] items-center gap-1.5 rounded-md border border-border-strong bg-surface-2 px-2.5 text-[11px] font-medium text-fg-1 transition-opacity duration-300 sm:inline-flex",
              !generated && "opacity-45",
            )}
          >
            <Icons.FileText size={12} />
            Create Finalized
          </span>
          <span className="inline-flex h-[26px] items-center gap-1.5 rounded-md bg-accent px-2.5 text-[11px] font-medium text-accent-fg">
            <Icons.Refresh
              size={12}
              className={cn(
                !generated && "animate-spin motion-reduce:animate-none",
              )}
            />
            {generated ? "Regenerate" : "Generating…"}
          </span>
        </span>
      </div>

      <div className="flex h-9 shrink-0 items-center gap-1 px-2.5 text-[11.5px]">
        <span className="inline-flex h-6 items-center rounded-md bg-surface-3 px-2.5 font-medium text-fg-1">
          Draft
        </span>
        <span className="inline-flex h-6 items-center gap-1.5 rounded-md px-2.5 text-fg-3">
          <Icons.Flowchart size={12} />
          Diagrams
          <span className="text-[10.5px] text-fg-4 tabular-nums">
            {generated ? 2 : 1}
          </span>
        </span>
      </div>

      <ol className="min-h-0 flex-1 overflow-hidden px-4 pt-3 [mask-image:linear-gradient(to_bottom,black_82%,transparent)]">
        {SHOWCASE_LINES.map((line, index) => (
          <li
            key={index}
            className={cn("flex gap-3", REVEAL, lineSpacing(line))}
            style={reveal(started, index * LINE_STEP_MS)}
          >
            <span className="w-4 shrink-0 pt-px text-right font-mono text-[10px] leading-[20px] text-fg-4 tabular-nums">
              {index + 1}
            </span>
            <DocLine line={line} />
          </li>
        ))}
      </ol>

      <div className="mx-4 mt-1 mb-3 flex shrink-0 items-center rounded-lg border border-border bg-surface-1 px-3 py-2.5 text-[11.5px] text-fg-4">
        Ask for changes or add context…
        <Icons.Send size={12} className="ml-auto" />
      </div>
    </div>
  );
}

function lineSpacing(line: ShowcaseLine) {
  if (line.kind === "title") return "mb-2";
  if (line.kind === "heading") return "mt-3 mb-1";
  return "mb-1.5";
}

function DocLine({ line }: { line: ShowcaseLine }) {
  switch (line.kind) {
    case "title":
      return (
        <span className="flex items-baseline gap-2">
          <span className="text-[14px] leading-[20px] font-semibold text-fg-1">
            {line.text}
          </span>
          <span className="text-[10.5px] text-fg-4">Draft</span>
        </span>
      );
    case "heading":
      return (
        <span className="text-[10.5px] leading-[20px] font-semibold tracking-[0.06em] text-fg-3 uppercase">
          {line.text}
        </span>
      );
    case "reason":
      return (
        <span className="text-[11.5px] leading-[20px] text-fg-4">
          {line.text}
        </span>
      );
    case "claim":
    case "question":
      return (
        <span
          className={cn(
            "text-[12.5px] leading-[20px] text-pretty",
            line.kind === "question" ? "text-fg-1" : "text-fg-2",
          )}
        >
          {line.text}
          {line.refs.map((ref) => (
            <span
              key={ref}
              className="ml-1.5 inline-flex h-4 translate-y-[-1px] items-center gap-0.5 rounded-sm border border-border px-1 align-middle font-mono text-[9.5px] text-fg-3"
            >
              <Icons.FileText size={9} />
              {ref}
            </span>
          ))}
        </span>
      );
  }
}

const SOURCE_ICON: Record<ShowcaseSourceKind, ReactNode> = {
  audio: <Icons.Mic size={13} />,
  pdf: <Icons.FileText size={13} />,
  text: <Icons.MessageSquare size={13} />,
  image: <Icons.Eye size={13} />,
};

function SourcesPane({ started }: { started: boolean }) {
  return (
    <div className="hidden min-h-0 flex-col border-l border-border lg:flex">
      <div className="flex h-9 shrink-0 items-end gap-4 border-b border-border px-3.5 text-[11.5px]">
        <span className="border-b-2 border-accent pb-2 font-medium text-fg-1">
          Sources
        </span>
        <span className="pb-2 text-fg-3">Chat</span>
        <span className="pb-2 text-fg-3">Revisions</span>
      </div>
      <ul className="flex-1 space-y-0.5 p-2">
        {SHOWCASE_SOURCES.map((source, index) => (
          <li
            key={source.name}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-2 py-2",
              REVEAL,
            )}
            style={reveal(started, index * 90)}
          >
            <span className="text-fg-4">{SOURCE_ICON[source.kind]}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12px] text-fg-2">
                {source.name}
              </span>
              <span className="block text-[10.5px] text-fg-4">
                {source.meta}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ── Floating panes ───────────────────────────────────────────────────── */

function DiagramPane() {
  return (
    <>
      <div className="flex h-9 items-center gap-2 border-b border-border px-3.5 text-[11.5px] text-fg-2">
        <Icons.Flowchart size={13} className="text-fg-4" />
        Stuck rover recovery
      </div>
      <div className="px-3 py-4">
        <FlowDiagram />
      </div>
    </>
  );
}

function FlowNode({
  x,
  y,
  w,
  label,
  highlight,
}: {
  x: number;
  y: number;
  w: number;
  label: string;
  highlight?: boolean;
}) {
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={26}
        rx={6}
        fill="var(--surface-1)"
        stroke={highlight ? "var(--accent)" : "var(--border-strong)"}
      />
      <text
        x={x + w / 2}
        y={y + 16.5}
        textAnchor="middle"
        fontSize={10}
        fill={highlight ? "var(--fg-primary)" : "var(--fg-secondary)"}
      >
        {label}
      </text>
    </g>
  );
}

function FlowDiagram() {
  const line = { stroke: "var(--border-focus)", fill: "none" } as const;
  return (
    <svg viewBox="0 0 240 196" className="h-auto w-full font-sans">
      <defs>
        <marker
          id="showcase-arrow"
          viewBox="0 0 6 6"
          refX="5"
          refY="3"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M0 0 6 3 0 6z" fill="var(--border-focus)" />
        </marker>
      </defs>

      <FlowNode x={14} y={4} w={112} label="Rover reports stuck" />
      <path d="M70 30v16" {...line} markerEnd="url(#showcase-arrow)" />

      <path
        d="M70 48l34 18-34 18-34-18z"
        fill="var(--surface-1)"
        stroke="var(--border-strong)"
      />
      <text
        x={70}
        y={69.5}
        textAnchor="middle"
        fontSize={10}
        fill="var(--fg-secondary)"
      >
        Auto-retry?
      </text>

      <path d="M104 66h40" {...line} markerEnd="url(#showcase-arrow)" />
      <text x={116} y={60} fontSize={9} fill="var(--fg-muted)">
        Yes
      </text>
      <FlowNode x={146} y={53} w={84} label="Route resumed" highlight />

      <path d="M70 84v26" {...line} markerEnd="url(#showcase-arrow)" />
      <text x={76} y={101} fontSize={9} fill="var(--fg-muted)">
        No
      </text>
      <FlowNode x={14} y={112} w={112} label="Operator alerted" />
      <path d="M70 138v14" {...line} markerEnd="url(#showcase-arrow)" />
      <FlowNode x={14} y={154} w={112} label="Manual takeover" />
      <path d="M126 167h62v-86" {...line} markerEnd="url(#showcase-arrow)" />
    </svg>
  );
}

function ClientPane() {
  return (
    <>
      <div className="flex h-10 items-center gap-2 border-b border-border px-4">
        <RxLogo size={13} className="shrink-0 text-fg-3" />
        <span className="truncate text-[12px] text-fg-2">
          {SHOWCASE_CLIENT.project}
        </span>
        <span className="ml-auto inline-flex h-6 shrink-0 items-center rounded-md bg-accent px-2.5 text-[11px] font-medium text-accent-fg">
          Confirm brief
        </span>
      </div>
      <div className="p-4">
        <p className="text-[13px] leading-[1.5] font-medium text-balance text-fg-1">
          {SHOWCASE_CLIENT.question}
        </p>
        <div className="mt-3 rounded-lg border border-border bg-background px-3 py-2.5 text-[12px] leading-[1.55] text-fg-2">
          {SHOWCASE_CLIENT.answer}
        </div>
        <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-fg-4">
          <Icons.Check size={12} className="text-success" />
          Answered by {SHOWCASE_CLIENT.author}
        </div>
      </div>
    </>
  );
}
