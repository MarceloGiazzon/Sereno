import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvForTests } from "../env";
import { clearSessionCookie, sessionCookie, SESSION_COOKIE } from "./sessions";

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

const token = "k7Qx9mPz2LwRa1B2c3D4e5F6";

describe("sessionCookie", () => {
  it("HttpOnly, SameSite=Lax, Path=/ e 400 dias, sem Secure em http", () => {
    const cookie = sessionCookie(token);
    expect(SESSION_COOKIE).toBe("sereno_session");
    expect(cookie).toBe(
      `sereno_session=${token}; Path=/; Max-Age=34560000; HttpOnly; SameSite=Lax`,
    );
    expect(cookie).not.toContain("Secure");
  });

  it("com PUBLIC_URL em https, ganha Secure", () => {
    configure("https://sereno.exemplo.com");
    expect(sessionCookie(token)).toBe(
      `sereno_session=${token}; Path=/; Max-Age=34560000; HttpOnly; SameSite=Lax; Secure`,
    );
  });
});

describe("clearSessionCookie", () => {
  it("zera o valor e o prazo, com os mesmos atributos (senão o navegador não troca o cookie)", () => {
    expect(clearSessionCookie()).toBe("sereno_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax");
    configure("https://sereno.exemplo.com");
    expect(clearSessionCookie()).toBe(
      "sereno_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure",
    );
  });
});
