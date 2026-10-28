import type { TFunction } from "@/i18n";
import type { ListenerTrack } from "@/server/views/listener";
import { Icon } from "../icons/Icon";
import { CoverImage, coverFallback } from "./CoverImage";
import type { ListenerFormat } from "./format";
import { HeardMarker } from "./HeardMarker";

/** Quantas faixas fechadas aparecem uma a uma; o resto vira "Mais N faixas". */
const SHOWN_UPCOMING = 3;

const pad = (n: number) => String(n).padStart(2, "0");

function LockedThumb() {
  return (
    <span className="cover cover--locked day__thumb" aria-hidden="true">
      <Icon name="lock" />
    </span>
  );
}

/**
 * "Todas as faixas". As liberadas mostram título e artista; as outras, só o número e o dia: a
 * lista nunca recebe nada de uma faixa fechada além de `position` e `releaseAt`.
 */
export function DayList({
  slug,
  tracks,
  todayPosition,
  t,
  fmt,
}: {
  slug: string;
  tracks: ListenerTrack[];
  /** Posição da faixa marcada "Hoje", ou null. */
  todayPosition: number | null;
  t: TFunction;
  fmt: ListenerFormat;
}) {
  const upcoming = tracks.filter((track) => track.phase !== "released");
  // Com uma só faixa sobrando, "Mais 1 faixa" ocuparia o mesmo lugar que ela: mostre a faixa.
  const collapse = upcoming.length - SHOWN_UPCOMING >= 2;
  const hidden = collapse ? upcoming.slice(SHOWN_UPCOMING) : [];
  const hiddenPositions = new Set(hidden.map((track) => track.position));
  const lastHidden = hidden.at(-1);

  const dayOf = (iso: string) =>
    fmt.isTomorrow(iso) ? t("listener.tomorrowAt", { time: fmt.time(iso) }) : fmt.weekdayDate(iso);

  return (
    <ol className="days">
      {tracks
        .filter((track) => !hiddenPositions.has(track.position))
        .map((track) => {
          if (track.phase === "released") {
            const today = track.position === todayPosition;
            return (
              <li
                key={track.position}
                className={`day${today ? " day--today" : ""}`}
                aria-current={today ? "true" : undefined}
              >
                <span className="day__n">{pad(track.position)}</span>
                <CoverImage
                  url={track.coverUrl}
                  className="day__thumb"
                  {...coverFallback(track.title, track.artist)}
                />
                <span>
                  <span className="day__title">{track.title}</span>
                  <span className="day__meta">
                    {track.artist} · {today ? t("listener.todayShort") : fmt.date(track.releaseAt)}
                  </span>
                </span>
                {today ? (
                  <span className="badge badge--accent">{t("listener.todayBadge")}</span>
                ) : (
                  <HeardMarker
                    slug={slug}
                    position={track.position}
                    labels={{ heard: t("listener.heard"), notHeard: t("listener.notHeard") }}
                  />
                )}
              </li>
            );
          }

          const title =
            track.phase === "revealing" && track.reveal
              ? t("listener.revealingTitle")
              : t("listener.trackN", { n: track.position });
          return (
            <li key={track.position} className="day day--locked">
              <span className="day__n">{pad(track.position)}</span>
              <LockedThumb />
              <span>
                <span className="day__title">{title}</span>
                <span className="day__meta">{dayOf(track.releaseAt)}</span>
              </span>
              <span className="day__status">
                <Icon name="lock" label={t("listener.locked")} />
              </span>
            </li>
          );
        })}
      {lastHidden ? (
        <li className="day day--locked">
          <span className="day__n">…</span>
          <LockedThumb />
          <span>
            <span className="day__title">{t("listener.moreTracks", { n: hidden.length })}</span>
            <span className="day__meta">
              {t("listener.until", { date: fmt.weekdayDate(lastHidden.releaseAt) })}
            </span>
          </span>
          <span className="day__status"></span>
        </li>
      ) : null}
    </ol>
  );
}
