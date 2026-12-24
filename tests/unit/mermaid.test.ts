import { describe, expect, it } from "vitest";

import { normalizeMermaidCode, repairSequenceHeadings } from "@/lib/mermaid";
import { validateMermaid } from "@/server/mermaid-validate";

const HEAD = `sequenceDiagram
participant PAT as Patient
participant API as Booking API
participant REC as Reception
PAT->>API: Book a slot`;

describe("repairSequenceHeadings", () => {
  // Real headings from model output that made the diagram unparseable.
  it.each([
    ["rec Reception:", "Note over PAT,REC: Reception"],
    ["recurring:", "Note over PAT,REC: recurring"],
    ["Admin flow:", "Note over PAT,REC: Admin flow"],
  ])("turns the invented heading %j into a note", async (heading, note) => {
    const raw = `${HEAD}\n${heading}\n  REC->>API: Move appointment`;
    expect((await validateMermaid(raw)).ok).toBe(false);

    const fixed = repairSequenceHeadings(raw);
    expect(fixed).toBe(`${HEAD}\n${note}\n  REC->>API: Move appointment`);
    expect((await validateMermaid(fixed)).ok).toBe(true);
  });

  it("keeps real statements that end in a colon while fixing a heading", () => {
    const block = `alt Slot free
  API-->>PAT: Confirmed:
else Slot taken:
  loop Retry:
    PAT->>API: Try again
  end
end
participant X as Clinic:`;
    expect(repairSequenceHeadings(`${HEAD}\n${block}\nrecurring:`)).toContain(
      block,
    );
  });
});

describe("normalizeMermaidCode", () => {
  // It also runs on manual edits and stored diagrams, so it must not guess.
  it("leaves sequence diagrams alone", () => {
    const code = `${HEAD}\nalt Free\n  API->>PAT: Yes\nelse Busy:\n  API->>PAT: No\nend`;
    expect(normalizeMermaidCode(code)).toBe(code);
  });
});
