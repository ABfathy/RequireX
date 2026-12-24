import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AIProviderError, NotFoundError } from "@/server/errors";

const mocks = vi.hoisted(() => {
  class HoistedDiagramGenerationError extends Error {
    readonly name = "DiagramGenerationError";

    constructor(
      readonly code:
        | "EMPTY_MODEL_OUTPUT"
        | "NON_STOP_FINISH"
        | "INVALID_JSON"
        | "INVALID_SCHEMA"
        | "INVALID_MERMAID_PARSE"
        | "INVALID_MERMAID_RENDER"
        | "DIAGRAM_TYPE_MISMATCH"
        | "SNAPSHOT_NOT_FOUND",
      message: string,
      readonly userMessage = message,
    ) {
      super(message);
    }

    get status() {
      return this.code === "INVALID_MERMAID_RENDER" ? 422 : 502;
    }

    get publicCode() {
      return this.code === "INVALID_MERMAID_RENDER"
        ? "DIAGRAM_MERMAID_RENDER_FAILED"
        : "DIAGRAM_FAILED";
    }
  }

  return {
    requireSessionAccess: vi.fn(),
    requireInternalAuth: vi.fn(),
    isInternalAuthorizationError: vi.fn(() => false),
    intakeSessionFindUnique: vi.fn(),
    briefSnapshotFindUnique: vi.fn(),
    briefDiagramFindMany: vi.fn(),
    generateDiagram: vi.fn(),
    DiagramGenerationError: HoistedDiagramGenerationError,
  };
});

vi.mock("@/server/auth/internal", () => ({
  requireInternalAuth: mocks.requireInternalAuth,
  isInternalAuthorizationError: mocks.isInternalAuthorizationError,
}));

vi.mock("@/server/auth/access", () => ({
  requireSessionAccess: mocks.requireSessionAccess,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    intakeSession: {
      findUnique: mocks.intakeSessionFindUnique,
    },
    briefSnapshot: {
      findUnique: mocks.briefSnapshotFindUnique,
    },
    briefDiagram: {
      findMany: mocks.briefDiagramFindMany,
    },
  },
}));

vi.mock("@/server/services/diagram-generation", () => ({
  generateDiagram: mocks.generateDiagram,
  isDiagramGenerationError: (error: unknown) =>
    error instanceof mocks.DiagramGenerationError,
}));

import { GET, POST } from "@/app/api/sessions/[sessionId]/diagrams/route";

