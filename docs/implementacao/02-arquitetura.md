# 02 · Arquitetura

## Visão geral

```
Navegador ──HTTP──▶ Next.js (App Router, Node runtime)
                     ├── src/app/          rotas: páginas (Server Components) e API (Route Handlers)
                     ├── src/components/   componentes React (servidor e cliente)
                     ├── src/server/       serviços, repositórios, views, jobs; único lugar que fala com o banco
                     ├── src/core/         domínio PURO: calendário, revelação, links, ics (sem I/O)
                     ├── src/i18n/         dicionários e t()
                     └── src/styles/       CSS portado do mockup
                                │
                                ▼
                          PostgreSQL 17
```

**Fluxo de uma página do ouvinte:** `app/p/[slug]/page.tsx` → `server/services/listener.ts#getListenerPage(slug, now, listenerToken)` → repositórios → `server/views/listener.ts#toListenerView()` → componentes recebem **somente** a `ListenerView`.

**Fluxo de uma ação do criador:** componente cliente do editor → `fetch('/api/edit/<token>/…')` → route handler valida com Zod → serviço → repositório → resposta JSON (`EditorView`).

## Fronteiras (garantidas pelo ESLint)

| Pasta | Pode importar | Não pode importar |
|---|---|---|
| `src/core/**` | `luxon`, `zod`, outros arquivos de `src/core` | `next`, `react`, `drizzle-orm`, `postgres`, `src/server`, `src/app`, `src/components`, `process.env` |
| `src/server/**` | `src/core`, `drizzle-orm`, `postgres`, `web-push`, `nodemailer` (M9; usado em `src/server/mail/`), `zod`, `luxon` | `react`, `src/components`, `src/app` |
| `src/components/**` | `src/core` (só funções puras como `links.targets`), `src/i18n`, tipos de `src/server/views` (**apenas `import type`**) | `src/server` em tempo de execução |
| `src/app/**` | tudo | — |

Configuração do ESLint (trecho de `eslint.config.mjs`):

```js
{
  files: ["src/core/**/*.ts"],
  rules: {
    "no-restricted-imports": ["error", { patterns: [
      { group: ["next", "next/*", "react", "react-dom", "drizzle-orm", "drizzle-orm/*", "postgres", "web-push"], message: "src/core é puro." },
      { group: ["@/server/*", "@/app/*", "@/components/*"], message: "src/core não depende de camadas externas." },
    ]}],
    "no-restricted-globals": ["error", { name: "fetch", message: "Sem I/O no core." }],
    "no-restricted-properties": ["error",
      { object: "process", property: "env", message: "Configuração entra por parâmetro." },
      { object: "Date", property: "now", message: "Receba `now` por parâmetro." },
      { object: "Math", property: "random", message: "Use RandomSource (core/random.ts)." },
    ],
  },
},
{
  files: ["src/components/**/*.{ts,tsx}"],
  rules: {
    "no-restricted-imports": ["error", { patterns: [
      { group: ["@/server/*", "!@/server/views/*"], message: "Componentes não acessam o servidor." },
    ]}],
  },
},
```

O trecho acima é o desenho original. A configuração real (T71) pega também o caminho relativo (`**/server/**`), recusa `repos` e `db` nas rotas do ouvinte (`src/app/p`, `src/app/api/p`) e proíbe `seededRandom` fora de teste; as regras são testadas em `src/lint-boundaries.test.ts`.

## Árvore de arquivos (estado final)

