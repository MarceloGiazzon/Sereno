import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";
import { createT, getLocale } from "@/i18n";
import { getNow } from "@/server/clock";
import { isSlug } from "@/server/http/respond";
import { getSharePreview } from "@/server/services/listener";
import { coveredCodePoints } from "./og-glyphs";
import { OgCard, ogCardText, playlistForCard } from "./share";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
// O título pode mudar no editor e a playlist pode ser removida: a imagem é feita a cada pedido.
export const dynamic = "force-dynamic";

// As fontes não dependem do pedido: lidas uma vez, junto com o que cada uma desenha.
const fontsDir = join(process.cwd(), "assets/fonts");
const [serif, sans] = await Promise.all([
  readFile(join(fontsDir, "NotoSerif-Regular.ttf")),
  readFile(join(fontsDir, "NotoSans-Regular.ttf")),
]);
const coverage = { serif: coveredCodePoints(serif), sans: coveredCodePoints(sans) };

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isSlug(slug)) notFound();

  // Sem cookie de ouvinte: quem pede a imagem é o pré-visualizador, e ela só usa o `PublicPlaylist` (e nada de uma
  // playlist só para convidados, nem para quem tem acesso).
  const requestHeaders = await headers();
  const result = await getSharePreview(slug, getNow(requestHeaders));
  if (result.kind === "not-found") notFound();

  const t = createT(getLocale(requestHeaders));
  const playlist = playlistForCard(result);

  return new ImageResponse(<OgCard text={ogCardText(playlist, t, coverage)} />, {
    ...size,
    fonts: [
      { name: "Serif", data: serif, weight: 400, style: "normal" },
      { name: "Sans", data: sans, weight: 400, style: "normal" },
    ],
  });
}
