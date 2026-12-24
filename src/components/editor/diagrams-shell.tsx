"use client";

import { useCallback, useRef, useState } from "react";

import { MermaidDiagram } from "@/components/diagram/mermaid-diagram";
import { Icons } from "@/components/icons";
import { errorMessage } from "@/lib/api-client";

export interface DiagramItem {
  id: string;
  snapshotId: string;
  diagramType:
    | "FLOWCHART"
    | "SEQUENCE"
    | "ARCHITECTURE"
    | "ACTIVITY"
    | "USER_JOURNEY";
  title: string;
  mermaidCode: string;
  description?: string | null;
  createdAt: string;
}

/** Server-backed diagram operations; omit for read-only (demo) views. */
export interface DiagramActions {
  /** Ask the AI to fix a diagram the browser failed to render. */
  repair: (id: string, renderError: string) => Promise<void>;
  /** Save hand-edited Mermaid code. Rejects with a readable message. */
  update: (id: string, mermaidCode: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

const DIAGRAM_TYPE_LABELS: Record<DiagramItem["diagramType"], string> = {
  FLOWCHART: "Flowchart",
  SEQUENCE: "Sequence",
  ARCHITECTURE: "Architecture",
  ACTIVITY: "Activity",
  USER_JOURNEY: "User Journey",
};

const DIAGRAM_TYPE_ICONS: Record<
  DiagramItem["diagramType"],
  React.ComponentType<{ size?: number }>
> = {
  FLOWCHART: Icons.Flowchart,
  SEQUENCE: Icons.Sequence,
  ARCHITECTURE: Icons.Architecture,
  ACTIVITY: Icons.Activity,
  USER_JOURNEY: Icons.UserJourney,
};

function relativeTime(dateStr: string): string {
  try {
    const diffMs = new Date(dateStr).getTime() - Date.now();
    const diffMin = Math.round(diffMs / 60_000);
    const fmt = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
    const absMin = Math.abs(diffMin);
    if (absMin < 60) return fmt.format(diffMin, "minute");
    const diffHr = Math.round(diffMin / 60);
    if (Math.abs(diffHr) < 24) return fmt.format(diffHr, "hour");
    return fmt.format(Math.round(diffHr / 24), "day");
  } catch {
    return "";
  }
}

function slugify(text: string) {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "diagram"
  );
}

function downloadText(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Diagrams already auto-repaired this page session. Module scope so the
 * limit survives card remounts — a diagram is auto-fixed at most once, after
 * which the user decides (Fix with AI / Edit).
 */
const autoRepairedIds = new Set<string>();

const toolButtonClass =
  "inline-flex items-center gap-1 h-6 px-2 rounded-[5px] text-[11px] font-medium transition-colors duration-[120ms] hover:bg-[var(--surface-2)] hover:text-[var(--fg-secondary)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-ring)] disabled:opacity-50 disabled:pointer-events-none cursor-pointer";

function ToolButton({
  label,
  icon,
  onClick,
  disabled,
  tone,
}: {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: "danger" | "accent";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={toolButtonClass}
      style={{
        color:
          tone === "danger"
            ? "var(--danger)"
            : tone === "accent"
              ? "var(--accent)"
              : "var(--fg-muted)",
      }}
    >
      {icon}
      {label}
    </button>
  );
}

function DiagramCard({
  diagram,
  actions,
}: {
  diagram: DiagramItem;
  actions?: DiagramActions;
}) {
  const Icon = DIAGRAM_TYPE_ICONS[diagram.diagramType];
  const [renderError, setRenderError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"repair" | "save" | "delete" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(diagram.mermaidCode);
  const [copied, setCopied] = useState(false);
  const svgRef = useRef<string | null>(null);

  const runRepair = useCallback(
    async (message: string) => {
      if (!actions) return;
      setBusy("repair");
      setActionError(null);
      try {
        await actions.repair(diagram.id, message);
      } catch (error) {
        setActionError(
          errorMessage(error, "The AI couldn't fix this diagram."),
        );
      } finally {
        setBusy(null);
      }
    },
    [actions, diagram.id],
  );

  const handleRenderError = useCallback(
    (message: string) => {
      setRenderError(message);
      if (actions && !autoRepairedIds.has(diagram.id)) {
        autoRepairedIds.add(diagram.id);
        void runRepair(message);
      }
    },
    [actions, diagram.id, runRepair],
  );

  const handleRendered = useCallback((svg: string) => {
    svgRef.current = svg;
    setRenderError(null);
  }, []);

  async function handleSave() {
    if (!actions) return;
    setBusy("save");
    setActionError(null);
    try {
      await actions.update(diagram.id, draft);
      setEditing(false);
    } catch (error) {
      setActionError(errorMessage(error, "Failed to save the diagram."));
    } finally {
      setBusy(null);
    }
  }

  async function handleDelete() {
    if (!actions) return;
    setBusy("delete");
    setActionError(null);
    try {
      await actions.remove(diagram.id);
    } catch (error) {
      setActionError(errorMessage(error, "Failed to delete the diagram."));
      setBusy(null);
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(diagram.mermaidCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setActionError("Couldn't access the clipboard.");
    }
  }

  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      <div className="flex items-center gap-2">
        <span
          className="inline-flex items-center gap-1 h-[18px] px-[7px] text-[10.5px] font-medium rounded-sm whitespace-nowrap border"
          style={{
            background: "var(--surface-2)",
            color: "var(--fg-tertiary)",
            borderColor: "var(--border)",
          }}
        >
          <Icon size={10} aria-hidden="true" />
          {DIAGRAM_TYPE_LABELS[diagram.diagramType]}
        </span>
        <span
          className="text-[13px] font-medium min-w-0 truncate"
          style={{ color: "var(--fg-primary)" }}
        >
          {diagram.title}
        </span>
        <span
          className="ml-auto shrink-0 text-[11px]"
          style={{ color: "var(--fg-muted)" }}
        >
          {relativeTime(diagram.createdAt)}
        </span>
      </div>

      {diagram.description && (
        <p className="text-[11px]" style={{ color: "var(--fg-muted)" }}>
          {diagram.description}
        </p>
      )}

      {editing ? (
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          spellCheck={false}
          aria-label="Mermaid code"
          className="w-full min-h-[220px] rounded-[6px] border p-3 text-[11.5px] leading-[1.55] resize-y focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-ring)]"
          style={{
            background: "var(--surface-1)",
            borderColor: "var(--border)",
            color: "var(--fg-secondary)",
            fontFamily: "var(--font-mono, monospace)",
          }}
        />
      ) : busy === "repair" ? (
        <div
          className="flex items-center justify-center gap-2 h-40 rounded-[6px] border text-[12px]"
          style={{ borderColor: "var(--border)", color: "var(--fg-muted)" }}
          aria-live="polite"
        >
          <Icons.Refresh
            size={13}
            className="animate-spin"
            aria-hidden="true"
          />
          Fixing diagram with AI…
        </div>
      ) : (
        <MermaidDiagram
          id={diagram.id}
          code={diagram.mermaidCode}
          className="rounded-[6px] border overflow-auto"
          style={{ borderColor: "var(--border)" }}
          onRenderError={handleRenderError}
          onRendered={handleRendered}
          compactError={Boolean(actions)}
        />
      )}

      {actionError && (
        <p
          role="alert"
          className="text-[11px]"
          style={{ color: "var(--danger)" }}
        >
          {actionError}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-1 -ml-2">
        {editing ? (
          <>
            <ToolButton
              label={busy === "save" ? "Saving…" : "Save"}
              icon={<Icons.Check size={11} aria-hidden="true" />}
              onClick={handleSave}
              disabled={busy !== null || !draft.trim()}
              tone="accent"
            />
            <ToolButton
              label="Cancel"
              icon={<Icons.X size={11} aria-hidden="true" />}
              onClick={() => {
                setEditing(false);
                setDraft(diagram.mermaidCode);
                setActionError(null);
              }}
              disabled={busy !== null}
            />
          </>
        ) : (
          <>
            {renderError && actions && (
              <ToolButton
                label="Fix with AI"
                icon={<Icons.Refresh size={11} aria-hidden="true" />}
                onClick={() => void runRepair(renderError)}
                disabled={busy !== null}
                tone="accent"
              />
            )}
            <ToolButton
              label={copied ? "Copied" : "Copy code"}
              icon={
                copied ? (
                  <Icons.Check size={11} aria-hidden="true" />
                ) : (
                  <Icons.Copy size={11} aria-hidden="true" />
                )
              }
              onClick={handleCopy}
            />
            {!renderError && (
              <ToolButton
                label="SVG"
                icon={<Icons.Download size={11} aria-hidden="true" />}
                onClick={() =>
                  svgRef.current &&
                  downloadText(
                    `${slugify(diagram.title)}.svg`,
                    svgRef.current,
                    "image/svg+xml",
                  )
                }
                disabled={busy !== null}
              />
            )}
            {actions && (
              <>
                <ToolButton
                  label="Edit"
                  icon={<Icons.Pencil size={11} aria-hidden="true" />}
                  onClick={() => {
                    setDraft(diagram.mermaidCode);
                    setEditing(true);
                  }}
                  disabled={busy !== null}
                />
                <ToolButton
                  label={busy === "delete" ? "Deleting…" : "Delete"}
                  icon={<Icons.Trash size={11} aria-hidden="true" />}
                  onClick={handleDelete}
                  disabled={busy !== null}
                  tone="danger"
                />
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

interface DiagramsShellProps {
  diagrams: DiagramItem[];
  loading?: boolean;
  actions?: DiagramActions;
}

export function DiagramsShell({
  diagrams,
  loading,
  actions,
}: DiagramsShellProps) {
  if (loading) {
    return (
      <div className="flex flex-col gap-4 px-4 py-3">
        {[0, 1].map((i) => (
          <div key={i} className="flex flex-col gap-2">
            <div
              className="h-4 w-2/3 rounded-[4px] animate-pulse"
              style={{ background: "var(--surface-2)" }}
            />
            <div
              className="h-32 rounded-[6px] animate-pulse"
              style={{ background: "var(--surface-2)" }}
            />
          </div>
        ))}
      </div>
    );
  }

  if (diagrams.length === 0) {
    return (
      <div
        className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center"
        style={{ color: "var(--fg-muted)" }}
      >
        <Icons.Tools size={20} aria-hidden="true" />
        <p className="text-[12px] leading-relaxed">
          No diagrams yet. Select a diagram type from the Tools menu in the chat
          input to generate one.
        </p>
      </div>
    );
  }

  return (
    <div
      className="flex flex-col divide-y"
      style={{ borderColor: "var(--border)" }}
    >
      {diagrams.map((diagram) => (
        // Key on code too: a repaired/edited diagram remounts with fresh state.
        <DiagramCard
          key={`${diagram.id}:${diagram.mermaidCode.length}:${diagram.mermaidCode.slice(-32)}`}
          diagram={diagram}
          actions={actions}
        />
      ))}
    </div>
  );
}
