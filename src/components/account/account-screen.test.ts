import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createT } from "@/i18n";
import { AccountScreen } from "./AccountScreen";
import { confirmWhat } from "./DeleteAccount";
import { accountLabels, accountNotice } from "./labels";
import type { AccountView, OwnedItem, ReceivedItem } from "./me-api";

const t = createT("pt-BR");
const view = (over: Partial<AccountView> = {}): AccountView => ({
  displayName: "Ana Souza",
  email: "ana@exemplo.com",
  emailVerified: true,
  locale: "pt-BR",
  hasPassword: true,
  identities: [],
  available: { password: true, google: true, facebook: false },
  ownedPlaylists: 3,
  ...over,
});
const render = (
  v: AccountView,
  notice: string | null = null,
  tr = t,
  owned: OwnedItem[] = [],
  received: ReceivedItem[] = [],
) =>
  renderToStaticMarkup(
    createElement(AccountScreen, {
      initial: v,
      initialOwned: owned,
      initialReceived: received,
      labels: accountLabels(tr),
      notice,
    }),
  );

describe("AccountScreen: as seções", () => {
  const html = render(view());

  it("Minhas playlists, Recebidas, dados, formas de entrar, sessão e apagar", () => {
    for (const title of [
      "Minhas playlists",
      "Recebidas",
      "Dados da conta",
      "Formas de entrar",
      "Sessão",
    ]) {
      expect(html).toContain(`>${title}</h2>`);
    }
    expect(html).not.toContain("Em breve.");
    expect(html).toContain("Apagar a conta</button>");
  });

  it("cada seção é nomeada pelo próprio título (aria-labelledby) e os ids não se repetem", () => {
    for (const id of [
      "account-mine",
      "account-received",
      "account-data",
      "account-methods",
      "account-session",
    ]) {
      expect(html).toContain(`aria-labelledby="${id}"`);
      expect(html).toContain(`id="${id}"`);
    }
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("o nome e a língua dos e-mails: o campo traz o valor e a língua atual vem escolhida", () => {
    expect(html).toMatch(/<input[^>]*id="account-name"[^>]*value="Ana Souza"/);
    expect(html).toMatch(/<option value="pt-BR" lang="pt-BR" selected="">Português<\/option>/);
    expect(html).toContain('<option value="es" lang="es">Español</option>');
    expect(html).toContain('<option value="en" lang="en">English</option>');
  });

  it("nada que seja segredo vai no HTML da tela", () => {
    const text = render(view({ identities: [{ provider: "google", email: "g@gmail.com" }] }));
    for (const secret of ["passwordHash", "scrypt", "failedLoginCount", "lockedUntil", "userId"]) {
      expect(text).not.toContain(secret);
    }
  });
});

describe("AccountScreen: e-mail", () => {
  it("confirmado: o e-mail e o selo, sem botão de reenviar", () => {
    const html = render(view());
    expect(html).toContain("ana@exemplo.com");
    expect(html).toContain('data-state="ok">Confirmado</span>');
    expect(html).not.toContain("Reenviar o link");
  });

  it("não confirmado: o selo de aviso e o botão de reenviar (se a instância tem o e-mail ligado)", () => {
    const html = render(view({ emailVerified: false }));
    expect(html).toContain('data-state="warn">Ainda não confirmado</span>');
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>Reenviar o link<\/button>/);
    expect(
      render(
        view({
          emailVerified: false,
          available: { password: false, google: true, facebook: false },
        }),
      ),
    ).not.toContain("Reenviar o link");
  });

  it("sem e-mail (conta do Facebook): o formulário de pôr um, com a dica, só se o e-mail estiver ligado", () => {
    const noEmail = view({
      email: null,
      emailVerified: false,
      hasPassword: false,
      identities: [{ provider: "facebook", email: null }],
    });
    const html = render(noEmail);
    expect(html).toContain("Esta conta não tem e-mail.");
    expect(html).toMatch(/<input[^>]*id="account-add-email"[^>]*type="email"/);
    expect(html).toContain("Enviar o link de confirmação");
    const off = render({
      ...noEmail,
      available: { password: false, google: false, facebook: true },
    });
    expect(off).not.toContain('id="account-add-email"');
    expect(off).toContain("Sem e-mail, você só entra pelo Google ou Facebook");
  });
});

describe("AccountScreen: formas de entrar", () => {
  it("com senha: o formulário de trocar, com a senha atual, e as três com autocomplete certo", () => {
    const html = render(view());
    expect(html).toContain(">Trocar a senha</h3>");
    expect(html).toMatch(/<input[^>]*id="account-password-current"[^>]*type="password"/);
    expect(html).toMatch(
      /<input[^>]*id="account-password-current"[^>]*autoComplete="current-password"/i,
    );
    expect(html).toMatch(/<input[^>]*id="account-password-new"[^>]*autoComplete="new-password"/i);
    expect(html).toMatch(
      /<input[^>]*id="account-password-repeat"[^>]*autoComplete="new-password"/i,
    );
  });

  it("sem senha mas com e-mail: “Criar uma senha”, sem pedir a atual", () => {
    const html = render(
      view({ hasPassword: false, identities: [{ provider: "google", email: null }] }),
    );
    expect(html).toContain(">Criar uma senha</h3>");
    expect(html).not.toContain("account-password-current");
    expect(html).toContain("Sem senha");
  });

  it("sem senha e sem e-mail: só a dica de pôr um e-mail", () => {
    const html = render(
      view({
        hasPassword: false,
        email: null,
        emailVerified: false,
        identities: [{ provider: "facebook", email: null }],
      }),
    );
    expect(html).not.toContain("account-password-new");
    expect(html).toContain("Para criar uma senha, adicione primeiro um e-mail.");
  });

  it("Google não ligado: o link “Ligar” leva ao modo link e volta a /conta; ligado: o botão Desligar", () => {
    expect(render(view())).toContain(
      '<a class="btn btn--sm" href="/api/auth/google/start?mode=link&amp;next=%2Fconta">Ligar</a>',
    );
    const linked = render(view({ identities: [{ provider: "google", email: null }] }));
    expect(linked).toMatch(/<button[^>]*>Desligar<\/button>/);
    expect(linked).toContain("· Ligado");
  });

  it("só aparece o provedor que a instância tem, ou que a conta ainda tem ligado", () => {
    const methods = (html: string) =>
      html.match(/<section[^>]*aria-labelledby="account-methods"[\s\S]*?<\/section>/)![0];
    const none = methods(
      render(view({ available: { password: true, google: false, facebook: false } })),
    );
    expect(none).not.toContain("Google");
    expect(none).not.toContain("Facebook");
    const stillLinked = methods(
      render(
        view({
          available: { password: true, google: false, facebook: false },
          identities: [{ provider: "facebook", email: null }],
        }),
      ),
    );
    expect(stillLinked).toContain("Facebook");
    expect(stillLinked).not.toContain("Google");
    expect(stillLinked).toMatch(/<button[^>]*>Desligar<\/button>/);
  });
});

describe("AccountScreen: sair e apagar", () => {
  const html = render(view());

  it("Sair e Sair de todos os aparelhos, com a explicação", () => {
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>Sair<\/button>/);
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>Sair de todos os aparelhos<\/button>/);
    expect(html).toContain("Fecha a sua conta em todos os aparelhos, inclusive neste.");
  });

  it("o diálogo de apagar: título, a caixa das playlists MARCADA, o campo de confirmação e os dois botões", () => {
    expect(html).toMatch(/<dialog[^>]*aria-labelledby="account-delete-title"/);
    expect(html).toContain(">Apagar a conta?</h2>");
    expect(html).toMatch(
      /<input[^>]*id="account-delete-playlists"[^>]*type="checkbox"[^>]*checked=""/,
    );
    expect(html).toContain("Apagar também as 3 playlists que eu criei");
    expect(html).toContain("Para confirmar, digite ana@exemplo.com");
    expect(html).toMatch(/<input[^>]*id="account-delete-confirm"[^>]*type="text"/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Apagar a conta<\/button>/); // desabilitado até digitar certo
    expect(html).toContain(">Cancelar</button>");
  });

  it("sem playlists criadas, a pergunta das playlists nem aparece", () => {
    expect(render(view({ ownedPlaylists: 0 }))).not.toContain("account-delete-playlists");
  });
});

