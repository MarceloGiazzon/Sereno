import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createT } from "@/i18n";
import { editPath, type MineEntry } from "../editor/myPlaylistsStore";
import type { OwnedItem } from "@/server/views/account";
import { ownedLabels } from "../account/labels";
import {
  HomePlaylists,
  MyPlaylists,
  MyPlaylistsList,
  type HomeAccount,
  type MyPlaylistsLabels,
} from "./MyPlaylists";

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

describe("HomePlaylists (M9, T125)", () => {
  const owned = (n: number, over: Partial<OwnedItem> = {}): OwnedItem => ({
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    slug: `conta-${n}-aaaa1111`,
    title: `Da conta ${n}`,
    status: "published",
    audience: "link",
    publicUrl: `https://sereno.example.com/p/conta-${n}-aaaa1111`,
    trackCount: n,
    updatedAt: "2026-12-01T12:00:00.000Z",
    ...over,
  });
  const account = (items: OwnedItem[], total = items.length, slugs?: string[]): HomeAccount => ({
    items,
    total,
    slugs: slugs ?? items.map((i) => i.slug),
    labels: {
      ...ownedLabels(t),
      title: t("account.mine"),
      seeAll: t("home.seeAll"),
      thisDevice: t("home.thisDevice"),
    },
  });
  const render = (entries: MineEntry[], acc: HomeAccount | null) =>
    renderToStaticMarkup(createElement(HomePlaylists, { entries, labels, account: acc }));

  it("sem conta, ou com a conta vazia, é a lista do aparelho de sempre", () => {
    const html = render([entry()], null);
    expect(html).toContain("Minhas playlists neste aparelho");
    expect(html).not.toContain("owned-title");
    expect(render([entry()], account([]))).toBe(html);
    expect(render([], account([]))).toBe("");
  });

  it("com a conta: a lista da conta primeiro, depois “Neste aparelho”", () => {
    const html = render([entry()], account([owned(1), owned(2)]));
    expect(html).toContain('<h2 class="section-title" id="owned-title">Minhas playlists</h2>');
    expect(html).toContain("<strong>Da conta 1</strong>");
    expect(html).toContain(`href="/e/${owned(1).id}"`);
    expect(html).toContain('<h2 class="section-title" id="mine-title">Neste aparelho</h2>');
    expect(html).not.toContain("Minhas playlists neste aparelho");
    expect(html.indexOf("owned-title")).toBeLessThan(html.indexOf("mine-title"));
    expect(html).not.toContain("Ver todas");
  });

  it("o que o aparelho guarda e a conta já tem (mesmo slug) não se repete", () => {
    const here = entry({ slug: "conta-1-aaaa1111", title: "Repetida" });
    const only = entry({
      slug: "so-aqui-bbbb2222",
      title: "Só aqui",
      editUrl: editPath("AbCdEfGhIjKlMnOpQrStUvWx"),
    });
    const html = render([here, only], account([owned(1)]));
    expect(html).not.toContain("Repetida");
    expect(html).toContain("<strong>Só aqui</strong>");
  });

  it("uma entrada do aparelho sem slug fica (não dá para saber se a conta a tem)", () => {
    const html = render(
      [entry({ slug: "", published: false, title: "Nova" })],
      account([owned(1)]),
    );
    expect(html).toContain("<strong>Nova</strong>");
  });

  it("tudo na conta: só a lista da conta, sem a seção “Neste aparelho”", () => {
    const html = render([entry({ slug: "conta-1-aaaa1111" })], account([owned(1)]));
    expect(html).toContain("owned-title");
    expect(html).not.toContain("mine-title");
  });

  it("a página corta a lista; o resto vai para “Ver todas (N)” em /conta", () => {
    const html = render([], account([owned(1), owned(2)], 7));
    expect(html).toMatch(/<a class="btn btn--ghost btn--sm" href="\/conta">Ver todas \(7\)<\/a>/);
    expect(html.match(/<li /g)).toHaveLength(2);
  });

  it("os slugs da conta toda valem, mesmo os que a página não mostra", () => {
    const hidden = entry({ slug: "escondida-cccc3333", title: "Escondida" });
    const html = render(
      [hidden],
      account([owned(1)], 9, ["conta-1-aaaa1111", "escondida-cccc3333"]),
    );
    expect(html).not.toContain("Escondida");
  });
});
