# 03 · Modelo de dados

Banco: **PostgreSQL 17**. ORM: **Drizzle**. Migrations geradas por `drizzle-kit generate` e commitadas em `drizzle/`.

## Diagrama

```
playlists 1───* tracks 1───1 track_notes
    │              ├───* track_texts   (lyrics | translation | chords, um de cada por faixa)
    │              └───* replies       (respostas ao bilhete, T78)
    ├───* listeners       (modo presente)
    ├───* push_subscriptions ───? listeners
    └───* reports
instance_settings          (chave-valor: chaves VAPID e o registro dos avisos, T65)

M9 · contas e convites (migration 0008; veja "Contas e convites" abaixo)
users 1───* auth_identities     (Google, Facebook)
      ├───* sessions
      ├───* email_tokens        (verificar o e-mail, nova senha)
      ├───* playlists           (playlists.owner_user_id, nulo se criada sem conta)
      └───* invites             (invites.claimed_user_id, quando resgatado por uma conta)
playlists 1───* invites ───? listeners        (invites.listener_id, modo presente)
push_subscriptions ───? invites               (push_subscriptions.invite_id)
```

## Schema completo (`src/server/db/schema.ts`)

Copie este arquivo. Ele é a fonte de verdade: se algo aqui divergir de outro documento, **vale este**.

```ts
import { sql } from "drizzle-orm";
import {
  boolean, check, date, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, index,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const calendarMode = pgEnum("calendar_mode", ["fixed", "per_listener"]);
export const playlistStatus = pgEnum("playlist_status", ["draft", "published", "paused", "removed"]); // "paused": M9, T114
export const linkStatus = pgEnum("link_status", ["unknown", "ok", "broken"]);
export const textKind = pgEnum("text_kind", ["lyrics", "translation", "chords"]);
export const reportReason = pgEnum("report_reason", ["copyright", "offensive", "spam", "other"]);

export const playlists = pgTable("playlists", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  editTokenHash: text("edit_token_hash").notNull().unique(),     // sha256 hex do token de edição
  title: text("title").notNull().default(""),
  description: text("description"),
  creatorName: text("creator_name"),
  timezone: text("timezone").notNull().default("America/Sao_Paulo"), // IANA
  releaseTime: text("release_time").notNull().default("08:00"),      // "HH:mm" no fuso acima
  startDate: date("start_date", { mode: "string" }).notNull(),       // "YYYY-MM-DD"
  calendarMode: calendarMode("calendar_mode").notNull().default("fixed"),
  dayLengthSeconds: integer("day_length_seconds").notNull().default(86400),
  epilogue: text("epilogue"),   // T76: bilhete sem música no instante da posição N+1; null = sem epílogo
  repliesEnabled: boolean("replies_enabled").notNull().default(false), // T78: quem ouve responde
  theme: text("theme", { enum: THEMES }).notNull().default("sereno"), // T79: id de src/core/themes.ts; o servidor valida, o banco não
  status: playlistStatus("status").notNull().default("draft"),
  publishedAt: ts("published_at"),
  removedAt: ts("removed_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [
  check("playlists_day_length", sql`${t.dayLengthSeconds} between 60 and 86400`),
  check("playlists_release_time", sql`${t.releaseTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
  check("playlists_epilogue", sql`char_length(${t.epilogue}) between 1 and 600`),
]);

