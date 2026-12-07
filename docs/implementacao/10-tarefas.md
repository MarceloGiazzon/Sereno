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

Ordem: T72 a T75 não mexem no motor da revelação nem nos instantes. T76 e T77 mexem nos instantes (dia N+1 e despertar) e não entram com uma playlist real rodando. T78 depende de uma decisão de privacidade e moderação e vem por último.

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
- **Depende de:** T75
- **Ler antes:** [04](04-nucleo-de-dominio.md) (calendário), [07](07-seguranca-anti-spoiler.md), [01](01-escopo-e-decisoes.md) (regras de edição).
- **Arquivos:** `schema.ts` e uma migration (`playlists.epilogue text`, 0–600), `src/core/limits.ts`, `src/server/views/listener.ts` (`epilogue` na view), `views/editor.ts`, `services/editor.ts`, `src/components/editor/` (campo no fim da lista de faixas), `src/components/listener/Epilogue.tsx` (novo), `playlist-file.ts` (o arquivo da T72 leva `epilogue`), os três dicionários, `03`, `05`, `07`, testes.
- **Passos:** o epílogo libera no instante da posição N+1 do calendário que já existe, sem função nova no `core`. A view leva `{ releaseAt }` antes dessa hora e `{ releaseAt, body }` depois; a contagem regressiva da última faixa passa a apontar para ele. **Provisório:** o epílogo **não** se embaralha (não passa pelo motor da revelação). Antes da hora, só a existência e o horário são públicos. Trava como uma faixa liberada: depois da hora, não se edita.
- **Aceite:** teste da view: 1 ms antes do instante não há `body`, no instante há; playlist sem epílogo não tem a chave; modo presente pelo `startedAt` do ouvinte; o encarte e o feed mostram o epílogo só depois da hora; `anti-spoiler` e `listener-day` verdes.

### T77 🤖 Epílogo no aviso e no calendário
- **Depende de:** T76, T62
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

Nenhuma tarefa mexe no servidor de dados, no `core`, nos instantes de liberação nem na `ListenerView`; é tudo interface, CSS, dicionários, testes e protótipo. Por isso o marco pode entrar a qualquer momento, e as tarefas do ouvinte (T83 a T86) são as que mais valem. As decisões provisórias estão reunidas na R-23 de [REVISOES.md](REVISOES.md) e **não** bloqueiam o trabalho: são fáceis de desfazer.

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

## M8 · Correções da revisão de 2026-11-02 (pedido da pessoa)

Escrito a partir da verificação completa de 2026-11-02, feita depois do M7: `pnpm verify`, `pnpm test:int` (485 de 485, com o build de produção), Prettier, a CI de `f2de0b0` (verde), `pnpm audit` e três revisores só-leitura (anti-spoiler, servidor, interface), com **cada achado conferido no código** antes de entrar aqui. A promessa anti-spoiler segue de pé: nenhum dado de faixa fechada chega ao navegador. As tarefas abaixo corrigem os **bugs confirmados** e a **documentação desatualizada**. Ficam de fora (podem virar tarefas depois, se a pessoa pedir): os avisos de ferramenta (ESLint em `errors.test.ts`, `vitest.config.ts` como ESM, ações do GitHub em Node 20), as dependências (`@vercel/queue` 0.11, `next` 16.4.4, `react` 19.3.1), a multiplicação de cadeias de despertar na fila (`wake-${at}` muda a cada nova tentativa) e o teto de respostas por playlist (decidido pela pessoa na R-20).

| ID da revisão | O que é | Tarefa |
|---|---|---|
| Docs | `PROGRESSO.md` (marcos), R-01, 01, ADR 0002, README, D-021 em "Abertas" | T94 |
| T1 | O teste de varredura do encarte estoura os 5 s com a máquina carregada | T95 |
| B1 | Uma queda de uns 5 minutos apaga as assinaturas de aviso | T96 |
| B4 | Um aviso pode sair duas vezes | T97 |
| B5 | No Docker, as rotas têm a sua cópia do módulo `wake.ts` e não agendam nada | T98 |
| B6 | Pôr ou mudar o epílogo não replaneja o aviso | T99 |
| B7 | A trava do bilhete (D-021) tem brechas: apagar, mover, calendário e duplicar | T100, T101 |
| B2, B3, B11 | "Sobre" fecha enquanto se digita; erro do tema invisível; erro de faixa recolhida invisível | T102 |
| B11 | Foco perdido e erro sumido nos botões que esperam o servidor; o botão do admin volta antes da hora | T103 |
| B11 | Contraste do Retro claro, "+1 semitons", iPad tratado como iPhone | T104 |
| B11 | Cache do feed pela língua errada | T105 |
| B10 | Importar com ano 0000 dá 500 | T106 |
| B8 | A checagem de links para de checar depois de ~5000 faixas liberadas | T107 |
| B9 | Dia de início na lacuna do horário de verão desloca todos os dias em 1 h | T108 |

**Ordem e calendário:** documentação e o teste instável primeiro (deixam a CI confiável para o resto) → avisos (T96 a T99, os de maior risco para quem ouve) → trava do bilhete (T100, T101) → interface (T102 a T104) → os pequenos do servidor (T105 a T107) → o horário de verão por último (T108). **T100 e T108 mexem nas regras do calendário e a T108 nos instantes de liberação: nunca com uma playlist real rodando**. As outras podem entrar a qualquer momento. T96 e T97 geram migrations (0006 e 0007): **uma depois da outra, nunca em paralelo**, porque o drizzle numera pela ordem (lição da T78). `services/editor.ts`, `views/editor.ts` e os três dicionários são tocados por várias tarefas: uma por vez.

**Regras que valem para todas as tarefas do M8:**
- Cada correção começa por um teste que **falha antes** do conserto (o cenário do achado, como está escrito na tarefa) e passa depois. Depois, a mutação que desfaz o conserto tem de derrubar o teste (o hábito das tarefas críticas; ver a nota do PROGRESSO da T68).
- As decisões provisórias estão na **R-24** de [REVISOES.md](REVISOES.md) e não bloqueiam o trabalho.
- Mexeu na forma da `EditorView`, da `ListenerView` ou de uma tabela: rodar o `pnpm test:int` inteiro antes do commit (lição da T66).
- Antes do commit: `pnpm verify`, `pnpm prettier --check src e2e` e, se a tarefa tocou no servidor, `pnpm test:int` (com o `next dev` parado: o `headers.int.test.ts` roda um `next build`). Nunca rodar o Prettier em `docs/`.
- Texto novo passa por `t()` nos três dicionários; o `i18n.test.ts` recusa texto em es/en igual ao pt-BR (ver a regra do M7).

### T94 🤖 Documentação em dia
- **Depende de:** T93
- **Ler antes:** `PROGRESSO.md` (a tabela de marcos no topo), `REVISOES.md` (R-01), `01-escopo-e-decisoes.md` ("Regras de edição depois de publicar"), `docs/adr/0002-anti-spoiler.md` ("Consequências"), `README.md` (lista de recursos e "Arquitetura em 10 linhas"), `DUVIDAS.md` (D-021).
- **Arquivos:** `docs/implementacao/PROGRESSO.md`, `docs/implementacao/REVISOES.md`, `docs/implementacao/01-escopo-e-decisoes.md`, `docs/adr/0002-anti-spoiler.md`, `README.md`, `docs/implementacao/DUVIDAS.md`.
- **O que está velho (levantado em 2026-11-02):**
  1. `PROGRESSO.md`, tabela de marcos: M0 a M4 estão ⬜ e não há linhas para M5, M6, M7 nem M8, embora tudo até a T93 esteja feito. Só a T00 (🧑, D-001) segue aberta.
  2. `REVISOES.md`, R-01: diz "`main` enviada até a T71 (`ba661b4`)"; o GitHub está em `f2de0b0` (T93), com a CI verde.
  3. `01-escopo-e-decisoes.md`, linha "Publicada, faixa **em revelação**": diz que o bilhete pode mudar e se reembaralha para quem olha. Desde a T68 (D-021) o bilhete **trava** quando a revelação começa para alguém; só mudanças de espaço passam e mantêm o sorteio.
  4. `docs/adr/0002-anti-spoiler.md`, "Consequências": "Editar um bilhete durante a revelação reembaralha as palavras para quem está olhando. É aceito e o editor avisa." Mesma coisa: deixou de valer na T68.
  5. `README.md`: a lista de recursos para no M2 (falta exportar, duplicar e importar, encarte, feed Atom, epílogo, responder ao bilhete e temas); a linha 1 da "Arquitetura em 10 linhas" diz "sem fila", mas desde a T62 a Vercel usa a Vercel Queues (beta) para o aviso exato; a linha 4 não cita o feed nem o encarte entre as saídas que passam pela `toListenerView`.
  6. `DUVIDAS.md`: a D-021 está em "Abertas", mas a pessoa decidiu em 2026-10-31 (T68 na `main`); passa para "Decididas", com o texto intacto.
