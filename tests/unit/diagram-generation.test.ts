import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AIResponse } from "@/server/ai";
import { AIProviderError } from "@/server/errors";

const mocks = vi.hoisted(() => ({
  briefSnapshotFindUnique: vi.fn(),
  briefDiagramFindFirst: vi.fn(),
  briefDiagramUpdate: vi.fn(),
  briefDiagramDelete: vi.fn(),
  txDeleteMany: vi.fn(),
  txCreate: vi.fn(),
  generate: vi.fn(),
  validateMermaid: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    briefSnapshot: { findUnique: mocks.briefSnapshotFindUnique },
    briefDiagram: {
      findFirst: mocks.briefDiagramFindFirst,
      update: mocks.briefDiagramUpdate,
      delete: mocks.briefDiagramDelete,
    },
    $transaction: (fn: (tx: unknown) => unknown) =>
      fn({
        briefDiagram: {
          deleteMany: mocks.txDeleteMany,
          create: mocks.txCreate,
        },
      }),
  },
}));

vi.mock("@/server/ai", () => ({
  getAIProvider: () => ({
    name: "gemini",
    modelFor: () => "test-model",
    generate: mocks.generate,
  }),
}));

vi.mock("@/server/mermaid-validate", async () => {
  const actual = await vi.importActual<
    typeof import("@/server/mermaid-validate")
  >("@/server/mermaid-validate");
  return {
    inferDiagramType: actual.inferDiagramType,
    summarizeMermaidError: actual.summarizeMermaidError,
    validateMermaid: mocks.validateMermaid,
  };
});

import { runWithThinking } from "@/server/ai/thinking";
import {
  DiagramGenerationError,
  generateDiagram,
  repairDiagram,
  updateDiagram,
} from "@/server/services/diagram-generation";

function response(
  text: string,
  finishReason: AIResponse["finishReason"] = "stop",
): AIResponse {
  return {
    text,
    provider: "gemini",
    model: "test-model",
    finishReason,
    rawFinishReason: finishReason,
    finishMessage: null,
    totalTokens: null,
    outputTokens: null,
  };
}

function payload(mermaidCode: string) {
  return JSON.stringify({
    title: "System Flow",
    mermaidCode,
    description: "Shows the system flow.",
  });
}

const input = {
  snapshotId: "550e8400-e29b-41d4-a716-446655440000",
  sessionId: "550e8400-e29b-41d4-a716-446655440001",
  diagramType: "FLOWCHART" as const,
};

const VALID = "flowchart TD\nA[Start] --> B[End]";

