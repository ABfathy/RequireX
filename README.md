<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.png">
    <img src="docs/assets/banner-light.png" alt="RequireX" width="560">
  </picture>
</p>

<p align="center">Turn client calls, specs and chats into a requirements brief where every line links back to its source.</p>
<p align="center"><sub>Started at the EUI Hackathon 2026.</sub></p>
<p align="center"><a href="https://github.com/ABfathy/RequireX/actions/workflows/ci.yml"><img src="https://github.com/ABfathy/RequireX/actions/workflows/ci.yml/badge.svg" alt="CI"></a> <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a></p>

https://github.com/user-attachments/assets/e2c59a3b-ff27-46a4-88dc-0956c48bc615

<p align="center"><sub>Full quality (1080p, 60 fps) on the <a href="https://github.com/ABfathy/RequireX/releases/tag/launch-film">Launch film release</a>.</sub></p>

## What it does

You add everything from a client engagement: PDFs, voice notes, screenshots,
pasted notes. RequireX writes a brief from it with a summary, goals, open
ambiguities and follow-up questions. Each line has a tag for the source it came
from, and clicking the tag opens that source. You can ask for changes in chat,
and every regeneration is saved as a revision you can diff against the last.

You share the brief as a link. The client reads it without an account, comments
on lines, answers the questions and confirms. From there you can turn the brief
into a finalized spec. The brief can also draw Mermaid diagrams (flowcharts,
sequences, architecture, user journeys).

- `/app` is the workspace.
- `/brief/[shareToken]` is the client's review page. It's rate-limited and
  becomes read-only once confirmed.
- `/demo/workspace` and `/demo/brief` are demo views that need no login.

## Quick start (Docker)

You need Docker and an AI key from OpenRouter (free models work) or Google AI
Studio.

```bash
cp env.example .env
# edit .env: set OPENROUTER_API_KEY=... or GEMINI_API_KEY=...
docker compose up --build
```

Open <http://localhost:3000>. This starts Postgres, runs migrations and serves a
production build in local mode: no sign-in, one built-in user, uploads stored in
a Docker volume. <http://localhost:3000/api/health> shows which database,
storage and AI provider it picked up.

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

Use Node 22 and pnpm 10. Node 26 breaks the API routes right now ("Failed to
parse URL from [object Request]").

```bash
pnpm install
cp env.example .env            # add an AI key
docker compose up -d db        # or point DATABASE_URL at any Postgres
pnpm prisma:migrate            # apply migrations
pnpm prisma:seed               # optional demo data
pnpm dev
```

## Configuration

All settings are env vars, documented in [`env.example`](env.example). Each
integration has a local default and a hosted option:

| Concern      | Local (default)                      | Hosted                                       |
| ------------ | ------------------------------------ | -------------------------------------------- |
| Auth         | `NEXT_PUBLIC_AUTH_MODE=local`        | Clerk (`NEXT_PUBLIC_AUTH_MODE=clerk` + keys) |
| Database     | `docker compose up db`               | Any Postgres (Supabase, Neon, …)             |
| File storage | Disk (`.data/uploads`)               | UploadThing (set `UPLOADTHING_TOKEN`)        |
| AI           | OpenRouter / Gemini API key / Ollama | Gemini API or Vertex AI                      |
| Generation   | Inline (`BRIEF_GENERATION_ASYNC=0`)  | Inngest (`BRIEF_GENERATION_ASYNC=1`)         |

`NEXT_PUBLIC_AUTH_MODE` is baked in at build time, so rebuild after changing it.
Local mode has one user and no login. Don't expose it to the internet.

### AI providers

RequireX picks the provider from whichever key you set. `AI_PROVIDER` forces
one.

| Provider           | Set                                                  | Default model      |
| ------------------ | ---------------------------------------------------- | ------------------ |
| OpenRouter         | `OPENROUTER_API_KEY`                                 | `openrouter/free`  |
| Gemini (AI Studio) | `GEMINI_API_KEY`                                     | `gemini-2.5-flash` |
| Vertex AI          | `GOOGLE_CLOUD_PROJECT` + service-account credentials | `gemini-2.5-flash` |
| OpenAI-compatible  | `AI_PROVIDER=openai-compatible`, `AI_BASE_URL`       | `llama3.1`         |

- `AI_MODEL` sets the model for every task. `AI_DIAGRAM_MODEL` and
  `AI_TRANSCRIPTION_MODEL` override single tasks.
- `openrouter/free` sends each request to whichever free model is available, so
  speed varies a lot and a long brief can hit the 5-minute timeout. Pin one model
  with `AI_MODEL` if that happens. Rate-limited requests show a "try again
  shortly" message.
- RequireX asks for JSON Schema output. If a model rejects `response_format`, it
  retries with plain JSON instructions. `AI_JSON_MODE` pins one mode.
- Audio sources need a model that accepts audio, and image sources need a vision
  model. Gemini handles both. On OpenRouter, set `AI_TRANSCRIPTION_MODEL` to a
  multimodal model.

### Diagrams

The server runs each diagram through Mermaid's parser before saving it. If
parsing fails, the parser error goes back to the model for up to two repair
attempts. If a saved diagram still won't render in the browser, the card tries
one repair itself, then offers Fix with AI, Edit, Copy code and SVG download.

### Errors

API routes return `{ error: CODE, message, requestId }`. The message is safe to
show users. Provider errors, stack traces and database details go to the server
log under the same `requestId`. See
[docs/architecture.md](docs/architecture.md#error-handling).

## Deploying (Vercel)

The original hosted setup is Vercel, Clerk, UploadThing and Gemini or Vertex,
with Postgres on Supabase or Neon. Set these env vars on the Vercel project:

- `NEXT_PUBLIC_AUTH_MODE=clerk` (or leave it unset), `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`
- `DATABASE_URL` (pooled) and `DIRECT_URL` (direct, for migrations)
- `UPLOADTHING_TOKEN`
- AI: `GEMINI_API_KEY`, or `GOOGLE_CLOUD_PROJECT` + `GOOGLE_CLOUD_LOCATION` + `GOOGLE_SERVICE_ACCOUNT_JSON`
- `NEXT_PUBLIC_APP_URL` (used in share links)
- Optional: `BRIEF_GENERATION_ASYNC=1` + Inngest keys (see [docs/inngest-deployment.md](docs/inngest-deployment.md))

Run migrations against production with
`DIRECT_URL=... pnpm exec prisma migrate deploy`.

To self-host, build the `Dockerfile` into a standalone image. Pass
`NEXT_PUBLIC_AUTH_MODE`, `NEXT_PUBLIC_APP_URL` and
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

## Stack

Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · Prisma 7 + PostgreSQL ·
Clerk (optional) · UploadThing (optional) · Inngest (optional) · `@google/genai`
and OpenAI-compatible APIs · Mermaid · Vitest

## Docs

- [docs/architecture.md](docs/architecture.md): routes, data flow, errors, AI layer
- [docs/brief-contract.md](docs/brief-contract.md): how a brief is stored and reviewed
- [docs/inngest-deployment.md](docs/inngest-deployment.md): running source preprocessing on Inngest
- [docs/hackathon-softworks-extracted.md](docs/hackathon-softworks-extracted.md): the original hackathon brief

## License

[MIT](LICENSE)
