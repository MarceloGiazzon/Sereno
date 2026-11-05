import type { Metadata } from "next";
import type { TFunction } from "@/i18n";
import type { SharePreview } from "@/server/services/listener";
import type { PublicPlaylist } from "@/server/views/listener";
import { keepCovered } from "./og-glyphs";

// O que aparece quando o link é compartilhado (meta tags e imagem OG). Só o `PublicPlaylist` entra
// aqui: título, descrição e quem criou, nunca uma faixa, nem as já liberadas (07, item 10).

/** Endereço do feed Atom de uma playlist (T75). Nunca leva o token do ouvinte. */
export const feedPath = (slug: string) => `/p/${slug}/feed.xml`;

/** Metadados de `/p/<slug>`. Playlists são não listadas: nada aqui vai para buscadores. */
export function shareMetadata(result: SharePreview, t: TFunction): Metadata {
  const base: Metadata = { robots: { index: false } };
  if (result.kind === "not-found") return base;
  if (result.kind === "gone") return { ...base, title: t("listener.gone") };
  // Pausada: nada da playlist nas meta tags, nem o título (a mensagem é a mesma da página).
  if (result.kind === "paused") return { ...base, title: t("listener.paused") };
  // Só para convidados: sempre genérico, também para quem tem acesso (12 · 7.1, item 3).
  if (result.kind === "invite-only" || result.kind === "forbidden") {
    return { ...base, title: t("listener.privateMeta") };
  }

  const { title, description: own } = result.playlist;
  const description = own ?? t("app.tagline");
  // No modo presente o leitor de feed não tem o cookie de quem começou: o feed sairia sempre vazio,
  // então a página não o anuncia.
  const feed =
    result.playlist.calendarMode === "fixed"
      ? {
          alternates: {
            types: {
              "application/atom+xml": [
                { url: feedPath(result.playlist.slug), title: t("feed.linkTitle", { title }) },
              ],
            },
          },
        }
      : {};
  return {
    ...base,
    ...feed,
    title,
    description,
    openGraph: { type: "website", siteName: t("app.name"), title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

/**
 * O que a imagem de compartilhamento pode saber da playlist. Só uma página pública inteira tem `playlist`; qualquer
 * outro resultado (removida, pausada, só para convidados, inexistente) deixa a imagem só com a marca, nem o título sai.
 * `null` diz isso a `ogCardText`.
 */
export function playlistForCard(result: SharePreview): PublicPlaylist | null {
  return "playlist" in result ? result.playlist : null;
}

export interface OgCardText {
  brand: string;
  title: string;
  byline: string | null;
  tagline: string;
}

export interface OgCoverage {
  serif: ReadonlySet<number>;
  sans: ReadonlySet<number>;
}

/**
 * Os textos da imagem, já sem o que as fontes não desenham (ver `og-glyphs.ts`). `null` é a playlist
 * removida: a imagem fica só com a marca.
 */
export function ogCardText(
  playlist: PublicPlaylist | null,
  t: TFunction,
  fonts: OgCoverage,
): OgCardText {
  const brand = t("app.brand");
  const tagline = keepCovered(t("app.tagline"), fonts.sans);
  if (!playlist) return { brand, title: t("app.name"), byline: null, tagline };

  const creator = playlist.creatorName ? keepCovered(playlist.creatorName, fonts.sans) : "";
  return {
    brand,
    title: keepCovered(playlist.title, fonts.serif) || t("app.name"),
    byline: creator ? t("listener.by", { name: creator }) : null,
    tagline,
  };
}

const COLORS = {
  bg: "#f7f6f2",
  ink: "#1d1c21",
  ink2: "#56535d",
  accent: "#2f6f8f",
  soft: "#e2edf2",
};

/** Títulos longos (até 80 caracteres) descem de tamanho para caber em até três linhas. */
function titleSize(title: string): number {
  if (title.length <= 24) return 88;
  if (title.length <= 48) return 72;
  return 58;
}

/** A imagem de 1200×630. O Satori só entende `display: flex`, por isso todo `div` com filhos o declara. */
export function OgCard({ text }: { text: OgCardText }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "72px 88px",
        background: COLORS.bg,
        color: COLORS.ink,
        fontFamily: "Sans",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 20,
          fontFamily: "Serif",
          fontSize: 36,
        }}
      >
        <div
          style={{
            width: 18,
            height: 18,
            borderRadius: 9,
            background: COLORS.accent,
            boxShadow: `0 0 0 8px ${COLORS.soft}`,
          }}
        />
        {text.brand}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
        {text.byline ? (
          <div style={{ display: "flex", fontSize: 32, color: COLORS.ink2 }}>{text.byline}</div>
        ) : null}
        <div
          style={{
            display: "block",
            fontFamily: "Serif",
            fontSize: titleSize(text.title),
            lineHeight: 1.15,
            lineClamp: 3,
          }}
        >
          {text.title}
        </div>
      </div>
      <div style={{ display: "flex", fontSize: 32, color: COLORS.accent }}>{text.tagline}</div>
    </div>
  );
}
