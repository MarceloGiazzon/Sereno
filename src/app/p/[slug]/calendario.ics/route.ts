import { buildIcs, type IcsEvent } from "@/core/ics/ics";
import { createT, getLocale } from "@/i18n";
import { getNow } from "@/server/clock";
import { env } from "@/server/env";
import { gone, handle, notFound } from "@/server/http/errors";
import { NO_STORE, isSlug, readListenerToken } from "@/server/http/respond";
import { getListenerPage } from "@/server/services/listener";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ slug: string }> };

/**
 * Um alarme por faixa que ainda não chegou, na hora em que ela chega. Os eventos saem da mesma
 * `ListenerView` da página (07-seguranca-anti-spoiler.md): de uma faixa fechada ela só tem a
 * posição e a hora, então o arquivo não tem como trazer título, artista, link ou bilhete. O texto
 * do evento usa só o título da playlist, que já é público.
 */
export const GET = handle(async (request: Request, { params }: Context) => {
  const { slug } = await params;
  if (!isSlug(slug)) throw notFound();

  const result = await getListenerPage(
    slug,
    getNow(request.headers),
    readListenerToken(request.headers, slug),
  );
  if (result.kind === "not-found") throw notFound();
  if (result.kind === "gone") throw gone();
  // Pausada: o calendário não existe enquanto a playlist está fora do ar (igual a rascunho).
  if (result.kind === "paused") throw notFound();

  const t = createT(getLocale(request.headers));
  const { playlist } = result;
  const url = `${env().publicUrl}/p/${playlist.slug}`;

  // Modo presente sem cookie (`needs-start`): o calendário sai vazio, só com o nome.
  const events: IcsEvent[] =
    result.kind === "ready"
      ? result.tracks.flatMap((track) =>
          track.phase === "released"
            ? []
            : [
                {
                  // O id da playlist não sai da view; o slug também não muda depois de publicado.
                  uid: `${playlist.slug}-${track.position}@sereno`,
                  start: new Date(track.releaseAt),
                  summary: t("ics.summary", { n: track.position, title: playlist.title }),
                  description: `${t("ics.description")}\n${url}`,
                  url,
                },
              ],
        )
      : [];
  // O epílogo (T77) é mais um alarme, enquanto não chega. O texto é o da playlist, nunca o dele.
  if (result.kind === "ready" && result.epilogue && !("body" in result.epilogue)) {
    events.push({
      uid: `${playlist.slug}-epilogo@sereno`,
      start: new Date(result.epilogue.releaseAt),
      summary: t("ics.epilogueSummary", { title: playlist.title }),
      description: `${t("ics.epilogueDescription")}\n${url}`,
      url,
    });
  }

  return new Response(buildIcs(playlist.title, events, new Date(result.serverNow)), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="sereno-${playlist.slug}.ics"`,
      "Cache-Control": NO_STORE,
      // O corpo muda com o cookie do ouvinte (modo presente) e com a língua.
      Vary: "Cookie, Accept-Language",
    },
  });
});
