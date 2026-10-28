import type { TFunction } from "@/i18n";
import type { ListenerTrack } from "@/server/views/listener";
import { Icon } from "../icons/Icon";
import { stackGap } from "../shared/css";
import { Countdown } from "../shared/Countdown";
import { isTomorrowLabel, type ListenerFormat } from "./format";
import { ScrambleNote } from "./ScrambleNote";

type Upcoming = Exclude<ListenerTrack, { phase: "released" }>;

/**
 * A próxima faixa. Recebe só `locked` ou `revealing`, que não trazem título, artista, capa nem
 * link: a capa é um cadeado e o resto é a contagem e, se houver, o bilhete embaralhado (que se
 * atualiza sozinho: `ScrambleNote`).
 */
export function NextCard({
  slug,
  track,
  creatorName,
  serverNow,
  t,
  fmt,
}: {
  slug: string;
  track: Upcoming;
  creatorName: string | null;
  /** A hora do servidor nesta resposta (`ListenerView.serverNow`). */
  serverNow: string;
  t: TFunction;
  fmt: ListenerFormat;
}) {
  const label = t(isTomorrowLabel(fmt, track.releaseAt) ? "listener.tomorrow" : "listener.next", {
    n: track.position,
  });
  const reveal = track.phase === "revealing" ? track.reveal : null;

  return (
    <section className="card card--quiet stack" style={stackGap(4)} aria-labelledby="next-title">
      <div className="section-head">
        <p className="eyebrow" id="next-title">
          {label}
        </p>
        <span className="badge">
          <Icon name="lock" />
          {t("listener.locked")}
        </span>
      </div>

      <div className="next-head">
        <span className="cover cover--locked" aria-hidden="true">
          <Icon name="lock" />
        </span>
        <div>
          <p className="text-s subtle">{t("listener.arrivesIn")}</p>
          <Countdown
            targetIso={track.releaseAt}
            serverNowIso={serverNow}
            daysTemplate={t("listener.days", { n: "{n}" })}
          />
        </div>
      </div>

      {track.phase === "locked" ? <p className="text-s muted">{t("listener.noteSoon")}</p> : null}
      {reveal ? (
        <>
          {creatorName ? (
            <p className="text-s muted">{t("listener.noteRevealing", { name: creatorName })}</p>
          ) : null}
          <ScrambleNote
            slug={slug}
            position={track.position}
            initial={reveal}
            serverNow={serverNow}
            srTemplate={t("listener.noteProgress", { pct: "{pct}" })}
          />
        </>
      ) : null}
    </section>
  );
}
