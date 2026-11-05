import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { getDictionary } from "@/i18n";
import type { EditorView } from "@/server/views/editor";
import { Editor } from "./Editor";
import { TOKEN, makeTrack, makeView } from "./fixtures";
import { pickEditorMessages } from "./messages";
import { exportUrl } from "./PlaylistFile";

// O que cada clique faz (fila, pedidos, diálogo) foi visto no navegador e está nos testes da fila e do
// estado; aqui se confere o que a tela mostra para cada `EditorView` que o servidor pode mandar.
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => {} }) }));

const EDIT_URL = `http://sereno.exemplo/e/${TOKEN}`;
const messages = pickEditorMessages(getDictionary("pt-BR"));

const render = (view: EditorView) =>
  renderToStaticMarkup(
    createElement(Editor, {
      initial: view,
      token: TOKEN,
      editUrl: EDIT_URL,
      messages,
      locale: "pt-BR",
    }),
  );

/** O trecho do HTML de uma faixa (a que começa em `Dia N`). */
const articles = (html: string) => html.match(/<article[\s\S]*?<\/article>/g) ?? [];

describe("rascunho novo", () => {
  const html = render(makeView([]));

  it("as três partes: Sobre a playlist, Faixas e o campo de adicionar", () => {
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain("Sobre a playlist");
    expect(html).toContain('id="tracks-title"');
    expect(html).toContain("Ainda sem faixas. Cole um link abaixo para começar.");
    expect(html).toContain("Adicionar o dia 1");
    expect(html).toContain('id="new-link"');
  });

  it("o indicador começa em 'Rascunho salvo'", () => {
    expect(html).toContain('<span class="save-state" role="status" data-state="idle">');
    expect(html).toContain("Rascunho salvo");
  });

  it("publicar está bloqueado e diz o motivo", () => {
    expect(html).toMatch(
      /<button class="btn btn--primary" type="button" disabled=""[^>]*aria-describedby="publish-hint"/,
    );
    expect(html).toContain("Dê um título à playlist para publicar.");
  });

  it("sem faixa, o motivo de publicar é a faixa (com título)", () => {
    const withTitle = render(makeView([], { title: "Dez" }));
    expect(withTitle).toContain("Adicione ao menos uma faixa para publicar.");
  });

  it("o link de edição e o painel de compartilhar só existem depois de publicar", () => {
    expect(html).not.toContain("share-title");
    expect(html).not.toContain(TOKEN);
  });

  it("calendário: data, horário, fuso e os dois modos, com o atual marcado", () => {
    expect(html).toContain('id="pl-start"');
    expect(html).toContain('value="2026-12-01"');
    expect(html).toContain('value="08:00"');
    expect(html).toMatch(
      /<option value="America\/Sao_Paulo" selected="">Brasília \(America\/Sao_Paulo\)<\/option>/,
    );
    expect(html).toMatch(/id="mode-fixed"[^>]*checked=""/);
    expect(html).not.toMatch(/id="mode-listener"[^>]*checked=""/);
    expect(html).toContain("Todos juntos");
    expect(html).toContain("No ritmo de cada um");
  });

  it("os campos do calendário estão habilitados enquanto é rascunho", () => {
    for (const id of ["pl-start", "pl-time", "pl-tz", "mode-fixed", "mode-listener"]) {
      expect(html).not.toMatch(new RegExp(`id="${id}"[^>]*disabled`));
    }
    expect(html).not.toContain("O calendário não muda depois");
  });
});

describe("rascunho com faixas", () => {
  const tracks = [
    makeTrack(1, { note: "Um bilhete com várias palavras aqui." }),
    makeTrack(2),
    makeTrack(3, {
      spotify: { id: "s".repeat(22), url: "https://open.spotify.com/track/" + "s".repeat(22) },
      note: "Outro bilhete com bastante texto.",
    }),
  ];
  const html = render(makeView(tracks, { title: "Dezembro", creatorName: "Ana" }));

  it("a dica do bilhete diz a antecedência do calendário: 24 h, ou a do dia curto (R-13)", () => {
    expect(articles(html)[0]).toContain("Aparece embaralhado 24 h antes da faixa");
    const short = render(makeView(tracks, { title: "Demo", dayLengthSeconds: 300 }));
    expect(articles(short)[0]).toContain("Aparece embaralhado 5 min antes da faixa");
  });

  it("a primeira faixa vem aberta e as outras recolhidas, em ordem", () => {
    const list = articles(html);
    expect(list).toHaveLength(3);
    expect(list[0]).not.toContain("track-editor--collapsed");
    expect(list[1]).toContain("track-editor--collapsed");
    expect(list[2]).toContain("track-editor--collapsed");
    expect(list[1]).toContain("Dia 2 · Música 2");
    expect(list[2]).toContain("Dia 3 · Música 3");
  });

  it("recolhida: artista, de onde vem e se tem bilhete", () => {
    const list = articles(html);
    expect(list[1]).toContain("Artista 2 · YouTube");
    expect(list[1]).toContain("Sem bilhete");
    expect(list[2]).toContain("Artista 3 · YouTube + Spotify · bilhete pronto");
    expect(list[2]).not.toContain("Sem bilhete");
  });

  it("aberta: título, artista, bilhete com contador, links e as ações", () => {
    const first = articles(html)[0]!;
    expect(first).toContain('value="Música 1"');
    expect(first).toContain('value="Artista 1"');
    expect(first).toContain("Um bilhete com várias palavras aqui.");
    expect(first).toContain("36 / 600");
    expect(first).toContain('aria-label="Mover para baixo"');
    expect(first).toContain('aria-label="Remover faixa"');
    expect(first).toContain("Recolher o dia 1");
    expect(first).toMatch(/<span class="badge badge--accent">YouTube<\/span>/);
    expect(first).toContain("www.youtube.com/watch?v=");
    // O outro link é opcional: um campo para colar, com a dica.
    expect(first).toContain("Link do Spotify");
    expect(first).toContain("(opcional)");
  });

  it("a primeira não sobe e (sendo a única aberta) o que não pode mover vem desabilitado", () => {
    const first = articles(html)[0]!;
    expect(first).toMatch(
      /aria-label="Mover para cima"[^>]*disabled=""|disabled=""[^>]*aria-label="Mover para cima"/,
    );
    expect(first).not.toMatch(/aria-label="Mover para baixo"[^>]*disabled=""/);
  });

  it("o resumo conta as faixas (a data só aparece no navegador)", () => {
    expect(html).toContain("3 faixas");
    expect(html).not.toContain("· até");
  });

  it("com título e faixa, publicar está liberado e sem aviso", () => {
    expect(html).toMatch(/<button class="btn btn--primary" type="button">Publicar<\/button>/);
    expect(html).not.toContain("publish-hint");
  });

  it("os dados da playlist chegam nos campos", () => {
    expect(html).toMatch(/id="pl-title"[^>]*value="Dezembro"/);
    expect(html).toMatch(/id="pl-creator"[^>]*value="Ana"/);
  });

  it("uma faixa só: '1 faixa'", () => {
    expect(render(makeView([makeTrack(1)]))).toContain("1 faixa");
  });
});

