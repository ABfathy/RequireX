/**
 * AI Mermaid diagram generation.
 *
 * Flow: ask the model for {title, mermaidCode, description} → normalize →
 * validate with Mermaid's real parser (src/server/mermaid-validate.ts) →
 * on failure, send the exact parse error back for up to MAX_REPAIR_ATTEMPTS
 * repair passes. Provider errors (rate limits, auth, …) are not retried here;
 * they propagate as AIProviderError with a user-facing message.
 */

import { Type } from "@google/genai";
import { z } from "zod";

import { normalizeMermaidCode, repairSequenceHeadings } from "@/lib/mermaid";
import { prisma } from "@/lib/prisma";
import { type AIResponse, getAIProvider } from "@/server/ai";
import { thinkingRequested } from "@/server/ai/thinking";
import {
  inferDiagramType,
  summarizeMermaidError,
  validateMermaid,
} from "@/server/mermaid-validate";

import { type DiagramType } from "../../../generated/prisma/client";
import { extractJson } from "./ai-generation";

const MAX_REPAIR_ATTEMPTS = 2;
const DIAGRAM_MAX_OUTPUT_TOKENS = 8_192;

const DiagramOutputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  mermaidCode: z.string().min(10).max(10_000),
  description: z.string().max(500).optional().nullable(),
});

type DiagramOutput = z.infer<typeof DiagramOutputSchema>;

const diagramResponseJsonSchema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    mermaidCode: { type: Type.STRING },
    description: { type: Type.STRING },
  },
  required: ["title", "mermaidCode"],
};

const PREAMBLE = `You are a technical diagram specialist. You will receive a product requirements brief and generate a Mermaid diagram that visually represents the system or flow described.

Rules that apply to ALL diagram types:
- Add logically implied steps, actors, or components that are clearly necessary but not explicitly stated.
- Keep all labels concise (2–6 words for nodes, short phrases for transitions).
- Node/participant/state IDs must be simple alphanumeric identifiers (A, B1, authSvc) — no spaces, dashes, or punctuation.
- Never use the bare word "end" (any case) as an ID; it is a Mermaid keyword.
- Wrap any label containing punctuation, parentheses, slashes, colons, quotes, or non-ASCII text in double quotes, and never put a double quote inside a label.
- Do not use HTML tags, "style", "classDef", "class", "click", "linkStyle", or %%{init}%% directives.
- Output ONLY valid Mermaid syntax inside mermaidCode — no explanations, no markdown fences.
- Return JSON with three fields: title (string), mermaidCode (string), description (string, 1–2 sentences summarising what the diagram shows).`;

const DIAGRAM_SYSTEM_PROMPTS: Record<DiagramType, string> = {
  FLOWCHART: `${PREAMBLE}

Diagram type: FLOWCHART
Syntax: Start with "flowchart TD"
Rules:
- Use rectangular nodes for steps: A[Label]
- Use diamond nodes for decisions: B{Question?}
- Use rounded nodes for start/end: C([Start])
- If any node or subgraph label contains parentheses or other special characters, wrap the label text in double quotes inside the shape, for example: A["SBC (Raspberry Pi)"]
- Group 3+ related nodes with subgraph blocks
- Show the happy path and 1–2 key branches (error state, retry, success redirect)
- Maximum 20 nodes`,

  SEQUENCE: `${PREAMBLE}

Diagram type: SEQUENCE DIAGRAM
Syntax: Start with "sequenceDiagram"
Rules:
- Declare all actors with "participant" at the top
- Use short participant IDs in every message. To show a longer name, put the ID first and the name after "as", for example: participant FE as Frontend
- If a message or display label includes the standalone word "end", wrap that text in quotes or brackets to avoid Mermaid parser issues
- Use ->> for requests, -->> for responses
- Use "activate/deactivate" around long-running operations
- Use "loop" for retry/polling, "alt/else" for conditional branches, and close each one with its own "end" line
- After the participants, every line must be a message, "activate/deactivate", a "Note over", or a line that opens, splits or closes a "loop"/"alt" block
- To introduce a new phase, write a note, for example: Note over FE,API: Admin reviews the request
- Identify actors from requirements: user, frontend, backend, services, databases, third-parties
- Maximum 15 messages`,

  ARCHITECTURE: `${PREAMBLE}

Diagram type: ARCHITECTURE DIAGRAM
Syntax: Start with "graph LR"
Rules:
- Rectangular nodes for services/components: A[Service Name]
- Cylindrical nodes for databases: DB[(Database)]
- Rounded nodes for external systems: EXT([External API])
- If any node or subgraph label contains parentheses or other special characters, wrap the label text in double quotes inside the shape
- Group by layer using subgraphs: Frontend, Backend, Data, External
- Label edges with the protocol or data type: A -->|REST| B
- Infer plausible components (auth service, CDN, cache) if clearly implied
- Maximum 16 nodes`,

  ACTIVITY: `${PREAMBLE}

Diagram type: ACTIVITY / STATE DIAGRAM
Syntax: Start with "stateDiagram-v2"
Rules:
- Use [*] for start and end states
- When a state needs spaces or punctuation in its display name, define a short identifier first and map it with alias syntax, for example: DraftReview: Draft Review
- Label each transition with the triggering event or action
- Use composite states ("state StateName { ... }") to group related states
- Use fork/join ("state fork_state <<fork>>") for parallel flows when relevant
- Include implied states: Loading, Error, Authenticated, etc.
- Maximum 12 states`,

  USER_JOURNEY: `${PREAMBLE}

Diagram type: USER JOURNEY
Syntax: Start with "journey"
Rules:
- Add "title <journey name>" on line 2
- Group steps into sections by product phase using Mermaid's exact syntax: "section SectionName" with no trailing colon
- Each step: "  Task description: score: ActorName"
  - Score 1–5 (1 = very frustrated, 5 = delighted) — infer from context
  - Actor names must match roles in the requirements (e.g., User, Admin, Client)
- Map sections to phases like Onboarding, Core Usage, Review, Output
- Maximum 20 steps across all sections`,
};

