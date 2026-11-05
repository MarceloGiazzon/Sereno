import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvForTests } from "../env";
import { authMethods } from "./config";

const KEYS = [
  "SMTP_URL",
  "MAIL_FROM",
  "AUTH_GOOGLE_ID",
  "AUTH_GOOGLE_SECRET",
  "AUTH_FACEBOOK_ID",
  "AUTH_FACEBOOK_SECRET",
  "SERENO_FAKE_MAIL",
  "SERENO_FAKE_OAUTH",
  "NODE_ENV",
];

function configure(vars: Record<string, string> = {}) {
  vi.stubEnv("DATABASE_URL", "postgres://sereno:sereno@127.0.0.1:5432/sereno");
  for (const key of KEYS) vi.stubEnv(key, undefined);
  for (const [key, value] of Object.entries(vars)) vi.stubEnv(key, value);
  resetEnvForTests();
}

beforeEach(() => configure());
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("authMethods", () => {
  it("sem nada configurado, nenhuma forma de entrar (a interface nem mostra “Entrar”)", () => {
    expect(authMethods()).toEqual({ password: false, google: false, facebook: false, any: false });
  });

  it("o SMTP liga o e-mail e senha, e só ele", () => {
    configure({ SMTP_URL: "smtps://u:p@smtp.exemplo.com:465", MAIL_FROM: "Sereno <a@b.com>" });
    expect(authMethods()).toEqual({ password: true, google: false, facebook: false, any: true });
  });

  it("o Google e o Facebook ligam cada um com o seu par de chaves", () => {
    configure({ AUTH_GOOGLE_ID: "id", AUTH_GOOGLE_SECRET: "segredo" });
    expect(authMethods()).toMatchObject({
      password: false,
      google: true,
      facebook: false,
      any: true,
    });
    configure({ AUTH_FACEBOOK_ID: "id", AUTH_FACEBOOK_SECRET: "segredo" });
    expect(authMethods()).toMatchObject({
      password: false,
      google: false,
      facebook: true,
      any: true,
    });
  });

  it("o e-mail falso liga o e-mail e senha; o provedor falso liga o Google e o Facebook", () => {
    configure({ SERENO_FAKE_MAIL: "1" });
    expect(authMethods()).toEqual({ password: true, google: false, facebook: false, any: true });
    configure({ SERENO_FAKE_OAUTH: "1" });
    expect(authMethods()).toEqual({ password: false, google: true, facebook: true, any: true });
  });

  it("os falsos não ligam nada em produção", () => {
    configure({ SERENO_FAKE_MAIL: "1", SERENO_FAKE_OAUTH: "1", NODE_ENV: "production" });
    expect(authMethods().any).toBe(false);
  });
});
