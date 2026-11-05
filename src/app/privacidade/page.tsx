import type { Metadata } from "next";
import { headers } from "next/headers";
import { currentAccount } from "@/app/_lib/session";
import { PrivacyScreen } from "@/components/privacy/PrivacyScreen";
import { createT, getLocale } from "@/i18n";
import { env } from "@/server/env";

// Quem opera a instância vem do ambiente a cada pedido, não do que havia no build.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = createT(getLocale(await headers()));
  return { title: `${t("privacy.title")} · ${t("app.name")}` };
}

/** `/privacidade`: sem dado de playlist nenhum, só o texto e o contato do operador. */
export default async function Privacy() {
  const t = createT(getLocale(await headers()));
  const { OPERATOR_NAME, CONTACT_EMAIL, VERCEL } = env();
  const header = await currentAccount();
  return (
    <PrivacyScreen
      t={t}
      {...header}
      operator={{
        name: OPERATOR_NAME ?? null,
        email: CONTACT_EMAIL ?? null,
        onVercel: VERCEL === "1",
      }}
    />
  );
}
