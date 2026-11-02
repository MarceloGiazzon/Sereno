# 10 · Tarefas

Siga **na ordem**. Cada tarefa é pequena (de 1 a 6 horas), tem os arquivos que podem ser tocados e critérios de aceite verificáveis. Não comece uma tarefa sem que as listadas em **Depende de** estejam marcadas em [PROGRESSO.md](PROGRESSO.md).

**Definição de pronto (vale para todas):**
1. `pnpm verify` passa (lint, typecheck e testes unitários).
2. Os testes novos pedidos na tarefa existem e passam.
3. Nenhuma regra do [AGENTS.md](../../AGENTS.md) foi quebrada.
4. `PROGRESSO.md` está atualizado.
5. Há **um commit** com a mensagem `Txx: <título>`.

Legenda: 🧑 = exige uma pessoa (aparelho real ou decisão); 🤖 = a IA faz sozinha.

---

## M0 · Fundação

### T00 🧑🤖 Spike de abertura de links
- **Depende de:** —
- **Ler antes:** [11-spike-links.md](11-spike-links.md)
- **Objetivo:** descobrir, em aparelhos reais, qual formato de link abre o app ou o navegador certo.
- **Arquivos:** `spikes/links.html` (criar, copiando o código de 11), `docs/implementacao/11-spike-links.md` (preencher os resultados).
- **Passos:**
  1. 🤖 Crie `spikes/links.html` exatamente como em 11.
  2. 🧑 Publique a página num endereço HTTPS: GitHub Pages, ou `npx serve spikes` com um túnel (`cloudflared tunnel --url http://localhost:3000`).
  3. 🧑 Teste cada variante nos aparelhos e navegadores listados e preencha a tabela de resultados.
  4. 🧑 Teste a reprodução em segundo plano no Brave (Android e iOS) e anote.
- **Aceite:** a tabela de resultados de 11 está preenchida. As linhas "Decisão" dizem qual variante usar em cada botão.
- **Se não houver aparelhos disponíveis:** siga com as hipóteses de `openTargets` em [04](04-nucleo-de-dominio.md) e registre em `DUVIDAS.md` que o spike está pendente. A T14 continua possível.

