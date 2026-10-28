import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sereno",
  description: "Uma música por dia.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