- **Passos:**
  1. Marcos: uma linha por marco, de M0 a M8. M0 fica "🟡 só falta a T00 (🧑, D-001)"; M1-advento a M7 ficam ✅ com a data do último commit de cada um (tirar do `git log`); M8 fica ⬜. Não mexer nas linhas das tarefas.
  2. R-01: "`main` enviada até a T93 (`f2de0b0`, 2026-11-02). CI verde: `verify` e `e2e`." A coluna de estado continua ✅.
  3. 01: trocar a célula por "Pode editar título, artista, link, letra, tradução e cifras. **O bilhete não muda nem sai** desde que a revelação começou para alguém (D-021); só espaços a mais ou a menos passam, e o sorteio fica." Não antecipar a regra da T100 (ela atualiza a tabela de novo).
  4. ADR 0002: trocar a frase por "Desde a T68 (D-021), o bilhete trava quando a revelação começa para alguém: um sorteio novo do mesmo texto, comparado com o anterior, ajudaria a deduzir a ordem." Acrescentar, numa linha, que nenhum dado da música vazava pelo caminho antigo.
  5. README: um item a mais na lista, "Exportar, duplicar e importar; encarte para ler e imprimir; feed Atom; epílogo; responder ao bilhete; temas por playlist."; linha 1: "Sem monorepo e sem serviços externos; na Vercel, o aviso exato usa a Vercel Queues (beta) da própria plataforma."; linha 4: acrescentar "feed, encarte".
  6. D-021: mover a seção inteira para o topo de "Decididas", sem reescrever o texto.
- **Aceite:** `grep -n "reembaralh" docs/implementacao/01-escopo-e-decisoes.md docs/adr/0002-anti-spoiler.md` só acha o texto novo, que diz que **não** reembaralha; `grep -n "T71" docs/implementacao/REVISOES.md` não acha a R-01 velha; a tabela de marcos tem 10 linhas (M0, M1-advento, M1 a M8); a D-021 está abaixo de "## Decididas"; `git diff --stat` só mostra os 6 arquivos. Sem Prettier em `docs/`.
- **Estimativa:** 1 h.

### T95 🤖 O teste de varredura do encarte com folga
- **Depende de:** T94
- **Ler antes:** `src/app/p/[slug]/encarte/booklet.test.ts` (~103-115).
- **Arquivos:** `src/app/p/[slug]/encarte/booklet.test.ts`.
- **Hoje:** "de hora em hora, por 6 dias, só as faixas liberadas aparecem" renderiza o encarte 145 vezes. Sozinho leva ~3,3 s com a máquina já carregada; com três processos pesados ao lado levou 5,2 s e derrubou o `pnpm verify` (limite padrão de 5 s do Vitest).
- **Passos:**
  1. Dar a este teste um tempo próprio: `it("…", () => { … }, 20_000)`. Não mudar o `testTimeout` global (esconderia outro teste lento).
  2. Não reduzir a varredura (de hora em hora é o que pega uma virada de fase errada).
  3. Procurar outros testes unitários que já passem de 2,5 s sozinhos (`pnpm exec vitest run --reporter=verbose | grep -E "[0-9]{4}ms"`) e anotá-los no `PROGRESSO.md`. Dar tempo próprio só aos que passarem de 3 s, na mesma linha.
- **Aceite:** o teste passa 5 vezes seguidas com a máquina carregada (rodar `pnpm verify` com um `pnpm test:int` ao lado); a lista dos testes lentos (com os tempos) fica no `PROGRESSO.md`.
- **Estimativa:** 30 min.

### T96 🤖 Uma queda passageira não apaga a assinatura de aviso (B1)
- **Depende de:** T95, T62
- **Ler antes:** [02](02-arquitetura.md) ("Aviso no instante exato"), [03](03-modelo-de-dados.md) (`push_subscriptions`), `src/server/jobs/notify-releases.ts` (`MAX_FAILURES` em ~10, a remoção em ~77-81), `src/server/jobs/wake.ts` (`WAKE_RETRY_MS` em ~22, `planWake` em ~38-63), `src/server/repos/push.ts` (`listPending`, `markNotified` e `bumpFailed` em ~80-120), `src/server/services/push.ts` (como o remetente classifica `sent`, `gone` e `failed`), `src/server/views/admin.ts` (o selo "com falhas" da R-14).
- **Arquivos:** `src/server/db/schema.ts`, `drizzle/0006_*.sql` e `drizzle/meta/` (gerados por `pnpm db:generate`), `src/server/repos/push.ts`, `src/server/jobs/notify-releases.ts`, `src/server/jobs/wake.ts`, `src/server/jobs/wake.test.ts`, `src/server/jobs/wake.int.test.ts`, `src/server/services/push.int.test.ts`, `03-modelo-de-dados.md`, `02-arquitetura.md`.
- **Hoje:** qualquer falha que não seja 404 ou 410 (rede fora, DNS, tempo esgotado, 5xx do FCM) soma em `failedCount`; com aviso devido, `planWake` tenta de novo a cada 60 s e, na 5ª falha seguida, a assinatura é **removida**. Uma queda de uns 5 minutos perto da hora apaga todos que esperavam aquele aviso, e a página deles continua dizendo "Avisos ativados". Aparelho que sumiu de verdade já responde 404 ou 410, então o limite de 5 só pega problema passageiro.
- **Passos:**
  1. Coluna `failing_since timestamptz` (nula) em `push_subscriptions`: o instante da primeira falha da sequência atual. `pnpm db:generate` → `0006_*.sql`; conferir o SQL gerado (só um `ALTER TABLE … ADD COLUMN`) e aplicar com `pnpm db:migrate`.
  2. `bumpFailed(db, id, now)` grava `failing_since = coalesce(failing_since, now)` e devolve `{ failedCount, failingSince }`; `markNotified` zera `failed_count` **e** `failing_since`.
  3. `notify-releases.ts`: 404 e 410 continuam removendo na hora. Outra falha só remove se `failedCount >= MAX_FAILURES` **e** `now - failingSince >= MAX_FAILING_MS`. **Provisório (R-24):** `MAX_FAILING_MS` = 7 dias; `MAX_FAILURES` fica 5. Atualizar o comentário do topo de `notifyReleases`.
  4. `PendingSubscription` passa a trazer `failedCount` (se ainda não traz). `planWake`: a nova tentativa espera `min(WAKE_RETRY_MS × 2^(f − 1), 60 min)`, onde `f` é o **menor** `failedCount` entre as assinaturas com aviso devido (com `f = 0`, 60 s, como hoje). **Provisório (R-24):** 1, 2, 4, 8, 16, 32 e depois 60 min. Uma faixa nova chegando antes continua ganhando (`consider` pega o menor instante).
  5. O selo "com falhas" do `/admin` (R-14) segue olhando `failed_count > 0`: não muda.
  6. 03: a coluna nova e a regra de remoção. 02: a frase do encadeamento ganha "tentativas espaçadas, e a assinatura só sai por 404 ou 410, ou depois de 7 dias falhando".
