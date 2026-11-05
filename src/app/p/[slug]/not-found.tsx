import { headers } from "next/headers";
import { currentAccount } from "@/app/_lib/session";
import { MessageScreen } from "@/components/listener/MessageScreen";
import { createT, getLocale } from "@/i18n";

export default async function ListenerNotFound() {
  const t = createT(getLocale(await headers()));
  const header = await currentAccount();
  return (
    <MessageScreen
      t={t}
      title={t("listener.notFound")}
      hint={t("listener.notFoundHint")}
      {...header}
    />
  );
}