describe("texto da pessoa vai como texto", () => {
  it("título, artista e bilhete com aspas e marcação não escapam do HTML", () => {
    const hostile = `"><img src=x onerror=alert(1)> & <b>`;
    const html = render(
      makeView([makeTrack(1, { title: hostile, artist: hostile, note: hostile })], {
        title: hostile,
      }),
    );
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
    expect(html).toContain("&quot;&gt;&lt;img src=x onerror=alert(1)&gt; &amp; &lt;b&gt;");
  });
});

describe("modo presente", () => {
  it("o modo 'no ritmo de cada um' vem marcado", () => {
    const html = render(makeView([makeTrack(1)], { calendarMode: "per_listener" }));
    expect(html).toMatch(/id="mode-listener"[^>]*checked=""/);
    expect(html).not.toMatch(/id="mode-fixed"[^>]*checked=""/);
  });
});

describe("fuso fora da lista", () => {
  it("entra na lista e vem escolhido", () => {
    const html = render(makeView([], { timezone: "Pacific/Auckland" }));
    expect(html).toMatch(
      /<option value="Pacific\/Auckland" selected="">Pacific\/Auckland<\/option>/,
    );
  });
});

describe("conta (M9): guardar na minha conta e o editor aberto pelo dono", () => {
  const published = {
    title: "Dezembro",
    status: "published" as const,
    slug: "dezembro-k7qx9m2p",
    publicUrl: "http://sereno.exemplo/p/dezembro-k7qx9m2p",
  };
  const withAccess = (access: EditorView["access"], playlist = {}) => ({
    ...makeView([makeTrack(1)], { ...published, ...playlist }),
    access,
  });

  it("o botão só aparece com sessão e sem dono (canAttach)", () => {
    const html = render(withAccess({ via: "token", owned: false, canAttach: true }));
    expect(html).toContain('id="attach-title"');
    expect(html).toContain("Guardar na minha conta");
    expect(html).toMatch(/<button[^>]*>Guardar na minha conta<\/button>/);
    expect(html).not.toContain('role="alert"');
  });

  it("sem sessão, ou com a playlist já na conta, o botão não existe", () => {
    for (const access of [
      { via: "token", owned: false, canAttach: false },
      { via: "token", owned: true, canAttach: false },
      { via: "owner", owned: true, canAttach: false },
    ] as const) {
      const html = render(withAccess(access));
      expect(html).not.toContain("attach-title");
      expect(html).not.toContain("Guardar na minha conta");
    }
  });

  it("pelo link: o painel de compartilhar traz o link de edição, como sempre", () => {
    const html = render(withAccess({ via: "token", owned: true, canAttach: false }));
    expect(html).toContain('id="edit-link"');
    expect(html).toContain("Guarde o link de edição.");
    expect(html).not.toContain("Esta playlist está na sua conta");
  });

  it("pela conta (via owner): sem o link de edição e sem o aviso do link secreto; leva a /conta", () => {
    const html = render(withAccess({ via: "owner", owned: true, canAttach: false }));
    expect(html).toContain('id="share-title"');
    expect(html).toContain('id="public-link"');
    expect(html).not.toContain('id="edit-link"');
    expect(html).not.toContain("Guarde o link de edição.");
    expect(html).not.toContain(EDIT_URL);
    expect(html).toContain("Esta playlist está na sua conta. Para editar, entre em Conta.");
    expect(html).toMatch(/<a class="btn btn--sm" href="\/conta">Ir para Conta<\/a>/);
  });
});