- **Aceite:**
  - `push.int.test.ts` (com relógio injetado): um remetente que responde `failed` 20 vezes seguidas ao longo de 1 h **não** remove a assinatura; com 5 falhas ou mais e `failing_since` há 7 dias, remove; `gone` remove na primeira; um `sent` depois de 3 falhas zera as duas colunas.
  - `wake.test.ts`: `planWake` com `failedCount` 0, 1, 3 e 10 dá 60 s, 60 s, 240 s e 60 min; com uma faixa chegando antes da nova tentativa, vale a faixa.
  - `wake.int.test.ts`: o cenário do achado, uma queda de 6 min com o remetente falso respondendo `failed`, termina com as assinaturas ainda no banco e o aviso entregue quando o remetente volta.
  - Mutações pegas: tirar a condição de tempo (volta a remover com 5); `failing_since` sobrescrito a cada falha (a sequência nunca chega a 7 dias); a espera sem o teto de 60 min.
- **Estimativa:** 3 a 4 h.

### T97 🤖 Um aviso sai uma vez só, mesmo com dois envios ao mesmo tempo (B4)
- **Depende de:** T96
- **Ler antes:** D-020 em [DUVIDAS.md](DUVIDAS.md) (risco 4: "um aviso pode sair duas vezes"), `src/server/jobs/notify-releases.ts` (`deliver`), `src/server/repos/push.ts` (`markNotified` em ~104), `src/server/jobs/scheduler.ts` (`singleFlight`, só no intervalo), `src/server/jobs/wake.ts` (`timerBackend`, que chama `runWake` fora do `singleFlight`), `src/server/jobs/health.ts` (`recordRun` e o formato do resultado).
- **Arquivos:** `src/server/db/schema.ts`, `drizzle/0007_*.sql` e `drizzle/meta/`, `src/server/repos/push.ts`, `src/server/jobs/notify-releases.ts`, `src/server/jobs/health.ts` (se o formato guardado validar as chaves do resultado), `src/server/views/admin.ts` (idem), `src/server/services/push.int.test.ts`, `src/server/jobs/wake.int.test.ts`, `03-modelo-de-dados.md`, `DUVIDAS.md` (nota na D-020).
- **Hoje:** o envio lê os pendentes, envia e só depois grava `last_notified_position`, sem condição e sem reservar a linha. Dois envios ao mesmo tempo avisam as mesmas pessoas. Isso acontece de três jeitos: o temporizador do Docker e o intervalo de 5 min, a fila da Vercel entregando a mesma mensagem duas vezes, ou o cron diário caindo junto de um despertar. O `tag` faz o aparelho trocar um aviso pelo outro, mas o segundo ainda pode tocar.
- **Passos:**
  1. Coluna `claimed_until timestamptz` (nula). `pnpm db:generate` → `0007_*.sql`.
  2. `claim(db, id, released, now, leaseMs)`: `UPDATE … SET claimed_until = now + lease WHERE id = $1 AND last_notified_position < $released AND (claimed_until IS NULL OR claimed_until <= now) RETURNING id`. Devolve se pegou. **Provisório (R-24):** reserva de 2 min (os envios saem em lotes de 10, e a rota da fila tem 120 s).
  3. `deliver`: reservar antes de enviar; sem a reserva, o resultado é `skipped`, que não conta como falha. Depois do envio: `sent` → `markNotified`, agora com `last_notified_position = greatest(last_notified_position, $released)` e `claimed_until = null`; `gone` → remove; `failed` → `bumpFailed` (T96), que também solta a reserva (`claimed_until = null`). Se o processo cair entre reservar e enviar, a reserva vence em 2 min e o próximo despertar ou o intervalo avisa: **nunca um aviso perdido**, que é a promessa da D-020.
  4. `NotifyResult` ganha `skipped`. Conferir se `recordRun` e o `/admin` aceitam a chave nova (o esquema Zod de `health.ts`); o `/admin` não precisa mostrá-la.
  5. Não mexer no `singleFlight`: a reserva no banco cobre o processo, as réplicas e a fila de uma vez.
  6. D-020: na lista de riscos, o item 4 passa a dizer que a reserva evita a duplicação, salvo se o envio demorar mais de 2 min.
- **Aceite:**
  - `push.int.test.ts`: dois `notifyReleases` em paralelo com um remetente falso que demora 300 ms chamam o remetente **uma vez** por assinatura (`sent` 1 e `skipped` 1 no total).
  - Uma reserva vencida (relógio 3 min adiante) é tomada pela execução seguinte e o aviso sai.
  - `markNotified` com uma posição menor que a gravada não volta atrás.
  - `wake.int.test.ts`: um `runWake` e um `notifyReleases` (o intervalo) no mesmo instante de liberação mandam um aviso só.
  - Mutações pegas: sem `last_notified_position < $released` no `claim`; sem o `claimed_until <= now`; `markNotified` sem o `greatest`.
- **Estimativa:** 3 h.

### T98 🤖 O despertar do Docker numa cópia só do módulo (B5)
- **Depende de:** T97
- **Ler antes:** `src/server/jobs/wake.ts` (o estado `timer`, `timerAt`, `timerOn` e `timerSend` em ~94-97, `defaultBackend` em ~140), `src/server/security/limiters.ts` (~22-28, o padrão com `globalThis`), `src/server/db/client.ts`, `src/instrumentation-node.ts`, `src/server/jobs/health.ts` (`notices.next-wake`).
- **Arquivos:** `src/server/jobs/wake.ts`, `src/server/jobs/wake.test.ts`, e, só se o passo 3 confirmar o problema, `src/server/db/client.ts`.
- **Hoje (conferido no build de produção):** o módulo `wake.ts` aparece em **duas** cópias no `.next/server/chunks`. Uma está embutida no pedaço do `instrumentation`, que liga o temporizador. A outra (`src_server_jobs_wake_ts_*.js`) é a das rotas, onde `timerOn` nunca é ligado. Por isso, no Docker, `wakeAfterChange()` das rotas cai em `defaultBackend() === null` e não agenda nada. Depois de uma assinatura nova, de uma faixa nova ou de uma mudança de calendário, o aviso pode atrasar até 5 min (o intervalo de segurança cobre).
- **Passos:**
  1. Juntar o estado num objeto em `globalThis`, como em `limiters.ts`: `const shared = globalThis as unknown as { serenoWake?: { timer, timerAt, on, send } }` e `const state = (shared.serenoWake ??= { … })`. Comentário dizendo **por quê** (as duas cópias, com o nome do achado).
  2. `enableTimerWake`, `timerBackend.schedule` e `defaultBackend` passam a ler e escrever `state`.
  3. Investigar o `db/client.ts`: em produção ele **não** guarda o cliente em `globalThis` (`if (env().NODE_ENV !== "production")`). Com duas cópias do módulo podem existir dois pools de até 10 conexões cada. Medir no standalone: subir `.next/standalone/server.js` com o banco de dev, fazer uma requisição a uma rota e contar com `select count(*) from pg_stat_activity where datname = 'sereno'` (pelo `docker compose exec -T db psql`). Se houver mais de um pool, guardar o cliente sempre em `globalThis` e dizer no commit (arquivo fora da lista principal). Se não houver, anotar a medida no `PROGRESSO.md` e não mexer.
