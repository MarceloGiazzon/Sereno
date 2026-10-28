import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Countdown } from "./Countdown";

// O roteador do app só existe dentro do Next; aqui só se confere o primeiro render (o do servidor).
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const render = (targetIso: string, serverNowIso: string, extra: { className?: string } = {}) =>
  renderToStaticMarkup(
    createElement(Countdown, { targetIso, serverNowIso, daysTemplate: "{n} dias", ...extra }),
  );

describe("Countdown no HTML do servidor", () => {
  it("imprime o que falta entre a hora do servidor e o alvo, em hh:mm:ss", () => {
    expect(render("2026-12-02T08:00:00.000Z", "2026-12-01T17:36:52.000Z")).toBe(
      '<p class="countdown">14:23:08</p>',
    );
  });

  it("não usa o relógio de quem renderiza: só os dois horários recebidos", () => {
    const a = render("2026-12-02T08:00:00.000Z", "2026-12-02T07:59:00.000Z");
    expect(a).toBe('<p class="countdown">00:01:00</p>');
  });

  it("passa a contar dias quando falta mais de 99 horas", () => {
    expect(render("2026-12-11T00:00:00.000Z", "2026-12-01T00:00:00.000Z")).toBe(
      '<p class="countdown">10 dias</p>',
    );
  });

  it("zerado mostra 00:00:00, nunca negativo", () => {
    expect(render("2026-12-01T00:00:00.000Z", "2026-12-01T00:00:05.000Z")).toBe(
      '<p class="countdown">00:00:00</p>',
    );
  });

  it("aceita outra classe", () => {
    expect(render("2026-12-01T00:00:10.000Z", "2026-12-01T00:00:00.000Z", { className: "x" })).toBe(
      '<p class="x">00:00:10</p>',
    );
  });
});
