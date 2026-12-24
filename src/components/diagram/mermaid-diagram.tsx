"use client";

import { useTheme } from "next-themes";
import React, { useEffect, useId, useRef, useState } from "react";

import { normalizeMermaidCode } from "@/lib/mermaid";

interface MermaidDiagramProps {
  id: string;
  code: string;
  className?: string;
  style?: React.CSSProperties;
  /** Called with a concise Mermaid error when rendering fails. */
  onRenderError?: (message: string) => void;
  /** Called with the rendered SVG markup (e.g. for download). */
  onRendered?: (svg: string) => void;
  /** Hide the inline code dump on failure (caller shows its own UI). */
  compactError?: boolean;
}

let renderCounter = 0;

/** Mermaid's errors are multi-line parser dumps; keep the useful part. */
export function conciseMermaidError(error: unknown) {
  const raw = error instanceof Error ? error.message : String(error);
  return raw
    .replace(/^Error:\s*/, "")
    .split("\n")
    .filter((line) => line.trim())
    .slice(0, 4)
    .join("\n")
    .slice(0, 600);
}

export function MermaidDiagram({
  id,
  code,
  className,
  style,
  onRenderError,
  onRendered,
  compactError = false,
}: MermaidDiagramProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const reactId = useId();
  const { resolvedTheme } = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const normalizedCode = normalizeMermaidCode(code);

  // Keep latest callbacks without re-triggering renders.
  const callbacks = useRef({ onRenderError, onRendered });
  useEffect(() => {
    callbacks.current = { onRenderError, onRendered };
  });

  useEffect(() => {
    let cancelled = false;
    // Mermaid needs a unique, CSS-safe element id per render call.
    const renderId = `mmd-${reactId.replace(/[^a-zA-Z0-9]/g, "")}-${(renderCounter += 1)}`;

    async function render() {
      setLoading(true);
      setError(null);
      if (containerRef.current) containerRef.current.innerHTML = "";

      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({
          startOnLoad: false,
          theme: resolvedTheme === "dark" ? "dark" : "default",
          suppressErrorRendering: true,
          securityLevel: "strict",
        });
        const { svg } = await mermaid.render(renderId, normalizedCode);
        if (cancelled || !containerRef.current) return;
        containerRef.current.innerHTML = svg;
        setLoading(false);
        callbacks.current.onRendered?.(svg);
      } catch (err) {
        // Mermaid can leave its temporary render node behind on failure.
        document.getElementById(renderId)?.remove();
        document.getElementById(`d${renderId}`)?.remove();
        if (cancelled) return;
        const message = conciseMermaidError(err);
        setError(message);
        setLoading(false);
        callbacks.current.onRenderError?.(message);
      }
    }

    void render();
    return () => {
      cancelled = true;
    };
  }, [id, reactId, normalizedCode, resolvedTheme]);

  if (error) {
    return (
      <div className={className} style={style}>
        <div
          role="alert"
          className="px-3 py-2 text-[11px] whitespace-pre-wrap"
          style={{
            background:
              "color-mix(in srgb, var(--warning, #f59e0b) 10%, var(--surface-1))",
            color: "var(--fg-secondary)",
            fontFamily: "var(--font-mono, monospace)",
          }}
        >
          This diagram couldn&apos;t be rendered: {error}
        </div>
        {!compactError && (
          <pre
            className="text-[11px] p-3 overflow-auto border-t"
            style={{
              background:
                "color-mix(in srgb, var(--surface-2) 80%, transparent)",
              color: "var(--fg-muted)",
              borderColor: "var(--border)",
              fontFamily: "var(--font-mono, monospace)",
            }}
          >
            {normalizedCode}
          </pre>
        )}
      </div>
    );
  }

  return (
    <div className={className} style={style}>
      {loading && (
        <div
          className="h-40 rounded-[6px] animate-pulse"
          style={{ background: "var(--surface-2)" }}
        />
      )}
      <div
        ref={containerRef}
        className="overflow-auto p-2 [&_svg]:mx-auto [&_svg]:max-w-full [&_svg]:h-auto"
        style={{ display: loading ? "none" : undefined }}
      />
    </div>
  );
}
