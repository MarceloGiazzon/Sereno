import type { TFunction } from "@/i18n";
import type { PublicPlaylist } from "@/server/views/listener";
import { stackGap } from "../shared/css";

/**
 * Cabeçalho da playlist: quem enviou, título e, na primeira visita (`intro`), a descrição. Depois
 * disso a descrição vai para "Sobre esta playlist", no fim da página, e a faixa do dia sobe (T83).
 * O que se vê é só o `PublicPlaylist`.
 */
export function PlaylistHero({
  playlist,
  t,
  intro = true,
}: {
  playlist: PublicPlaylist;
  t: TFunction;
  intro?: boolean;
}) {
  return (
    <section className="stack" style={stackGap(3)} aria-labelledby="playlist-title">
      {playlist.creatorName ? (
        <p className="eyebrow">{t("listener.by", { name: playlist.creatorName })}</p>
      ) : null}
      <h1 className="display" id="playlist-title">
        {playlist.title}
      </h1>
      {intro && playlist.description ? <p className="muted">{playlist.description}</p> : null}
    </section>
  );
}
