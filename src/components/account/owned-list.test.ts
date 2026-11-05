import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createT } from "@/i18n";
import type { OwnedItem } from "@/server/views/account";
import { ownedLabels } from "./labels";
import { OwnedList, fillTitle } from "./OwnedList";

const ID = "3f2b8c1e-5d4a-4e7b-9c0d-1a2b3c4d5e6f";
const item = (over: Partial<OwnedItem> = {}): OwnedItem => ({
  id: ID,
  slug: "dezembro-k7qx9m2p",
  title: "Dezembro",
  status: "published",
  audience: "link",
  publicUrl: "https://sereno.example.com/p/dezembro-k7qx9m2p",
  trackCount: 12,
  updatedAt: "2026-12-01T12:00:00.000Z",
  ...over,
});
const render = (items: OwnedItem[], locale: "pt-BR" | "es" | "en" = "pt-BR") =>
  renderToStaticMarkup(createElement(OwnedList, { items, labels: ownedLabels(createT(locale)) }));

describe("fillTitle", () => {
  it("troca {title} e trata o título como texto, nunca como padrão de substituição", () => {
    expect(fillTitle("Editar “{title}”", "Dez")).toBe("Editar “Dez”");
    expect(fillTitle("Editar “{title}”", "$& $1 $`")).toBe("Editar “$& $1 $`”");
  });
});

describe("OwnedList", () => {
  it("publicada: título, selo, faixas e os dois links, com nome para o leitor de tela", () => {
    const html = render([item()]);
    expect(html).toContain("<strong>Dezembro</strong>");
    expect(html).toContain('<span class="badge badge--accent">Publicada</span>');
    expect(html).toContain("12 faixas");
    expect(html).toContain(`href="/e/${ID}"`);
    expect(html).toContain('aria-label="Editar “Dezembro”"');
    expect(html).toContain('href="https://sereno.example.com/p/dezembro-k7qx9m2p"');
    expect(html).toContain('aria-label="Abrir “Dezembro”"');
    expect(html).not.toContain("Só convidados");
  });

  it("rascunho sem título: texto padrão, selo neutro, 0 faixas e só o editar", () => {
    const html = render([item({ title: "", status: "draft", publicUrl: null, trackCount: 0 })]);
    expect(html).toContain("<strong>Sem título</strong>");
    expect(html).toContain('<span class="badge">Rascunho</span>');
    expect(html).toContain("0 faixas");
    expect(html).toContain('aria-label="Editar “Sem título”"');
    expect(html).not.toContain(">Abrir<");
  });

  it("uma faixa no singular", () => {
    expect(render([item({ trackCount: 1 })])).toContain("1 faixa<");
    expect(render([item({ trackCount: 1 })])).not.toContain("1 faixas");
  });

  it("pausada e removida têm o selo de aviso; só convidados ganha o seu selo", () => {
    expect(render([item({ status: "paused" })])).toContain(
      '<span class="badge badge--warn">Pausada</span>',
    );
    expect(render([item({ status: "removed", publicUrl: null })])).toContain(
      '<span class="badge badge--warn">Removida</span>',
    );
    expect(render([item({ audience: "invite" })])).toContain(
      '<span class="badge">Só convidados</span>',
    );
  });

  it("o título é texto: marcação e padrão de substituição não passam", () => {
    const html = render([item({ title: '<img src=x onerror=alert(1)> $& "' })]);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt; $&amp; &quot;");
    expect(html).not.toContain("{title}");
  });

  it("uma linha por playlist, na ordem recebida, cada uma com a sua chave", () => {
    const other = item({ id: "aaaaaaaa-5d4a-4e7b-9c0d-1a2b3c4d5e6f", title: "Outra" });
    const html = render([item(), other]);
    expect(html.match(/<li /g)).toHaveLength(2);
    expect(html.indexOf("Dezembro")).toBeLessThan(html.indexOf("Outra"));
    expect(html).toContain(`href="/e/${other.id}"`);
  });

  it("lista vazia: nenhuma linha", () => {
    expect(render([])).not.toContain("<li");
  });

  it("os selos e as faixas existem nas três línguas", () => {
    expect(render([item({ status: "draft", publicUrl: null })], "es")).toContain("Borrador");
    expect(render([item({ status: "paused" })], "en")).toContain("Paused");
    expect(render([item({ trackCount: 3 })], "en")).toContain("3 tracks");
  });
});
