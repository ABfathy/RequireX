/**
 * Structured AI generation for briefs, revisions, finalized documents and
 * audio transcription. Provider-agnostic: requests go through
 * {@link getAIProvider} (Gemini API key, Vertex, OpenRouter, or any
 * OpenAI-compatible server — see src/server/ai).
 */

import { Type } from "@google/genai";
import { z } from "zod";

import {
  type AIPart,
  type AIResponse,
  type FinishInfo,
  getAIProvider,
  type StructuredRequest,
} from "@/server/ai";
import { thinkingRequested } from "@/server/ai/thinking";
import { AIProviderError, AppError } from "@/server/errors";
import { readFileFromUrl } from "@/server/storage";
import {
  type BriefOutput,
  BriefOutputSchema,
  FinalizedDocumentOutputSchema,
} from "@/server/validators/brief-output";

const STRUCTURED_OUTPUT_MAX_TOKENS = 16_384;

function logAI(
  level: "info" | "warn" | "error",
  message: string,
  details: Record<string, unknown>,
) {
  const payload = { scope: "ai-generation", message, ...details };
  if (level === "error") console.error(payload);
  else if (level === "warn") console.warn(payload);
  else console.info(payload);
}

export type SourceBundleAsset = {
  id: string;
  label: string;
  text: string;
  sourceType?: string;
  mimeType?: string | null;
  fileUrl?: string | null;
};

export type SourceBundle = {
  assets: SourceBundleAsset[];
  /** Claims from the most-recent snapshot, included in the prompt on regeneration so the model builds on prior work and user-added lines. */
  existingClaims?: Array<{ text: string; section: string }>;
};

export type FinalizedBriefVersion = {
  version: number;
  claims: Array<{
    section: string;
    text: string;
    confidence: string;
  }>;
  questions: Array<{
    section: string;
    text: string;
    reason: string;
    status: string;
  }>;
};

const responseJsonSchema = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING },
          confidence: {
            type: Type.STRING,
            enum: ["LOW", "MEDIUM", "HIGH"],
          },
          evidence: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sourceAssetId: { type: Type.STRING },
                excerpt: { type: Type.STRING },
              },
              required: ["sourceAssetId", "excerpt"],
            },
          },
        },
        required: ["text", "confidence", "evidence"],
      },
    },
    goals: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING },
          confidence: {
            type: Type.STRING,
            enum: ["LOW", "MEDIUM", "HIGH"],
          },
          evidence: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sourceAssetId: { type: Type.STRING },
                excerpt: { type: Type.STRING },
              },
              required: ["sourceAssetId", "excerpt"],
            },
          },
        },
        required: ["text", "confidence", "evidence"],
      },
    },
    ambiguities: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING },
          reason: { type: Type.STRING },
          evidence: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sourceAssetId: { type: Type.STRING },
                excerpt: { type: Type.STRING },
              },
              required: ["sourceAssetId", "excerpt"],
            },
          },
        },
        required: ["text", "reason", "evidence"],
      },
    },
    followUpQuestions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING },
          reason: { type: Type.STRING },
          evidence: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sourceAssetId: { type: Type.STRING },
                excerpt: { type: Type.STRING },
              },
              required: ["sourceAssetId", "excerpt"],
            },
          },
        },
        required: ["text", "reason", "evidence"],
      },
    },
  },
  required: ["summary", "goals", "ambiguities", "followUpQuestions"],
} as const;

const BRIEF_SECTION_LIMITS = {
  summary: 12,
  goals: 12,
  ambiguities: 4,
  followUpQuestions: 4,
} satisfies Record<keyof BriefOutput, number>;

const finalizedClaimJsonSchema = {
  type: Type.OBJECT,
  properties: {
    text: { type: Type.STRING },
    confidence: {
      type: Type.STRING,
      enum: ["LOW", "MEDIUM", "HIGH"],
    },
    evidence: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          sourceAssetId: { type: Type.STRING },
          excerpt: { type: Type.STRING },
        },
        required: ["sourceAssetId", "excerpt"],
      },
    },
  },
  required: ["text", "confidence", "evidence"],
} as const;

