const NOISE =
  /\s*[([](?:official\s*(?:music\s*)?(?:video|audio|visualizer|lyric\s*video)|lyrics?(?:\s*video)?|v[ií]deo\s*oficial|videoclipe\s*oficial|clipe\s*oficial|[aá]udio\s*oficial|hd|4k|remaster(?:ed)?(?:\s*\d{4})?)[^)\]]*[)\]]/gi;

/**
 * Título e canal do YouTube têm até ~100 caracteres. O limite protege as expressões
 * regulares (quadráticas em textos enormes) de uma resposta de rede fora do normal.
 */
const MAX_INPUT = 300;

export interface GuessedMeta {
  title: string;
  artist: string;
}

/** Ex.: "Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)", canal "Rick Astley". */
export function guessFromYouTube(rawTitle: string, channel: string): GuessedMeta {
  const clean = rawTitle
    .slice(0, MAX_INPUT)
    .replace(NOISE, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  const m = clean.match(/^(.+?)\s+[-–—|]\s+(.+)$/);
  if (m) return { artist: m[1]!.trim(), title: m[2]!.trim() };
  const artist = channel
    .slice(0, MAX_INPUT)
    .replace(/\s*-\s*Topic$/i, "")
    .replace(/VEVO$/i, "")
    .trim();
  return { artist, title: clean };
}

/** og:description da página da faixa no Spotify: "Artista · Álbum · Song · 1987". */
export function parseSpotifyOgDescription(desc: string | null | undefined): {
  artist?: string;
  album?: string;
} {
  if (!desc) return {};
  const parts = desc
    .split("·")
    .map((p) => p.trim())
    .filter(Boolean);
  return { artist: parts[0], album: parts[1] };
}

/** Lê <meta property|name="X" content="Y"> de um HTML (só as tags que nos interessam). */
export function readMetaTags(html: string, names: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  // Uma tag <meta> inteira; um ">" dentro de aspas não a encerra.
  for (const tag of html.matchAll(/<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
    const attrs = readAttributes(tag[0]);
    const key = attrs.property ?? attrs.name;
    const content = attrs.content;
    if (key !== undefined && content !== undefined && names.includes(key) && !(key in out)) {
      out[key] = decodeEntities(content);
    }
  }
  return out;
}

/** Atributos com aspas duplas ou simples, em qualquer ordem. Os nomes saem em minúsculas. */
function readAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const m of tag.matchAll(/([^\s"'<>/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    attrs[m[1]!.toLowerCase()] ??= m[2] ?? m[3] ?? "";
  }
  return attrs;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  quot: '"',
  apos: "'",
  lt: "<",
  gt: ">",
};

/** Decodifica em uma só passada: "&amp;quot;" vira "&quot;" (e não `"`). */
function decodeEntities(s: string): string {
  return s.replace(
    /&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(amp|quot|apos|lt|gt));/gi,
    (match, dec?: string, hex?: string, name?: string) => {
      if (name) return NAMED_ENTITIES[name.toLowerCase()]!;
      const code = dec !== undefined ? Number(dec) : parseInt(hex!, 16);
      const isValid = code >= 1 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
      return isValid ? String.fromCodePoint(code) : match;
    },
  );
}
