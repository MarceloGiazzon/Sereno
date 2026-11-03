import type { TFunction } from "@/i18n";
import type { ListenerTrack } from "@/server/views/listener";
import { stackGap } from "../shared/css";
import { CoverImage, coverFallback } from "./CoverImage";
import { langLabel, type ListenerFormat } from "./format";
import { LyricsTabs } from "./LyricsTabs";
import { OpenButtons } from "./OpenButtons";
import { buildOpenLabels } from "./open-state";
import type { ReplyLabels } from "./reply-state";
import { ReplyForm } from "./ReplyForm";

type Released = Extract<ListenerTrack, { phase: "released" }>;

/**
 * A faixa liberada mais recente: capa, título, o bilhete como foi escrito, como abrir a música e
 * a letra. Tudo o que vai para os componentes cliente é da própria faixa liberada.
 */
export function TodayCard({
  slug,
  track,
  creatorName,
  today,
  t,
  fmt,
  reply,
}: {
  slug: string;
  track: Released;
  creatorName: string | null;
  /** "Hoje" (a faixa chegou há menos de um dia) ou "Última faixa". */
  today: boolean;
  /** Os textos de "Responder ao bilhete", só quando as respostas estão abertas (T78). */
  reply?: ReplyLabels;
  t: TFunction;
  fmt: ListenerFormat;
}) {
  const label = t(today ? "listener.today" : "listener.latest", { n: track.position });
  const cover = coverFallback(track.title, track.artist);

  return (
    <section className="card stack" style={stackGap(5)} aria-labelledby="today-title">
      <div className="section-head">
        <p className="eyebrow">{label}</p>
        <span className="badge badge--accent">
          <span className="badge__dot"></span>
          {t("listener.releasedAt", { time: fmt.time(track.releaseAt) })}
        </span>
      </div>

      <div className="track">
        <CoverImage url={track.coverUrl} {...cover} />
        <div>
          <h2 className="track__title" id="today-title">
            {track.title}
          </h2>
          <p className="track__artist">{track.artist}</p>
        </div>
      </div>

      {track.note ? (
        <figure className="stack" style={stackGap(2)}>
          <blockquote className="note">{track.note}</blockquote>
          {creatorName ? <figcaption className="note__by">— {creatorName}</figcaption> : null}
        </figure>
      ) : null}

      {track.note && reply ? (
        <ReplyForm
          key={`reply-${track.position}`}
          slug={slug}
          position={track.position}
          labels={reply}
        />
      ) : null}

      {/* `key` por faixa: quando a próxima chega, o estado desta (banner, aba escolhida) não passa
          para ela. */}
      <OpenButtons
        key={`open-${track.position}`}
        slug={slug}
        position={track.position}
        links={track.links}
        labels={buildOpenLabels(t)}
      />

      <LyricsTabs
        key={`lyrics-${track.position}`}
        lyrics={track.lyrics}
        translation={track.translation}
        chords={track.chords}
        labels={{
          list: t("lyrics.label"),
          original: t("lyrics.original", { lang: langLabel(track.lyrics?.lang ?? "") }),
          translation: t("lyrics.translation", { lang: langLabel(track.translation?.lang ?? "") }),
          chords: t("lyrics.chords"),
          chordsView: {
            transpose: t("chords.transpose"),
            down: t("chords.down"),
            up: t("chords.up"),
            reset: t("chords.reset"),
            original: t("chords.original"),
            shifted: t("chords.shifted", { n: "{n}" }),
            shiftedOne: t("chords.shiftedOne", { n: "{n}" }),
          },
        }}
      />
    </section>
  );
}