```
.
├── AGENTS.md
├── README.md
├── LICENSE                         # MIT
├── .nvmrc                          # 24
├── .env.example
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
├── next.config.ts
├── eslint.config.mjs
├── prettier.config.mjs
├── vitest.config.ts
├── playwright.config.ts
├── drizzle.config.ts
├── drizzle/                        # migrations geradas (commitadas)
├── Dockerfile
├── docker-compose.yml              # desenvolvimento: só Postgres
├── deploy/
│   ├── docker-compose.prod.yml     # app + postgres + caddy
│   ├── Caddyfile
│   └── initdb/01-test-db.sql
├── vercel.json
├── public/
│   ├── sw.js                       # service worker: só push
│   └── icons/                      # ícones PWA (192, 512, maskable)
├── scripts/
│   └── seed-json.ts                # cria playlist a partir de JSON (rota do advento)
├── e2e/                            # testes Playwright
├── mockup/                         # protótipo estático (referência visual; não é servido pelo app)
├── docs/
└── src/
    ├── instrumentation.ts          # migrations no boot (Docker) e agendador interno
    ├── app/
    │   ├── layout.tsx
    │   ├── page.tsx                # início
    │   ├── manifest.ts
    │   ├── not-found.tsx
    │   ├── nova/page.tsx           # cria rascunho e redireciona para o editor
    │   ├── e/[token]/page.tsx      # editor
    │   ├── e/[token]/previa/page.tsx
    │   ├── p/[slug]/page.tsx       # ouvinte
    │   ├── p/[slug]/opengraph-image.tsx
    │   ├── p/[slug]/calendario.ics/route.ts
    │   ├── admin/page.tsx          # moderação (só com ADMIN_TOKEN)
    │   └── api/…                   # ver 05-api.md
    ├── components/
    │   ├── icons/Icon.tsx + IconSprite.tsx
    │   ├── layout/AppHeader.tsx, AppFooter.tsx, ThemeToggle.tsx
    │   ├── listener/…              # ver 06-telas-e-componentes.md
    │   ├── editor/…
    │   └── shared/CopyButton.tsx, Countdown.tsx, Callout.tsx
    ├── core/
    │   ├── random.ts
    │   ├── reveal/tokenize.ts, prepare.ts, state.ts, index.ts
    │   ├── calendar/calendar.ts, index.ts
    │   ├── links/parse.ts, targets.ts, metadata.ts, index.ts
    │   ├── ics/ics.ts
    │   ├── limits.ts               # limites de conteúdo (01-escopo)
    │   └── slug.ts
    ├── server/
    │   ├── env.ts                  # leitura e validação de variáveis
    │   ├── clock.ts                # getNow() (com relógio de teste)
    │   ├── db/client.ts, schema.ts, migrate.ts
    │   ├── repos/playlists.ts, tracks.ts, notes.ts, texts.ts, listeners.ts, push.ts, reports.ts, settings.ts
    │   ├── services/editor.ts, listener.ts, links.ts, push.ts, reports.ts
    │   ├── views/listener.ts, editor.ts
    │   ├── security/tokens.ts, rate-limit.ts, invite.ts
    │   ├── http/errors.ts, respond.ts
    │   └── jobs/scheduler.ts, notify-releases.ts, revalidate-links.ts
    ├── i18n/index.ts, pt-BR.ts, es.ts, en.ts
    └── styles/tokens.css, base.css, components.css
```

## Dependências

**Só estas.** Instale a versão estável mais recente no momento da instalação e não faça downgrade sem registrar em `DUVIDAS.md`.

| Pacote | Uso | Tipo |
|---|---|---|
| `next` (16.x), `react`, `react-dom` (19.x) | App | prod |
| `drizzle-orm`, `postgres` | Banco | prod |
| `zod` (4.x) | Validação de entrada e de ambiente | prod |
| `luxon` | Fuso horário e calendário | prod |
| `web-push` | Envio de push (M2) | prod |
| `chordsheetjs` | Cifras (M4) | prod |
| `@vercel/queue` | Despertar no instante exato do aviso, só na Vercel (T62, D-020). O app só o usa quando `VERCEL=1` | prod |
| `nodemailer` | Enviar e-mail por SMTP (verificação de e-mail e nova senha), só quando a instância define `SMTP_URL` (M9, T117, [ADR 0005](../adr/0005-contas-opcionais-e-convites.md)) | prod |
| `typescript`, `@types/node`, `@types/react`, `@types/luxon`, `@types/web-push`, `@types/nodemailer` | Tipos | dev |
| `drizzle-kit` | Migrations | dev |
| `eslint`, `eslint-config-next`, `typescript-eslint`, `prettier` | Qualidade | dev |
| `vitest`, `fast-check`, `@vitest/coverage-v8` | Testes unitários | dev |
| `@playwright/test` | Testes E2E | dev |
| `tsx` | Rodar scripts TS (`scripts/seed-json.ts`) | dev |

## Versões de ambiente

- **Node.js 24 LTS** (`.nvmrc` com `24`)
- **pnpm 10** (`"packageManager": "pnpm@10.x.x"` no `package.json`)
- **PostgreSQL 17**

## `tsconfig.json` (pontos obrigatórios)

```jsonc
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "exactOptionalPropertyTypes": false,
    "paths": { "@/*": ["./src/*"] }
  }
}
```

## Variáveis de ambiente

Lidas **somente** em `src/server/env.ts`, validadas com Zod na primeira chamada.

