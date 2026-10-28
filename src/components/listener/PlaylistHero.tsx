import type { TFunction } from "@/i18n";
import type { PublicPlaylist } from "@/server/views/listener";
import { cssVars, stackGap } from "../shared/css";

/** Cabeçalho da playlist: quem enviou, título, descrição e o progresso. O que se vê é só o `PublicPlaylist`. */
export function PlaylistHero({ playlist, t }: { playlist: PublicPlaylist; t: TFunction }) {
  const { trackCount, releasedCount } = playlist;
  const percent = trackCount > 0 ? Math.round((releasedCount / trackCount) * 1000) / 10 : 0;

  return (
    <section className="stack" style={stackGap(3)} aria-labelledby="playlist-title">
      {playlist.creatorName ? (
        <p className="eyebrow">{t("listener.by", { name: playlist.creatorName })}</p>
      ) : null}
      <h1 className="display" id="playlist-title">
        {playlist.title}
      </h1>
      {playlist.description ? <p className="muted">{playlist.description}</p> : null}
      <div
        className="meter"
        role="progressbar"
        aria-label={t("listener.progress")}
        aria-valuemin={0}
        aria-valuemax={trackCount}
        aria-valuenow={releasedCount}
        style={cssVars({ "--value": `${percent}%` })}
      >
        <div className="meter__bar"></div>
      </div>
    </section>
  );
}
