// O feed Atom 1.0 da playlist (RFC 4287), escrito à mão. Puro: recebe a view, os endereços e o
// `now`, e devolve o texto. Só as faixas `released` viram entrada; das outras, nada sai, nem um
// "em breve" (07-seguranca-anti-spoiler.md, regra 1).

import { spotifyUrl, youtubeUrl } from "../links/parse";

/** Só o que o feed lê da playlist. A `PublicPlaylist` da `ListenerView` cabe aqui. */
export interface FeedPlaylist {
  slug: string;
  title: string;
  description: string | null;
  creatorName: string | null;
}

/** A faixa como vem da `ListenerView`: de uma que ainda não chegou o feed só enxerga a fase. */
export type FeedTrack =
  | {
      position: number;
      phase: "released";
      releaseAt: string;
      title: string;
      artist: string;
      note: string | null;
      links: {
        youtube?: { id: string; start: number; music: boolean };
        spotify?: { id: string };
      };
    }
  | { position: number; phase: "locked" | "revealing"; releaseAt: string };

/** O epílogo (T76): o texto só vem depois da hora; antes, só o horário. */
export type FeedEpilogue = { releaseAt: string } | { releaseAt: string; body: string };

export interface FeedView {
  playlist: FeedPlaylist;
  tracks: FeedTrack[];
  epilogue?: FeedEpilogue;
}

export interface FeedUrls {
  /** O próprio feed (`rel="self"`). */
  feed: string;
  /** A página da playlist. */
  page: string;
}

export interface FeedLabels {
  /** Quem assina quando a playlist não tem nome de quem criou (o Atom exige um autor). */
  author: string;
  /** O título de uma entrada, por exemplo "Faixa 03 · Título — Artista". */
  entryTitle: (n: string, title: string, artist: string) => string;
  /** Texto do link de cada plataforma no corpo da entrada. */
  youtube: string;
  spotify: string;
  /** O título da entrada do epílogo. */
  epilogue: string;
}

type Released = Extract<FeedTrack, { phase: "released" }>;

/** Um caractere que o XML 1.0 aceita (§2.2): TAB, LF, CR e o resto fora dos controles e surrogates. */
function allowed(c: number): boolean {
  return (
    c === 0x09 ||
    c === 0x0a ||
    c === 0x0d ||
    (c >= 0x20 && c <= 0xd7ff) ||
    (c >= 0xe000 && c <= 0xfffd) ||
    c >= 0x10000
  );
}

/**
 * Escapa texto para dentro de um elemento ou atributo. Tira o que o XML não aceita (um leitor
 * recusaria o feed inteiro) e o DEL; `>` também vira entidade, então `]]>` nunca aparece cru.
 */
export function escapeXml(s: string): string {
  let out = "";
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (!allowed(c) || c === 0x7f) continue;
    if (ch === "&") out += "&amp;";
    else if (ch === "<") out += "&lt;";
    else if (ch === ">") out += "&gt;";
    else if (ch === '"') out += "&quot;";
    else if (ch === "'") out += "&apos;";
    else out += ch;
  }
  return out;
}

