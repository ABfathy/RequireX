import { describe, expect, it } from "vitest";

import {
  inferDiagramType,
  summarizeMermaidError,
  validateMermaid,
} from "@/server/mermaid-validate";

// Runs Mermaid's real parser in Node (no DOM) through the DOMPurify shim.
describe("validateMermaid (real Mermaid parser)", () => {
  it.each([
    [
      "flowchart",
      "flowchart TD\nA[Start] --> B{Ok?}\nB -->|yes| C[Done]",
      "flowchart-v2",
    ],
    [
      "sequence",
      "sequenceDiagram\nparticipant U as User\nU->>S: hi\nS-->>U: ok",
      "sequence",
    ],
    [
      "state",
      "stateDiagram-v2\n[*] --> Draft\nDraft --> Review: submit\nReview --> [*]",
      "stateDiagram",
    ],
    [
      "journey",
      "journey\ntitle Onboarding\nsection Sign up\n  Create account: 4: User",
      "journey",
    ],
  ])("accepts a valid %s diagram", async (_name, code, type) => {
    const result = await validateMermaid(code);
    expect(result).toMatchObject({
      ok: true,
      validator: "mermaid",
      diagramType: type,
    });
  });

  it("reports real syntax errors from Mermaid", async () => {
    const result = await validateMermaid("flowchart TD\nA[Start (x)] --> B");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.validator).toBe("mermaid");
      expect(result.message).toMatch(/Parse error/);
    }
  });

  it("rejects output without a diagram declaration", async () => {
    const result = await validateMermaid("A --> B\nB --> C");
    expect(result).toMatchObject({ ok: false, validator: "structural" });
  });

  it("flags the reserved word end", async () => {
    const result = await validateMermaid("flowchart TD\n  A --> end\n");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(summarizeMermaidError(result.message)).toContain(
      '"end" is a reserved word',
    );
  });
});

describe("inferDiagramType", () => {
  it("maps declarations to Mermaid diagram ids", () => {
    expect(inferDiagramType("graph LR\nA-->B")).toBe("flowchart");
    expect(inferDiagramType("%% comment\nsequenceDiagram\nA->>B: x")).toBe(
      "sequence",
    );
    expect(inferDiagramType("nonsense")).toBeUndefined();
  });

  it("flags the reserved word end", async () => {
    const result = await validateMermaid("flowchart TD\n  A --> end\n");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(summarizeMermaidError(result.message)).toContain(
      '"end" is a reserved word',
    );
  });
});

describe("summarizeMermaidError", () => {
  it("condenses jison parse errors into one sentence", async () => {
    const result = await validateMermaid("flowchart TD\n  A[Open --> B");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    const summary = summarizeMermaidError(result.message);
    expect(summary).toMatch(/^Syntax error on line \d+ near "A\[Open --> B"/);
    expect(summary).toContain("ends early");
  });

  it("explains unexpected end of input", () => {
    expect(
      summarizeMermaidError(
        "Parse error on line 2:\n...t TD  A[Open --> B\n---------------^\nExpecting 'SQE', got '1'",
      ),
    ).toBe(
      'Syntax error on line 2 near "A[Open --> B" (the diagram ends early — check for an unclosed bracket or quote).',
    );
  });

  it("flags the reserved word end", async () => {
    const result = await validateMermaid("flowchart TD\n  A --> end\n");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(summarizeMermaidError(result.message)).toContain(
      '"end" is a reserved word',
    );
  });
});