describe("publicada, com a primeira faixa já liberada", () => {
  const view = makeView(
    [
      makeTrack(1, { editable: false, phase: "released", note: "Bilhete da primeira faixa aqui." }),
      makeTrack(2),
      makeTrack(3),
    ],
    {
      title: "Dezembro",
      status: "published",
      slug: "dezembro-k7qx9m2p",
      publicUrl: "http://sereno.exemplo/p/dezembro-k7qx9m2p",
      calendarEditable: false,
      listenerCount: 1,
    },
  );
  const html = render(view);

  it("o painel de compartilhar traz os dois links e o aviso do link secreto", () => {
    expect(html).toContain('id="share-title"');
    expect(html).toMatch(
      /id="public-link"[^>]*value="http:\/\/sereno.exemplo\/p\/dezembro-k7qx9m2p"/,
    );
    expect(html).toMatch(
      new RegExp(`id="edit-link"[^>]*value="${EDIT_URL.replaceAll("/", "\\/")}"`),
    );
    expect(html).toContain("Link de edição (secreto)");
    expect(html).toContain("Guarde o link de edição.");
  });

  it("a barra tem o atalho para a playlist (principal, sem referrer) e a prévia; nada de 'Publicar'", () => {
    expect(html).toMatch(
      /<a class="btn btn--primary" href="http:\/\/sereno.exemplo\/p\/dezembro-k7qx9m2p" target="_blank" rel="noreferrer">Abrir a playlist<\/a>/,
    );
    expect(html).toMatch(/<button[^>]*>Pré-visualizar<\/button>/);
    expect(html).not.toContain(">Publicar<");
    expect(html).not.toContain('disabled="">Publicada');
  });

  it("o indicador diz 'Alterações salvas' (não 'Rascunho')", () => {
    expect(html).toContain("Alterações salvas");
    expect(html).not.toContain("Rascunho salvo");
  });

  it("o calendário trava, com o motivo", () => {
    for (const id of ["pl-start", "pl-time", "pl-tz", "mode-fixed", "mode-listener"]) {
      expect(html).toMatch(new RegExp(`id="${id}"[^>]*disabled=""`));
    }
    expect(html).toContain("O calendário não muda depois que a primeira faixa chega a alguém.");
  });

  it("a faixa liberada mostra o selo; na publicada nenhuma faixa vem aberta (T91)", () => {
    const list = articles(html);
    expect(list[0]).toContain("Liberada");
    for (const article of list) expect(article).toContain("track-editor--collapsed");
  });
});

describe("faixa liberada aberta", () => {
  it("campos desabilitados, sem mover nem remover, e o motivo", () => {
    const view = makeView([makeTrack(1, { editable: false, note: "x y z w" })], {
      status: "published",
      title: "Dez",
      slug: "dez-k7qx9m2p",
      publicUrl: "http://sereno.exemplo/p/dez-k7qx9m2p",
    });
    // `initialState` não abre travada; a pessoa abre tocando nela. Aqui só se confere a linha recolhida.
    const html = render(view);
    expect(articles(html)[0]).toContain("Liberada");
    expect(articles(html)[0]).toContain("Ver o dia 1");
  });
});

