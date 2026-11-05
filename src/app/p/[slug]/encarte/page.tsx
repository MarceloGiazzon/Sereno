import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { currentAccount } from "@/app/_lib/session";
import { Booklet } from "@/components/listener/Booklet";
import { ListenerScreen } from "@/components/listener/ListenerScreen";
import { MessageScreen } from "@/components/listener/MessageScreen";
import { createT, getLocale } from "@/i18n";
import { getNow } from "@/server/clock";
import { isSlug, listenerCookieName } from "@/server/http/respond";
import { getListenerPage } from "@/server/services/listener";
import "@/styles/print.css";

// Como a página da playlist: o que aparece depende da hora, nada pode ser guardado pronto.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

const loadPage = cache(async (slug: string) => {
  const requestHeaders = await headers();
  const token = (await cookies()).get(listenerCookieName(slug))?.value;
  return getListenerPage(slug, getNow(requestHeaders), token);
});

/** Só o título da playlist, que já é público; nunca uma faixa (07, item 10). */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const t = createT(getLocale(await headers()));
  const result = isSlug(slug) ? await loadPage(slug) : ({ kind: "not-found" } as const);
  const base: Metadata = { robots: { index: false } };
  if (result.kind === "not-found") return base;
  if (result.kind === "gone") return { ...base, title: t("listener.gone") };
  if (result.kind === "paused") return { ...base, title: t("listener.paused") };
  return { ...base, title: t("booklet.metaTitle", { title: result.playlist.title }) };
}

/**
 * `/p/<slug>/encarte` (T74): as faixas que já chegaram, para ler e imprimir. Sai da mesma
 * `ListenerView` da página da playlist; no modo presente sem cookie, a mesma tela de "Começar".
 */
export default async function BookletPage({ params }: Props) {
  const { slug } = await params;
  if (!isSlug(slug)) notFound();

  const requestHeaders = await headers();
  const result = await loadPage(slug);
  if (result.kind === "not-found") notFound();

  const locale = getLocale(requestHeaders);
  const t = createT(locale);
  const header = await currentAccount();
  if (result.kind === "gone") return <MessageScreen t={t} title={t("listener.gone")} {...header} />;
  if (result.kind === "paused") {
    return <MessageScreen t={t} title={t("listener.paused")} hint={result.title} {...header} />;
  }
  if (result.kind === "needs-start")
    return <ListenerScreen view={result} t={t} locale={locale} {...header} />;

  return (
    <Booklet
      playlist={result.playlist}
      tracks={result.tracks}
      epilogue={result.epilogue}
      serverNow={result.serverNow}
      t={t}
      locale={locale}
      {...header}
    />
  );
}