export type GenerateDiagramInput = {
  snapshotId: string;
  sessionId: string;
  diagramType: DiagramType;
  userContext?: string;
};

export type DiagramGenerationErrorCode =
  | "EMPTY_MODEL_OUTPUT"
  | "NON_STOP_FINISH"
  | "INVALID_JSON"
  | "INVALID_SCHEMA"
  | "INVALID_MERMAID_PARSE"
  | "INVALID_MERMAID_RENDER"
  | "DIAGRAM_TYPE_MISMATCH"
  | "SNAPSHOT_NOT_FOUND"
  | "DIAGRAM_NOT_FOUND";

const PUBLIC_ERROR: Record<
  DiagramGenerationErrorCode,
  { status: number; code: string }
> = {
  SNAPSHOT_NOT_FOUND: { status: 404, code: "SNAPSHOT_NOT_FOUND" },
  DIAGRAM_NOT_FOUND: { status: 404, code: "DIAGRAM_NOT_FOUND" },
  EMPTY_MODEL_OUTPUT: { status: 502, code: "DIAGRAM_MODEL_EMPTY" },
  NON_STOP_FINISH: { status: 502, code: "DIAGRAM_MODEL_INCOMPLETE" },
  INVALID_JSON: { status: 502, code: "DIAGRAM_JSON_INVALID" },
  INVALID_SCHEMA: { status: 502, code: "DIAGRAM_JSON_INVALID" },
  INVALID_MERMAID_PARSE: { status: 422, code: "DIAGRAM_MERMAID_PARSE_FAILED" },
  INVALID_MERMAID_RENDER: {
    status: 422,
    code: "DIAGRAM_MERMAID_RENDER_FAILED",
  },
  DIAGRAM_TYPE_MISMATCH: { status: 422, code: "DIAGRAM_TYPE_MISMATCH" },
};

export class DiagramGenerationError extends Error {
  readonly name = "DiagramGenerationError";

  constructor(
    readonly code: DiagramGenerationErrorCode,
    message: string,
    readonly options?: {
      cause?: unknown;
      userMessage?: string;
      finishReason?: string | null;
      phase?: "request" | "parse" | "render";
      repairAttemptCount?: number;
    },
  ) {
    super(message, options?.cause ? { cause: options.cause } : undefined);
  }

  get userMessage() {
    return this.options?.userMessage ?? this.message;
  }

  /** HTTP status for API responses. */
  get status() {
    return PUBLIC_ERROR[this.code].status;
  }

  /** Stable client-facing error code. */
  get publicCode() {
    return PUBLIC_ERROR[this.code].code;
  }
}

function isDiagramGenerationError(
  error: unknown,
): error is DiagramGenerationError {
  return error instanceof DiagramGenerationError;
}

