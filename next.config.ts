import type { NextConfig } from "next";

// Não vazar o token por Referer, não ser indexada e não ser guardada em cache.
const PRIVATE_HEADERS = [
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Cache-Control", value: "private, no-store" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  agentRules: false, // o `next dev` não deve reescrever o AGENTS.md do projeto
  // O AGENTS.md manda abrir o app em 127.0.0.1; o Next 16 bloqueia os recursos de dev (HMR) de uma origem
  // que não seja a do próprio servidor (localhost), e sem eles a página não hidrata.
  allowedDevOrigins: ["127.0.0.1"],
  // O token de edição viaja na URL (/e/<token> e /api/edit/<token>), o da moderação na consulta
  // (/admin?token=…), o código de um convite em /c/<código>, e os tokens de e-mail em
  // /verificar-email?token=… e /redefinir-senha?token=…; o log de pedidos do `next dev` imprime o
  // endereço inteiro, então esses prefixos ficam fora dele. O `/entrar` também, porque o `next` dele pode
  // ser /c/<código>.
  logging: {
    incomingRequests: {
      ignore: [
        /^\/e\//,
        /^\/api\/edit\//,
        /^\/admin(\/|\?|$)/,
        /^\/c\//,
        /^\/api\/c\//,
        /^\/api\/auth\//,
        /^\/verificar-email(\/|\?|$)/,
        /^\/redefinir-senha(\/|\?|$)/,
        /^\/entrar(\/|\?|$)/,
      ],
    },
  },
  async headers() {
    return [
      {
        source: "/e/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" }, // não vazar o token de edição
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
      {
        source: "/admin",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" }, // não vazar o token da moderação
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
      {
        // Telas da conta e do convite: levam token na URL ou no `next`, e não são para buscador nenhum.
        // Cada rota ganha a regra (o Next não aceita uma lista de caminhos num `source`).
        source: "/c/:path*",
        headers: PRIVATE_HEADERS,
      },
      { source: "/verificar-email", headers: PRIVATE_HEADERS },
      { source: "/redefinir-senha", headers: PRIVATE_HEADERS },
      { source: "/entrar", headers: PRIVATE_HEADERS },
      { source: "/criar-conta", headers: PRIVATE_HEADERS },
      { source: "/esqueci-senha", headers: PRIVATE_HEADERS },
      { source: "/conta/:path*", headers: PRIVATE_HEADERS },
      {
        source: "/p/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex" }, // playlists são não listadas
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          // Ninguém põe o Sereno num iframe de outro site (clickjacking: o botão "Abrir" do convite e o de confirmar o
          // e-mail funcionam sem login). A CSP é só o que não pode quebrar nada: sem `script-src`, porque o Next injeta
          // scripts em linha; sem `form-action`, porque o Chrome também o aplica aos redirecionamentos do OAuth.
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
