# 08 · Testes

## Pirâmide

| Camada | Ferramenta | Onde | Roda em |
|---|---|---|---|
| Unitário (núcleo) | Vitest + fast-check | `src/core/**/*.test.ts` | `pnpm test` e na CI |
| Unitário (servidor, sem banco) | Vitest | `src/server/**/*.test.ts` | `pnpm test` e na CI |
| Integração (com banco) | Vitest + Postgres de teste | `src/server/**/*.int.test.ts` | `pnpm test:int` e na CI (serviço Postgres) |
| E2E | Playwright (Chromium, viewport 390×844) | `e2e/*.spec.ts` | `pnpm test:e2e` e na CI |
| Manual | Aparelhos reais | [11-spike-links.md](11-spike-links.md) e checklist abaixo | Antes de cada marco |

## Configuração

`vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["src/**/*.int.test.ts"],
    environment: "node",
    coverage: { provider: "v8", include: ["src/core/**"], thresholds: { lines: 90, branches: 85 } },
  },
});
```

`vitest.int.config.ts`: igual, com `include: ["src/**/*.int.test.ts"]`, `fileParallelism: false` e `setupFiles: ["src/server/test/setup-db.ts"]`. Esse setup:
1. usa `DATABASE_URL_TEST` (padrão `postgres://sereno:sereno@127.0.0.1:5432/sereno_test`);
2. roda as migrations uma vez;
3. antes de cada teste, faz `TRUNCATE playlists, instance_settings RESTART IDENTITY CASCADE`.

Scripts:

```json
"test": "vitest run",
"test:watch": "vitest",
"test:int": "vitest run -c vitest.int.config.ts",
"test:e2e": "playwright test",
"verify": "pnpm lint && pnpm typecheck && pnpm test",
"lint": "eslint .",
"typecheck": "tsc --noEmit"
```

---

## Casos obrigatórios: núcleo

### `random.test.ts`

| Caso | Esperado |
|---|---|
| `cryptoRandom.int(1)` × 100 | sempre 0 |
| `cryptoRandom.int(6)` × 6000 | cada valor entre 800 e 1200 vezes |
| `cryptoRandom.int(0)` | lança `RangeError` |
| `shuffledIndices(10, seededRandom(1))` | é uma permutação de 0..9 |
| `seededRandom(42)` duas vezes | mesma sequência |

### `tokenize.test.ts`

| Entrada | Saída |
|---|---|
| `"Olá, mundo!"` | `["Olá,", "mundo!"]` |
| `"“Aspas” no início"` | `["“Aspas”", "no", "início"]` |
| `"linha um\n\nlinha dois"` | `["linha", "um", "linha", "dois"]` |
| `"  espaços   extras  "` | `["espaços", "extras"]` |
| `""` | `[]` |
| `"...!"` | `["...!"]` |
| `"guarda-chuva e pré-estreia"` | sem perder caracteres: `tokens.join("")` igual ao texto sem espaços. O segmentador pode separar no hífen; o que importa é não perder nada. |
| `"日本語のテキストです"` (lang `ja`) | `length >= 2` |

**Propriedade:** para qualquer string `s`, `tokenize(s).join("")` é igual a `s` sem espaços em branco (`s.replace(/\s+/g, "")`).

### `reveal.test.ts`

| Caso | Esperado |
|---|---|
| `settledCount(10, 0)` | 0 |
| `settledCount(10, 0.5)` | `floor(8 × 0.5^1.35)` = 3 (a curva vai até n − 3, D-021) |
| `settledCount(10, 0.999999)` | 7 (limite n − 3) |
| `settledCount(10, 1)` | 10 |
| `settledCount(1, 0.9)` | 0 |
| `settledCount(2, 0.9)` | 0 |
| `nextChangeAt(10, 10, …)` | `null` |
| `nextChangeAt(10, 7, rs, rel)` | `rel` |
| `prepareNote("a b c d e", seededRandom(1))` | `initialOrder` não é a identidade; `tokenIds` com 5 valores distintos de 8 caracteres |
| `revealPayload` com `now = releaseAt` | todas `settled: true`, na ordem original; `nextChangeAt: null` |
| `revealPayload` com `now = revealStart` | `settled: 0`; ordem = `initialOrder` |

