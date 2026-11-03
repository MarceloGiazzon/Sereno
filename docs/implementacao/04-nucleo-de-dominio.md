# 04 · Núcleo de domínio (`src/core`)

Tudo aqui é **puro**: sem I/O, sem `Date.now()`, sem `process.env`, sem `Math.random()`. O tempo entra como parâmetro `now: Date` e a aleatoriedade como `RandomSource`.

O código abaixo é **referência pronta para copiar**. Ele foi escrito para passar nos testes de [08-testes.md](08-testes.md). Se você mudar uma assinatura, atualize este documento no mesmo commit.

---

## 4.1 Aleatoriedade (`src/core/random.ts`)

```ts
export interface RandomSource {
  /** Inteiro uniforme em [0, maxExclusive). */
  int(maxExclusive: number): number;
}

/** Fonte criptográfica (Node 24 e navegadores expõem globalThis.crypto). */
export const cryptoRandom: RandomSource = {
  int(maxExclusive) {
    if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) throw new RangeError("maxExclusive inválido");
    const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive; // evita viés do módulo
    const buf = new Uint32Array(1);
    let x: number;
    do {
      globalThis.crypto.getRandomValues(buf);
      x = buf[0]!;
    } while (x >= limit);
    return x % maxExclusive;
  },
};

/** Fonte determinística (mulberry32). SOMENTE para testes. */
export function seededRandom(seed: number): RandomSource {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { int: (max) => Math.floor(next() * max) };
}

/** Fisher–Yates sobre [0..n-1]. */
export function shuffledIndices(n: number, rnd: RandomSource): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = rnd.int(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

const BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function randomString(length: number, rnd: RandomSource, alphabet = BASE62): string {
  let s = "";
  for (let i = 0; i < length; i++) s += alphabet[rnd.int(alphabet.length)];
  return s;
}
```

---

## 4.2 Revelação do bilhete (`src/core/reveal/`)

### Conceitos

- `tokens[i]` é a i-ésima palavra **na ordem correta**. A posição final de `tokens[i]` é `i`.
- `initialOrder[pos]` é o índice da palavra exibida na posição `pos` **no início** da janela de revelação.
- `settleOrder` é a ordem em que as **posições** se acertam. As primeiras `k` posições dessa lista já mostram a palavra certa. **As duas primeiras são sempre a primeira e a última posição** (em ordem sorteada; D-021): maiúscula no começo e pontuação no fim são pistas, e assim nunca estão entre as soltas do fim.
- `tokenIds[i]` é um ID **opaco e aleatório** da palavra `i`. O cliente usa o ID para animar (FLIP). **Ele nunca pode ser derivado de `i`.**
- `k` é a quantidade de palavras assentadas no instante atual. **Antes da liberação, `k ≤ n − 3`** (`LOOSE_AT_END = 3`, D-021): com uma solta, ela cairia na única posição livre, que é a certa; com duas, como nunca estão certas, estariam sempre trocadas, e trocá-las de volta dava o bilhete. Com três sobram 5 ordens além da mostrada. A curva é `k = min(n − 3, floor((n − 2) · p^1.35))`: vai até n − 3, então o último passo chega mais tarde que numa curva até n.
- Se todas as palavras soltas caíssem nas posições certas, elas seriam **rotacionadas**. Mas a rotação é visível (quem compara deduz que a ordem anterior era a certa), então `prepareNote` recusa o sorteio que precisaria dela em algum passo (`needsRotation`), e ela fica só de rede de segurança.

### Modos: palavras, letras ou nada (D-003, D-019)

`mode.ts` decide, sem sorteio, como o bilhete se embaralha (`planNote`):

