import { z } from "zod";
import {
  guessFromYouTube,
  parseMusicLink,
  parseSpotifyOgDescription,
  readMetaTags,
  spotifyUrl,
  youtubeUrl,
  type ParsedLink,
} from "../../core/links";
import { MAX_TRACK_ARTIST, MAX_TRACK_TITLE, MAX_URL } from "../../core/limits";
import { env } from "../env";
import { linkUnreachable, linkUnsupported } from "../http/errors";

// Interpreta o link colado no editor e busca título, artista e capa (05, "Serviço de links").
// Toda chamada de rede sai daqui, só para hosts fixos e com tempo limite: o servidor nunca busca
// uma URL que veio do usuário (SSRF).

export interface ResolvedLink {
  platform: "youtube" | "spotify";
  id: string;
  start: number;
  music: boolean;
  canonicalUrl: string;
  title: string;
  artist: string;
  coverUrl: string | null;
}

export const TIMEOUT_MS = 5000;
/** Saltos de redirecionamento seguidos num `spotify.link`. */
export const MAX_SHORT_LINK_HOPS = 3;
const ALLOWED_HOSTS = new Set(["www.youtube.com", "open.spotify.com", "spotify.link"]);
const BOT_USER_AGENT = "Mozilla/5.0 (compatible; SerenoBot/1.0)";

/** O único `fetch` do serviço. Um host fora da lista é erro de programação, não do usuário. */
async function request(url: string, init: RequestInit): Promise<Response> {
  const target = new URL(url);
  if (target.protocol !== "https:" || !ALLOWED_HOSTS.has(target.hostname)) {
    throw new Error(`host fora da lista do serviço de links: ${target.host}`);
  }
  return fetch(target, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
}

export async function resolveLink(input: string): Promise<ResolvedLink> {
  let parsed = parseMusicLink(input);
  if (parsed?.platform === "spotify" && parsed.id === null) {
    parsed = await followShortLink(parsed.shortUrl);
  }
  if (!parsed || parsed.id === null) {
    throw linkUnsupported("Cole o link de uma faixa do YouTube ou do Spotify.");
  }

  if (parsed.platform === "youtube") {
    const { id, start, music } = parsed;
    const meta = env().fakeOembed ? fakeMeta(id) : await youtubeMeta(id);
    return {
      platform: "youtube",
      id,
      start,
      music,
      canonicalUrl: youtubeUrl(id, start, music),
      ...meta,
    };
  }
  const { id } = parsed;
  const meta = env().fakeOembed ? fakeMeta(id) : await spotifyMeta(id);
  return { platform: "spotify", id, start: 0, music: false, canonicalUrl: spotifyUrl(id), ...meta };
}

export type LinkAvailability = "ok" | "broken" | "unreachable";

/**
 * O link ainda abre? É a mesma consulta oEmbed de `resolveLink`, sem ler o corpo. 401, 403 e 404 são
 * a resposta do serviço para vídeo privado, removido ou que não pode ser incorporado (`broken`);
 * rede fora do ar, tempo esgotado ou erro do serviço não provam nada (`unreachable`).
 */
export async function checkLinkAvailability(
  platform: "youtube" | "spotify",
  id: string,
): Promise<LinkAvailability> {
  if (env().fakeOembed) return "ok";
  const url =
    platform === "youtube"
      ? `https://www.youtube.com/oembed?url=${encodeURIComponent(youtubeUrl(id))}&format=json`
      : `https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyUrl(id))}`;
  try {
    const response = await request(url, { redirect: "error" });
    void response.body?.cancel().catch(() => {}); // só o status interessa; solta a conexão sem esperar
    if (response.ok) return "ok";
    return [401, 403, 404].includes(response.status) ? "broken" : "unreachable";
  } catch {
    return "unreachable";
  }
}

/** `spotify.link/…` redireciona para `open.spotify.com/track/…`. Só o `Location` é lido. */
async function followShortLink(shortUrl: string): Promise<ParsedLink | null> {
  let current = shortUrl;
  for (let hop = 0; hop < MAX_SHORT_LINK_HOPS; hop++) {
    let response: Response;
    try {
      response = await request(current, { redirect: "manual" });
    } catch {
      throw linkUnreachable("O Spotify não respondeu. Tente de novo em instantes.");
    }
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) {
      throw linkUnreachable("Este link curto do Spotify não abriu. Cole o link da faixa.");
    }
    const next = parseMusicLink(URL.parse(location, current)?.toString() ?? "");
    if (next?.platform !== "spotify") return null;
    if (next.id !== null) return next;
    current = next.shortUrl;
  }
  return null;
}

