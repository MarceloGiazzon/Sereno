import { describe, expect, it } from "vitest";
import { createRateLimiter } from "./rate-limit";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

function limiter(options: { limit: number; windowMs: number; maxKeys?: number }) {
  const clock = { t: 1_700_000_000_000 };
  const rl = createRateLimiter({ ...options, now: () => clock.t });
  return { rl, clock, advance: (ms: number) => (clock.t += ms) };
}

describe("createRateLimiter", () => {
  it("a 11ª criação na mesma hora é bloqueada; depois de 1 h, volta a liberar", () => {
    const { rl, advance } = limiter({ limit: 10, windowMs: HOUR });
    for (let i = 1; i <= 10; i++)
      expect(rl.check("1.2.3.4"), `criação ${i}`).toEqual({ ok: true, retryAfterSec: 0 });
    const blocked = rl.check("1.2.3.4");
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSec).toBe(3600);

    advance(HOUR);
    expect(rl.check("1.2.3.4").ok).toBe(true);
  });

  it("cada chave tem o seu limite", () => {
    const { rl } = limiter({ limit: 2, windowMs: HOUR });
    expect(rl.check("a").ok).toBe(true);
    expect(rl.check("a").ok).toBe(true);
    expect(rl.check("a").ok).toBe(false);
    expect(rl.check("b").ok).toBe(true);
  });

  it("a janela desliza: as ações mais antigas saem uma a uma", () => {
    const { rl, advance } = limiter({ limit: 2, windowMs: 60 * SECOND });
    expect(rl.check("k").ok).toBe(true); // t = 0
    advance(10 * SECOND);
    expect(rl.check("k").ok).toBe(true); // t = 10
    advance(10 * SECOND);
    expect(rl.check("k")).toEqual({ ok: false, retryAfterSec: 40 }); // t = 20; a de 0 s sai aos 60 s
    advance(41 * SECOND);
    expect(rl.check("k").ok).toBe(true); // t = 61: a de 0 s já saiu
    expect(rl.check("k")).toEqual({ ok: false, retryAfterSec: 9 }); // sobraram as de 10 s e 61 s
  });

  it("uma ação recusada não conta: insistir não prolonga o bloqueio", () => {
    const { rl, advance } = limiter({ limit: 1, windowMs: MINUTE });
    expect(rl.check("k").ok).toBe(true);
    for (let i = 0; i < 20; i++) {
      advance(2 * SECOND);
      expect(rl.check("k").ok).toBe(false);
    }
    advance(MINUTE); // 40 s de insistência + 1 min: a primeira ação já saiu há muito
    expect(rl.check("k").ok).toBe(true);
  });

  it("retryAfterSec arredonda para cima e nunca é 0 quando bloqueado", () => {
    const { rl, advance } = limiter({ limit: 1, windowMs: 10 * SECOND });
    rl.check("k");
    advance(9_500);
    expect(rl.check("k")).toEqual({ ok: false, retryAfterSec: 1 }); // faltam 500 ms
    advance(499);
    expect(rl.check("k")).toEqual({ ok: false, retryAfterSec: 1 }); // falta 1 ms
    advance(1);
    expect(rl.check("k").ok).toBe(true);
  });

  it("frações acima de 1 s também arredondam para cima (1,5 s vira 2 s)", () => {
    const { rl, advance } = limiter({ limit: 1, windowMs: 10 * SECOND });
    rl.check("k");
    advance(8_500);
    expect(rl.check("k")).toEqual({ ok: false, retryAfterSec: 2 }); // faltam 1,5 s
    advance(500);
    expect(rl.check("k")).toEqual({ ok: false, retryAfterSec: 1 }); // falta exatamente 1 s
  });

  it("limite de 1 e janela que já passou", () => {
    const { rl, advance } = limiter({ limit: 1, windowMs: SECOND });
    expect(rl.check("k").ok).toBe(true);
    advance(SECOND);
    expect(rl.check("k").ok).toBe(true);
  });

  describe("memória", () => {
    it("depois de 10 minutos, as chaves que saíram da janela são descartadas", () => {
      const { rl, advance } = limiter({ limit: 5, windowMs: MINUTE });
      for (let i = 0; i < 100; i++) rl.check(`ip-${i}`);
      expect(rl.size()).toBe(100);
      advance(10 * MINUTE);
      rl.check("novo");
      expect(rl.size()).toBe(1);
    });

    it("a limpeza não apaga quem ainda está dentro da janela", () => {
      const { rl, advance } = limiter({ limit: 1, windowMs: HOUR });
      rl.check("ativo");
      advance(10 * MINUTE);
      rl.check("outro");
      expect(rl.size()).toBe(2);
      expect(rl.check("ativo").ok).toBe(false);
    });

    it("com o teto de chaves cheio, sai a menos usada, não uma ativa", () => {
      const { rl } = limiter({ limit: 1, windowMs: HOUR, maxKeys: 3 });
      rl.check("a");
      rl.check("b");
      rl.check("c");
      expect(rl.check("a").ok).toBe(false); // usa o "a": agora o menos usado é o "b"
      rl.check("d"); // cheio: "b" sai
      expect(rl.size()).toBe(3);
      expect(rl.check("a").ok).toBe(false); // ainda lembra
      expect(rl.check("c").ok).toBe(false); // ainda lembra
      expect(rl.check("b").ok).toBe(true); // foi esquecido
    });

    it("milhares de IPs inventados não passam do teto", () => {
      const { rl } = limiter({ limit: 1, windowMs: HOUR, maxKeys: 500 });
      for (let i = 0; i < 5000; i++) rl.check(`falso-${i}`);
      expect(rl.size()).toBe(500);
    });
  });

  it("usa o relógio de verdade quando nenhum é injetado", () => {
    const rl = createRateLimiter({ limit: 1, windowMs: HOUR });
    expect(rl.check("k").ok).toBe(true);
    const second = rl.check("k");
    expect(second.ok).toBe(false);
    expect(second.retryAfterSec).toBeGreaterThan(3590);
  });
});
