import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { currentAccount } from "@/app/_lib/session";
import { Editor } from "@/components/editor/Editor";
import { pickEditorMessages } from "@/components/editor/messages";
import { EDIT_TOKEN_SHAPE } from "@/components/editor/myPlaylistsStore";
import { AppFooter } from "@/components/layout/AppFooter";
import { createT, getDictionary, getLocale } from "@/i18n";
import { getNow } from "@/server/clock";
import { env } from "@/server/env";
import { HttpError } from "@/server/http/errors";
import { getEditor } from "@/server/services/editor";

// O que se vê (faixas liberadas, calendário) depende da hora e do banco: nada daqui pode ser guardado pronto.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const t = createT(getLocale(await headers()));
  // Fora dos buscadores (os cabeçalhos de `next.config.ts` já dizem o mesmo) e sem o token no título.
  return {
    title: `${t("editor.edit")} · ${t("app.name")}`,
    robots: { index: false, follow: false },
  };
}

/**
 * `/e/<token>`: o editor. Quem tem o token vê a playlist inteira, inclusive as faixas que ainda não
 * chegaram, por isso estes dados só saem por aqui e pela API de edição, nunca pela página do ouvinte.
 */
export default async function EditorPage({ params }: Props) {
  const { token } = await params;
  // Um token fora do formato nunca vai ao banco (a API faz o mesmo).
  if (!EDIT_TOKEN_SHAPE.test(token)) notFound();

  const requestHeaders = await headers();
  let view;
  try {
    view = await getEditor(token, getNow(requestHeaders));
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) notFound();
    throw error;
  }

  const locale = getLocale(requestHeaders);
  const t = createT(locale);
  const header = await currentAccount();
  return (
    <>
      <Editor
        {...header}
        initial={view}
        token={token}
        editUrl={`${env().publicUrl}/e/${token}`}
        messages={pickEditorMessages(getDictionary(locale))}
        locale={locale}
      />
      <AppFooter t={t} />
    </>
  );
}
