import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createT } from "@/i18n";
import type { AdminView } from "@/server/views/admin";
import { AdminScreen } from "./AdminScreen";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

// Os botões são trocados por marcadores com as props recebidas (o que eles fazem no navegador foi
// visto lá): aqui se confere o que a tela mostra e o que entrega a cada botão.
vi.mock("./AdminButton", () => ({
  AdminButton: (p: {
    token: string;
    playlistId: string;
    action: string;
    reportId?: string;
    label: string;
    primary?: boolean;
  }) =>
    createElement("i", {
      "data-admin-button": [
        p.action,
        p.playlistId,
        p.reportId ?? "-",
        p.label,
        p.token,
        p.primary ? "P" : "-",
      ].join("|"),
    }),
}));

const t = createT("pt-BR");
const TOKEN = "moderacao-0123456789-abcdefghij";
const ID_A = "00000000-0000-4000-8000-00000000000a";
const ID_B = "00000000-0000-4000-8000-00000000000b";

const render = (view: AdminView) =>
  renderToStaticMarkup(createElement(AdminScreen, { view, token: TOKEN, t, locale: "pt-BR" }));

const buttons = (html: string) =>
  [...html.matchAll(/data-admin-button="([^"]*)"/g)].map((m) => (m[1] ?? "").split("|"));

const empty: AdminView = { openCount: 0, truncated: false, playlists: [], removed: [] };

describe("sem nada a moderar", () => {
  const html = render(empty);

  it("diz que não há denúncia aberta nem playlist removida, e não tem botão", () => {
    expect(html).toContain("Moderação");
    expect(html).toContain("Nenhuma denúncia aberta.");
    expect(html).toContain("Nenhuma playlist removida.");
    expect(html).toContain("Em aberto: 0");
    expect(buttons(html)).toEqual([]);
  });
});

describe("com denúncias abertas", () => {
  const view: AdminView = {
    openCount: 3,
    truncated: false,
    playlists: [
      {
        id: ID_A,
        slug: "lista-a",
        title: "Lista A",
        status: "published",
        reports: [
          {
            id: "r1",
            reason: "copyright",
            details: "a letra é minha",
            createdAt: "2026-12-01T13:05:00.000Z",
          },
          { id: "r2", reason: "spam", details: null, createdAt: "2026-12-02T09:30:00.000Z" },
        ],
      },
      {
        id: ID_B,
        slug: "lista-b",
        title: "Lista B",
        status: "removed",
        reports: [
          { id: "r3", reason: "offensive", details: null, createdAt: "2026-12-03T00:00:00.000Z" },
        ],
      },
    ],
    removed: [],
  };
  const html = render(view);

  it("mostra o título, o motivo em português, os detalhes e a data em UTC", () => {
    for (const text of [
      "Lista A",
      "Lista B",
      "Direitos autorais",
      "Spam ou golpe",
      "Conteúdo ofensivo ou perigoso",
    ]) {
      expect(html, text).toContain(text);
    }
    expect(html).toContain("a letra é minha");
    expect(html).toContain("Sem detalhes.");
    expect(html).toMatch(/1 de dez\. de 2026,? 13:05 UTC/);
    expect(html).toContain("Em aberto: 3");
  });

  it("a publicada oferece remover (principal) e a removida, restaurar", () => {
    const all = buttons(html);
    const byAction = (action: string, playlist: string) =>
      all.filter(([a, p]) => a === action && p === playlist);
    expect(byAction("remove", ID_A)).toEqual([
      ["remove", ID_A, "-", "Remover a playlist", TOKEN, "P"],
    ]);
    expect(byAction("restore", ID_B)).toEqual([
      ["restore", ID_B, "-", "Restaurar a playlist", TOKEN, "-"],
    ]);
    expect(byAction("remove", ID_B)).toEqual([]);
    expect(byAction("restore", ID_A)).toEqual([]);
  });

  it("cada denúncia tem o seu 'Marcar como resolvida', com o id da denúncia e o da playlist dela", () => {
    const resolves = buttons(html).filter(([a]) => a === "resolve-report");
    expect(resolves).toEqual([
      ["resolve-report", ID_A, "r1", "Marcar como resolvida", TOKEN, "-"],
      ["resolve-report", ID_A, "r2", "Marcar como resolvida", TOKEN, "-"],
      ["resolve-report", ID_B, "r3", "Marcar como resolvida", TOKEN, "-"],
    ]);
  });

  it("a playlist abre em outra aba, sem mandar Referer (a URL desta página leva o token)", () => {
    const links = [...html.matchAll(/<a [^>]*href="\/p\/([^"]*)"[^>]*>/g)];
    expect(links.map((m) => m[1])).toEqual(["lista-a", "lista-b"]);
    for (const [tag] of links) {
      expect(tag).toContain('target="_blank"');
      expect(tag).toMatch(/rel="[^"]*noreferrer[^"]*"/);
    }
  });

  it("a lista de denúncias não leva marcadores", () => {
    expect(html).toMatch(/<ul[^>]*list-style:none/);
  });

  it("não há aviso de corte quando tudo foi carregado", () => {
    expect(html).not.toContain("Mostrando as");
  });
});

