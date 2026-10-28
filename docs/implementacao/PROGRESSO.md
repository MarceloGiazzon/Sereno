# Progresso

Marque `[x]` ao concluir cada tarefa e preencha a data e o commit. Notas curtas são bem-vindas: o que ficou diferente do plano e por quê.

| Marco | Status |
|---|---|
| M0 · Fundação | ⬜ |
| M1-advento | ⬜ |
| M1 · MVP | ⬜ |
| M2 · Retenção e conteúdo | ⬜ |
| M3 · Qualidade e lançamento | ⬜ |
| M4 · Extras | ⬜ |

## M0 · Fundação
- [ ] T00 Spike de abertura de links 🧑 — data: · commit: · notas: parte 🤖 feita (`spikes/links.html` criado em 2026-10-28); passos 🧑 pendentes, ver D-001
- [x] T01 Criar o projeto Next.js — data: 2026-10-28 · commit: `T01: criar o projeto Next.js` · notas: Next 16.4.3 e React 19.3.0. Do esqueleto gerado ficaram de fora `cacheComponents` e `partialPrefetching` (incompatíveis com `force-dynamic`), `next/font/google` e o `AGENTS.md` gerado. `agentRules: false` no `next.config.ts` impede o `next dev` de reescrever o `AGENTS.md`. `@types/node` na ^24. `pnpm-workspace.yaml` (aprovação de scripts de build do pnpm 10) e `pnpm-lock.yaml` entram porque o pnpm os exige. O `.gitignore` libera o `.env.example` (T03).
- [x] T02 Qualidade: ESLint, Prettier, Vitest — data: 2026-10-28 · commit: `T02: ESLint, Prettier, Vitest e pnpm verify` · notas: Vitest 5.0.5, fast-check 4.10.2, Prettier 3.9.10. `typescript-eslint` não foi instalado à parte: o preset `eslint-config-next/typescript` já o aplica. A regra de fronteira dos componentes de 02 (`"!@/server/views/*"`) bloqueava também `import type` de `views`, porque o `@/server/*` exclui o diretório inteiro; foi trocada por dois padrões (`@/server/**` com exceção para `views`, e `views` com `allowTypeImports`). Também foi adicionada a regra de `src/server` (sem React, sem `components` e sem `app`) que a tabela de 02 descreve. O `mockup/` e o `spikes/` ficam fora do lint. O Vitest imprime um aviso sobre ESM em `vitest.config.ts`; é só um aviso (o plano usa esse arquivo como está).
- [x] T03 Banco local e variáveis de ambiente — data: 2026-10-28 · commit: `T03: banco local e variáveis de ambiente` · notas: código e testes prontos e `pnpm verify` verde (21 testes). Aceite verificado em 2026-10-28 com o Docker 29.9.2: `pnpm db:up` sobe o Postgres 17.11 saudável, com os bancos `sereno` e `sereno_test`. Desvios do plano: (1) `zod` foi instalado aqui, não na T04, porque o `env.ts` já o usa; (2) strings vazias valem como não definidas (o `.env.example` traz `INTERNAL_SCHEDULER=` vazio e o schema de referência o rejeitaria, o que quebraria `cp .env.example .env`; um teste lê o `.env.example` de verdade); (3) `SERENO_FAKE_OEMBED` entra no `env.ts` (`fakeOembed`, falso em produção) porque a T23 precisa dele e as variáveis só são lidas ali; (4) `db:up` usa `--wait` para o `db:migrate` seguinte não correr antes do banco ficar saudável.
- [x] T04 Drizzle: schema e migration — data: 2026-10-28 · commit: `T04: Drizzle, schema e primeira migration` · **revisão humana recomendada** · notas: schema de 03 sem alterações de conteúdo (só o formato do Prettier). `drizzle/0000_fixed_miss_america.sql` tem 5 enums, 8 tabelas, 4 `check`, 2 índices únicos (`tracks_playlist_position_uq`, `track_texts_track_kind_uq`) e as chaves estrangeiras com `ON DELETE cascade`. `pnpm db:migrate` aplicou e é idempotente; `\dt` lista as 8 tabelas (conferido pelo `psql` do contêiner, pois não há `psql` na máquina). As restrições foram exercitadas direto no Postgres, numa transação desfeita (17 verificações): `day_length` fora de 60 a 86400, `release_time` inválido, slug e hash repetidos, faixa sem link, `position` 0 ou repetida, FK, enum, segundo texto do mesmo tipo e cascata completa. Dois ajustes: `zod`, `luxon` e `@types/luxon` já estavam instalados (T03 e T13); a migration silencia o `NOTICE` "já existe" do `postgres.js` com `onnotice` (sem isso, saía no log a cada boot com `RUN_MIGRATIONS_ON_START=1`). **Para a T20:** renumerar com um único `UPDATE position = position - 1` dá `unique_violation` quando o Postgres lê em ordem física (reproduzido com leitura sequencial); o índice único não é adiável. `renumber` precisa das duas fases de 03, como o `reorder`. **Para a T38:** `db/client.ts` chama `env()` ao ser importado, então `next build` sem `DATABASE_URL` pode falhar ao coletar os dados das rotas; o Dockerfile precisa de um valor de build.
- [ ] T05 CI no GitHub Actions — data: 2026-10-28 · commit: `T05: CI no GitHub Actions` · notas: workflow `verify` pronto (Postgres 17 como serviço, para a T20 só acrescentar o passo `test:int`) e **sem push** (ação que publica; a `main` está à frente do `origin`). **Falta**: a pessoa autorizar o `git push` e conferir que a CI fica verde; marcar `[x]` depois. Como simulação, um clone limpo do commit rodou `pnpm install --frozen-lockfile` e `pnpm verify` sem `.env`, só com as variáveis do job: saída 0, 313 testes. Acréscimos ao plano: `permissions: contents: read` no workflow (privilégio mínimo) e `esbuild` em `ignoredBuiltDependencies` no `pnpm-workspace.yaml`, que tira da CI a caixa de aviso sobre o `postinstall` ignorado (o `esbuild` funciona sem ele).

