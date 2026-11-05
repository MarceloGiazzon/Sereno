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
import { listenerWhoFrom } from "@/server/http/listener-who";
import { isSlug, listenerCookieName } from "@/server/http/respond";
import { getListenerPage, getSharePreview } from "@/server/services/listener";
import { inviteOnlyActions } from "../invite-only";
import "@/styles/print.css";

// Como a página da playlist: o que aparece depende da hora, nada pode ser guardado pronto.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

const loadPage = cache(async (slug: string) => {
  const requestHeaders = await headers();
  const now = getNow(requestHeaders);
  const token = (await cookies()).get(listenerCookieName(slug))?.value;
  return getListenerPage(slug, now, token, await listenerWhoFrom(requestHeaders, slug, now));
});

// As meta tags não dependem de quem pede, e uma playlist só para convidados é genérica até para quem tem acesso.
const loadShare = cache(async (slug: string) => getSharePreview(slug, getNow(await headers())));

/** Só o título da playlist, que já é público; nunca uma faixa (07, item 10). */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const t = createT(getLocale(await headers()));
  const result = isSlug(slug) ? await loadShare(slug) : ({ kind: "not-found" } as const);
  const base: Metadata = { robots: { index: false } };
  if (result.kind === "not-found") return base;
  if (result.kind === "gone") return { ...base, title: t("listener.gone") };
  if (result.kind === "paused") return { ...base, title: t("listener.paused") };
  // Só para convidados: genérico sempre, também para quem tem acesso (12 · 7.1, item 3).
  if (result.kind === "invite-only" || result.kind === "forbidden") {
    return { ...base, title: t("listener.privateMeta") };
  }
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
  if (result.kind === "forbidden") {
    return (
      <MessageScreen
        t={t}
        title={t("listener.inviteOnly")}
        hint={t("listener.inviteOnlyHint")}
        actions={inviteOnlyActions(t, slug, header, result.previewPath)}
        {...header}
      />
    );
  }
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
