import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createT } from "@/i18n";
import { editPath, type MineEntry } from "../editor/myPlaylistsStore";
import { MyPlaylists, MyPlaylistsList, type MyPlaylistsLabels } from "./MyPlaylists";

const t = createT("pt-BR");
const labels: MyPlaylistsLabels = {
  title: t("home.mine"),
  hint: t("home.mineHint"),
  edit: t("home.edit"),
  open: t("home.open"),
  editNamed: t("home.editNamed"),
  openNamed: t("home.openNamed"),
  draft: t("home.draft"),
  untitled: t("home.untitled"),
};

const TOKEN = "k7Qx9mPz2LwRa1B2c3D4e5F6";
const entry = (over: Partial<MineEntry> = {}): MineEntry => ({
  title: "Dezembro",
  slug: "dezembro-k7qx9m2p",
  editUrl: editPath(TOKEN),
  published: true,
  updatedAt: "2026-10-28T12:00:00.000Z",
  ...over,
});
const render = (entries: MineEntry[]) =>
  renderToStaticMarkup(createElement(MyPlaylistsList, { entries, labels }));

describe("MyPlaylistsList", () => {
  it("sem playlists a seção não existe", () => {
    expect(render([])).toBe("");
  });

  it("publicada: título e os dois links, com nome para o leitor de tela", () => {
    const html = render([entry()]);
    expect(html).toContain(
      '<h2 class="section-title" id="mine-title">Minhas playlists neste aparelho</h2>',
    );
    expect(html).toContain('aria-labelledby="mine-title"');
    expect(html).toContain("<strong>Dezembro</strong>");
    expect(html).toContain(`href="/e/${TOKEN}"`);
    expect(html).toContain('aria-label="Editar “Dezembro”"');
    expect(html).toContain('href="/p/dezembro-k7qx9m2p"');
    expect(html).toContain('aria-label="Abrir “Dezembro”"');
    expect(html).not.toContain("Rascunho");
    expect(html).toContain("Esta lista fica só neste aparelho.");
  });

  it("rascunho: selo e só o link de editar (a página pública daria 404)", () => {
    const html = render([entry({ published: false, slug: "" })]);
    expect(html).toContain('<span class="badge">Rascunho</span>');
    expect(html).toContain(`href="/e/${TOKEN}"`);
    expect(html).not.toContain("/p/");
    expect(html).not.toContain(">Abrir<");
  });

  it("sem título usa o texto padrão, também no nome do link", () => {
    const html = render([entry({ title: "" })]);
    expect(html).toContain("<strong>Sem título</strong>");
    expect(html).toContain('aria-label="Editar “Sem título”"');
  });

  it("o título é texto, nunca marcação nem padrão de substituição", () => {
    const html = render([entry({ title: '<img src=x onerror=alert(1)> $& $1 "' })]);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt; $&amp; $1 &quot;");
    // O `$&` não pode ter sido trocado pelo "{title}" do modelo dentro do aria-label.
    expect(html).not.toContain("{title}");
    expect(html).toContain("Editar “&lt;img src=x onerror=alert(1)&gt; $&amp; $1 &quot;”");
  });

  it("uma linha por playlist, na ordem recebida", () => {
    const html = render([
      entry({ title: "Primeira" }),
      entry({ title: "Segunda", editUrl: editPath("AbCdEfGhIjKlMnOpQrStUvWx") }),
    ]);
    expect(html.match(/<li /g)).toHaveLength(2);
    expect(html.indexOf("Primeira")).toBeLessThan(html.indexOf("Segunda"));
  });
});

describe("MyPlaylists (no servidor)", () => {
  it("renderiza vazia: o que há no aparelho só se sabe depois da hidratação", () => {
    expect(renderToStaticMarkup(createElement(MyPlaylists, { labels }))).toBe("");
  });
});