## M1-advento
- [x] T10 core/random — data: 2026-10-28 · commit: `T10: core/random` · notas: feita antes da T04 e da T05 (bloqueadas pelo Docker, D-002), com o aval da pessoa; a T10 depende só da T02. `cryptoRandom.int` agora lança `RangeError` acima de 2^32 (no código de referência, o laço nunca terminaria). Testes além da tabela de 08: rejeição do viés do módulo com `getRandomValues` falso, propriedade da permutação, `randomString`. Cobertura de `random.ts`: 100%. `src/core/.gitkeep` removido junto com `sanity.test.ts`.
- [x] T11 core/reveal/tokenize — data: 2026-10-28 · commit: `T11: core/reveal/tokenize` · notas: código de referência sem alterações. A propriedade de 08 roda com 4 geradores de texto (qualquer, unicode completo, grafemas, pontuação e espaços) × 500 casos × 4 idiomas. Verificado por mutação: apagar o tratamento da pontuação pendente derruba 7 testes. O `.replace(/\s+/g, "")` dos segmentos de pontuação nunca age com o ICU do Node 24 (ele separa pontuação de espaço); é defesa, mantida como na referência. O parâmetro `lang` precisa ser uma tag BCP 47 válida, senão `Intl.Segmenter` lança `RangeError`: validar na entrada (T22).
- [x] T12 core/reveal — data: 2026-10-28 · commit: `T12: core/reveal` · **revisão humana recomendada** · notas: código de referência sem alterações (só reformatado pelo Prettier). Além da tabela e das 6 propriedades de 08 (`numRuns: 300`), há uma verificação exaustiva para bilhetes de 2 a 5 palavras (toda ordem inicial × toda ordem de assentamento × todo `k ≤ n − 2`: nunca completo, todos os IDs, assentadas no lugar certo) e uma propriedade com janelas curtas (demo de 5 minutos). Verificado por mutação, com 2 a 6 testes derrubados em cada: sem a rotação, limite `n − 1`, ID derivado do índice e `nextChangeAt` sem a correção de ponto flutuante. 90 testes no total; `src/core` com 100% das linhas e 96% dos ramos. **Lacuna encontrada: D-003** (bilhete de uma palavra aparece inteiro na revelação); a regra fica na T24.
- [x] T13 core/calendar — data: 2026-10-28 · commit: `T13: core/calendar` · notas: código de referência igual a 04, com **uma mudança**: `isValidTimezone` agora usa `IANAZone.isValidZone` e exige começar por letra. O `setZone(...).isValid` do Luxon aceitava `"local"`, `"system"` e `"default"` (dependem da máquina que roda a instância) e `"UTC+3"` (não é IANA); medido no Node 24. A assinatura não mudou; o trecho de `isValidTimezone` em 04 ficou com a versão antiga. Todos os casos da tabela de 08 mais a propriedade (10 fusos, 2026 a 2028, intervalo entre 23 h e 25 h, 500 casos), monotonicidade, `timeline`, fronteiras de edição. Verificado por mutação (5 quebras, todas detectadas) e rodando os testes com a máquina em 5 fusos diferentes. `luxon` e `@types/luxon` instalados aqui, não na T04.
- [x] T14 core/links — data: 2026-10-28 · commit: `T14: core/links` · notas: **sem o resultado do spike (T00, D-001)**: `openTargets` usa as hipóteses do plano. Um teste compara o que ele gera com as variantes V1, V3, V5, V7, V8 e V15 de `spikes/links.html`; quando o spike mudar uma decisão, mudam juntos o código, a página e o teste. Duas mudanças no código de referência: (1) `parseStartTime` ganhou um teto de 7 dias (`MAX_START_SECONDS`, acima disso vale 0), porque `t=99999999999` passava no parse e estouraria a coluna `integer` do banco; (2) `openTargets` lança um erro claro se a faixa não tem link (no lugar de um `TypeError` pelo `!`). Os `labelKey` usados (`open.youtubeApp`, `open.ytMusicApp`, `open.browser`, `open.brave`, `open.spotifyApp`) precisam existir no pt-BR da T30. Verificado por mutação (8 quebras): duas sobreviveram a princípio (IDs do Spotify com 21 caracteres) e geraram casos novos.
- [x] T15 core/links/metadata — data: 2026-10-28 · commit: `T15: core/links/metadata` · notas: tabelas de 08 e o HTML de exemplo do Spotify passam. Três correções no código de referência, todas medidas antes: (1) a regex `NOISE` é quadrática (40 mil espaços levavam 2,9 s), então `guessFromYouTube` limita título e canal a 300 caracteres (o YouTube usa até ~100); (2) `decodeEntities` decodificava duas vezes (`&amp;quot;` virava `"`) e ignorava entidades numéricas como `&#8217;`: agora é uma passada só, com numéricas e `&apos;`; (3) `readMetaTags` só casava `property` antes de `content` e aspas duplas: agora lê os atributos de cada `<meta>` em qualquer ordem, com aspas simples, e um `>` dentro do conteúdo não encerra a tag. Assinaturas inalteradas. `index.ts` de `core/links` passou a reexportar o `metadata` (arquivo fora da lista da tarefa, que a T23 vai usar). Conferido por mutação (7 quebras, todas detectadas). Se `guessFromYouTube` sobrar só o ruído (`"(Official Video)"`), o título volta vazio: quem chama (T23) decide o que fazer.
- [x] T16 core/ics, slug e limits — data: 2026-10-28 · commit: `T16: core/ics, slug e limits` · notas: casos de 08 para o `.ics`; `slugify("Doze Canções p/ Dezembro!")` dá `doze-cancoes-p-dezembro` e o sufixo de `makeSlug` só usa o alfabeto sem `l`, `o`, `0` e `1`. **Correção de segurança no `escapeText` de referência**: ele só convertia `\r?\n`, então um `\r` solto (e NEL, U+2028 e U+2029) passava cru, e `uid` e `url` entravam sem tratamento. O título da playlist vem de quem cria e vai para o calendário de cada ouvinte, então um parser tolerante poderia ler propriedades injetadas (outro `VALARM`, `ATTENDEE`). Agora todo quebra-linha vira `\n`, os caracteres de controle (menos TAB) saem e `uid`/`url` são limpos. Uma propriedade com 500 casos prova que o número de linhas do arquivo (6 + 14 por evento + 1) não depende do texto recebido. `core/limits.ts` usa as constantes `MAX_PLAYLIST_TITLE`, `MAX_DESCRIPTION`, `MAX_CREATOR_NAME`, `MAX_TRACKS`, `MAX_NOTE`, `MAX_TRACK_TITLE`, `MAX_TRACK_ARTIST`, `MAX_TRACK_TEXT` e `MAX_URL`. `core/links/parse.ts` (da T14) passou a importar `MAX_URL` em vez do `500` fixo, para haver uma fonte só. Conferido por mutação (9 quebras, todas detectadas). 313 testes; `src/core` com 100% das linhas e 97,6% dos ramos.
- [ ] T20 Repositórios e integração — data: · commit:
- [ ] T21 Tokens e limite por IP — data: · commit:
- [ ] T24 View do ouvinte — data: · commit:
- [ ] T26 API do ouvinte — data: · commit:
- [ ] T39 Seed por JSON — data: · commit:
- [ ] T30 Estilos, layout, ícones, i18n — data: · commit:
- [ ] T31 Página do ouvinte (estática) — data: · commit:
- [ ] T32 ScrambleNote — data: · commit:
- [ ] T33 OpenButtons e companhia — data: · commit:
- [ ] T36 Metadados, OG e manifest — data: · commit:
- [ ] T38 Deploy — data: · commit:

