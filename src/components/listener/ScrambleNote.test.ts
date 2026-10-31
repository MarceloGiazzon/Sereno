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
  groups: null,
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
      releaseAt: "2026-12-03T00:00:00.000Z",
      srTemplate,
      srComplete: "Mensagem completa.",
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

  it("o medidor começa no progresso do servidor e anda pelo relógio (sem transição longa)", () => {
    expect(html).toContain(
      '<div class="meter meter--live" style="--value:4.2%"><div class="meter__bar"></div></div>',
    );
    expect(render(payload({ progress: 0.426 }))).toContain("--value:42.6%");
    expect(render(payload({ progress: 0 }))).toContain("--value:0.0%");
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

  it("completo, o leitor de tela ouve que a mensagem está inteira e a barra fica cheia", () => {
    const done = render(payload({ settled: 4, progress: 1 }));
    expect(done).toContain('<p class="visually-hidden" aria-live="polite">Mensagem completa.</p>');
    expect(done).toContain("--value:100.0%");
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

describe("ScrambleNote por letras (D-019)", () => {
  // "Boa noite": as letras trocadas de lugar, o tamanho das palavras fixo.
  const letters = (order: string[]): RevealPayload =>
    payload({
      tokens: order.map((t, i) => ({ id: `l${i}`, t, settled: false })),
      groups: [3, 5],
      total: 8,
      settled: 0,
    });
  const html = render(letters(["e", "o", "n", "a", "B", "t", "i", "o"]));

  it("as letras de cada palavra ficam num grupo, e há um grupo por palavra", () => {
    const groups =
      html.match(/<span class="scramble__letters">[\s\S]*?<\/span><\/span><\/span>/g) ?? [];
    expect(html.match(/class="scramble__letters"/g)).toHaveLength(2);
    expect(groups).toHaveLength(2);
    const lettersOf = (group: string) =>
      [...group.matchAll(/data-id="[^"]+"[^>]*><span>([^<]*)<\/span>/g)].map((m) => m[1]);
    expect(lettersOf(groups[0]!)).toEqual(["e", "o", "n"]);
    expect(lettersOf(groups[1]!)).toEqual(["a", "B", "t", "i", "o"]);
  });

  it("cada letra tem o seu id opaco, na ordem recebida", () => {
    const ids = [...html.matchAll(/data-id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(["l0", "l1", "l2", "l3", "l4", "l5", "l6", "l7"]);
  });

  it("o bilhete segue escondido de leitores de tela, sem a reserva de três linhas do modo palavras", () => {
    expect(html).toContain('<p class="scramble scramble--letters" aria-hidden="true">');
  });

  it("sem grupos (modo palavras) não há agrupamento", () => {
    expect(render(payload())).not.toContain("scramble__letters");
  });

  it("grupos que não fecham com as letras são ignorados: cada letra solta", () => {
    const broken = render({ ...letters(["a", "b", "c", "d", "e", "f", "g", "h"]), groups: [3, 9] });
    expect(broken).not.toContain("scramble__letters");
  });
});
