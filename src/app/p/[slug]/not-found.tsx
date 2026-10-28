import { headers } from "next/headers";
import { MessageScreen } from "@/components/listener/MessageScreen";
import { createT, getLocale } from "@/i18n";

export default async function ListenerNotFound() {
  const t = createT(getLocale(await headers()));
  return <MessageScreen t={t} title={t("listener.notFound")} hint={t("listener.notFoundHint")} />;
}
