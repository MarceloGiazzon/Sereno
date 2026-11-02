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
