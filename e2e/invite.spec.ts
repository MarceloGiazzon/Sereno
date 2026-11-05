import { expect, test, type APIRequestContext, type BrowserContext } from "@playwright/test";
import { ORIGIN, loginIn, makeAccount, waitHydrated } from "./account-helpers";
import {
  clockAt,
  dec,
  fixedPlaylist,
  removeAccount,
  removePlaylist,
  seedPlaylist,
  type SeededPlaylist,
} from "./helpers";

// Convites de uma playlist só para convidados (T128, 12 · 12.3): quem recebe abre o link, o convite fica ligado ao
// aparelho (e à conta, se há) e a mesma pessoa volta quando quiser; outra pessoa vê que já foi aberto; abrir a página
// de um convite (o robô de prévia) nunca o gasta. A parte de quem cria pelo editor é da T129.

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
test.setTimeout(120_000);

const TITLE = "Para a Ana, trinta anos";
const TRACKS = [
  {
    id: "Convite0001",
    title: "Primeira Reservada",
    artist: "Banda Discreta",
    note: "Quando eu te vi.",
  },
  {
    id: "Convite0002",
    title: "Segunda Reservada",
    artist: "Coral Particular",
    note: "Meu abraço guardado.",
  },
];
const emails: string[] = [];
let playlist: SeededPlaylist;
let codes: { id: string; code: string }[] = [];

