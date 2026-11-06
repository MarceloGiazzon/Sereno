import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { IconSprite } from "@/components/icons/IconSprite";
import { THEME_INIT_SCRIPT } from "@/components/layout/theme";
import { createT, getLocale } from "@/i18n";
import { env } from "@/server/env";
import "@/styles/tokens.css";
import "@/styles/themes.css";
import "@/styles/base.css";
import "@/styles/components.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = createT(getLocale(await headers()));
  // A base das URLs absolutas (imagem OG). O Next resolve a imagem de `/p/<slug>` no nível do layout,
  // então definida só na página ela não vale ali, e o servidor avisa que caiu em `localhost`.
  return {
    metadataBase: new URL(env().publicUrl),
    title: t("app.name"),
    description: t("app.tagline"),
    // Sem um `<link rel="icon">` o navegador pede `/favicon.ico` a cada primeira visita (um 404, e a aba sem ícone). O SVG
    // é o que os navegadores atuais usam; o PNG é a alternativa dos que não o aceitam, e a maçã é o ícone do iPhone.
    icons: {
      icon: [
        { url: "/icons/icon.svg", type: "image/svg+xml" },
        { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      ],
      apple: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    },
  };
}

// `cover` é o que faz o `env(safe-area-inset-bottom)` da barra de ações valer em iPhones com notch.
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = getLocale(await headers());

  return (
    // O script do tema muda `data-theme` no <html> antes da hidratação; sem isto o React reclamaria.
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <IconSprite />
        {children}
      </body>
    </html>
  );
}
