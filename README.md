# Sereno

**[English](README.md)** · **[Português](README.pt-BR.md)** · **[Español](README.es.md)**

A playlist where the listener gets **one song a day**.

The creator pastes YouTube or Spotify links and writes a note for each track. The listener opens a link, with no account and nothing to install: they see today's track with its note and, as the clock runs, the note for the next track **slowly putting itself in order** during the 24 hours before it is released. Not even the song's title shows up before its time.

![Sereno's intro page: the note for the next track at three moments, scrambled, halfway and whole](docs/media/sobre-en.png)

<!-- 🧑 Record the GIF of the note unscrambling as docs/media/sereno.gif (390 px wide) and put it here:
![The note for the next track putting itself in order](docs/media/sereno.gif)
-->

## How it works

1. **Paste the links**, one song for each day, in the order you want.
2. **Write a note for each song.** It arrives scrambled and settles into place until the song is released. Lyrics, a translation or chords are optional.
3. **Send one link.** Whoever receives it only sees the song of the day, and opens it in their own YouTube or Spotify app.

The app has an intro page at `/sobre` (shown in the language of the visitor's browser, with a language selector in the footer).

## Why it is different

- **No sign-up.** The creator gets a secret edit link; the listener just opens the public link. Signing in with Google, Facebook or email and password only appears if the instance's host turns it on.
- **No keys.** No third-party account or API key is needed. The only required variable is `DATABASE_URL`.
- **No spoilers, by construction.** A track that has not been released never reaches anyone's browser: no title, no artist, no cover, no link, no note text. The server decides the time.
- **Links only.** Sereno stores no audio and puts no player on the page; it opens the song in the listener's own YouTube or Spotify app.
- Lyrics and translation, calendar (`.ics`), push reminders, an "At each person's pace" mode (each listener starts on their own day 1), and the interface in English, Español and Português (pt-BR).
- Export, duplicate and import; a printable booklet; an Atom feed; an epilogue; replies to the note; per-playlist themes.

## Run your own instance

Anyone can host Sereno. The full steps are in **[docs/self-hosting.md](docs/self-hosting.md)** (written in Portuguese for now).

**On Vercel, for free** (with a Neon database; push reminders go out at the exact moment of each track through Vercel Queues, in beta, and a daily cron is the safety net):

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/MarceloGiazzon/Sereno)

When importing, set `CRON_SECRET` and `ENABLE_EXPERIMENTAL_COREPACK=1`. The first deploy fails without a database: create one under **Storage → Neon** (Production environment only) and redeploy. `PUBLIC_URL` is recommended to pin the domain (the guide explains why).

**On a VPS with Docker** (automatic HTTPS with Caddy, and push reminders on time):

```bash
git clone https://github.com/MarceloGiazzon/Sereno.git && cd Sereno/deploy
printf "DOMAIN=sereno.yourdomain.com\nPOSTGRES_PASSWORD=%s\n" "$(openssl rand -hex 24)" > .env
docker compose -f docker-compose.prod.yml up -d --build
```

The domain's DNS must point to the VPS before you start it. To see the product working in half an hour, the guide includes a demo playlist where each "day" lasts 5 minutes (`scripts/examples/demo.json`).

## Development

Requirements: Node 24 (`.nvmrc`), pnpm 10 and Docker (for Postgres).

```bash
pnpm install
cp .env.example .env
pnpm db:up          # development Postgres
pnpm db:migrate
pnpm dev            # http://127.0.0.1:3000 (use 127.0.0.1, not localhost)
```

| Command | What it does |
|---|---|
| `pnpm verify` | lint, typecheck and unit tests (run before every commit) |
| `pnpm test:int` | integration tests, against the database |
| `pnpm test:e2e` | end-to-end tests (Playwright), with a controlled clock |
| `pnpm perf` | production build and performance budget (Lighthouse CI) |
| `pnpm seed:json <file>` | creates a playlist from a JSON file (examples in `scripts/examples/`) |
| `pnpm db:generate` / `pnpm db:migrate` | generate and apply migrations |

Anyone writing code here (person or agent) should read [AGENTS.md](AGENTS.md). The implementation plan, progress and open questions are in [docs/implementacao/](docs/implementacao/README.md) (in Portuguese).

## Architecture in 10 lines

1. A single **Next.js 16** app (App Router, React 19, TypeScript) and a **PostgreSQL** database with Drizzle. No monorepo and no external services; on Vercel, exact-time reminders use the platform's own Vercel Queues (beta).
2. `src/core/` is **pure**: release calendar, scrambled-note engine, link parsing. It imports no `next`, `react`, database or clock; it receives `now` as a parameter.
3. `src/server/` holds database access, the services (create, edit, listen), the API routes and the jobs (push reminders, link checks).
4. Listener data leaves **only** through `toListenerView()`, which decides what may already be shown. Pages, JSON, the feed, the booklet, the share image, `.ics` and push all go through it.
5. The note being revealed is computed on the server on every request; the client only animates what it received.
6. The creator is identified by a long token in the link; the database stores only its hash. A listener in the "at each person's pace" mode has an anonymous cookie.
7. `src/components/` and `src/styles/` implement the prototype in `mockup/`, in plain CSS, with no Tailwind and no component library.
8. Interface text goes through `t()` (`src/i18n/`), in three languages.
9. The tests include a mandatory E2E that downloads every public output with the clock before release and requires that nothing of the closed track appears.
10. An instance runs with Docker Compose (app, Postgres, Caddy) or on Vercel; the app runs its own jobs, or Vercel calls them by cron.

## Architecture decisions

These are written in Portuguese.

- [ADR 0001 · Stack: Next.js + PostgreSQL + Drizzle](docs/adr/0001-stack.md)
- [ADR 0002 · Anti-spoiler model](docs/adr/0002-anti-spoiler.md)
- [ADR 0003 · Links only and no sign-up](docs/adr/0003-so-links-zero-cadastro.md)
- [ADR 0004 · A single app instead of a monorepo](docs/adr/0004-app-unico.md)

## License

[MIT](LICENSE).