- **`words`:** 5 palavras ou mais (`MIN_SCRAMBLE_WORDS = 5`, desde a D-021) e pelo menos duas diferentes. Cada ficha é uma palavra.
- **`letters`:** menos de 5 palavras, com 5 caracteres ou mais (`MIN_SCRAMBLE_LETTERS = 5`) e pelo menos dois diferentes. Cada ficha é um caractere que não é espaço (pontuação e emoji contam; o acento fica junto da letra). `groups` guarda quantas letras tem cada palavra, e a tela agrupa as fichas assim; os espaços não se mexem.
- **`none`:** o resto ("Oi", "aaaa"). O bilhete só aparece inteiro na liberação, e a view manda `reveal: null`.

Peças repetidas (letras, ou palavras como em "la la na na") podem fazer um passo mostrar o texto certo por acaso, sem nenhuma ficha no índice dela. Por isso `prepareNote` confere o sorteio contra **todos** os passos antes da liberação (`showsAnswerEarly`, k de 0 a n − 3), e também contra a rotação (`needsRotation`), e sorteia de novo, até 50 vezes; se nenhum serve, o modo vira `none`. `canScramble(note)` vale também para linhas antigas: `words` com menos de 5 palavras não sai.

**O teste do atacante (D-021):** `reveal.test.ts` tem um atacante que conhece o algoritmo e só vê os payloads de cada passo; ele testa toda ordem das soltas e guarda as que explicam tudo o que viu. Antes da liberação sobram sempre ao menos 2 bilhetes possíveis; com a regra antiga (2 soltas), o mesmo atacante acerta sempre.

### `tokenize.ts`

```ts
/**
 * Divide o texto em palavras, colando a pontuação:
 * vírgula e ponto vão para a palavra anterior; aspas de abertura, para a seguinte.
 * Quebras de linha viram espaço (o texto original, com quebras, é exibido depois da liberação).
 */
export function tokenize(text: string, lang = "pt"): string[] {
  const out: string[] = [];
  let pending = "";
  let afterSpace = true;
  const segmenter = new Intl.Segmenter(lang, { granularity: "word" });
  for (const s of segmenter.segment(text)) {
    if (s.isWordLike) {
      out.push(pending + s.segment);
      pending = "";
      afterSpace = false;
    } else if (/\S/.test(s.segment)) {
      const punct = s.segment.replace(/\s+/g, "");
      if (out.length > 0 && !afterSpace) out[out.length - 1] += punct;
      else pending += punct;
      if (/\s$/.test(s.segment)) afterSpace = true;
    } else {
      afterSpace = true;
    }
  }
  if (pending) {
    if (out.length > 0) out[out.length - 1] += pending;
    else out.push(pending); // texto só de pontuação
  }
  return out;
}
```

### `prepare.ts`

```ts
import { cryptoRandom, randomString, shuffledIndices, type RandomSource } from "../random";
import { tokenize } from "./tokenize";

export interface PreparedNote {
  tokens: string[];
  initialOrder: number[];
  settleOrder: number[];
  tokenIds: string[];
}

const isIdentity = (a: number[]) => a.every((v, i) => v === i);

/** Chamar ao salvar o bilhete. O resultado vai para track_notes e NUNCA para o cliente. */
export function prepareNote(body: string, rnd: RandomSource = cryptoRandom, lang = "pt"): PreparedNote {
  const tokens = tokenize(body, lang);
  const n = tokens.length;

  let initialOrder = shuffledIndices(n, rnd);
  for (let tries = 0; n >= 2 && isIdentity(initialOrder) && tries < 20; tries++) {
    initialOrder = shuffledIndices(n, rnd);
  }
  const settleOrder = shuffledIndices(n, rnd);

  const seen = new Set<string>();
  const tokenIds = tokens.map(() => {
    let id: string;
    do id = randomString(8, rnd);
    while (seen.has(id));
    seen.add(id);
    return id;
  });

  return { tokens, initialOrder, settleOrder, tokenIds };
}
```

### `state.ts`

