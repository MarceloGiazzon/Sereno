import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvForTests } from "../env";
import { adminEnabled, bearerToken, checkAdminToken } from "./admin";

const TOKEN = "moderacao-0123456789-abcdefghij";

function configure(token: string | undefined) {
  vi.stubEnv("DATABASE_URL", "postgres://sereno:sereno@127.0.0.1:5432/sereno");
  vi.stubEnv("ADMIN_TOKEN", token);
  resetEnvForTests();
}

beforeEach(() => configure(undefined));

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("adminEnabled", () => {
  it("só com ADMIN_TOKEN (vazio no .env vale como ausente)", () => {
    expect(adminEnabled()).toBe(false);
    configure("");
    expect(adminEnabled()).toBe(false);
    configure(TOKEN);
    expect(adminEnabled()).toBe(true);
  });
});

describe("checkAdminToken", () => {
  it("sem ADMIN_TOKEN, nada passa, nem o vazio nem o que parece um token", () => {
    for (const token of [undefined, "", TOKEN, "undefined", "null"]) {
      expect(checkAdminToken(token)).toBe(false);
    }
  });

  it("com ADMIN_TOKEN, só o token exato", () => {
    configure(TOKEN);
    expect(checkAdminToken(TOKEN)).toBe(true);
    for (const wrong of [
      "",
      TOKEN.slice(0, -1),
      `${TOKEN}x`,
      ` ${TOKEN}`,
      `${TOKEN} `,
      TOKEN.toUpperCase(),
      "outro-token-0123456789-abcdefgh",
    ]) {
      expect(checkAdminToken(wrong), JSON.stringify(wrong)).toBe(false);
    }
  });

  it("o que não é texto nunca passa (um ?token= repetido chega como lista)", () => {
    configure(TOKEN);
    for (const value of [undefined, null, 0, true, [TOKEN], [TOKEN, "x"], { token: TOKEN }]) {
      expect(checkAdminToken(value), JSON.stringify(value)).toBe(false);
    }
  });
});

describe("bearerToken", () => {
  const headers = (authorization?: string) =>
    new Headers(authorization === undefined ? {} : { authorization });

  it("lê o token depois de 'Bearer '", () => {
    expect(bearerToken(headers(`Bearer ${TOKEN}`))).toBe(TOKEN);
    expect(bearerToken(headers("Bearer a b"))).toBe("a b");
  });

  it("sem o cabeçalho, com outro esquema ou sem token: indefinido", () => {
    for (const value of [
      undefined,
      "",
      "Bearer",
      "Bearer ",
      `Basic ${TOKEN}`,
      `bearer ${TOKEN}`,
      TOKEN,
      // "Bearer" só vale como o começo do cabeçalho, não no meio de outro esquema.
      `Basic Bearer ${TOKEN}`,
      `xBearer ${TOKEN}`,
    ]) {
      expect(bearerToken(headers(value)), String(value)).toBeUndefined();
    }
  });
});
