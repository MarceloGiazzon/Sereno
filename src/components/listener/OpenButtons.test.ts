import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TrackLinks } from "@/core/links";
import { createT } from "@/i18n";
import { CopyButton } from "../shared/CopyButton";
import { OpenButtons } from "./OpenButtons";
import { buildOpenLabels } from "./open-state";

const labels = buildOpenLabels(createT("pt-BR"));

const render = (links: TrackLinks) =>
  renderToStaticMarkup(
    createElement(OpenButtons, { slug: "advento-k7qx9m2p", position: 2, links, labels }),
  );

const both: TrackLinks = {
  youtube: { id: "dQw4w9WgXcQ", start: 90, music: false },
  spotify: { id: "4uLU6hMCjMI75M1A2tKUQC" },
};

// No servidor (e na hidratação) valem os destinos de computador: o HTML funciona sem JavaScript
// e não há diferença a corrigir na hidratação. O aparelho de verdade só entra no navegador.
describe("OpenButtons no HTML do servidor", () => {
  const html = render(both);

  it("só o botão principal fica à vista; o navegador, o Spotify e o Copiar link ficam em “Outras opções”", () => {
    const visible = html.slice(0, html.indexOf("<details"));
    expect(visible.match(/data-open=/g)).toHaveLength(1);
    expect(visible).toContain('data-open="youtube-app"');
    const more = html.slice(html.indexOf("<details"));
    expect(more).toContain('data-open="youtube-browser"');
    expect(more).toContain('data-open="spotify-app"');
    expect(more.indexOf("youtube-browser")).toBeLessThan(more.indexOf("spotify-app"));
  });

  it("o primeiro botão é o principal e todos são links https simples", () => {
    expect(html).toContain(
      '<a class="btn btn--primary btn--block" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ&amp;t=90" rel="noopener noreferrer" data-open="youtube-app">',
    );
    expect(html.match(/btn--primary/g)).toHaveLength(1);
    expect(html).toContain("Abrir no app do YouTube");
    expect(html).toContain("Abrir no navegador");
    expect(html).not.toContain("intent://");
    expect(html).not.toContain("youtube://");
  });

  it("cada botão usa o seu ícone (play no app, globo no navegador, seta no Spotify)", () => {
    const button = (kind: string) =>
      html.slice(html.indexOf(`data-open="${kind}"`)).match(/href="#i-(\w+)"/)?.[1];
    expect(button("youtube-app")).toBe("play");
    expect(button("youtube-browser")).toBe("globe");
    expect(button("spotify-app")).toBe("arrow");
  });

  it("não usa target=_blank (atrapalha intents e links universais)", () => {
    expect(html).not.toContain("target=");
  });

  it("“Outras opções” traz o Spotify e o Copiar link", () => {
    const more = html.slice(html.indexOf('<details class="disclosure">'));
    expect(more).toContain("Outras opções");
    expect(more).toContain('href="https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC"');
    expect(more).toContain("Copiar link");
    expect(html.slice(0, html.indexOf("<details"))).not.toContain("Copiar link");
  });

  it("o aviso “Tocando lá fora” já está na página, escondido; o anúncio vai numa região sempre presente", () => {
    expect(html).toContain('<div class="banner" hidden="" aria-hidden="true">');
    expect(html).toContain("Tocando lá fora. Volte aqui para ler a letra.");
    // A região viva existe vazia (uma que só aparece com o texto costuma não ser anunciada).
    expect(html).toContain('<p class="visually-hidden" role="status"></p>');
  });

  it("a dica da tela bloqueada fica sempre abaixo dos botões; a do Brave não vem do servidor", () => {
    expect(html).toContain("No app do Spotify a música continua com a tela bloqueada.");
    expect(html.indexOf("tela bloqueada")).toBeGreaterThan(html.indexOf("Copiar link"));
    // Dentro de “Outras opções”, não à vista (T85).
    expect(html.slice(0, html.indexOf("<details"))).not.toContain("tela bloqueada");
    expect(html).not.toContain("Reprodução em segundo plano");
  });

  it("não escreve nenhuma chave de armazenamento nem estado do aparelho", () => {
    expect(html).not.toContain("sereno-");
  });
});

describe("OpenButtons com outros links", () => {
  it("YouTube Music pede o rótulo próprio", () => {
    const html = render({ youtube: { id: "dQw4w9WgXcQ", start: 0, music: true } });
    expect(html).toContain("Abrir no YouTube Music");
    expect(html).toContain('href="https://music.youtube.com/watch?v=dQw4w9WgXcQ"');
    expect(html).toContain('href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"');
  });

  it("só com Spotify, o Spotify é o principal", () => {
    const html = render({ spotify: { id: "4uLU6hMCjMI75M1A2tKUQC" } });
    expect(html).toContain(
      '<a class="btn btn--primary btn--block" href="https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC"',
    );
    expect(html).not.toContain("youtube");
  });

  it("sem nenhum link não desenha nada (nem o aviso nem a dica)", () => {
    expect(render({})).toBe("");
  });
});

describe("CopyButton", () => {
  const html = renderToStaticMarkup(
    createElement(CopyButton, {
      text: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      labels: { copy: "Copiar link", copied: "Copiado", failed: "Não foi possível copiar" },
    }),
  );

  it("é um botão (não envia formulário) com o rótulo de copiar", () => {
    expect(html).toContain('<button class="btn btn--block" type="button">');
    expect(html).toContain("<span>Copiar link</span>");
  });

  it("o resultado é anunciado por uma região de status, vazia até copiar", () => {
    expect(html).toContain('<span class="visually-hidden" role="status"></span>');
  });

  it("a região de status fica fora do botão (dentro dele entraria no nome e seria lida duas vezes)", () => {
    const button = html.slice(html.indexOf("<button"), html.indexOf("</button>"));
    expect(button).not.toContain("status");
    expect(html.indexOf('role="status"')).toBeGreaterThan(html.indexOf("</button>"));
  });

  it("o texto a copiar não vai para o HTML do botão", () => {
    expect(html).not.toContain("youtube.com");
  });
});
