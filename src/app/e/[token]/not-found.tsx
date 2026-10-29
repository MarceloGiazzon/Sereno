import { headers } from "next/headers";
import { MessageScreen } from "@/components/listener/MessageScreen";
import { createT, getLocale } from "@/i18n";

export default async function EditorNotFound() {
  const t = createT(getLocale(await headers()));
  return <MessageScreen t={t} title={t("editor.notFound")} hint={t("editor.notFoundHint")} />;
}
