import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  agentRules: false, // o `next dev` não deve reescrever o AGENTS.md do projeto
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
