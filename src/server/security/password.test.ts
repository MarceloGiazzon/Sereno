import { describe, expect, it } from "vitest";
import { burnPasswordTime, hashPassword, verifyPassword } from "./password";

// O scrypt com N = 2^15 leva algumas dezenas de milissegundos por chamada: poucos hashes por teste.
// Não se testa o tempo.

describe("hashPassword e verifyPassword", () => {
  it("ida e volta: a senha certa confere", async () => {
    const stored = await hashPassword("uma senha boa");
    expect(await verifyPassword("uma senha boa", stored)).toBe(true);
  });

  it("senha errada dá false", async () => {
    const stored = await hashPassword("uma senha boa");
    expect(await verifyPassword("uma senha boa ", stored)).toBe(false);
    expect(await verifyPassword("Uma senha boa", stored)).toBe(false);
    expect(await verifyPassword("", stored)).toBe(false);
  });

  it("dois hashes da mesma senha são diferentes (sal por senha), e os dois conferem", async () => {
    const a = await hashPassword("mesma senha");
    const b = await hashPassword("mesma senha");
    expect(a).not.toBe(b);
    expect(await verifyPassword("mesma senha", a)).toBe(true);
    expect(await verifyPassword("mesma senha", b)).toBe(true);
  });

  it("o formato é scrypt$N$r$p$sal$hash e o hash não contém a senha", async () => {
    const stored = await hashPassword("segredo-segredo");
    expect(stored).toMatch(/^scrypt\$32768\$8\$1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/);
    expect(stored).not.toContain("segredo");
  });

  it("NFKC: a letra composta e a decomposta valem a mesma senha", async () => {
    const composed = "caf\u00e9-com-leite";
    const decomposed = "cafe\u0301-com-leite";
    expect(composed).not.toBe(decomposed);
    const stored = await hashPassword(composed);
    expect(await verifyPassword(decomposed, stored)).toBe(true);
    expect(await verifyPassword("cafe-com-leite", stored)).toBe(false);
  });

  it("aceita senha longa (128) e com emoji", async () => {
    const long = "ç".repeat(128);
    expect(await verifyPassword(long, await hashPassword(long))).toBe(true);
    const emoji = "🎵 sereno 🎶";
    expect(await verifyPassword(emoji, await hashPassword(emoji))).toBe(true);
  });

  it("formato quebrado dá false, sem lançar", async () => {
    const good = await hashPassword("x".repeat(10));
    const [, n, r, p, salt, key] = good.split("$") as [
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    const broken = [
      "",
      "abc",
      "scrypt",
      "scrypt$1$2$3",
      `bcrypt$${n}$${r}$${p}$${salt}$${key}`, // outro algoritmo
      `scrypt$${n}$${r}$${p}$${salt}`, // falta o hash
      `scrypt$${n}$${r}$${p}$${salt}$${key}$extra`, // sobra um pedaço
      `scrypt$${n}$${r}$${p}$${salt}$`, // hash vazio
      `scrypt$${n}$${r}$${p}$${salt}$${key.slice(0, 10)}`, // hash curto
      `scrypt$abc$${r}$${p}$${salt}$${key}`, // N que não é número
      `scrypt$${n}$0$${p}$${salt}$${key}`, // r inválido
      `scrypt$3$${r}$${p}$${salt}$${key}`, // N que não é potência de 2
      `scrypt$${2 ** 30}$${r}$${p}$${salt}$${key}`, // N acima do que se aceita
      `scrypt$${2 ** 20}$${r}$${p}$${salt}$${key}`, // N aceito, mas a memória passa do teto: o scrypt lança
    ];
    for (const stored of broken) {
      await expect(verifyPassword("x".repeat(10), stored)).resolves.toBe(false);
    }
  });
});

describe("burnPasswordTime", () => {
  it("roda sem lançar e sem devolver nada (só gasta o tempo de uma conferência)", async () => {
    await expect(burnPasswordTime("qualquer senha")).resolves.toBeUndefined();
    await expect(burnPasswordTime("outra")).resolves.toBeUndefined();
  });
});