- **Aceite:**
  - `wake.test.ts`: com `vi.resetModules()`, importar o módulo duas vezes; ligar o temporizador na cópia A e conferir que `defaultBackend()` da cópia B é o `timerBackend`; desligar pela A e conferir `null` na B.
  - No standalone com `INTERNAL_SCHEDULER=1` e uma playlist publicada: um `POST /api/p/<slug>/push` (endpoint com a forma do FCM; nada é enviado antes da hora) atualiza `notices.next-wake` em `instance_settings` com `backend: "timer"` logo depois da resposta, sem esperar o intervalo de 5 min.
  - Mutação pega: voltar às variáveis do módulo derruba o teste das duas cópias.
- **Estimativa:** 2 a 3 h.

### T99 🤖 Pôr ou mudar o epílogo replaneja o aviso (B6)
- **Depende de:** T98, T77
- **Ler antes:** `src/server/http/schemas.ts` (`CALENDAR_FIELDS` em ~164 e `touchesCalendar` em ~173), `src/app/api/edit/[token]/route.ts` (~18-26), `src/server/jobs/wake.ts` (`ensureWake`).
- **Arquivos:** `src/server/http/schemas.ts`, `src/app/api/edit/[token]/route.ts`, `src/server/http/schemas.test.ts`, `src/server/jobs/wake.int.test.ts`.
- **Hoje:** o PATCH da playlist só acorda a fila quando muda um campo de calendário; o `epilogue` não está na lista, mas pôr um epílogo cria uma liberação nova no dia N+1. Na Vercel, se todos já foram avisados da última faixa, nada fica agendado, e o aviso do epílogo só sai no cron diário (11:05 UTC), com atraso que pode chegar a quase 24 h.
- **Passos:**
  1. Trocar `touchesCalendar` por `touchesReleases`, com a lista `RELEASE_FIELDS` = os campos do calendário + `epilogue`. O comentário diz que o epílogo é a liberação N+1 (T77). Os nomes em `services/editor.ts` que usam `CALENDAR_FIELDS` para **travar** o calendário **não** mudam: o epílogo tem a sua própria trava.
  2. A rota usa `touchesReleases`. Apagar o epílogo também replaneja (pode tirar o último despertar); é barato e idempotente.
- **Aceite:** teste unitário com `touchesReleases({ epilogue: "x" })` e `({ epilogue: null })` verdadeiros, e `({ title: "x" })` falso. `wake.int.test.ts`, com um backend falso que anota os instantes: uma playlist publicada com todas as assinaturas avisadas da última faixa, um PATCH com `epilogue` agenda o instante N+1. Mutação pega: tirar `epilogue` da lista.
- **Estimativa:** 1 h.

### T100 🤖 A trava do bilhete também no apagar, no mover e no calendário (B7, parte 1)
- **Depende de:** T99, T68
- **Ler antes:** D-021 em [DUVIDAS.md](DUVIDAS.md) (A2), [01](01-escopo-e-decisoes.md) ("Regras de edição depois de publicar"), [04](04-nucleo-de-dominio.md) (`calendarEditable`, `maxRevealStartedPosition`), `src/server/views/editor.ts` (`lockedUpTo` em ~109, `noteLockedUpTo` em ~125), `src/server/services/editor.ts` (`lockedPrefix` em ~117, `updatePlaylist` em ~170-195, `deleteTrack` em ~566, `reorderTracks` em ~584), `src/core/calendar/calendar.ts` (`calendarEditable` em ~151), `src/components/editor/DragHandle.tsx`, `TrackEditor.tsx` (o botão de remover), `TrackList.tsx` (`moveTrackTo`).
- **Arquivos:** `src/core/calendar/calendar.ts`, `src/core/calendar/calendar.test.ts`, `src/server/views/editor.ts`, `src/server/services/editor.ts`, `src/server/services/editor.int.test.ts`, `src/components/editor/DragHandle.tsx`, `TrackEditor.tsx`, `TrackList.tsx`, `src/components/editor/fixtures.ts`, `editor-screen.test.ts`, os três dicionários, `01-escopo-e-decisoes.md`, `04-nucleo-de-dominio.md`, `05-api.md` (os códigos de 409).
- **Hoje:** a T68 trava o **texto** do bilhete quando a revelação começa (`noteLockedUpTo`), mas apagar e mover usam `lockedUpTo`, que só conta faixas **liberadas**, e o calendário fixo fica editável enquanto nenhuma faixa foi liberada. Três caminhos dão ao ouvinte um segundo sorteio do mesmo bilhete, que é exatamente a dedução da D-021:
  - (a) apagar a faixa em revelação e adicioná-la de novo com o mesmo texto;
  - (b) mover a faixa em revelação para depois: a trava é por posição, então o bilhete dela volta a ser editável;
  - (c) adiar a data de início enquanto a faixa 1 se revela: ela volta a "fechada", e o bilhete destrava.
- **Passos:**
  1. `views/editor.ts`: cada `EditorTrack` ganha `movable: boolean` = `position > noteLockedUpTo(…)`. O `editable` de hoje não muda (continua sendo "título, link, artista": só a liberação trava).
  2. `services/editor.ts`: `deleteTrack` e `reorderTracks` usam `noteLockedUpTo` no lugar de `lockedUpTo` (função nova `revealPrefix`, ao lado de `lockedPrefix`). Erros novos: `error.removeRevealing` e `error.moveRevealing` (409 `LOCKED`). Em `reorderTracks`, as faixas que ficam no lugar passam a ser as até `noteLockedUpTo`.
  3. `calendarEditable` (core) recebe quantas revelações já começaram: no calendário fixo, editável só se `maxRevealStartedPosition(…) === 0`. O modo presente não muda (já trava no primeiro ouvinte). Erro novo `error.calendarRevealing`, com o texto "O calendário trava quando o primeiro bilhete começa a se revelar." **Provisório (R-24):** o calendário trava uma janela de revelação antes da faixa 1 (24 h, ou o dia curto).
  4. Interface: `DragHandle` e o botão de remover olham `movable`. A faixa em revelação mostra a dica "O bilhete já está se revelando: a faixa não muda de lugar nem sai." (`editor.revealingLocked`). `moveTrackTo` para antes da primeira faixa não `movable`, como já para antes das liberadas.
  5. Docs: 01 (a linha "em revelação" ganha "não pode mover nem remover", e a linha do calendário ganha "nem começou a revelação da faixa 1"), 04 (`calendarEditable`), 05 (os três códigos novos).
- **Aceite:**
  - `editor.int.test.ts`, calendário fixo, `now` dentro da janela de revelação da faixa 1: `DELETE` da faixa 1 → 409 `error.removeRevealing`; `PUT /tracks/order` que move a faixa 1 → 409 `error.moveRevealing`; mover a faixa 3 (fechada) entre as fechadas → 200; `PATCH` de `startDate` → 409 `error.calendarRevealing`; uma hora antes da janela, os três passam.
  - Modo presente com um ouvinte na janela da faixa 2: apagar a 2 → 409.
  - O teste de atacante da T68: um cenário a mais, "apagar e readicionar", agora recusado pela API.
  - `calendar.test.ts`: `calendarEditable` com a revelação começada → falso.
  - `editor-screen.test.ts`: faixa em revelação sem alça de arrastar e sem botão de remover.
  - Mutações pegas: `deleteTrack` com `lockedPrefix` de volta; `calendarEditable` sem a revelação; `movable` sempre verdadeiro.
- **Estimativa:** 4 a 5 h.

