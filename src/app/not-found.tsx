import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { currentAccount } from "@/app/_lib/session";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { stackGap } from "@/components/shared/css";
import { createT, getLocale } from "@/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const t = createT(getLocale(await headers()));
  return {
    title: `${t("notFound.title")} · ${t("app.name")}`,
    robots: { index: false, follow: false },
  };
}

/**
 * A página de todo `notFound()` e de todo endereço que não existe (o Next responde 404). Texto fixo: não diz
 * nada de playlist nenhuma, nem se o endereço pedido já existiu (anti-spoiler).
 */
export default async function NotFound() {
  const t = createT(getLocale(await headers()));
  const header = await currentAccount();
  return (
    <>
      <AppHeader t={t} {...header} />
      <main className="page stack" style={stackGap(6)}>
        <section className="stack" style={stackGap(3)} aria-labelledby="not-found-title">
          <p className="eyebrow">{t("notFound.eyebrow")}</p>
          <h1 className="display" id="not-found-title">
            {t("notFound.title")}
          </h1>
          <p className="muted">{t("notFound.lead")}</p>
          <div>
            <Link className="btn btn--primary" href="/">
              {t("notFound.back")}
            </Link>
          </div>
        </section>
      </main>
      <AppFooter t={t} />
    </>
  );
}