function serializeSnapshotForDiagram(snapshot: {
  claims: Array<{ section: string; text: string; confidence: string }>;
  questions: Array<{ section: string; text: string; reason: string }>;
}) {
  const lines: string[] = [];
  const claimsBySection = new Map<string, typeof snapshot.claims>();
  const questionsBySection = new Map<string, typeof snapshot.questions>();

  for (const claim of snapshot.claims) {
    const bucket = claimsBySection.get(claim.section) ?? [];
    bucket.push(claim);
    claimsBySection.set(claim.section, bucket);
  }

  for (const question of snapshot.questions) {
    const bucket = questionsBySection.get(question.section) ?? [];
    bucket.push(question);
    questionsBySection.set(question.section, bucket);
  }

  for (const [section, claims] of claimsBySection) {
    lines.push(`${section}:`);
    for (const claim of claims) {
      lines.push(`- [${claim.confidence}] ${claim.text}`);
    }
  }

  for (const [section, questions] of questionsBySection) {
    lines.push(`${section}:`);
    for (const question of questions) {
      lines.push(`- ${question.text} (reason: ${question.reason})`);
    }
  }

  return lines.join("\n");
}

function stripMarkdownFences(code: string) {
  const trimmed = code.trim();
  const fenced = trimmed.match(/^```(?:mermaid)?\s*([\s\S]*?)\s*```$/i);
  return normalizeMermaidCode(fenced?.[1] ? fenced[1].trim() : trimmed);
}

function matchesRequestedDiagramType(
  requestedType: DiagramType,
  mermaidDiagramType: string | undefined,
) {
  if (!mermaidDiagramType) return false;

  const normalized = mermaidDiagramType.toLowerCase();
  const families: Record<DiagramType, string[]> = {
    FLOWCHART: ["flowchart", "graph"],
    SEQUENCE: ["sequence"],
    ARCHITECTURE: ["architecture", "flowchart", "graph"],
    ACTIVITY: ["state"],
    USER_JOURNEY: ["journey"],
  };

  return families[requestedType].some((candidate) =>
    normalized.includes(candidate),
  );
}

function logDiagramFailure(
  error: DiagramGenerationError,
  details: { diagramType: DiagramType; attempt: number },
) {
  console.warn({
    scope: "diagram-generation",
    code: error.code,
    message: error.message,
    phase: error.options?.phase ?? null,
    diagramType: details.diagramType,
    finishReason: error.options?.finishReason ?? null,
    attempt: details.attempt,
  });
}

function parseDiagramResponse(
  response: AIResponse,
  attempt: number,
): DiagramOutput {
  if (!response.text?.trim()) {
    throw new DiagramGenerationError(
      "EMPTY_MODEL_OUTPUT",
      "Model returned an empty response.",
      {
        userMessage: "The AI returned an empty diagram. Please try again.",
        finishReason: response.rawFinishReason,
        phase: "request",
        repairAttemptCount: attempt,
      },
    );
  }

  if (response.finishReason && response.finishReason !== "stop") {
    throw new DiagramGenerationError(
      "NON_STOP_FINISH",
      `Structured output ended with finish reason ${response.rawFinishReason ?? response.finishReason}.`,
      {
        userMessage:
          "The AI stopped before finishing the diagram. Please try again.",
        finishReason: response.rawFinishReason,
        phase: "request",
        repairAttemptCount: attempt,
      },
    );
  }

  let raw: unknown;
  try {
    raw = extractJson(response.text);
  } catch (error) {
    throw new DiagramGenerationError(
      "INVALID_JSON",
      error instanceof Error
        ? error.message
        : "Diagram response was not valid JSON.",
      {
        cause: error,
        userMessage:
          "The AI returned a malformed diagram response. Please try again.",
        phase: "parse",
        repairAttemptCount: attempt,
      },
    );
  }

  const parsed = DiagramOutputSchema.safeParse(raw);
  if (!parsed.success) {
    throw new DiagramGenerationError(
      "INVALID_SCHEMA",
      `Diagram response did not match the expected schema: ${parsed.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; ")}`,
      {
        cause: parsed.error,
        userMessage:
          "The AI returned a malformed diagram response. Please try again.",
        phase: "parse",
        repairAttemptCount: attempt,
      },
    );
  }

  return {
    ...parsed.data,
    mermaidCode: stripMarkdownFences(parsed.data.mermaidCode),
  };
}

/** Throws a DiagramGenerationError when the code isn't valid for the type. */
async function assertValidDiagram(
  diagramType: DiagramType,
  mermaidCode: string,
  attempt = 0,
) {
  const validation = await validateMermaid(mermaidCode);

  if (!validation.ok) {
    throw new DiagramGenerationError(
      "INVALID_MERMAID_PARSE",
      `Mermaid syntax error: ${validation.message}`,
      {
        userMessage:
          "The AI couldn't produce a valid Mermaid diagram after several attempts. Try again, or add more detail in your message.",
        phase: "parse",
        repairAttemptCount: attempt,
      },
    );
  }

  const detected = validation.diagramType ?? inferDiagramType(mermaidCode);
  if (!matchesRequestedDiagramType(diagramType, detected)) {
    throw new DiagramGenerationError(
      "DIAGRAM_TYPE_MISMATCH",
      `Expected a ${diagramType} Mermaid diagram but received "${detected ?? "unknown"}". Start mermaidCode with the declaration required for ${diagramType}.`,
      {
        userMessage:
          "The AI generated the wrong kind of diagram. Please try again.",
        phase: "parse",
        repairAttemptCount: attempt,
      },
    );
  }
}