```ts
import type { PreparedNote } from "./prepare";

/** Curva de assentamento: as últimas palavras chegam mais perto do fim. */
export const REVEAL_EXPONENT = 1.35;

export function revealProgress(now: Date, revealStart: Date, releaseAt: Date): number {
  const total = releaseAt.getTime() - revealStart.getTime();
  if (now.getTime() >= releaseAt.getTime()) return 1;
  if (total <= 0) return 1;
  return Math.min(1, Math.max(0, (now.getTime() - revealStart.getTime()) / total));
}

/** Quantas palavras estão assentadas. Antes de p = 1, nunca passa de n − 3 (D-021). Código atual: `src/core/reveal/state.ts`. */
export function settledCount(n: number, progress: number): number {
  if (progress >= 1) return n;
  if (n < 2 || progress <= 0) return 0;
  const top = Math.max(0, n - 3);
  if (top === 0 || progress <= 0) return 0;
  return Math.min(top, Math.floor((top + 1) * Math.pow(progress, REVEAL_EXPONENT)));
}

export interface RevealToken {
  id: string;      // opaco
  t: string;       // texto da palavra
  settled: boolean;
}

/** Palavras na ordem de exibição para um dado k. */
export function revealTokens(note: PreparedNote, k: number): RevealToken[] {
  const n = note.tokens.length;
  const settled = new Set(note.settleOrder.slice(0, k));
  const freePositions: number[] = [];
  for (let pos = 0; pos < n; pos++) if (!settled.has(pos)) freePositions.push(pos);

  const loose = note.initialOrder.filter((idx) => !settled.has(idx));
  const allRight = loose.length > 1 && loose.every((idx, j) => idx === freePositions[j]);
  if (allRight) loose.push(loose.shift()!); // rotação: nenhuma solta fica no lugar

  const out: RevealToken[] = [];
  let j = 0;
  for (let pos = 0; pos < n; pos++) {
    const idx = settled.has(pos) ? pos : loose[j++]!;
    out.push({ id: note.tokenIds[idx]!, t: note.tokens[idx]!, settled: settled.has(pos) });
  }
  return out;
}

/** Próximo instante em que k aumenta, ou null se já estiver completo. */
export function nextChangeAt(n: number, k: number, revealStart: Date, releaseAt: Date): Date | null {
  if (k >= n) return null;
  if (k >= Math.max(0, n - 3)) return releaseAt; // D-021; o resto: src/core/reveal/state.ts
  const start = revealStart.getTime();
  const total = releaseAt.getTime() - start;
  const p = Math.pow((k + 1) / n, 1 / REVEAL_EXPONENT);
  let t = start + Math.ceil(p * total);
  // corrige arredondamento de ponto flutuante
  while (t < releaseAt.getTime() && settledCount(n, (t - start) / total) <= k) t += 1000;
  return new Date(Math.min(t, releaseAt.getTime()));
}

export interface RevealPayload {
  tokens: RevealToken[];
  settled: number;
  total: number;
  progress: number;          // 0..1, arredondado a 3 casas
  nextChangeAt: string | null; // ISO
}

/** Tudo o que o cliente recebe sobre um bilhete em revelação. */
export function revealPayload(note: PreparedNote, now: Date, revealStart: Date, releaseAt: Date): RevealPayload {
  const progress = revealProgress(now, revealStart, releaseAt);
  const n = note.tokens.length;
  const k = settledCount(n, progress);
  const next = nextChangeAt(n, k, revealStart, releaseAt);
  return {
    tokens: revealTokens(note, k),
    groups: note.groups, // modo letras: o tamanho de cada palavra; `null` nos outros
    settled: k,
    total: n,
    progress: Math.round(progress * 1000) / 1000,
    nextChangeAt: next ? next.toISOString() : null,
  };
}
```

`index.ts` reexporta `tokenize`, `planNote`, `prepareNote`, `canScramble`, `showsAnswerEarly`, `revealPayload`, `settledCount`, `nextChangeAt`, `revealTokens`, os mínimos e os tipos.

No modo letras, `tokens` são as letras e `PreparedNote` ganha `mode` e `groups`; o resto (ordens, IDs opacos, `k ≤ n − 3`, bordas primeiro, sorteio sem rotação) é igual.

---

## 4.3 Calendário (`src/core/calendar/calendar.ts`)