function identity() {
  const n = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const email = `e2e-convite-${n}@exemplo.com`;
  emails.push(email);
  return {
    email,
    ip: `10.99.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
  };
}

test.beforeEach(async ({ request }) => {
  playlist = await seedPlaylist(fixedPlaylist(TITLE, TRACKS));
  const patched = await request.patch(`/api/edit/${playlist.editToken}`, {
    data: { audience: "invite" },
  });
  expect(patched.status()).toBe(200);
  const generated = await request.post(`/api/edit/${playlist.editToken}/invites`, {
    data: { labels: ["Ana", "Bia"] },
  });
  expect(generated.status()).toBe(201);
  codes = await invitesOf(request);
});
test.afterEach(async () => {
  await removePlaylist(playlist).catch(() => undefined);
  for (const email of emails.splice(0)) await removeAccount(email);
});

async function invitesOf(request: APIRequestContext) {
  const view = (await (await request.get(`/api/edit/${playlist.editToken}`)).json()) as {
    invites: { items: { id: string; url: string }[] };
  };
  return view.invites.items.map((item) => ({ id: item.id, code: item.url.split("/c/")[1]! }));
}

/** Um navegador novo, no relógio de teste (2/12 ao meio-dia: a faixa 2 já chegou). */
const freshContext = (browser: import("@playwright/test").Browser) =>
  browser.newContext({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: clockAt(dec(2, 12)),
  });

async function cookieOf(context: BrowserContext) {
  return (await context.cookies()).find((c) => c.name === `sereno_i_${playlist.slug}`);
}

test("abrir sem conta: o convite fica ligado ao aparelho (cookie e localStorage) e a pessoa volta quando quiser", async ({
  browser,
}) => {
  const context = await freshContext(browser);
  try {
    const page = await context.newPage();
    await page.goto(`/c/${codes[0]!.code}`);
    // O convite: quem enviou, o título e a frase de uma pessoa só; nada das faixas.
    await expect(page.getByRole("heading", { level: 1 })).toContainText(TITLE, { timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Ana");
    await expect(page.getByText("Este link abre para uma pessoa só")).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Primeira Reservada");
    expect(await page.title()).toBe("Um convite no Sereno");

    // A 390 px: botões de dedo e nada que role de lado.
    const open = page.getByRole("button", { name: "Abrir neste aparelho" });
    await expect(open).toBeVisible();
    expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await expect(page.getByRole("link", { name: "Entrar e abrir" })).toHaveAttribute(
      "href",
      `/entrar?next=%2Fc%2F${codes[0]!.code}`,
    );
    await waitHydrated(page, "button");

    await open.click();
    await expect(page).toHaveURL(`${ORIGIN}/p/${playlist.slug}`, { timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(TITLE);
    await expect(page.locator("#today-title")).toHaveText("Segunda Reservada");

    // O cookie do aparelho (HttpOnly) e a lista “Recebidas” do aparelho (localStorage).
    const cookie = await cookieOf(context);
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
    const received = JSON.parse(
      (await page.evaluate(() => localStorage.getItem("sereno-received"))) ?? "[]",
    ) as { slug: string; title: string; claimToken: string }[];
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ slug: playlist.slug, title: TITLE });
    expect(received[0]!.claimToken).toBe(cookie!.value);

    // Voltar ao convite leva direto à playlist (sem gastar nada de novo).
    await page.goto(`/c/${codes[0]!.code}`);
    await expect(page).toHaveURL(`${ORIGIN}/p/${playlist.slug}`, { timeout: 30_000 });
  } finally {
    await context.close();
  }
});

test("outra pessoa com o mesmo convite vê que já foi aberto, e a playlist continua fechada para ela", async ({
  browser,
  request,
}) => {
  const first = await freshContext(browser);
  const second = await freshContext(browser);
  try {
    const a = await first.newPage();
    await a.goto(`/c/${codes[0]!.code}`);
    await waitHydrated(a, "button");
    await a.getByRole("button", { name: "Abrir neste aparelho" }).click();
    await expect(a).toHaveURL(`${ORIGIN}/p/${playlist.slug}`, { timeout: 30_000 });

    const b = await second.newPage();
    await b.goto(`/c/${codes[0]!.code}`);
    await expect(b.getByRole("heading", { level: 1 })).toHaveText("Este convite já foi aberto.", {
      timeout: 30_000,
    });
    await expect(b.getByText("peça a quem te enviou para reabrir o convite")).toBeVisible();
    await expect(b.locator("body")).not.toContainText(TITLE);

    // A playlist, direto, é só para convidados, e nenhum título de faixa chega ao HTML.
    const direct = await second.request.get(`/p/${playlist.slug}`, {
      headers: clockAt(dec(2, 12)),
    });
    const html = await direct.text();
    expect(html).toContain("Esta playlist é só para convidados.");
    for (const track of TRACKS) {
      expect(html).not.toContain(track.title);
      expect(html).not.toContain(track.id);
    }
    expect((await request.get(`/api/p/${playlist.slug}`)).status()).toBe(403);
  } finally {
    await first.close();
    await second.close();
  }
});

test("o robô de prévia (curl) abre a página do convite e não o gasta", async ({
  browser,
  request,
}) => {
  for (let i = 0; i < 3; i++) {
    const response = await request.get(`/c/${codes[1]!.code}`);
    expect(response.status()).toBe(200);
    expect(await response.text()).toContain("te enviou uma playlist");
  }
  const view = (await (await request.get(`/api/edit/${playlist.editToken}`)).json()) as {
    invites: { items: { status: string }[] };
  };
  expect(view.invites.items.map((i) => i.status)).toEqual(["pending", "pending"]);

  // E uma pessoa de verdade ainda consegue abrir.
  const context = await freshContext(browser);
  try {
    const page = await context.newPage();
    await page.goto(`/c/${codes[1]!.code}`);
    await waitHydrated(page, "button");
    await page.getByRole("button", { name: "Abrir neste aparelho" }).click();
    await expect(page).toHaveURL(`${ORIGIN}/p/${playlist.slug}`, { timeout: 30_000 });
  } finally {
    await context.close();
  }
});

test("com conta: o convite fica ligado à conta, quem criou vê o nome, e a playlist abre em outro aparelho", async ({
  browser,
  request,
}) => {
  const { email, ip } = identity();
  const phone = await freshContext(browser);
  const laptop = await freshContext(browser);
  try {
    await phone.setExtraHTTPHeaders({ ...clockAt(dec(2, 12)), "x-forwarded-for": ip });
    await makeAccount(phone, email, ip, "Ana Souza");
    const page = await phone.newPage();
    await page.goto(`/c/${codes[0]!.code}`);
    await expect(
      page.getByText("Você está como Ana Souza. Quem te enviou vai ver que você abriu."),
    ).toBeVisible({
      timeout: 30_000,
    });
    // Logada, só “Abrir” (não há “Entrar e abrir”).
    await expect(page.getByRole("link", { name: "Entrar e abrir" })).toHaveCount(0);
    await waitHydrated(page, "button");
    await page.getByRole("button", { name: "Abrir", exact: true }).click();
    await expect(page).toHaveURL(`${ORIGIN}/p/${playlist.slug}`, { timeout: 30_000 });
    await expect(page.locator("#today-title")).toHaveText("Segunda Reservada");

    // Quem cria vê o nome da conta que abriu (R26-7).
    const view = (await (await request.get(`/api/edit/${playlist.editToken}`)).json()) as {
      invites: { items: { status: string; claimedBy: unknown }[] };
    };
    expect(view.invites.items[0]).toMatchObject({
      status: "claimed",
      claimedBy: { kind: "account", displayName: "Ana Souza" },
    });

    // Em outro aparelho, sem cookie de convite, a mesma conta abre a playlist.
    await laptop.setExtraHTTPHeaders({ ...clockAt(dec(2, 12)), "x-forwarded-for": ip });
    await loginIn(laptop, email, ip);
    const other = await laptop.newPage();
    await other.goto(`/p/${playlist.slug}`);
    await expect(other.getByRole("heading", { level: 1 })).toHaveText(TITLE, { timeout: 30_000 });
    expect(await cookieOf(laptop)).toBeUndefined();
  } finally {
    await phone.close();
    await laptop.close();
  }
});

test("reabrir o convite: quem tinha perde o acesso e outra pessoa pode abrir; revogar fecha de vez", async ({
  browser,
  request,
}) => {
  const first = await freshContext(browser);
  const second = await freshContext(browser);
  try {
    const a = await first.newPage();
    await a.goto(`/c/${codes[0]!.code}`);
    await waitHydrated(a, "button");
    await a.getByRole("button", { name: "Abrir neste aparelho" }).click();
    await expect(a).toHaveURL(`${ORIGIN}/p/${playlist.slug}`, { timeout: 30_000 });

    const reopen = await request.post(
      `/api/edit/${playlist.editToken}/invites/${codes[0]!.id}/reopen`,
    );
    expect(reopen.status()).toBe(200);

    // Quem tinha o convite perde o acesso.
    await a.goto(`/p/${playlist.slug}`);
    await expect(a.getByRole("heading", { level: 1 })).toHaveText(
      "Esta playlist é só para convidados.",
    );
    // E outra pessoa abre o mesmo link.
    const b = await second.newPage();
    await b.goto(`/c/${codes[0]!.code}`);
    await waitHydrated(b, "button");
    await b.getByRole("button", { name: "Abrir neste aparelho" }).click();
    await expect(b).toHaveURL(`${ORIGIN}/p/${playlist.slug}`, { timeout: 30_000 });

    // Revogar: o link deixa de valer, e quem tinha aberto perde o acesso.
    const revoke = await request.post(
      `/api/edit/${playlist.editToken}/invites/${codes[0]!.id}/revoke`,
    );
    expect(revoke.status()).toBe(200);
    await b.goto(`/p/${playlist.slug}`);
    await expect(b.getByRole("heading", { level: 1 })).toHaveText(
      "Esta playlist é só para convidados.",
    );
    await b.goto(`/c/${codes[0]!.code}`);
    await expect(b.getByRole("heading", { level: 1 })).toHaveText("Este convite não vale mais.");
  } finally {
    await first.close();
    await second.close();
  }
});

// --- Quem cria, pelo editor (T129) ---------------------------------------------------------------------------------

/** Abre a seção “Quem pode ouvir”, que nasce fechada; o `next dev` hidrata tarde, então repete o clique até abrir. */
async function openAudience(page: import("@playwright/test").Page) {
  const toggle = page.getByRole("button", { name: "Quem pode ouvir" });
  await expect(async () => {
    if ((await toggle.getAttribute("aria-expanded")) !== "true")
      await toggle.click({ timeout: 2_000 });
    await expect(page.locator("#audience-body")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
}

const audienceOf = async (request: APIRequestContext, token: string) =>
  ((await (await request.get(`/api/edit/${token}`)).json()) as { playlist: { audience: string } })
    .playlist.audience;

test("quem cria: muda para só convidados (com confirmação), gera, copia, renomeia, vê quem abriu, reabre e revoga", async ({
  browser,
  page,
  context,
  request,
}) => {
  // Esta playlist começa para quem tiver o link (o `beforeEach` a deixou só para convidados: volta para o teste).
  expect(
    (
      await request.patch(`/api/edit/${playlist.editToken}`, { data: { audience: "link" } })
    ).status(),
  ).toBe(200);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`/e/${playlist.editToken}`);
  await openAudience(page);

  // Publicada: a mudança pede confirmação na própria página, e cancelar não muda nada.
  await expect(page.locator("#audience-link")).toBeChecked();
  await page.locator('label[for="audience-invite"]').click();
  const confirmText = page.getByText(
    "Quem já tem o link e não tem convite deixa de conseguir abrir.",
  );
  await expect(confirmText).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).first().click();
  await expect(confirmText).toHaveCount(0);
  await expect(page.locator("#audience-link")).toBeChecked();
  expect(await audienceOf(request, playlist.editToken)).toBe("link");

  await page.locator('label[for="audience-invite"]').click();
  await page.getByRole("button", { name: "Mudar para só convidados" }).click();
  await expect(page.locator("#audience-invite")).toBeChecked({ timeout: 20_000 });
  expect(await audienceOf(request, playlist.editToken)).toBe("invite");
  // A linha de baixo do título e o painel de compartilhar avisam.
  await expect(page.getByText(/Publicada · 2 faixas · Só convidados/)).toBeVisible();
  await expect(
    page.getByText("Só para convidados: o link público não abre sem um convite."),
  ).toBeVisible();

  // O aviso fixo, e gerar por nomes (as linhas em branco saem).
  await expect(
    page.getByText("Cada link abre para uma pessoa só. Não abra os links você mesmo"),
  ).toBeVisible();
  const names = page.locator("#invite-names");
  await names.fill("Cris\n\n  Dani  \n");
  await expect(page.getByRole("button", { name: "Gerar 2 convites" })).toBeVisible();
  await names.blur(); // no celular a barra de baixo some enquanto o campo tem foco
  await page.getByRole("button", { name: "Gerar 2 convites" }).click();
  const rows = page.locator("#audience-body ul > li");
  await expect(rows).toHaveCount(4, { timeout: 20_000 }); // os 2 do `beforeEach` e os 2 novos
  await expect(rows.nth(2).locator("input")).toHaveValue("Cris");
  await expect(rows.nth(3).locator("input")).toHaveValue("Dani");
  await expect(rows.nth(2)).toContainText("Ainda não aberto");
  await expect(names).toHaveValue("");

  // Sem nomes, só a quantidade (o campo de quantidade aparece quando o de nomes está vazio).
  await expect(page.getByRole("button", { name: "Gerar 1 convite sem nome" })).toBeVisible();
  await page.locator("#invite-count").fill("3");
  await expect(page.getByRole("button", { name: "Gerar 3 convites sem nome" })).toBeVisible();
  await page.locator("#invite-count").blur();
  await page.getByRole("button", { name: "Gerar 3 convites sem nome" }).click();
  await expect(rows).toHaveCount(7, { timeout: 20_000 });

  // Copiar link: o link do convite (`/c/<código>`) vai para a área de transferência.
  const view = (await (await request.get(`/api/edit/${playlist.editToken}`)).json()) as {
    invites: { items: { id: string; url: string; label: string }[] };
  };
  const first = view.invites.items[0]!;
  await rows.nth(0).getByRole("button", { name: "Copiar link" }).click();
  await expect(rows.nth(0).getByRole("button", { name: "Copiado" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(first.url);

  // Renomear: o nome se salva ao sair do campo.
  const label = rows.nth(0).locator("input");
  await label.fill("Ana Maria");
  await label.blur();
  await expect
    .poll(
      async () =>
        (
          (await (await request.get(`/api/edit/${playlist.editToken}`)).json()) as {
            invites: { items: { label: string }[] };
          }
        ).invites.items[0]!.label,
    )
    .toBe("Ana Maria");

  // 390 px: botões de dedo e nada que role de lado.
  const heights = await page
    .locator("#audience-body button:visible")
    .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  // Alguém abre o primeiro convite; quem cria vê "Aberto em … às …" ao recarregar.
  const guest = await freshContext(browser);
  try {
    const g = await guest.newPage();
    await g.goto(`/c/${first.url.split("/c/")[1]}`);
    await waitHydrated(g, "button");
    await g.getByRole("button", { name: "Abrir neste aparelho" }).click();
    await expect(g).toHaveURL(`${ORIGIN}/p/${playlist.slug}`, { timeout: 30_000 });
  } finally {
    await guest.close();
  }
  await page.reload();
  await openAudience(page);
  await expect(rows.nth(0)).toContainText(/Aberto em .+ às /, { timeout: 30_000 });

  // Reabrir pede confirmação aqui mesmo; cancelar não muda nada.
  await rows.nth(0).getByRole("button", { name: "Reabrir" }).click();
  await expect(page.getByText(/Reabrir o convite “Ana Maria”\?/)).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).first().click();
  await expect(rows.nth(0)).toContainText(/Aberto em/);
  await rows.nth(0).getByRole("button", { name: "Reabrir" }).click();
  await rows.nth(0).getByRole("button", { name: "Reabrir", exact: true }).click();
  await expect(rows.nth(0)).toContainText("Ainda não aberto", { timeout: 20_000 });

  // Revogar também pede confirmação; revogado, a linha só mostra o estado.
  await rows.nth(1).getByRole("button", { name: "Revogar" }).click();
  await expect(page.getByText(/Revogar o convite “Bia”\?/)).toBeVisible();
  await rows.nth(1).getByRole("button", { name: "Revogar", exact: true }).click();
  await expect(rows.nth(1)).toContainText("Revogado", { timeout: 20_000 });
  await expect(rows.nth(1).getByRole("button")).toHaveCount(0);
});

test("mais de 20 convites: os 20 primeiros e “Mostrar todos”", async ({ page, request }) => {
  const generated = await request.post(`/api/edit/${playlist.editToken}/invites`, {
    data: { count: 23 },
  });
  expect(generated.status()).toBe(201);
  await page.goto(`/e/${playlist.editToken}`);
  await openAudience(page);
  const rows = page.locator("#audience-body ul > li");
  await expect(rows).toHaveCount(20);
  await page.getByRole("button", { name: "Mostrar todos (25)" }).click();
  await expect(rows).toHaveCount(25);
  await page.getByRole("button", { name: "Mostrar só os primeiros" }).click();
  await expect(rows).toHaveCount(20);
});

test("rascunho: a audiência muda na hora, sem confirmação", async ({ page, request }) => {
  const created = await request.post("/api/playlists", { data: { timezone: "UTC" } });
  expect(created.status()).toBe(201);
  const { editToken } = (await created.json()) as { editToken: string };
  try {
    await page.goto(`/e/${editToken}`);
    await openAudience(page);
    await page.locator('label[for="audience-invite"]').click();
    await expect(page.locator("#audience-invite")).toBeChecked({ timeout: 20_000 });
    await expect(page.getByText("Quem já tem o link e não tem convite")).toHaveCount(0);
    expect(await audienceOf(request, editToken)).toBe("invite");
    // Um rascunho também gera convites.
    await page.locator("#invite-count").fill("2");
    await page.locator("#invite-count").blur();
    await page.getByRole("button", { name: "Gerar 2 convites sem nome" }).click();
    await expect(page.locator("#audience-body ul > li")).toHaveCount(2, { timeout: 20_000 });
  } finally {
    await request.delete(`/api/edit/${editToken}`);
  }
});

// --- Recebidas: anexar à conta e listar (T130) ---------------------------------------------------------------------

/** Abre o convite 1 num aparelho sem conta, até a playlist abrir. */
async function openWithoutAccount(context: BrowserContext) {
  const page = await context.newPage();
  await page.goto(`/c/${codes[0]!.code}`);
  await waitHydrated(page, "button");
  await page.getByRole("button", { name: "Abrir neste aparelho" }).click();
  await expect(page).toHaveURL(`${ORIGIN}/p/${playlist.slug}`, { timeout: 30_000 });
  return page;
}

test("sem conta: a página inicial lista os convites abertos neste aparelho; logado, não", async ({
  browser,
}) => {
  const context = await freshContext(browser);
  try {
    const page = await openWithoutAccount(context);
    await page.goto("/");
    const section = page.getByRole("region", { name: "Recebidas neste aparelho" });
    await expect(section.getByText(TITLE)).toBeVisible({ timeout: 30_000 });
    await expect(section.getByText("Esta lista fica só neste aparelho.")).toBeVisible();
    await section.getByRole("link", { name: `Abrir “${TITLE}”` }).click();
    await expect(page).toHaveURL(`${ORIGIN}/p/${playlist.slug}`, { timeout: 30_000 });

    // Com uma conta (o convite passa para ela pelo cookie ao entrar), a lista da página inicial some: está em /conta.
    const { email, ip } = identity();
    await context.setExtraHTTPHeaders({ ...clockAt(dec(2, 12)), "x-forwarded-for": ip });
    await makeAccount(context, email, ip, "Ana Souza");
    await page.goto("/");
    await expect(
      page
        .getByRole("link", { name: "Conta" })
        .or(page.getByRole("link", { name: /Ana/ }))
        .first(),
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("region", { name: "Recebidas neste aparelho" })).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("criar a conta leva o convite do aparelho para ela (pelo cookie): a mesma conta abre em outro aparelho e vê em Recebidas", async ({
  browser,
  request,
}) => {
  const { email, ip } = identity();
  const phone = await freshContext(browser);
  const laptop = await freshContext(browser);
  try {
    await openWithoutAccount(phone);
    await phone.setExtraHTTPHeaders({ ...clockAt(dec(2, 12)), "x-forwarded-for": ip });
    await makeAccount(phone, email, ip, "Ana Souza");

    // O convite passou para a conta: quem cria vê o nome dela.
    const view = (await (await request.get(`/api/edit/${playlist.editToken}`)).json()) as {
      invites: { items: { claimedBy: unknown }[] };
    };
    expect(view.invites.items[0]!.claimedBy).toEqual({ kind: "account", displayName: "Ana Souza" });

    // Em outro aparelho, sem cookie de convite, a conta abre a playlist e a vê em Recebidas.
    await laptop.setExtraHTTPHeaders({ ...clockAt(dec(2, 12)), "x-forwarded-for": ip });
    await loginIn(laptop, email, ip);
    const page = await laptop.newPage();
    await page.goto(`/p/${playlist.slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(TITLE, { timeout: 30_000 });
    expect(await cookieOf(laptop)).toBeUndefined();
    await page.goto("/conta");
    const received = page.getByRole("region", { name: "Recebidas" });
    await expect(received.getByText(TITLE)).toBeVisible({ timeout: 30_000 });
    await expect(received.getByText("de Ana")).toBeVisible();
    await expect(received.getByRole("link", { name: `Abrir “${TITLE}”` })).toHaveAttribute(
      "href",
      `/p/${playlist.slug}`,
    );
  } finally {
    await phone.close();
    await laptop.close();
  }
});

