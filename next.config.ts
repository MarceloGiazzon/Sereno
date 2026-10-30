import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  agentRules: false, // o `next dev` não deve reescrever o AGENTS.md do projeto
  // O AGENTS.md manda abrir o app em 127.0.0.1; o Next 16 bloqueia os recursos de dev (HMR) de uma origem
  // que não seja a do próprio servidor (localhost), e sem eles a página não hidrata.
  allowedDevOrigins: ["127.0.0.1"],
  // O token de edição viaja na URL (/e/<token> e /api/edit/<token>) e o da moderação na consulta
  // (/admin?token=…); o log de pedidos do `next dev` imprime o endereço inteiro, então esses
  // prefixos ficam fora dele.
  logging: { incomingRequests: { ignore: [/^\/e\//, /^\/api\/edit\//, /^\/admin(\/|\?|$)/] } },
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
        ],
      },
    ];
  },
};

export default nextConfig;