**Propriedades** (fast-check: texto com 2 a 80 palavras, semente qualquer, `p` em `[0, 1)`):
1. `revealTokens` devolve **todos** os IDs, cada um uma vez.
2. Toda palavra `settled: true` está na sua posição final.
3. A sequência de índices exibida **não** é a identidade (o texto nunca está completo antes de `p = 1`).
4. `settledCount` é monotônico: `p1 <= p2` implica `k1 <= k2`.
5. Para `k = settledCount(n, p)` e `next = nextChangeAt(n, k, rs, rel)`: `next > now` e `settledCount(n, progress(next)) > k`, ou `next === rel`.
6. Os IDs não são derivados do índice: para a mesma nota com sementes diferentes, os IDs mudam.

### `calendar.test.ts`

| Caso | Esperado |
|---|---|
| fixo, `America/Sao_Paulo`, 2026-12-01 08:00, posição 1 | `2026-12-01T11:00:00.000Z` |
| mesmo, posição 5 | `2026-12-05T11:00:00.000Z` |
| fixo, `America/Montevideo`, 2026-12-01 20:30, posição 2 | `2026-12-02T23:30:00.000Z` |
| fixo, `Europe/Lisbon`, 2026-10-24 08:00, posição 1 → 2 | `2026-10-24T07:00:00Z` → `2026-10-25T08:00:00Z` (25 h: fim do horário de verão) |
| fixo, `America/New_York`, 2027-03-14 02:30 (hora inexistente), posição 1 | instante válido, `2027-03-14T07:30:00.000Z` |
| presente, início `2026-12-03T15:20:00Z`, `America/Sao_Paulo`, posição 1 e 2 | `2026-12-03T15:20:00Z`; `2026-12-04T15:20:00Z` |
| `dayLengthSeconds = 300`, fixo, posição 3 | primeira + 600 s |
| `revealStartAt` com dia de 24 h | `releaseAt − 24 h` |
| `revealStartAt` com dia de 300 s | `releaseAt − 300 s` |
| `phaseAt(revealStart − 1 ms)` | `locked` |
| `phaseAt(revealStart)` | `revealing` |
| `phaseAt(releaseAt − 1 ms)` | `revealing` |
| `phaseAt(releaseAt)` | `released` |
| `per_listener` sem início | lança erro |
| `releaseAt(cfg, 0)` | lança `RangeError` |
| `calendarEditable("draft", …)` | `true` |
| publicada, fixa, primeira faixa já liberada | `false` |
| publicada, presente, 0 ouvintes | `true`; 1 ouvinte → `false` |
| `maxReachedPosition` presente, ouvintes com início em t e t+2 dias, agora = t+3 dias | 4 |
| `isValidTimezone("America/Sao_Paulo")` / `("Marte/Base")` | `true` / `false` |

**Propriedade:** para qualquer fuso de uma lista de 10 fusos reais e qualquer data de 2026 a 2028, `releaseAt(p + 1) − releaseAt(p)` fica entre 23 h e 25 h.

### `links.test.ts`

| Entrada | `parseMusicLink` |
|---|---|
| `https://www.youtube.com/watch?v=dQw4w9WgXcQ` | youtube, `dQw4w9WgXcQ`, start 0, music false |
| `https://youtu.be/dQw4w9WgXcQ?si=abc&t=42` | youtube, start 42 |
| `youtu.be/dQw4w9WgXcQ` (sem esquema) | youtube |
| `https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s` | start 90 |
| `https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RD` | music true |
| `https://www.youtube.com/shorts/dQw4w9WgXcQ` | youtube |
| `https://www.youtube.com/live/dQw4w9WgXcQ` | youtube |
| `https://www.youtube.com/watch?v=curto` | `null` |
| `https://www.youtube.com/playlist?list=PL123` | `null` |
| `https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=x` | spotify, `4uLU6hMCjMI75M1A2tKUQC` |
| `https://open.spotify.com/intl-pt/track/4uLU6hMCjMI75M1A2tKUQC` | spotify |
| `spotify:track:4uLU6hMCjMI75M1A2tKUQC` | spotify |
| `https://open.spotify.com/album/4uLU6hMCjMI75M1A2tKUQC` | `null` |
| `https://spotify.link/AbCdEf` | spotify, `needsResolve: true` |
| `https://vimeo.com/123` | `null` |
| `javascript:alert(1)` | `null` |
| `""` ou 600 caracteres | `null` |