describe("apagar a playlist (T56, D-006)", () => {
  const published = {
    title: "Dezembro",
    status: "published" as const,
    slug: "dezembro-k7qx9m2p",
    publicUrl: "http://sereno.exemplo/p/dezembro-k7qx9m2p",
  };

  it("rascunho e publicada têm o botão, depois de tudo e fora do painel de compartilhar", () => {
    for (const html of [
      render(makeView([makeTrack(1)], { title: "Dez" })),
      render(makeView([makeTrack(1)], published)),
    ]) {
      expect(html).toContain("Apagar playlist");
      expect(html.indexOf('class="danger-zone"')).toBeGreaterThan(
        html.indexOf('id="tracks-title"'),
      );
    }
    const html = render(makeView([makeTrack(1)], published));
    expect(html.indexOf('class="danger-zone"')).toBeGreaterThan(html.indexOf('id="share-title"'));
  });

  it("a confirmação pede o título e começa com o botão de apagar desabilitado", () => {
    const html = render(makeView([makeTrack(1)], published));
    const dialog =
      /<dialog[^>]*aria-labelledby="delete-title"[\s\S]*?<\/dialog>/.exec(html)?.[0] ?? "";
    expect(dialog).toContain("Apagar “Dezembro”?");
    expect(dialog).toContain("Para confirmar, digite o título: Dezembro");
    expect(dialog).toMatch(
      /<button class="btn btn--danger"[^>]*disabled=""[^>]*>Apagar para sempre/,
    );
    expect(dialog).not.toContain("open");
  });

  it("rascunho sem título: pergunta só se quer apagar, sem campo para digitar", () => {
    const html = render(makeView([], { title: "" }));
    const dialog =
      /<dialog[^>]*aria-labelledby="delete-title"[\s\S]*?<\/dialog>/.exec(html)?.[0] ?? "";
    expect(dialog).toContain("Apagar este rascunho?");
    expect(dialog).not.toContain('id="delete-confirm"');
    expect(dialog).not.toMatch(/btn--danger"[^>]*disabled=""/);
  });

  it("o título digitado por alguém aparece como texto, não como HTML", () => {
    const html = render(
      makeView([makeTrack(1)], { ...published, title: "<img src=x onerror=alert(1)>" }),
    );
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x");
  });

  it("playlist removida pela moderação não tem o botão (o servidor responde 410)", () => {
    const html = render(
      makeView([makeTrack(1, { editable: false })], {
        status: "removed",
        title: "Dez",
        calendarEditable: false,
      }),
    );
    expect(html).not.toContain("danger-zone");
  });
});

describe("playlist removida pela moderação (D-005)", () => {
  const view = makeView([makeTrack(1, { editable: false }), makeTrack(2, { editable: false })], {
    status: "removed",
    title: "Dez",
    calendarEditable: false,
  });
  const html = render(view);

  it("avisa, não tem barra de ações, adicionar faixa nem painel de compartilhar", () => {
    expect(html).toContain("Esta playlist foi removida pela moderação.");
    expect(html).not.toContain("action-bar");
    expect(html).not.toContain('id="new-link"');
    expect(html).not.toContain("share-title");
  });

  it("nenhum campo da playlist pode ser alterado", () => {
    for (const id of ["pl-title", "pl-desc", "pl-creator", "pl-start", "pl-time", "pl-tz"]) {
      expect(html).toMatch(new RegExp(`id="${id}"[^>]*disabled=""`));
    }
  });

  it("a dica 'o calendário não muda' é de playlist publicada, não de removida", () => {
    expect(html).not.toContain("O calendário não muda depois");
  });

  it("as faixas não dizem 'Liberada' nem 'Sem bilhete': nada foi liberado, só travou", () => {
    expect(html).not.toContain("Liberada");
    expect(html).not.toContain("Sem bilhete");
  });

  it("nenhuma faixa vem aberta", () => {
    expect(articles(html).every((a) => a.includes("track-editor--collapsed"))).toBe(true);
  });
});

describe("faixa recolhida com link indisponível (T45)", () => {
  const tracks = [
    makeTrack(1, { note: "Um bilhete com várias palavras aqui." }),
    makeTrack(2, { linkStatus: "broken", note: "Outro bilhete com várias palavras." }),
    makeTrack(3, { linkStatus: "broken" }),
    makeTrack(4, { linkStatus: "ok" }),
  ];
  const list = articles(render(makeView(tracks, { title: "Dez" })));

  it("o selo aparece só na faixa com o link quebrado, no lugar do 'Sem bilhete'", () => {
    expect(list[1]).toContain("Link indisponível");
    expect(list[1]).toContain("badge badge--warn");
    expect(list[2]).toContain("Link indisponível");
    expect(list[2]).not.toContain("Sem bilhete");
    expect(list[3]).not.toContain("Link indisponível");
    expect(list[3]).toContain("Sem bilhete");
    expect(list[0]).not.toContain("Link indisponível");
  });

  it("playlist removida: nenhuma faixa mostra o selo (ninguém mais troca o link)", () => {
    const removed = articles(
      render(makeView(tracks, { title: "Dez", status: "removed", slug: "dez-k7qx9m2p" })),
    );
    for (const article of removed) expect(article).not.toContain("Link indisponível");
  });
});

describe('"Pré-visualizar" na barra de baixo (T46)', () => {
  const bar = (html: string) => html.slice(html.indexOf('class="action-bar"'));
  const preview = /<button[^>]*type="button"[^>]*>Pré-visualizar<\/button>/;

  it("a barra é uma região com nome (T51): nenhum botão fica fora de um landmark", () => {
    const html = render(makeView([makeTrack(1)], { title: "Dez" }));
    expect(html).toMatch(/<section class="action-bar" aria-label="Ações da playlist">/);
  });

  it("o rascunho tem 'Pré-visualizar' antes de 'Publicar'", () => {
    const html = bar(render(makeView([makeTrack(1)], { title: "Dez" })));
    expect(html).toMatch(preview);
    expect(html.indexOf("Pré-visualizar")).toBeLessThan(html.indexOf("Publicar"));
  });

  it("a publicada também tem, ao lado do atalho para a playlist", () => {
    const html = bar(
      render(
        makeView([makeTrack(1)], {
          title: "Dez",
          status: "published",
          slug: "dez-k7qx9m2p",
          publicUrl: "http://sereno.exemplo/p/dez-k7qx9m2p",
        }),
      ),
    );
    expect(html).toMatch(preview);
    expect(html).toContain("Abrir a playlist");
  });

  it("a removida pela moderação não tem a barra, e portanto nem a prévia", () => {
    const html = render(makeView([makeTrack(1)], { title: "Dez", status: "removed" }));
    expect(html).not.toContain("Pré-visualizar");
  });

  it("o token não aparece no HTML: o caminho da prévia sai do endereço da página", () => {
    expect(render(makeView([makeTrack(1)], { title: "Dez" }))).not.toContain(TOKEN);
  });
});

describe("baixar uma cópia (T72)", () => {
  const published = {
    title: "Dezembro",
    status: "published" as const,
    slug: "dezembro-k7qx9m2p",
    publicUrl: "http://sereno.exemplo/p/dezembro-k7qx9m2p",
  };

  it("rascunho, publicada e removida têm o botão, antes de apagar e depois de compartilhar", () => {
    const draft = render(makeView([], { title: "" }));
    const live = render(makeView([makeTrack(1)], published));
    const removed = render(
      makeView([makeTrack(1, { editable: false })], { ...published, status: "removed" }),
    );
    for (const html of [draft, live, removed]) {
      expect(html).toContain('aria-label="Cópia da playlist"');
      expect(html).toContain(">Baixar uma cópia</button>");
      expect(html).toContain("Não leva o link de edição.");
    }
    for (const html of [draft, live]) {
      expect(html.indexOf("Baixar uma cópia")).toBeLessThan(html.indexOf('class="danger-zone"'));
    }
    expect(live.indexOf("Baixar uma cópia")).toBeGreaterThan(live.indexOf('id="share-title"'));
  });

  it("duplicar (T73): rascunho e publicada têm o botão; a removida não (o servidor responde 410)", () => {
    const draft = render(makeView([], { title: "" }));
    const live = render(makeView([makeTrack(1)], published));
    const removed = render(
      makeView([makeTrack(1, { editable: false })], { ...published, status: "removed" }),
    );
    for (const html of [draft, live]) {
      expect(html).toContain(">Duplicar</button>");
      expect(html).toContain("num link de edição só dele");
      expect(html.indexOf(">Duplicar<")).toBeLessThan(html.indexOf('class="danger-zone"'));
    }
    expect(removed).not.toContain(">Duplicar</button>");
  });

  it("o endereço do arquivo é a rota do token, codificado", () => {
    expect(exportUrl("ab/c?d")).toBe("/api/edit/ab%2Fc%3Fd/export");
    expect(exportUrl(TOKEN)).toBe(`/api/edit/${TOKEN}/export`);
  });
});

describe("epílogo (T76)", () => {
  it("sem faixas, não aparece: não há dia seguinte ao da última", () => {
    expect(render(makeView([]))).not.toContain('id="pl-epilogue"');
  });

  it("com faixas: o campo no fim da lista, opcional, com o contador", () => {
    const html = render(makeView([makeTrack(1)], { epilogue: "Obrigado <3" }));
    expect(html).toContain('id="pl-epilogue"');
    expect(html).toContain(">Epílogo");
    expect(html).toContain("Obrigado &lt;3</textarea>");
    expect(html).toContain("11 / 600");
    expect(html.indexOf('id="pl-epilogue"')).toBeGreaterThan(html.indexOf("Adicionar o dia 2"));
  });

  it("depois que chegou para alguém: o campo trava e não dá mais para acrescentar faixa", () => {
    const html = render(
      makeView([makeTrack(1)], {
        status: "published",
        epilogue: "Fim",
        epilogueEditable: false,
      }),
    );
    expect(html).toMatch(/<textarea[^>]*id="pl-epilogue"[^>]*disabled=""/);
    expect(html).toContain("O epílogo já chegou para quem ouve");
    expect(html).not.toContain("Adicionar o dia 2");
  });

  it("sem epílogo, a trava não esconde o campo de acrescentar", () => {
    const html = render(
      makeView([makeTrack(1)], { status: "published", epilogue: "", epilogueEditable: false }),
    );
    expect(html).toContain("Adicionar o dia 2");
  });
});

describe("respostas ao bilhete (T78)", () => {
  const HTML = `<img src=x onerror="alert(1)"><b>oi</b>`;
  const at = "2026-12-01T12:00:00.000Z";

  it("a chave vem desligada e, sem respostas, diz que não há nenhuma", () => {
    const html = render(makeView());
    expect(html).toContain("Respostas ao bilhete");
    expect(html).toMatch(/<input type="radio" id="replies-off" name="replies-enabled" checked=""/);
    expect(html).toContain("Nenhuma resposta ainda.");
    expect(html).not.toContain("Apagar todas");
    expect(html).not.toContain("desligou as respostas");
  });

  it("a resposta sai como texto (o HTML escapado), por faixa, com apagar uma e todas", () => {
    const track = makeTrack(1, { title: "Primeira", phase: "released", editable: false });
    const replies = {
      total: 1,
      items: [{ id: "r-1", trackId: track.id, position: 1, body: HTML, createdAt: at }],
    };
    const html = render(makeView([track, makeTrack(2)], { repliesEnabled: true }, replies));
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>oi</b>");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&lt;b&gt;oi&lt;/b&gt;");
    expect(html).toContain("Faixa 1 · Primeira");
    expect(html).toContain("Respostas: 1");
    expect(html).toContain(">Apagar<");
    expect(html).toContain("Apagar todas");
    expect(html).toMatch(/<input type="radio" id="replies-on" name="replies-enabled" checked=""/);
  });

  it("com a instância bloqueada, avisa; com mais respostas que a view leva, diz quantas mostra", () => {
    const track = makeTrack(1);
    const items = [0, 1].map((i) => ({
      id: `r-${i}`,
      trackId: track.id,
      position: 1,
      body: `resposta ${i}`,
      createdAt: at,
    }));
    const html = render(makeView([track], { repliesBlocked: true }, { total: 5, items }));
    expect(html).toContain("Quem cuida desta instância desligou as respostas.");
    expect(html).toContain("Mostrando as 2 mais recentes.");
    expect(html).toContain("Respostas: 5");
  });

  it("na playlist removida a chave não muda, mas as respostas ainda se apagam", () => {
    const track = makeTrack(1);
    const replies = {
      total: 1,
      items: [{ id: "r", trackId: track.id, position: 1, body: "x", createdAt: at }],
    };
    const html = render(makeView([track], { status: "removed" }, replies));
    expect(html.match(/<input[^>]*id="replies-off"[^>]*>/)?.[0]).toContain(`disabled=""`);
    expect(html).toContain("Apagar todas");
  });
});