const youtubeOembed = z.object({
  title: z.string(),
  author_name: z.string(),
  thumbnail_url: z.string().optional(),
});
const spotifyOembed = z.object({ title: z.string(), thumbnail_url: z.string().optional() });

type Meta = Pick<ResolvedLink, "title" | "artist" | "coverUrl">;

async function youtubeMeta(id: string): Promise<Meta> {
  const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(youtubeUrl(id))}&format=json`;
  const data = await oembed(
    url,
    youtubeOembed,
    "YouTube",
    "Este vídeo é privado, foi removido ou não pode ser incorporado.",
  );
  const guess = guessFromYouTube(data.title, data.author_name);
  return { ...cleanMeta(guess.title, guess.artist), coverUrl: cover(data.thumbnail_url) };
}

async function spotifyMeta(id: string): Promise<Meta> {
  const url = `https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyUrl(id))}`;
  const [data, artist] = await Promise.all([
    oembed(url, spotifyOembed, "Spotify", "Esta faixa não foi encontrada no Spotify."),
    env().SPOTIFY_OG_METADATA ? spotifyArtist(id) : Promise.resolve(""),
  ]);
  return { ...cleanMeta(data.title, artist), coverUrl: cover(data.thumbnail_url) };
}

async function oembed<T>(
  url: string,
  schema: z.ZodType<T>,
  service: string,
  missing: string,
): Promise<T> {
  let response: Response;
  try {
    response = await request(url, { redirect: "error" });
  } catch {
    throw linkUnreachable(`O ${service} não respondeu. Tente de novo em instantes.`);
  }
  if ([401, 403, 404].includes(response.status)) throw linkUnreachable(missing);
  const data = response.ok ? schema.safeParse(await response.json().catch(() => null)) : null;
  if (!data?.success)
    throw linkUnreachable(`O ${service} não respondeu. Tente de novo em instantes.`);
  return data.data;
}

/** O oEmbed do Spotify não traz o artista; a página da faixa traz. Em falha, o criador digita. */
async function spotifyArtist(id: string): Promise<string> {
  try {
    const response = await request(spotifyUrl(id), {
      redirect: "error",
      headers: { "User-Agent": BOT_USER_AGENT },
    });
    if (!response.ok) return "";
    const tags = readMetaTags(await response.text(), [
      "og:description",
      "music:musician_description",
    ]);
    return (
      tags["music:musician_description"] ??
      parseSpotifyOgDescription(tags["og:description"]).artist ??
      ""
    );
  } catch {
    return "";
  }
}

/** Para os E2E não dependerem da rede (08). `fakeOembed` já vem desligado em produção. */
function fakeMeta(id: string): Meta {
  return { title: `Faixa ${id}`, artist: `Artista ${id}`, coverUrl: null };
}

/**
 * O texto de fora vai para o banco e para a tela: sem caracteres de controle (o Postgres recusa o
 * U+0000), com os espaços normalizados e dentro dos limites das colunas.
 */
function cleanMeta(title: string, artist: string): Pick<Meta, "title" | "artist"> {
  return { title: clean(title, MAX_TRACK_TITLE), artist: clean(artist, MAX_TRACK_ARTIST) };
}

function clean(text: string, max: number): string {
  const flat = text
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const cut = flat.slice(0, max);
  // Não deixa meio par substituto no fim (um emoji cortado ao meio) nem espaço sobrando.
  return (/[\ud800-\udbff]$/.test(cut) ? cut.slice(0, -1) : cut).trimEnd();
}

/** A capa vira `<img src>` na tela do ouvinte: só https e de tamanho razoável. */
function cover(url: string | undefined): string | null {
  if (!url || url.length > MAX_URL) return null;
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}