| `openTargets` | Esperado |
|---|---|
| YouTube, android | 1º: `intent://www.youtube.com/watch?v=…#Intent;scheme=https;package=com.google.android.youtube;S.browser_fallback_url=…;end`; 2º: `https://www.youtube.com/watch?v=…`; 3º: Brave (`package=com.brave.browser`) |
| YouTube, android, `inBrave` | sem botão Brave |
| YouTube, ios | 1º: `youtube://www.youtube.com/watch?v=…`; sem Brave |
| YouTube Music, ios | 1º: `https://music.youtube.com/watch?v=…`; 2º (navegador): `https://www.youtube.com/watch?v=…` |
| YouTube, desktop | 1º e 2º: `https://www.youtube.com/watch?v=…` |
| só Spotify | 1 botão `spotify-app` primário; `copyUrl` = `https://open.spotify.com/track/…` |
| YouTube + Spotify | Spotify não é primário |
| YouTube com start 42 | todos os links têm `t=42` |

| `guessFromYouTube` | Esperado |
|---|---|
| `"Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)"`, `"Rick Astley"` | artist `Rick Astley`, title `Never Gonna Give You Up` |
| `"Garota de Ipanema"`, `"Tom Jobim - Topic"` | artist `Tom Jobim`, title `Garota de Ipanema` |
| `"Artista – Música [Videoclipe Oficial]"`, `"x"` | artist `Artista`, title `Música` |
| `"Só o título"`, `"CanalVEVO"` | artist `Canal`, title `Só o título` |

| `parseSpotifyOgDescription` | Esperado |
|---|---|
| `"Rick Astley · Whenever You Need Somebody · Song · 1987"` | artist `Rick Astley`, album `Whenever You Need Somebody` |
| `null` | `{}` |

### `ics.test.ts`

| Caso | Esperado |
|---|---|
| 3 eventos | 3 `BEGIN:VEVENT`, 3 `BEGIN:VALARM` |
| Linhas | separadas por `\r\n`; termina com `\r\n` |
| Cada linha | no máximo 75 bytes UTF-8 |
| `escapeText("a,b;c\\d\ne")` | `a\,b\;c\\d\ne` (com `\n` literal) |
| Título com acentos e 200 caracteres | dobrado; ao desdobrar (remover `\r\n `), volta ao original escapado |
| `DTSTART` de `2026-12-01T11:00:00Z` | `DTSTART:20261201T110000Z` |

---

## Casos obrigatórios: servidor