const finalizedDocumentJsonSchema = {
  type: Type.OBJECT,
  properties: {
    projectOverview: {
      type: Type.ARRAY,
      items: finalizedClaimJsonSchema,
    },
    projectGoals: {
      type: Type.ARRAY,
      items: finalizedClaimJsonSchema,
    },
    mainFeatures: {
      type: Type.ARRAY,
      items: finalizedClaimJsonSchema,
    },
    functionalRequirements: {
      type: Type.ARRAY,
      items: finalizedClaimJsonSchema,
    },
    nonFunctionalRequirements: {
      type: Type.ARRAY,
      items: finalizedClaimJsonSchema,
    },
    userFlows: {
      type: Type.ARRAY,
      items: finalizedClaimJsonSchema,
    },
  },
  required: [
    "projectOverview",
    "projectGoals",
    "mainFeatures",
    "functionalRequirements",
    "nonFunctionalRequirements",
    "userFlows",
  ],
} as const;

const audioTranscriptionJsonSchema = {
  type: Type.OBJECT,
  properties: {
    detectedLanguage: { type: Type.STRING },
    originalTranscript: { type: Type.STRING },
    englishTranscript: { type: Type.STRING },
  },
  required: ["englishTranscript"],
} as const;

const AudioTranscriptionResultSchema = z.object({
  detectedLanguage: z.string().optional().nullable(),
  originalTranscript: z.string().optional().nullable(),
  englishTranscript: z.string().min(1),
});

export type AudioTranscriptionResult = z.infer<
  typeof AudioTranscriptionResultSchema
>;

const AUDIO_TRANSCRIPTION_SYSTEM_PROMPT = `You transcribe client voice notes for a product analyst.

Return JSON only with:
- "detectedLanguage": the likely spoken language name or BCP-47 code if clear
- "originalTranscript": the best transcript in the original spoken language
- "englishTranscript": a clear English translation of the full voice note

If the voice note is already English, use the same content for originalTranscript and englishTranscript.
Preserve project requirements, constraints, names, dates, numbers, and open questions.`;

const SYSTEM_PROMPT = `You are a senior product analyst building a structured brief from raw client intake material.

You will receive one or more SOURCE blocks and/or IMAGE_SOURCE blocks delimited like:
[SOURCE id="<sourceAssetId>" label="<label>"]
<source text>
[/SOURCE]

[IMAGE_SOURCE id="<sourceAssetId>" label="<label>"]
<image source note>
[/IMAGE_SOURCE]

Produce a JSON object with exactly these top-level keys:
- "summary": array of claim objects
- "goals": array of claim objects
- "ambiguities": array of question objects
- "followUpQuestions": array of question objects

Each claim object has "text", "confidence", and "evidence" (may be empty if no direct source quote applies).
Each question object has "text", "reason", and "evidence" which may be empty.
Evidence items use { "sourceAssetId": <one of the provided source ids>, "excerpt": <short verbatim quote> }.

Rules:
- Use only sourceAssetId values from the SOURCE or IMAGE_SOURCE blocks.
- Draw evidence from ALL provided sources — do not focus only on the first one or two. Where relevant, every source should appear in at least one evidence reference across the output.
- For IMAGE_SOURCE blocks, inspect the attached image directly. Useful images may include client chat screenshots, UI screenshots, notes, sequence diagrams, architecture diagrams, feature sketches, or other product/project material.
- If an image is unclear or not project-relevant, such as a random selfie or generic photo, do not invent requirements. Add an ambiguity or follow-up question saying that the image source does not provide enough actionable project information.
- Prefer dense, content-rich output. Expand known requirements with concrete scope, constraints, examples, actors, and inferred structure when supported by the intake.
- Cap summary and goals at 12 items each.
- Cap ambiguities and follow-up questions at 4 items each. Only ask questions that are truly unavoidable for continuing the brief; do not ask questions merely because details are incomplete.
- Prefer HIGH confidence only when the source material clearly supports it.
- Excerpts must be short and copied from the cited text source when possible. For image sources, use short visible text from the image or a concise visual description.
- Output JSON only.`;