| Variável | Obrigatória | Padrão | Uso |
|---|---|---|---|
| `DATABASE_URL` | **sim** | — | Conexão Postgres |
| `PUBLIC_URL` | não | Vercel: `https://${VERCEL_PROJECT_PRODUCTION_URL}`; senão `http://127.0.0.1:3000` | Links absolutos (OG, `.ics`, push) |
| `CREATOR_INVITE_CODE` | não | vazio = criação aberta | Exige código para criar playlist |
| `ADMIN_TOKEN` | não | vazio = `/admin` desligado | Moderação (mínimo de 24 caracteres) |
| `OPERATOR_NAME` | não | vazio = a página `/privacidade` diz que o operador não se identificou | Nome de quem opera a instância (T69) |
| `CONTACT_EMAIL` | não | vazio = sem contato na página | E-mail de contato da página `/privacidade` (T69); só vira `mailto:` com a forma de um endereço |
| `ALLOW_SHORT_DAYS` | não | `0` | `1` permite `dayLengthSeconds` entre 60 e 86400 (demo) |
| `REPLIES_DISABLED` | não | `0` | `1` bloqueia as respostas ao bilhete em toda a instância, mesmo nas playlists que as ligaram (T78) |
| `SPOTIFY_OG_METADATA` | não | `1` | `0` desliga a leitura das meta tags da página do Spotify (artista) |
| `RUN_MIGRATIONS_ON_START` | não | `0` | `1` aplica migrations no boot (Docker) |
| `INTERNAL_SCHEDULER` | não | `1` fora da Vercel, `0` na Vercel | Roda os jobs (push, revalidação) dentro do processo |
| `CRON_SECRET` | não | — | A Vercel manda `Authorization: Bearer <CRON_SECRET>` para `/api/cron/*` |
| `SERENO_TEST_CLOCK` | não | `0` | `1` aceita o cabeçalho `x-sereno-now` (somente se `NODE_ENV !== "production"`) |
| `SMTP_URL` | não | vazio = sem cadastro por e-mail e senha | Servidor de e-mail, por exemplo `smtps://usuario:senha@smtp-relay.brevo.com:465` (M9). Vem sempre junto com `MAIL_FROM` |
| `MAIL_FROM` | não | vazio | Remetente dos e-mails, por exemplo `Sereno <no-reply@seudominio.com>` (M9). Obrigatório junto com `SMTP_URL` |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | não | vazio = sem Google | Entrar com Google (M9). As duas juntas, ou nenhuma |
| `AUTH_FACEBOOK_ID`, `AUTH_FACEBOOK_SECRET` | não | vazio = sem Facebook | Entrar com Facebook (M9). As duas juntas, ou nenhuma |
| `CREATE_REQUIRES_ACCOUNT` | não | `0` | `1` só deixa criar playlist quem está logado (M9, R26-10) |
| `SERENO_FAKE_MAIL` | não | `0` | **Só em dev e testes** (ignorada em produção): grava cada e-mail como JSON em `.sereno-mail/` em vez de enviar (M9) |
| `SERENO_FAKE_OAUTH` | não | `0` | **Só em dev e testes** (ignorada em produção): Google e Facebook viram um provedor falso local (M9) |

As variáveis do M9 (a partir de `SMTP_URL`) não entram no `schema` de referência abaixo; a T116 as acrescenta, com os pares validados (`SMTP_URL` com `MAIL_FROM`, `AUTH_GOOGLE_*`, `AUTH_FACEBOOK_*`). O detalhe de cada uma está em [12 · seção 6](12-contas-e-convites.md#6-variáveis-de-ambiente).

```ts
// src/server/env.ts — referência
import { z } from "zod";

const bool = z.enum(["0", "1"]).default("0").transform((v) => v === "1");

const schema = z.object({
  DATABASE_URL: z.string().url(),
  PUBLIC_URL: z.string().url().optional(),
  CREATOR_INVITE_CODE: z.string().min(4).optional().or(z.literal("").transform(() => undefined)),
  ADMIN_TOKEN: z.string().min(24).optional().or(z.literal("").transform(() => undefined)),
  ALLOW_SHORT_DAYS: bool,
  SPOTIFY_OG_METADATA: z.enum(["0", "1"]).default("1").transform((v) => v === "1"),
  RUN_MIGRATIONS_ON_START: bool,
  INTERNAL_SCHEDULER: z.enum(["0", "1"]).optional(),
  CRON_SECRET: z.string().optional(),
  SERENO_TEST_CLOCK: bool,
  VERCEL: z.string().optional(),
  VERCEL_PROJECT_PRODUCTION_URL: z.string().optional(),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

let cached: ReturnType<typeof build> | undefined;

function build() {
  const raw = schema.parse(process.env);
  const publicUrl =
    raw.PUBLIC_URL ??
    (raw.VERCEL_PROJECT_PRODUCTION_URL ? `https://${raw.VERCEL_PROJECT_PRODUCTION_URL}` : "http://127.0.0.1:3000");
  return {
    ...raw,
    publicUrl: publicUrl.replace(/\/$/, ""),
    internalScheduler: raw.INTERNAL_SCHEDULER ? raw.INTERNAL_SCHEDULER === "1" : raw.VERCEL !== "1",
    testClock: raw.SERENO_TEST_CLOCK && raw.NODE_ENV !== "production",
  };
}

export function env() {
  return (cached ??= build());
}
```

## Relógio

```ts
// src/server/clock.ts — referência
import { env } from "./env";