- **`views/listener.test.ts`:** ver [07](07-seguranca-anti-spoiler.md#testes-obrigatórios-de-vazamento).
- **`security/tokens.test.ts`:** o token tem 24 caracteres base62; `hashToken` é determinístico e tem 64 hex; dois tokens seguidos são diferentes.
- **`clock.test.ts`:** com `SERENO_TEST_CLOCK=1` e `NODE_ENV=test`, o cabeçalho é respeitado; com `NODE_ENV=production`, é ignorado.
- **`services/links.test.ts`:** com `fetch` falso (`vi.stubGlobal("fetch", …)`), cobre o oEmbed com sucesso, o 404 (`LINK_UNREACHABLE`), o *timeout*, o `spotify.link` com redirecionamento e as meta tags do Spotify ausentes.
- **`rate-limit.test.ts`:** a 11ª criação na mesma hora é bloqueada; depois de 1 h (relógio falso), volta a liberar.

## Casos obrigatórios: integração (`*.int.test.ts`)

| Serviço | Casos |
|---|---|
| `editor.createPlaylist` | Cria um rascunho; com `CREATOR_INVITE_CODE`, código errado dá 403 |
| `editor.addTrack` | Posições 1, 2, 3; a 61ª dá `LIMIT`; o link alternativo da mesma plataforma dá 422 |
| `editor.updateTrack` | `note` gera `track_notes` com permutação válida; `note: ""` apaga; faixa liberada recusa a mudança de link, mas aceita a letra |
| `editor.reorder` | Troca a ordem das editáveis; IDs faltando dão 400; mantém as liberadas no topo |
| `editor.deleteTrack` | Renumera |
| `editor.publish` | Gera o slug definitivo; idempotente |
| `editor.updatePlaylist` | Campos de calendário travados depois da 1ª liberação |
| `listener.getPage` | Rascunho dá 404; removida dá 410; modo presente sem cookie dá `needs-start` |
| `listener.start` | Cria o ouvinte; o segundo pedido com o mesmo cookie não duplica |
| `push.notifyReleases` | Com `web-push` falso: envia uma vez por faixa nova; um 410 remove a inscrição |

## E2E (Playwright)

`playwright.config.ts`:
- `webServer: { command: "pnpm build && pnpm start", env: { SERENO_TEST_CLOCK: "1", NODE_ENV: "test", ALLOW_SHORT_DAYS: "1", DATABASE_URL: <test> } }`;
- `use: { baseURL: "http://127.0.0.1:3000", viewport: { width: 390, height: 844 } }`.

Use `extraHTTPHeaders: { "x-sereno-now": iso }` no contexto para controlar o tempo.

| Spec | Cenário |
|---|---|
| `create-and-publish.spec.ts` | Criar → preencher título → colar o link de YouTube (oEmbed falso, via rota de teste ou servidor intermediário; alternativa: semear direto pelo serviço) → bilhete → publicar → abrir o link público |
| `listener-day.spec.ts` | Relógio no meio do dia 2: o cartão "Hoje" mostra a faixa 2; o "Amanhã" mostra a contagem; a lista tem 2 liberadas |
| `reveal.spec.ts` | Relógio 12 h antes da faixa 3: o bilhete tem `.scramble__word` e algumas `.is-settled`; avançar o relógio para depois da liberação e recarregar mostra o texto completo |
| `anti-spoiler.spec.ts` | Ver [07](07-seguranca-anti-spoiler.md#e2e-e2eanti-spoilerspects) |
| `per-listener.spec.ts` | Sem cookie, mostra "Começar"; ao clicar, aparece a faixa 1; com o relógio + 1 dia, aparece a faixa 2 |
| `listener-fold.spec.ts` | A dobra a 390×844 com toque e UA de iPhone: no dia 2 fixo e no presente já começado o botão de abrir termina antes de 844 px, os lembretes vêm depois da faixa do dia e a descrição só está em "Sobre esta playlist"; no dia 1 ela fica no cabeçalho; o cartão do iOS some com "Agora não" e isso persiste ao recarregar |
| `mobile.spec.ts` | A guarda do celular (T93): 12 telas a 390×844 com toque (`pointer: coarse` conferido antes), no claro e no escuro, e cinco delas em es e en. Sem rolagem lateral, campos visíveis com fonte ≥ 16 px e alvos visíveis ≥ 44×44 (exceção automática só para link dentro de frase; as demais ficam em `ALLOW`, em `mobile-audit.ts`, máximo 3 e cada uma com motivo). Anexa capturas ao relatório, sem compará-las |
| `open-buttons.spec.ts` | Com o user agent do Android, o 1º botão tem `href` começando com `intent://`; com o do iPhone, `youtube://`; o "Copiar link" copia (permissão de clipboard concedida) |
| `ics.spec.ts` | `.ics` com `Content-Type` correto e N eventos futuros |
| `a11y.spec.ts` | Opcional: `@axe-core/playwright`, sem violações sérias. **Só se a dependência for aprovada** em `DUVIDAS.md`. |

Para não depender da rede nos E2E, o serviço de links aceita uma variável `SERENO_FAKE_OEMBED=1` (somente fora de produção). Com ela, devolve metadados fixos a partir do ID: `{ title: "Faixa <id>", artist: "Artista <id>", coverUrl: null }`.

## Checklist manual (antes de M1, M2 e M3)

- [ ] Android Chrome: os botões abrem o app do YouTube, o navegador e o Spotify como esperado
- [ ] Android Brave: o YouTube continua tocando com a tela bloqueada (com a opção ativada)
- [ ] iPhone Safari: o app do YouTube e o Spotify abrem; o "Copiar link" funciona
- [ ] iPhone Brave: o "Copiar link" e o passo a passo funcionam
- [ ] Link aberto de dentro do WhatsApp e do Instagram: aviso correto
- [ ] Prévia do link no WhatsApp: título da playlist e imagem, **sem** a faixa
- [ ] Temas claro e escuro legíveis
- [ ] Bilhete em revelação: deixar a aba aberta por 30 minutos e ver uma palavra deslizar
- [ ] `.ics` importado no Google Agenda e no Calendário do iPhone, com o alarme no horário
