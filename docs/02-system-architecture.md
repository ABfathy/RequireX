# System Architecture

## Route Surfaces

- `/`: landing page
- `/app`: internal editor workspace (Clerk auth, or the built-in local user when `NEXT_PUBLIC_AUTH_MODE=local`)
- `/brief/[shareToken]`: public client review surface
- `/sign-in`, `/sign-up`: Clerk auth routes (redirect to `/app` in local mode)
- `/api/health`: database / AI / auth / storage status (used by the Docker healthcheck)
- `/api/projects`: bundled internal project/session/source bootstrap payload
- `/api/sessions/[sessionId]/assets`: list assets and create pasted-text assets
- `/api/sessions/[sessionId]/uploads`: multipart uploads when `STORAGE_DRIVER=local`
- `/api/files/[key]`: serves locally stored files (ownership-checked)
- `/api/assets/[assetId]`: rename or delete an asset
- `/api/uploadthing`: UploadThing handler (when `UPLOADTHING_TOKEN` is set)
- `/api/generate`: request brief generation (SSE stream)
- `/api/revise`: AI chat revision (SSE stream)
- `/api/sessions/[sessionId]/diagrams[/:diagramId[/repair]]`: generate, edit, delete, and AI-repair Mermaid diagrams
- `/api/public/briefs/[shareToken]/*`: public comment, answer, and confirm mutations
- `/api/inngest`: Inngest endpoint

## Error Handling

Every internal API route is wrapped in `apiRoute()` (`src/server/http/route.ts`).
Errors are mapped by `toPublicError()` (`src/server/errors.ts`) to

```json
{
  "error": "SESSION_NOT_FOUND",
  "message": "Session not found.",
  "requestId": "a1b2c3d4e5f6"
}
```

`AppError` subclasses carry a status and a user-safe message; 5xx messages are
hidden unless explicitly marked `expose`. AI failures are `AIProviderError`s
classified as config / auth / rate_limit / quota / timeout / bad_output / …,
so users get an actionable message and provider details stay in server logs
(tagged with the same `requestId`). SSE routes emit the same shape as
`{ "type": "error", "code", "message" }` events. Ownership checks live in
`src/server/auth/access.ts` and return 404 for resources owned by other users.

## AI Providers

`src/server/ai/` exposes one `AIProvider` interface with two implementations:
Google (`@google/genai`, API key or Vertex AI) and OpenAI-compatible (OpenRouter,
Ollama, LM Studio, vLLM, …). The provider is inferred from env (see
`env.example`). Structured output uses JSON Schema when the model supports it
and falls back to prompt-only JSON automatically.

## Internal Workspace Flow

1. `requireInternalAuth()` resolves the Clerk user (or the local user).
2. `ensureWorkspaceForUser()` upserts a per-user workspace.
3. `/app/page.tsx` lists that user's active projects.
4. The selected project's earliest `IntakeSession` is loaded.
5. Source assets for that session are loaded into `EditorShell`.
6. `EditorShell` handles source CRUD and uploads from the client.

The internal editor already supports:

- project switching
- project creation
- source listing
- pasted text ingestion
- UploadThing uploads
- optimistic rename/delete

The internal editor does not yet support:

- live brief generation results
- snapshot browsing
- live revisions
- share-link creation

## Public Review Flow

Public review mutations are real even though the page UI is still mock-backed.

- `POST /comments` validates payloads and records `BriefComment`
- `POST /answers` validates payloads and records `FollowUpAnswer`
- `POST /confirm` confirms a shared snapshot

Those flows also:

- enforce in-memory IP/token rate limiting
- reject expired or inactive share links
- reject writes to non-`SHARED` snapshots
- create `RevisionEvent` audit rows

## Async Generation Flow

1. Internal client posts a `sessionId` to `/api/generate`.
2. `requestBriefGeneration()` creates a `ProcessingJob`.
3. If `BRIEF_GENERATION_ASYNC=1`, the route dispatches only PDF/audio preprocessing work to Inngest and waits for those sources to become ready.
4. The Next.js server assembles the prompt bundle from `TEXT`, `IMAGE`, `PDF`, and `AUDIO` sources and streams generation directly.
5. The server validates the model output and persists a `BriefSnapshot`.

Regeneration is currently disabled at the route layer and does not create background work.

## Data Model

Core relation chain:

`Workspace -> Project -> IntakeSession -> SourceAsset -> SourceChunk`

Generated-output chain:

`IntakeSession -> BriefSnapshot -> BriefClaim / BriefQuestion -> EvidenceRef`

Public review chain:

`BriefSnapshot -> ShareLink -> BriefComment / FollowUpAnswer`

Audit chain:

`Project / IntakeSession / BriefSnapshot -> RevisionEvent`

## Current Architectural Truths

- There is one workspace per Clerk user.
- Projects are currently listed by `createdBy`, not by broader workspace membership.
- New projects automatically create one initial intake session.
- The app currently assumes the earliest session for a project is the active one.
- Text and image sources are handled by the normal brief-generation flow and do not use Inngest preprocessing.
- Only PDF and audio sources are processed through Inngest.
- The public brief page has not been connected to `ShareLink` + `BriefSnapshot` data yet.