### T101 🤖 Duplicar mantém o sorteio do bilhete já visto (B7, parte 2)
- **Depende de:** T100, T73
- **Ler antes:** R-17 (item 2) e R-18 em [REVISOES.md](REVISOES.md), `src/server/services/import.ts` (`duplicatePlaylist` em ~116, `create` em ~87), `src/server/services/seed.ts` (`insertPlaylistFile`, o `prepareNote` em ~84), `src/server/repos/notes.ts`, `src/components/home/CreateButton.tsx` (importar).
- **Arquivos:** `src/server/services/import.ts`, `src/server/services/seed.ts`, `src/server/repos/notes.ts` (se faltar uma leitura por playlist), `src/server/services/export.int.test.ts` (ou o teste de duplicar que já existe), `src/components/home/CreateButton.tsx`, `src/components/home/CreateButton.test.ts`, os três dicionários, `REVISOES.md` (nota na R-17).
- **Hoje:** duplicar passa pelo arquivo exportado, que só tem o texto, e `insertPlaylistFile` sorteia cada bilhete de novo. Se a original está com a faixa k em revelação e a cópia é divulgada ao mesmo público, o mesmo bilhete aparece com um segundo sorteio independente. Importar o arquivo exportado faz o mesmo, e o arquivo não tem como levar o sorteio.
- **Passos:**
  1. `insertPlaylistFile(file, now, options?)` aceita `draws?: ReadonlyMap<number, StoredDraw>` (índice da faixa → `mode`, `tokens`, `initialOrder`, `settleOrder`, `tokenIds`, `groups`). Com um sorteio para o índice e o mesmo texto, grava-o em vez de chamar `prepareNote`.
  2. `duplicatePlaylist`: lê os bilhetes da original e `noteLockedUpTo` (com os ouvintes dela) e passa os sorteios das faixas **até essa posição**; as outras sorteiam de novo, como a R-17 pede. **Provisório (R-24):** só o bilhete já visto mantém o sorteio.
  3. Importar: dica curta embaixo do botão de importar, "Os bilhetes ganham um sorteio novo: não divulgue a cópia para quem já viu a original se revelando." (`home.importHint`). **Provisório (R-24).**
  4. R-17: nota de uma linha no item 2 apontando para a R-24.
- **Aceite:** teste de integração: uma playlist publicada com a faixa 1 em revelação e a faixa 2 fechada; a cópia tem `tokens`, `initialOrder`, `settleOrder` e `tokenIds` da faixa 1 **iguais** aos da original, e os da faixa 2 sorteados de novo (com `prepareNote` espionado: chamado só para a 2). Rascunho duplicado: tudo sorteado de novo. `CreateButton.test.ts` com a dica. Mutação pega: passar `draws` vazio.
- **Estimativa:** 2 a 3 h.

### T102 🤖 Seções do editor que não fecham sozinhas e erros que aparecem (B2, B3, B11)
- **Depende de:** T101, T91
- **Ler antes:** [06](06-telas-e-componentes.md) ("Editor", "Acessibilidade"), `src/components/editor/EditorSection.tsx` (todo, 57 linhas), `PlaylistForm.tsx` (`hasError` em ~19, os campos de "Sobre"), `ThemePicker.tsx`, `EpilogueField.tsx`, `TrackRow.tsx`, `TrackList.tsx` (a lista `failed` em ~115-117 e ~151-155), `editor-state.ts` (o caso `"edit"` em ~101-104).
- **Arquivos:** `src/components/editor/EditorSection.tsx`, `section-open.ts` e `section-open.test.ts` (novos), `PlaylistForm.tsx`, `ThemePicker.tsx`, `TrackRow.tsx`, `TrackList.tsx`, `editor-state.ts` (um ajudante `trackErrors`), `editor-state.test.ts`, `editor-screen.test.ts`, os três dicionários, `e2e/editor-mobile.spec.ts`.
- **Hoje:**
  - (B2) `shown = open || forceOpen`, e `forceOpen` vale só enquanto há erro `playlist/*`. A primeira tecla apaga o erro, a seção ganha `hidden` com o campo focado dentro e o teclado do celular fecha. Enquanto `forceOpen` vale, o botão de recolher não faz nada.
  - (B3) `hasError` pega **qualquer** chave `playlist/*`, inclusive `playlist/epilogue` (o campo fica em "Faixas") e `playlist/theme`. O `ThemePicker` não mostra o erro dele em lugar nenhum.
  - (B11) Uma faixa recolhida não mostra que tem erro: uma gravação de bilhete que falha depois de a pessoa abrir outra faixa some sem aviso. Só os erros de `move` aparecem. Desde a T91 a playlist publicada abre com todas as faixas recolhidas.
- **Passos:**
  1. `section-open.ts`, puro: `nextOpen({ open, prevForce, force })` abre quando `force` passa de falso para verdadeiro e, fora isso, devolve `open`. `EditorSection` guarda `prevForce` em estado e aplica `nextOpen` **durante a renderização** (o padrão do React de ajustar estado ao mudar uma prop, sem `useEffect`). `shown = open`. Assim um erro novo abre a seção uma vez; depois, digitar não a fecha, e a pessoa pode recolhê-la. **Provisório (R-24).**
  2. `PlaylistForm`: `hasError` só com os campos que ficam em "Sobre" (`ABOUT_FIELDS = ["title", "description", "creatorName", "startDate", "releaseTime", "timezone", "calendarMode", "dayLengthSeconds"]`).
  3. `ThemePicker`: `forceOpen={Boolean(theme.error)}` na seção dele e um `<p className="field-result" data-state="error" role="alert">` com o erro, embaixo da grade.
  4. `TrackRow`: se `trackErrors(state, track.id)` (qualquer chave `track:<id>/*` menos `move`) não está vazio, o selo vira `badge--warn` "Não salvou" (`editor.trackNotSaved`), com prioridade sobre os outros selos, e o texto escondido do botão ganha a mesma frase. `TrackList` acrescenta essas faixas à lista `failed`, com a mensagem de erro e o número da faixa. **Provisório (R-24):** o selo e a linha de alerta; a faixa não abre sozinha (roubaria o foco da que está aberta).
- **Aceite:**
  - `section-open.test.ts`: falso→verdadeiro abre; verdadeiro→falso mantém o que estava; sem mudança, mantém (inclusive fechado pela pessoa com o erro ainda ativo).
  - `editor-screen.test.ts`: erro em `playlist/epilogue` **não** abre "Sobre"; erro em `playlist/theme` aparece no `ThemePicker` e abre a seção dele; uma faixa recolhida com erro em `track:<id>/note` mostra "Não salvou" e a linha de alerta.
  - E2E (`editor-mobile.spec.ts`, com toque): numa playlist publicada, `page.route` responde 409 ao PATCH do título; a seção abre; depois de digitar 3 letras ela continua aberta e o campo continua com o foco (`document.activeElement.id === "pl-title"`).
  - Mutações pegas: `shown = open || force` de volta; `hasError` com `startsWith("playlist/")` de volta.
- **Estimativa:** 4 h.

### T103 🤖 Botões que esperam o servidor sem perder o foco nem o erro (B11)
- **Depende de:** T102, T82
- **Ler antes:** `src/components/shared/BusyButton.tsx` (~15), `src/components/editor/AddTrack.tsx` (o `disabled={full || busy}` do campo em ~55), `ActionBar.tsx` (o `<dialog>` em ~121-125), `DeletePlaylist.tsx` (~66), `src/components/admin/AdminButton.tsx` (~45-60), `src/components/listener/StartButton.tsx` (o `useTransition` que serve de modelo), `src/components/listener/ReplyForm.tsx` (~124).
- **Arquivos:** `src/components/shared/BusyButton.tsx`, `BusyButton.test.ts`, `src/components/editor/AddTrack.tsx`, `ActionBar.tsx`, `DeletePlaylist.tsx`, `src/components/admin/AdminButton.tsx`, `src/components/listener/ReplyForm.tsx`, `src/components/editor/editor-screen.test.ts`, `delete-playlist.test.ts`, `src/components/home/CreateButton.test.ts` e `ReportLink.test.ts` (se o HTML exato do botão ocupado mudar), `06-telas-e-componentes.md` ("Acessibilidade").
- **Hoje:**
  - O campo de link e os botões ganham `disabled` durante o envio. O foco cai no `<body>`, o leitor de tela se perde e, no `AddTrack`, o teclado do celular **fecha a cada faixa adicionada**.
  - `AdminButton` chama `router.refresh()` fora de uma transição e solta o `busy` no `finally`: o botão volta antes de a lista atualizar, e dá para remover ou restaurar duas vezes.
  - Os diálogos de publicar e de apagar fecham com Esc ou com o "voltar" do Android no meio do envio, e o erro vai para um diálogo fechado.
  - `ReplyForm` desmonta o botão ao terminar, e o foco se perde.
