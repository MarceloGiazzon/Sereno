import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { env, resetEnvForTests } from "./env";

const DATABASE_URL = "postgres://sereno:sereno@127.0.0.1:5432/sereno";

const KEYS = [
  "DATABASE_URL",
  "PUBLIC_URL",
  "CREATOR_INVITE_CODE",
  "ADMIN_TOKEN",
  "ALLOW_SHORT_DAYS",
  "REPLIES_DISABLED",
  "SPOTIFY_OG_METADATA",
  "RUN_MIGRATIONS_ON_START",
  "INTERNAL_SCHEDULER",
  "CRON_SECRET",
  "SERENO_TEST_CLOCK",
  "SERENO_FAKE_OEMBED",
  "SMTP_URL",
  "MAIL_FROM",
  "AUTH_GOOGLE_ID",
  "AUTH_GOOGLE_SECRET",
  "AUTH_FACEBOOK_ID",
  "AUTH_FACEBOOK_SECRET",
  "CREATE_REQUIRES_ACCOUNT",
  "SERENO_FAKE_MAIL",
  "SERENO_FAKE_OAUTH",
  "NODE_ENV",
  "VERCEL",
  "VERCEL_PROJECT_PRODUCTION_URL",
];

function setEnv(vars: Record<string, string>) {
  for (const [key, value] of Object.entries(vars)) vi.stubEnv(key, value);
  resetEnvForTests();
}

