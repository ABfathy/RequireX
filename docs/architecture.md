# System architecture

## Routes

Pages:

- `/`: landing page
- `/app`: the workspace (Clerk auth, or the built-in local user when `NEXT_PUBLIC_AUTH_MODE=local`)
- `/brief/[shareToken]`: the client's review page
- `/demo/workspace`, `/demo/brief`: static demos with fictional data and no API calls
- `/sign-in`, `/sign-up`: Clerk auth routes (redirect to `/app` in local mode)

API:

- `/api/health`: database, AI, auth and storage status (used by the Docker healthcheck)
- `/api/projects`: projects with their session and sources, for the workspace
- `/api/sessions/[sessionId]/assets`: list sources and add pasted text
- `/api/sessions/[sessionId]/uploads`: multipart uploads when `STORAGE_DRIVER=local`
- `/api/uploadthing`: UploadThing handler (when `UPLOADTHING_TOKEN` is set)
- `/api/files/[key]`: serves locally stored files (ownership-checked)
- `/api/assets/[assetId]`: rename or delete a source
- `/api/generate`: generate a brief (SSE stream)
- `/api/revise`: revise the brief from a chat message (SSE stream)
- `/api/jobs/[jobId]`: poll a queued generation job
- `/api/claims`, `/api/claims/[claimId]`, `/api/questions/[questionId]`: add and edit brief lines by hand
- `/api/snapshots/[snapshotId]`: read one brief version
- `/api/snapshots/[snapshotId]/share`: create or revoke the client share link
- `/api/sessions/[sessionId]/snapshots` and `/revisions`: version list and audit history
- `/api/sessions/[sessionId]/feedback`, `/feedback-review`, `/regenerate-from-feedback`: list client comments and answers, accept or decline them, and regenerate from the accepted ones
- `/api/sessions/[sessionId]/finalized-documents`: turn a brief into a finalized spec (SSE stream)
- `/api/sessions/[sessionId]/diagrams[/:diagramId[/repair]]`: generate, edit, delete and AI-repair Mermaid diagrams
- `/api/public/briefs/[shareToken]/*`: the client's comment, answer and confirm actions
- `/api/inngest`: Inngest endpoint

## Error handling

Every internal API route is wrapped in `apiRoute()` (`src/server/http/route.ts`).
`toPublicError()` (`src/server/errors.ts`) maps errors to

```json
{
  "error": "SESSION_NOT_FOUND",
  "message": "Session not found.",
  "requestId": "a1b2c3d4e5f6"
}
```

`AppError` subclasses carry a status and a message that's safe to show. 5xx
messages stay hidden unless marked `expose`. AI failures are `AIProviderError`s
classified as config, auth, rate_limit, quota, timeout, bad_output and so on, so
users get a message they can act on while provider details stay in the server
log under the same `requestId`. SSE routes send the same shape as
`{ "type": "error", "code", "message" }` events. Ownership checks live in
`src/server/auth/access.ts` and return 404 for resources owned by other users.

## AI providers

`src/server/ai/` exposes one `AIProvider` interface with two implementations:
Google (`@google/genai`, API key or Vertex AI) and OpenAI-compatible (OpenRouter,
Ollama, LM Studio, vLLM and others). The provider comes from whichever key is set
in the env (see `env.example`). Structured output uses JSON Schema when the model
supports it and falls back to plain JSON instructions when it doesn't.

The Thinking button in the chat bar lets the model think before it answers. The
client sends the choice in the `x-thinking` header, `apiRoute` makes it available
to the services for that request, and each provider translates it
(`src/server/ai/thinking.ts`). Thinking gets its own output tokens on top of the
answer's limit. If the model still returns nothing, the call is repeated once with
thinking off.

## Workspace flow

1. `requireInternalAuth()` resolves the Clerk user, or the local user.
2. `ensureWorkspaceForUser()` creates the user's workspace if it's missing.
3. `/app` lists that user's active projects.
4. The selected project's earliest `IntakeSession` is loaded, with its sources.
5. `EditorShell` handles sources, generation, chat revisions, revisions,
   sharing, diagrams and finalized documents from the client.

## Generation flow

1. The client posts a `sessionId` to `/api/generate`.
2. `requestBriefGeneration()` creates a `ProcessingJob`.
3. With `BRIEF_GENERATION_ASYNC=1`, PDF and audio preprocessing goes to Inngest
   and the route waits for those sources to be ready. Otherwise the server
   processes them inline.
4. The server builds the prompt from `TEXT`, `IMAGE`, `PDF` and `AUDIO` sources
   and streams the model's tokens to the client, which renders lines as they
   arrive (`src/lib/streaming-brief-parser.ts`).
5. The server validates the output against `BriefOutputSchema` and saves a new
   `BriefSnapshot` with its claims, questions and evidence.

## Client review flow

The share link opens `/brief/[shareToken]`, which renders the shared snapshot.

- `POST /comments` records a `BriefComment` on a section, claim or question.
- `POST /answers` records a `FollowUpAnswer`.
- `POST /confirm` confirms the snapshot.

These routes rate-limit by IP and token in memory, reject expired or revoked
links, only accept writes to `SHARED` snapshots, and write `RevisionEvent` audit
rows. Back in the workspace, comments and answers show up for review and can be
accepted into a regenerated brief.

## Data model

- Sources: `Workspace -> Project -> IntakeSession -> SourceAsset -> SourceChunk`
- Output: `IntakeSession -> BriefSnapshot -> BriefClaim / BriefQuestion -> EvidenceRef`
- Review: `BriefSnapshot -> ShareLink -> BriefComment / FollowUpAnswer`
- Diagrams: `BriefSnapshot -> BriefDiagram`
- Audit: `Project / IntakeSession / BriefSnapshot -> RevisionEvent`

Some assumptions worth knowing:

- Each user has one workspace, and projects are listed by `createdBy`.
- A new project gets one intake session, and the earliest session is the active one.
- Only PDF and audio sources go through Inngest. Text and images are handled
  inline during generation.
