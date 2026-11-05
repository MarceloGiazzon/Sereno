import { buildAtom, feedMaxAge } from "@/core/feed/atom";
import { createT, getLocale } from "@/i18n";
import { getNow } from "@/server/clock";
import { env } from "@/server/env";
import { gone, handle, notFound } from "@/server/http/errors";
import { isSlug } from "@/server/http/respond";
import { getListenerPage } from "@/server/services/listener";
import { feedPath } from "../share";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ slug: string }> };

/**
 * O feed Atom: uma entrada por faixa liberada, montada da mesma `ListenerView` da página
 * (07-seguranca-anti-spoiler.md). O leitor de feed não tem o cookie do ouvinte, e esta rota nem o
 * lê: no modo presente a view sai `needs-start` e o feed fica só com o cabeçalho da playlist. Por
 * não depender de cookie, pode ficar em cache público até a próxima liberação.
 */
export const GET = handle(async (request: Request, { params }: Context) => {
  const { slug } = await params;
  if (!isSlug(slug)) throw notFound();

  const result = await getListenerPage(slug, getNow(request.headers), undefined);
  if (result.kind === "not-found") throw notFound();
  if (result.kind === "gone") throw gone();
  // Pausada: sem feed enquanto a playlist está fora do ar (igual a rascunho). Um feed já guardado num cache público
  // vence em até 1 h. Só para convidados: o feed não existe nunca (D15). O leitor de feed não leva cookie, e esta
  // rota nem pergunta quem pede (`getListenerPage` sem `who` fecha o portão), então sempre cai aqui.
  if (result.kind === "paused" || result.kind === "forbidden") throw notFound();

  // O leitor de feed não manda cookie, e o `Vary` só cobre o `Accept-Language`: com o cookie
  // `sereno_locale` lido, um navegador em espanhol poria no cache público um feed em espanhol que depois
  // seria servido a quem pede português. O leitor de cabeçalhos esconde o cookie (M8, T105).
  const withoutCookie = {
    get: (name: string) => (name.toLowerCase() === "cookie" ? null : request.headers.get(name)),
  };
  const t = createT(getLocale(withoutCookie));
  const now = new Date(result.serverNow);
  // Modo presente sem cookie (`needs-start`): sem faixa e sem epílogo.
  const view =
    result.kind === "ready"
      ? { playlist: result.playlist, tracks: result.tracks, epilogue: result.epilogue }
      : { playlist: result.playlist, tracks: [] };
  const base = env().publicUrl;
  const body = buildAtom(
    view,
    { feed: `${base}${feedPath(slug)}`, page: `${base}/p/${slug}` },
    now,
    {
      author: t("app.name"),
      entryTitle: (n, title, artist) => t("feed.entryTitle", { n, title, artist }),
      youtube: t("feed.youtube"),
      spotify: t("feed.spotify"),
      epilogue: t("feed.epilogue"),
    },
  );

  return new Response(body, {
    headers: {
      "Content-Type": "application/atom+xml; charset=utf-8",
      "Cache-Control": `public, max-age=${feedMaxAge(view, now)}`,
      // Os títulos das entradas e o texto dos links mudam com a língua.
      Vary: "Accept-Language",
      "X-Robots-Tag": "noindex",
    },
  });
});
