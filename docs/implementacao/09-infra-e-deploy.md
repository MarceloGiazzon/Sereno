# 09 · Infraestrutura e deploy

Dois caminhos de instância, ambos **sem chaves de terceiros**:

| Caminho | Para quem | Custo |
|---|---|---|
| **A. VPS com Docker** (`deploy/docker-compose.prod.yml`) | Quem tem um servidor ou quer o push no horário certo | VPS de cerca de US$ 5/mês e um domínio |
| **B. Vercel + Neon** | Quem quer um clique e custo zero | Grátis; o push sai no instante exato pela Vercel Queues (beta), com o cron diário de rede de segurança |

## Desenvolvimento local

`docker-compose.yml` (raiz, só o banco):

```yaml
services:
  db:
    image: postgres:17-alpine
    environment:
      POSTGRES_USER: sereno
      POSTGRES_PASSWORD: sereno
      POSTGRES_DB: sereno
    ports: ["5432:5432"]
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ./deploy/initdb:/docker-entrypoint-initdb.d:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U sereno"]
      interval: 2s
      timeout: 3s
      retries: 20
volumes:
  pgdata:
```

`deploy/initdb/01-test-db.sql`:

```sql
CREATE DATABASE sereno_test OWNER sereno;
```

`.env.example`:

```bash
# Obrigatória
DATABASE_URL=postgres://sereno:sereno@127.0.0.1:5432/sereno

# Opcionais
PUBLIC_URL=http://127.0.0.1:3000
CREATOR_INVITE_CODE=
ADMIN_TOKEN=
ALLOW_SHORT_DAYS=0
SPOTIFY_OG_METADATA=1
RUN_MIGRATIONS_ON_START=0
INTERNAL_SCHEDULER=
CRON_SECRET=

# Somente desenvolvimento e teste
SERENO_TEST_CLOCK=0
SERENO_FAKE_OEMBED=0
DATABASE_URL_TEST=postgres://sereno:sereno@127.0.0.1:5432/sereno_test
```

Primeira execução:

```bash
nvm use               # Node 24
corepack enable       # pnpm
pnpm install
cp .env.example .env
pnpm db:up
pnpm db:migrate
pnpm dev              # http://127.0.0.1:3000
```

## Caminho A: VPS com Docker

`Dockerfile` (raiz):

```dockerfile
# syntax=docker/dockerfile:1
FROM node:24-alpine AS base
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM node:24-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/drizzle ./drizzle
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
```

`deploy/docker-compose.prod.yml`:

```yaml
services:
  db:
    image: postgres:17-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: sereno
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?defina POSTGRES_PASSWORD no .env}
      POSTGRES_DB: sereno
    volumes: [pgdata:/var/lib/postgresql/data]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U sereno"]
      interval: 5s
      retries: 20

  app:
    build: ..
    restart: unless-stopped
    depends_on:
      db: { condition: service_healthy }
    environment:
      DATABASE_URL: postgres://sereno:${POSTGRES_PASSWORD}@db:5432/sereno
      PUBLIC_URL: https://${DOMAIN:?defina DOMAIN no .env}
      RUN_MIGRATIONS_ON_START: "1"
      INTERNAL_SCHEDULER: "1"
      CREATOR_INVITE_CODE: ${CREATOR_INVITE_CODE:-}
      ADMIN_TOKEN: ${ADMIN_TOKEN:-}

  caddy:
    image: caddy:2-alpine
    restart: unless-stopped
    depends_on: [app]
    ports: ["80:80", "443:443"]
    environment:
      DOMAIN: ${DOMAIN}
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config

volumes:
  pgdata:
  caddy_data:
  caddy_config:
```

`deploy/Caddyfile`:

```
{$DOMAIN} {
  encode zstd gzip
  reverse_proxy app:3000
}
```

Instalação (vai para `docs/self-hosting.md` na T54):

```bash
git clone https://github.com/MarceloGiazzon/Sereno.git && cd Sereno/deploy
printf "DOMAIN=sereno.seudominio.com\nPOSTGRES_PASSWORD=%s\n" "$(openssl rand -hex 24)" > .env
docker compose -f docker-compose.prod.yml up -d --build
```

O DNS do domínio precisa apontar para a VPS **antes** de subir, para o Caddy obter o certificado.

**Backup:** `scripts/backup.sh` (T70): dump cifrado com gpg, porque ele leva a chave VAPID privada. Receita e restauração em [self-hosting.md](../self-hosting.md).

## Caminho B: Vercel + Neon

