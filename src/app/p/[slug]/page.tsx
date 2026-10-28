import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { ListenerScreen } from "@/components/listener/ListenerScreen";
import { MessageScreen } from "@/components/listener/MessageScreen";
import { createT, getLocale } from "@/i18n";
import { getNow } from "@/server/clock";
import { isSlug, listenerCookieName } from "@/server/http/respond";
import { getListenerPage } from "@/server/services/listener";

// O estado de cada faixa depende da hora: nada desta página pode ser guardado pronto.
export const dynamic = "force-dynamic";

export default async function ListenerPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // Um slug fora do formato nunca vai ao banco (a API faz o mesmo).
  if (!isSlug(slug)) notFound();

  const requestHeaders = await headers();
  const token = (await cookies()).get(listenerCookieName(slug))?.value;
  const result = await getListenerPage(slug, getNow(requestHeaders), token);

  if (result.kind === "not-found") notFound();

  const locale = getLocale(requestHeaders);
  const t = createT(locale);

  // O Next não deixa uma página escolher o status HTTP, então a removida sai como 200 com a
  // mensagem (a API devolve 410). Fica fora dos buscadores pelas meta tags da T36.
  if (result.kind === "gone") return <MessageScreen t={t} title={t("listener.gone")} />;

  return <ListenerScreen view={result} t={t} locale={locale} />;
}