- **Passos:**
  1. `BusyButton`: ocupado, usa `aria-disabled="true"` e ignora o clique (`onClick` só chama o original se não `busy`), em vez de `disabled`, para o foco ficar no botão. O `disabled` vindo da prop continua `disabled` de verdade. CSS: `.btn[aria-busy="true"]` já tem a opacidade da T81 sem depender de `:disabled` (ajustar o seletor). **Provisório (R-24).**
  2. `AddTrack`: o campo fica `readOnly` (não `disabled`) durante o envio; o botão de ícone usa `aria-disabled` como o `BusyButton`.
  3. Diálogos: `onCancel={(e) => { if (busy) e.preventDefault(); }}` no `<dialog>` de publicar e no de apagar; o botão "Cancelar" fica `aria-disabled` durante o envio.
  4. `AdminButton`: `const [refreshing, startRefresh] = useTransition()`, com `startRefresh(() => router.refresh())`; o botão fica ocupado enquanto `busy || refreshing`, como o `StartButton`.
  5. `ReplyForm`: ao terminar, o foco vai para a mensagem "Resposta enviada" (`tabIndex={-1}` e `ref.focus()` num efeito que roda quando `status` vira `done`).
  6. 06: "botão ocupado não perde o foco (`aria-disabled`, não `disabled`)".
- **Aceite:**
  - `BusyButton.test.ts`: ocupado → `aria-disabled="true"`, `aria-busy="true"`, **sem** `disabled`; o clique ocupado não chama o `onClick`; `disabled` da prop continua `disabled`.
  - E2E com toque (`editor-mobile.spec.ts`): adicionar duas faixas seguidas pelo Enter do campo, e o `document.activeElement` continua `#new-link` entre as duas; com o POST de publicar segurado por 1,5 s, `Escape` não fecha o diálogo.
  - Mutações pegas: `disabled={busy}` de volta no `BusyButton`; o `preventDefault` tirado.
  - 🧑 Num celular: adicionar faixas seguidas sem o teclado fechar.
- **Estimativa:** 3 h.

### T104 🤖 Contraste do Retro claro, o plural de semitom e o iPad (B11)
- **Depende de:** T103, T79, T84
- **Ler antes:** `src/styles/themes.css` (Retro claro em ~266-271), `src/styles/contrast.test.ts` (`surfaces` em ~81 e os casos em ~95-118), `src/components/listener/ChordsView.tsx` (~70), `src/components/listener/TodayCard.tsx` (~102), `src/core/links/targets.ts` (`detectOS` em ~94), o cartão da T84 (`listener.install.*` nos dicionários e o componente que o mostra).
- **Arquivos:** `src/styles/themes.css`, `src/styles/contrast.test.ts`, `src/components/listener/ChordsView.tsx`, `TodayCard.tsx`, `src/core/links/targets.ts`, `src/core/links/links.test.ts`, `src/components/listener/InstallHint.tsx` e `InstallHint.test.ts`, os três dicionários.
- **Hoje:**
  - Retro claro: `--c-accent #b1460f` sobre `--c-accent-soft #f4dcc4` dá **4,23:1**, abaixo de 4,5 (AA para texto normal). O par aparece no `.badge--accent` ("Liberada às…"). O `contrast.test.ts` não confere a cor de destaque usada como **texto** sobre as superfícies.
  - `chords.shifted` diz "+1 semitons" (e "+1 semitonos" e "+1 semitones").
  - `detectOS` trata iPad como `ios`, e o cartão diz "Receba os avisos no iPhone".
- **Passos:**
  1. `contrast.test.ts`: um caso novo para todos os temas, no claro e no escuro: `c-accent` como texto sobre cada uma das `surfaces` ≥ 4,5. Rodar e listar **todos** os pares que falham antes de mexer nas cores.
  2. Corrigir cada par que falhar escurecendo (no claro) ou clareando (no escuro) o `--c-accent` do tema o mínimo necessário. Conferir que o botão primário (`c-accent-ink` sobre `c-accent`) continua ≥ 4,5 e que o `--c-focus` acompanha. Anotar cada cor trocada, com o valor antigo e o novo, no `PROGRESSO.md` e na R-22.
  3. Semitom: chave `chords.shiftedOne` ("{n} semitom" / "{n} semitono" / "{n} semitone"), usada quando `Math.abs(shift) === 1`. `ChordsView` recebe os dois rótulos.
  4. iPad: `appleDevice(userAgent, maxTouchPoints, platform)` em `targets.ts` devolve `"iphone" | "ipad" | null` (iPad pelo UA ou por `MacIntel` com toque); `detectOS` não muda. O cartão usa `listener.install.titleIpad` ("Receba os avisos no iPad" / "Recibe los avisos en el iPad" / "Get notifications on your iPad") quando é iPad. O resto do passo a passo é igual no iPadOS.
- **Aceite:** o caso novo do `contrast.test.ts` passa em todos os temas e falha com o `#b1460f` de volta; `links.test.ts`: UA de iPhone → `iphone`, UA de iPad → `ipad`, `MacIntel` com 5 pontos de toque → `ipad`, Mac sem toque → `null`; o HTML da cifra com `shift = 1` diz "+1 semitom" e com `shift = 2`, "+2 semitons"; o cartão no iPad diz "no iPad". No Chrome a 390 px, o selo "Liberada às…" do Retro claro com a cor nova (captura no `PROGRESSO.md`).
- **Estimativa:** 2 a 3 h.

### T105 🤖 O feed escolhe a língua só pelo cabeçalho (B11)
- **Depende de:** T104, T75
- **Ler antes:** `src/app/p/[slug]/feed.xml/route.ts` (~29 e ~50-58), `src/i18n/index.ts` (`getLocale` em ~70-90).
- **Arquivos:** `src/app/p/[slug]/feed.xml/route.ts` e o teste do feed (achar com `grep -rln "feed.xml" src`).
- **Hoje:** a resposta é `public, max-age` com `Vary: Accept-Language`, mas `getLocale` lê **primeiro** o cookie `sereno_locale`. Um navegador com o cookie em espanhol e o cabeçalho em português põe no cache de um CDN um feed em espanhol, que depois é servido a quem manda `Accept-Language: pt-BR`. Não é spoiler: o tempo de cache já para na próxima liberação.
- **Passos:**
  1. A rota chama `getLocale` com um leitor de cabeçalhos que esconde o cookie: `{ get: (name) => (name.toLowerCase() === "cookie" ? null : request.headers.get(name)) }`. Comentário: o leitor de feed não manda cookie, e o `Vary` só cobre o `Accept-Language`.
  2. Não acrescentar `Cookie` ao `Vary` (acabaria com o cache de quem tem qualquer cookie).
- **Aceite:** teste com `cookie: sereno_locale=es` e `accept-language: pt-BR` → feed em português; só `accept-language: en` → inglês; o `Vary` continua `Accept-Language`. Mutação pega: voltar a passar `request.headers`.
- **Estimativa:** 30 min.

