import Link from "next/link";
import { headers } from "next/headers";
import { currentAccount, currentUser } from "@/app/_lib/session";
import { receivedLabels } from "@/components/account/labels";
import { buildHomeAccount } from "@/components/home/home-account";
import { Received } from "@/components/home/Received";
import { MyPlaylists } from "@/components/home/MyPlaylists";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { stackGap } from "@/components/shared/css";
import { createT, getLocale } from "@/i18n";
import { db } from "@/server/db/client";
import { listOwned } from "@/server/services/accounts";

/** `/`: a ideia em uma frase, o botão de criar, os três passos e as playlists deste aparelho. */
export default async function Home() {
  const t = createT(getLocale(await headers()));
  const header = await currentAccount();
  // Quem entrou vê as playlists da conta (em qualquer aparelho); sem conta, só as deste aparelho, como sempre.
  const user = await currentUser();
  const account = buildHomeAccount(user ? await listOwned(db, user.id) : [], t);

  return (
    <>
      <AppHeader t={t} {...header} />
      <main className="page stack" style={stackGap(6)}>
        <section className="stack" style={stackGap(3)} aria-labelledby="home-title">
          <h1 className="display" id="home-title">
            {t("home.title")}
          </h1>
          <p className="muted">{t("home.lead")}</p>
          <div className="cluster">
            <Link className="btn btn--primary" href="/nova">
              {t("home.cta")}
            </Link>
            <Link className="btn btn--ghost" href="/sobre">
              {t("about.link")}
            </Link>
          </div>
        </section>

        {/* O espaço entre as seções vem do `main`; quem não é o primeiro filho não pode redefinir o seu. */}
        <section aria-labelledby="how-title">
          <div className="stack" style={stackGap(3)}>
            <h2 className="section-title" id="how-title">
              {t("home.how")}
            </h2>
            <ol className="stack muted" style={{ ...stackGap(2), paddingLeft: "1.2em" }}>
              <li>{t("home.step1")}</li>
              <li>{t("home.step2")}</li>
              <li>{t("home.step3")}</li>
            </ol>
          </div>
        </section>

        <MyPlaylists
          labels={{
            title: t("home.mine"),
            hint: t("home.mineHint"),
            edit: t("home.edit"),
            open: t("home.open"),
            editNamed: t("home.editNamed"),
            openNamed: t("home.openNamed"),
            draft: t("home.draft"),
            untitled: t("home.untitled"),
          }}
          account={account}
        />
        {/* Quem não entrou vê os convites que este aparelho abriu; quem entrou os vê em /conta. */}
        {user ? null : (
          <Received
            labels={{
              ...receivedLabels(t),
              title: t("home.received"),
              hint: t("home.receivedHint"),
            }}
          />
        )}
      </main>
      <AppFooter t={t} />
    </>
  );
}