describe("generateDiagram", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.briefSnapshotFindUnique.mockResolvedValue({
      claims: [
        { section: "SUMMARY", text: "User signs in", confidence: "HIGH" },
      ],
      questions: [
        { section: "FOLLOW_UP", text: "Need MFA?", reason: "Security gap" },
      ],
    });
    mocks.txDeleteMany.mockResolvedValue({ count: 1 });
    mocks.txCreate.mockImplementation(async ({ data }) => ({
      id: "diagram_1",
      createdAt: new Date("2026-05-14T12:00:00.000Z"),
      ...data,
    }));
    mocks.validateMermaid.mockResolvedValue({
      ok: true,
      validator: "mermaid",
      diagramType: "flowchart-v2",
    });
  });

  it("persists a valid diagram, replacing the previous one atomically", async () => {
    mocks.generate.mockResolvedValueOnce(response(payload(VALID)));

    const diagram = await generateDiagram(input);

    expect(mocks.generate).toHaveBeenCalledTimes(1);
    expect(mocks.generate.mock.calls[0]![0]).toMatchObject({
      task: "diagram",
      schemaName: "mermaid_diagram",
    });
    expect(mocks.txDeleteMany).toHaveBeenCalledWith({
      where: { snapshotId: input.snapshotId, diagramType: "FLOWCHART" },
    });
    expect(diagram.mermaidCode).toBe(VALID);
  });

  it("strips markdown fences around the Mermaid code", async () => {
    mocks.generate.mockResolvedValueOnce(
      response(payload("```mermaid\n" + VALID + "\n```")),
    );

    const diagram = await generateDiagram(input);
    expect(diagram.mermaidCode).toBe(VALID);
  });

  it("thinks for the diagram but not for repairs", async () => {
    mocks.generate
      .mockResolvedValueOnce(response("not json"))
      .mockResolvedValueOnce(response(payload(VALID)));

    await runWithThinking(true, () => generateDiagram(input));

    expect(mocks.generate.mock.calls.map(([sent]) => sent.thinking)).toEqual([
      true,
      false,
    ]);
  });

  it("repairs invalid JSON responses", async () => {
    mocks.generate
      .mockResolvedValueOnce(response("not json"))
      .mockResolvedValueOnce(response(payload(VALID)));

    await generateDiagram(input);

    expect(mocks.generate).toHaveBeenCalledTimes(2);
    const repairMessages = mocks.generate.mock.calls[1]![0].messages;
    expect(repairMessages).toHaveLength(3);
    expect(repairMessages[2].parts[0].text).toMatch(/valid JSON object/);
  });

  it("retries after an empty or truncated model response", async () => {
    mocks.generate
      .mockResolvedValueOnce(response(""))
      .mockResolvedValueOnce(response(payload(VALID).slice(0, 20), "length"))
      .mockResolvedValueOnce(response(payload(VALID)));

    const diagram = await generateDiagram(input);
    expect(mocks.generate).toHaveBeenCalledTimes(3);
    expect(diagram.title).toBe("System Flow");
  });

  it("feeds Mermaid parse errors back to the model", async () => {
    mocks.validateMermaid
      .mockResolvedValueOnce({
        ok: false,
        validator: "mermaid",
        message: "Parse error on line 2: Expecting 'SQE', got 'PS'",
      })
      .mockResolvedValueOnce({
        ok: true,
        validator: "mermaid",
        diagramType: "flowchart-v2",
      });
    mocks.generate
      .mockResolvedValueOnce(
        response(payload("flowchart TD\nA[Start (x)] --> B")),
      )
      .mockResolvedValueOnce(response(payload(VALID)));

    const diagram = await generateDiagram(input);

    expect(diagram.mermaidCode).toBe(VALID);
    const repairText =
      mocks.generate.mock.calls[1]![0].messages[2].parts[0].text;
    expect(repairText).toContain("Parse error on line 2");
    // The previous attempt is replayed as the model turn.
    expect(mocks.generate.mock.calls[1]![0].messages[1].role).toBe("model");
  });

  describe("with the real Mermaid parser", () => {
    const HEAD =
      "sequenceDiagram\nparticipant A as Client\nparticipant C-D as API";
    const sequence = { ...input, diagramType: "SEQUENCE" as const };

    beforeEach(async () => {
      const actual = await vi.importActual<
        typeof import("@/server/mermaid-validate")
      >("@/server/mermaid-validate");
      mocks.validateMermaid.mockImplementation(actual.validateMermaid);
    });

    it("fixes an invented sequence heading without another model call", async () => {
      mocks.generate.mockResolvedValueOnce(
        response(payload(`${HEAD}\nA->>C-D: Book\nrec Admin:\nC-D-->>A: Done`)),
      );

      const diagram = await generateDiagram(sequence);

      expect(mocks.generate).toHaveBeenCalledTimes(1);
      expect(diagram.mermaidCode).toBe(
        `${HEAD}\nA->>C-D: Book\nNote over A,C-D: Admin\nC-D-->>A: Done`,
      );
    });

    it("never rewrites a generated sequence that already parses", async () => {
      const code = `${HEAD}\naccDescr {\nSteps covered:\nbooking\n}\nalt Free\n  A->>C-D: Book\nelse Busy:\n  C-D->>A: No\nend`;
      mocks.generate.mockResolvedValueOnce(response(payload(code)));

      const diagram = await generateDiagram(sequence);
      expect(diagram.mermaidCode).toBe(code);
    });
  });

  it("gives up with a typed error after the repair budget is spent", async () => {
    mocks.validateMermaid.mockResolvedValue({
      ok: false,
      validator: "mermaid",
      message: "Parse error",
    });
    mocks.generate.mockResolvedValue(response(payload("flowchart TD\nA-->")));

    await expect(generateDiagram(input)).rejects.toMatchObject({
      name: "DiagramGenerationError",
      code: "INVALID_MERMAID_PARSE",
      status: 422,
      publicCode: "DIAGRAM_MERMAID_PARSE_FAILED",
    });
    expect(mocks.generate).toHaveBeenCalledTimes(3);
    expect(mocks.txCreate).not.toHaveBeenCalled();
  });

  it("rejects the wrong diagram family", async () => {
    mocks.validateMermaid.mockResolvedValue({
      ok: true,
      validator: "mermaid",
      diagramType: "sequence",
    });
    mocks.generate.mockResolvedValue(
      response(payload("sequenceDiagram\nA->>B: hi")),
    );

    await expect(generateDiagram(input)).rejects.toMatchObject({
      code: "DIAGRAM_TYPE_MISMATCH",
    });
  });

  it("does not retry provider errors such as rate limits", async () => {
    mocks.generate.mockRejectedValueOnce(
      new AIProviderError("rate_limit", "openrouter", "429"),
    );

    await expect(generateDiagram(input)).rejects.toBeInstanceOf(
      AIProviderError,
    );
    expect(mocks.generate).toHaveBeenCalledTimes(1);
  });

  it("reports a missing snapshot", async () => {
    mocks.briefSnapshotFindUnique.mockResolvedValueOnce(null);
    await expect(generateDiagram(input)).rejects.toBeInstanceOf(
      DiagramGenerationError,
    );
    expect(mocks.generate).not.toHaveBeenCalled();
  });
});