test("o cookie foi apagado e o localStorage não: entrar e abrir /conta leva o convite para a conta", async ({
  browser,
  request,
}) => {
  const { email, ip } = identity();
  const phone = await freshContext(browser);
  const laptop = await freshContext(browser);
  try {
    const page = await openWithoutAccount(phone);
    expect(await page.evaluate(() => localStorage.getItem("sereno-received"))).toContain(
      playlist.slug,
    );

    // O cookie do aparelho some (o navegador o apagou); o `localStorage` fica.
    const rest = (await phone.cookies()).filter((c) => c.name !== `sereno_i_${playlist.slug}`);
    await phone.clearCookies();
    await phone.addCookies(rest);
    expect(await cookieOf(phone)).toBeUndefined();

    // Cria a conta (sem o cookie, nada passa pela entrada) e abre /conta: o `localStorage` manda os tokens.
    await phone.setExtraHTTPHeaders({ ...clockAt(dec(2, 12)), "x-forwarded-for": ip });
    await makeAccount(phone, email, ip, "Ana Souza");
    const before = (await (await request.get(`/api/edit/${playlist.editToken}`)).json()) as {
      invites: { items: { claimedBy: unknown }[] };
    };
    expect(before.invites.items[0]!.claimedBy).toEqual({ kind: "device" });

    await page.goto("/conta");
    await expect(page.getByText("1 convite deste aparelho foi para a sua conta.")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole("region", { name: "Recebidas" }).getByText(TITLE)).toBeVisible();
    const after = (await (await request.get(`/api/edit/${playlist.editToken}`)).json()) as {
      invites: { items: { claimedBy: unknown }[] };
    };
    expect(after.invites.items[0]!.claimedBy).toEqual({
      kind: "account",
      displayName: "Ana Souza",
    });

    // E a conta abre a playlist em outro aparelho.
    await laptop.setExtraHTTPHeaders({ ...clockAt(dec(2, 12)), "x-forwarded-for": ip });
    await loginIn(laptop, email, ip);
    const other = await laptop.newPage();
    await other.goto(`/p/${playlist.slug}`);
    await expect(other.getByRole("heading", { level: 1 })).toHaveText(TITLE, { timeout: 30_000 });
  } finally {
    await phone.close();
    await laptop.close();
  }
});