const FINALIZED_DOCUMENT_SYSTEM_PROMPT = `You are a senior product analyst composing a finalized requirements document from prior generated brief versions.

You will receive the latest generated brief versions. Produce a complete, dense requirements document as JSON with exactly these top-level keys:
- "projectOverview"
- "projectGoals"
- "mainFeatures"
- "functionalRequirements"
- "nonFunctionalRequirements"
- "userFlows"

Each item is a claim object with "text", "confidence", and "evidence". Evidence can be an empty array because this document is composed from brief versions rather than raw source blocks.

Rules:
- Ask no questions of any kind.
- Do not create ambiguity or follow-up question sections.
- Answer everything from the provided brief content.
- Prefer more content over sparse summaries. Write clear, detailed requirement statements with actors, behaviors, constraints, dependencies, and expected outcomes where the brief supports or reasonably implies them.
- Convert missing details into reasonable assumptions or write "To be confirmed later" inside the relevant section text.
- Keep the document internally consistent. Prefer newer brief versions when versions conflict, while preserving useful detail from older versions.
- Respect these maximum item counts:
  - projectOverview: 12
  - projectGoals: 12
  - mainFeatures: 16
  - functionalRequirements: 24
  - nonFunctionalRequirements: 16
  - userFlows: 16
- Output JSON only.`;

const FINALIZED_DOCUMENT_REVISION_SYSTEM_PROMPT = `You are a senior product analyst updating an existing finalized requirements document based on reviewed client feedback.

You will receive:
1. The current finalized requirements document.
2. The reviewed feedback items that should be incorporated.

Produce an updated finalized requirements document as JSON with exactly these top-level keys:
- "projectOverview"
- "projectGoals"
- "mainFeatures"
- "functionalRequirements"
- "nonFunctionalRequirements"
- "userFlows"

Each item is a claim object with "text", "confidence", and "evidence". Evidence can be an empty array because this revision is based on an existing finalized document plus reviewed feedback rather than raw source blocks.

Rules:
- Incorporate the reviewed feedback precisely where relevant.
- Preserve unaffected requirements and document structure.
- Ask no questions of any kind.
- Do not create ambiguity or follow-up question sections.
- Keep the document internally consistent after applying the feedback.
- If feedback conflicts with the current document, prefer the reviewed feedback.
- If a comment is directional but incomplete, make the smallest reasonable edit that satisfies it without inventing major new scope.
- Respect these maximum item counts:
  - projectOverview: 12
  - projectGoals: 12
  - mainFeatures: 16
  - functionalRequirements: 24
  - nonFunctionalRequirements: 16
  - userFlows: 16
- Output JSON only.`;

