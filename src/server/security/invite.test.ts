import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvForTests } from "../env";
import { checkInvite } from "./invite";

function configure(code: string | undefined) {
  vi.stubEnv("DATABASE_URL", "postgres://sereno:sereno@127.0.0.1:5432/sereno");
  vi.stubEnv("CREATOR_INVITE_CODE", code);
  resetEnvForTests();
}

beforeEach(() => configure(undefined));

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("checkInvite", () => {
  it("sem CREATOR_INVITE_CODE, qualquer um passa", () => {
    for (const code of [undefined, "", "qualquer coisa"]) expect(checkInvite(code)).toBe(true);
  });

  it("com CREATOR_INVITE_CODE vazio no .env, também vale como não configurado", () => {
    configure("");
    expect(checkInvite(undefined)).toBe(true);
    expect(checkInvite("x")).toBe(true);
  });

  it("com o código configurado, só passa o código exato", () => {
    configure("convite-2026");
    expect(checkInvite("convite-2026")).toBe(true);
    for (const wrong of [
      undefined,
      "",
      "convite-2025",
      "Convite-2026",
      "convite-2026 ",
      "convite",
      "convite-2026-extra",
    ]) {
      expect(checkInvite(wrong), JSON.stringify(wrong)).toBe(false);
    }
  });

  it("o código não pode ser adivinhado só pelo tamanho ou por um prefixo", () => {
    configure("abcd1234");
    expect(checkInvite("abcd")).toBe(false);
    expect(checkInvite("abcd12345")).toBe(false);
    expect(checkInvite("00000000")).toBe(false);
  });
});
