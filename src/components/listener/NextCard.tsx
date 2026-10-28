import type { TFunction } from "@/i18n";
import type { ListenerTrack } from "@/server/views/listener";
import { Icon } from "../icons/Icon";
import { cssVars, stackGap } from "../shared/css";
import { formatCountdown } from "../shared/countdown-format";
import { isTomorrowLabel, type ListenerFormat } from "./format";

type Upcoming = Exclude<ListenerTrack, { phase: "released" }>;

/**
 * O bilhete em revelação, estático: as palavras na ordem recebida e a contagem calculada com a hora
 * do servidor. A T32 troca o `<p class="scramble">` pelo `ScrambleNote` (que anima e se atualiza).
 */
function StaticNote({
  reveal,
  t,
}: {
  reveal: NonNullable<Extract<Upcoming, { phase: "revealing" }>["reveal"]>;
  t: TFunction;
}) {
  const percent = Math.round(reveal.progress * 100);
  return (
    <>
      <p className="scramble" aria-hidden="true">
        {reveal.tokens.map((token, i) => (
          <span
            key={token.id}
            data-id={token.id}
            className={`scramble__word${token.settled ? " is-settled" : ""}`}
            style={cssVars({ "--drift-delay": `${-((i * 7) % 60) / 10}s` })}
          >
            <span>{token.t}</span>
          </span>
        ))}
      </p>
      <p className="visually-hidden" aria-live="polite">
        {t("listener.noteProgress", { pct: percent })}
      </p>
      <div className="meter" style={cssVars({ "--value": `${percent}%` })}>
        <div className="meter__bar"></div>
      </div>
    </>
  );
}

/**
 * A próxima faixa. Recebe só `locked` ou `revealing`, que não trazem título, artista, capa nem
 * link: a capa é um cadeado e o resto é a contagem e, se houver, o bilhete embaralhado.
 */
export function NextCard({
  track,
  creatorName,
  t,
  fmt,
}: {
  track: Upcoming;
  creatorName: string | null;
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
          <p className="countdown">{formatCountdown(fmt.msUntil(track.releaseAt), t)}</p>
        </div>
      </div>

      {track.phase === "locked" ? <p className="text-s muted">{t("listener.noteSoon")}</p> : null}
      {reveal ? (
        <>
          {creatorName ? (
            <p className="text-s muted">{t("listener.noteRevealing", { name: creatorName })}</p>
          ) : null}
          <StaticNote reveal={reveal} t={t} />
        </>
      ) : null}
    </section>
  );
}
