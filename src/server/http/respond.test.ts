import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvForTests } from "../env";
import {
  NO_STORE,
  cacheUntil,
  isSlug,
  json,
  listenerCookie,
  listenerCookieName,
  readListenerToken,
} from "./respond";

function configure(publicUrl?: string) {
  vi.stubEnv("DATABASE_URL", "postgres://sereno:sereno@127.0.0.1:5432/sereno");
  vi.stubEnv("PUBLIC_URL", publicUrl);
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", undefined);
  resetEnvForTests();
}

beforeEach(() => configure());
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("json", () => {
  it("responde 200 com JSON e sem cache por padrão", async () => {
    const response = json({ a: 1 });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(NO_STORE).toBe("private, no-store");
    expect(await response.json()).toEqual({ a: 1 });
  });

  it("aceita status, Cache-Control e cabeçalhos próprios", () => {
    const response = json(
      {},
      { status: 201, cacheControl: "private, max-age=30", headers: { Vary: "Cookie" } },
    );
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("private, max-age=30");
    expect(response.headers.get("vary")).toBe("Cookie");
  });

  it("nenhuma resposta nossa usa `public`", () => {
    expect(json({}).headers.get("cache-control")).not.toContain("public");
  });
});

describe("isSlug", () => {
  it.each(["doze-cancoes-k7qx9m2p", "rascunho-abc23456", "a", "x".repeat(80), "2026"])(
    "%s é slug",
    (slug) => {
      expect(isSlug(slug)).toBe(true);
    },
  );

  it.each([
    "",
    "-comeca-com-hifen",
    "Maiuscula",
    "com espaço",
    "com/barra",
    "acentuação",
    "x".repeat(81),
    "a;b",
    "a=b",
    "a%20b",
    "..",
    "a\nb",
  ])("%j não é slug", (slug) => {
    expect(isSlug(slug)).toBe(false);
  });
});

describe("cookie do ouvinte", () => {
  const token = "k7Qx9mPz2LwRa1B2c3D4e5F6";
  const headers = (cookie?: string) => new Headers(cookie ? { cookie } : {});

  it("o nome é sereno_l_<slug>", () => {
    expect(listenerCookieName("minha-lista")).toBe("sereno_l_minha-lista");
  });

  it("lê o token do cabeçalho Cookie", () => {
    expect(readListenerToken(headers(`sereno_l_minha-lista=${token}`), "minha-lista")).toBe(token);
  });

  it("acha o cookie certo no meio de outros", () => {
    const cookie = `a=1; sereno_l_outra=XXXXXXXXXXXXXXXXXXXXXXXX; sereno_l_minha-lista=${token}; b=2`;
    expect(readListenerToken(headers(cookie), "minha-lista")).toBe(token);
    expect(readListenerToken(headers(cookie), "outra")).toBe("XXXXXXXXXXXXXXXXXXXXXXXX");
  });

  it("o cookie de uma playlist não vale em outra", () => {
    expect(readListenerToken(headers(`sereno_l_minha-lista=${token}`), "outra")).toBeUndefined();
  });

  it("um nome que só termina igual não conta", () => {
    expect(
      readListenerToken(headers(`xsereno_l_minha-lista=${token}`), "minha-lista"),
    ).toBeUndefined();
    expect(
      readListenerToken(headers(`sereno_l_minha-lista-2=${token}`), "minha-lista"),
    ).toBeUndefined();
  });

  it("sem cookie, vazio ou sem valor: undefined", () => {
    expect(readListenerToken(headers(), "minha-lista")).toBeUndefined();
    expect(readListenerToken(headers("sereno_l_minha-lista="), "minha-lista")).toBeUndefined();
    expect(readListenerToken(headers("lixo"), "minha-lista")).toBeUndefined();
  });

  it("slug fora do formato nem é procurado", () => {
    expect(readListenerToken(headers(`sereno_l_Ab=${token}`), "Ab")).toBeUndefined();
  });

  it("Set-Cookie: HttpOnly, SameSite=Lax, Path=/ e um ano, sem Secure em http", () => {
    const cookie = listenerCookie("minha-lista", token);
    expect(cookie).toBe(
      `sereno_l_minha-lista=${token}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`,
    );
    expect(cookie).not.toContain("Secure");
  });

  it("Set-Cookie ganha Secure quando PUBLIC_URL é https", () => {
    configure("https://sereno.example.com");
    expect(listenerCookie("minha-lista", token)).toMatch(/; Secure$/);
  });
});

describe("cacheUntil", () => {
  const now = new Date("2026-12-01T12:00:00.000Z");
  const after = (ms: number) => new Date(now.getTime() + ms).toISOString();

  it.each([
    ["500 ms", 500, "private, max-age=1"],
    ["1 s", 1_000, "private, max-age=1"],
    ["1,5 s arredonda para cima", 1_500, "private, max-age=2"],
    ["90 s", 90_000, "private, max-age=90"],
    ["299 s", 299_000, "private, max-age=299"],
    ["300 s", 300_000, "private, max-age=300"],
    ["301 s fica em 300", 301_000, "private, max-age=300"],
    ["um dia fica em 300", 86_400_000, "private, max-age=300"],
  ])("daqui a %s", (_name, ms, expected) => {
    expect(cacheUntil(after(ms), now)).toBe(expected);
  });

  it("instante que já passou (ou agora) vale 1 s, nunca 0 nem negativo", () => {
    expect(cacheUntil(after(0), now)).toBe("private, max-age=1");
    expect(cacheUntil(after(-5_000), now)).toBe("private, max-age=1");
    expect(cacheUntil(after(-86_400_000), now)).toBe("private, max-age=1");
  });

  it("sem instante, ou com um instante inválido, sem cache", () => {
    expect(cacheUntil(null, now)).toBe(NO_STORE);
    expect(cacheUntil(undefined, now)).toBe(NO_STORE);
    expect(cacheUntil("", now)).toBe(NO_STORE);
    expect(cacheUntil("amanhã", now)).toBe(NO_STORE);
  });

  it("nunca é public", () => {
    for (const ms of [-1, 0, 1, 300_000, 9e9])
      expect(cacheUntil(after(ms), now)).not.toContain("public");
  });
});
