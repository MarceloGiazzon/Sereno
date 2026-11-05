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