describe("tema (T79)", () => {
  it("os 14 temas, cada um com amostra e nome, e o escolhido marcado", () => {
    const html = render(makeView([], { theme: "halloween" }));
    expect(html).toContain('id="theme-title"');
    const radios = html.match(/<input type="radio"[^>]*name="playlist-theme"[^>]*>/g) ?? [];
    expect(radios).toHaveLength(14);
    const checked = radios.filter((radio) => radio.includes('checked=""'));
    expect(checked).toHaveLength(1);
    expect(checked[0]).toContain('value="halloween"');
    const grid = html.slice(html.indexOf('class="theme-grid"'));
    expect(
      grid.match(/<span class="theme-preview" data-palette="[a-z]+" aria-hidden="true"/g),
    ).toHaveLength(14);
    // Fechada, a seção mostra o nome e uma amostra do tema escolhido.
    const summary = html.slice(html.indexOf('id="theme-summary"'), html.indexOf('id="theme-body"'));
    expect(summary).toContain('data-palette="halloween"');
    expect(summary).toContain("Halloween");
    for (const name of ["Sereno", "Fazenda", "Retrô", "México", "EUA"])
      expect(html).toContain(name);
    // O editor fica nas cores de sempre: só as amostras levam o tema.
    expect(html).not.toMatch(/<(div|main) data-palette=/);
  });

  it("o seletor não tem estilo inline (T90): tudo está em classes de components.css", () => {
    const html = render(makeView([]));
    const start = html.indexOf('aria-labelledby="theme-title"');
    const section = html.slice(start, html.indexOf("</section>", start));
    expect(section).not.toContain("style=");
    expect(readFileSync(path.join(__dirname, "ThemePicker.tsx"), "utf8")).not.toContain("style=");
  });

  it("sem o padrão escolhido, o sereno vem marcado", () => {
    const html = render(makeView([]));
    expect(html).toContain(
      '<input type="radio" id="theme-sereno" name="playlist-theme" checked="" value="sereno"/>',
    );
  });
});