### T01 🤖 Criar o projeto Next.js
- **Depende de:** —
- **Ler antes:** [02-arquitetura.md](02-arquitetura.md) (árvore, dependências, versões)
- **Arquivos:** raiz do repositório (`package.json`, `tsconfig.json`, `next.config.ts`, `src/app/layout.tsx`, `src/app/page.tsx`, `.nvmrc`, `.gitignore`, `README.md`).
- **Passos:**
  1. `pnpm create next-app@latest . --ts --eslint --app --src-dir --no-tailwind --import-alias "@/*" --use-pnpm`. Se pedir para sobrescrever `README.md`, recuse e mescle depois.
  2. **Não apague** `mockup/`, `docs/`, `AnaliseInicial/` nem `AGENTS.md`.
  3. Crie `.nvmrc` com `24` e adicione `"packageManager"` e `"engines": { "node": ">=24" }` ao `package.json`.
  4. Em `tsconfig.json`, ative `strict`, `noUncheckedIndexedAccess` e `noImplicitOverride`.
  5. Em `next.config.ts`: `output: "standalone"`, `poweredByHeader: false` e os `headers()` de [02](02-arquitetura.md#cabeçalhos-http-em-nextconfigts).
  6. Substitua `src/app/page.tsx` por uma página mínima com o texto "Sereno". Apague os estilos e ativos de exemplo do create-next-app.
  7. Garanta que `.gitignore` tenha `.env`, `.next`, `node_modules`, `playwright-report`, `test-results` e `coverage`.
- **Aceite:** `pnpm dev` abre em `http://127.0.0.1:3000` mostrando "Sereno"; `pnpm build` passa.

### T02 🤖 Qualidade: ESLint, Prettier, Vitest e `pnpm verify`
- **Depende de:** T01
- **Ler antes:** [02 · Fronteiras](02-arquitetura.md#fronteiras-garantidas-pelo-eslint), [08 · Configuração](08-testes.md#configuração)
- **Arquivos:** `eslint.config.mjs`, `prettier.config.mjs`, `vitest.config.ts`, `package.json` (scripts), `src/core/.gitkeep`, `src/core/sanity.test.ts`.
- **Passos:**
  1. Instale `vitest`, `@vitest/coverage-v8`, `fast-check` e `prettier` (dev).
  2. Configure o ESLint com `eslint-config-next`, `typescript-eslint` e as regras de fronteira de 02.
  3. Adicione os scripts `lint`, `typecheck`, `test`, `test:watch` e `verify`.
  4. Crie `src/core/sanity.test.ts` com `expect(1 + 1).toBe(2)` (apague-o na T10).
  5. Prove que a regra de fronteira funciona: crie temporariamente `src/core/x.ts` com `import "next/server"`, rode `pnpm lint`, confirme o erro e **apague** o arquivo.
- **Aceite:** `pnpm verify` passa. A regra de fronteira bloqueia `next` dentro de `src/core`.

### T03 🤖 Banco local e variáveis de ambiente
- **Depende de:** T01
- **Ler antes:** [09 · Desenvolvimento local](09-infra-e-deploy.md#desenvolvimento-local), [02 · Variáveis](02-arquitetura.md#variáveis-de-ambiente)
- **Arquivos:** `docker-compose.yml`, `deploy/initdb/01-test-db.sql`, `.env.example`, `src/server/env.ts`, `src/server/env.test.ts`, `src/server/clock.ts`, `src/server/clock.test.ts`.
- **Passos:**
  1. Crie os arquivos de 09 e o `env.ts` e o `clock.ts` de 02.
  2. Adicione o script `db:up`.
  3. Exporte uma função `resetEnvForTests()` que zera o cache de `env()` (usada só em testes).
  4. Teste: sem `DATABASE_URL`, `env()` lança erro; `PUBLIC_URL` cai no padrão; `internalScheduler` é falso com `VERCEL=1`; o relógio de teste é ignorado em produção.
- **Aceite:** `pnpm db:up` sobe o Postgres com os bancos `sereno` e `sereno_test`; os testes passam.

### T04 🤖 Drizzle: schema e primeira migration
- **Depende de:** T03
- **Ler antes:** [03-modelo-de-dados.md](03-modelo-de-dados.md) inteiro
- **Arquivos:** `src/server/db/schema.ts`, `src/server/db/client.ts`, `src/server/db/migrate.ts`, `scripts/migrate.ts`, `drizzle.config.ts`, `drizzle/*` (gerado), `package.json` (scripts e dependências).
- **Passos:**
  1. Instale `drizzle-orm`, `postgres`, `zod` e `luxon` (prod) e `drizzle-kit`, `tsx` e `@types/luxon` (dev).
  2. Copie o schema de 03 **sem alterações**.
  3. `pnpm db:generate` e confira o SQL gerado: os enums, os `check` e os índices únicos precisam estar lá.
  4. `pnpm db:migrate`.
- **Aceite:** `psql postgres://sereno:sereno@127.0.0.1:5432/sereno -c '\dt'` lista as 8 tabelas; a migration está commitada.
- **Revisão humana recomendada.**

### T05 🤖 CI no GitHub Actions
- **Depende de:** T02, T04
- **Ler antes:** [09 · CI](09-infra-e-deploy.md#ci-githubworkflowsciyml)
- **Arquivos:** `.github/workflows/ci.yml`.
- **Passos:** crie apenas o job `verify` por enquanto (sem o passo `test:int` e sem o job `e2e`; eles entram na T20 e na T52).
- **Aceite:** o push na `main` dispara a CI e ela fica verde.

---

## M1-advento · Núcleo de domínio

### T10 🤖 `core/random`
- **Depende de:** T02
- **Ler antes:** [04 · 4.1](04-nucleo-de-dominio.md#41-aleatoriedade-srccorerandomts)
- **Arquivos:** `src/core/random.ts`, `src/core/random.test.ts` (apague `sanity.test.ts`).
- **Aceite:** os casos de `random.test.ts` de [08](08-testes.md#randomtestts) passam.

### T11 🤖 `core/reveal/tokenize`
- **Depende de:** T10
- **Ler antes:** [04 · 4.2](04-nucleo-de-dominio.md#42-revelação-do-bilhete-srccorereveal)
- **Arquivos:** `src/core/reveal/tokenize.ts`, `src/core/reveal/tokenize.test.ts`.
- **Aceite:** a tabela de `tokenize` e a propriedade de [08](08-testes.md#tokenizetestts) passam.

### T12 🤖 `core/reveal`: preparar, estado e próximo instante
- **Depende de:** T11
- **Ler antes:** [04 · 4.2](04-nucleo-de-dominio.md#42-revelação-do-bilhete-srccorereveal)
- **Arquivos:** `src/core/reveal/prepare.ts`, `state.ts`, `index.ts`, `reveal.test.ts`.
- **Aceite:** a tabela e as **6 propriedades** de [08](08-testes.md#revealtestts) passam, com `numRuns: 300` nas propriedades.
- **Revisão humana recomendada.**

### T13 🤖 `core/calendar`
- **Depende de:** T10
- **Ler antes:** [04 · 4.3](04-nucleo-de-dominio.md#43-calendário-srccorecalendarcalendarts)
- **Arquivos:** `src/core/calendar/calendar.ts`, `index.ts`, `calendar.test.ts`.
- **Aceite:** todos os casos e a propriedade de [08](08-testes.md#calendartestts) passam.

### T14 🤖 `core/links`: interpretação e destinos
- **Depende de:** T10; T00, se já tiver sido feita
- **Ler antes:** [04 · 4.4](04-nucleo-de-dominio.md#44-links-srccorelinks), [11 · Resultados](11-spike-links.md#resultados)
- **Arquivos:** `src/core/links/parse.ts`, `targets.ts`, `index.ts`, `links.test.ts`.
- **Passos:** implemente como em 04 e **ajuste `openTargets`** conforme as decisões do spike (se houver). Atualize os testes para refletir as decisões.
- **Aceite:** as tabelas de `parseMusicLink` e `openTargets` de [08](08-testes.md#linkstestts) passam.

### T15 🤖 `core/links/metadata`
- **Depende de:** T14
- **Arquivos:** `src/core/links/metadata.ts`, `metadata.test.ts`.
- **Aceite:** as tabelas de `guessFromYouTube` e `parseSpotifyOgDescription` passam. `readMetaTags` tem testes com o HTML de exemplo:
  `<meta property="og:description" content="Rick Astley · Whenever You Need Somebody · Song · 1987"/>`.

### T16 🤖 `core/ics`, `core/slug` e `core/limits`
- **Depende de:** T10
- **Ler antes:** [04 · 4.5 e 4.6](04-nucleo-de-dominio.md#45-calendário-ics-srccoreicsicsts)
- **Arquivos:** `src/core/ics/ics.ts`, `ics.test.ts`, `src/core/slug.ts`, `slug.test.ts`, `src/core/limits.ts`.
- **Aceite:**
  - os casos de `ics.test.ts` passam;
  - `slugify("Doze Canções p/ Dezembro!")` devolve `doze-cancoes-p-dezembro`;
  - `makeSlug` termina com 8 caracteres do alfabeto sem ambiguidade (sem `l`, `o`, `0` ou `1`).

---

## M1-advento · Servidor

### T20 🤖 Repositórios e testes de integração
- **Depende de:** T04, T12
- **Ler antes:** [03](03-modelo-de-dados.md), [08 · Integração](08-testes.md#casos-obrigatórios-integração-inttestts)
- **Arquivos:** `src/server/repos/*.ts`, `src/server/test/setup-db.ts`, `vitest.int.config.ts`, `src/server/repos/repos.int.test.ts`, `package.json` (`test:int`), `.github/workflows/ci.yml` (passo `test:int`).
- **Passos:**
  1. Um arquivo por tabela, com funções pequenas e **tipadas**. Por exemplo:
     - `playlists.ts`: `findByEditTokenHash`, `findBySlug`, `insert`, `update`, `remove`;
     - `tracks.ts`: `listByPlaylist` (ordenado por `position`), `insertAtEnd`, `update`, `delete`, `renumber`, `reorder` (duas fases);
     - `notes.ts`: `getMany(trackIds)`, `upsert`, `delete`;
     - `texts.ts`: `getMany`, `upsert(trackId, kind, lang, body)`, `delete(trackId, kind)`;
     - `listeners.ts`: `findByTokenHash`, `insert`, `listStarts(playlistId)`, `count`.
  2. As funções recebem `db` (ou `tx`) como primeiro parâmetro, para funcionar em transações.
  3. **Não coloque regra de negócio nos repositórios.**
- **Aceite:** `pnpm test:int` cobre o CRUD básico e o `reorder` (incluindo o caso que violaria o índice único sem as duas fases).

### T21 🤖 Tokens, hashing e limite por IP
- **Depende de:** T10, T03
- **Arquivos:** `src/server/security/tokens.ts`, `rate-limit.ts`, `invite.ts` e testes.
- **Passos:**
  1. `tokens.ts`:
     - `newToken()`: 24 caracteres base62 de `cryptoRandom`;
     - `hashToken(t)`: SHA-256 em hex, via `node:crypto`;
     - `safeEqual(a, b)`: com `timingSafeEqual`, cuidando de tamanhos diferentes.
  2. `rate-limit.ts`: `createRateLimiter({ limit, windowMs, now = () => Date.now() })`, que devolve `check(key) → { ok, retryAfterSec }`.
  3. `invite.ts`: `checkInvite(code?)`. Se `CREATOR_INVITE_CODE` estiver vazio, sempre `true`; senão, `safeEqual`.
  4. `clientIp(headers)` em `src/server/http/ip.ts`.
- **Aceite:** os testes de [08](08-testes.md#casos-obrigatórios-servidor) para tokens e limite passam.

### T24 🤖 View do ouvinte e serviço da página
- **Depende de:** T13, T12, T20
- **Ler antes:** [07-seguranca-anti-spoiler.md](07-seguranca-anti-spoiler.md) **inteiro**
- **Arquivos:** `src/server/views/listener.ts`, `listener.test.ts`, `src/server/services/listener.ts`, `listener.int.test.ts`.
- **Passos:**
  1. Copie os tipos e o `toListenerView` de 07.
  2. `services/listener.ts`:
     - `getListenerPage(slug, now, listenerToken?)`: carrega tudo, aplica as regras (404, 410, `needs-start`) e chama `toListenerView`;
     - `getNoteState(slug, position, now, listenerToken?)`: devolve a resposta do endpoint de bilhete de 05;
     - `startListener(slug, now)`: devolve o token e cria o ouvinte.
  3. Os testes de vazamento de 07.
- **Aceite:** todos os testes de vazamento passam. `grep -n "\.\.\." src/server/views/listener.ts` não mostra espalhamento de objetos do banco.
- **Revisão humana recomendada.**

### T26 🤖 Rotas da API do ouvinte
- **Depende de:** T24, T21
- **Ler antes:** [05 · Ouvinte](05-api.md#ouvinte), [05 · Convenções](05-api.md#convenções)
- **Arquivos:** `src/server/http/errors.ts`, `src/server/http/respond.ts`, `src/app/api/p/[slug]/route.ts`, `src/app/api/p/[slug]/tracks/[position]/note/route.ts`, `src/app/api/p/[slug]/start/route.ts`, `src/app/api/health/route.ts`.
- **Passos:**
  1. Implemente `handle()` e as respostas de 05.
  2. O cookie do ouvinte: o nome `sereno_l_<slug>` e os atributos de 05.
  3. `Cache-Control` exatamente como em 05.
- **Aceite:**
  - `curl -i http://127.0.0.1:3000/api/health` dá 200;
  - para uma playlist semeada (use o seed da T39 se já existir, ou um teste de integração), `curl /api/p/<slug>` não contém dados de faixas futuras;
  - `curl -H "x-sereno-now: …"` só altera o tempo com `SERENO_TEST_CLOCK=1`.

### T39 🤖 Seed por JSON (rota do advento)
- **Depende de:** T20, T15, T16
- **Ler antes:** [03 · Dados de exemplo](03-modelo-de-dados.md#dados-de-exemplo-seed-de-desenvolvimento)
- **Arquivos:** `scripts/seed-json.ts`, `scripts/examples/advento.json` (um exemplo com 3 faixas fictícias e IDs de vídeos reais e estáveis), `package.json` (`"seed:json": "tsx --env-file-if-exists=.env scripts/seed-json.ts"`).
- **Passos:**
  1. Leia o JSON e valide com Zod, usando os limites de `core/limits`.
  2. Crie a playlist, as faixas, os bilhetes (`prepareNote`) e os textos numa transação, usando os repositórios.
  3. Se faltar `title` ou `artist`, busque os metadados via `services/links.ts`. Se a T23 ainda não existir, exija os dois campos.
  4. Se `publish: true`, publique (gera o slug).
  5. Imprima os links público e de edição.
- **Aceite:** `pnpm seed:json scripts/examples/advento.json` cria a playlist e imprime os links; rodar duas vezes cria duas playlists diferentes.

---

## M1-advento · Interface do ouvinte

### T30 🤖 Estilos, layout, ícones e i18n base
- **Depende de:** T01
- **Ler antes:** [06 · Porte do CSS, Ícones, i18n](06-telas-e-componentes.md)
- **Arquivos:** `src/styles/*.css`, `src/app/layout.tsx`, `src/components/icons/*`, `src/components/layout/AppHeader.tsx`, `AppFooter.tsx`, `ThemeToggle.tsx`, `src/i18n/index.ts`, `pt-BR.ts`, `es.ts`, `en.ts`.
- **Passos:**
  1. Faça o porte do CSS como em 06.
  2. O `layout` define `<html lang>` pelo locale, importa os CSS, renderiza o `IconSprite` e aplica o tema salvo **antes da hidratação**, com um script inline mínimo: `try { const t = localStorage.getItem("sereno-theme"); if (t) document.documentElement.dataset.theme = t } catch {}`.
  3. As chaves de i18n de 06 vão em `pt-BR.ts`. `es.ts` e `en.ts` reexportam o pt-BR por enquanto.
- **Aceite:** a página inicial mínima usa `AppHeader` e `AppFooter` com a mesma aparência do protótipo; o tema alterna entre automático, claro e escuro e persiste ao recarregar.

### T31 🤖 Página do ouvinte (parte estática)
- **Depende de:** T24, T30
- **Ler antes:** [06 · Tela do ouvinte](06-telas-e-componentes.md#tela-do-ouvinte-pslug), `mockup/ouvinte.html`
- **Arquivos:** `src/app/p/[slug]/page.tsx`, `src/app/p/[slug]/not-found.tsx`, `src/components/listener/PlaylistHero.tsx`, `TodayCard.tsx`, `NextCard.tsx`, `DayList.tsx`, `CoverImage.tsx`, `StartButton.tsx`.
- **Passos:**
  1. `page.tsx`:
     - `export const dynamic = "force-dynamic"`;
     - `const { slug } = await params`;
     - `now = getNow(await headers())`;
     - token do cookie via `(await cookies()).get("sereno_l_" + slug)`;
     - `getListenerPage(...)`.
  2. Renderize os estados da tabela de 06. Componentes ainda **sem** interatividade: botões de abrir como links `https` simples, contagem regressiva estática e bilhete embaralhado estático (as palavras na ordem recebida).
  3. Formate datas e horas com `Intl.DateTimeFormat` no fuso da playlist.
- **Aceite:** com o seed e o relógio de teste, a página fica visualmente igual a `mockup/ouvinte.html` (compare lado a lado em 390 px); nenhum dado de faixa futura aparece no código-fonte da página.

### T32 🤖 `ScrambleNote` (animação e atualização)
- **Depende de:** T31, T26
- **Ler antes:** [06 · ScrambleNote](06-telas-e-componentes.md#scramblenote-comportamento-exato)
- **Arquivos:** `src/components/listener/ScrambleNote.tsx` e a troca no `NextCard`.
- **Aceite:**
  - com `ALLOW_SHORT_DAYS=1` e uma playlist de dia de 300 s, as palavras deslizam sozinhas ao longo de 5 minutos e o cartão vira "Hoje" na liberação, sem recarregar;
  - com movimento reduzido no sistema, não há deslocamento.

### T33 🤖 `OpenButtons`, `Countdown`, `LyricsTabs`, `InAppNotice` e `CopyButton`
- **Depende de:** T31, T14
- **Ler antes:** [06 · OpenButtons e Countdown](06-telas-e-componentes.md#openbuttons-comportamento-exato)
- **Arquivos:** `src/components/listener/OpenButtons.tsx`, `src/components/shared/Countdown.tsx`, `CopyButton.tsx`, `src/components/listener/LyricsTabs.tsx`, `InAppNotice.tsx`, `HeardMarker.tsx`.
- **Aceite:**
  - simulando um Android nas DevTools, o 1º botão tem `href` `intent://…`;
  - simulando um iPhone, `youtube://…`;
  - a preferência sobe para o topo depois de um clique e de recarregar;
  - o "Copiar link" copia e mostra "Copiado";
  - a contagem regressiva chega a zero e a página se atualiza;
  - as abas de letra funcionam pelo teclado (setas).

### T36 🤖 Metadados, imagem OG e manifest
- **Depende de:** T31
- **Arquivos:** `src/app/p/[slug]/page.tsx` (`generateMetadata`), `src/app/p/[slug]/opengraph-image.tsx`, `src/app/manifest.ts`, `public/icons/*`.
- **Passos:**
  1. `generateMetadata`: título, descrição e `robots: { index: false }`. Use **somente** `PublicPlaylist`.
  2. `opengraph-image.tsx` com `ImageResponse` (1200×630): fundo `#f7f6f2`, título da playlist em serifa, "Uma playlist de <nome>" e "Uma música por dia". **Nada** de faixa.
  3. O manifest e os ícones de 09.
- **Aceite:** o card do WhatsApp ou do Telegram (teste com um túnel) mostra a playlist sem a música; o Lighthouse de PWA reconhece o manifest.

### T38 🤖 Deploy (Docker e Vercel)
- **Depende de:** T31, T04
- **Ler antes:** [09](09-infra-e-deploy.md) inteiro
- **Arquivos:** `Dockerfile`, `.dockerignore`, `deploy/docker-compose.prod.yml`, `deploy/Caddyfile`, `vercel.json`, `src/instrumentation.ts`, `package.json` (`vercel-build`).
- **Passos:**
  1. `instrumentation.ts` como em 02. Por enquanto, sem agendador: `startScheduler` vazio, que só registra "agendador iniciado" no log.
  2. Faça o build local da imagem e suba o compose de produção com `DOMAIN=localhost` (o Caddy serve com certificado local).
- **Aceite:** `docker compose -f deploy/docker-compose.prod.yml up --build` sobe tudo; as migrations rodam no boot; `/api/health` responde pelo Caddy.
- **🧑 Depois:** publique numa VPS ou na Vercel e rode o seed do advento apontando para o banco de produção.

**🎯 M1-advento concluído:** a playlist do advento está no ar, criada por JSON.

---

## M1 · Criador

### T23 🤖 Serviço de links (rede)
- **Depende de:** T15, T21
- **Ler antes:** [05 · Serviço de links](05-api.md#serviço-de-links-srcserverserviceslinksts)
- **Arquivos:** `src/server/services/links.ts`, `links.test.ts`.
- **Passos:**
  1. Implemente `resolveLink(url)`: `parseMusicLink`, depois `spotify.link` e depois os metadados.
  2. Use `AbortSignal.timeout(5000)` e a lista fixa de hosts.
  3. Implemente o modo `SERENO_FAKE_OEMBED=1` (só fora de produção).
- **Aceite:** os testes com `fetch` falso de [08](08-testes.md#casos-obrigatórios-servidor) passam.

### T22 🤖 Serviço do editor
- **Depende de:** T20, T21, T23, T13
- **Ler antes:** [01 · Regras de edição](01-escopo-e-decisoes.md#regras-de-edição-depois-de-publicar), [05 · Criador](05-api.md#criador)
- **Arquivos:** `src/server/services/editor.ts`, `src/server/views/editor.ts`, `src/server/http/schemas.ts`, `editor.int.test.ts`.
- **Passos:**
  1. As funções:
     - `createPlaylist({ inviteCode, timezone }, now)`;
     - `getEditor(token, now)`;
     - `updatePlaylist(token, patch, now)`;
     - `addTrack(token, { url, altUrl }, now)`;
     - `updateTrack(token, trackId, patch, now)`;
     - `deleteTrack(token, trackId, now)`;
     - `reorderTracks(token, ids, now)`;
     - `publish(token, now)`;
     - `deletePlaylist(token)`.
  2. Toda mutação: carrega pelo hash do token (404 se não houver), checa as regras (`editable`, `calendarEditable`, limites), grava numa transação e devolve `toEditorView(...)`.
  3. `editable(track)`: a posição é maior que `maxReachedPosition(...)`, ou a playlist é rascunho.
- **Aceite:** os casos de integração do editor de [08](08-testes.md#casos-obrigatórios-integração-inttestts) passam.

### T25 🤖 Rotas da API do editor
- **Depende de:** T22, T26 (por causa de `handle`)
- **Arquivos:** `src/app/api/playlists/route.ts`, `src/app/api/edit/[token]/route.ts`, `…/tracks/route.ts`, `…/tracks/[trackId]/route.ts`, `…/tracks/order/route.ts`, `…/publish/route.ts`, `src/app/api/links/resolve/route.ts`.
- **Passos:** as rotas são finas: validam com Zod, chamam o serviço e respondem. Aplique os limites por IP de 05.
- **Aceite:** é possível criar, editar e publicar uma playlist inteira só com `curl` (escreva o roteiro em `docs/implementacao/exemplos-curl.md`).

### T27 🤖 Endurecimento
- **Depende de:** T25
- **Arquivos:** `next.config.ts` (confirmar os cabeçalhos), `src/app/nova/page.tsx`, `src/server/security/*`.
- **Passos:** confira o `Referrer-Policy` em `/e/**`, o `noindex`, a resposta 403 com convite errado, o 429 com `Retry-After` e a ausência do token nos logs.
- **Aceite:** um teste de integração (ou E2E leve) verifica os cabeçalhos de `/e/x` e `/p/x`.

### T34 🤖 Página inicial e "Minhas playlists"
- **Depende de:** T30
- **Ler antes:** [06 · Tela inicial](06-telas-e-componentes.md#tela-inicial-)
- **Arquivos:** `src/app/page.tsx`, `src/components/home/MyPlaylists.tsx`, `src/components/editor/myPlaylistsStore.ts`, `src/app/nova/page.tsx`, `src/components/home/CreateButton.tsx`.
- **Aceite:** "Criar playlist" leva ao editor de um rascunho novo; com `CREATOR_INVITE_CODE`, o código é pedido; "Minhas playlists" lista o que está no `localStorage`.

### T35 🤖 Editor
- **Depende de:** T25, T34
- **Ler antes:** [06 · Tela do criador](06-telas-e-componentes.md#tela-do-criador-etoken), `mockup/criador.html`
- **Arquivos:** `src/app/e/[token]/page.tsx`, `src/components/editor/Editor.tsx`, `PlaylistForm.tsx`, `TrackEditor.tsx`, `TrackRow.tsx`, `AddTrack.tsx`, `SharePanel.tsx`, `ActionBar.tsx`, `useSaveQueue.ts`.
- **Passos:**
  1. Construa as partes na ordem: `PlaylistForm`, `AddTrack`, `TrackRow` e `TrackEditor` (reordenação com os botões ↑ e ↓), `ActionBar` com a publicação, e por fim `SharePanel`.
  2. Implemente a fila de salvamento como em 06.
  3. Os campos desabilitados mostram o motivo.
- **Aceite:** um fluxo completo, em 390 px, igual ao protótipo: criar → título → 3 faixas (YouTube, Spotify, YouTube + Spotify) → bilhetes → reordenar → publicar → copiar os links → abrir o link público noutra aba.
- **Revisão humana recomendada.**

**🎯 M1 concluído.**

---

## M2 · Retenção e conteúdo

### T40 🤖 `.ics`
- **Depende de:** T24, T16
- **Arquivos:** `src/app/p/[slug]/calendario.ics/route.ts` e o botão no `PlaylistHero` (`<a download>`).
- **Aceite:** o arquivo importa no Google Agenda e no Calendário do iPhone, com o alarme no horário e **sem o nome da música**.

### T41 🤖 Modo presente completo
- **Depende de:** T26, T31
- **Arquivos:** `StartButton.tsx`, `PlaylistForm` (o seletor de modo já existe), `services/listener.ts`.
- **Aceite:** o E2E `per-listener.spec.ts` (pode ser escrito agora) passa.

### T42 🤖 Push
- **Depende de:** T24, T38
- **Ler antes:** [05 · push](05-api.md#get-apipushkey--publickey-vapid-público-), [09 · Service worker](09-infra-e-deploy.md#service-worker-publicswjs)
- **Arquivos:** `public/sw.js`, `src/server/repos/push.ts`, `settings.ts`, `src/server/services/push.ts`, `src/server/jobs/scheduler.ts`, `notify-releases.ts`, `src/app/api/push/key/route.ts`, `src/app/api/p/[slug]/push/route.ts`, `src/app/api/cron/notify/route.ts`, `src/components/listener/NotifyButton.tsx`.
- **Passos:**
  1. Instale `web-push`.
  2. Gere as chaves VAPID sob demanda (`webpush.generateVAPIDKeys()`), com o `subject` igual a `PUBLIC_URL`.
  3. `notifyReleases(now)`: para cada inscrição de playlist publicada, calcule as posições liberadas para ela (fixo, ou pelo `startedAt` do ouvinte). Se o resultado for maior que `lastNotifiedPosition`, envie **uma** notificação (`push.title` / `push.body`, `url` da playlist, `tag` = slug) e atualize o campo. Erros 404 e 410 removem a inscrição; outros erros incrementam `failedCount` (remova com 5 ou mais).
  4. `NotifyButton`:
     - só aparece se `"serviceWorker" in navigator && "PushManager" in window`;
     - registra `/sw.js`, pede a permissão **só no clique**, assina com a chave e faz o POST.
     - No iOS fora da PWA instalada, mostra a dica "Adicione à tela de início para receber avisos".
  5. O agendador roda a cada 5 minutos, com uma trava em memória.
- **Aceite:** os testes de integração com `web-push` falso passam; manualmente, no Chrome do computador, a notificação chega no horário de uma faixa de teste (`ALLOW_SHORT_DAYS`).

### T43 🤖 Letra e tradução
- **Depende de:** T35, T33
- **Arquivos:** `TrackEditor.tsx` (a seção de letra), `LyricsTabs.tsx`, e o `updateTrack` (já aceita).
- **Aceite:**
  - o criador salva a letra e a tradução, com os idiomas;
  - o ouvinte vê as abas "Original · ES" e "Tradução · PT" (rótulos de idioma com `Intl.DisplayNames`);
  - a letra pode ser editada mesmo depois da liberação.

### T44 🤖 Denúncia e moderação
- **Depende de:** T26
- **Arquivos:** `src/app/api/reports/route.ts`, `src/components/listener/ReportLink.tsx`, `src/app/admin/page.tsx`, `src/app/api/admin/playlists/[id]/route.ts`, `services/reports.ts`.
- **Aceite:** é possível denunciar com um motivo; com `ADMIN_TOKEN`, o `/admin?token=…` lista as denúncias e permite remover e restaurar; sem `ADMIN_TOKEN`, `/admin` responde 404.

### T45 🤖 Revalidação de links
- **Depende de:** T23, T42 (agendador)
- **Arquivos:** `src/server/jobs/revalidate-links.ts`, `src/app/api/cron/revalidate-links/route.ts`, o aviso no `TrackRow` e no `TrackEditor` ("Link indisponível").
- **Passos:** a cada 6 horas, verifique até 100 faixas (`linkCheckedAt` mais antigo primeiro) **de faixas ainda não liberadas** via oEmbed e marque `ok` ou `broken`.
- **Aceite:** um teste com `fetch` falso marca `broken`; o editor mostra o selo `.badge--warn`.

### T46 🤖 Prévia do criador
- **Depende de:** T35, T31
- **Arquivos:** `src/app/e/[token]/previa/page.tsx` e um controle de tempo (componente cliente com controle deslizante: "dia 1 … dia N").
- **Passos:** a página aceita `?dia=N` e renderiza a mesma árvore do ouvinte com `now = revealStart(N) + 60%` da janela. Valida o token.
- **Aceite:** o criador vê como fica cada dia, inclusive o bilhete em revelação, sem publicar.

**🎯 M2 concluído.**

---

## M3 · Qualidade e lançamento

### T50 🤖 i18n: espanhol e inglês
- **Depende de:** M2
- **Arquivos:** `src/i18n/es.ts`, `en.ts`, `src/components/layout/LocaleSwitcher.tsx` (no rodapé).
- **Passos:** traduza todas as chaves. O locale vem do cookie `sereno_locale` ou do `Accept-Language`. Adicione um teste que falha se `es` ou `en` tiverem chaves faltando ou sobrando.
- **Aceite:** a interface inteira em espanhol e em inglês; as datas formatadas no idioma.

### T51 🤖 Acessibilidade
- **Depende de:** M2
- **Ler antes:** [06 · Acessibilidade](06-telas-e-componentes.md#acessibilidade-verifique-em-cada-tela)
- **Aceite:** o checklist de 06 está verificado e anotado em `PROGRESSO.md`; navegação completa só pelo teclado em todas as telas; o Lighthouse de acessibilidade dá 95 ou mais.

### T52 🤖 E2E com Playwright
- **Depende de:** M2
- **Ler antes:** [08 · E2E](08-testes.md#e2e-playwright), [07 · E2E](07-seguranca-anti-spoiler.md#e2e-e2eanti-spoilerspects)
- **Arquivos:** `playwright.config.ts`, `e2e/*.spec.ts`, `e2e/helpers.ts` (seed via serviço e relógio), e o job `e2e` na CI.
- **Aceite:** todas as specs da tabela de 08 passam na CI. **`anti-spoiler.spec.ts` é obrigatória.**
- **Revisão humana recomendada.**

### T53 🤖 Desempenho
- **Depende de:** T52
- **Passos:** Lighthouse CI na página do ouvinte (mobile) com orçamento: desempenho ≥ 90, acessibilidade ≥ 95, boas práticas ≥ 95, JS inicial ≤ 120 kB comprimido. Se `@lhci/cli` não estiver na lista de dependências, registre a aprovação em `DUVIDAS.md` antes.
- **Aceite:** a CI falha se o orçamento for violado.

### T54 🤖 Documentação de instância, README e demo
- **Depende de:** T38, T52
- **Arquivos:** `README.md`, `docs/self-hosting.md`, `docs/media/sereno.gif` (🧑 gravar), `scripts/examples/demo.json`.
- **Passos:**
  1. README: o que é, o GIF do bilhete se organizando, botão de deploy, `docker compose`, desenvolvimento, arquitetura em 10 linhas, links para os ADRs, licença.
  2. `self-hosting.md`: os caminhos A e B de 09, as variáveis, backup e atualização.
  3. **Demo:** `demo.json` com modo presente e `dayLengthSeconds: 300` (exige `ALLOW_SHORT_DAYS=1`). Quem abre vê uma faixa nova a cada 5 minutos.
- **Aceite:** 🧑 uma pessoa que nunca viu o projeto sobe uma instância seguindo só o `self-hosting.md` em até 30 minutos.

### T55 🤖 Revisão de segurança
- **Depende de:** T52
- **Ler antes:** [07 · Checklist](07-seguranca-anti-spoiler.md#checklist-de-revisão-de-segurança-t55)
- **Aceite:** todos os itens do checklist estão marcados, com a evidência (comando e saída) colada em `PROGRESSO.md`.

**🎯 M3 concluído: lançamento público.**

---

## Depois do M3 · decisões da pessoa (2026-10-31)

Tarefas que nasceram de `DUVIDAS.md`, na ordem em que serão feitas, antes da T61.

### T56 🤖 Apagar a playlist (D-006)
- **Depende de:** T35
- **Arquivos:** `src/components/editor/SharePanel.tsx` (ou um `DeletePlaylist.tsx` ao lado dele), `api.ts` do editor, textos em `src/i18n/`.
- **Passos:** botão "Apagar playlist" no fim do painel de compartilhar (e no fim da página, enquanto for rascunho). Um diálogo pede para digitar o título da playlist; só então chama `DELETE /api/edit/:token`. Depois de apagar, tira a playlist de "Minhas playlists" neste aparelho e leva à página inicial.
- **Aceite:** com o título errado o botão fica desabilitado; com o certo a playlist some (a página pública responde 404) e o link de edição também.

### T57 🤖 Aviso de push por playlist e na língua de quem o ativou (D-008, D-015)
- **Depende de:** T42
- **Arquivos:** `src/server/db/schema.ts` e uma migration, `repos/push-subscriptions.ts`, `services/push.ts`, `jobs/notify-releases`, `NotifyButton.tsx`, `03-modelo-de-dados.md` e `05-api.md`.
- **Passos:** trocar `unique (endpoint)` por `unique (playlist_id, endpoint)` e acrescentar a coluna `locale`, gravada a partir de `getLocale` ao assinar e usada para montar o texto do aviso. Ao desativar uma playlist, o `NotifyButton` só cancela a assinatura do navegador se nenhuma outra playlist usar o endereço.
- **Aceite:** o mesmo aparelho assina duas playlists e recebe as duas; o aviso sai em espanhol para quem assinou em espanhol.

### T58 🤖 Bilhete curto embaralhado por letras (D-003, D-019)
- **Depende de:** T24
- **Arquivos:** `src/core/reveal/`, `schema.ts` e uma migration (`track_notes`), `views/listener.ts`, `ScrambleNote.tsx`, o aviso do `TrackEditor`, `04-nucleo-de-dominio.md`.
- **Passos:** com menos de 4 palavras, o bilhete é embaralhado por letras (respeitando o que a D-019 decidir); com 4 ou mais, continua por palavras. O servidor nunca manda a ordem certa nem entrega o texto completo antes da hora.
- **Aceite:** testes de propriedade mostram que nenhum estado antes da liberação reproduz o bilhete; no navegador as letras se arrumam sozinhas.

## M4 · Extras

### T60 🤖 Cifras
- **Depende de:** M3
- **Arquivos:** `TrackEditor.tsx` (campo ChordPro), `src/components/listener/ChordsView.tsx`, `LyricsTabs.tsx` (aba "Cifra").
- **Passos:** instale `chordsheetjs`. Faça o parse com `ChordProParser` e renderize **como elementos React** (não use o `HtmlFormatter` com `innerHTML`). Botões de transpor de −6 a +6 semitons.
- **Aceite:** um exemplo ChordPro aparece com os acordes sobre as sílabas; a transposição funciona; um ChordPro inválido mostra o texto puro.

### T61 🤖 Reordenar arrastando
- **Depende de:** T35
- **Passos:** use a API nativa de *drag and drop* com *pointer events* (sem biblioteca), mantendo os botões ↑ e ↓ como alternativa acessível.
- **Aceite:** arrastar funciona no celular e no computador; os botões continuam funcionando.

### T62 🤖 Aviso no instante exato, sem depender do cron (D-020)
- **Depende de:** T42
- **Arquivos:** `src/core/calendar/` (`nextReleaseAfter`), `src/server/jobs/wake.ts`, `scheduler.ts`, `src/app/api/queues/wake/route.ts`, `vercel.json`, as rotas que mudam instantes, `02`, `05`, `09` e `docs/self-hosting.md`.
- **Passos:** planejar o próximo instante de liberação para quem pediu aviso e agendar um despertar para ele (fila da Vercel; `setTimeout` no Docker); ao acordar, esperar o instante exato, avisar e agendar o seguinte; manter o cron diário como rede de segurança que refaz o encadeamento.
- **Aceite:** testes provam que o instante agendado é o da próxima faixa, que o aviso não sai antes dele, que um aviso que falhou volta a ser tentado logo e que sem fila nada quebra. 🧑 Depois do deploy: conferir numa playlist de `dayLengthSeconds: 300` que o aviso chega no minuto da faixa.

### T63 🤖 Pronto para a Vercel (proximos-passos.md, fase 0)
- **Depende de:** T62
- **Ler antes:** [proximos-passos.md](proximos-passos.md) (fase 0) e o caminho B de `docs/self-hosting.md`.
- **Arquivos:** `package.json` (`engines`), `src/server/env.ts`, `src/server/db/migrate.ts`, `src/server/http/schemas.ts`, `src/app/api/edit/[token]/route.ts`, `src/app/api/queues/wake/route.ts` e testes, `deploy/docker-compose.prod.yml`, `README.md`, `docs/self-hosting.md`, `09-infra-e-deploy.md`.
- **Passos:** fixar o Node 24 na Vercel; migrations pela conexão direta da Neon (`DATABASE_URL_UNPOOLED`) quando existir; só acordar a fila quando o `PATCH` da playlist mexe no calendário; criar o cliente da fila só na Vercel (o aviso de região sujava o build no Docker); `name: sereno` no compose; README, 09 e caminho B atualizados (Neon só em Production, Corepack, região, `PUBLIC_URL`, deploy pelo Git).
- **Aceite:** `pnpm verify` e `pnpm test:int` verdes; teste prova que mudar o título não acorda a fila e mudar o calendário acorda; teste prova que fora da Vercel o cliente da fila nem é criado; `next build` sem o aviso do `QueueClient`.

### T64 🤖 Revelação no ritmo dos passos e o momento da liberação (R-13)
- **Depende de:** T58, T63
- **Ler antes:** [REVISOES.md](REVISOES.md) R-13, [06](06-telas-e-componentes.md) (`ScrambleNote`, "Porte do CSS"), [05](05-api.md) (endpoint do bilhete), [07](07-seguranca-anti-spoiler.md) item 4.
- **Arquivos:** `src/components/listener/ScrambleNote.tsx`, `scramble-timing.ts`, `NextCard.tsx`, `src/components/shared/Countdown.tsx`, `src/server/views/listener.ts` (`releasedReveal`), `src/server/services/listener.ts`, a rota do bilhete (comentário), `src/styles/tokens.css` e `components.css` (no fim), os três dicionários (`listener.noteComplete`), testes e `e2e/reveal-release.spec.ts`.
- **Passos:** deslize proporcional ao intervalo entre passos; barra do bilhete pelo relógio; na liberação o servidor manda o bilhete inteiro (só com `now ≥ releaseAt`), o cartão assenta, segura e só então recarrega; a contagem espera essa folga; sem vão no modo letras.
- **Aceite:** testes de `slideDuration`, `meterValue` e `releasedReveal`; integração prova que 1 ms antes não há ordem certa e em R ela vem com os mesmos ids, sem nada da música; E2E em tempo real (dia de 60 s) prova a barra no tempo, deslizes curtos e o bilhete completo no cartão antes de a página mudar; `reveal`, `reveal-letters`, `anti-spoiler` e `listener-day` seguem verdes.

### T65 🤖 Saúde dos avisos no `/admin`
- **Depende de:** T62, T63
- **Ler antes:** [05](05-api.md) (cron e moderação), [proximos-passos.md](proximos-passos.md) (fase 2, item 6).
- **Arquivos:** `src/server/jobs/health.ts` (novo), `notify-releases.ts`, `wake.ts`, `scheduler.ts`, a rota do cron, `src/server/repos/settings.ts` (`put`) e `push.ts` (`countHealth`), `src/server/views/admin.ts` (`toAdminNotices`), `src/server/services/reports.ts`, `src/app/admin/page.tsx`, `src/components/admin/AdminScreen.tsx`, os três dicionários e testes.
- **Passos:** `notifyReleases` devolve `due`, `sent`, `failed` e `gone`; cada origem grava a última execução em `instance_settings` e `ensureWake` grava o despertar planejado, sem nunca derrubar o aviso; o `/admin` mostra cada origem, o próximo despertar, as assinaturas e um selo (em dia, ninguém assinou, atrasado, com falhas).
- **Aceite:** testes da regra do selo (26 h, 15 min, falhas), da tela e do registro com o banco (uma linha por chave, valor estranho ignorado, falha ao gravar não escapa); o cron responde e registra as contagens; sem migration.

### T66 🤖 A antecedência do bilhete com dias curtos (R-13, item 3)
- **Depende de:** T64
- **Ler antes:** [REVISOES.md](REVISOES.md) R-13, [07](07-seguranca-anti-spoiler.md) (`ListenerTrack`), [06](06-telas-e-componentes.md) (textos).
- **Arquivos:** `src/server/views/listener.ts` (`revealStartAt` na faixa fechada), `src/core/calendar/calendar.ts` (assinatura de `revealWindowMs`), `src/components/listener/format.ts` (`formatLead`), `NextCard.tsx`, `src/components/editor/TrackEditor.tsx` e `messages.ts`, os três dicionários e testes.
- **Passos:** a faixa fechada leva `revealStartAt` (só horário, que a rota do bilhete já dava); "O bilhete aparece {lead} antes" e a dica do editor dizem a antecedência de verdade: 24 h, ou a de um dia curto, em horas, minutos ou segundos exatos.
- **Aceite:** `formatLead` testado; ouvinte e editor com dia de 300 s dizem "5 min"; o formato exato da faixa fechada e a propriedade anti-spoiler atualizados; `anti-spoiler` e `listener-day` verdes.

### T67 🤖 Mensagens de erro do servidor na língua de quem pediu
- **Depende de:** T07, T57
- **Ler antes:** [05](05-api.md) (formato de erro), [proximos-passos.md](proximos-passos.md) (fase 2, item 7).
- **Arquivos:** `src/server/http/errors.ts`, todos os pontos que lançam erro com texto (`services/editor.ts`, `services/links.ts`, `http/respond.ts`, as rotas de começar, de push e de moderação), os três dicionários (`error.*`) e testes.
- **Passos:** cada erro passa a ter uma chave `error.*`; `handle` escolhe a língua pelo pedido (cookie, `Accept-Language`, português) e traduz com as variáveis; `HttpError.message` segue em português para os logs.
- **Aceite:** o mesmo erro sai em espanhol, inglês e português conforme o pedido; o cookie vale mais que o navegador; sem língua, português (os testes que conferem o texto em português seguem verdes); o erro interno também traduzido.

### T68 🤖 Bilhete não dedutível (D-021, R-11)
- **Depende de:** T12, T58, T64 (entrou na `main` com o sim da pessoa, 2026-10-31)
- **Ler antes:** [DUVIDAS.md](DUVIDAS.md) D-021, [ADR 0002](../adr/0002-anti-spoiler.md), [04](04-nucleo-de-dominio.md) (motor da revelação).
- **Arquivos:** `src/core/reveal/` (`state.ts`, `prepare.ts`, `mode.ts`, `index.ts`, testes), `src/core/calendar/` (`maxRevealStartedPosition`), `src/server/views/editor.ts` (`noteEditable`, `noteLockedUpTo`), `src/server/services/editor.ts` (`saveNote`), `src/components/editor/TrackEditor.tsx`, os três dicionários e testes; ADR 0002, 03, 04, 05, 07 e 08.
- **Passos:** 3 peças soltas até a hora; bordas primeiro; recusar o sorteio que precisaria girar; mínimos 5; travar o bilhete desde que a revelação começou para alguém (só espaços passam, o sorteio fica).
- **Aceite:** o atacante que só lê os payloads fica sempre com ao menos 2 bilhetes possíveis, e acerta sempre com a regra antiga; mutações no motor e na trava pegas; E2E verdes.


### T69 🤖 Página de privacidade (LGPD)
- **Depende de:** T30, T50
- **Ler antes:** [proximos-passos.md](proximos-passos.md) (fase 2, item 2), [03](03-modelo-de-dados.md) (o que o banco guarda), [07](07-seguranca-anti-spoiler.md).
- **Arquivos:** `src/app/privacidade/page.tsx`, `src/components/privacy/PrivacyScreen.tsx`, `src/components/layout/AppFooter.tsx` (link), `src/server/env.ts` (`OPERATOR_NAME`, `CONTACT_EMAIL`), os três dicionários, `deploy/docker-compose.prod.yml`, `.env.example`, `docs/self-hosting.md`.
- **Passos:** página `/privacidade` nas três línguas com o que o banco guarda, o que fica no aparelho (cookies e armazenamento), os outros serviços (capas, consulta aos links, push, hospedagem), o prazo e os direitos da LGPD. Quem opera e o contato vêm do ambiente (opcionais), porque cada instância tem o seu operador; sem eles a página diz que o operador não se identificou. O e-mail só vira `mailto:` se tiver a forma de um endereço. Link "Privacidade" no rodapé de todas as páginas.
- **Aceite:** testes da página (seções, contato presente e ausente, e-mail sem forma de endereço e HTML escapados, Vercel e fora dela, três línguas, link no rodapé); mutações pegas; a página não leva nada de playlist.

### T70 🤖 Backup cifrado (fase 2, item 3)
- **Depende de:** T38
- **Ler antes:** [proximos-passos.md](proximos-passos.md) (fase 2, item 3), [09](09-infra-e-deploy.md) (backup), `docs/self-hosting.md`.
- **Arquivos:** `scripts/backup.sh` (novo), `src/server/backup-script.test.ts` (novo), `docs/self-hosting.md`, `09-infra-e-deploy.md`.
- **Passos:** o script faz `pg_dump` (do serviço `db` do compose, ou de `BACKUP_DATABASE_URL`), cifra com gpg simétrico (AES-256) usando a frase de `BACKUP_PASSPHRASE_FILE`, confere que o arquivo abre de volta e que o dump chegou ao fim, e só então grava, só para o dono. Nada é enviado para fora e nada é apagado: o destino e a custódia da frase são da pessoa.
- **Aceite:** teste com um `pg_dump` falso (cifrado e sem texto puro, só do dono, outra frase não abre, dump cortado e `pg_dump` com erro não deixam arquivo, frase ausente ou vazia recusada, não sobrescreve); ida e volta com o banco de desenvolvimento, restaurando num banco à parte com as mesmas contagens; mutações pegas.

### T71 🤖 Testes das regras de fronteira do ESLint (D-021, achados menores)
- **Depende de:** T01, T68
- **Ler antes:** [DUVIDAS.md](DUVIDAS.md) D-021 (achados menores), [02](02-arquitetura.md) (fronteiras), [07](07-seguranca-anti-spoiler.md).
- **Arquivos:** `eslint.config.mjs`, `src/lint-boundaries.test.ts` (novo), `02-arquitetura.md`.
- **Passos:** um teste que passa texto de arquivos imaginários ao ESLint do projeto e confere o que é recusado; cobre `core` puro, `server` sem interface e componentes só com `import type` das views, e fecha as três lacunas: (1) componente que importa o servidor por caminho relativo (`../../server/…`), (2) página ou rota do ouvinte (`src/app/p`, `src/app/api/p`) que importa `repos` ou `db` direto (o tipo do esquema e os testes podem), (3) `seededRandom` em qualquer código que não seja teste (por qualquer caminho, com ou sem `as`, ou `import *`).
- **Aceite:** o teste cobre cada regra nos dois sentidos (recusa e aceita); `pnpm lint` segue sem erro; mutações na configuração pegas.

## M5 · O presente que fica (proposta de 2026-11-01)

Escrito a partir da linha da fase 3 de [proximos-passos.md](proximos-passos.md). As escolhas que só a pessoa pode fazer estão marcadas como **provisórias** e reunidas na R-17 de [REVISOES.md](REVISOES.md). **Nenhum código do M5 entra antes do sim da pessoa à R-17.**

Calendário: T72 a T75 não mexem no motor da revelação nem nos instantes e podem ser feitas antes de dezembro. T76 e T77 mexem nos instantes (dia N+1 e despertar) e **não** entram de 1 a 25/12. T78 depende de uma decisão de privacidade e moderação e vem por último.

### T72 🤖 Exportar a playlist
- **Depende de:** T25, T60
- **Ler antes:** [03](03-modelo-de-dados.md) ("Dados de exemplo"), [05](05-api.md) (rotas do editor), `src/server/services/seed.ts`.
- **Arquivos:** `src/server/services/playlist-file.ts` (novo: o esquema do arquivo, tirado de `seed.ts`, que passa a importá-lo), `src/server/services/export.ts` (novo), `src/app/api/edit/[token]/export/route.ts` (novo), `src/components/editor/PlaylistFile.tsx` (novo: o botão, antes de "Apagar playlist", porque o painel de compartilhar só existe depois de publicar e o rascunho também se exporta), os três dicionários, `03` e `05`, testes.
- **Passos:** o arquivo é o mesmo JSON do `pnpm seed:json`, com `"version": 1` e dois acréscimos opcionais: `chords` (a cifra, que o seed não tinha) e `dayLengthSeconds`. Título e artista da faixa passam a ser opcionais no esquema, e o rascunho pode vir sem título e sem faixas (as regras de publicar do editor). `GET /api/edit/:token/export` devolve `Content-Disposition: attachment; filename="sereno-<slug>.json"`, `Cache-Control: no-store` e `Referrer-Policy: no-referrer`. Os links saem montados dos IDs (`youtube.com/watch?v=…&t=…`, `music.youtube.com` quando for o caso, `open.spotify.com/track/…`). **Provisório:** o arquivo não leva slug, token, status, ouvintes, assinaturas, denúncias nem a permutação do bilhete.
- **Aceite:** ida e volta: exportar e semear de novo dá as mesmas faixas, bilhetes, letras, traduções e cifras; o arquivo não contém o token, o slug nem `initialOrder`/`settleOrder`; token errado dá 404; o seed antigo (sem `version`) continua aceito.

### T73 🤖 Duplicar e importar
- **Depende de:** T72, T34
- **Ler antes:** [05](05-api.md) (`POST /api/playlists`, limites por IP, `CREATOR_INVITE_CODE`), [06](06-telas-e-componentes.md) (página inicial e "Minhas playlists").
- **Arquivos:** `src/server/services/import.ts` (novo, sobre `playlist-file.ts`), `src/app/api/playlists/import/route.ts` (novo), `src/app/api/edit/[token]/duplicate/route.ts` (novo), `src/components/home/` (botão "Importar um arquivo" em `/nova`, ao lado de "Começar", com o mesmo campo de convite), `PlaylistFile.tsx` (botão "Duplicar"), os três dicionários, `05`, testes.
- **Passos:** importar recebe o JSON (até 4 MB: 60 faixas com letra, tradução e cifra cheias passam de 1 MB) e cria um **rascunho** novo, com slug e token novos, numa transação; duplicar faz o mesmo a partir da playlist do token, sem passar arquivo pelo navegador. Os dois seguem as regras do `POST /api/playlists`: o mesmo limite por IP e a mesma origem; importar pede o código de convite quando existir, e duplicar não (o link de edição basta, R-18). O bilhete é preparado de novo (`prepareNote`, sorteio novo). O link de edição volta uma vez só e entra em "Minhas playlists". **Provisório:** o título duplicado ganha o sufixo "(cópia)" na língua de quem pediu, e a data de início importada fica como veio (num rascunho tudo se edita).
- **Aceite:** um arquivo inválido devolve 400 com os erros por campo, traduzidos (T67), e nada é gravado; a cópia não herda ouvintes, assinaturas nem denúncias; o sorteio da cópia é outro; a playlist removida pela moderação não pode ser duplicada (410); com `CREATOR_INVITE_CODE`, importar sem o código dá 403.

### T74 🤖 Encarte para ler e imprimir
- **Depende de:** T24, T43, T60
- **Ler antes:** [07](07-seguranca-anti-spoiler.md) (regras 1 e 4), [06](06-telas-e-componentes.md) (lista de faixas, `LyricsTabs`), `mockup/`.
- **Arquivos:** `src/app/p/[slug]/encarte/page.tsx` (novo), `src/components/listener/Booklet.tsx` (novo) e `PrintButton.tsx` (novo, o único pedaço cliente), `src/styles/print.css` (novo, `@media print`), link na lista de faixas (`ListenerScreen.tsx`), `src/server/test/listener-views.ts` (o montador de views dos testes da tela do ouvinte, que o encarte também usa), os três dicionários, testes e `e2e/anti-spoiler.spec.ts` (mais uma rota).
- **Passos:** uma página só de leitura, montada **só** da `ListenerView` (nenhuma consulta nova): capa da playlist, depois cada faixa liberada com título, artista, bilhete, letra, tradução e cifra, e um botão "Imprimir" (`window.print()`). As faixas fechadas aparecem como "Faixa 7 · chega em 7/12", sem nada da música. No modo presente, vale o cookie, como na página da playlist. `force-dynamic`.
- **Aceite:** o teste de vazamento da `ListenerView` roda também sobre o HTML do encarte (nada de faixa fechada ou em revelação: nem o bilhete embaralhado entra); a impressão no Chrome a 390 px e em A4 não corta letra nem acorde; sem cookie no modo presente, a tela "Começar".

### T75 🤖 Feed Atom da playlist
- **Depende de:** T24, T40
- **Ler antes:** [07](07-seguranca-anti-spoiler.md) (regras 1, 4 e 11), `src/core/ics/` e a rota `calendario.ics` (o mesmo desenho).
- **Arquivos:** `src/core/feed/` (novo, puro: `buildAtom(view, urls, now)`), `src/app/p/[slug]/feed.xml/route.ts` (novo), `<link rel="alternate" type="application/atom+xml">` no `generateMetadata` da página, os três dicionários, `07` (o feed entra na lista de saídas), testes.
- **Passos:** Atom 1.0 escrito à mão, sem dependência nova, com escape de XML testado como o do `.ics`. Uma entrada por faixa **liberada**, com o id estável `urn:sereno:<slug>:<posição>`, o `updated` no `releaseAt`, título e artista, o bilhete e os links. Nenhuma entrada para faixa fechada ou em revelação, nem um "em breve". `Cache-Control: public, max-age` até a próxima liberação (entre 60 s e 1 h). **Provisório:** no modo presente o leitor de feed não tem cookie, então o feed sai só com o cabeçalho da playlist e sem entradas (como o `.ics` sem cookie), e a página não anuncia o feed. Nunca pôr o token do ouvinte na URL do feed.
- **Aceite:** teste de propriedade: para qualquer `now`, o feed não contém título, artista, IDs nem bilhete de faixa que não esteja `released` (o mesmo gerador dos testes da `ListenerView`); XML válido (parse de volta) com caracteres de controle e `]]>` no bilhete; rascunho e removida dão 404 e 410; um leitor de feed real (por exemplo o do Thunderbird) mostra as entradas. Os dois últimos são 🧑.

### T76 🤖 Epílogo: um bilhete sem música no dia N+1
- **Depende de:** T75 (fora de 1 a 25/12)
- **Ler antes:** [04](04-nucleo-de-dominio.md) (calendário), [07](07-seguranca-anti-spoiler.md), [01](01-escopo-e-decisoes.md) (regras de edição).
- **Arquivos:** `schema.ts` e uma migration (`playlists.epilogue text`, 0–600), `src/core/limits.ts`, `src/server/views/listener.ts` (`epilogue` na view), `views/editor.ts`, `services/editor.ts`, `src/components/editor/` (campo no fim da lista de faixas), `src/components/listener/Epilogue.tsx` (novo), `playlist-file.ts` (o arquivo da T72 leva `epilogue`), os três dicionários, `03`, `05`, `07`, testes.
- **Passos:** o epílogo libera no instante da posição N+1 do calendário que já existe, sem função nova no `core`. A view leva `{ releaseAt }` antes dessa hora e `{ releaseAt, body }` depois; a contagem regressiva da última faixa passa a apontar para ele. **Provisório:** o epílogo **não** se embaralha (não passa pelo motor da revelação). Antes da hora, só a existência e o horário são públicos. Trava como uma faixa liberada: depois da hora, não se edita.
- **Aceite:** teste da view: 1 ms antes do instante não há `body`, no instante há; playlist sem epílogo não tem a chave; modo presente pelo `startedAt` do ouvinte; o encarte e o feed mostram o epílogo só depois da hora; `anti-spoiler` e `listener-day` verdes.

### T77 🤖 Epílogo no aviso e no calendário
- **Depende de:** T76, T62 (fora de 1 a 25/12)
- **Arquivos:** `src/server/jobs/wake.ts` e `notify-releases.ts` (o instante N+1 entra no planejamento), `src/core/ics/` (um evento a mais), os três dicionários (o texto neutro do aviso: "Um último bilhete chegou em *Título*"), testes.
- **Passos:** quem assinou o aviso recebe o epílogo como mais uma liberação; o `.ics` ganha um evento para ele; o cron de segurança também o cobre.
- **Aceite:** testes provam que o despertar seguinte ao da última faixa é o do epílogo, que sem epílogo nada muda, e que o aviso não sai antes da hora.

### T78 🤖 Responder ao bilhete (desligado por padrão)
- **Depende de:** T44, T69, e o sim da pessoa à R-17 (privacidade e moderação)
- **Ler antes:** [05](05-api.md) (`POST /api/reports`: o mesmo desenho de limite, origem e campo), [07](07-seguranca-anti-spoiler.md), a página de privacidade (T69).
- **Arquivos:** `schema.ts` e uma migration (tabela `replies`: `track_id`, `body` até 600, `created_at`; coluna `playlists.replies_enabled boolean default false`), `src/server/repos/replies.ts`, `services/replies.ts`, `src/app/api/p/[slug]/tracks/[position]/reply/route.ts`, `views/editor.ts`, o editor (chave de ligar, lista das respostas por faixa, apagar), `src/components/listener/ReplyForm.tsx`, `PrivacyScreen.tsx` (mais um dado guardado), os três dicionários, `03`, `05`, testes.
- **Passos:** **provisório:** quem cria liga por playlist (vem desligado) e o operador pode bloquear em toda a instância com `REPLIES_DISABLED=1`. O ouvinte só responde a faixa **liberada** para ele, sem nome e sem conta. Só o link de edição lê as respostas, que nunca aparecem na página pública. Quem cria apaga uma ou todas. Limite de 5 por hora por IP e origem conferida, como a denúncia. Nada de push para quem cria nesta tarefa.
- **Aceite:** responder a faixa fechada ou em revelação dá 404 (sem confirmar que existe); com a chave desligada ou na instância bloqueada, 404; a resposta é renderizada como texto (teste com HTML); a `ListenerView` e o HTML público não contêm resposta nenhuma; apagar a playlist apaga as respostas (cascade).

**🎯 M5 concluído: o presente fica depois do último dia.**

## M6 · Temas (pedido da pessoa, 2026-11-02)

### T79 🤖 Tema por playlist
- **Depende de:** T78
- **Ler antes:** [06](06-telas-e-componentes.md) ("Porte do CSS", "Acessibilidade"), [07](07-seguranca-anti-spoiler.md), `src/styles/tokens.css` e `contrast.test.ts`.
- **Arquivos:** `src/core/themes.ts` (a lista), `src/styles/themes.css` (novo, importado no `layout.tsx` depois de `tokens.css`), `contrast.test.ts`, `schema.ts` e uma migration (`playlists.theme text not null default 'sereno'`), `http/schemas.ts`, `services/editor.ts`, `views/editor.ts`, `views/listener.ts`, exportar/importar/duplicar, o editor (seletor de tema), a página do ouvinte e o encarte (o atributo `data-palette`), os três dicionários, `03`, `05`, testes.
- **Passos:** **provisório (R-22):** temas `sereno` (o de hoje, padrão), `claro`, `escuro`, `eco`, `fazenda`, `deserto`, `synthwave`, `retro`, `nerd`, `halloween`, `brasil`, `mexico`, `argentina`, `eua`. Um tema só troca os tokens de cor `--c-*` (sem imagem, fonte de fora nem enfeite) e tem variante clara e escura, que segue o sistema e o botão de tema de quem ouve; `claro` e `escuro` são as cores do `sereno` com o esquema fixo, e o botão de quem ouve ainda manda. Quem cria escolhe no editor, com uma amostra de cada tema; o `PATCH /api/edit/:token` aceita `theme`. O tema vale na página do ouvinte e no encarte na tela (a impressão continua em preto no branco); o editor e as outras telas ficam nas cores de sempre. Exportar leva o tema; importar aceita sem ele (vira `sereno`) e recusa id desconhecido trocando por `sereno`; duplicar copia.
- **Aceite:** todo tema, nas duas variantes, passa no teste de contraste (AA, 4,5:1) que já vale para os tokens; todo id de `THEMES` tem bloco em `themes.css` e nome nos três dicionários; tema desconhecido no `PATCH` dá 400; a `ListenerView` ganha só `theme`; a página do ouvinte sai com `data-palette` do tema.

## M7 · Celular, usabilidade e acabamento (pedido da pessoa, 2026-11-02)

Escrito a partir de uma auditoria a 390×844 (iPhone, claro e escuro) do `/`, do `/nova`, da página do ouvinte antes e depois de "Começar hoje", do editor de uma playlist publicada de 6 faixas, da prévia e do encarte. A auditoria inicial mediu **sem** `pointer: coarse` e por isso apontou campos de 14 px e botões de 36 px que, com o dedo, já têm 16 px e 48 px desde a T51 (`components.css`, bloco "Toque e foco"). As tarefas abaixo já descontam isso: **toda verificação de toque deste marco mede com `pointer: coarse` ligado** (Playwright `hasTouch: true` ou CDP `Emulation.setTouchEmulationEnabled`) e confere `matchMedia("(pointer: coarse)").matches` antes de medir.

Nenhuma tarefa mexe no servidor de dados, no `core`, nos instantes de liberação nem na `ListenerView`; é tudo interface, CSS, dicionários, testes e protótipo. Por isso o marco pode entrar em qualquer data, inclusive de 1 a 25/12, mas as tarefas do ouvinte (T83 a T86) são as que mais valem antes de dezembro. As decisões provisórias estão reunidas na R-23 de [REVISOES.md](REVISOES.md) e **não** bloqueiam o trabalho: são fáceis de desfazer.

Ordem: correções pequenas (T80 a T82) → página do ouvinte (T83 a T86) → editor (T87 a T91) → rodapé (T92) → a guarda automática por último (T93), que mede o resultado final e começa com a lista de exceções vazia. `components.css`, `ListenerScreen.tsx` e os três dicionários são tocados por várias tarefas: **uma por vez**, nunca em paralelo.

**Regras que valem para todas as tarefas do M7:**
- Quando a tarefa muda algo que o protótipo mostra, `mockup/` muda no mesmo commit (o precedente é a T51). Quando o app tem algo que o protótipo não tem (língua, privacidade, temas), a diferença é registrada na 06.
- Texto novo passa por `t()` nos três dicionários (`src/i18n/pt-BR.ts`, `es.ts`, `en.ts`). O `i18n.test.ts` recusa texto em es/en igual ao do pt-BR: ou escolha outro texto, ou acrescente a chave a `sameWords` (como já é `admin.statusPublished`) e diga no commit.
- Os testes unitários rodam sem jsdom (`renderToStaticMarkup`). Por isso `aria-busy={busy || undefined}`, nunca `aria-busy={false}`, e conteúdo escondido com `hidden` continua no HTML: teste o atributo, não a ausência do texto.
- Ao fim de cada tarefa, conferir no Chrome headless a 390×844 com toque, no claro e no escuro, e anotar no `PROGRESSO.md` o que não foi verificado (aparelho real, leitor de tela).

### T80 🤖 Campos sem zoom em qualquer ponteiro e alvos de toque que faltavam
- **Depende de:** T51, T60, T74
- **Ler antes:** [06](06-telas-e-componentes.md) ("Acessibilidade", "Porte do CSS"), `src/styles/components.css` (`.input--mono` em ~616, `.transpose__step` em ~380, bloco "Toque e foco" em ~883-906), `mockup/assets/css/components.css` (~536-539 e ~749-771).
- **Arquivos:** `src/styles/components.css`, `mockup/assets/css/components.css`, `src/components/admin/AdminScreen.tsx` (os dois links "abrir playlist", ~80 e ~154), `src/styles/touch.test.ts` (novo), `06-telas-e-componentes.md`.
- **Passos:**
  1. `.input--mono` passa a `font-size: 1rem` **sempre** (app e protótipo) e sai de dentro do `@media (pointer: coarse)`; trocar o comentário do bloco. Motivo: Android com caneta ou mouse e iPad com trackpad não casam com `coarse`, e o iOS dá zoom mesmo assim. Os quatro campos são `LinkSlot.tsx:88` (Spotify), `AddTrack.tsx:48` (`new-link`) e `SharePanel.tsx:53,75` (`public-link`, `edit-link`).
  2. No bloco `coarse`: `.transpose__step { min-width: var(--tap-min); }` (hoje só a altura sobe; a largura fica em 36 px). Conferir na aba de cifra a 390 px se a linha de transposição não quebra.
  3. Classe `.tap-link` em "Acréscimos do app", só dentro do `coarse`, para link sozinho fora de frase: `display: inline-flex; align-items: center; min-height: var(--tap-min); margin-block: calc((var(--tap-min) - var(--leading) * 1em) / -2);`. A margem negativa devolve o espaço, então nada se mexe. Sem `::after`, para o E2E medir a caixa de verdade.
  4. `className="tap-link"` nos dois links do admin. **Não** tocar no link "Privacidade" (é da T92) nem no "Ler o encarte" (vira botão na T83). O `mailto` de `PrivacyScreen.tsx` fica: link dentro de frase, dispensado pela WCAG 2.5.8.
  5. `touch.test.ts` lê os dois `components.css` com o mesmo `block()` do `contrast.test.ts`.
  6. 06 ("Acessibilidade"): campos sempre com 16 px ou mais; alvo de 48 px com o dedo, inclusive link solto com `.tap-link`; link dentro de frase é a exceção.
- **Aceite:** `touch.test.ts` prova que (a) nenhuma regra de `.input`, `.textarea` ou `.select` tem `font-size` abaixo de `1rem`; (b) o bloco `coarse` tem `.btn--sm`, `.tabs__tab`, `.brand`, `.disclosure > summary`, `.transpose__step` e `.tap-link` com `var(--tap-min)` e `.icon-btn` com largura e altura `var(--tap-min)`; (c) o `.input--mono` do protótipo e o do app têm o mesmo `font-size`. Uma mutação que devolva `var(--text-s)` ao `.input--mono` faz o teste falhar. No Chrome a 390 px **sem** toque, os quatro campos medem 16 px. 🧑 Num iPhone: tocar nos quatro campos não dá zoom.
- **Estimativa:** 2 a 3 h.

### T81 🤖 Botão que espera o servidor diz que está esperando (o ouvinte)
- **Depende de:** T80, T41, T42, T57
- **Ler antes:** [06](06-telas-e-componentes.md) ("Acessibilidade"), `src/components/listener/ReportLink.tsx` (o padrão `status === "sending" ? labels.sending : labels.send`), `e2e/per-listener.spec.ts` (`start()`, ~66-72).
- **Arquivos:** `src/components/shared/BusyButton.tsx` e `BusyButton.test.ts` (novos), `src/components/listener/StartButton.tsx`, `ListenerScreen.tsx` (rótulos do `StartButton`, ~55-58), `NotifyButton.tsx`, `notify-state.ts` (`NotifyLabels`, ~64-71), `PlaylistHero.tsx` (rótulos do aviso, ~56-63), `src/styles/components.css` (no fim), os três dicionários, `src/app/p/[slug]/listener-wiring.test.ts` (~161-187), `e2e/per-listener.spec.ts`.
- **Passos:**
  1. `BusyButton`: `ButtonHTMLAttributes<HTMLButtonElement> & { busy: boolean; busyLabel: string }`, que renderiza `<button {...rest} disabled={busy || rest.disabled} aria-busy={busy || undefined}>{busy ? busyLabel : children}</button>`. O `...rest` vem primeiro para manter a ordem de atributos que os testes de HTML exato conferem (`CreateButton.test.ts:35-37`). Não serve para botão só com ícone.
  2. `StartButton.tsx:41-47`: rótulos `{ start, starting, error }`; `pending = busy || refreshing`; "Começando…" segue até o `router.refresh()` trocar a tela.
  3. `NotifyButton.tsx`: `busy` vira `"on" | "off" | null`; o botão diz `turningOn` ou `turningOff` e esconde o ícone enquanto espera (permissão, service worker, assinatura e POST podem levar segundos). `NotifyLabels` ganha as duas chaves.
  4. CSS: `.btn[aria-busy="true"] { cursor: progress; }` e `.btn[aria-busy="true"]:disabled { opacity: 0.8; }` (o `.btn:disabled` de 0,5 deixava o botão com cara de morto). **Provisório (R-23):** 0,8.
  5. Chaves: `listener.start.starting` ("Começando…" / "Empezando…" / "Starting…"), `listener.notifyTurningOn` ("Ativando avisos…" / "Activando avisos…" / "Turning on notifications…"), `listener.notifyTurningOff` ("Desativando avisos…" / "Desactivando avisos…" / "Turning off notifications…").
- **Aceite:** `BusyButton.test.ts`: parado, sem `aria-busy` nem `disabled`; ocupado, com o `busyLabel`, `aria-busy="true"` e `disabled=""`; `disabled` da prop vale parado; `type` e `className` passam. `listener-wiring.test.ts` com as chaves novas e ainda "só o slug e os rótulos chegam ao cliente". E2E em `per-listener.spec.ts`: um `page.route("**/api/p/*/start")` segura a resposta ~1,5 s; o botão "Começando…" aparece desabilitado e com `aria-busy="true"`, depois `#today-title`. Se o Chrome headless permitir (`context.grantPermissions(["notifications"])` e atraso em `/api/push/key`), "Ativando avisos…" aparece; se não, 🧑 no aparelho e nota em `DUVIDAS.md`.
- **Estimativa:** 3 h.

### T82 🤖 O mesmo retorno no editor, na criação, no admin e nos formulários do ouvinte
- **Depende de:** T81
- **Ler antes:** `src/components/shared/BusyButton.tsx`; o levantamento abaixo.
- **Arquivos:** `src/components/editor/PlaylistFile.tsx`, `Replies.tsx`, `DeletePlaylist.tsx`, `ActionBar.tsx`, `AddTrack.tsx`, `src/components/home/CreateButton.tsx`, `src/components/admin/AdminButton.tsx`, `src/components/listener/ReportLink.tsx`, `ReplyForm.tsx`, os três dicionários (`editor.exporting`), `editor-screen.test.ts`.
- **Levantamento (2026-11-02):** sem rótulo de espera hoje: "Baixar uma cópia" (`PlaylistFile.tsx:63-70`) e os botões de apagar respostas (`Replies.tsx:116-124`, só desabilitam tudo). Com rótulo à mão, sem `aria-busy`: Duplicar (`PlaylistFile.tsx:74-81`), `DeletePlaylist.tsx:99-105`, confirmar publicar (`ActionBar.tsx:141-148`), `ReportLink.tsx:158-164`, `ReplyForm.tsx:124-131`, `AdminButton.tsx:65-71`, `CreateButton.tsx:123-125`. Só ícone: `AddTrack.tsx:62-70` (o "Adicionando…" já vai no `field-result` com `aria-live`). A troca de língua fica para a T92.
- **Passos:**
  1. Trocar o `busy ? x : y` à mão pelo `BusyButton` nos sete botões com rótulo. O `<label>` de importar do `CreateButton` fica como está.
  2. "Baixar uma cópia" diz `editor.exporting` ("Preparando a cópia…" / "Preparando la copia…" / "Preparing the copy…") enquanto `busy === "export"`.
  3. `Replies.tsx`: `busy: string | null` com o id da resposta ou `"all"`; o botão tocado diz `editor.deleting` (já existe), os outros só desabilitam.
  4. `AddTrack.tsx`: só `aria-busy={busy || undefined}`.
- **Aceite:** os testes estáticos de hoje seguem verdes **sem mudar o HTML parado** (`CreateButton.test.ts:35`, `editor-screen.test.ts:456` e ~529-573, `ReportLink.test.ts`); `grep -rn 'labels.sending : labels.send\|? t("editor.duplicating")' src/components` não acha nada; 🧑 com "Slow 3G" no DevTools, cada botão do levantamento diz o que está fazendo.
- **Estimativa:** 3 h.

### T83 🤖 Página do ouvinte: a faixa do dia primeiro
- **Depende de:** T81, T74, T79
- **Ler antes:** [06](06-telas-e-componentes.md) ("Estados da página", "Componentes", "Acessibilidade"), [07](07-seguranca-anti-spoiler.md) (regra 1), `mockup/ouvinte.html`.
- **Arquivos:** `src/components/listener/ListenerScreen.tsx`, `PlaylistHero.tsx`, `Reminders.tsx` (novo, servidor), `format.ts` e `format.test.ts`, os três dicionários, `src/app/p/[slug]/listener-screen.test.ts`, `listener-wiring.test.ts`, `mockup/ouvinte.html`, `mockup/assets/css/components.css` (se precisar), `06-telas-e-componentes.md`. Os ícones do protótipo são `<symbol>` dentro do próprio `ouvinte.html` (hoje sem `i-bell`).
- **Hoje:** `PlaylistHero.tsx:32-67` põe descrição, medidor (`role="progressbar"` já rotulado), calendário, aviso e a dica antes do cartão de hoje; a 390×844 o cartão começa em ~440 px e o botão de abrir em ~735 px.
- **Passos:**
  1. `format.ts`: função pura `introSeen(playlist: PublicPlaylist): boolean` = `calendarMode === "per_listener" || releasedCount >= 2`, chamada só no ramo `ready` (a tela "Começar" continua com o cabeçalho inteiro). Decidido no servidor, com campos que a view já tem: sem `localStorage` (a página saltaria depois de aparecer), sem cookie novo (Server Component não grava cookie) e sem campo novo na view. **Provisório (R-23).**
  2. `PlaylistHero`: tirar o medidor (~33-43; o selo "Dia N de T" do cabeçalho e o "N de T liberadas" da lista já contam o progresso) e o bloco de lembretes (~44-67, com a prop `reminders` e o import do `NotifyButton`); ganhar `intro: boolean` — com `true` mostra a descrição, com `false` só o sobretítulo e o `<h1>`. Remover `listener.progress` dos três dicionários (único uso em `PlaylistHero.tsx:36`).
  3. `Reminders.tsx` (servidor): `<section className="stack" aria-labelledby="reminders-title">` com `h2.section-title#reminders-title` = `t("listener.reminders")`, `p.text-s.muted` com `listener.calendarHint`, e um `.cluster` com o link do `.ics` (a marcação de hoje) e o `NotifyButton` (os mesmos rótulos). Recebe só `slug` e `t`.
  4. Nova ordem em `ListenerScreen.tsx`: `InAppNotice` → `PlaylistHero intro={!introSeen(playlist)}` → `finished` → epílogo que já chegou → `TodayCard` → `NextCard` → epílogo que falta → `Reminders` (mesma condição de hoje, sem `preview`) → "Todas as faixas" → "Sobre esta playlist" (`section aria-labelledby="about-title"`, só com `introSeen` e descrição).
  5. O link "Ler o encarte" (~162-167) sai de entre o cabeçalho e a lista e vai para **depois** do `DayList`, como `<a className="btn btn--sm" href=…/encarte>` com `<Icon name="arrow" />` (48 px com o dedo). Mesma condição `!preview && releasedCount > 0`.
  6. Chaves: `listener.reminders` ("Receber avisos" / "Recibir avisos" / "Get reminders"), `listener.about` ("Sobre esta playlist" / "Acerca de esta playlist" / "About this playlist"); remover `listener.progress`.
  7. Testes em `listener-screen.test.ts`: trocar as asserções do medidor (~92-105, ~340-342) por "não há `progressbar`"; o bloco T40 (~256-287) recorta pela seção `reminders-title`; o encarte (~375-379) com a marcação nova e depois de `</ol>`. Novos: (a) `today-title` < `reminders-title` < `all-title` no HTML; (b) descrição no cabeçalho no modo fixo com 0 e 1 liberadas e na tela "Começar"; (c) descrição só em `about-title` no fixo com 2+ e no presente começado; (d) sem descrição, sem seção "Sobre". `listener-wiring.test.ts` (~174-176) recorta pela seção nova. `format.test.ts` com a tabela de `introSeen`.
  8. Protótipo (`ouvinte.html` mostra o dia 5, que é segunda visita): cabeçalho compacto, sem `.meter`, bloco "Receber avisos" depois de "Amanhã" (o `<symbol id="i-bell">` entra no `ouvinte.html`), encarte depois da lista e "Sobre esta playlist" no fim; um comentário diz que na primeira visita a descrição fica no cabeçalho.
  9. 06: "Estados da página" (a ordem e a regra `introSeen`) e "Componentes" (`PlaylistHero` com `intro`, linha nova do `Reminders`).
- **Aceite:** `pnpm verify` verde; no presente começado e no fixo do dia 2, o HTML do servidor traz o cartão de hoje antes de qualquer lembrete e a descrição só em "Sobre esta playlist"; nenhuma prop nova chega a componente cliente (`listener-wiring.test.ts` verde); `e2e/anti-spoiler.spec.ts`, `listener-day.spec.ts` e `per-listener.spec.ts` verdes sem mudança; no Chrome a 390×844 (UA de iPhone) o topo de `#today-title` fica acima de ~300 px no dia 2 e logo depois de "Começar hoje", e no dia 1 a descrição continua no cabeçalho (capturas antes e depois).
- **Estimativa:** 4 h.

### T84 🧑🤖 Avisos no iPhone: passo a passo para pôr na tela de início
- **Depende de:** T83
- **Ler antes:** [06](06-telas-e-componentes.md) ("Ícones", "Componentes"), `src/components/listener/notify-state.ts` (`notifySupport`, ~44-50: `needs-install` em todo navegador do iOS fora do app instalado), `NotifyButton.tsx` (~153-155: hoje só um `<span>`), `src/app/manifest.ts`, [05](05-api.md) (cookie do ouvinte).
- **Arquivos:** `src/components/listener/notify-state.ts` e `notify-state.test.ts`, `NotifyButton.tsx`, `InstallHint.tsx` (novo, cliente) e `InstallHint.test.ts` (novo), `Reminders.tsx` (rótulos), `src/components/icons/Icon.tsx`, `IconSprite.tsx`, `icons.test.ts`, `src/styles/components.css` (`.steps`), os três dicionários, `listener-wiring.test.ts`, `mockup/ouvinte.html`, `mockup/assets/css/components.css`, `mockup/assets/js/ui.js`, `mockup/README.md`, `06-telas-e-componentes.md`.
- **Passos:**
  1. `notify-state.ts`: `INSTALL_HINT_KEY = "sereno-install-hint-dismissed"` e a função pura `installHint({ support, inApp, dismissed }): "card" | "line" | "none"` — `card` com `needs-install` fora de navegador embutido e não dispensado; `line` quando dispensado; `none` no resto (no embutido o `InAppNotice` já orienta). `NotifyLabels` ganha `install: { title, lead, steps: [string, string, string], dismiss }`.
  2. `InstallHint.tsx`: `div.callout role="note"` com ícone `info`, título, `lead`, `ol.steps` com 3 passos (o primeiro com o ícone `share` decorativo) e `button.btn.btn--ghost.btn--sm type="button"` "Agora não", que grava `writeStored(INSTALL_HINT_KEY, "1")` e leva o foco à linha curta (`tabIndex={-1}`). Lê o armazenamento com `useSyncExternalStore`, como os vizinhos. Só monta depois da hidratação (o `NotifyButton` já devolve `null` no servidor), abaixo dos cartões de hoje e de amanhã.
  3. `NotifyButton.tsx`, ramo `needs-install`: `<InstallHint labels={labels.install} line={labels.ios} />` com `flexBasis: 100%` no `.cluster`.
  4. Ícone `share` (o de Compartilhar do iOS: caixa aberta com seta para cima, viewBox 24, o traço do sprite) em `IconName`, `IconSprite`, `NAMES` do `icons.test.ts` e na lista "Ícones" da 06. Sem dependência nova.
  5. Chaves (pt-BR / es / en): `listener.install.title` ("Receba os avisos no iPhone" / "Recibe los avisos en el iPhone" / "Get reminders on your iPhone"); `listener.install.lead` ("No iPhone, os avisos só funcionam com o Sereno na tela de início. O calendário funciona sem isso." e equivalentes); `listener.install.step1` ("Toque em Compartilhar (se não aparecer, toque antes em ⋯)."); `step2` ("Escolha Adicionar à Tela de Início."); `step3` ("Abra o Sereno pelo ícone novo e toque em {action}.", com `{action}` = `t("listener.notify")` nas três línguas); `listener.install.dismiss` ("Agora não" / "Ahora no" / "Not now"). `listener.notifyIos` fica, como a linha depois de dispensar.
  6. Protótipo: `<symbol id="i-share">` no `ouvinte.html`; `div.callout[data-ios-install][hidden]` em "Receber avisos"; `?ios=1` em `ui.js` mostra (como `?inapp` e `?brave`); "Agora não" esconde; o README do protótipo cita o estado. CSS `.steps` (`padding-left: 1.25em; display: grid; gap: var(--space-1)`) nos dois.
  7. 🤖 Chrome a 390×844 com UA de iPhone: o cartão aparece abaixo de "Amanhã"; "Agora não" troca pela linha curta e o estado sobrevive a recarregar; com UA do Instagram no iPhone, nada de cartão.
  8. 🧑 **iPhone real** (Safari; iOS 26 e, se houver, 17 ou 18), seguindo o passo a passo: (a) o ícone da tela de início abre **a playlist** ou o `/`? (`manifest.ts:13` tem `start_url: "/"`); (b) no modo presente, o app instalado reconhece o ouvinte ou pede "Começar hoje" de novo (cookies separados do Safari)? (c) o aviso pede permissão e chega. Se (a) ou (b) falhar, registrar em `DUVIDAS.md` e na R-23 e propor uma tarefa de manifesto por playlist (`start_url: /p/<slug>`); o passo 3 do cartão é revisto.
- **Aceite:** `pnpm verify` verde; `notify-state.test.ts` com a tabela de `installHint` e o nome da chave como contrato; `InstallHint.test.ts` (3 `<li>`, botão `type="button"`, ícone `aria-hidden`); o cartão só no iOS fora do app instalado e fora de embutido; sem `localStorage` (aba anônima) o cartão volta a cada visita e nada quebra; nenhum dado de faixa chega ao `InstallHint`; o item 8 está registrado com resultado ou como pendente na R-23.
- **Estimativa:** 4 h 🤖 e 1 h 🧑 com iPhone.

### T85 🤖 Cartão de hoje: um só botão principal
- **Depende de:** T33, T83
- **Ler antes:** [06](06-telas-e-componentes.md) ("`OpenButtons`: comportamento exato"), [11-spike-links.md](11-spike-links.md) ("Decisão"), [04](04-nucleo-de-dominio.md) (`openTargets`).
- **Arquivos:** `src/components/listener/open-state.ts` e `open-state.test.ts`, `OpenButtons.tsx` e `OpenButtons.test.ts`, `src/app/p/[slug]/listener-screen.test.ts`, `e2e/open-buttons.spec.ts`, `src/core/links/targets.ts` (só o comentário da linha ~19), `04-nucleo-de-dominio.md` (só o comentário correspondente), `06-telas-e-componentes.md`, `mockup/ouvinte.html`.
- **Passos:**
  1. `arrangeButtons` (`open-state.ts:52-62`, hoje devolve `main: OpenTarget[]`) passa a devolver `{ main: OpenTarget; more: OpenTarget[] }`: `main` é a preferência guardada se estiver na lista, senão o primeiro `primary`, senão o primeiro; `more` é o resto, na ordem de `openTargets`. `openTargets` e as flags `primary` **não mudam**: os links de cada aparelho continuam os da tabela de 11 (R-03).
  2. `OpenButtons.tsx`: à vista só o `btn--primary btn--block`; dentro de "Outras opções" (`<details class="disclosure">`) o resto (o "Abrir no navegador" primeiro), o `CopyButton` e o texto da tela bloqueada (`lockScreenHint`). A dica do Brave continua à vista (aparece uma vez e pede uma ação). **Provisório (R-23).**
  3. Testes: `open-state.test.ts` (sem preferência: `main` = `youtube-app`, `more` = `[youtube-browser, brave, spotify-app]`; com preferência pelo navegador ou pelo Brave, o escolhido no `main` e os outros no `more`; nenhum some nem se repete; só Spotify: `more` vazio); `OpenButtons.test.ts` (um só `data-open` antes de `<details`; navegador e dica dentro); `listener-screen.test.ts` (~114-129); `e2e/open-buttons.spec.ts` (em cada aparelho, 1 `[data-open]:visible` antes de abrir "Outras opções", 2 ou mais depois).
  4. Comentários de `targets.ts` e da 04: "os `primary` são, em ordem, os candidatos ao botão de destaque; a tela mostra só o primeiro".
  5. 06 (passos 4 e 8 do comportamento e a linha do `OpenButtons`) e `ouvinte.html` (navegador e texto da tela bloqueada dentro do `<details>`).
- **Aceite:** `pnpm verify` e `e2e/open-buttons.spec.ts` verdes; os `href` de cada aparelho são os mesmos de antes (prova de que as decisões do spike não mudaram); sem JavaScript o `<details>` abre sozinho; continua um único `btn--primary` na página; no Chrome com UA de Android, iPhone e computador, um só botão à vista, e depois de usar "Abrir no navegador" e recarregar, ele vira o principal.
- **Estimativa:** 2,5 h.

### T86 🤖 A dobra da página do ouvinte, em teste
- **Depende de:** T83, T84, T85
- **Ler antes:** [08](08-testes.md) (E2E), `e2e/per-listener.spec.ts` (`start()`), `e2e/helpers.ts`, `playwright.config.ts` (o padrão já é 390×844).
- **Arquivos:** `e2e/listener-fold.spec.ts` (novo), `e2e/helpers.ts` (se precisar de `description` em `fixedPlaylist`), `08-testes.md` (uma linha na tabela).
- **Passos:**
  1. Semear uma playlist fixa com descrição de `MAX_DESCRIPTION` caracteres e bilhetes de ~280, e uma do modo presente. UA de iPhone, `hasTouch`.
  2. Fixo no dia 2: o `boundingBox` do primeiro `[data-open]` termina antes de 844 px; `#reminders-title` abaixo de `#today-title`; a descrição em `#about-title`.
  3. Presente, depois de `start()`: as mesmas asserções.
  4. Fixo no dia 1: a descrição no cabeçalho.
  5. Cartão do iOS: aparece; "Agora não" troca pela linha curta e persiste depois do `reload`.
  6. Lighthouse de celular uma vez: o CLS comparado com o da R-09 (0,043).
- **Aceite:** a spec passa duas vezes seguidas no `next dev`; uma mutação que devolva os lembretes ao cabeçalho a faz falhar; o CLS fica abaixo de 0,1. Um bilhete de 600 caracteres ainda pode empurrar o botão para baixo da dobra: é esperado (o bilhete vem antes do botão, como no protótipo) e não é testado.
- **Estimativa:** 2 h.

### T87 🤖 Cabeçalho do editor conforme o estado
- **Depende de:** T82, T79
- **Ler antes:** [06](06-telas-e-componentes.md) ("Tela do criador", "Fluxo de criação"), `mockup/criador.html` (~35-39), `src/server/views/editor.ts` (a `EditorView` já tem `status`, `title`, `tracks`).
- **Arquivos:** `src/components/editor/Editor.tsx`, `editor-state.ts` (`isNewDraft`), `labels.ts` (`editorStatusLine`), `src/app/e/[token]/page.tsx` (título da aba, ~23), os três dicionários, `src/i18n/i18n.test.ts` (`sameWords.es`), `editor-screen.test.ts`, `labels.test.ts`, `editor-state.test.ts`, `e2e/create-and-publish.spec.ts`, `e2e/editor-mobile.spec.ts` (novo), `mockup/criador.html`, `06-telas-e-componentes.md`.
- **Hoje:** `Editor.tsx:140-142` mostra sempre "Criar playlist / Uma música por dia, do seu jeito / Cole links…", mesmo numa playlist publicada.
- **Passos:**
  1. Tirar a condição de rascunho novo de `Editor.tsx` (~154-158, a que liga o `autoFocusTitle`) para `isNewDraft(view)` em `editor-state.ts`: rascunho, sem título e sem faixas.
  2. Modo "criar" quando `isNewDraft` **da view com que a página abriu** (o cabeçalho não pula enquanto a pessoa digita o primeiro título): textos de hoje.
  3. Fora dele: sobretítulo `editor.edit`; `h1.display` com o título salvo, ou `editor.untitledPlaylist`; `p.muted` com `editorStatusLine(view, t)` — "Publicada · 6 faixas", "Rascunho · 3 faixas" ou "Removida", unidos por " · " como `tracksSummary`, sem contagem quando é 0.
  4. Com o foco no campo Título, o `h1` mantém o último valor (`useRef`), para a quebra de linha não empurrar o campo sob o dedo.
  5. Ao publicar, o `h1` troca antes do `setTimeout` que foca `#share-title` (`ActionBar.tsx:373`): o foco não muda.
  6. `page.tsx`: aba "Editar playlist · Sereno" (sem consulta a mais).
  7. Chaves: `editor.edit` ("Editar playlist" / "Editar playlist" / "Edit playlist"), `editor.statusDraft` ("Rascunho" / "Borrador" / "Draft"), `editor.statusPublished` ("Publicada" / "Publicada" / "Published"), `editor.statusRemoved` ("Removida" / "Retirada" / "Removed"), `editor.untitledPlaylist` ("Playlist sem título" / "Playlist sin título" / "Untitled playlist"). `editor.edit` e `editor.statusPublished` entram em `sameWords.es`.
  8. Protótipo: "Editar playlist", "Doze canções para atravessar dezembro" e "Rascunho · 3 faixas". 06: a regra do cabeçalho.
- **Aceite:** `editor-screen.test.ts`: rascunho novo (~32) segue com "Criar playlist" e um `<h1`; rascunho com faixas (~87) traz o título e "Rascunho · 3 faixas"; publicada (~197) traz "Editar playlist", o título e "Publicada · 3 faixas", sem "Uma música por dia"; removida (~338) traz "Removida"; título com marcação sai escapado no `h1` (~166). `labels.test.ts` cobre `editorStatusLine` (0, 1 e N faixas, os três status); `editor-state.test.ts` cobre `isNewDraft`; `create-and-publish.spec.ts`: depois de publicar o `h1` é "Para a Bia"; `editor-mobile.spec.ts` confere sobretítulo e `h1` numa publicada de 6 faixas. Um título de 80 caracteres quebra sem cortar a 390 px.
- **Estimativa:** 2 h.

### T88 🤖 Campos empilhados e placeholder curto a 390 px
- **Depende de:** T87
- **Ler antes:** [06](06-telas-e-componentes.md) ("Porte do CSS"), `src/styles/base.css` (`.grid-2`, ~119-130: só empilha abaixo de 380 px).
- **Arquivos:** `src/styles/base.css`, `mockup/assets/css/base.css`, os três dicionários, `mockup/criador.html`, `editor-screen.test.ts`, `e2e/create-and-publish.spec.ts`, `e2e/editor-mobile.spec.ts`.
- **Passos:**
  1. `.grid-2` empilha em `@media (max-width: 480px)` (app e protótipo). Só o editor usa: Música e Artista (`TrackEditor.tsx:160`), Primeira faixa e Horário (`PlaylistForm.tsx:52`), Idioma original e Tradução para (`LyricsFields.tsx:106`).
  2. `editor.pastePlaceholder` passa a "Cole o link aqui" / "Pega el enlace aquí" / "Paste the link here" (o rótulo "Adicionar o dia N" e a dica `editor.addHint`, que lista os domínios, dizem o resto). O mesmo no protótipo. Os placeholders do `LinkSlot` ficam: são exemplos de endereço.
  3. **Provisório (R-23):** quebra em 480 px e o texto novo.
- **Aceite:** teste novo: `editor.pastePlaceholder` com no máximo 22 caracteres nas três línguas; `create-and-publish.spec.ts` acha o campo por `getByLabel("Adicionar o dia 1")`, sem depender do placeholder; `editor-mobile.spec.ts`: "Artista" abaixo de "Música" e "Horário" abaixo de "Primeira faixa" (`boundingBox`); no Chrome a 390 px, "Coletivo de Exemplo" e o placeholder aparecem inteiros.
- **Estimativa:** 1,5 h.

### T89 🤖 A barra de ações some enquanto se digita
- **Depende de:** T88
- **Ler antes:** [06](06-telas-e-componentes.md) (`ActionBar`), `components.css` (`.action-bar`, ~765-783; bloco "Toque e foco").
- **Arquivos:** `src/styles/components.css`, `mockup/assets/css/components.css`, `e2e/editor-mobile.spec.ts`, `06-telas-e-componentes.md`.
- **Passos:**
  1. No bloco `@media (pointer: coarse)`: `.page:has(:is(.input:not([readonly]), .textarea):focus) ~ .action-bar { display: none; }` (app e protótipo). Funciona porque `<main class="page">` e `.action-bar` são irmãos (`Editor.tsx:138-188`; `criador.html` igual).
  2. Por quê assim: no iOS o teclado só encolhe a *visual viewport* e a barra pula ou fica no meio; nos navegadores embutidos (WhatsApp, Instagram) e no Firefox Android a barra fica sobre o teclado e cobre o campo. Esconder pelo foco dispensa detectar o teclado (`visualViewport` é instável com zoom), não pisca entre campos como `focusin`/`focusout` e não precisa de JavaScript. Navegador sem `:has()` (iOS < 15.4) fica como hoje.
  3. Selects, rádios, botões e os campos só de leitura do compartilhar não escondem a barra (não abrem teclado).
  4. **Provisório (R-23):** só com toque; com mouse a barra fica (e o E2E que clica "Publicar" com foco no bilhete segue igual).
- **Aceite:** `editor-mobile.spec.ts` com `hasTouch`/`isMobile` (confere `pointer: coarse` antes; se a emulação não casar, o teste é pulado com o motivo e o aceite vira 🧑): foco em `#new-link` some a barra, `blur` volta, foco em `#public-link` não some. 🧑 iPhone (Safari), Android (Chrome) e o navegador do WhatsApp: tocar no Bilhete some a barra e o campo fica inteiro acima do teclado.
- **Estimativa:** 1,5 a 2 h.

### T90 🤖 Amostra de tema em mini cartão
- **Depende de:** T79 (compatível com a R-22 pendente)
- **Ler antes:** [06](06-telas-e-componentes.md) ("Porte do CSS", "Acessibilidade"), `src/styles/themes.css` (~1-20: `[data-palette]` já vale em qualquer elemento), `src/core/themes.ts`, R-22.
- **Arquivos:** `src/components/editor/ThemePicker.tsx`, `src/styles/components.css` ("Acréscimos do app"), `editor-screen.test.ts`, `06-telas-e-componentes.md`. O protótipo não muda (não tem o seletor).
- **Hoje:** `ThemeSwatch` (`ThemePicker.tsx:35-54`) é uma caixa no `--c-bg` do tema com dois pontos; nos temas claros a caixa some no fundo do editor e no Escuro vira uma pílula escura — parece um interruptor. Os estilos são inline (`ThemePicker.tsx:7-31`), contra a regra do CSS em `src/styles/`.
- **Passos:**
  1. `ThemePreview` (exportado, a T91 usa): `span.theme-preview[data-palette][aria-hidden]` só com tokens — fundo `--c-bg`, cartão `--c-surface` com borda `--c-line`, barra de título `--c-ink`, linha `--c-ink-2`, pílula `--c-accent` com ponto `--c-accent-ink`. Sem texto dentro: nada de i18n nem par de contraste novo.
  2. Cada `label.theme-option` tem moldura nas cores do editor, a amostra em cima, rádio e nome embaixo: o Escuro fica com a mesma forma dos outros. Escolhido: `.theme-option:has(input:checked)` com borda `--c-accent`; foco: `input:focus-visible` como no `.segmented`.
  3. Grade `repeat(auto-fill, minmax(6rem, 1fr))`: 3 colunas a 390 px.
  4. Os estilos inline viram classes no fim de `components.css`. `themes.css` e `contrast.test.ts` não mudam.
  5. **Provisório (R-23):** a amostra mostra a variante do esquema atual do editor; metades clara e escura ficam para depois da R-22 (pediriam um seletor `data-scheme` nos 28 blocos e outro parser no `contrast.test.ts`).
- **Aceite:** `editor-screen.test.ts` (~578-591): a amostra é `<span class="theme-preview" data-palette="[a-z]+" aria-hidden="true"` 14 vezes, um só marcado, nenhum `<main|div data-palette>` no editor; `ThemePicker.tsx` sem `style=`; no Chrome a 390 px, claro e escuro: 3 colunas, Escuro e Synthwave com a mesma forma dos outros, foco visível, nenhum nome cortado.
- **Estimativa:** 3 h.

### T91 🤖 Editor em seções recolhíveis
- **Depende de:** T87, T89, T90
- **Ler antes:** [06](06-telas-e-componentes.md) ("Tela do criador", "Acessibilidade"), `ActionBar.tsx` (~372-377, o foco em `#share-title` ao publicar), `editor-state.ts` (`initialState`, ~39-41), R-20.
- **Arquivos:** `src/components/editor/EditorSection.tsx` (novo), `Editor.tsx`, `PlaylistForm.tsx`, `ThemePicker.tsx`, `Replies.tsx`, `editor-state.ts`, `labels.ts` (`aboutSummary`), `src/styles/components.css`, os três dicionários, `editor-screen.test.ts`, `editor-state.test.ts`, `labels.test.ts`, `e2e/delete-playlist.spec.ts`, `e2e/chords.spec.ts`, `e2e/reorder-drag.spec.ts`, `e2e/editor-mobile.spec.ts`, `mockup/criador.html`, `mockup/assets/css/components.css`, `06-telas-e-componentes.md`.
- **Hoje:** a publicada de 6 faixas mede ~4 700 px a 390 px; só a primeira faixa aberta (`initialState`) ocupa ~950 px.
- **Por que este desenho:** um índice fixo seria a terceira barra fixa numa tela que o teclado encolhe e não reduz a altura; abas esconderiam Compartilhar e quebrariam o foco ao publicar; só "Mais opções" não mexe em "Sobre", o bloco de ~900 px do topo.
- **Passos:**
  1. `EditorSection({ id, title, summary, defaultOpen, forceOpen, children })`: `section.card[aria-labelledby="<id>-title"]`, `h2.section-title#<id>-title` com um `button.section-toggle` dentro (`aria-expanded`, `aria-controls="<id>-body"`, chevron com `.icon--flip` quando aberta) — o padrão acordeão da WAI-ARIA; fechada, um `p.text-s.muted` com o resumo ligado por `aria-describedby`; o corpo é `div#<id>-body[hidden]`, **sempre montado** (preserva o estado de `Replies` e `DeletePlaylist`) e sem classe com `display` (anularia o `hidden`). Os ids `about-title`, `theme-title` e `replies-title` não mudam.
  2. Seções: **Sobre a playlist** aberta só no rascunho, resumo `aboutSummary` (modo do calendário e `firstReleaseText`), abre sozinha com erro em qualquer campo `playlist/*`; **Tema** fechada, resumo com o nome e o `ThemePreview`; **Respostas** fechada, resumo `editor.repliesOff` ou `editor.repliesOn` com a contagem (o `section-head` de `Replies.tsx` ~52-60 vira o cabeçalho); **Mais opções** (`editor.more`) fechada, com `PlaylistFile` e `DeletePlaylist`. **Faixas** e **Compartilhar** sempre abertas, sem botão.
  3. `initialState`: na publicada todas as faixas começam recolhidas (`openTrackId: null`); o rascunho segue abrindo a primeira editável.
  4. CSS: `.section-toggle` com reset de botão, largura total, `min-height: var(--tap-min)` e foco visível (app e protótipo).
  5. Chave: `editor.more` ("Mais opções" / "Más opciones" / "More options").
  6. Protótipo: o `h2` de Sobre ganha o botão com `aria-expanded="true"` (é um rascunho). 06: linhas `PlaylistForm` e `TrackRow` e a nova `EditorSection`; o item 4 de "Fluxo de criação" segue valendo.
  7. **Provisório (R-23):** Sobre fecha na publicada e na removida; Tema, Respostas e Mais opções começam fechados; Apagar fica em Mais opções; a publicada abre com as faixas recolhidas; nada é lembrado entre visitas. Alternativa a avaliar: abrir Respostas quando a chave está ligada e há respostas novas.
- **Aceite:** `editor-screen.test.ts`: rascunho novo com o botão de Sobre `aria-expanded="true"` e `#about-body` sem `hidden`; publicada com `aria-expanded="false"` e `hidden` em `#about-body`, `#theme-body`, `#replies-body` e `#more-body`, e o resumo do calendário à vista; a ordem compartilhar → tema → respostas → cópia → apagar (~283-295, ~448-463) igual; "a primeira editável vem aberta" (~248) vira "nenhuma vem aberta na publicada". `editor-state.test.ts` e `labels.test.ts` cobrem o novo. E2E: `delete-playlist.spec.ts` abre "Mais opções" antes; `chords.spec.ts` abre o dia 1 antes; `reorder-drag.spec.ts` deixa de recolher a faixa. `editor-mobile.spec.ts`: a publicada de 6 faixas mede no máximo 2 800 px de `scrollHeight` a 390×844, e um erro forçado no título abre Sobre. Teclado: Tab chega a cada botão de seção, Enter e Espaço abrem e fecham, publicar ainda leva o foco a Compartilhar. Lighthouse de acessibilidade continua 1,00.
- **Estimativa:** 6 h.

### T92 🤖 Rodapé compacto: a língua num seletor e o tema na mesma linha
- **Depende de:** T50, T69, T80
- **Ler antes:** [06](06-telas-e-componentes.md) (linhas `AppFooter`, `ThemeToggle`, `ReportLink`; "Acessibilidade"), `mockup/ouvinte.html` (rodapé de uma linha), `components.css` (`.app-footer`, ~66-78), `src/i18n/index.ts` (~74-92: cookie `sereno_locale`, depois `Accept-Language`).
- **Arquivos:** `src/components/layout/AppFooter.tsx`, `LocaleSwitcher.tsx`, `ThemeToggle.tsx`, `layout.test.ts`, `src/styles/components.css` (no fim), `e2e/footer.spec.ts` (novo), `06-telas-e-componentes.md`. Nenhuma chave nova (`locale.label`, `theme.*`, `privacy.link` e `app.footer` existem).
- **Hoje:** ~214 px de altura no `/` e ~240 px no ouvinte, com o dedo: a linha do texto, três botões de língua e o tema numa linha própria. A língua é trocada no navegador (cookie e `router.refresh()`); sem JavaScript não troca.
- **Passos:**
  1. `LocaleSwitcher` vira `<label class="app-footer__locale">` com ícone `globe` (`aria-hidden`), `locale.label` em `.visually-hidden` e um `<select class="select">` nativo **não controlado** (`defaultValue`): o valor fica à vista enquanto o `refresh` chega e o foco não se perde. Cada `<option value lang>` com o nome na própria língua (`LOCALE_NAMES`, sem `t()`). `onChange` faz o mesmo de hoje (cookie e `router.refresh()` dentro de `useTransition`, com `aria-busy` no `label` durante a transição). Mesmas props.
  2. `AppFooter` em dois grupos com as mesmas props: `.app-footer__meta` (o texto e "Privacidade", com `className="app-footer__link"` no lugar do `style={{ color: "inherit" }}` de ~17) e `.app-footer__controls` (os `children` — o "Denunciar" —, a língua e o tema).
  3. `ThemeToggle`: mesmo ciclo automático → claro → escuro e mesmo `data-theme-toggle`; o rótulo ganha `className="app-footer__theme-label"` e o botão, `title`.
  4. CSS no fim de `components.css`: os dois grupos em flex com quebra (`gap: var(--space-2) var(--space-3)`); `.app-footer__link` `inline-flex`, cor herdada, sublinhado; o `select` do rodapé com `width: auto`; no bloco `coarse`, o link e o `select` sobem a `--tap-min`; em `max-width: 40rem`, o rótulo do tema fica visualmente oculto (continua sendo o nome acessível), o botão fica quadrado e o rodapé usa `padding: var(--space-4) var(--space-4) calc(var(--space-5) + env(safe-area-inset-bottom))`. Em tela larga nada muda.
  5. 06: a linha do `AppFooter` e a nota de que o rodapé **diverge do protótipo de propósito** (o protótipo não tem língua nem privacidade).
  6. **Provisório (R-23):** seletor nativo; sem JavaScript continua sem trocar (como hoje — a alternativa, `POST /api/locale` com redirecionamento, receberia o caminho `/e/<token>` e abriria uma superfície nova); o tema só com ícone em tela estreita; "Denunciar" na linha dos controles.
- **Aceite:** `layout.test.ts`: um `<select>` com nome acessível "Idioma" ("Language" em `en`), três `<option>` com `lang`, a atual `selected`, nenhum `aria-pressed`; "Privacidade" com `app-footer__link`; os `children` dentro de `.app-footer__controls`. `privacidade/page.test.ts:151` e `home-pages.test.ts:52` verdes **sem mudança**. `e2e/footer.spec.ts` (390×844, `hasTouch`) em `/`, `/privacidade` e no ouvinte, nas três línguas: no máximo duas linhas, altura ≤ 160 px, todo alvo ≥ 44×44, `select` com fonte ≥ 16 px. Escolher "English" troca `<html lang>` e o texto sem recarregar a página (um marcador em `window` sobrevive), grava `sereno_locale=en` e mantém o foco no seletor. O tema percorre automático → claro → escuro → automático. Com mouse a 1280 px o rodapé fica numa linha, com o rótulo do tema à vista.
- **Estimativa:** 3 a 4 h.

### T93 🤖 Guarda do celular: rolagem lateral, fonte dos campos e alvos de toque
- **Depende de:** T80 a T92 (vem por último, de propósito)
- **Ler antes:** [08](08-testes.md) ("E2E"), [06](06-telas-e-componentes.md) ("Acessibilidade"), `e2e/helpers.ts`, `e2e/per-listener.spec.ts` (`start`), `e2e/reorder-drag.spec.ts` (toque), `playwright.config.ts`, `.github/workflows/ci.yml`.
- **Arquivos:** `e2e/mobile.spec.ts` (novo), `e2e/mobile-audit.ts` (novo: as funções que rodam na página e a lista `ALLOW`), `e2e/global-setup.ts` (aquecer `/privacidade`, o encarte e a prévia), `08-testes.md`, `06-telas-e-componentes.md`.
- **Por que por último:** a lista certa de problemas só existe medindo com `pointer: coarse` sobre a marcação final. Começar com a lista de exceções vazia e só deixá-la encolher é mais simples do que fazer cada tarefa editar a lista.
- **Passos:**
  1. `test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce" })` (o `reduce` tira o deslize das peças do bilhete). Antes de medir: `matchMedia("(pointer: coarse)").matches` e `innerWidth === 390`, senão falha dizendo que mede o celular errado. Se o `hasTouch` não ligar o `coarse`, usar `newCDPSession` com `Emulation.setTouchEmulationEnabled`.
  2. Estados, semeados pelo serviço com o relógio de `clockAt` e apagados no `afterAll` (por slug exato): `/` com "Minhas playlists" preenchida (`addInitScript` grava `sereno-mine`); `/nova`; `/privacidade`; ouvinte fixo (com letra, tradução, cifra, tema não padrão e respostas ligadas) antes da primeira faixa, no dia 2 e no dia 2 com o diálogo "Denunciar" aberto; ouvinte presente sem cookie e começado (`page.request.post` no `/start`); encarte no dia 2; editor com a primeira faixa e "Letra, tradução e cifra" abertas e o compartilhar à vista; prévia. Esperar a hidratação antes de medir.
  3. Em cada estado, no claro e no escuro (`page.emulateMedia`), e em `es` e `en` só no claro em cinco estados (`/`, `/nova`, ouvinte no dia 2, editor, encarte): (a) **sem rolagem lateral** (`scrollWidth <= clientWidth` e `innerWidth === 390`; na falha, até 5 elementos com `right > 390,5`); (b) **todo campo visível com fonte ≥ 16 px** (`input` exceto tipos sem teclado, `textarea`, `select`, `[contenteditable]`); (c) **todo alvo visível ≥ 44×44** (tolerância de 0,5) — `a[href]`, `button`, `summary`, `select`, `input`, `textarea`, `[role=button|tab|link|radio|checkbox|switch]`; rádio e caixa de seleção pela união com os `labels`; exceção automática só para link `inline` dentro de frase (WCAG 2.5.8); ignorar invisíveis, `[inert]`, `dialog:not([open])` e `details:not([open])` (menos o `summary`). Cada falha diz estado, língua, esquema, elemento (`tag.classe "texto"`) e medida.
  4. Capturas `fullPage` em claro e escuro (pt-BR) anexadas ao relatório, **não comparadas** (sem `toHaveScreenshot`: fonte e versão do Chrome dariam diferença).
  5. `ALLOW: { estado, alvo, motivo }[]` começa vazia e só aceita casos que a WCAG 2.5.8 permite; um teste final falha se alguma entrada não foi usada.
  6. Violação que sobrar: se o conserto cabe em CSS no fim de `components.css` em até 1 h, consertar aqui e dizer no commit (arquivo fora da lista); senão, entrada em `ALLOW` com motivo e item em `DUVIDAS.md`.
  7. 08: linha `mobile.spec.ts`. 06: o alvo é medido com `pointer: coarse`, piso de 44 px na guarda e desenho em 48 (`--tap-min`); exceção só para link dentro de frase; toda exceção em `ALLOW`.
- **Aceite:** a spec passa no local e na CI (o job `e2e` já roda todas as specs; o workflow não muda); o custo a mais anotado no `PROGRESSO.md` (meta: até 90 s); mutações pegas, cada uma desfeita: `.input--mono` de volta a `var(--text-s)`, `.btn--sm` fora do bloco `coarse`, `width: 420px` num `.card`, "Privacidade" sem `app-footer__link`; com `hasTouch: false` a primeira asserção falha com a mensagem do ponteiro; `ALLOW` com no máximo 3 entradas, cada uma com motivo. 🧑 Recomendado: olhar as capturas no relatório.
- **Estimativa:** 5 a 6 h.

**🎯 M7 concluído: o Sereno é confortável no celular.** Total estimado: ~45 h de 🤖 e ~3 h de 🧑 (iPhone, Android, WhatsApp e leitor de tela).