### T106 🤖 Arquivo importado com data fora do intervalo dá 400, não 500 (B10)
- **Depende de:** T105, T73
- **Ler antes:** `src/server/http/schemas.ts` (`isRealDate` em ~58-61), `src/server/services/playlist-file.ts` (`startDate` em ~113 e o `superRefine` em ~125-150).
- **Arquivos:** `src/core/calendar/calendar.ts` (ou `src/core/calendar/dates.ts`, novo), `src/core/calendar/index.ts`, `src/core/calendar/calendar.test.ts`, `src/server/http/schemas.ts`, `src/server/services/playlist-file.ts`, o teste de importar (achar com `grep -rln importPlaylist src --include=*.test.ts`).
- **Hoje:** a validação do arquivo só confere o formato `AAAA-MM-DD` e se o Luxon monta a data. O ano 0000 passa, o Postgres recusa (não tem ano 0) e a pessoa recebe `INTERNAL` (500), em vez de um 400 com o campo.
- **Passos:**
  1. Levar `isRealDate` (dia que existe e ano de 2000 a 2999) para o `core/calendar` (é puro: só Luxon) e exportá-la.
  2. `http/schemas.ts` importa do core (sem mudar o comportamento); `playlist-file.ts` acrescenta `.refine(isRealDate, "data inexistente")` ao `startDate`.
- **Aceite:** importar com `"startDate": "0000-01-01"`, `"1999-12-31"` e `"3000-01-01"` → 400 com `details.fields` apontando `startDate`; `"2026-02-31"` continua 400; `"2026-12-01"` continua 201. Os testes de `schemas.ts` seguem verdes sem mudança. Mutação pega: tirar o `refine` do arquivo.
- **Estimativa:** 45 min.

### T107 🤖 A checagem de links não para de checar (B8)
- **Depende de:** T106, T45
- **Ler antes:** D-013 em [DUVIDAS.md](DUVIDAS.md), `src/server/jobs/revalidate-links.ts` (`MAX_SCAN` em ~11, o laço em ~65-72), `src/server/repos/tracks.ts` (`listForLinkCheck` em ~173, `recordLinkCheck` em ~193).
- **Arquivos:** `src/server/jobs/revalidate-links.ts`, `src/server/repos/tracks.ts`, `src/server/jobs/revalidate-links.int.test.ts`.
- **Hoje:** faixas já liberadas são puladas, mas a data da checagem delas nunca anda: elas ficam para sempre na frente da fila (`nulls first`, depois a data mais antiga), à frente das fechadas que a checagem acabou de carimbar. Com cerca de 5000 liberadas na frente, cada rodada varre 5000 linhas e checa **zero**.
- **Passos:**
  1. Ao pular uma faixa liberada, carimbar `link_checked_at = now` **sem** mudar `link_status` (função `markLinkCheckSkipped` em `tracksRepo`, um `UPDATE` só para o lote inteiro de puladas, com `where id in (…)`). Assim ela vai para o fim da fila e a varredura seguinte começa pelas que importam. **Provisório (R-24).**
  2. O comentário do topo de `revalidateLinks` passa a dizer isso.
- **Aceite:** `revalidate-links.int.test.ts`: 30 faixas liberadas com `link_checked_at` nulo e 3 fechadas; com `MAX_SCAN` e `PAGE` reduzidos por injeção (ou um parâmetro opcional só para o teste) a 10, a primeira rodada checa 0 e carimba 10; em no máximo 4 rodadas as 3 fechadas são checadas. Uma liberada carimbada mantém o `link_status`. Mutação pega: tirar o carimbo.
- **Estimativa:** 1 a 2 h.

### T108 🤖 Horário de verão no dia de início muda só aquele dia (B9)
- **Depende de:** T107, T13
- **Ler antes:** [04](04-nucleo-de-dominio.md) ("Calendário"), `src/core/calendar/calendar.ts` (`firstReleaseAt` em ~17-26, `releaseAt` em ~29-39), `src/core/calendar/calendar.test.ts` (o caso de horário de verão em ~76).
- **Arquivos:** `src/core/calendar/calendar.ts`, `src/core/calendar/calendar.test.ts`, `04-nucleo-de-dominio.md`.
- **Hoje (conferido com o Luxon):** com `America/New_York`, início em 14/03/2027 e hora 02:30 (que não existe naquele dia), a faixa 1 vai para as 03:30, como esperado. Mas `releaseAt` soma dias **a partir desse instante já deslocado**, então todas as faixas seguintes também saem às 03:30, e não às 02:30. O teste de hoje começa no dia anterior à lacuna e não pega isso. O Brasil não tem horário de verão desde 2019, então nenhuma playlist com fuso brasileiro muda.
- **Passos:**
  1. No calendário fixo com dia de 24 h, `releaseAt(cfg, p)` monta o horário de parede de cada dia: `DateTime.fromISO(cfg.startDate, { zone }).plus({ days: p - 1 }).set({ hour, minute })`, com hora e minuto tirados de `releaseTime`. Na lacuna, o Luxon empurra só aquele dia.
  2. O modo presente e o dia curto **não** mudam (somam a partir do instante do ouvinte ou em milissegundos).
  3. A hora repetida no fim do horário de verão (01:30 duas vezes) continua com a mesma escolha do Luxon (o primeiro deslocamento); um teste fixa isso.
  4. 04: uma frase sobre a lacuna.
- **Aceite:**
  - `calendar.test.ts`: o cenário do achado (dia 1 às 03:30, dias 2 a 5 às 02:30); início no dia antes da lacuna (o teste de hoje, sem mudança).
  - Uma propriedade com fast-check (fusos `America/New_York`, `Europe/Lisbon`, `Australia/Sydney`, `America/Sao_Paulo`, `UTC`; datas de 2026 a 2030; horas inteiras e meias): para todo dia que **não** cai na lacuna, a função nova dá o mesmo instante que a antiga, que fica copiada no teste só para comparar.
  - Mutação pega: voltar a somar a partir de `firstReleaseAt`.
- **Estimativa:** 2 h.

**🎯 M8 concluído: os bugs da revisão de 2026-11-02 estão corrigidos e a documentação conta o que o código faz.** Total estimado: ~33 h de 🤖 e ~30 min de 🧑 (o teclado do celular na T103).

## M9 · Contas e convites (pedido da pessoa, 2026-11-05)

O pedido da pessoa tem prioridade sobre o resto. O **plano inteiro** do M9 (decisões, modelo de dados, API, telas, código de referência, testes e as tarefas) está em [12 · Contas, publicação e convites](12-contas-e-convites.md); este arquivo só lista a ordem. **Leia o documento 12 inteiro uma vez antes da T113.** O que muda as regras do projeto (a ausência de contas da [ADR 0003](../adr/0003-so-links-zero-cadastro.md) e as regras 5 e 6 do [AGENTS.md](../../AGENTS.md)) é resolvido na T113, na [ADR 0005](../adr/0005-contas-opcionais-e-convites.md). As escolhas provisórias vão para a R-26 de [REVISOES.md](REVISOES.md).

**Cuidado:** o M9 mexe na página do ouvinte (o portão) e na chave do editor. Uma playlist com audiência `link` e sem conta tem de se comportar exatamente como hoje, e nenhum teste atual pode ser apagado ou afrouxado. **Domínio:** escolha o endereço definitivo antes da T134 (os endereços de retorno do Google e do Facebook e os links dos e-mails ficam presos a ele).