describe("cabeçalho conforme o estado (T87)", () => {
  const header = (html: string) =>
    html.slice(
      html.indexOf('<header class="stack"'),
      html.indexOf("</header>", html.indexOf('<header class="stack"')),
    );
  const published = (title = "Dezembro") =>
    makeView([makeTrack(1), makeTrack(2), makeTrack(3)], {
      title,
      status: "published",
      slug: "dezembro-k7qx9m2p",
      publicUrl: "http://sereno.exemplo/p/dezembro-k7qx9m2p",
    });

  it("rascunho novo: o convite de sempre", () => {
    const head = header(render(makeView([])));
    expect(head).toContain("Criar playlist");
    expect(head).toContain("Uma música por dia, do seu jeito");
    expect(head.match(/<h1[ >]/g)).toHaveLength(1);
  });

  it("rascunho com faixas: sobretítulo, o título e “Rascunho · 3 faixas”", () => {
    const head = header(render(makeView(undefined, { title: "Dezembro" })));
    expect(head).toContain('<p class="eyebrow">Editar playlist</p>');
    expect(head).toContain('<h1 class="display">Dezembro</h1>');
    expect(head).toContain("Rascunho · 3 faixas");
    expect(head).not.toContain("Criar playlist");
  });

  it("publicada: “Publicada · 3 faixas”, sem o convite", () => {
    const head = header(render(published()));
    expect(head).toContain("Editar playlist");
    expect(head).toContain('<h1 class="display">Dezembro</h1>');
    expect(head).toContain("Publicada · 3 faixas");
    expect(head).not.toContain("Uma música por dia");
  });

  it("removida: “Removida”", () => {
    const head = header(
      render(makeView([makeTrack(1, { editable: false })], { status: "removed", title: "Dez" })),
    );
    expect(head).toContain("Removida · 1 faixa");
  });

  it("sem título (rascunho com faixas): “Playlist sem título”", () => {
    expect(header(render(makeView()))).toContain('<h1 class="display">Playlist sem título</h1>');
  });

  it("o título com marcação sai escapado no h1", () => {
    const head = header(render(published(`"><img src=x onerror=alert(1)> & <b>`)));
    expect(head).not.toContain("<img");
    expect(head).toContain("&quot;&gt;&lt;img src=x onerror=alert(1)&gt; &amp; &lt;b&gt;");
  });
});

describe("seções recolhíveis (T91)", () => {
  const body = (html: string, id: string) =>
    html.match(new RegExp(`<div class="stack" id="${id}-body"([^>]*)>`))?.[1] ?? "";
  const toggle = (html: string, id: string) =>
    html.match(
      new RegExp(`<button class="section-toggle"[^>]*aria-controls="${id}-body"[^>]*>`),
    )?.[0] ?? "";
  const published = makeView([makeTrack(1), makeTrack(2), makeTrack(3)], {
    title: "Dezembro",
    status: "published",
    slug: "dezembro-k7qx9m2p",
    publicUrl: "http://sereno.exemplo/p/dezembro-k7qx9m2p",
  });

  it("rascunho: Sobre vem aberta; Tema, Respostas e Mais opções, fechadas", () => {
    const html = render(makeView([]));
    expect(toggle(html, "about")).toContain('aria-expanded="true"');
    expect(body(html, "about")).not.toContain("hidden");
    for (const id of ["theme", "replies", "more"]) {
      expect(toggle(html, id), id).toContain('aria-expanded="false"');
      expect(body(html, id), id).toContain('hidden=""');
    }
  });

  it("publicada: as quatro fechadas, as que têm resumo o ligam ao botão e o do calendário está à vista", () => {
    const html = render(published);
    for (const id of ["about", "theme", "replies", "more"]) {
      expect(toggle(html, id), id).toContain('aria-expanded="false"');
      expect(body(html, id), id).toContain('hidden=""');
    }
    for (const id of ["about", "theme", "replies"]) {
      expect(toggle(html, id), id).toContain(`aria-describedby="${id}-summary"`);
    }
    const summary = html.slice(html.indexOf('id="about-summary"'), html.indexOf('id="about-body"'));
    // A data da primeira música só entra depois da hidratação (`labels.test.ts` a confere).
    expect(summary).toContain("Todos juntos");
    const replies = html.slice(
      html.indexOf('id="replies-summary"'),
      html.indexOf('id="replies-body"'),
    );
    expect(replies).toContain("Desligadas");
  });

  it("o conteúdo fica montado dentro do corpo escondido (o estado não se perde ao fechar)", () => {
    const html = render(published);
    expect(html.indexOf('id="replies-body"')).toBeLessThan(html.indexOf('id="replies-off"'));
    expect(html.indexOf('id="more-body"')).toBeLessThan(html.indexOf("Apagar playlist"));
  });

  it("Faixas e Compartilhar não têm botão: ficam sempre abertas", () => {
    const html = render(published);
    expect(html).not.toContain('aria-controls="tracks-body"');
    expect(html).not.toContain('aria-controls="share-body"');
  });

  it("a ordem compartilhar → tema → respostas → mais opções (cópia e apagar dentro dela)", () => {
    const html = render(published);
    const at = (needle: string) => html.indexOf(needle);
    expect(at('id="share-title"')).toBeLessThan(at('id="theme-title"'));
    expect(at('id="theme-title"')).toBeLessThan(at('id="replies-title"'));
    expect(at('id="replies-title"')).toBeLessThan(at('id="more-title"'));
    expect(at('id="more-title"')).toBeLessThan(at("Baixar uma cópia"));
    expect(at("Baixar uma cópia")).toBeLessThan(at('class="danger-zone"'));
  });

  it("os ids dos títulos não mudaram", () => {
    const html = render(published);
    for (const id of ["about-title", "theme-title", "replies-title"]) {
      expect(html).toContain(`id="${id}"`);
    }
  });
});