function formatSourceBlock(asset: SourceBundleAsset) {
  const label = asset.label.replace(/"/g, '\\"');
  if (asset.sourceType === "IMAGE") {
    return `[IMAGE_SOURCE id="${asset.id}" label="${label}"]\n${asset.text}\nThe corresponding image is attached in the request parts.\n[/IMAGE_SOURCE]`;
  }

  return `[SOURCE id="${asset.id}" label="${label}"]\n${asset.text}\n[/SOURCE]`;
}

function buildPromptText(bundle: SourceBundle, retryHint?: string) {
  const sourceText = bundle.assets
    .map((asset) => formatSourceBlock(asset))
    .join("\n\n");

  const validIds = bundle.assets.map((asset) => `- ${asset.id}`).join("\n");
  const retryText = retryHint
    ? `\n\nYour previous response was invalid: ${retryHint}\nReturn only corrected JSON.`
    : "";

  let existingClaimsText = "";
  if (bundle.existingClaims && bundle.existingClaims.length > 0) {
    const bySect = new Map<string, string[]>();
    for (const c of bundle.existingClaims) {
      const bucket = bySect.get(c.section) ?? [];
      bucket.push(c.text);
      bySect.set(c.section, bucket);
    }
    const sections = [...bySect.entries()]
      .map(
        ([sec, texts]) =>
          `[${sec}]\n${texts.map((t, i) => `${i + 1}. ${t}`).join("\n")}`,
      )
      .join("\n\n");
    existingClaimsText = `\n\nEXISTING REQUIREMENTS (preserve and build upon these — they include both AI-generated and manually added lines; update, refine, or extend them based on the sources above):\n\n${sections}`;
  }

  return `Use only these sourceAssetId values in evidence:\n${validIds}\n\n${sourceText}${existingClaimsText}${retryText}`;
}

async function imageInlinePart(asset: SourceBundleAsset) {
  if (asset.sourceType !== "IMAGE") return null;
  if (!asset.fileUrl || !asset.mimeType?.startsWith("image/")) {
    throw new AppError(
      "SOURCE_FILE_UNREADABLE",
      `The image "${asset.label}" is missing its file.`,
      { status: 422 },
    );
  }

  let bytes: Buffer;
  try {
    bytes = await readFileFromUrl(asset.fileUrl);
  } catch (error) {
    throw new AppError(
      "SOURCE_FILE_UNREADABLE",
      `The image "${asset.label}" couldn't be read from storage.`,
      { status: 422, cause: error },
    );
  }

  return {
    media: {
      mimeType: asset.mimeType,
      data: bytes.toString("base64"),
    },
  };
}

async function buildPromptContents(bundle: SourceBundle, retryHint?: string) {
  const parts: Array<
    { text: string } | { media: { mimeType: string; data: string } }
  > = [{ text: buildPromptText(bundle, retryHint) }];

  for (const asset of bundle.assets) {
    const imagePart = await imageInlinePart(asset);
    if (imagePart) {
      parts.push({ text: `Attached image for sourceAssetId ${asset.id}.` });
      parts.push(imagePart);
    }
  }

  return parts;
}

function buildFinalizedDocumentPrompt(
  briefVersions: FinalizedBriefVersion[],
  retryHint?: string,
) {
  const versionsText = briefVersions
    .map((brief) => {
      const lines: string[] = [`[BRIEF_VERSION ${brief.version}]`];

      const claimsBySection = new Map<string, typeof brief.claims>();
      for (const claim of brief.claims) {
        const bucket = claimsBySection.get(claim.section) ?? [];
        bucket.push(claim);
        claimsBySection.set(claim.section, bucket);
      }

      for (const [section, claims] of claimsBySection) {
        lines.push(`${section}:`);
        for (const claim of claims) {
          lines.push(`- [${claim.confidence}] ${claim.text}`);
        }
      }

      if (brief.questions.length > 0) {
        lines.push("QUESTIONS_AND_OPEN_ITEMS:");
        for (const question of brief.questions) {
          lines.push(
            `- [${question.section}/${question.status}] ${question.text} Reason: ${question.reason}`,
          );
        }
      }

      lines.push(`[/BRIEF_VERSION ${brief.version}]`);
      return lines.join("\n");
    })
    .join("\n\n");

  const retryText = retryHint
    ? `\n\nYour previous response was invalid: ${retryHint}\nReturn only corrected JSON.`
    : "";

  return `Compose a finalized requirements document from these generated brief versions. Use the latest version as the strongest source when details conflict, but preserve useful detail from earlier versions.\n\n${versionsText}${retryText}`;
}

function buildFinalizedDocumentRevisionPrompt(
  currentDocumentSummary: string,
  userMessage: string,
  retryHint?: string,
) {
  const retryText = retryHint
    ? `\n\nYour previous response was invalid: ${retryHint}\nReturn only corrected JSON.`
    : "";

  return `Current finalized document:\n${currentDocumentSummary}\n\nReviewed feedback to incorporate:\n${userMessage}${retryText}`;
}

export function extractJson(raw: string) {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1)) as unknown;
    }
    throw new SyntaxError("Model output was not valid JSON.");
  }
}

