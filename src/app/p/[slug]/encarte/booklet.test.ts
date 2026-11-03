import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Booklet } from "@/components/listener/Booklet";
import { createT } from "@/i18n";
import { DAY, HOUR, T0, expectNoSpoilerOf, secrets, view } from "@/server/test/listener-views";

// O rodapé tem o seletor de língua, que usa o roteador do app (não existe fora do Next).
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const t = createT("pt-BR");

function render(v: ReturnType<typeof view>) {
  if (v.kind !== "ready") throw new Error("o encarte só desenha a view pronta");
  return renderToStaticMarkup(
    createElement(Booklet, {
      playlist: v.playlist,
      tracks: v.tracks,
      serverNow: v.serverNow,
      t,
      locale: "pt-BR",
    }),
  );
}

describe("encarte com as faixas 1 e 2 liberadas, a 3 em revelação e a 4 e a 5 fechadas", () => {
  const html = render(view(5, T0 + DAY + 12 * HOUR, { chords: true }));

  it("um h1 com o título da playlist, quem criou e o progresso", () => {
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain(">Doze canções</h1>");
    expect(html).toContain("Encarte · Uma playlist de Ana");
    expect(html).toContain("2 de 5 liberadas");
  });

  it("cada faixa liberada traz título, artista, bilhete assinado, letra, tradução e cifra", () => {
    for (const n of [1, 2]) {
      const s = secrets(n);
      for (const text of [s.title, s.artist, s.note, s.lyrics, s.translation]) {
        expect(html, `faixa ${n}: ${text}`).toContain(text);
      }
      expect(html).toContain(`<span class="chords__text">SEGREDO_CIFRA_${n} </span>`);
      expect(html).toContain(`<p class="chords__comment">SEGREDO_COMENTARIO_${n}</p>`);
    }
    expect(html).toContain("— Ana");
    expect(html).toContain("Original · PT");
    // O leitor de tela pronuncia a letra na língua dela.
    expect(html).toContain('<p class="lyrics" lang="pt-BR">SEGREDO_LETRA_1</p>');
    expect(html).toContain("Tradução · PT");
    expect(html).toContain('<span class="chords__chord">G</span>');
  });

  it("a cifra sai no tom original, sem botões de transpor (nada a hidratar)", () => {
    expect(html).not.toContain("transpose");
    expect(html).not.toContain("Transpor");
  });

  it("nada das faixas 3, 4 e 5 chega ao HTML, nem o bilhete embaralhado", () => {
    for (const n of [3, 4, 5]) expectNoSpoilerOf(html, n);
    // Nem uma palavra solta do bilhete da 3, que na página da playlist já aparece embaralhado.
    expect(html).not.toContain("SEGREDO_BILHETE_3");
    expect(html).not.toContain("scramble");
  });

  it("as que não chegaram aparecem só com o número e o dia", () => {
    expect(html).toContain("Faixa 03 · chega em");
    expect(html).toContain("Faixa 05 · chega em");
    expect(html.match(/booklet__track--locked/g)).toHaveLength(3);
  });

  it("nada de link, capa ou id de plataforma: o encarte é para ler", () => {
    expect(html).not.toContain("SEGREDO_CAPA");
    expect(html).not.toContain("yt1_");
    expect(html).not.toContain("SEGREDO_SPOTIFY");
    expect(html).not.toContain("TRACK_UUID");
  });

  it("imprimir e voltar à playlist, fora da impressão", () => {
    expect(html).toContain('<div class="cluster no-print">');
    expect(html).toContain(">Imprimir</button>");
    expect(html).toContain('href="/p/doze-cancoes-k7qx9m2p"');
  });
});

describe("encarte antes da primeira faixa", () => {
  const html = render(view(3, T0 - HOUR));

  it("diz que ainda não chegou nada e não oferece imprimir", () => {
    expect(html).toContain("Nenhuma faixa chegou ainda.");
    expect(html).not.toContain(">Imprimir</button>");
    expect(html).not.toContain("booklet__track--released");
  });
});

describe("encarte: o texto de quem cria é texto, nunca HTML", () => {
  it("bilhete com marcação sai escapado", () => {
    const html = render(view(1, T0 + HOUR, { note: "<img src=x onerror=alert(1)>" }));
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x");
  });
});

describe("encarte: varredura de vazamento ao longo de toda a playlist", () => {
  it("de hora em hora, por 6 dias, só as faixas liberadas aparecem", () => {
    for (let now = T0 - DAY; now <= T0 + 5 * DAY; now += HOUR) {
      const v = view(5, now, { chords: true });
      if (v.kind !== "ready") throw new Error("modo fixo sempre vem pronto");
      const html = render(v);
      for (const track of v.tracks) {
        if (track.phase !== "released") expectNoSpoilerOf(html, track.position);
        else expect(html).toContain(secrets(track.position).note);
      }
    }
    // 145 renderizações: com a máquina carregada passam dos 5 s do Vitest (M8, T95).
  }, 20_000);
});

describe("encarte: cifra que não é ChordPro", () => {
  it("sai como texto puro, sem perder nada", () => {
    const v = view(1, T0 + HOUR, { chords: true });
    if (v.kind !== "ready") throw new Error("modo fixo sempre vem pronto");
    const tracks = v.tracks.map((track) =>
      track.phase === "released" ? { ...track, chords: { body: "[G sem fechar\nSol lá" } } : track,
    );
    const html = render({ ...v, tracks });
    expect(html).toContain('<p class="lyrics">[G sem fechar\nSol lá</p>');
    expect(html).not.toContain('class="chords"');
  });
});

describe("encarte: o epílogo só depois da hora (T76)", () => {
  const EPILOGO = "SEGREDO_EPILOGO obrigado por ouvir";
  const epilogueAt = T0 + 3 * DAY;
  const renderWith = (now: number) => {
    const v = view(3, now, { playlist: { epilogue: EPILOGO } });
    if (v.kind !== "ready") throw new Error("modo fixo sempre vem pronto");
    return renderToStaticMarkup(
      createElement(Booklet, {
        playlist: v.playlist,
        tracks: v.tracks,
        epilogue: v.epilogue,
        serverNow: v.serverNow,
        t,
        locale: "pt-BR",
      }),
    );
  };

  it("1 ms antes: só o dia em que chega", () => {
    const html = renderWith(epilogueAt - 1);
    expect(html).not.toContain("SEGREDO_EPILOGO");
    expect(html).toContain("Epílogo · chega em");
  });

  it("na hora: o texto assinado, depois da última faixa", () => {
    const html = renderWith(epilogueAt);
    expect(html).toContain(`<blockquote class="note">${EPILOGO}</blockquote>`);
    expect(html.indexOf("SEGREDO_EPILOGO")).toBeGreaterThan(html.indexOf("SEGREDO_TITULO_3"));
    expect(html).not.toContain("Epílogo · chega em");
  });
});

describe("tema (T79)", () => {
  it("a raiz do encarte leva data-palette", () => {
    const html = render(view(3, T0 + DAY, { playlist: { theme: "retro" } }));
    expect(html.startsWith('<div data-palette="retro">')).toBe(true);
  });
});