export const tracks = pgTable("tracks", {
  id: uuid("id").primaryKey().defaultRandom(),
  playlistId: uuid("playlist_id").notNull().references(() => playlists.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),                 // 1..N, contíguo
  title: text("title").notNull().default(""),
  artist: text("artist").notNull().default(""),
  coverUrl: text("cover_url"),
  youtubeId: text("youtube_id"),
  youtubeStart: integer("youtube_start").notNull().default(0),  // segundos
  youtubeMusic: boolean("youtube_music").notNull().default(false),
  spotifyId: text("spotify_id"),
  linkStatus: linkStatus("link_status").notNull().default("unknown"),
  linkCheckedAt: ts("link_checked_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [
  uniqueIndex("tracks_playlist_position_uq").on(t.playlistId, t.position),
  check("tracks_has_link", sql`${t.youtubeId} is not null or ${t.spotifyId} is not null`),
  check("tracks_position_positive", sql`${t.position} >= 1`),
]);

/** Bilhete. A permutação NUNCA vai ao cliente; só o resultado de revealTokens(). */
export const trackNotes = pgTable("track_notes", {
  trackId: uuid("track_id").primaryKey().references(() => tracks.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  // Por palavras (5 ou mais, D-021), por letras (menos de 5 palavras) ou sem embaralhar (D-003, D-019).
  mode: text("mode").$type<"words" | "letters" | "none">().notNull().default("words"),
  tokens: jsonb("tokens").$type<string[]>().notNull(),
  initialOrder: jsonb("initial_order").$type<number[]>().notNull(),
  settleOrder: jsonb("settle_order").$type<number[]>().notNull(),
  tokenIds: jsonb("token_ids").$type<string[]>().notNull(),
  // Modo `letters`: quantas letras tem cada palavra, para a tela agrupá-las.
  groups: jsonb("groups").$type<number[]>(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const trackTexts = pgTable("track_texts", {
  id: uuid("id").primaryKey().defaultRandom(),
  trackId: uuid("track_id").notNull().references(() => tracks.id, { onDelete: "cascade" }),
  kind: textKind("kind").notNull(),
  lang: text("lang").notNull(),          // BCP 47: "pt-BR", "es", "en"…
  body: text("body").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("track_texts_track_kind_uq").on(t.trackId, t.kind)]);

/** Ouvinte anônimo do modo presente. O token fica em cookie; aqui só o hash. */
export const listeners = pgTable("listeners", {
  id: uuid("id").primaryKey().defaultRandom(),
  playlistId: uuid("playlist_id").notNull().references(() => playlists.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  startedAt: ts("started_at").notNull().defaultNow(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("listeners_playlist_idx").on(t.playlistId)]);

export const pushSubscriptions = pgTable("push_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  playlistId: uuid("playlist_id").notNull().references(() => playlists.id, { onDelete: "cascade" }),
  listenerId: uuid("listener_id").references(() => listeners.id, { onDelete: "cascade" }),
  // O navegador dá um endpoint por aparelho, e o aparelho pode assinar várias playlists: a unicidade é
  // por (playlist, endpoint), não só pelo endpoint (D-008).
  endpoint: text("endpoint").notNull(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  // A língua da interface de quem assinou: o aviso sai nela (D-015).
  locale: text("locale").notNull().default("pt-BR"),
  lastNotifiedPosition: integer("last_notified_position").notNull().default(0),
  // Falhas seguidas. 404 e 410 removem a linha na hora; outra falha só a remove com 5 falhas ou mais
  // e 7 dias desde `failingSince` (R-24); um envio que dá certo zera as duas colunas.
  failedCount: integer("failed_count").notNull().default(0),
  // O instante da primeira falha da sequência atual; nulo se o último envio deu certo (T96).
  failingSince: ts("failing_since"),
  // Um envio em andamento reservou a linha até este instante (2 min); dois envios ao mesmo tempo não
  // avisam a mesma pessoa duas vezes. Vence sozinha se o processo cair (T97).
  claimedUntil: ts("claimed_until"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [
  index("push_playlist_idx").on(t.playlistId),
  uniqueIndex("push_playlist_endpoint_uq").on(t.playlistId, t.endpoint),
]);

export const reports = pgTable("reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  playlistId: uuid("playlist_id").notNull().references(() => playlists.id, { onDelete: "cascade" }),
  reason: reportReason("reason").notNull(),
  details: text("details"),
  createdAt: ts("created_at").notNull().defaultNow(),
  resolvedAt: ts("resolved_at"),
});

// T78: resposta de quem ouve a um bilhete já liberado. Só o texto e a hora: sem nome, sem ouvinte,
// sem IP. Só o link de edição lê; apagar a faixa ou a playlist apaga as respostas.
export const replies = pgTable("replies", {
  id: uuid("id").primaryKey().defaultRandom(),
  trackId: uuid("track_id").notNull().references(() => tracks.id, { onDelete: "cascade" }),
  body: text("body").notNull(),                // 1..600, aparado
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [
  index("replies_track_idx").on(t.trackId),
  check("replies_body_length", sql`char_length(${t.body}) between 1 and 600`),
]);

export const instanceSettings = pgTable("instance_settings", {
  key: text("key").primaryKey(),               // ex.: "vapid"
  value: jsonb("value").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export type Playlist = typeof playlists.$inferSelect;
export type Track = typeof tracks.$inferSelect;
export type TrackNote = typeof trackNotes.$inferSelect;
export type TrackText = typeof trackTexts.$inferSelect;
export type Listener = typeof listeners.$inferSelect;
export type Reply = typeof replies.$inferSelect;
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
```

## Contas e convites (M9, migration 0008)

O código vive em `src/server/db/schema.ts` (vale ele); a especificação completa, com o TypeScript de cada tabela, está em [12 · seção 5](12-contas-e-convites.md#5-modelo-de-dados). Resumo:

| Tabela | Para quê | Chaves e restrições |
|---|---|---|
| `users` | Uma pessoa registrada: `email` (normalizado, nulo em conta do Facebook), `email_verified_at`, `password_hash` (`scrypt$…`, nulo se só entra por Google ou Facebook), `display_name` (até 60), `locale`, `failed_login_count`, `locked_until` | `users_email_uq` único (vários nulos); `check` do nome |
| `auth_identities` | A ligação com o Google ou o Facebook: `provider`, `provider_user_id` (o `sub` ou o `id`, nunca o e-mail), `email` | `user_id` → `users` (cascade); único em `(provider, provider_user_id)` e em `(user_id, provider)` |
| `sessions` | O "estar logado": só o `token_hash`, `last_seen_at`, `expires_at` | `user_id` → `users` (cascade); `token_hash` único |
| `email_tokens` | Verificar o e-mail ou redefinir a senha: `kind` (`verify`, `reset`), `token_hash`, `expires_at`, `used_at` | `user_id` → `users` (cascade); `token_hash` único |
| `invites` | Convite de uso único: `code` em texto (D11), `label`, `status` (`pending`, `claimed`, `revoked`), `claimed_at`, `claimed_user_id`, `claim_token_hash`, `listener_id` | `playlist_id` → `playlists` (cascade); `claimed_user_id` e `listener_id` com `set null`; `code` e `claim_token_hash` únicos; `check` do rótulo (até 60) |

Colunas novas em tabelas que já existiam:

| Tabela | Coluna | Detalhe |
|---|---|---|
| `playlists` | `owner_user_id` | `uuid` → `users`, `set null`; nulo se a playlist foi criada sem conta. Índice `playlists_owner_idx` |
| `playlists` | `audience` | `link` (padrão, como era) ou `invite` (só convidados) |
| `playlists` | `status` | ganha o valor `paused` (entre `published` e `removed`) |
| `push_subscriptions` | `invite_id` | `uuid` → `invites`, `cascade`; o convite pelo qual o aviso foi pedido (T131) |

Regras de integridade que o código garante (o banco não verifica):

1. O e-mail é sempre gravado normalizado (`normalizeEmail`). Nunca como veio.
2. Uma conta sem `password_hash` e sem nenhuma identidade não pode existir. Desligar o último método é recusado (409 `LOCKED`, `error.lastLoginMethod`).
3. `invites.status = 'claimed'` implica `claimed_at` e `claim_token_hash` preenchidos. Reabrir zera os quatro campos de resgate (`claimed_at`, `claimed_user_id`, `claim_token_hash`, `listener_id`).
4. Todo resgate roda numa transação com `SELECT … FOR UPDATE` no convite. Dois cliques ao mesmo tempo: um ganha, o outro recebe `INVITE_USED`.
5. `playlists.status = 'paused'` só nasce de `published`. Publicar de novo leva a `published`. A moderação continua podendo levar qualquer status a `removed`; restaurar leva a `published`.
6. Na migration, o valor `paused` do enum é criado com `ALTER TYPE … ADD VALUE`: nenhum `UPDATE` ou `DEFAULT` pode usá-lo na mesma transação.

## Cliente do banco (`src/server/db/client.ts`)

```ts
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../env";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { sql?: ReturnType<typeof postgres> };

// Reaproveita a conexão entre recarregamentos no `next dev`.
const sqlClient = globalForDb.sql ?? postgres(env().DATABASE_URL, { max: 10, prepare: false });
if (env().NODE_ENV !== "production") globalForDb.sql = sqlClient;

export const db = drizzle(sqlClient, { schema });
export type Db = typeof db;
```

`prepare: false` mantém a compatibilidade com poolers (Neon, PgBouncer).

`scripts/migrate.ts` (usado por `pnpm db:migrate` e no build da Vercel):

```ts
import { runMigrations } from "../src/server/db/migrate";

runMigrations()
  .then(() => console.log("Migrations aplicadas."))
  .catch((err) => { console.error(err); process.exit(1); });
```

O `tsconfig` precisa resolver `@/` também nos scripts. O `tsx` lê o `paths` do `tsconfig.json` sem configuração extra.

## Migrations (`src/server/db/migrate.ts`)

```ts
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import path from "node:path";
import { env } from "../env";

export async function runMigrations() {
  const client = postgres(env().DATABASE_URL, { max: 1 });
  try {
    await migrate(drizzle(client), { migrationsFolder: path.join(process.cwd(), "drizzle") });
  } finally {
    await client.end();
  }
}
```

`drizzle.config.ts`:

```ts
import { defineConfig } from "drizzle-kit";

// O drizzle-kit não carrega o .env sozinho (Node 24 tem process.loadEnvFile).
try { process.loadEnvFile(".env"); } catch { /* sem .env: usa o ambiente */ }

export default defineConfig({
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL! },
});
```

Scripts do `package.json`:

```json
"db:up": "docker compose up -d db",
"db:generate": "drizzle-kit generate",
"db:migrate": "tsx --env-file-if-exists=.env scripts/migrate.ts",
"db:studio": "drizzle-kit studio"
```

## Regras de integridade que o código precisa garantir

O banco não verifica estas regras, então os serviços precisam verificar.

1. **Posições contíguas** de 1 a N em cada playlist, sem buracos. Depois de remover ou reordenar, renumere.
2. **Reordenar com índice único:** faça em transação, em duas fases, para não violar `tracks_playlist_position_uq`:

   ```ts
   await db.transaction(async (tx) => {
     // fase 1: tira todos do caminho
     await tx.update(tracks).set({ position: sql`${tracks.position} + 1000` }).where(eq(tracks.playlistId, playlistId));
     // fase 2: grava as posições finais
     for (const [i, id] of orderedIds.entries()) {
       await tx.update(tracks).set({ position: i + 1, updatedAt: new Date() }).where(eq(tracks.id, id));
     }
   });
   ```
3. **`track_notes` só existe se o bilhete não for vazio.** Bilhete vazio significa remover a linha.
4. **Sempre que `body` mudar, recalcule tudo** com `prepareNote()`: `tokens`, `initialOrder`, `settleOrder` e `tokenIds`.
5. **`updated_at`:** atualize manualmente em cada `update` (`updatedAt: new Date()`).
6. **Playlist `removed`:** responde 410 ao ouvinte e não aparece em nada. Só o `/admin` reverte.
7. **Resposta ao bilhete (T78):** só se grava para uma faixa **liberada** para quem responde (a hora do servidor e, no modo presente, o início do ouvinte do cookie), com `replies_enabled` ligado e sem `REPLIES_DISABLED=1`. Nunca entra na `ListenerView`; só a `EditorView` a lê.

## Dados de exemplo (seed de desenvolvimento)

`scripts/seed-json.ts` lê um JSON neste formato (usado na rota do advento e nos testes E2E). É também o arquivo que o editor exporta (T72); o esquema fica em `src/server/services/playlist-file.ts`:

```json
{
  "title": "Doze canções para atravessar dezembro",
  "description": "Uma música por dia, sempre às 8h.",
  "creatorName": "Ana",
  "epilogue": "Obrigado por ouvir até aqui.",
  "timezone": "America/Sao_Paulo",
  "releaseTime": "08:00",
  "startDate": "2026-12-01",
  "calendarMode": "fixed",
  "dayLengthSeconds": 86400,
  "theme": "sereno",
  "publish": true,
  "tracks": [
    {
      "url": "https://www.youtube.com/watch?v=XXXXXXXXXXX",
      "altUrl": "https://open.spotify.com/track/XXXXXXXXXXXXXXXXXXXXXX",
      "title": "Primeiro café",
      "artist": "Banda Norte",
      "note": "Comecei esta playlist num domingo de manhã…",
      "lyrics": { "lang": "pt-BR", "body": "…" },
      "translation": { "lang": "es", "body": "…" },
      "chords": "[G]Primeiro [D]café…"
    }
  ]
}
```

- `version` é opcional: a exportação escreve `1`, e o arquivo sem ela (o seed antigo) também vale.
- `theme` (T79) é opcional: sem ele, ou com um id que a instância não conhece, a playlist fica com `sereno`. O tema não muda o conteúdo, então não é motivo para recusar o arquivo.
- `title` e `artist` da faixa são opcionais e ficam vazios, como no editor; o script não busca os metadados.
- `chords` é a cifra em ChordPro, sem idioma (gravada como `und`).
- O rascunho (`publish` ausente ou `false`) pode vir sem título e sem faixas; `publish: true` exige os dois, como o botão Publicar.

 Ao terminar, imprime `Link público: <PUBLIC_URL>/p/<slug>` e `Link de edição: <PUBLIC_URL>/e/<token>`.