export function normalizeBriefOutput(raw: unknown): BriefOutput {
  const object =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;

  if (!object) {
    return BriefOutputSchema.parse(raw);
  }

  const trimmed = Object.fromEntries(
    (
      Object.keys(BRIEF_SECTION_LIMITS) as Array<
        keyof typeof BRIEF_SECTION_LIMITS
      >
    ).map((key) => {
      const value = object[key];
      return [
        key,
        Array.isArray(value)
          ? value.slice(0, BRIEF_SECTION_LIMITS[key])
          : value,
      ];
    }),
  );

  return BriefOutputSchema.parse(trimmed);
}

function getStructuredResponseMetadata(response: FinishInfo) {
  return {
    finishReason: response.rawFinishReason ?? response.finishReason,
    finishMessage: response.finishMessage,
    totalTokenCount: response.totalTokens,
    candidateTokenCount: response.outputTokens,
  };
}

/** Throws a retryable "bad_output" error when the model stopped abnormally. */
function assertStructuredResponseCompleted(
  response: FinishInfo,
  provider = "ai",
) {
  if (response.finishReason && response.finishReason !== "stop") {
    const detail = response.finishMessage ? ` ${response.finishMessage}` : "";
    throw new AIProviderError(
      "bad_output",
      provider,
      `Structured output ended with finish reason ${response.rawFinishReason ?? response.finishReason}.${detail}`.trim(),
    );
  }
  return getStructuredResponseMetadata(response);
}

export function parseStructuredResponse<T>(
  response: AIResponse,
  schema: z.ZodType<T>,
) {
  const rawText = response.text;
  const metadata = getStructuredResponseMetadata(response);

  if (!rawText?.trim()) {
    const finishDetails = metadata.finishReason
      ? ` Finish reason: ${metadata.finishReason}.`
      : "";
    throw new AIProviderError(
      "bad_output",
      response.provider,
      `Model returned an empty response.${finishDetails}`.trim(),
    );
  }

  assertStructuredResponseCompleted(response, response.provider);

  return {
    rawText,
    parsed: schema.parse(extractJson(rawText)),
    metadata,
  };
}

const REVISION_SYSTEM_PROMPT = `You are a senior product analyst updating an existing structured brief based on an internal user's instruction.

You will receive:
1. The current brief as a JSON object.
2. One or more SOURCE or IMAGE_SOURCE blocks containing the original intake material.
3. The user's instruction for how to update the brief.

Produce an updated JSON object with exactly the same top-level keys as the original brief:
- "summary": array of claim objects
- "goals": array of claim objects
- "ambiguities": array of question objects
- "followUpQuestions": array of question objects

Follow the user's instruction precisely. Only modify what the instruction requires; preserve content that is unaffected.
Each claim object has "text", "confidence", and "evidence" (may be empty if no direct source quote applies).
Each question object has "text", "reason", and "evidence" which may be empty.
Evidence items use { "sourceAssetId": <one of the provided source ids>, "excerpt": <short verbatim quote> }.

Rules:
- Use only sourceAssetId values from the SOURCE or IMAGE_SOURCE blocks.
- For IMAGE_SOURCE blocks, inspect the attached image directly. If an image is unclear or not project-relevant, do not invent requirements; preserve or add an ambiguity/follow-up that says the image does not provide enough actionable project information.
- Cap each section at 5 items.
- Prefer HIGH confidence only when the source material clearly supports it.
- Excerpts must be short and copied from the cited text source when possible. For image sources, use short visible text from the image or a concise visual description.
- Output JSON only.`;

