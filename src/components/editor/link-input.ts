import { parseMusicLink, type ParsedLink } from "@/core/links";
import type { MessageKey } from "@/i18n";

export type Platform = "youtube" | "spotify";

export type Recognition = {
  state: "" | "ok" | "error";
  /** O texto a mostrar embaixo do campo (`null` se não há o que dizer). */
  key: MessageKey | null;
  link: ParsedLink | null;
};

/**
 * O que a tela diz de um link colado, sem rede. Com `want`, o campo é de uma plataforma só (o link
 * alternativo, ou a troca de um link): o da outra plataforma é recusado com a explicação.
 */
export function recognizeLink(text: string, want?: Platform): Recognition {
  if (text.trim() === "") return { state: "", key: null, link: null };
  const link = parseMusicLink(text);
  if (!link) return { state: "error", key: "editor.linkUnknown", link: null };
  if (want && link.platform !== want) {
    return {
      state: "error",
      key: want === "spotify" ? "editor.linkNeedSpotify" : "editor.linkNeedYoutube",
      link,
    };
  }
  const key: MessageKey =
    link.platform === "youtube"
      ? link.music
        ? "editor.linkOk.ytMusic"
        : "editor.linkOk.youtube"
      : link.id === null
        ? "editor.linkOk.spotifyShort"
        : "editor.linkOk.spotify";
  return { state: "ok", key, link };
}

/**
 * Ao ganhar o outro link, a faixa só mantém o que a pessoa escreveu se o pedido levar título e artista:
 * com os dois, o servidor não busca nada e não sobrescreve (05, "PATCH …/tracks"). Faltando um deles, o
 * servidor preenche com o que o link traz; por isso `null` (mandar só o link).
 */
export function textToKeep(
  title: string,
  artist: string,
): { title: string; artist: string } | null {
  return title.trim() !== "" && artist.trim() !== "" ? { title, artist } : null;
}