```ts
import { DateTime } from "luxon";

export const DAY_SECONDS = 86_400;

export type CalendarMode = "fixed" | "per_listener";
export type TrackPhase = "locked" | "revealing" | "released";

export interface CalendarConfig {
  startDate: string;        // "YYYY-MM-DD"
  releaseTime: string;      // "HH:mm"
  timezone: string;         // IANA
  mode: CalendarMode;
  dayLengthSeconds: number; // 86400 em produção; menor só com ALLOW_SHORT_DAYS
}

/** Instante da faixa 1. No modo presente, é o início do ouvinte. */
export function firstReleaseAt(cfg: CalendarConfig, listenerStartedAt?: Date): Date {
  if (cfg.mode === "per_listener") {
    if (!listenerStartedAt) throw new Error("per_listener exige listenerStartedAt");
    return listenerStartedAt;
  }
  const dt = DateTime.fromISO(`${cfg.startDate}T${cfg.releaseTime}`, { zone: cfg.timezone });
  if (!dt.isValid) throw new Error(`calendário inválido: ${dt.invalidReason ?? "?"}`);
  return dt.toJSDate();
}

/** Instante de liberação da faixa `position` (1-based). */
export function releaseAt(cfg: CalendarConfig, position: number, listenerStartedAt?: Date): Date {
  if (!Number.isInteger(position) || position < 1) throw new RangeError("position deve ser >= 1");
  if (cfg.mode === "fixed" && cfg.dayLengthSeconds === DAY_SECONDS) {
    // T108: o horário de parede de cada dia sai da data de início, não do instante da faixa 1. Se o dia de
    // início cai na hora que não existe (a lacuna do horário de verão), só aquele dia é empurrado
    // (02:30 vira 03:30); os seguintes voltam às 02:30. (O Brasil não tem horário de verão desde 2019.)
    const first = firstReleaseAt(cfg);
    const [hour = 0, minute = 0] = cfg.releaseTime.split(":").map(Number);
    if (position === 1) return first;
    return DateTime.fromISO(cfg.startDate, { zone: cfg.timezone })
      .plus({ days: position - 1 }).set({ hour, minute }).toJSDate();
  }
  const first = firstReleaseAt(cfg, listenerStartedAt);
  if (cfg.dayLengthSeconds !== DAY_SECONDS) {
    return new Date(first.getTime() + (position - 1) * cfg.dayLengthSeconds * 1000);
  }
  // Modo presente: soma dias no fuso da playlist a partir do instante do ouvinte.
  return DateTime.fromJSDate(first, { zone: cfg.timezone }).plus({ days: position - 1 }).toJSDate();
}

export function revealWindowMs(cfg: CalendarConfig): number {
  return Math.min(cfg.dayLengthSeconds, DAY_SECONDS) * 1000;
}

export function revealStartAt(cfg: CalendarConfig, position: number, listenerStartedAt?: Date): Date {
  return new Date(releaseAt(cfg, position, listenerStartedAt).getTime() - revealWindowMs(cfg));
}

export function phaseAt(now: Date, revealStart: Date, release: Date): TrackPhase {
  if (now.getTime() >= release.getTime()) return "released";
  if (now.getTime() >= revealStart.getTime()) return "revealing";
  return "locked";
}

export interface TimelineEntry {
  position: number;
  releaseAt: Date;
  revealStartAt: Date;
  phase: TrackPhase;
}

export function timeline(cfg: CalendarConfig, trackCount: number, now: Date, listenerStartedAt?: Date): TimelineEntry[] {
  return Array.from({ length: trackCount }, (_, i) => {
    const position = i + 1;
    const rel = releaseAt(cfg, position, listenerStartedAt);
    const rev = new Date(rel.getTime() - revealWindowMs(cfg));
    return { position, releaseAt: rel, revealStartAt: rev, phase: phaseAt(now, rev, rel) };
  });
}

/** Última posição liberada (0 se nenhuma). */
export function releasedCount(entries: TimelineEntry[]): number {
  return entries.filter((e) => e.phase === "released").length;
}

/**
 * Modo presente: a posição mais avançada já liberada para algum ouvinte.
 * Usada para travar a edição de faixas que alguém já recebeu.
 */
export function maxReachedPosition(cfg: CalendarConfig, trackCount: number, now: Date, listenerStarts: Date[]): number {
  if (cfg.mode === "fixed") return releasedCount(timeline(cfg, trackCount, now));
  let max = 0;
  for (const start of listenerStarts) max = Math.max(max, releasedCount(timeline(cfg, trackCount, now, start)));
  return max;
}

/**
 * Os campos do calendário podem mudar? (Ver regras em 01-escopo.) No calendário fixo, só enquanto
 * nenhuma revelação começou (T100): o bilhete da faixa 1 começa a se revelar uma janela antes da
 * liberação, e adiar a data com ele em revelação destravaria o bilhete (D-021).
 */
export function calendarEditable(
  status: "draft" | "published" | "removed",
  cfg: CalendarConfig, trackCount: number, now: Date, listenerCount: number,
): boolean {
  if (status === "draft") return true;
  if (cfg.mode === "per_listener") return listenerCount === 0;
  return trackCount === 0 || maxRevealStartedPosition(cfg, trackCount, now, []) === 0;
}

export function isValidTimezone(tz: string): boolean {
  return DateTime.local().setZone(tz).isValid;
}
```

