import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ListenerScreen } from "@/components/listener/ListenerScreen";
import { createT } from "@/i18n";
import { db } from "@/server/db/client";
import { resetEnvForTests } from "@/server/env";
import * as playlistsRepo from "@/server/repos/playlists";
import { hashToken, newToken } from "@/server/security/tokens";
import { getListenerPage } from "@/server/services/listener";
import { DAY, T0, at, seedPlaylist } from "@/server/test/fixtures";
import { GET as getEdit, PATCH as patchEdit } from "./edit/[token]/route";
import { GET as getListener } from "./p/[slug]/route";

// O tema da playlist (T79): do PATCH do editor até o HTML da página de quem ouve.

// A tela do ouvinte usa o roteador do Next, que só existe no navegador.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const BASE = "http://127.0.0.1:3000";
const DAY_TWO = at(T0 + DAY + 3_600_000);

let nextIp = 0;
const freshIp = () => `10.9.${Math.floor(nextIp / 250)}.${(nextIp++ % 250) + 1}`;

function request(method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = {
    "x-forwarded-for": freshIp(),
    "x-sereno-now": DAY_TWO.toISOString(),
  };
  if (body !== undefined) headers["content-type"] = "application/json";
  return new Request(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const ctx = <T extends Record<string, string>>(params: T) => ({ params: Promise.resolve(params) });

const editor = {
  get: (token: string) => getEdit(request("GET", `/api/edit/${token}`), ctx({ token })),
  patch: (token: string, body: unknown) =>
    patchEdit(request("PATCH", `/api/edit/${token}`, body), ctx({ token })),
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const data = async (response: Response) => (await response.json()) as Record<string, any>;

async function seeded(over: Parameters<typeof seedPlaylist>[0] = {}) {
  const token = newToken();
  const playlist = await seedPlaylist({ editTokenHash: hashToken(token), ...over });
  return { ...playlist, token };
}

const html = async (slug: string) => {
  const view = await getListenerPage(slug, DAY_TWO);
  if (view.kind !== "ready" && view.kind !== "needs-start") throw new Error(view.kind);
  return renderToStaticMarkup(
    createElement(ListenerScreen, { view, t: createT("pt-BR"), locale: "pt-BR" }),
  );
};

beforeEach(() => {
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  resetEnvForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("tema da playlist (T79)", () => {
  it("a playlist nasce com o sereno, e a página sai com ele", async () => {
    const { slug, token } = await seeded();
    expect((await data(await editor.get(token))).playlist.theme).toBe("sereno");
    expect(await html(slug)).toMatch(/^<div data-palette="sereno">/);
  });

  it("o PATCH grava o tema, que chega à API e ao HTML de quem ouve", async () => {
    const { id, slug, token } = await seeded();
    const response = await editor.patch(token, { theme: "halloween" });
    expect(response.status).toBe(200);
    expect((await data(response)).playlist.theme).toBe("halloween");
    expect((await playlistsRepo.findById(db, id))!.theme).toBe("halloween");

    const api = await data(await getListener(request("GET", `/api/p/${slug}`), ctx({ slug })));
    expect(api.playlist.theme).toBe("halloween");
    expect(await html(slug)).toMatch(/^<div data-palette="halloween">/);
  });

  it("tema desconhecido dá 400 e não muda nada", async () => {
    const { id, token } = await seeded({ theme: "eco" });
    for (const theme of ["vaporwave", "", null, 3]) {
      expect((await editor.patch(token, { theme })).status, String(theme)).toBe(400);
    }
    expect((await playlistsRepo.findById(db, id))!.theme).toBe("eco");
  });

  it("o modo presente antes de começar também leva o tema", async () => {
    const { slug } = await seeded({ calendarMode: "per_listener", theme: "mexico" });
    const page = await html(slug);
    expect(page).toMatch(/^<div data-palette="mexico">/);
    expect(page).toContain("Começar hoje");
  });
});