/** Instante RFC 3339, sempre em UTC. Data inválida lança erro em vez de gerar um feed inválido. */
function stamp(iso: string): string {
  return new Date(iso).toISOString().replace(/\.\d{3}Z$/, "Z");
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Os links da faixa, YouTube primeiro, com o texto de cada um. */
function linksOf(track: Released, labels: FeedLabels): { href: string; label: string }[] {
  const { youtube, spotify } = track.links;
  const out: { href: string; label: string }[] = [];
  if (youtube) {
    out.push({ href: youtubeUrl(youtube.id, youtube.start, youtube.music), label: labels.youtube });
  }
  if (spotify) out.push({ href: spotifyUrl(spotify.id), label: labels.spotify });
  return out;
}

/**
 * O corpo da entrada em HTML (`type="html"`): o bilhete em parágrafos e os links. O texto de quem
 * cria é escapado aqui como HTML e de novo, no feed, como XML: o leitor desfaz o XML e mostra o HTML,
 * que nunca traz marcação de quem cria.
 */
function entryHtml(track: Released, labels: FeedLabels): string {
  const paragraphs = (track.note ?? "")
    .split(/\r\n|[\r\n]/)
    .filter((line) => line.trim() !== "")
    .map((line) => `<p>${escapeXml(line)}</p>`);
  const links = linksOf(track, labels).map(
    (link) => `<a href="${escapeXml(link.href)}">${escapeXml(link.label)}</a>`,
  );
  if (links.length > 0) paragraphs.push(`<p>${links.join(" · ")}</p>`);
  return paragraphs.join("");
}

function entry(track: Released, playlist: FeedPlaylist, urls: FeedUrls, labels: FeedLabels) {
  const title = labels.entryTitle(pad(track.position), track.title, track.artist);
  const lines = [
    "  <entry>",
    `    <id>urn:sereno:${escapeXml(playlist.slug)}:${track.position}</id>`,
    `    <title>${escapeXml(title)}</title>`,
    `    <updated>${stamp(track.releaseAt)}</updated>`,
    `    <published>${stamp(track.releaseAt)}</published>`,
    `    <link rel="alternate" type="text/html" href="${escapeXml(urls.page)}"/>`,
    ...linksOf(track, labels).map(
      (link) => `    <link rel="related" href="${escapeXml(link.href)}"/>`,
    ),
  ];
  const html = entryHtml(track, labels);
  if (html) lines.push(`    <content type="html">${escapeXml(html)}</content>`);
  lines.push("  </entry>");
  return lines.join("\n");
}

/** A entrada do epílogo, só depois da hora: o bilhete, sem música e sem link de plataforma. */
function epilogueEntry(
  epilogue: Extract<FeedEpilogue, { body: string }>,
  playlist: FeedPlaylist,
  urls: FeedUrls,
  labels: FeedLabels,
) {
  const html = epilogue.body
    .split(/\r\n|[\r\n]/)
    .filter((line) => line.trim() !== "")
    .map((line) => `<p>${escapeXml(line)}</p>`)
    .join("");
  return [
    "  <entry>",
    `    <id>urn:sereno:${escapeXml(playlist.slug)}:epilogo</id>`,
    `    <title>${escapeXml(labels.epilogue)}</title>`,
    `    <updated>${stamp(epilogue.releaseAt)}</updated>`,
    `    <published>${stamp(epilogue.releaseAt)}</published>`,
    `    <link rel="alternate" type="text/html" href="${escapeXml(urls.page)}"/>`,
    `    <content type="html">${escapeXml(html)}</content>`,
    "  </entry>",
  ].join("\n");
}

/**
 * O feed: o cabeçalho da playlist e uma entrada por faixa liberada, da mais nova para a mais antiga,
 * com o epílogo no topo depois que ele chega. `updated` é a liberação mais recente; sem nenhuma, é o `now`.
 */
export function buildAtom(view: FeedView, urls: FeedUrls, now: Date, labels: FeedLabels): string {
  const { playlist } = view;
  const released = view.tracks
    .filter((track): track is Released => track.phase === "released")
    .sort((a, b) => b.position - a.position);
  const epilogue = view.epilogue && "body" in view.epilogue ? view.epilogue : null;
  const instants = [
    ...released.map((track) => track.releaseAt),
    ...(epilogue ? [epilogue.releaseAt] : []),
  ];
  const updated = instants.length
    ? stamp(instants.reduce((last, at) => (at > last ? at : last)))
    : stamp(now.toISOString());

  const lines = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    `  <id>urn:sereno:${escapeXml(playlist.slug)}</id>`,
    `  <title>${escapeXml(playlist.title)}</title>`,
  ];
  if (playlist.description) lines.push(`  <subtitle>${escapeXml(playlist.description)}</subtitle>`);
  lines.push(
    `  <updated>${updated}</updated>`,
    `  <author><name>${escapeXml(playlist.creatorName || labels.author)}</name></author>`,
    `  <link rel="self" type="application/atom+xml" href="${escapeXml(urls.feed)}"/>`,
    `  <link rel="alternate" type="text/html" href="${escapeXml(urls.page)}"/>`,
    "  <generator>Sereno</generator>",
    ...(epilogue ? [epilogueEntry(epilogue, playlist, urls, labels)] : []),
    ...released.map((track) => entry(track, playlist, urls, labels)),
    "</feed>",
  );
  return `${lines.join("\n")}\n`;
}

/**
 * Por quantos segundos o feed pode ficar guardado: até a próxima liberação (de faixa ou do epílogo),
 * entre 60 s e 1 h. Sem próxima (a playlist terminou, ou o modo presente sem início), 1 h.
 */
export function feedMaxAge(view: Pick<FeedView, "tracks" | "epilogue">, now: Date): number {
  const pending = [
    ...view.tracks.filter((track) => track.phase !== "released").map((track) => track.releaseAt),
    ...(view.epilogue && !("body" in view.epilogue) ? [view.epilogue.releaseAt] : []),
  ];
  const next = pending
    .map((at) => new Date(at).getTime())
    .filter((ms) => ms > now.getTime())
    .sort((a, b) => a - b)[0];
  if (next === undefined) return 3600;
  return Math.min(3600, Math.max(60, Math.ceil((next - now.getTime()) / 1000)));
}