function buildRevisionPrompt(
  bundle: SourceBundle,
  currentBriefSummary: string,
  userMessage: string,
  selectionText?: string,
  retryHint?: string,
) {
  const sourceText = bundle.assets
    .map((asset) => formatSourceBlock(asset))
    .join("\n\n");

  const validIds = bundle.assets.map((asset) => `- ${asset.id}`).join("\n");
  const selectionNote = selectionText
    ? `\nThe user is specifically referring to this text in the brief: "${selectionText.slice(0, 200)}"`
    : "";
  const retryText = retryHint
    ? `\n\nYour previous response was invalid: ${retryHint}\nReturn only corrected JSON.`
    : "";

  return `Use only these sourceAssetId values in evidence:\n${validIds}\n\nCurrent brief:\n${currentBriefSummary}\n\nUser instruction: ${userMessage}${selectionNote}\n\n${sourceText}${retryText}`;
}

async function buildRevisionContents(
  bundle: SourceBundle,
  currentBriefSummary: string,
  userMessage: string,
  selectionText?: string,
  retryHint?: string,
) {
  const parts: Array<
    { text: string } | { media: { mimeType: string; data: string } }
  > = [
    {
      text: buildRevisionPrompt(
        bundle,
        currentBriefSummary,
        userMessage,
        selectionText,
        retryHint,
      ),
    },
  ];

  for (const asset of bundle.assets) {
    const imagePart = await imageInlinePart(asset);
    if (imagePart) {
      parts.push({ text: `Attached image for sourceAssetId ${asset.id}.` });
      parts.push(imagePart);
    }
  }

  return parts;
}

function userMessage(parts: AIPart[]): StructuredRequest["messages"] {
  return [{ role: "user", parts }];
}