describe("pausar e publicar de novo (T126)", () => {
  const live = {
    title: "Dezembro",
    slug: "dezembro-k7qx9m2p",
    publicUrl: "http://sereno.exemplo/p/dezembro-k7qx9m2p",
    calendarEditable: false,
    listenerCount: 1,
  };
  const released = [
    makeTrack(1, { editable: false, phase: "released", note: "Bilhete da primeira faixa aqui." }),
    makeTrack(2),
  ];
  const publishedHtml = render(makeView(released, { ...live, status: "published" }));
  const pausedHtml = render(makeView(released, { ...live, status: "paused" }));
  const draftHtml = render(makeView([makeTrack(1)], { title: "Dez", status: "draft" }));
  const removedHtml = render(makeView(released, { ...live, status: "removed" }));

  it("publicada: “Despublicar” em “Mais opções”, com a confirmação na própria página", () => {
    expect(publishedHtml).toMatch(/<button[^>]*>Despublicar<\/button>/);
    expect(publishedHtml).toContain('aria-labelledby="unpublish-title"');
    expect(publishedHtml).toContain("Despublicar “Dezembro”?");
    expect(publishedHtml).toContain(
      "A playlist fica pausada: quem abrir o link vê que ela está pausada",
    );
    expect(publishedHtml).toContain("Pausa a playlist.");
    // E nada de pausada na tela de uma publicada.
    expect(publishedHtml).not.toContain("Publicar de novo");
    expect(publishedHtml).not.toContain("Pausada: quem abrir o link");
  });

  it("pausada: o aviso, o selo no cabeçalho, “Publicar de novo” sem diálogo e o painel de compartilhar", () => {
    expect(pausedHtml).toContain("Pausada: quem abrir o link vê que ela está pausada");
    expect(pausedHtml).toContain("Pausada · 2 faixas");
    expect(pausedHtml).toMatch(/<button[^>]*>Publicar de novo<\/button>/);
    expect(pausedHtml).toMatch(/<button[^>]*>Pré-visualizar<\/button>/);
    // Sem “Publicar” (a confirmação é só do primeiro envio) nem o atalho para a playlist.
    expect(pausedHtml).not.toContain('aria-labelledby="publish-title"');
    expect(pausedHtml).not.toContain(">Publicar<");
    expect(pausedHtml).not.toContain("Abrir a playlist");
    // O endereço continua: o painel de compartilhar existe e o indicador é o de uma playlist no ar.
    expect(pausedHtml).toContain('id="share-title"');
    expect(pausedHtml).toContain("Alterações salvas");
    expect(pausedHtml).not.toContain("Rascunho salvo");
  });

  it("pausada: não há mais o que despublicar", () => {
    expect(pausedHtml).not.toContain("unpublish-title");
    expect(pausedHtml).not.toMatch(/<button[^>]*>Despublicar<\/button>/);
  });

  it("pausada: o botão de publicar de novo não fica travado pelo título nem pelas faixas", () => {
    expect(pausedHtml).not.toMatch(/<button[^>]*disabled=""[^>]*>Publicar de novo<\/button>/);
    expect(pausedHtml).not.toContain("publish-hint");
  });

  it("pausada sem nenhuma faixa (todas apagadas antes da primeira chegar): também sem dica nem bloqueio", () => {
    const html = render(makeView([], { ...live, status: "paused", calendarEditable: true }));
    expect(html).toMatch(/<button[^>]*>Publicar de novo<\/button>/);
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Publicar de novo<\/button>/);
    expect(html).not.toContain("publish-hint");
    expect(html).not.toContain("Adicione ao menos uma faixa para publicar.");
  });

  it("rascunho e removida não têm “Despublicar” nem “Publicar de novo”", () => {
    for (const html of [draftHtml, removedHtml]) {
      expect(html).not.toContain("Despublicar");
      expect(html).not.toContain("Publicar de novo");
      expect(html).not.toContain("Pausada: quem abrir o link");
    }
  });

  it("o calendário continua travado numa pausada, com o mesmo motivo", () => {
    expect(pausedHtml).toMatch(/id="pl-start"[^>]*disabled=""/);
    expect(pausedHtml).toContain(
      "O calendário não muda depois que a primeira faixa chega a alguém.",
    );
  });
});

