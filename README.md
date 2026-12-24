```text
██████╗ ███████╗ ██████╗ ██╗   ██╗██╗██████╗ ███████╗██╗  ██╗
██╔══██╗██╔════╝██╔═══██╗██║   ██║██║██╔══██╗██╔════╝╚██╗██╔╝
██████╔╝█████╗  ██║   ██║██║   ██║██║██████╔╝█████╗   ╚███╔╝
██╔══██╗██╔══╝  ██║▄▄ ██║██║   ██║██║██╔══██╗██╔══╝   ██╔██╗
██║  ██║███████╗╚██████╔╝╚██████╔╝██║██║  ██║███████╗██╔╝ ██╗
╚═╝  ╚═╝╚══════╝ ╚══▀▀═╝  ╚═════╝ ╚═╝╚═╝  ╚═╝╚══════╝╚═╝  ╚═╝
```

AI intake and requirements-brief workspace. Started at the EUI Hackathon 2026.

<a href="https://github.com/ABfathy/RequireX/releases/tag/launch-film">
  <img src="docs/assets/launch-film.jpg" alt="The RequireX workspace with a generated requirements brief, every line tagged with its source" width="100%">
</a>

<p align="center"><a href="https://github.com/ABfathy/RequireX/releases/tag/launch-film">▶ Watch the one-minute launch film</a></p>

## What it does

Drop in everything from a client engagement (PDFs, voice notes, screenshots,
pasted notes) and RequireX turns it into a structured requirements brief.
Every claim links back to the source it came from. The brief can generate
Mermaid diagrams (flows, sequences, architecture, journeys) and is shared with
the client through a link. The client can comment on individual requirements,
answer clarification questions, and confirm approval without creating an
account.

- **Workspace**: projects, sources (text / PDF / audio / image), streaming
  brief generation, AI chat revisions, revision history, diagrams, finalized
  documents.
- **Client review** (`/brief/[shareToken]`): comments, answers, and
  confirmation, rate-limited and read-only once confirmed.
- **Demo views** (no login): `/demo/workspace`, `/demo/brief`.

## Quick start (Docker, fully local)

You need Docker and one AI key, either OpenRouter (free models) or Google AI Studio.

```bash
cp env.example .env
# edit .env: set OPENROUTER_API_KEY=... or GEMINI_API_KEY=...
docker compose up --build
```

Open <http://localhost:3000>. This starts Postgres, runs migrations, and serves a
production build in **local mode**: no sign-in, a single built-in user, and
uploads stored in a Docker volume. Check the configuration at
<http://localhost:3000/api/health>.

Optional extras:

```bash
# demo data for the local user
docker compose run --rm -e NEXT_PUBLIC_AUTH_MODE=local migrate pnpm prisma:seed

# Postgres already on 5432? pick another host port
POSTGRES_PORT=5433 docker compose up --build

# queue generation through the Inngest dev server (UI on :8288)
BRIEF_GENERATION_ASYNC=1 docker compose --profile inngest up --build
```

## Local development

Requires Node 22+ and pnpm 10.

```bash
pnpm install
cp env.example .env            # add an AI key
docker compose up -d db        # or point DATABASE_URL at any Postgres
pnpm prisma:migrate            # apply migrations
pnpm prisma:seed               # optional demo data
pnpm dev
```

## Configuration

Everything is driven by env vars; see [`env.example`](env.example) for the full,
commented list. Each integration has a local default and a hosted option:

| Concern      | Local (default)                      | Hosted                                       |
| ------------ | ------------------------------------ | -------------------------------------------- |
| Auth         | `NEXT_PUBLIC_AUTH_MODE=local`        | Clerk (`NEXT_PUBLIC_AUTH_MODE=clerk` + keys) |
| Database     | `docker compose up db`               | Any Postgres (Supabase, Neon, …)             |
| File storage | Disk (`.data/uploads`)               | UploadThing (set `UPLOADTHING_TOKEN`)        |
| AI           | OpenRouter / Gemini API key / Ollama | Gemini API or Vertex AI                      |
| Generation   | Inline (`BRIEF_GENERATION_ASYNC=0`)  | Inngest (`BRIEF_GENERATION_ASYNC=1`)         |

`NEXT_PUBLIC_AUTH_MODE` is inlined at build time, so rebuild after you change it.
Local mode is single-user and has no login. Don't expose it to the internet.

