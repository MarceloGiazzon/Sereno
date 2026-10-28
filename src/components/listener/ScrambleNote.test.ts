import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { RevealPayload } from "@/core/reveal";
import { ScrambleNote } from "./ScrambleNote";

// O roteador do app só existe dentro do Next; aqui só se confere a marcação do primeiro render.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const payload = (over: Partial<RevealPayload> = {}): RevealPayload => ({
  tokens: [
    { id: "t1", t: "chuva", settled: false },
    { id: "t2", t: "a", settled: true },
    { id: "t3", t: "luz,", settled: false },
    { id: "t4", t: "voltei", settled: true },
  ],
  settled: 2,
  total: 4,
  progress: 0.042,
  nextChangeAt: "2026-12-02T12:00:30.000Z",
  ...over,
});

const render = (initial: RevealPayload, srTemplate = "Mensagem em revelação, {pct}%.") =>
  renderToStaticMarkup(
    createElement(ScrambleNote, {
      slug: "playlist-k7qx9m2p",
      position: 3,
      initial,
      serverNow: "2026-12-02T12:00:00.000Z",
      srTemplate,
    }),
  );

describe("ScrambleNote (primeiro render, o que vai no HTML do servidor)", () => {
  const html = render(payload());

  it("as palavras saem na ordem recebida, cada uma com o id opaco", () => {
    const words = [...html.matchAll(/data-id="([^"]+)"[^>]*><span>([^<]*)<\/span>/g)].map((m) => [
      m[1],
      m[2],
    ]);
    expect(words).toEqual([
      ["t1", "chuva"],
      ["t2", "a"],
      ["t3", "luz,"],
      ["t4", "voltei"],
    ]);
  });

  it("só as palavras assentadas levam is-settled", () => {
    expect(html).toContain('class="scramble__word" style');
    expect(html.match(/scramble__word is-settled/g)).toHaveLength(2);
    expect(html).toMatch(/data-id="t2" class="scramble__word is-settled"/);
    expect(html).toMatch(/data-id="t4" class="scramble__word is-settled"/);
  });

  it("o bilhete fica escondido de leitores de tela e o progresso é lido no lugar", () => {
    expect(html).toContain('<p class="scramble" aria-hidden="true">');
    expect(html).toContain(
      '<p class="visually-hidden" aria-live="polite">Mensagem em revelação, 4%.</p>',
    );
  });

  it("o medidor segue o progresso arredondado", () => {
    expect(html).toContain(
      '<div class="meter" style="--value:4%"><div class="meter__bar"></div></div>',
    );
    expect(render(payload({ progress: 0.426 }))).toContain("--value:43%");
    expect(render(payload({ progress: 0 }))).toContain("--value:0%");
  });

  it("a deriva de cada palavra começa em um ponto diferente do ciclo", () => {
    expect(html).toContain("--drift-delay:0s");
    expect(html).toContain("--drift-delay:-0.7s");
    expect(html).toContain("--drift-delay:-1.4s");
    expect(html).toContain("--drift-delay:-2.1s");
  });

  it("não está completo antes da liberação", () => {
    expect(html).not.toContain("is-complete");
    expect(render(payload({ settled: 4 }))).toContain('class="scramble is-complete"');
  });

  it("o texto para leitor de tela vem do modelo recebido, em qualquer língua", () => {
    expect(render(payload(), "Message being revealed, {pct}%.")).toContain(
      "Message being revealed, 4%.",
    );
  });

  it("não escreve a hora, a posição nem o endereço da API no HTML", () => {
    expect(html).not.toContain("/api/");
    expect(html).not.toContain("2026-12-02");
  });
});
