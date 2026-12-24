const QUOTED_LABEL = /^".*"$/;
const NEEDS_QUOTING = /[()[\]{}:/"',]/;

function quoteLabelIfNeeded(label: string) {
  const trimmed = label.trim();
  if (!trimmed || QUOTED_LABEL.test(trimmed) || !NEEDS_QUOTING.test(trimmed)) {
    return label;
  }

  const escaped = trimmed.replace(/"/g, "&quot;");
  return `"${escaped}"`;
}

function normalizeFlowchartLikeLine(line: string) {
  let normalized = line;

  normalized = normalized.replace(
    /(\b[\w-]+)\(\[([^\]]+)\]\)/g,
    (_match, id: string, label: string) =>
      `${id}([${quoteLabelIfNeeded(label)}])`,
  );

  normalized = normalized.replace(
    /(\b[\w-]+)\[\(([^)]+)\)\]/g,
    (_match, id: string, label: string) =>
      `${id}[(${quoteLabelIfNeeded(label)})]`,
  );

  normalized = normalized.replace(
    /(\b[\w-]+)\{([^}]+)\}/g,
    (_match, id: string, label: string) =>
      `${id}{${quoteLabelIfNeeded(label)}}`,
  );

  normalized = normalized.replace(
    /(\b[\w-]+)\[(?!\()([^\]]+)\]/g,
    (_match, id: string, label: string) =>
      `${id}[${quoteLabelIfNeeded(label)}]`,
  );

  normalized = normalized.replace(
    /^(\s*subgraph\s+[\w-]+)\[([^[\]]+)\](\s*)$/i,
    (_match, prefix: string, label: string, suffix: string) =>
      `${prefix}[${quoteLabelIfNeeded(label)}]${suffix}`,
  );

  return normalized;
}

function normalizeJourneyLine(line: string) {
  return line.replace(
    /^(\s*section\s+.+?):(\s*)$/i,
    (_match, sectionLabel: string, suffix: string) =>
      `${sectionLabel}${suffix}`,
  );
}

export function normalizeMermaidCode(code: string) {
  const trimmed = code.trim();
  const firstMeaningfulLine = trimmed
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith("%%"))
    ?.toLowerCase();

  if (!firstMeaningfulLine) {
    return trimmed;
  }

  if (
    firstMeaningfulLine.startsWith("flowchart ") ||
    firstMeaningfulLine.startsWith("graph ")
  ) {
    return trimmed.split("\n").map(normalizeFlowchartLikeLine).join("\n");
  }

  if (firstMeaningfulLine === "journey") {
    return trimmed.split("\n").map(normalizeJourneyLine).join("\n");
  }

  return trimmed;
}

/** Words that start a real sequence statement, so never an invented heading. */
const SEQUENCE_KEYWORDS = new Set(
  "accdescr acctitle activate actor alt and autonumber box break create critical deactivate destroy else end link links loop note opt option par participant properties rect title".split(
    " ",
  ),
);

/**
 * Models like to label phases with a made-up heading ("Admin flow:" or
 * "rec Admin:"), which sequence diagrams don't support. Turn each one into a
 * note spanning the declared participants, the valid way to say the same.
 *
 * This guesses at intent, so only use it on generated code that has already
 * failed to parse, and check the result: it can misread valid Mermaid.
 */
export function repairSequenceHeadings(code: string) {
  const participants = [
    ...code.matchAll(/^\s*(?:participant|actor)\s+(.+?)(?:\s+as\s.*)?\s*$/gm),
  ].map((match) => match[1]);
  if (participants.length === 0) return code;
  const span = [...new Set([participants[0], participants.at(-1)])].join(",");

  return code.replace(
    /^([ \t]*)(?:rec[ \t]+)?((\w+)[\w &/-]*):[ \t]*$/gm,
    (line, indent: string, heading: string, firstWord: string) =>
      SEQUENCE_KEYWORDS.has(firstWord.toLowerCase())
        ? line
        : `${indent}Note over ${span}: ${heading}`,
  );
}