function repairInstruction(error: DiagramGenerationError) {
  switch (error.code) {
    case "EMPTY_MODEL_OUTPUT":
    case "NON_STOP_FINISH":
      return "Your previous response was empty or cut off. Return the complete JSON object with title, mermaidCode, and description. Keep the diagram smaller if needed. JSON only.";
    case "INVALID_JSON":
    case "INVALID_SCHEMA":
      return 'Your previous response was not a valid JSON object of the form {"title":"...","mermaidCode":"...","description":"..."}. Return only that JSON object — no markdown fences, no commentary.';
    default:
      return `${error.message}

Fix mermaidCode so it parses with Mermaid and matches the requested diagram type. Keep the same intent, title and description. Common fixes: quote labels containing punctuation; use simple alphanumeric IDs; never use "end" as an ID; remove unsupported directives. Return the same JSON shape only.`;
  }
}

async function requestDiagram(
  diagramType: DiagramType,
  userPrompt: string,
  repair?: { previous: string; instruction: string },
) {
  return getAIProvider().generate({
    task: "diagram",
    system: DIAGRAM_SYSTEM_PROMPTS[diagramType],
    messages: repair
      ? [
          { role: "user", parts: [{ text: userPrompt }] },
          { role: "model", parts: [{ text: repair.previous }] },
          { role: "user", parts: [{ text: repair.instruction }] },
        ]
      : [{ role: "user", parts: [{ text: userPrompt }] }],
    schema: diagramResponseJsonSchema,
    schemaName: "mermaid_diagram",
    temperature: repair ? 0.2 : 0.4,
    maxOutputTokens: DIAGRAM_MAX_OUTPUT_TOKENS,
    // Repairs are small, mechanical fixes that don't need it.
    thinking: !repair && thinkingRequested(),
  });
}

/** Fix a known model mistake locally when that avoids another model call. */
async function repairLocally(diagramType: DiagramType, mermaidCode: string) {
  if (diagramType !== "SEQUENCE") return mermaidCode;
  if ((await validateMermaid(mermaidCode)).ok) return mermaidCode;

  const repaired = repairSequenceHeadings(mermaidCode);
  if (repaired === mermaidCode) return mermaidCode;
  return (await validateMermaid(repaired)).ok ? repaired : mermaidCode;
}

/**
 * Ask the model for a diagram and repair it until it validates (or attempts
 * run out). `seed` starts in repair mode from an existing diagram — used when
 * the browser fails to render something the server accepted.
 */
async function produceValidDiagram(input: {
  diagramType: DiagramType;
  userPrompt: string;
  seed?: { previous: DiagramOutput; error: DiagramGenerationError };
}): Promise<DiagramOutput> {
  const { diagramType, userPrompt } = input;
  let lastError = input.seed?.error ?? null;
  let previous = input.seed ? JSON.stringify(input.seed.previous) : "";

  for (let attempt = 0; attempt <= MAX_REPAIR_ATTEMPTS; attempt += 1) {
    const response = await requestDiagram(
      diagramType,
      userPrompt,
      lastError
        ? { previous, instruction: repairInstruction(lastError) }
        : undefined,
    );

    let parsed: DiagramOutput | null = null;
    try {
      parsed = parseDiagramResponse(response, attempt);
      parsed.mermaidCode = await repairLocally(diagramType, parsed.mermaidCode);
      await assertValidDiagram(diagramType, parsed.mermaidCode, attempt);
      return parsed;
    } catch (error) {
      if (!isDiagramGenerationError(error)) throw error;
      logDiagramFailure(error, { diagramType, attempt });
      lastError = error;
      previous = parsed ? JSON.stringify(parsed) : response.text || "{}";
    }
  }

  throw lastError!;
}