| Tarefa | O que é | Quem |
|---|---|---|
| [T113](12-contas-e-convites.md#t113--documentos-adr-0005-agents-e-escopo) | Documentos: ADR 0005, AGENTS e escopo | 🤖 |
| [T114](12-contas-e-convites.md#t114--schema-e-migration-0008) | Schema e migration 0008 | 🤖 |
| [T115](12-contas-e-convites.md#t115--núcleo-coreauth) | Núcleo: `core/auth` | 🤖 |
| [T116](12-contas-e-convites.md#t116--senha-sessão-e-repositórios-de-conta) | Senha, sessão e repositórios de conta | 🤖 |
| [T117](12-contas-e-convites.md#t117--e-mail-transporte-modelos-e-dicionários) | E-mail: transporte, modelos e dicionários | 🤖 |
| [T118](12-contas-e-convites.md#t118--sessão-nas-páginas-e-no-cabeçalho) | Sessão nas páginas e no cabeçalho | 🤖 |
| [T119](12-contas-e-convites.md#t119--cadastro-verificação-login-e-nova-senha-servidor) | Cadastro, verificação, login e nova senha (servidor) | 🤖 |
| [T120](12-contas-e-convites.md#t120--telas-de-entrar-criar-conta-verificar-e-nova-senha) | Telas de entrar, criar conta, verificar e nova senha | 🤖 |
| [T121](12-contas-e-convites.md#t121--entrar-com-google-e-o-provedor-falso) | Entrar com Google (e o provedor falso) | 🤖 |
| [T122](12-contas-e-convites.md#t122--entrar-com-facebook) | Entrar com Facebook | 🤖 |
| [T123](12-contas-e-convites.md#t123--a-página-conta) | A página Conta | 🤖 |
| [T124](12-contas-e-convites.md#t124--dono-da-playlist-a-chave-de-edição) | Dono da playlist: a chave de edição | 🤖 |
| [T125](12-contas-e-convites.md#t125--minhas-playlists-na-conta) | Minhas playlists na conta | 🤖 |
| [T126](12-contas-e-convites.md#t126--despublicar-pausar-e-publicar-de-novo) | Despublicar (pausar) e publicar de novo | 🤖 |
| [T127](12-contas-e-convites.md#t127--audiência-só-convidados-e-o-portão-do-ouvinte) | Audiência "só convidados" e o portão do ouvinte | 🤖 |
| [T128](12-contas-e-convites.md#t128--convites-gerar-resgatar-revogar-e-reabrir-servidor-e-a-página-c) | Convites: gerar, resgatar, revogar e reabrir (servidor e a página `/c`) | 🤖 |
| [T129](12-contas-e-convites.md#t129--convites-no-editor) | Convites no editor | 🤖 |
| [T130](12-contas-e-convites.md#t130--recebidas-anexar-à-conta-e-listar) | Recebidas: anexar à conta e listar | 🤖 |
| [T131](12-contas-e-convites.md#t131--modo-presente-e-avisos-com-convite) | Modo presente e avisos com convite | 🤖 |
| [T132](12-contas-e-convites.md#t132--privacidade-documentos-e-checklist) | Privacidade, documentos e checklist | 🤖 |
| [T133](12-contas-e-convites.md#t133--e2e-completo-e-revisão-de-segurança-do-m9) | E2E completo e revisão de segurança do M9 | 🤖 |
| [T134](12-contas-e-convites.md#t134--chaves-smtp-e-teste-em-aparelhos-reais) | Chaves, SMTP e teste em aparelhos reais | 🧑 |

Cada uma segue a definição de pronto do topo deste arquivo, mais `pnpm test:int` verde e `pnpm prettier --check src e2e` limpo (12 · seção 13). Uma tarefa por vez, na ordem da tabela.

### Depois do M9, a pedido da pessoa (2026-11-07)

As respostas da Parte 1 de [TAREFAS-PARA-VOCE.md](../TAREFAS-PARA-VOCE.md) (D-023, D-027, D-028 e D-029, todas pela opção que eu recomendava) viraram quatro tarefas pequenas, na ordem da tabela. Valem as regras do M9 (a definição de pronto, `pnpm test:int` e o Prettier em `src` e `e2e`).

| Tarefa | O que é | Quem |
|---|---|---|
| T135 | **R-27 (D-023, opção c):** cadastrar de novo um e-mail ainda não verificado **não troca** a senha nem o nome; a senha guardada é apagada se a digitada for outra | 🤖 |
| T136 | **D-027, opção b:** o endereço de uma playlist "só para convidados" nasce sem o título (`playlist-xxxxxxxx`) | 🤖 |
| T137 | **D-028, opção b:** abrir um segundo convite da mesma playlist num aparelho que já tem acesso não gasta o convite novo | 🤖 |
| T138 | **D-029, opção b:** o resgate do convite adota o ouvinte do cookie do aparelho, se o convite ainda não tem ouvinte | 🤖 |
| T139 | **D-032, itens 1 a 3 do revisor de convites:** o resgate de convites da mesma playlist passa por uma trava consultiva por playlist, e `findClaimedFor*` ordena por `claimed_at, id` | 🤖 |
| T140 | **D-032, revisor anti-spoiler, item 1:** um teste E2E que lê a rota do bilhete em 8 instantes da janela de revelação (até 1 ms antes da liberação) e exige que a ordem nunca seja a certa | 🤖 |
| T141 | **Cabeçalhos de segurança (check de 2026-11-08):** `X-Frame-Options: SAMEORIGIN` e uma CSP só com `frame-ancestors`, `base-uri` e `object-src` no site todo | 🤖 |
| T142 | **Código de convite só a partir de N playlists (pedido da pessoa):** `CREATOR_INVITE_FREE_PLAYLISTS` (padrão 0 = como antes). Com o código definido, ele só é pedido quando a instância já tem N playlists, contando rascunhos e removidas; `/nova` decide a cada pedido, e o botão mostra o campo se o servidor recusar | 🤖 |
| T143 | **Página de não encontrado:** `src/app/not-found.tsx` com cabeçalho, rodapé, três línguas e o botão de volta (texto fixo, nada de playlist); `/conta` sem sessão e sem forma de entrar já responde 404 | 🤖 |
| T144 | **Duplicar depois das playlists grátis (achado da revisão da T142):** com `CREATOR_INVITE_FREE_PLAYLISTS` > 0, duplicar pede o código quando ele é pedido para criar; com 0, vale a R-18 como antes. O editor mostra o campo do código quando o servidor pede | 🤖 |
| T145 | **Next 16.4.3 → 16.4.6 (e `eslint-config-next`):** fecha quatro avisos moderados do Next (vazamento entre root params, cache entre root params, SVG no otimizador de imagem e cookie HttpOnly em rota Edge). Sem dependência nova | 🤖 |

- **T135.** Arquivos: `src/server/services/accounts.ts` (ramo `!created` de `signup`), `accounts.int.test.ts`, `accounts-races.int.test.ts`, `src/i18n/*` (`auth.signup.sentHint`), 05 e 12 (7.3, 8.1). Aceite: o cadastro antecipado (quem cadastra o e-mail da vítima antes dela) e o caminho inverso (logo depois dela) não dão a conta a ninguém; a mesma senha digitada duas vezes continua valendo; o tempo é o mesmo nos três casos. Mutação: voltar a trocar a senha, e não apagar a guardada, derrubam testes.
- **T136.** Arquivos: `src/server/services/editor.ts` (`publish`), `editor.int.test.ts` (ou `editor-audience.int.test.ts`), 12 e 05. Aceite: publicar com audiência `invite` dá `playlist-xxxxxxxx`; com `link`, o slug de hoje; mudar a audiência **depois** de publicar não muda o endereço (limite documentado).
- **T137.** Arquivos: `src/server/services/invites.ts` (`claimInvite`), o teste de integração dos convites, 05 e 12. Aceite: quem já tem acesso à playlist (pela conta ou por um cookie de convite dela) e abre outro convite recebe `ok` sem gastar o novo, que continua pendente; quem não tem acesso gasta como hoje.
- **T138.** Arquivos: `src/server/services/invites.ts` e a rota `POST /api/c/:code/claim` (e a página `/c`, se também resgatar), `listener-invite.int.test.ts`, 05 e 12. Aceite: playlist no modo presente, convite sem ouvinte, aparelho com o cookie `sereno_l_<slug>`: o resgate grava `invites.listenerId`; em outro aparelho, a mesma conta vê o mesmo dia. Nunca adota o ouvinte de outra playlist, nem rouba o de um convite que já tem ouvinte.
