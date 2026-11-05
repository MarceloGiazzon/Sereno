import type { TFunction } from "@/i18n";
import type { ListenerTrack, ListenerView } from "@/server/views/listener";
import { Icon } from "../icons/Icon";
import { AppFooter } from "../layout/AppFooter";
import { AppHeader, type HeaderAccount } from "../layout/AppHeader";
import { stackGap } from "../shared/css";
import { DayList } from "./DayList";
import { Epilogue } from "./Epilogue";
import { createListenerFormat, introSeen, isLatestToday } from "./format";
import { InAppNotice } from "./InAppNotice";
import { NextCard } from "./NextCard";
import { PlaylistHero } from "./PlaylistHero";
import { Reminders } from "./Reminders";
import { replyLabels } from "./reply-state";
import { reportLabels } from "./report-state";
import { ReportLink } from "./ReportLink";
import { StartButton } from "./StartButton";
import { TodayCard } from "./TodayCard";

const isReleased = (track: ListenerTrack): track is Extract<ListenerTrack, { phase: "released" }> =>
  track.phase === "released";

/**
 * A página do ouvinte inteira, a partir da `ListenerView` (06, "Estados da página"). A `page.tsx`
 * só busca os dados; a escolha do que mostrar em cada estado fica aqui, onde dá para testar. Tudo
 * o que os componentes recebem sai dessa view: nada de faixa fechada além de posição e dia.
 */
export function ListenerScreen({
  view,
  t,
  locale,
  preview = false,
  account,
  authEnabled,
}: HeaderAccount & {
  view: ListenerView;
  t: TFunction;
  locale: string;
  /**
   * A prévia do criador: a mesma página, sem o que só faz sentido para quem ouve de verdade (o
   * calendário, o aviso por push e a denúncia: a playlist pode nem estar publicada).
   */
  preview?: boolean;
}) {
  const { playlist } = view;

  if (view.kind === "needs-start") {
    return (
      <div data-palette={playlist.theme}>
        <AppHeader t={t} account={account} authEnabled={authEnabled} />
        <main className="page stack" style={stackGap(6)}>
          <PlaylistHero playlist={playlist} t={t} />
          <section className="card stack" style={stackGap(4)} aria-labelledby="start-title">
            <h2 className="section-title" id="start-title">
              {t("listener.start.title")}
            </h2>
            <p className="muted">{t("listener.start.body")}</p>
            <StartButton
              slug={playlist.slug}
              labels={{
                start: t("listener.start.cta"),
                starting: t("listener.start.starting"),
                error: t("listener.start.error"),
              }}
            />
          </section>
        </main>
        <AppFooter t={t}>
          {preview ? null : <ReportLink slug={playlist.slug} labels={reportLabels(t)} />}
        </AppFooter>
      </div>
    );
  }

  const { tracks, epilogue } = view;
  const fmt = createListenerFormat(locale, playlist.timezone, view.serverNow);
  const latestIndex = tracks.findLastIndex(isReleased);
  const latest = tracks[latestIndex];
  const next = tracks.find((track) => !isReleased(track));
  // O epílogo que ainda não chegou também é aviso e alarme (T77).
  const remindable =
    !preview &&
    (playlist.releasedCount < playlist.trackCount ||
      (epilogue !== undefined && !("body" in epilogue)));
  const seen = introSeen(playlist);
  const today =
    latest !== undefined &&
    isLatestToday(
      tracks.map((track) => track.releaseAt),
      latestIndex,
      view.serverNow,
    );

  return (
    <div data-palette={playlist.theme}>
      <AppHeader t={t} account={account} authEnabled={authEnabled}>
        {playlist.releasedCount > 0 ? (
          <span className="badge">
            {t("listener.dayOf", { n: playlist.releasedCount, total: playlist.trackCount })}
          </span>
        ) : null}
      </AppHeader>
      <main className="page stack" style={stackGap(6)}>
        <InAppNotice text={t("listener.inApp")} />
        <PlaylistHero playlist={playlist} t={t} intro={!seen} />

        {playlist.finished ? (
          <div className="callout" role="note">
            <Icon name="info" />
            <span>{t("listener.finished")}</span>
          </div>
        ) : null}

        {/* O epílogo que chegou é o mais novo: vem antes da última faixa. */}
        {epilogue && "body" in epilogue ? (
          <Epilogue
            epilogue={epilogue}
            creatorName={playlist.creatorName}
            serverNow={view.serverNow}
            t={t}
          />
        ) : null}

        {latest !== undefined && isReleased(latest) ? (
          <TodayCard
            slug={playlist.slug}
            track={latest}
            creatorName={playlist.creatorName}
            today={today}
            t={t}
            fmt={fmt}
            reply={!preview && view.repliesOpen ? replyLabels(t) : undefined}
          />
        ) : null}

        {next !== undefined && !isReleased(next) ? (
          <NextCard
            slug={playlist.slug}
            track={next}
            creatorName={playlist.creatorName}
            serverNow={view.serverNow}
            t={t}
            fmt={fmt}
          />
        ) : null}

        {/* Depois da última faixa, a contagem passa a apontar para o epílogo. */}
        {next === undefined && epilogue && !("body" in epilogue) ? (
          <Epilogue
            epilogue={epilogue}
            creatorName={playlist.creatorName}
            serverNow={view.serverNow}
            t={t}
          />
        ) : null}

        {remindable ? <Reminders slug={playlist.slug} t={t} /> : null}

        <section className="stack" aria-labelledby="all-title">
          <div className="section-head">
            <h2 className="section-title" id="all-title">
              {t("listener.allTracks")}
            </h2>
            <span className="text-s subtle">
              {t("listener.releasedOf", { n: playlist.releasedCount, total: playlist.trackCount })}
            </span>
          </div>
          <DayList
            slug={playlist.slug}
            tracks={tracks}
            todayPosition={today && latest ? latest.position : null}
            t={t}
            fmt={fmt}
          />
          {/* A prévia do criador não tem encarte: a playlist pode nem estar publicada. */}
          {!preview && playlist.releasedCount > 0 ? (
            <div>
              <a className="btn btn--sm" href={`/p/${playlist.slug}/encarte`}>
                {t("booklet.link")}
                <Icon name="arrow" />
              </a>
            </div>
          ) : null}
        </section>

        {seen && playlist.description ? (
          <section className="stack" aria-labelledby="about-title">
            <h2 className="section-title" id="about-title">
              {t("listener.about")}
            </h2>
            <p className="muted">{playlist.description}</p>
          </section>
        ) : null}
      </main>
      <AppFooter t={t}>
        {preview ? null : <ReportLink slug={playlist.slug} labels={reportLabels(t)} />}
      </AppFooter>
    </div>
  );
}