### AI providers

The provider is inferred from whichever key you set. Use `AI_PROVIDER` to force one.

| Provider           | Set                                                  | Default model      |
| ------------------ | ---------------------------------------------------- | ------------------ |
| OpenRouter         | `OPENROUTER_API_KEY`                                 | `openrouter/free`  |
| Gemini (AI Studio) | `GEMINI_API_KEY`                                     | `gemini-2.5-flash` |
| Vertex AI          | `GOOGLE_CLOUD_PROJECT` + service-account credentials | `gemini-2.5-flash` |
| OpenAI-compatible  | `AI_PROVIDER=openai-compatible`, `AI_BASE_URL`       | `llama3.1`         |

- `AI_MODEL` sets the model for every task. `AI_DIAGRAM_MODEL` and
  `AI_TRANSCRIPTION_MODEL` override individual tasks.
- Structured output uses JSON Schema where the model supports it. If a model
  rejects `response_format`, RequireX retries with prompt-only JSON on its own.
  Pin a mode with `AI_JSON_MODE`.
- Audio sources need a model that accepts audio input, and image sources need a
  vision model. Gemini models handle both. With OpenRouter, pick a multimodal
  model for `AI_TRANSCRIPTION_MODEL` if your free default can't take audio.
- Free models are rate-limited. When that happens you get a clear "rate-limited,
  try again shortly" message instead of a generic error.

### Diagrams

Diagram code is checked server-side with Mermaid's real parser before it is
saved. If it doesn't parse, the exact parser error goes back to the model for up
to two repair attempts. If a diagram still fails to render in the browser, the
card repairs it once on its own and offers **Fix with AI**, **Edit**, **Copy
code**, and **SVG download**.

### Errors

API routes return `{ error: CODE, message, requestId }`. Messages are safe to
show users: provider errors, stack traces, and DB details stay in the server log,
tagged with the same `requestId`. See
[docs/02-system-architecture.md](docs/02-system-architecture.md#error-handling).

## Deploying (Vercel)

The hosted setup is the original one: Vercel + Clerk + UploadThing + Gemini or
Vertex, with Postgres on Supabase/Neon. Set these in the project's env:

- `NEXT_PUBLIC_AUTH_MODE=clerk` (or leave it unset), `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`
- `DATABASE_URL` (pooled) and `DIRECT_URL` (direct, for migrations)
- `UPLOADTHING_TOKEN`
- AI: `GEMINI_API_KEY`, or `GOOGLE_CLOUD_PROJECT` + `GOOGLE_CLOUD_LOCATION` + `GOOGLE_SERVICE_ACCOUNT_JSON`
- `NEXT_PUBLIC_APP_URL` (used for share links)
- Optional: `BRIEF_GENERATION_ASYNC=1` + Inngest keys (see [InngestDeployment.md](InngestDeployment.md))

Apply migrations to the production database with
`DIRECT_URL=... pnpm exec prisma migrate deploy`.

For self-hosting, the `Dockerfile` builds a standalone image. Pass
`NEXT_PUBLIC_AUTH_MODE`, `NEXT_PUBLIC_APP_URL`, and
`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` as build args.

## Scripts

```bash
pnpm dev               # dev server
pnpm build             # prisma generate + next build
pnpm test              # Vitest suite
pnpm lint              # ESLint (zero warnings)
pnpm typecheck         # tsc --noEmit
pnpm format            # Prettier
pnpm prisma:migrate    # create/apply migrations in development
pnpm prisma:seed       # demo data (SEED_USER_ID, or "local-user" in local mode)
pnpm prisma:studio
```

`pnpm test:e2e` and `pnpm test:a11y` are placeholders.

## Stack

Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · Prisma 7 + PostgreSQL ·
Clerk (optional) · UploadThing (optional) · Inngest (optional) · `@google/genai`
and OpenAI-compatible APIs · Mermaid · Vitest

## Docs

- [docs/02-system-architecture.md](docs/02-system-architecture.md): routes, data flow, errors, AI layer
- [docs/03-brief-contract.md](docs/03-brief-contract.md): brief output schema
- [docs/09-current-state.md](docs/09-current-state.md): per-area status
- [docs/hackathon-softworks-extracted.md](docs/hackathon-softworks-extracted.md): the original hackathon brief
