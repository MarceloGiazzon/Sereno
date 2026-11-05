import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { currentAccount } from "@/app/_lib/session";
import { ListenerScreen } from "@/components/listener/ListenerScreen";
import { MessageScreen } from "@/components/listener/MessageScreen";
import { createT, getLocale } from "@/i18n";
import { getNow } from "@/server/clock";
import { isSlug, listenerCookieName } from "@/server/http/respond";
import { getListenerPage } from "@/server/services/listener";
import { shareMetadata } from "./share";

// O estado de cada faixa depende da hora: nada desta página pode ser guardado pronto.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

// `generateMetadata` e a página leem a mesma playlist: o `cache` faz uma só ida ao banco por pedido.
const loadPage = cache(async (slug: string) => {
  const requestHeaders = await headers();
  const token = (await cookies()).get(listenerCookieName(slug))?.value;
  return getListenerPage(slug, getNow(requestHeaders), token);
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const t = createT(getLocale(await headers()));
  const result = isSlug(slug) ? await loadPage(slug) : ({ kind: "not-found" } as const);
  return shareMetadata(result, t);
}

export default async function ListenerPage({ params }: Props) {
  const { slug } = await params;
  // Um slug fora do formato nunca vai ao banco (a API faz o mesmo).
  if (!isSlug(slug)) notFound();

  const requestHeaders = await headers();
  const result = await loadPage(slug);

  if (result.kind === "not-found") notFound();

  const locale = getLocale(requestHeaders);
  const t = createT(locale);
  const header = await currentAccount();

  // O Next não deixa uma página escolher o status HTTP, então a removida sai como 200 com a
  // mensagem (a API devolve 410). Fica fora dos buscadores pelo `robots` de `shareMetadata`.
  if (result.kind === "gone") return <MessageScreen t={t} title={t("listener.gone")} {...header} />;
  // Pausada por quem criou: a mensagem e o título, nada mais da playlist (12 · 8.9).
  if (result.kind === "paused") {
    return <MessageScreen t={t} title={t("listener.paused")} hint={result.title} {...header} />;
  }

  return <ListenerScreen view={result} t={t} locale={locale} {...header} />;
}
