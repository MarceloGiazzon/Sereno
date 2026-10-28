import { MAX_URL } from "../limits";

export type ParsedLink =
  | { platform: "youtube"; id: string; start: number; music: boolean }
  | { platform: "spotify"; id: string }
  | { platform: "spotify"; id: null; needsResolve: true; shortUrl: string };

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const SP_ID = /^[A-Za-z0-9]{22}$/;
const YT_HOSTS = new Set(["youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"]);

/** Teto do início (7 dias): acima disso o valor é inválido. A coluna é `integer` no Postgres. */
export const MAX_START_SECONDS = 604_800;

/** "90" | "1m30s" | "1h2m3s" -> segundos. Inválido ou acima do teto -> 0. */
export function parseStartTime(t: string | null): number {
  if (!t) return 0;
  let seconds: number;
  if (/^\d+$/.test(t)) {
    seconds = Number(t);
  } else {
    const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    if (!m || (!m[1] && !m[2] && !m[3])) return 0;
    seconds = Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  }
  return seconds <= MAX_START_SECONDS ? seconds : 0;
}

function toUrl(raw: string): URL | null {
  for (const candidate of [raw, `https://${raw}`]) {
    try {
      const u = new URL(candidate);
      if (u.protocol === "http:" || u.protocol === "https:") return u;
    } catch {
      /* tenta o próximo */
    }
  }
  return null;
}

export function parseMusicLink(input: string): ParsedLink | null {
  const raw = input.trim();
  if (!raw || raw.length > MAX_URL) return null;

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
    return url.pathname.length > 1
      ? { platform: "spotify", id: null, needsResolve: true, shortUrl: url.toString() }
      : null;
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