describe("confirmWhat", () => {
  it("o e-mail; sem e-mail, o nome; sem nenhum, a palavra da língua", () => {
    expect(confirmWhat(view(), "apagar")).toBe("ana@exemplo.com");
    expect(confirmWhat(view({ email: null }), "apagar")).toBe("Ana Souza");
    expect(confirmWhat(view({ email: null, displayName: "  " }), "apagar")).toBe("apagar");
  });
});

describe("AccountScreen: avisos e línguas", () => {
  it("o aviso de uma volta que falhou aparece como alerta", () => {
    const html = render(view(), "Essa conta do Google já está ligada a outra conta do Sereno.");
    expect(html).toContain('role="alert"');
    expect(html).toContain("Essa conta do Google já está ligada");
  });

  it("em espanhol e inglês, sem sobrar chave crua", () => {
    for (const locale of ["es", "en"] as const) {
      const html = render(view(), null, createT(locale));
      expect(html, locale).not.toMatch(/account\.[a-zA-Z]+/);
      expect(html, locale).not.toMatch(/\{(n|what|email|provider)\}(?!.*&quot;)/);
    }
    expect(render(view(), null, createT("en"))).toContain(">My playlists</h2>");
    expect(render(view(), null, createT("es"))).toContain(">Mis playlists</h2>");
  });
});