async function* streamStructured(
  request: StructuredRequest,
  logContext: Record<string, unknown>,
): AsyncGenerator<string> {
  const provider = getAIProvider();
  const stream = provider.stream(request);
  let result: IteratorResult<string, FinishInfo>;
  try {
    while (!(result = await stream.next()).done) {
      if (result.value) yield result.value;
    }
  } catch (error) {
    logAI("error", "AI streaming call failed.", {
      task: request.task,
      provider: provider.name,
      model: provider.modelFor(request.task),
      ...logContext,
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
  assertStructuredResponseCompleted(result.value, provider.name);
}

async function generateStructured<T>(
  request: StructuredRequest,
  schema: z.ZodType<T>,
  logContext: Record<string, unknown>,
): Promise<T> {
  const provider = getAIProvider();
  let response: AIResponse;
  try {
    response = await provider.generate(request);
  } catch (error) {
    logAI("error", "AI call failed.", {
      task: request.task,
      provider: provider.name,
      model: provider.modelFor(request.task),
      ...logContext,
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }

  try {
    return parseStructuredResponse(response, schema).parsed;
  } catch (error) {
    logAI("warn", "AI returned invalid structured output.", {
      task: request.task,
      provider: response.provider,
      model: response.model,
      ...logContext,
      rawPreview: response.text.slice(0, 500),
      finishReason: response.rawFinishReason,
      totalTokens: response.totalTokens,
      outputTokens: response.outputTokens,
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

function briefRequest(
  parts: AIPart[],
  system: string,
  task: "brief" | "revision",
): StructuredRequest {
  return {
    task,
    system,
    messages: userMessage(parts),
    schema: responseJsonSchema,
    schemaName: "requirements_brief",
    temperature: task === "brief" ? 0.2 : 0.3,
    maxOutputTokens: STRUCTURED_OUTPUT_MAX_TOKENS,
    thinking: thinkingRequested(),
  };
}

function finalizedRequest(text: string, system: string): StructuredRequest {
  return {
    task: "finalized",
    system,
    messages: userMessage([{ text }]),
    schema: finalizedDocumentJsonSchema,
    schemaName: "finalized_document",
    temperature: 0.2,
    maxOutputTokens: STRUCTURED_OUTPUT_MAX_TOKENS,
    thinking: thinkingRequested(),
  };
}

export async function* generateBriefStreamFromBundle(
  bundle: SourceBundle,
  retryHint?: string,
): AsyncGenerator<string> {
  yield* streamStructured(
    briefRequest(
      await buildPromptContents(bundle, retryHint),
      SYSTEM_PROMPT,
      "brief",
    ),
    { sourceAssetCount: bundle.assets.length, retry: Boolean(retryHint) },
  );
}

export async function generateBriefFromBundle(
  bundle: SourceBundle,
  retryHint?: string,
) {
  const output = await generateStructured(
    briefRequest(
      await buildPromptContents(bundle, retryHint),
      SYSTEM_PROMPT,
      "brief",
    ),
    BriefOutputSchema,
    { sourceAssetCount: bundle.assets.length, retry: Boolean(retryHint) },
  );
  return normalizeBriefOutput(output);
}

export async function* reviseBriefStreamFromBundle(
  bundle: SourceBundle,
  currentBriefSummary: string,
  userMessageText: string,
  selectionText?: string,
  retryHint?: string,
): AsyncGenerator<string> {
  yield* streamStructured(
    briefRequest(
      await buildRevisionContents(
        bundle,
        currentBriefSummary,
        userMessageText,
        selectionText,
        retryHint,
      ),
      REVISION_SYSTEM_PROMPT,
      "revision",
    ),
    { sourceAssetCount: bundle.assets.length, retry: Boolean(retryHint) },
  );
}

export async function reviseBriefFromBundle(
  bundle: SourceBundle,
  currentBriefSummary: string,
  userMessageText: string,
  selectionText?: string,
  retryHint?: string,
) {
  const output = await generateStructured(
    briefRequest(
      await buildRevisionContents(
        bundle,
        currentBriefSummary,
        userMessageText,
        selectionText,
        retryHint,
      ),
      REVISION_SYSTEM_PROMPT,
      "revision",
    ),
    BriefOutputSchema,
    { sourceAssetCount: bundle.assets.length, retry: Boolean(retryHint) },
  );
  return normalizeBriefOutput(output);
}

export async function transcribeAudioToEnglish(input: {
  audioBase64: string;
  mimeType: string;
}): Promise<AudioTranscriptionResult> {
  return generateStructured(
    {
      task: "transcription",
      system: AUDIO_TRANSCRIPTION_SYSTEM_PROMPT,
      messages: userMessage([
        { text: "Transcribe this voice note and translate it to English." },
        { media: { mimeType: input.mimeType, data: input.audioBase64 } },
      ]),
      schema: audioTranscriptionJsonSchema,
      schemaName: "audio_transcription",
      temperature: 0,
      maxOutputTokens: STRUCTURED_OUTPUT_MAX_TOKENS,
    },
    AudioTranscriptionResultSchema,
    { mimeType: input.mimeType },
  );
}

export async function generateFinalizedDocumentFromBriefs(
  briefVersions: FinalizedBriefVersion[],
  retryHint?: string,
) {
  return generateStructured(
    finalizedRequest(
      buildFinalizedDocumentPrompt(briefVersions, retryHint),
      FINALIZED_DOCUMENT_SYSTEM_PROMPT,
    ),
    FinalizedDocumentOutputSchema,
    { briefVersionCount: briefVersions.length, retry: Boolean(retryHint) },
  );
}

export async function generateFinalizedDocumentRevision(
  currentDocumentSummary: string,
  userMessageText: string,
  retryHint?: string,
) {
  return generateStructured(
    finalizedRequest(
      buildFinalizedDocumentRevisionPrompt(
        currentDocumentSummary,
        userMessageText,
        retryHint,
      ),
      FINALIZED_DOCUMENT_REVISION_SYSTEM_PROMPT,
    ),
    FinalizedDocumentOutputSchema,
    { retry: Boolean(retryHint) },
  );
}

export async function* generateFinalizedDocumentStreamFromBriefs(
  briefVersions: FinalizedBriefVersion[],
  retryHint?: string,
): AsyncGenerator<string> {
  yield* streamStructured(
    finalizedRequest(
      buildFinalizedDocumentPrompt(briefVersions, retryHint),
      FINALIZED_DOCUMENT_SYSTEM_PROMPT,
    ),
    { briefVersionCount: briefVersions.length, retry: Boolean(retryHint) },
  );
}