describe("texto digitado por quem denuncia", () => {
  it("é sempre texto: HTML e scripts aparecem como são, nunca viram marcação", () => {
    const attack = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
    const html = render({
      ...empty,
      openCount: 1,
      playlists: [
        {
          id: ID_A,
          slug: "lista-a",
          title: '<b onmouseover="x">Título</b>',
          status: "published",
          reports: [
            { id: "r1", reason: "spam", details: attack, createdAt: "2026-12-01T00:00:00.000Z" },
          ],
        },
      ],
    });
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<b onmouseover");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(html).toContain("&lt;script&gt;alert(2)&lt;/script&gt;");
  });

  it("quebras de linha e palavras compridas não estouram o cartão", () => {
    const html = render({
      ...empty,
      openCount: 1,
      playlists: [
        {
          id: ID_A,
          slug: "lista-a",
          title: "A",
          status: "published",
          reports: [
            {
              id: "r1",
              reason: "other",
              details: "linha 1\nlinha 2",
              createdAt: "2026-12-01T00:00:00.000Z",
            },
          ],
        },
      ],
    });
    expect(html).toMatch(/white-space:pre-wrap;overflow-wrap:anywhere/);
  });
});

describe("removidas e corte", () => {
  const view: AdminView = {
    openCount: 250,
    truncated: true,
    playlists: [
      {
        id: ID_A,
        slug: "lista-a",
        title: "Lista A",
        status: "published",
        reports: [
          { id: "r1", reason: "spam", details: null, createdAt: "2026-12-01T00:00:00.000Z" },
        ],
      },
    ],
    removed: [
      { id: ID_B, slug: "lista-b", title: "Lista B", removedAt: "2026-12-04T10:15:00.000Z" },
    ],
  };
  const html = render(view);

  it("avisa que a página mostra só parte das denúncias, com quantas mostra", () => {
    expect(html).toContain("Em aberto: 250");
    expect(html).toContain("Mostrando as 1 mais antigas. Resolva estas para ver as outras.");
  });

  it("a removida sem denúncia aberta aparece na sua seção, com a data e o botão de restaurar", () => {
    expect(html).toContain("Playlists removidas");
    expect(html).toContain("Lista B");
    expect(html).toMatch(/Removida em 4 de dez\. de 2026,? 10:15 UTC/);
    expect(html).not.toContain("Nenhuma playlist removida.");
    expect(buttons(html).filter(([a]) => a === "restore")).toEqual([
      ["restore", ID_B, "-", "Restaurar a playlist", TOKEN, "-"],
    ]);
  });

  it("removida sem data de remoção: mostra o nome e o botão, sem a linha da data", () => {
    const noDate = render({
      ...empty,
      removed: [{ id: ID_B, slug: "lista-b", title: "Lista B", removedAt: null }],
    });
    expect(noDate).toContain("Lista B");
    expect(noDate).not.toContain("Removida em");
    expect(buttons(noDate)).toHaveLength(1);
  });
});