describe("accountNotice", () => {
  it("só os códigos conhecidos, com o provedor; o resto não é refletido", () => {
    expect(accountNotice("identidade-em-uso", "google", t)).toBe(
      "Essa conta do Google já está ligada a outra conta do Sereno.",
    );
    expect(accountNotice("provedor-ja-ligado", "facebook", t)).toContain(
      "já tem outro Facebook ligado",
    );
    expect(accountNotice("cancelado", undefined, t)).toBe(
      "Você cancelou a entrada. Escolha de novo como quer entrar.",
    );
    expect(accountNotice("state", undefined, t)).toContain("venceu ou veio de outra janela");
    expect(accountNotice("provedor", "google", t)).toContain("Google");
    expect(accountNotice("identidade-em-uso", "<script>", t)).toBe(
      "Algo deu errado. Tente de novo.",
    );
    expect(accountNotice("<script>alert(1)</script>", "google", t)).toBeNull();
    expect(accountNotice(undefined, undefined, t)).toBeNull();
  });
});

describe("AccountScreen: Minhas playlists (T125)", () => {
  const owned = (n: number, over: Partial<OwnedItem> = {}): OwnedItem => ({
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    slug: `conta-${n}-aaaa1111`,
    title: `Da conta ${n}`,
    status: "draft",
    audience: "link",
    publicUrl: null,
    trackCount: 0,
    updatedAt: "2026-12-01T12:00:00.000Z",
    ...over,
  });
  const section = (html: string) =>
    html.match(/<section[^>]*aria-labelledby="account-mine"[\s\S]*?<\/section>/)![0];

  it("sem playlists: o convite a criar a primeira, e o botão Nova playlist leva a /nova", () => {
    const html = section(render(view()));
    expect(html).toContain("Você ainda não tem playlists na conta.");
    expect(html).not.toContain("<li");
    expect(html).toMatch(/<a class="btn btn--primary" href="\/nova">Nova playlist<\/a>/);
  });

  it("com playlists: uma linha por playlist, editando por /e/<id>, e nenhum texto de lista vazia", () => {
    const html = section(
      render(view(), null, t, [
        owned(1),
        owned(2, {
          status: "published",
          publicUrl: "https://sereno.example.com/p/x",
          trackCount: 4,
        }),
      ]),
    );
    expect(html.match(/<li /g)).toHaveLength(2);
    expect(html).toContain(`href="/e/${owned(1).id}"`);
    expect(html).toContain(`href="/e/${owned(2).id}"`);
    expect(html).toContain("4 faixas");
    expect(html).toContain('href="https://sereno.example.com/p/x"');
    expect(html).not.toContain("Você ainda não tem playlists");
    expect(html).toContain("Nova playlist");
  });

  it("“Trazer do aparelho” só existe no navegador (no servidor não há o que o aparelho guarda)", () => {
    const html = render(view(), null, t, [owned(1)]);
    expect(html).not.toContain("Trazer");
    expect(html).not.toContain("deste aparelho");
  });

  it("nas três línguas", () => {
    expect(section(render(view(), null, createT("es")))).toContain("Nueva playlist");
    expect(section(render(view(), null, createT("en")))).toContain("New playlist");
  });
});

describe("AccountScreen: Recebidas (T130)", () => {
  const item = (n: number, over: Partial<ReceivedItem> = {}): ReceivedItem => ({
    slug: `lista-${n}-aaaa1111`,
    title: `Recebida ${n}`,
    creatorName: "Beto",
    status: "published",
    claimedAt: "2026-12-01T12:00:00.000Z",
    ...over,
  });
  const section = (html: string) =>
    html.match(/<section[^>]*aria-labelledby="account-received"[\s\S]*?<\/section>/)![0];

  it("sem nenhuma: o texto de que os convites abertos aparecem aqui", () => {
    const html = section(render(view()));
    expect(html).toContain(
      "Os convites que você abrir aparecem aqui, em qualquer aparelho em que você entrar.",
    );
    expect(html).not.toContain("<li");
  });

  it("com convites: uma linha cada, de quem veio, “Abrir” na playlist e “Pausada” se for o caso", () => {
    const html = section(
      render(view(), null, t, [], [item(1), item(2, { status: "paused", creatorName: null })]),
    );
    expect(html.match(/<li /g)).toHaveLength(2);
    expect(html).toContain("<strong>Recebida 1</strong>");
    expect(html).toContain("de Beto");
    expect(html).toContain("de alguém");
    expect(html).toContain('href="/p/lista-1-aaaa1111"');
    expect(html).toContain('aria-label="Abrir “Recebida 1”"');
    expect(html.match(/Pausada/g)).toHaveLength(1);
    expect(html).not.toContain("aparecem aqui");
  });

  it("o título e o nome são texto: marcação não passa", () => {
    const html = section(
      render(
        view(),
        null,
        t,
        [],
        [item(1, { title: "<img src=x onerror=alert(1)>", creatorName: "<b>x</b>" })],
      ),
    );
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>x</b>");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("nas três línguas", () => {
    expect(section(render(view(), null, createT("es")))).toContain("Las invitaciones que abras");
    expect(section(render(view(), null, createT("en"), [], [item(1)]))).toContain("from Beto");
  });
});
