import type { Metadata } from "next";
import { headers } from "next/headers";
import { currentAccount } from "@/app/_lib/session";
import { AboutScreen } from "@/components/about/AboutScreen";
import { createT, getLocale } from "@/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const t = createT(getLocale(await headers()));
  return { title: `${t("about.pageTitle")} · ${t("app.name")}`, description: t("about.eyebrow") };
}

/** `/sobre`: a apresentação do Sereno. Texto fixo, sem dado de playlist nenhum. A língua vem do cookie, do `Accept-Language` ou do padrão. */
export default async function About() {
  const t = createT(getLocale(await headers()));
  const header = await currentAccount();
  return <AboutScreen t={t} {...header} />;
}