- `package.json`: `"vercel-build": "pnpm db:migrate && next build"`.
- `vercel.json`:

```json
{
  "crons": [
    { "path": "/api/cron/notify", "schedule": "5 11 * * *" },
    { "path": "/api/cron/revalidate-links", "schedule": "0 4 * * *" }
  ],
  "functions": {
    "src/app/api/queues/wake/route.ts": {
      "experimentalTriggers": [{ "type": "queue/v2beta", "topic": "wake" }]
    }
  }
}
```

O horário `11:05 UTC` corresponde às 08:05 em Brasília. No plano Hobby o cron só roda **uma vez por dia e sem garantia de minuto** (a Vercel dispara em qualquer ponto da hora marcada), por isso ele é só a rede de segurança. O aviso no instante exato vem de `functions` no mesmo `vercel.json`: o consumidor `POST /api/queues/wake` ligado ao tópico `wake` da Vercel Queues (T62, D-020). Dois cuidados: a fila está em **beta** e o gatilho se chama `experimentalTriggers`/`queue/v2beta` (o nome pode mudar; se mudar, o push volta a ser diário, sem perder aviso); e o plano Hobby é de **uso pessoal e não comercial**.

Passos (vão para `docs/self-hosting.md`):
1. Faça um *fork* do repositório.
2. Na Vercel: **New Project** → importe o fork.
3. Em **Storage → Neon** (marketplace), crie o banco. A Vercel preenche `DATABASE_URL`.
4. Defina `CRON_SECRET` com um valor aleatório (sem ele não há push nem checagem de links) e `ENABLE_EXPERIMENTAL_COREPACK=1`; opcionais: `PUBLIC_URL` (padrão: o domínio de produção da Vercel) e `CREATOR_INVITE_CODE`.
5. **Deploy**. As migrations rodam no build.

Botão de deploy para o README (T54):

```md
[![Deploy na Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/MarceloGiazzon/Sereno)
```

Sem o parâmetro `stores` (D-018): o formato dele muda de tempos em tempos, e o README explica o passo da Neon à mão.

## CI (`.github/workflows/ci.yml`)

```yaml
name: CI
on:
  push: { branches: [main] }
  pull_request:

jobs:
  verify:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:17-alpine
        env: { POSTGRES_USER: sereno, POSTGRES_PASSWORD: sereno, POSTGRES_DB: sereno_test }
        ports: ["5432:5432"]
        options: >-
          --health-cmd "pg_isready -U sereno" --health-interval 2s --health-retries 20
    env:
      DATABASE_URL: postgres://sereno:sereno@127.0.0.1:5432/sereno_test
      DATABASE_URL_TEST: postgres://sereno:sereno@127.0.0.1:5432/sereno_test
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version-file: .nvmrc, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm verify
      - run: pnpm test:int

  e2e:
    needs: verify
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:17-alpine
        env: { POSTGRES_USER: sereno, POSTGRES_PASSWORD: sereno, POSTGRES_DB: sereno_test }
        ports: ["5432:5432"]
        options: >-
          --health-cmd "pg_isready -U sereno" --health-interval 2s --health-retries 20
    env:
      DATABASE_URL: postgres://sereno:sereno@127.0.0.1:5432/sereno_test
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version-file: .nvmrc, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm exec playwright install --with-deps chromium
      - run: pnpm db:migrate
      - run: pnpm test:e2e
      - uses: actions/upload-artifact@v4
        if: failure()
        with: { name: playwright-report, path: playwright-report }
```

A partir da T53, o job `e2e` também roda o Lighthouse com orçamento (ver T53).

## Service worker (`public/sw.js`)

Escrito à mão. **Só push, sem `fetch` handler** (sem cache).

```js
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { /* payload inválido */ }
  const title = data.title || "Sereno";
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-72.png",
    data: { url: data.url || "/" },
    tag: data.tag || undefined,
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data && event.notification.data.url;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) if (c.url === url && "focus" in c) return c.focus();
    return self.clients.openWindow(url || "/");
  })());
});
```

## Manifest (`src/app/manifest.ts`)

```ts
import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Sereno", short_name: "Sereno",
    description: "Uma música por dia, com um bilhete que se monta sozinho.",
    start_url: "/", display: "standalone",
    background_color: "#f7f6f2", theme_color: "#2f6f8f",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
```

Ícones: um círculo `#2f6f8f` com um anel `#e2edf2` (a marca do cabeçalho) sobre o fundo `#f7f6f2`. Gere os PNG a partir de um SVG em `public/icons/icon.svg`.
