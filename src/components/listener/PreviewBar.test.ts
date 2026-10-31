import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TOKEN } from "../editor/fixtures";
import { PreviewBar, type PreviewLabels } from "./PreviewBar";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => {} }) }));

const labels: PreviewLabels = {
  title: "Prévia",
  hint: "Só você vê isto: a faixa {n} está chegando.",
  slider: "Dia da prévia",
  day: "Dia {n} de {total}",
  prev: "Dia anterior",
  next: "Próximo dia",
  back: "Voltar ao editor",
};
const render = (day: number, days: number) =>
  renderToStaticMarkup(createElement(PreviewBar, { token: TOKEN, day, days, labels }));

describe("PreviewBar", () => {
  it("o controle vai de 1 ao número de faixas, no dia pedido, com nome e texto de valor para leitor de tela", () => {
    const html = render(3, 12);
    expect(html).toMatch(/<input[^>]*type="range"[^>]*/);
    expect(html).toMatch(/min="1"/);
    expect(html).toMatch(/max="12"/);
    expect(html).toMatch(/value="3"/);
    expect(html).toMatch(/aria-valuetext="Dia 3 de 12"/);
    expect(html).toMatch(/<label[^>]*for="preview-day"[^>]*>Dia da prévia<\/label>/);
    expect(html).toContain('<strong aria-live="polite">Dia 3 de 12</strong>');
    expect(html).toContain("a faixa 3 está chegando");
  });

  it("no primeiro dia não há 'anterior'; no último, não há 'próximo'", () => {
    const disabled = (html: string, label: string) =>
      new RegExp(
        `aria-label="${label}"[^>]*disabled=""|disabled=""[^>]*aria-label="${label}"`,
      ).test(html);
    expect([disabled(render(1, 5), "Dia anterior"), disabled(render(1, 5), "Próximo dia")]).toEqual(
      [true, false],
    );
    expect([disabled(render(5, 5), "Dia anterior"), disabled(render(5, 5), "Próximo dia")]).toEqual(
      [false, true],
    );
    expect([disabled(render(3, 5), "Dia anterior"), disabled(render(3, 5), "Próximo dia")]).toEqual(
      [false, false],
    );
  });

  it("uma playlist de uma faixa só: nada a mover", () => {
    const html = render(1, 1);
    expect(html).toMatch(/max="1"/);
    expect(html.match(/disabled=""/g)).toHaveLength(2);
  });

  it("a volta ao editor aponta para /e/<token>", () => {
    expect(render(2, 5)).toContain(`href="/e/${TOKEN}"`);
  });

  it("a barra tem nome acessível", () => {
    expect(render(2, 5)).toMatch(
      /role="region"[^>]*aria-label="Prévia"|aria-label="Prévia"[^>]*role="region"/,
    );
  });
});
