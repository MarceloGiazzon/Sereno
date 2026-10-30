import type { TFunction } from "@/i18n";
import type { AdminView } from "@/server/views/admin";
import { AppFooter } from "../layout/AppFooter";
import { AppHeader } from "../layout/AppHeader";
import { stackGap } from "../shared/css";
import { AdminButton, type AdminButtonLabels } from "./AdminButton";

/** Datas em UTC, sempre: quem modera pode estar em qualquer fuso, e o servidor não sabe qual. */
function formatter(locale: string) {
  const format = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
  return (iso: string) => `${format.format(new Date(iso))} UTC`;
}

/**
 * A página de moderação a partir da `AdminView`. Só a vê quem mandou o `ADMIN_TOKEN` certo (a
 * `page.tsx` confere antes); o `token` volta aos botões, que o usam no cabeçalho `Authorization`.
 */
export function AdminScreen({
  view,
  token,
  t,
  locale,
}: {
  view: AdminView;
  token: string;
  t: TFunction;
  locale: string;
}) {
  const date = formatter(locale);
  const labels: AdminButtonLabels = {
    working: t("admin.working"),
    error: t("admin.error"),
    auth: t("admin.errorAuth"),
  };
  const shown = view.playlists.reduce((sum, playlist) => sum + playlist.reports.length, 0);

  return (
    <>
      <AppHeader t={t} />
      <main className="page stack" style={stackGap(6)}>
        <section className="stack" style={stackGap(2)}>
          <h1 className="display">{t("admin.title")}</h1>
          <p className="muted">{t("admin.lead")}</p>
        </section>

        <section className="stack" style={stackGap(3)} aria-labelledby="admin-open">
          <div className="section-head">
            <h2 className="section-title" id="admin-open">
              {t("admin.openTitle")}
            </h2>
            <span className="text-s subtle">{t("admin.openCount", { n: view.openCount })}</span>
          </div>
          {view.playlists.length === 0 ? <p className="muted text-s">{t("admin.none")}</p> : null}
          {view.playlists.map((playlist) => (
            <article
              className="card stack"
              style={stackGap(3)}
              key={playlist.id}
              aria-labelledby={`admin-${playlist.id}`}
            >
              <div className="stack" style={stackGap(1)}>
                <h3 className="section-title" id={`admin-${playlist.id}`}>
                  {playlist.title}
                </h3>
                <p className="cluster text-s">
                  <span className={`badge${playlist.status === "removed" ? " badge--warn" : ""}`}>
                    {t(
                      playlist.status === "removed"
                        ? "admin.statusRemoved"
                        : "admin.statusPublished",
                    )}
                  </span>
                  {/* `noreferrer`: a URL desta página leva o token, e não pode ir como Referer. */}
                  <a href={`/p/${playlist.slug}`} target="_blank" rel="noreferrer noopener">
                    {t("admin.openPlaylist")}
                  </a>
                </p>
              </div>
              <ul
                className="stack"
                style={{ ...stackGap(2), listStyle: "none", margin: 0, padding: 0 }}
              >
                {playlist.reports.map((report) => (
                  <li className="card card--quiet stack" style={stackGap(2)} key={report.id}>
                    <p>
                      <strong>{t(`report.reason.${report.reason}`)}</strong>{" "}
                      <span className="text-s subtle">
                        {t("admin.reportedAt", { date: date(report.createdAt) })}
                      </span>
                    </p>
                    <p
                      className="text-s"
                      style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                    >
                      {report.details ?? <span className="subtle">{t("admin.noDetails")}</span>}
                    </p>
                    <AdminButton
                      token={token}
                      playlistId={playlist.id}
                      action="resolve-report"
                      reportId={report.id}
                      label={t("admin.resolve")}
                      labels={labels}
                    />
                  </li>
                ))}
              </ul>
              <AdminButton
                token={token}
                playlistId={playlist.id}
                action={playlist.status === "removed" ? "restore" : "remove"}
                label={t(playlist.status === "removed" ? "admin.restore" : "admin.remove")}
                labels={labels}
                primary={playlist.status !== "removed"}
              />
            </article>
          ))}
          {view.truncated ? (
            <p className="callout" role="note">
              {t("admin.truncated", { shown })}
            </p>
          ) : null}
        </section>

        <section className="stack" style={stackGap(3)} aria-labelledby="admin-removed">
          <h2 className="section-title" id="admin-removed">
            {t("admin.removedTitle")}
          </h2>
          {view.removed.length === 0 ? (
            <p className="muted text-s">{t("admin.removedNone")}</p>
          ) : null}
          {view.removed.map((playlist) => (
            <article
              className="card stack"
              style={stackGap(2)}
              key={playlist.id}
              aria-labelledby={`admin-removed-${playlist.id}`}
            >
              <h3 className="section-title" id={`admin-removed-${playlist.id}`}>
                {playlist.title}
              </h3>
              {playlist.removedAt ? (
                <p className="text-s subtle">
                  {t("admin.removedAt", { date: date(playlist.removedAt) })}
                </p>
              ) : null}
              <p>
                <a href={`/p/${playlist.slug}`} target="_blank" rel="noreferrer noopener">
                  {t("admin.openPlaylist")}
                </a>
              </p>
              <AdminButton
                token={token}
                playlistId={playlist.id}
                action="restore"
                label={t("admin.restore")}
                labels={labels}
              />
            </article>
          ))}
        </section>
      </main>
      <AppFooter t={t} />
    </>
  );
}