/** Instante atual. Em teste (SERENO_TEST_CLOCK=1, fora de produção), aceita o cabeçalho x-sereno-now (ISO 8601). */
export function getNow(headers?: Headers): Date {
  if (env().testClock && headers) {
    const fake = headers.get("x-sereno-now");
    if (fake) {
      const d = new Date(fake);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }
  return new Date();
}
```

Em Server Components: `getNow(await headers())`. Em Route Handlers: `getNow(request.headers)`.

## Agendador

- **Aviso no instante exato (T62, D-020):** em vez de espiar de tempos em tempos, `jobs/wake.ts` calcula o **próximo instante em que uma faixa chega para quem pediu aviso** (`planWake`) e agenda **um** despertar para ele; ao acordar, espera o instante exato (se faltam até 60 s), avisa via `notifyReleases` e agenda o seguinte (`runWake`). O despertar é só um relógio: `notifyReleases` recupera atrasos, então um despertar perdido atrasa o aviso e nunca o perde. Um envio que falha é tentado de novo com a espera dobrando (1, 2, 4… até 60 min), e a assinatura só sai por 404 ou 410, ou depois de 7 dias falhando sem nenhum envio dar certo (T96, R-24). Reagenda-se depois de qualquer mudança que mova instantes (assinar, mudar o calendário, faixa nova ou removida, restaurar uma playlist). A mensagem da fila leva só o instante; nada da playlist nem das faixas.
  - **Vercel:** o despertar é uma mensagem com atraso na Vercel Queues (beta, grátis no Hobby; `delaySeconds` inteiro, até 7 dias), chegando 15 s antes, e `POST /api/queues/wake` (consumidor em modo push, `experimentalTriggers` no `vercel.json`) espera o resto. Não pede chave: a autenticação é o OIDC da própria Vercel. O **cron diário continua** e, além de avisar, refaz o encadeamento se ele quebrar (rede de segurança).
  - **Docker / VPS:** o mesmo planejamento com um `setTimeout` no processo; o intervalo de 5 minutos fica como rede de segurança.
- **Docker / VPS:** `src/instrumentation.ts` inicia `startScheduler()` quando `env().internalScheduler` é verdadeiro. O agendador liga o despertar por temporizador e roda `notifyReleases()` a cada 5 minutos e `revalidateLinks()` a cada 6 horas, com `setInterval` e uma trava para não sobrepor execuções.
- **Vercel:** o `vercel.json` agenda `/api/cron/notify` uma vez por dia (limite do plano Hobby: uma vez por dia e **sem garantia de minuto**, a hora cai em qualquer ponto da hora marcada). É a rede de segurança; o aviso no instante exato vem do despertar pela fila (acima). Se a fila (beta) mudar ou falhar, o push volta a ser diário e o `.ics` segue como lembrete.
- **Liberação de faixas não depende de job.** O estado é sempre calculado a partir do tempo.

```ts
// src/instrumentation.ts — referência
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { env } = await import("./server/env");
  if (env().RUN_MIGRATIONS_ON_START) {
    const { runMigrations } = await import("./server/db/migrate");
    await runMigrations();
  }
  if (env().internalScheduler) {
    const { startScheduler } = await import("./server/jobs/scheduler");
    startScheduler();
  }
}
```

## Cabeçalhos HTTP (em `next.config.ts`)

```ts
async headers() {
  return [
    { source: "/e/:path*", headers: [
      { key: "Referrer-Policy", value: "no-referrer" },      // não vazar o token de edição
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
      { key: "Cache-Control", value: "private, no-store" },
    ]},
    { source: "/p/:path*", headers: [
      { key: "X-Robots-Tag", value: "noindex" },              // playlists são não listadas
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    ]},
    { source: "/(.*)", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ]},
  ];
}
```

Também em `next.config.ts`: `output: "standalone"` (para o Docker) e `poweredByHeader: false`.

## Rotas de página

| Rota | Tipo | Descrição |
|---|---|---|
| `/` | Server | Início: o que é, botão "Criar playlist", "Minhas playlists neste aparelho" (componente cliente) |
| `/nova` | Server (com formulário) | Se houver `CREATOR_INVITE_CODE`, pede o código. Cria o rascunho via `POST /api/playlists` e redireciona para `/e/<token>`. |
| `/e/[token]` | Server busca a `EditorView` e entrega a um Client Component | Editor |
| `/e/[token]/previa` | Server | Visão do ouvinte com controle de tempo (M2, T46) |
| `/p/[slug]` | Server, `force-dynamic` | Ouvinte |
| `/p/[slug]/calendario.ics` | Route Handler | Calendário com alarmes (M2) |
| `/admin` | Server | Moderação, se `ADMIN_TOKEN` estiver definido e for enviado em `?token=` (M2) |
