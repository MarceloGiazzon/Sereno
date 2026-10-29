import type { MetadataRoute } from "next";
import { createT, DEFAULT_LOCALE } from "@/i18n";

// O navegador guarda o manifest e não manda a língua ao pedi-lo: sai na língua padrão.
const t = createT(DEFAULT_LOCALE);

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: t("app.name"),
    short_name: t("app.name"),
    description: t("home.title"),
    lang: DEFAULT_LOCALE,
    start_url: "/",
    display: "standalone",
    background_color: "#f7f6f2",
    theme_color: "#2f6f8f",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