---

## 4.4 Links (`src/core/links/`)

### `parse.ts`

```ts
export type ParsedLink =
  | { platform: "youtube"; id: string; start: number; music: boolean }
  | { platform: "spotify"; id: string }
  | { platform: "spotify"; id: null; needsResolve: true; shortUrl: string };

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const SP_ID = /^[A-Za-z0-9]{22}$/;
const YT_HOSTS = new Set(["youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"]);

/** "90" | "1m30s" | "1h2m3s" -> segundos. Inválido -> 0. */
export function parseStartTime(t: string | null): number {
  if (!t) return 0;
  if (/^\d+$/.test(t)) return Number(t);
  const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!m || (!m[1] && !m[2] && !m[3])) return 0;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

function toUrl(raw: string): URL | null {
  for (const candidate of [raw, `https://${raw}`]) {
    try {
      const u = new URL(candidate);
      if (u.protocol === "http:" || u.protocol === "https:") return u;
    } catch { /* tenta o próximo */ }
  }
  return null;
}

export function parseMusicLink(input: string): ParsedLink | null {
  const raw = input.trim();
  if (!raw || raw.length > 500) return null;

  const uri = raw.match(/^spotify:track:([A-Za-z0-9]{22})$/);
  if (uri) return { platform: "spotify", id: uri[1]! };

  const url = toUrl(raw);
  if (!url) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, "");

  if (host === "open.spotify.com") {
    const parts = url.pathname.split("/").filter(Boolean); // aceita /intl-pt/track/ID
    const i = parts.indexOf("track");
    const id = i >= 0 ? parts[i + 1] : undefined;
    return id && SP_ID.test(id) ? { platform: "spotify", id } : null;
  }

  if (host === "spotify.link") {
    return url.pathname.length > 1 ? { platform: "spotify", id: null, needsResolve: true, shortUrl: url.toString() } : null;
  }

  if (YT_HOSTS.has(host)) {
    let id: string | null | undefined = null;
    if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0];
    else if (url.pathname === "/watch") id = url.searchParams.get("v");
    else id = url.pathname.match(/^\/(?:live|shorts|embed)\/([^/?#]+)/)?.[1];
    if (!id || !YT_ID.test(id)) return null;
    return {
      platform: "youtube",
      id,
      music: host === "music.youtube.com",
      start: parseStartTime(url.searchParams.get("t") ?? url.searchParams.get("start")),
    };
  }

  return null;
}

export function youtubeUrl(id: string, start = 0, music = false): string {
  const base = music ? "https://music.youtube.com/watch" : "https://www.youtube.com/watch";
  return `${base}?v=${id}${start > 0 ? `&t=${start}` : ""}`;
}

export function spotifyUrl(id: string): string {
  return `https://open.spotify.com/track/${id}`;
}
```

### `targets.ts`

Os destinos abaixo são **hipóteses**. Depois do spike (T00), ajuste conforme a tabela de resultados de [11-spike-links.md](11-spike-links.md) e atualize os testes.

```ts
import { spotifyUrl, youtubeUrl } from "./parse";

export type ClientOS = "android" | "ios" | "desktop";

export interface TrackLinks {
  youtube?: { id: string; start: number; music: boolean };
  spotify?: { id: string };
}

export interface OpenTarget {
  kind: "youtube-app" | "youtube-browser" | "brave" | "spotify-app";
  href: string;
  /** Rótulo i18n. */
  labelKey: string;
  primary: boolean;
}

export interface OpenTargets {
  buttons: OpenTarget[];   // na ordem de exibição; os `primary` são, em ordem, os candidatos ao botão de destaque (a tela mostra só o primeiro)
  copyUrl: string;         // sempre presente
}

function androidIntent(httpsUrl: string, pkg: string, fallback?: string): string {
  const u = new URL(httpsUrl);
  return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=${pkg};` +
    (fallback ? `S.browser_fallback_url=${encodeURIComponent(fallback)};` : "") + "end";
}

export function openTargets(links: TrackLinks, os: ClientOS, opts: { inBrave: boolean }): OpenTargets {
  const buttons: OpenTarget[] = [];

  if (links.youtube) {
    const { id, start, music } = links.youtube;
    const web = youtubeUrl(id, start, music);
    const pkg = music ? "com.google.android.apps.youtube.music" : "com.google.android.youtube";
    const appHref =
      os === "android" ? androidIntent(web, pkg, web)
      : os === "ios" && !music ? web.replace("https://", "youtube://")
      : web;
    buttons.push({ kind: "youtube-app", href: appHref, labelKey: music ? "open.ytMusicApp" : "open.youtubeApp", primary: true });
    buttons.push({ kind: "youtube-browser", href: youtubeUrl(id, start, false), labelKey: "open.browser", primary: true });
    if (!opts.inBrave && os === "android") {
      buttons.push({
        kind: "brave",
        href: androidIntent(youtubeUrl(id, start, false), "com.brave.browser",
          "https://play.google.com/store/apps/details?id=com.brave.browser"),
        labelKey: "open.brave",
        primary: false,
      });
    }
  }

  if (links.spotify) {
    buttons.push({
      kind: "spotify-app",
      href: spotifyUrl(links.spotify.id),
      labelKey: "open.spotifyApp",
      primary: !links.youtube, // principal só se não houver YouTube
    });
  }

  const copyUrl = links.youtube
    ? youtubeUrl(links.youtube.id, links.youtube.start, false)
    : spotifyUrl(links.spotify!.id);

  return { buttons, copyUrl };
}

export function detectOS(userAgent: string, maxTouchPoints = 0, platform = ""): ClientOS {
  if (/android/i.test(userAgent)) return "android";
  if (/iPad|iPhone|iPod/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1)) return "ios";
  return "desktop";
}

export function isInAppBrowser(userAgent: string): boolean {
  return /Instagram|FBAN|FBAV|Line\/|TikTok|Snapchat/i.test(userAgent);
}
```

No iOS, o botão "Abrir no Brave" **não aparece**: não há esquema de URL confirmado. O "Copiar link" cobre esse caso. Se o spike confirmar um esquema, adicione-o aqui.

### `metadata.ts` (funções puras de interpretação; o `fetch` fica em `src/server/services/links.ts`)

```ts
const NOISE = /\s*[([](?:official\s*(?:music\s*)?(?:video|audio|visualizer|lyric\s*video)|lyrics?(?:\s*video)?|v[ií]deo\s*oficial|videoclipe\s*oficial|clipe\s*oficial|[aá]udio\s*oficial|hd|4k|remaster(?:ed)?(?:\s*\d{4})?)[^)\]]*[)\]]/gi;

export interface GuessedMeta { title: string; artist: string }

/** Ex.: "Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)", canal "Rick Astley". */
export function guessFromYouTube(rawTitle: string, channel: string): GuessedMeta {
  const clean = rawTitle.replace(NOISE, "").replace(/\s{2,}/g, " ").trim();
  const m = clean.match(/^(.+?)\s+[-–—|]\s+(.+)$/);
  if (m) return { artist: m[1]!.trim(), title: m[2]!.trim() };
  const artist = channel.replace(/\s*-\s*Topic$/i, "").replace(/VEVO$/i, "").trim();
  return { artist, title: clean };
}

/** og:description da página da faixa no Spotify: "Artista · Álbum · Song · 1987". */
export function parseSpotifyOgDescription(desc: string | null | undefined): { artist?: string; album?: string } {
  if (!desc) return {};
  const parts = desc.split("·").map((p) => p.trim()).filter(Boolean);
  return { artist: parts[0], album: parts[1] };
}

/** Lê <meta property|name="X" content="Y"> de um HTML (só as tags que nos interessam). */
export function readMetaTags(html: string, names: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /<meta\s+[^>]*?(?:property|name)="([^"]+)"[^>]*?content="([^"]*)"[^>]*>/gi;
  for (const m of html.matchAll(re)) {
    const key = m[1]!;
    if (names.includes(key) && !(key in out)) out[key] = decodeEntities(m[2]!);
  }
  return out;
}

function decodeEntities(s: string): string {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}
```

---

## 4.5 Calendário `.ics` (`src/core/ics/ics.ts`)

```ts
export interface IcsEvent {
  uid: string;       // estável: `${playlistId}-${position}@sereno`
  start: Date;
  summary: string;   // NUNCA o nome da música
  description: string;
  url: string;
}

const CRLF = "\r\n";

function utc(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); // 20261201T110000Z
}

export function escapeText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Dobra linhas em 75 octetos (RFC 5545 §3.1). */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  let out = "";
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > 75) {
      out += cur + CRLF + " ";
      cur = "";
      bytes = 1; // o espaço inicial conta
    }
    cur += ch;
    bytes += b;
  }
  return out + cur;
}

export function buildIcs(calendarName: string, events: IcsEvent[], now: Date): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Sereno//Sereno//PT",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(calendarName)}`,
  ];
  for (const e of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}`,
      `DTSTAMP:${utc(now)}`,
      `DTSTART:${utc(e.start)}`,
      "DURATION:PT15M",
      `SUMMARY:${escapeText(e.summary)}`,
      `DESCRIPTION:${escapeText(e.description)}`,
      `URL:${e.url}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeText(e.summary)}`,
      "TRIGGER:PT0S",
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join(CRLF) + CRLF;
}
```

---

## 4.6 Slug e limites

`src/core/slug.ts`:

```ts
import { randomString, type RandomSource } from "./random";

export function slugify(title: string): string {
  return title
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 40).replace(/-+$/g, "");
}

/** "doze-cancoes-para-atravessar-dezembro-k7qx9m2p". O sufixo aleatório impede adivinhar. */
export function makeSlug(title: string, rnd: RandomSource): string {
  const base = slugify(title) || "playlist";
  return `${base}-${randomString(8, rnd, "abcdefghijkmnpqrstuvwxyz23456789")}`;
}
```

O slug é gerado **na publicação**, a partir do título daquele momento. No rascunho, use `rascunho-<8 caracteres>`. Depois de publicado, o slug não muda, mesmo que o título mude.

`src/core/limits.ts`: exporte as constantes da tabela de limites de [01-escopo-e-decisoes.md](01-escopo-e-decisoes.md#limites-de-conteúdo) (`MAX_TRACKS = 60`, `MAX_NOTE = 600`, e assim por diante) e use-as **tanto nos esquemas Zod quanto nos `maxLength` da interface**.
