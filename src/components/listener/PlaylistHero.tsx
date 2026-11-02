import type { TFunction } from "@/i18n";
import type { PublicPlaylist } from "@/server/views/listener";
import { Icon } from "../icons/Icon";
import { cssVars, stackGap } from "../shared/css";
import { NotifyButton } from "./NotifyButton";

/**
 * Cabeçalho da playlist: quem enviou, título, descrição e o progresso. O que se vê é só o
 * `PublicPlaylist`. Com `reminders`, oferece os dois lembretes de uma faixa que ainda não chegou: o
 * `.ics` com um alarme por faixa e o aviso por push.
 */
export function PlaylistHero({
  playlist,
  t,
  reminders = false,
}: {
  playlist: PublicPlaylist;
  t: TFunction;
  reminders?: boolean;
}) {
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
      {reminders ? (
        <div className="cluster" style={cssVars({ "--cluster-gap": "var(--space-3)" })}>
          <a
            className="btn btn--sm"
            href={`/p/${playlist.slug}/calendario.ics`}
            download={`sereno-${playlist.slug}.ics`}
          >
            <Icon name="calendar" />
            {t("listener.calendar")}
          </a>
          <NotifyButton
            slug={playlist.slug}
            labels={{
              notify: t("listener.notify"),
              on: t("listener.notifyOn"),
              off: t("listener.notifyOff"),
              turningOn: t("listener.notifyTurningOn"),
              turningOff: t("listener.notifyTurningOff"),
              denied: t("listener.notifyDenied"),
              error: t("listener.notifyError"),
              ios: t("listener.notifyIos"),
            }}
          />
          <span className="text-xs subtle">{t("listener.calendarHint")}</span>
        </div>
      ) : null}
    </section>
  );
}
