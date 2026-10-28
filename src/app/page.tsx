import { headers } from "next/headers";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { createT, getLocale } from "@/i18n";

// Página inicial mínima da T30; a de verdade (criar playlist, "Minhas playlists") é a T34.
export default async function Home() {
  const t = createT(getLocale(await headers()));

  return (
    <>
      <AppHeader t={t} />
      <main className="page stack">
        <h1 className="display">{t("home.title")}</h1>
      </main>
      <AppFooter t={t} />
    </>
  );
}