beforeEach(() => {
  for (const key of KEYS) vi.stubEnv(key, undefined);
  resetEnvForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("env()", () => {
  it("lança erro sem DATABASE_URL", () => {
    expect(() => env()).toThrow();
  });

  it("lança erro com DATABASE_URL inválida", () => {
    setEnv({ DATABASE_URL: "não é uma url" });
    expect(() => env()).toThrow();
  });

  it("só exige DATABASE_URL: o resto tem padrão", () => {
    setEnv({ DATABASE_URL });
    expect(env()).toMatchObject({
      ALLOW_SHORT_DAYS: false,
      REPLIES_DISABLED: false,
      SPOTIFY_OG_METADATA: true,
      RUN_MIGRATIONS_ON_START: false,
      testClock: false,
      fakeOembed: false,
      CREATE_REQUIRES_ACCOUNT: false,
      fakeMail: false,
      fakeOauth: false,
    });
    expect(env().CREATOR_INVITE_CODE).toBeUndefined();
    expect(env().ADMIN_TOKEN).toBeUndefined();
  });

  it("guarda o resultado até resetEnvForTests()", () => {
    setEnv({ DATABASE_URL });
    const first = env();
    vi.stubEnv("ALLOW_SHORT_DAYS", "1");
    expect(env()).toBe(first);
    expect(env().ALLOW_SHORT_DAYS).toBe(false);
    resetEnvForTests();
    expect(env().ALLOW_SHORT_DAYS).toBe(true);
  });

  it("rejeita ADMIN_TOKEN curto e CREATOR_INVITE_CODE curto", () => {
    setEnv({ DATABASE_URL, ADMIN_TOKEN: "curto" });
    expect(() => env()).toThrow();
    setEnv({ DATABASE_URL, ADMIN_TOKEN: "", CREATOR_INVITE_CODE: "abc" });
    expect(() => env()).toThrow();
  });

  it("trata variável vazia como não definida", () => {
    setEnv({
      DATABASE_URL,
      PUBLIC_URL: "",
      CREATOR_INVITE_CODE: "",
      ADMIN_TOKEN: "",
      INTERNAL_SCHEDULER: "",
      ALLOW_SHORT_DAYS: "",
      SPOTIFY_OG_METADATA: "",
    });
    expect(env()).toMatchObject({
      publicUrl: "http://127.0.0.1:3000",
      internalScheduler: true,
      ALLOW_SHORT_DAYS: false,
      SPOTIFY_OG_METADATA: true,
    });
    expect(env().CREATOR_INVITE_CODE).toBeUndefined();
    expect(env().ADMIN_TOKEN).toBeUndefined();
  });

  it("aceita o .env.example como está", () => {
    const text = readFileSync(path.resolve(__dirname, "../../.env.example"), "utf8");
    const vars: Record<string, string> = {};
    for (const line of text.split("\n")) {
      const match = /^([A-Z_]+)=(.*)$/.exec(line.trim());
      if (match) vars[match[1] as string] = match[2] as string;
    }
    expect(vars.DATABASE_URL).toBeTruthy();
    setEnv(vars);
    expect(() => env()).not.toThrow();
  });
});

describe("publicUrl", () => {
  it("cai em http://127.0.0.1:3000", () => {
    setEnv({ DATABASE_URL });
    expect(env().publicUrl).toBe("http://127.0.0.1:3000");
  });

  it("usa o domínio de produção da Vercel", () => {
    setEnv({ DATABASE_URL, VERCEL_PROJECT_PRODUCTION_URL: "sereno.vercel.app" });
    expect(env().publicUrl).toBe("https://sereno.vercel.app");
  });

  it("PUBLIC_URL tem prioridade e perde a barra final", () => {
    setEnv({
      DATABASE_URL,
      PUBLIC_URL: "https://sereno.example.com/",
      VERCEL_PROJECT_PRODUCTION_URL: "sereno.vercel.app",
    });
    expect(env().publicUrl).toBe("https://sereno.example.com");
  });
});

describe("internalScheduler", () => {
  it("é verdadeiro fora da Vercel", () => {
    setEnv({ DATABASE_URL });
    expect(env().internalScheduler).toBe(true);
  });

  it("é falso com VERCEL=1", () => {
    setEnv({ DATABASE_URL, VERCEL: "1" });
    expect(env().internalScheduler).toBe(false);
  });

  it("INTERNAL_SCHEDULER manda mais que VERCEL", () => {
    setEnv({ DATABASE_URL, VERCEL: "1", INTERNAL_SCHEDULER: "1" });
    expect(env().internalScheduler).toBe(true);
    setEnv({ DATABASE_URL, INTERNAL_SCHEDULER: "0" });
    expect(env().internalScheduler).toBe(false);
  });
});

describe("relógio de teste e oEmbed falso", () => {
  it("valem fora de produção", () => {
    setEnv({ DATABASE_URL, SERENO_TEST_CLOCK: "1", SERENO_FAKE_OEMBED: "1" });
    expect(env()).toMatchObject({ testClock: true, fakeOembed: true });
  });

  it("são ignorados em produção", () => {
    setEnv({
      DATABASE_URL,
      SERENO_TEST_CLOCK: "1",
      SERENO_FAKE_OEMBED: "1",
      NODE_ENV: "production",
    });
    expect(env()).toMatchObject({ testClock: false, fakeOembed: false });
  });
});

describe("contas (M9)", () => {
  const SMTP = "smtps://usuario:SENHA-SECRETA@smtp.exemplo.com:465";
  const FROM = "Sereno <no-reply@exemplo.com>";

  /** A mensagem do erro de inicialização. */
  function failure(vars: Record<string, string>): string {
    setEnv({ DATABASE_URL, ...vars });
    try {
      env();
    } catch (error) {
      return (error as Error).message;
    }
    throw new Error("env() deveria ter lançado");
  }

  it("nada de conta é obrigatório: sem nenhuma variável, tudo desligado", () => {
    setEnv({ DATABASE_URL });
    expect(env()).toMatchObject({
      CREATE_REQUIRES_ACCOUNT: false,
      fakeMail: false,
      fakeOauth: false,
    });
    expect(env().SMTP_URL).toBeUndefined();
    expect(env().AUTH_GOOGLE_ID).toBeUndefined();
    expect(env().AUTH_FACEBOOK_SECRET).toBeUndefined();
  });

  it("aceita os pares completos", () => {
    setEnv({
      DATABASE_URL,
      SMTP_URL: SMTP,
      MAIL_FROM: FROM,
      AUTH_GOOGLE_ID: "1234-abc.apps.googleusercontent.com",
      AUTH_GOOGLE_SECRET: "GOCSPX-abc",
      AUTH_FACEBOOK_ID: "123456789",
      AUTH_FACEBOOK_SECRET: "abcdef",
      CREATE_REQUIRES_ACCOUNT: "1",
    });
    expect(env()).toMatchObject({
      SMTP_URL: SMTP,
      MAIL_FROM: FROM,
      AUTH_GOOGLE_ID: "1234-abc.apps.googleusercontent.com",
      CREATE_REQUIRES_ACCOUNT: true,
    });
  });

  it.each([
    [{ SMTP_URL: "smtp://u:p@host:587" }, "MAIL_FROM"],
    [{ MAIL_FROM: "Sereno <a@b.com>" }, "SMTP_URL"],
    [{ AUTH_GOOGLE_ID: "id" }, "AUTH_GOOGLE_SECRET"],
    [{ AUTH_GOOGLE_SECRET: "segredo" }, "AUTH_GOOGLE_ID"],
    [{ AUTH_FACEBOOK_ID: "id" }, "AUTH_FACEBOOK_SECRET"],
    [{ AUTH_FACEBOOK_SECRET: "segredo" }, "AUTH_FACEBOOK_ID"],
  ])("um lado do par sem o outro (%j) é erro e diz qual falta: %s", (vars, missing) => {
    expect(failure(vars)).toContain(`${missing} é obrigatória`);
  });

  it("a mensagem do erro nunca traz o valor de uma chave", () => {
    expect(failure({ SMTP_URL: SMTP })).not.toContain("SENHA-SECRETA");
    expect(failure({ AUTH_GOOGLE_SECRET: "CHAVE-SECRETA-DO-GOOGLE" })).not.toContain(
      "CHAVE-SECRETA",
    );
    expect(failure({ AUTH_FACEBOOK_SECRET: "CHAVE-SECRETA-DO-FACEBOOK" })).not.toContain(
      "CHAVE-SECRETA",
    );
    expect(
      failure({ SMTP_URL: "https://usuario:SENHA-SECRETA@x.com", MAIL_FROM: FROM }),
    ).not.toContain("SENHA-SECRETA");
  });

  it("SMTP_URL precisa ser smtp:// ou smtps://", () => {
    expect(failure({ SMTP_URL: "https://smtp.exemplo.com", MAIL_FROM: FROM })).toContain("smtp");
    expect(failure({ SMTP_URL: "isto não é uma url", MAIL_FROM: FROM })).toBeTruthy();
    setEnv({ DATABASE_URL, SMTP_URL: "smtp://u:p@host:587", MAIL_FROM: FROM });
    expect(() => env()).not.toThrow();
  });

  it("variável vazia vale como não definida (o .env.example traz os pares vazios)", () => {
    setEnv({
      DATABASE_URL,
      SMTP_URL: "",
      MAIL_FROM: "",
      AUTH_GOOGLE_ID: "",
      AUTH_GOOGLE_SECRET: "",
    });
    expect(() => env()).not.toThrow();
  });

  it("o e-mail falso e o provedor falso valem fora de produção", () => {
    setEnv({ DATABASE_URL, SERENO_FAKE_MAIL: "1", SERENO_FAKE_OAUTH: "1" });
    expect(env()).toMatchObject({ fakeMail: true, fakeOauth: true });
  });

  it("o e-mail falso e o provedor falso são ignorados em produção", () => {
    setEnv({
      DATABASE_URL,
      SERENO_FAKE_MAIL: "1",
      SERENO_FAKE_OAUTH: "1",
      NODE_ENV: "production",
    });
    expect(env()).toMatchObject({ fakeMail: false, fakeOauth: false });
  });
});
