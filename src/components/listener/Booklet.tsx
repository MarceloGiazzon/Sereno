import type { TFunction } from "@/i18n";
import type { ListenerEpilogue, ListenerTrack, PublicPlaylist } from "@/server/views/listener";
import { AppFooter } from "../layout/AppFooter";
import { AppHeader, type HeaderAccount } from "../layout/AppHeader";
import { stackGap } from "../shared/css";
import { chordLines, parseChordSheet } from "./chords";
import { createListenerFormat, langLabel, type ListenerFormat } from "./format";
import { PrintButton } from "./PrintButton";

type Released = Extract<ListenerTrack, { phase: "released" }>;

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * A cifra no tom original, desenhada no servidor: no encarte não há o que transpor, e assim o
 * `chordsheetjs` nem vai ao navegador. ChordPro inválido ou sem acordes sai como texto puro.
 */
function StaticChords({ body }: { body: string }) {
  const sheet = parseChordSheet(body);
  if (!sheet) return <p className="lyrics">{body}</p>;
  return (
    <div className="chords">
      {chordLines(sheet, 0).map((line, i) =>
        line.kind === "blank" ? (
          <div key={i} className="chords__line chords__line--blank" aria-hidden="true" />
        ) : line.kind === "comment" ? (
          <p key={i} className="chords__comment">
            {line.text}
          </p>
        ) : (
          <div key={i} className="chords__line">
            {line.segments.map((segment, j) => (
              <span key={j} className="chords__pair">
                <span className="chords__chord" aria-hidden={segment.chord === "" || undefined}>
                  {segment.chord || " "}
                </span>
                <span className="chords__text">{segment.text || " "}</span>
              </span>
            ))}
          </div>
        ),
      )}
    </div>
  );
}

function ReleasedTrack({
  track,
  creatorName,
  t,
  fmt,
}: {
  track: Released;
  creatorName: string | null;
  t: TFunction;
  fmt: ListenerFormat;
}) {
  const heading = `booklet-track-${track.position}`;
  return (
    <li className="booklet__track booklet__track--released">
      <article className="stack" style={stackGap(4)} aria-labelledby={heading}>
        <header className="stack" style={stackGap(1)}>
          <p className="eyebrow">
            {t("booklet.track", { n: pad(track.position), date: fmt.date(track.releaseAt) })}
          </p>
          <h2 className="track__title" id={heading}>
            {track.title}
          </h2>
          <p className="track__artist">{track.artist}</p>
        </header>

        {track.note ? (
          <figure className="stack" style={stackGap(2)}>
            <blockquote className="note">{track.note}</blockquote>
            {creatorName ? <figcaption className="note__by">— {creatorName}</figcaption> : null}
          </figure>
        ) : null}

        {track.lyrics ? (
          <section className="stack" style={stackGap(2)}>
            <h3 className="booklet__label">
              {t("lyrics.original", { lang: langLabel(track.lyrics.lang) })}
            </h3>
            <p className="lyrics" lang={track.lyrics.lang}>
              {track.lyrics.body}
            </p>
          </section>
        ) : null}

        {track.translation ? (
          <section className="stack" style={stackGap(2)}>
            <h3 className="booklet__label">
              {t("lyrics.translation", { lang: langLabel(track.translation.lang) })}
            </h3>
            <p className="lyrics" lang={track.translation.lang}>
              {track.translation.body}
            </p>
          </section>
        ) : null}

        {track.chords ? (
          <section className="stack" style={stackGap(2)}>
            <h3 className="booklet__label">{t("lyrics.chords")}</h3>
            <StaticChords body={track.chords.body} />
          </section>
        ) : null}
      </article>
    </li>
  );
}

/**
 * O encarte (T74): as faixas que já chegaram, uma depois da outra, com bilhete, letra, tradução e
 * cifra, para ler com calma ou imprimir. Tudo sai da `ListenerView`, como na página da playlist: de
 * uma faixa que ainda não chegou só aparecem o número e o dia (nem o bilhete embaralhado entra).
 */
export function Booklet({
  playlist,
  tracks,
  epilogue,
  serverNow,
  t,
  locale,
  account,
  authEnabled,
}: HeaderAccount & {
  playlist: PublicPlaylist;
  tracks: ListenerTrack[];
  /** O epílogo (T76): o texto só depois da hora; antes, só o dia. */
  epilogue?: ListenerEpilogue;
  serverNow: string;
  t: TFunction;
  locale: string;
}) {
  const fmt = createListenerFormat(locale, playlist.timezone, serverNow);
  const released = tracks.filter((track): track is Released => track.phase === "released");

  return (
    <div data-palette={playlist.theme}>
      <AppHeader t={t} account={account} authEnabled={authEnabled} />
      <main className="page stack booklet" style={stackGap(6)}>
        <header className="stack" style={stackGap(3)}>
          <p className="eyebrow">
            {playlist.creatorName
              ? `${t("booklet.title")} · ${t("listener.by", { name: playlist.creatorName })}`
              : t("booklet.title")}
          </p>
          <h1 className="display">{playlist.title}</h1>
          {playlist.description ? <p className="muted">{playlist.description}</p> : null}
          <p className="text-s subtle">
            {t("listener.releasedOf", { n: playlist.releasedCount, total: playlist.trackCount })}
          </p>
          <div className="cluster no-print">
            {released.length > 0 ? <PrintButton label={t("booklet.print")} /> : null}
            <a className="btn btn--ghost btn--sm" href={`/p/${playlist.slug}`}>
              {t("booklet.back")}
            </a>
          </div>
        </header>

        {released.length === 0 ? <p className="muted">{t("booklet.empty")}</p> : null}

        <ol className="booklet__tracks stack" style={stackGap(8)}>
          {tracks.map((track) =>
            track.phase === "released" ? (
              <ReleasedTrack
                key={track.position}
                track={track}
                creatorName={playlist.creatorName}
                t={t}
                fmt={fmt}
              />
            ) : (
              <li key={track.position} className="booklet__track booklet__track--locked">
                <p className="text-s subtle">
                  {t("booklet.upcoming", {
                    n: pad(track.position),
                    date: fmt.weekdayDate(track.releaseAt),
                  })}
                </p>
              </li>
            ),
          )}
          {epilogue && "body" in epilogue ? (
            <li className="booklet__track booklet__track--released">
              <article className="stack" style={stackGap(2)} aria-labelledby="booklet-epilogue">
                <h2 className="track__title" id="booklet-epilogue">
                  {t("epilogue.title")}
                </h2>
                <figure className="stack" style={stackGap(2)}>
                  <blockquote className="note">{epilogue.body}</blockquote>
                  {playlist.creatorName ? (
                    <figcaption className="note__by">— {playlist.creatorName}</figcaption>
                  ) : null}
                </figure>
              </article>
            </li>
          ) : epilogue ? (
            <li className="booklet__track booklet__track--locked">
              <p className="text-s subtle">
                {t("booklet.epilogueUpcoming", { date: fmt.weekdayDate(epilogue.releaseAt) })}
              </p>
            </li>
          ) : null}
        </ol>
      </main>
      <AppFooter t={t} />
    </div>
  );
}