async function loadBriefForDiagram(snapshotId: string) {
  const snapshot = await prisma.briefSnapshot.findUnique({
    where: { id: snapshotId },
    select: {
      claims: {
        select: { section: true, text: true, confidence: true },
        orderBy: [{ section: "asc" }, { orderIndex: "asc" }],
      },
      questions: {
        select: { section: true, text: true, reason: true },
        orderBy: [{ section: "asc" }, { orderIndex: "asc" }],
      },
    },
  });

  if (!snapshot) {
    throw new DiagramGenerationError(
      "SNAPSHOT_NOT_FOUND",
      "Snapshot not found.",
      {
        userMessage: "Snapshot not found.",
      },
    );
  }

  return serializeSnapshotForDiagram(snapshot);
}

function buildUserPrompt(briefSummary: string, userContext?: string | null) {
  return [
    "Requirements:",
    briefSummary,
    "",
    userContext ? `User context: ${userContext}\n` : "",
    "Generate the diagram now.",
  ]
    .filter(Boolean)
    .join("\n");
}

const diagramSelect = {
  id: true,
  snapshotId: true,
  sessionId: true,
  diagramType: true,
  title: true,
  mermaidCode: true,
  description: true,
  createdAt: true,
} as const;

export async function generateDiagram(input: GenerateDiagramInput) {
  const { snapshotId, sessionId, diagramType, userContext } = input;
  const briefSummary = await loadBriefForDiagram(snapshotId);
  const parsed = await produceValidDiagram({
    diagramType,
    userPrompt: buildUserPrompt(briefSummary, userContext),
  });

  // One diagram per (snapshot, type): replace atomically.
  return prisma.$transaction(async (tx) => {
    await tx.briefDiagram.deleteMany({ where: { snapshotId, diagramType } });
    return tx.briefDiagram.create({
      data: {
        snapshotId,
        sessionId,
        diagramType,
        title: parsed.title,
        mermaidCode: parsed.mermaidCode,
        description: parsed.description ?? null,
      },
      select: diagramSelect,
    });
  });
}

async function loadDiagram(diagramId: string, sessionId: string) {
  const diagram = await prisma.briefDiagram.findFirst({
    where: { id: diagramId, sessionId },
    select: diagramSelect,
  });
  if (!diagram) {
    throw new DiagramGenerationError(
      "DIAGRAM_NOT_FOUND",
      "Diagram not found.",
      {
        userMessage: "Diagram not found.",
      },
    );
  }
  return diagram;
}

/**
 * Repair a stored diagram that failed to render in the browser, feeding the
 * browser's error back to the model.
 */
export async function repairDiagram(input: {
  diagramId: string;
  sessionId: string;
  renderError: string;
}) {
  const diagram = await loadDiagram(input.diagramId, input.sessionId);
  const briefSummary = await loadBriefForDiagram(diagram.snapshotId);

  const parsed = await produceValidDiagram({
    diagramType: diagram.diagramType,
    userPrompt: buildUserPrompt(briefSummary),
    seed: {
      previous: {
        title: diagram.title,
        mermaidCode: diagram.mermaidCode,
        description: diagram.description,
      },
      error: new DiagramGenerationError(
        "INVALID_MERMAID_RENDER",
        `The diagram failed to render in Mermaid with this error:\n${input.renderError.slice(0, 800)}`,
        { phase: "render" },
      ),
    },
  });

  return prisma.briefDiagram.update({
    where: { id: diagram.id },
    data: {
      title: parsed.title,
      mermaidCode: parsed.mermaidCode,
      description: parsed.description ?? null,
    },
    select: diagramSelect,
  });
}

/** Save a user's manual edit of a diagram; rejects code that doesn't parse. */
export async function updateDiagram(input: {
  diagramId: string;
  sessionId: string;
  mermaidCode?: string;
  title?: string;
}) {
  const diagram = await loadDiagram(input.diagramId, input.sessionId);
  const mermaidCode =
    input.mermaidCode !== undefined
      ? normalizeMermaidCode(input.mermaidCode)
      : undefined;

  if (mermaidCode !== undefined) {
    const validation = await validateMermaid(mermaidCode);
    if (!validation.ok) {
      throw new DiagramGenerationError(
        "INVALID_MERMAID_PARSE",
        validation.message,
        {
          userMessage: `That Mermaid code doesn't parse. ${summarizeMermaidError(validation.message)}`,
          phase: "parse",
        },
      );
    }
  }

  return prisma.briefDiagram.update({
    where: { id: diagram.id },
    data: {
      ...(mermaidCode !== undefined ? { mermaidCode } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
    },
    select: diagramSelect,
  });
}

export async function deleteDiagram(input: {
  diagramId: string;
  sessionId: string;
}) {
  const diagram = await loadDiagram(input.diagramId, input.sessionId);
  await prisma.briefDiagram.delete({ where: { id: diagram.id } });
}