function buildRequest(body: unknown) {
  return new NextRequest("http://localhost/api/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("diagrams route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireInternalAuth.mockResolvedValue({
      clerkUserId: "user_123",
    });
    mocks.intakeSessionFindUnique.mockResolvedValue({ id: "session_1" });
    mocks.requireSessionAccess.mockResolvedValue({
      id: "550e8400-e29b-41d4-a716-446655440001",
      projectId: "project_1",
    });
    mocks.briefSnapshotFindUnique.mockResolvedValue({
      id: "snapshot_1",
      sessionId: "550e8400-e29b-41d4-a716-446655440001",
    });
    mocks.generateDiagram.mockResolvedValue({
      id: "diagram_1",
      snapshotId: "snapshot_1",
      diagramType: "FLOWCHART",
      title: "System Flow",
      mermaidCode: "flowchart TD\nA-->B",
      description: "Shows the flow.",
      createdAt: new Date("2026-05-14T12:00:00.000Z"),
    });
    mocks.briefDiagramFindMany.mockResolvedValue([
      {
        id: "diagram_1",
        snapshotId: "snapshot_1",
        diagramType: "FLOWCHART",
        title: "System Flow",
        mermaidCode: "flowchart TD\nA-->B",
        description: "Shows the flow.",
        createdAt: new Date("2026-05-14T12:00:00.000Z"),
      },
    ]);
  });

  it("returns 404 when the snapshot does not belong to the session", async () => {
    mocks.briefSnapshotFindUnique.mockResolvedValueOnce({
      id: "snapshot_1",
      sessionId: "different-session",
    });

    const response = await POST(
      buildRequest({
        snapshotId: "550e8400-e29b-41d4-a716-446655440000",
        diagramType: "FLOWCHART",
      }),
      {
        params: Promise.resolve({
          sessionId: "550e8400-e29b-41d4-a716-446655440001",
        }),
      },
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      error: "SNAPSHOT_NOT_FOUND",
      message: "Snapshot not found.",
    });
  });

  it("returns 404 for a session the caller does not own", async () => {
    mocks.requireSessionAccess.mockRejectedValueOnce(
      new NotFoundError("Session", "SESSION_NOT_FOUND"),
    );

    const response = await POST(
      buildRequest({
        snapshotId: "550e8400-e29b-41d4-a716-446655440000",
        diagramType: "FLOWCHART",
      }),
      {
        params: Promise.resolve({
          sessionId: "550e8400-e29b-41d4-a716-446655440001",
        }),
      },
    );

    expect(response.status).toBe(404);
    expect(mocks.generateDiagram).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toMatchObject({
      error: "SESSION_NOT_FOUND",
    });
  });

  it("maps AI provider rate limits to a friendly 429 without leaking provider text", async () => {
    mocks.generateDiagram.mockRejectedValueOnce(
      new AIProviderError(
        "rate_limit",
        "openrouter",
        "429 upstream: free-models-per-min exceeded for key sk-or-secret",
      ),
    );

    const response = await POST(
      buildRequest({
        snapshotId: "550e8400-e29b-41d4-a716-446655440000",
        diagramType: "FLOWCHART",
      }),
      {
        params: Promise.resolve({
          sessionId: "550e8400-e29b-41d4-a716-446655440001",
        }),
      },
    );

    expect(response.status).toBe(429);
    const body = (await response.json()) as Record<string, string>;
    expect(body.error).toBe("AI_RATE_LIMITED");
    expect(body.message).toMatch(/rate-limiting/i);
    expect(body.message).not.toMatch(/sk-or|free-models/);
    expect(body.requestId).toEqual(expect.any(String));
  });

  it("maps diagram validation failures to stable API errors", async () => {
    mocks.generateDiagram.mockRejectedValueOnce(
      new mocks.DiagramGenerationError(
        "INVALID_MERMAID_RENDER",
        "Render failed",
        "The generated Mermaid diagram could not be rendered. Please try again.",
      ),
    );

    const response = await POST(
      buildRequest({
        snapshotId: "550e8400-e29b-41d4-a716-446655440000",
        diagramType: "FLOWCHART",
      }),
      {
        params: Promise.resolve({
          sessionId: "550e8400-e29b-41d4-a716-446655440001",
        }),
      },
    );

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      error: "DIAGRAM_MERMAID_RENDER_FAILED",
      message:
        "The generated Mermaid diagram could not be rendered. Please try again.",
    });
  });

  it("keeps the success payload shape unchanged", async () => {
    const response = await POST(
      buildRequest({
        snapshotId: "550e8400-e29b-41d4-a716-446655440000",
        diagramType: "FLOWCHART",
        userContext: "Show auth and upload flow",
      }),
      {
        params: Promise.resolve({
          sessionId: "550e8400-e29b-41d4-a716-446655440001",
        }),
      },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      id: "diagram_1",
      snapshotId: "snapshot_1",
      diagramType: "FLOWCHART",
      title: "System Flow",
      mermaidCode: "flowchart TD\nA-->B",
      description: "Shows the flow.",
      createdAt: "2026-05-14T12:00:00.000Z",
    });
  });

  it("serializes stored diagrams from GET", async () => {
    const response = await GET(new Request("http://localhost/api/test"), {
      params: Promise.resolve({
        sessionId: "550e8400-e29b-41d4-a716-446655440001",
      }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      diagrams: [
        {
          id: "diagram_1",
          snapshotId: "snapshot_1",
          diagramType: "FLOWCHART",
          title: "System Flow",
          mermaidCode: "flowchart TD\nA-->B",
          description: "Shows the flow.",
          createdAt: "2026-05-14T12:00:00.000Z",
        },
      ],
    });
  });
});