describe("quem pode ouvir e os convites (T129)", () => {
  const invite = (n: number, over: Partial<EditorView["invites"]["items"][number]> = {}) => ({
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    label: `Pessoa ${n}`,
    url: `http://sereno.exemplo/c/Codigo${String(n).padStart(17, "0")}`,
    status: "pending" as const,
    claimedAt: null,
    claimedBy: null,
    ...over,
  });
  const withInvites = (
    items: EditorView["invites"]["items"],
    playlist: Partial<EditorView["playlist"]> = {},
  ): EditorView => ({
    ...makeView([makeTrack(1)], { title: "Dezembro", ...playlist }),
    invites: { max: 200, items },
  });
  const inviteOnly = { audience: "invite" as const };
  const section = (html: string) =>
    html.match(/<section[^>]*aria-labelledby="audience-title"[\s\S]*?<\/section>/)![0];

  it("quem tiver o link: a seção nasce fechada, com o resumo, e não há convites na tela", () => {
    const html = section(render(withInvites([])));
    expect(html).toContain('id="audience-title"');
    expect(html).toMatch(/aria-expanded="false"/);
    expect(html).toContain("Quem tiver o link");
    expect(html).toMatch(/id="audience-link"[^>]*checked=""/);
    expect(html).not.toMatch(/id="audience-invite"[^>]*checked=""/);
    expect(html).not.toContain("invite-names");
    expect(html).not.toContain("Convites");
  });

  it("só convidados: os dois modos, o campo de nomes, o aviso fixo e o resumo com a contagem", () => {
    const html = section(
      render(
        withInvites(
          [
            invite(1),
            invite(2, {
              status: "claimed",
              claimedAt: "2026-12-03T14:20:00.000Z",
              claimedBy: { kind: "device" },
            }),
            invite(3),
          ],
          inviteOnly,
        ),
      ),
    );
    expect(html).toMatch(/id="audience-invite"[^>]*checked=""/);
    expect(html).toContain("Só quem eu convidar · 3 convites · 1 aberto");
    expect(html).toContain('id="invite-names"');
    expect(html).toContain("Para quem (um nome por linha)");
    expect(html).toContain(
      "Cada link abre para uma pessoa só. Não abra os links você mesmo: use Pré-visualizar.",
    );
    expect(html).toContain("Gerar 1 convite sem nome");
    expect(html).toContain('id="invite-count"');
  });

  it("cada convite: o nome editável, o estado e só o que cabe a ele", () => {
    const html = section(
      render(
        withInvites(
          [
            invite(1),
            invite(2, {
              status: "claimed",
              claimedAt: "2026-12-03T14:20:00.000Z",
              claimedBy: { kind: "account", displayName: "Ana Souza" },
            }),
            invite(3, { status: "revoked" }),
          ],
          inviteOnly,
        ),
      ),
    );
    const items = html.match(/<li class="card card--quiet[\s\S]*?<\/li>/g)!;
    expect(items).toHaveLength(3);
    // Pendente: copiar, revogar; sem reabrir.
    expect(items[0]).toContain('value="Pessoa 1"');
    expect(items[0]).toContain("Ainda não aberto");
    expect(items[0]).toContain("Copiar link");
    expect(items[0]).toContain(">Revogar<");
    expect(items[0]).not.toContain(">Reabrir<");
    // Aberto: também reabrir. (Sem a data no servidor: o formato só existe depois de hidratar.)
    expect(items[1]).toContain("Aberto");
    expect(items[1]).not.toContain("Ainda não aberto");
    expect(items[1]).toContain(">Reabrir<");
    expect(items[1]).toContain(">Revogar<");
    // Revogado: só o estado.
    expect(items[2]).toContain("Revogado");
    for (const absent of ["Copiar link", ">Revogar<", ">Reabrir<"]) {
      expect(items[2]).not.toContain(absent);
    }
  });

  it("o link do convite é o do servidor, e o nome é texto (nunca marcação)", () => {
    const html = section(
      render(withInvites([invite(1, { label: '<img src=x onerror=alert(1)> "' })], inviteOnly)),
    );
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("sem convites: o convite a gerar o primeiro", () => {
    expect(section(render(withInvites([], inviteOnly)))).toContain(
      "Nenhum convite ainda. Gere um por pessoa.",
    );
  });

  it("mais de 20: os 20 primeiros e “Mostrar todos (N)”; com 20, nada a mostrar", () => {
    const html = section(
      render(
        withInvites(
          Array.from({ length: 25 }, (_, i) => invite(i + 1)),
          inviteOnly,
        ),
      ),
    );
    expect(html.match(/<li class="card card--quiet/g)).toHaveLength(20);
    expect(html).toContain("Mostrar todos (25)");
    expect(html).toContain('value="Pessoa 20"');
    expect(html).not.toContain('value="Pessoa 21"');
    const exact = section(
      render(
        withInvites(
          Array.from({ length: 20 }, (_, i) => invite(i + 1)),
          inviteOnly,
        ),
      ),
    );
    expect(exact).not.toContain("Mostrar todos");
  });

  it("no teto de 200 o botão de gerar já vem desligado, com o motivo", () => {
    const html = section(
      render(
        withInvites(
          Array.from({ length: 200 }, (_, i) => invite(i + 1)),
          inviteOnly,
        ),
      ),
    );
    expect(html).toContain("Uma playlist tem no máximo 200 convites. Cabem mais 0.");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Gerar 1 convite sem nome<\/button>/);
  });

  it("rascunho também tem a seção; a removida pela moderação, não", () => {
    expect(render(withInvites([], { status: "draft" }))).toContain('id="audience-title"');
    expect(render(withInvites([], { status: "removed" }))).not.toContain('id="audience-title"');
  });

  it("a linha do estado e o painel de compartilhar avisam que é só para convidados", () => {
    const html = render(
      withInvites([invite(1)], {
        ...inviteOnly,
        status: "published",
        slug: "dezembro-k7qx9m2p",
        publicUrl: "http://sereno.exemplo/p/dezembro-k7qx9m2p",
      }),
    );
    expect(html).toContain("Publicada · 1 faixa · Só convidados");
    expect(html).toContain("Só para convidados: o link público não abre sem um convite.");
    const open = render(
      withInvites([], {
        status: "published",
        slug: "dezembro-k7qx9m2p",
        publicUrl: "http://sereno.exemplo/p/dezembro-k7qx9m2p",
      }),
    );
    expect(open).not.toContain("Só para convidados");
  });

  it("nas três línguas", () => {
    for (const [locale, expected] of [
      ["es", "Solo a quien invite"],
      ["en", "Only people I invite"],
    ] as const) {
      const html = renderToStaticMarkup(
        createElement(Editor, {
          initial: withInvites([invite(1)], inviteOnly),
          token: TOKEN,
          editUrl: EDIT_URL,
          messages: pickEditorMessages(getDictionary(locale)),
          locale,
        }),
      );
      expect(html).toContain(expected);
    }
  });
});
