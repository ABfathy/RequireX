/**
 * Server-side Mermaid syntax validation using Mermaid's real parser.
 *
 * Mermaid's parse path calls DOMPurify, which is inert without a browser
 * `window` (its default instance has no `sanitize`/`addHook`). For validation
 * we never render or emit HTML, so we install no-op hooks and an identity
 * sanitizer on the shared DOMPurify instance before loading Mermaid. This
 * gives us the exact syntax errors the browser would hit, so broken diagrams
 * are repaired before they reach the client.
 *
 * If Mermaid can't be loaded at all, validation degrades to structural
 * checks instead of failing diagram generation.
 */

type MermaidApi = {
  initialize: (config: Record<string, unknown>) => void;
  parse: (
    text: string,
    options?: { suppressErrors?: boolean },
  ) => Promise<{ diagramType: string } | false>;
};

export type MermaidValidation =
  | { ok: true; diagramType: string; validator: "mermaid" | "structural" }
  | { ok: false; message: string; validator: "mermaid" | "structural" };

let mermaidPromise: Promise<MermaidApi | null> | null = null;

type PurifyLike = Record<string, unknown> & { isSupported?: boolean };

function patchPurify(purify: PurifyLike | undefined) {
  if (!purify || typeof purify.addHook === "function") return;
  const noop = () => {};
  purify.addHook = noop;
  purify.removeHook = noop;
  purify.removeHooks = noop;
  purify.removeAllHooks = noop;
  purify.setConfig = noop;
  purify.clearConfig = noop;
  purify.sanitize = (dirty: unknown) => String(dirty ?? "");
  purify.isValidAttribute = () => true;
}

async function loadMermaid(): Promise<MermaidApi | null> {
  try {
    const purifyModule = (await import("dompurify")) as unknown as {
      default?: PurifyLike;
    } & PurifyLike;
    patchPurify(purifyModule.default ?? purifyModule);

    // Bundlers may hand us the CJS build while Mermaid (ESM-only) loads the
    // ESM build — two separate instances. Patch the CJS one too.
    try {
      const { createRequire } = await import("node:module");
      const requireFromCwd = createRequire(`${process.cwd()}/`);
      patchPurify(requireFromCwd("dompurify") as PurifyLike);
    } catch {
      // CJS build not resolvable — the ESM patch above is what Mermaid uses.
    }

    const mermaidModule = (await import("mermaid")) as unknown as {
      default: MermaidApi;
    };
    const mermaid = mermaidModule.default;
    mermaid.initialize({ startOnLoad: false, suppressErrorRendering: true });
    return mermaid;
  } catch (error) {
    console.warn({
      scope: "mermaid-validate",
      message: "Mermaid parser unavailable; falling back to structural checks.",
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

function getMermaid() {
  mermaidPromise ??= loadMermaid();
  return mermaidPromise;
}

function meaningfulLines(code: string) {
  return code
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("%%"));
}

/** Mermaid's diagram-type ids, inferred from the declaration line. */
export function inferDiagramType(code: string): string | undefined {
  const first = meaningfulLines(code)[0]?.toLowerCase() ?? "";
  if (first.startsWith("flowchart")) return "flowchart-v2";
  if (first.startsWith("graph")) return "flowchart";
  if (first === "sequencediagram") return "sequence";
  if (first.startsWith("statediagram")) return "stateDiagram";
  if (first === "journey") return "journey";
  if (first.startsWith("architecture")) return "architecture";
  return undefined;
}

function structuralValidation(code: string): MermaidValidation {
  const lines = meaningfulLines(code);
  const diagramType = inferDiagramType(code);
  if (lines.length < 2) {
    return {
      ok: false,
      validator: "structural",
      message: "Mermaid output must contain a diagram declaration and a body.",
    };
  }
  if (!diagramType) {
    return {
      ok: false,
      validator: "structural",
      message:
        "Mermaid output must start with a supported diagram declaration.",
    };
  }
  return { ok: true, validator: "structural", diagramType };
}

/** Trim Mermaid's multi-line parser error to something a model can act on. */
function conciseParseError(error: unknown) {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.split("\n").slice(0, 6).join("\n").slice(0, 800);
}

export async function validateMermaid(
  code: string,
): Promise<MermaidValidation> {
  const structural = structuralValidation(code);
  if (!structural.ok) return structural;

  const mermaid = await getMermaid();
  if (!mermaid) return structural;

  try {
    const result = await mermaid.parse(code);
    if (!result) {
      return {
        ok: false,
        validator: "mermaid",
        message: "Mermaid could not parse the diagram.",
      };
    }
    return { ok: true, validator: "mermaid", diagramType: result.diagramType };
  } catch (error) {
    const message = conciseParseError(error);
    // A failure inside the DOM shim is our problem, not the diagram's.
    if (
      /DOMPurify|document is not defined|window is not defined/i.test(message)
    ) {
      console.warn({
        scope: "mermaid-validate",
        message: "Mermaid parse hit a DOM dependency; using structural result.",
        errorMessage: message,
      });
      return structural;
    }
    return { ok: false, validator: "mermaid", message };
  }
}

/**
 * Turn Mermaid's multi-line jison error into one readable sentence, e.g.
 * `Syntax error on line 2 near "A[Open --> B" (the diagram ends early —
 * check for an unclosed bracket or quote).`
 */
export function summarizeMermaidError(message: string) {
  const lines = message
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const head = lines[0] ?? "Invalid Mermaid code.";
  const lineNumber = head.match(/line (\d+)/i)?.[1];
  if (!lineNumber) return head.slice(0, 200);

  // Jison shows ~20 chars before the error with newlines collapsed into
  // runs of spaces; the last run is the fragment of the failing line.
  const context = lines[1] && !/^-*\^$/.test(lines[1]) ? lines[1] : null;
  const near = context
    ?.replace(/^\.\.\./, "")
    .split(/\s{2,}/)
    .pop()
    ?.trim();
  // `got 'X'` is a lexer token; '1'/'EOF' mean end of input.
  const got = message.match(/got '([^']+)'/)?.[1];

  let summary = `Syntax error on line ${lineNumber}`;
  if (near) summary += ` near "${near.slice(-60)}"`;
  if (got === "EOF" || got === "1") {
    summary +=
      " (the diagram ends early — check for an unclosed bracket or quote)";
  } else if (got === "end") {
    summary += ' ("end" is a reserved word — rename that node)';
  }
  return `${summary}.`;
}
