import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { currentAccount } from "@/app/_lib/session";
import { EDIT_TOKEN_SHAPE } from "@/components/editor/myPlaylistsStore";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { ListenerScreen } from "@/components/listener/ListenerScreen";
import { PreviewBar } from "@/components/listener/PreviewBar";
import { stackGap } from "@/components/shared/css";
import { createT, getLocale } from "@/i18n";
import { getPreview } from "@/server/services/preview";

// Depende do banco e do `?dia=`: nada daqui pode ser guardado pronto.
export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata(): Promise<Metadata> {
  const t = createT(getLocale(await headers()));
  // Fora dos buscadores (o `next.config.ts` já manda `noindex` e `no-referrer` para `/e/**`).
  return {
    title: `${t("preview.title")} · ${t("app.name")}`,
    robots: { index: false, follow: false },
  };
}

/**
 * `/e/<token>/previa?dia=N`: a página do ouvinte como estaria quando a faixa N está chegando, para o
 * criador ver cada dia (inclusive o bilhete em revelação) sem publicar. É a única forma de ver um
 * rascunho como o ouvinte o veria (07, item 6), e só entra quem tem o token de edição.
 */
export default async function PreviewPage({ params, searchParams }: Props) {
  const { token } = await params;
  // Um token fora do formato nunca vai ao banco.
  if (!EDIT_TOKEN_SHAPE.test(token)) notFound();

  const result = await getPreview(token, (await searchParams).dia);
  if (result.kind === "not-found") notFound();

  const locale = getLocale(await headers());
  const t = createT(locale);
  const header = await currentAccount();

  if (result.kind === "empty") {
    return (
      <>
        <AppHeader t={t} {...header} />
        <main className="page stack" style={stackGap(4)}>
          <h1 className="display">{t("preview.empty")}</h1>
          <p className="muted">{t("preview.emptyHint")}</p>
          <div>
            <a className="btn" href={`/e/${token}`}>
              {t("preview.back")}
            </a>
          </div>
        </main>
        <AppFooter t={t} />
      </>
    );
  }

  return (
    <>
      <ListenerScreen view={result.view} t={t} locale={locale} preview {...header} />
      <PreviewBar
        token={token}
        day={result.day}
        days={result.days}
        labels={{
          title: t("preview.title"),
          hint: t("preview.hint", { n: "{n}" }),
          slider: t("preview.slider"),
          day: t("preview.day", { n: "{n}", total: "{total}" }),
          prev: t("preview.prev"),
          next: t("preview.next"),
          back: t("preview.back"),
        }}
      />
    </>
  );
}
