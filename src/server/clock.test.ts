import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getNow } from "./clock";
import { resetEnvForTests } from "./env";

const REAL_NOW = new Date("2026-12-01T12:00:00.000Z");
const FAKE_NOW = "2026-12-24T09:30:00.000Z";

function setEnv(vars: Record<string, string>) {
  vi.stubEnv("DATABASE_URL", "postgres://sereno:sereno@127.0.0.1:5432/sereno");
  vi.stubEnv("SERENO_TEST_CLOCK", undefined);
  for (const [key, value] of Object.entries(vars)) vi.stubEnv(key, value);
  resetEnvForTests();
}

const fakeHeaders = (value: string) => new Headers({ "x-sereno-now": value });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(REAL_NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("getNow()", () => {
  it("devolve o relógio real sem cabeçalho", () => {
    setEnv({ SERENO_TEST_CLOCK: "1" });
    expect(getNow().toISOString()).toBe(REAL_NOW.toISOString());
    expect(getNow(new Headers()).toISOString()).toBe(REAL_NOW.toISOString());
  });

  it("aceita x-sereno-now com SERENO_TEST_CLOCK=1", () => {
    setEnv({ SERENO_TEST_CLOCK: "1" });
    expect(getNow(fakeHeaders(FAKE_NOW)).toISOString()).toBe(FAKE_NOW);
  });

  it("ignora o cabeçalho sem SERENO_TEST_CLOCK", () => {
    setEnv({});
    expect(getNow(fakeHeaders(FAKE_NOW)).toISOString()).toBe(REAL_NOW.toISOString());
  });

  it("ignora o cabeçalho em produção, mesmo com SERENO_TEST_CLOCK=1", () => {
    setEnv({ SERENO_TEST_CLOCK: "1", NODE_ENV: "production" });
    expect(getNow(fakeHeaders(FAKE_NOW)).toISOString()).toBe(REAL_NOW.toISOString());
  });

  it("ignora um cabeçalho que não é uma data", () => {
    setEnv({ SERENO_TEST_CLOCK: "1" });
    expect(getNow(fakeHeaders("ontem")).toISOString()).toBe(REAL_NOW.toISOString());
  });
});
