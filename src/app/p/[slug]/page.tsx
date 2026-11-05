import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { currentAccount } from "@/app/_lib/session";
import { ListenerScreen } from "@/components/listener/ListenerScreen";
import { MessageScreen } from "@/components/listener/MessageScreen";
import { createT, getLocale } from "@/i18n";
import { getNow } from "@/server/clock";
import { listenerWhoFrom } from "@/server/http/listener-who";
import { isSlug, listenerCookieName } from "@/server/http/respond";
import { getListenerPage, getSharePreview } from "@/server/services/listener";
import { inviteOnlyActions } from "./invite-only";
import { shareMetadata } from "./share";

// O estado de cada faixa depende da hora: nada desta página pode ser guardado pronto.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

// A página lê a playlist uma vez por pedido (o `cache`), com quem pede: a conta da sessão e o convite do aparelho.
const loadPage = cache(async (slug: string) => {
  const requestHeaders = await headers();
  const now = getNow(requestHeaders);
  const token = (await cookies()).get(listenerCookieName(slug))?.value;
  return getListenerPage(slug, now, token, await listenerWhoFrom(requestHeaders, slug, now));
});

// As meta tags não dependem de quem pede: o robô da prévia não leva cookie, e uma playlist só para convidados é
// genérica até para quem tem acesso (12 · 7.1, item 3).
const loadShare = cache(async (slug: string) => getSharePreview(slug, getNow(await headers())));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const t = createT(getLocale(await headers()));
  const result = isSlug(slug) ? await loadShare(slug) : ({ kind: "not-found" } as const);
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
  // Só para convidados e sem acesso: nada da playlist, nem o título (D14). Quem não entrou vê “Entrar”; o dono logado,
  // “Pré-visualizar” (R26-12).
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
  // Pausada por quem criou: a mensagem e o título, nada mais da playlist (12 · 8.9).
  if (result.kind === "paused") {
    return <MessageScreen t={t} title={t("listener.paused")} hint={result.title} {...header} />;
  }

  return <ListenerScreen view={result} t={t} locale={locale} {...header} />;
}