describe("repairDiagram / updateDiagram", () => {
  const stored = {
    id: "diagram_1",
    snapshotId: input.snapshotId,
    sessionId: input.sessionId,
    diagramType: "FLOWCHART" as const,
    title: "System Flow",
    mermaidCode: "flowchart TD\nA[Broken (x)] --> B",
    description: null,
    createdAt: new Date("2026-05-14T12:00:00.000Z"),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.briefDiagramFindFirst.mockResolvedValue(stored);
    mocks.briefSnapshotFindUnique.mockResolvedValue({
      claims: [],
      questions: [],
    });
    mocks.briefDiagramUpdate.mockImplementation(async ({ data }) => ({
      ...stored,
      ...data,
    }));
    mocks.validateMermaid.mockResolvedValue({
      ok: true,
      validator: "mermaid",
      diagramType: "flowchart-v2",
    });
  });

  it("starts in repair mode with the browser's render error", async () => {
    mocks.generate.mockResolvedValueOnce(response(payload(VALID)));

    const repaired = await repairDiagram({
      diagramId: "diagram_1",
      sessionId: input.sessionId,
      renderError: "Lexical error on line 2",
    });

    expect(repaired.mermaidCode).toBe(VALID);
    const messages = mocks.generate.mock.calls[0]![0].messages;
    expect(messages).toHaveLength(3);
    expect(messages[1].parts[0].text).toContain("Broken (x)");
    expect(messages[2].parts[0].text).toContain("Lexical error on line 2");
  });

  it("rejects manual edits that don't parse, with the parser's message", async () => {
    mocks.validateMermaid.mockResolvedValueOnce({
      ok: false,
      validator: "mermaid",
      message:
        "Parse error on line 3:\n...A -->\n-----^\nExpecting 'NODE_STRING', got 'EOF'",
    });

    await expect(
      updateDiagram({
        diagramId: "diagram_1",
        sessionId: input.sessionId,
        mermaidCode: "flowchart TD\nA -->",
      }),
    ).rejects.toMatchObject({
      code: "INVALID_MERMAID_PARSE",
      userMessage: expect.stringContaining("Syntax error on line 3"),
    });
    expect(mocks.briefDiagramUpdate).not.toHaveBeenCalled();
  });

  it("reports diagrams from other sessions as not found", async () => {
    mocks.briefDiagramFindFirst.mockResolvedValueOnce(null);
    await expect(
      updateDiagram({ diagramId: "x", sessionId: input.sessionId, title: "t" }),
    ).rejects.toMatchObject({ code: "DIAGRAM_NOT_FOUND", status: 404 });
  });
});
