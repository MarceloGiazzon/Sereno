import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";

type Rule = { source: string; headers: { key: string; value: string }[] };

async function rules(): Promise<Rule[]> {
  return (await nextConfig.headers?.()) ?? [];
}

function headersOf(source: string, all: Rule[]): Record<string, string> {
  const rule = all.find((r) => r.source === source);
  expect(rule, `regra de cabeçalhos para ${source}`).toBeDefined();
  return Object.fromEntries(rule!.headers.map((h) => [h.key, h.value]));
}

// O que o servidor de verdade responde está em `headers.int.test.ts`; aqui ficam os valores declarados e o
// que só existe no `next dev`, onde o log de pedidos imprimiria o token de edição.
describe("next.config: cabeçalhos", () => {
  it("/e/** não vaza o token por Referer, não é indexada e não é guardada em cache", async () => {
    expect(headersOf("/e/:path*", await rules())).toEqual({
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow",
      "Cache-Control": "private, no-store",
    });
  });

  it("/admin não vaza o token da consulta por Referer, não é indexada nem guardada em cache", async () => {
    expect(headersOf("/admin", await rules())).toEqual({
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow",
      "Cache-Control": "private, no-store",
    });
  });

  it("/p/** é não listada, mas ainda manda a origem como Referer", async () => {
    expect(headersOf("/p/:path*", await rules())).toEqual({
      "X-Robots-Tag": "noindex",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    });
  });

  it("o que vale para o site todo não repete a política de Referer de /e/**", async () => {
    const site = headersOf("/(.*)", await rules());
    expect(site["X-Content-Type-Options"]).toBe("nosniff");
    expect(site["Referrer-Policy"]).toBeUndefined();
  });
});

describe("next.config: log de pedidos do next dev", () => {
  const incoming = nextConfig.logging ? nextConfig.logging.incomingRequests : undefined;
  const ignore = typeof incoming === "object" ? incoming.ignore : undefined;
  const ignored = (path: string) => (ignore ?? []).some((re) => re.test(path));
  const token = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFG";

  it("esconde todo caminho que leva o token de edição", () => {
    expect(ignore).toBeDefined();
    for (const path of [
      `/e/${token}`,
      `/e/${token}/previa`,
      `/api/edit/${token}`,
      `/api/edit/${token}/publish`,
      `/api/edit/${token}/tracks`,
      `/api/edit/${token}/tracks/order`,
      `/api/edit/${token}/tracks/6f1c1d4e-0b1a-4f5e-9c1a-2b7d9a0e3f11`,
    ]) {
      expect(ignored(path), path).toBe(true);
    }
  });

  it("esconde a moderação, cujo token vai na consulta (o Next testa o endereço com ela)", () => {
    for (const path of [
      "/admin",
      "/admin?token=moderacao-0123456789-abcdefghij",
      "/admin?token=",
      "/admin/",
      "/admin/algo?token=x",
    ]) {
      expect(ignored(path), path).toBe(true);
    }
  });

  it("continua registrando o resto, para não esconder erro de quem desenvolve", () => {
    for (const path of [
      "/",
      "/api/health",
      "/api/playlists",
      "/api/links/resolve",
      "/api/p/advento/start",
      "/api/reports",
      "/api/admin/playlists/6f1c1d4e-0b1a-4f5e-9c1a-2b7d9a0e3f11",
      "/administrador",
      "/p/advento",
      "/p/advento/opengraph-image",
      "/events",
    ]) {
      expect(ignored(path), path).toBe(false);
    }
  });
});