## M1 · MVP
- [ ] T23 Serviço de links — data: · commit:
- [ ] T22 Serviço do editor — data: · commit:
- [ ] T25 API do editor — data: · commit:
- [ ] T27 Endurecimento — data: · commit:
- [ ] T34 Página inicial — data: · commit:
- [ ] T35 Editor — data: · commit:

## M2 · Retenção e conteúdo
- [ ] T40 .ics — data: · commit:
- [ ] T41 Modo presente — data: · commit:
- [ ] T42 Push — data: · commit:
- [ ] T43 Letra e tradução — data: · commit:
- [ ] T44 Denúncia e moderação — data: · commit:
- [ ] T45 Revalidação de links — data: · commit:
- [ ] T46 Prévia do criador — data: · commit:

## M3 · Qualidade e lançamento
- [ ] T50 i18n es/en — data: · commit:
- [ ] T51 Acessibilidade — data: · commit: · checklist:
- [ ] T52 E2E — data: · commit:
- [ ] T53 Desempenho — data: · commit:
- [ ] T54 Documentação e demo — data: · commit:
- [ ] T55 Revisão de segurança — data: · commit: · evidências:

## M4 · Extras
- [ ] T60 Cifras — data: · commit:
- [ ] T61 Reordenar arrastando — data: · commit:
