import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "@/server/auth/sessions";
import { db } from "@/server/db/client";
import { resetEnvForTests } from "@/server/env";
import * as playlistsRepo from "@/server/repos/playlists";
import * as usersRepo from "@/server/repos/users";
import { hashToken } from "@/server/security/tokens";
import { DAY, T0, at } from "@/server/test/fixtures";
import { POST as postAttach } from "./edit/[token]/attach/route";
import { GET as getExport } from "./edit/[token]/export/route";
import { POST as postDuplicate } from "./edit/[token]/duplicate/route";
import { POST as postPublish } from "./edit/[token]/publish/route";
import { DELETE as deleteEdit, GET as getEdit, PATCH as patchEdit } from "./edit/[token]/route";
import { POST as postTrack } from "./edit/[token]/tracks/route";
import { POST as postImport } from "./playlists/import/route";
import { POST as postPlaylists } from "./playlists/route";

const BASE = "http://127.0.0.1:3000";
const BEFORE = at(T0 - 30 * DAY);
const yt = (n: number) => `https://www.youtube.com/watch?v=vid${String(n).padStart(8, "0")}`;

let nextIp = 0;
const freshIp = () => `10.9.${Math.floor(nextIp / 250)}.${(nextIp++ % 250) + 1}`;

interface CallInit {
  body?: unknown;
  /** O cookie da sessão (`sereno_session=<token>`). */
  session?: string;
  headers?: Record<string, string>;
}

function request(method: string, path: string, init: CallInit = {}) {
  const headers: Record<string, string> = {
    "x-forwarded-for": freshIp(),
    "x-sereno-now": BEFORE.toISOString(),
    ...(init.session ? { cookie: `sereno_session=${init.session}` } : {}),
    ...init.headers,
  };
  let body: string | undefined;
  if (init.body !== undefined) {
    body = JSON.stringify(init.body);
    headers["content-type"] = "application/json";
  }
  return new Request(BASE + path, { method, headers, body });
}
const ctx = (token: string) => ({ params: Promise.resolve({ token }) });

const api = {
  create: (init?: CallInit) => postPlaylists(request("POST", "/api/playlists", init)),
  import: (init?: CallInit) => postImport(request("POST", "/api/playlists/import", init)),
  get: (key: string, init?: CallInit) =>
    getEdit(request("GET", `/api/edit/${key}`, init), ctx(key)),
  patch: (key: string, body: unknown, init?: CallInit) =>
    patchEdit(request("PATCH", `/api/edit/${key}`, { ...init, body }), ctx(key)),
  remove: (key: string, init?: CallInit) =>
    deleteEdit(request("DELETE", `/api/edit/${key}`, init), ctx(key)),
  addTrack: (key: string, body: unknown, init?: CallInit) =>
    postTrack(request("POST", `/api/edit/${key}/tracks`, { ...init, body }), ctx(key)),
  publish: (key: string, init?: CallInit) =>
    postPublish(request("POST", `/api/edit/${key}/publish`, init), ctx(key)),
  export: (key: string, init?: CallInit) =>
    getExport(request("GET", `/api/edit/${key}/export`, init), ctx(key)),
  duplicate: (key: string, init?: CallInit) =>
    postDuplicate(request("POST", `/api/edit/${key}/duplicate`, init), ctx(key)),
  attach: (key: string, init?: CallInit) =>
    postAttach(request("POST", `/api/edit/${key}/attach`, init), ctx(key)),
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const data = async (response: Response) => (await response.json()) as Record<string, any>;

async function account(email: string) {
  const user = await usersRepo.insert(db, { email, displayName: "Conta", emailVerifiedAt: BEFORE });
  return { user, session: await createSession(db, user.id, BEFORE) };
}
const playlistOf = async (token: string) =>
  (await playlistsRepo.findByEditTokenHash(db, hashToken(token)))!;

beforeEach(() => {
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  vi.stubEnv("SERENO_FAKE_OEMBED", "1");
  vi.stubEnv("PUBLIC_URL", "https://sereno.example.com");
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("criar logado", () => {
  it("POST /api/playlists com a sessão grava o dono; sem sessão, não", async () => {
    const { user, session } = await account("ana@exemplo.com");
    const mine = await data(await api.create({ session, body: { timezone: "UTC" } }));
    expect((await playlistOf(mine.editToken)).ownerUserId).toBe(user.id);
    const anonymous = await data(await api.create({ body: { timezone: "UTC" } }));
    expect((await playlistOf(anonymous.editToken)).ownerUserId).toBeNull();
  });

  it("POST /api/playlists/import com a sessão grava o dono; sem sessão, não", async () => {
    const file = {
      title: "Doze canções",
      timezone: "UTC",
      releaseTime: "00:00",
      startDate: "2026-12-01",
      tracks: [{ url: yt(1), title: "A", artist: "B" }],
    };
    const { user, session } = await account("ana@exemplo.com");
    const mine = await api.import({ session, body: { file } });
    expect(mine.status).toBe(201);
    expect((await playlistOf((await data(mine)).editToken)).ownerUserId).toBe(user.id);
    const anonymous = await api.import({ body: { file } });
    expect(anonymous.status).toBe(201);
    expect((await playlistOf((await data(anonymous)).editToken)).ownerUserId).toBeNull();
  });

  it("uma sessão que não vale (token solto ou desconhecido) cria como visitante", async () => {
    const created = await api.create({ session: "x".repeat(24), body: { timezone: "UTC" } });
    expect(created.status).toBe(201);
    expect((await playlistOf((await data(created)).editToken)).ownerUserId).toBeNull();
  });

  it("CREATE_REQUIRES_ACCOUNT=1: sem sessão 403 ACCOUNT_REQUIRED, em criar e em importar", async () => {
    vi.stubEnv("CREATE_REQUIRES_ACCOUNT", "1");
    resetEnvForTests();
    for (const response of [
      await api.create({ body: { timezone: "UTC" } }),
      await api.import({ body: { file: { tracks: [] } } }),
    ]) {
      expect(response.status).toBe(403);
      expect(await data(response)).toMatchObject({ error: { code: "ACCOUNT_REQUIRED" } });
    }
    const { session } = await account("ana@exemplo.com");
    expect((await api.create({ session, body: { timezone: "UTC" } })).status).toBe(201);
  });
});

describe("/api/edit/<id da playlist> com a sessão do dono", () => {
  async function owned(email = "ana@exemplo.com") {
    const { user, session } = await account(email);
    const created = await data(await api.create({ session, body: { timezone: "UTC" } }));
    return {
      user,
      session,
      id: (await playlistOf(created.editToken)).id,
      token: created.editToken,
    };
  }

  it("lê, edita, adiciona faixa, publica, exporta e apaga, como pelo token", async () => {
    const { session, id } = await owned();
    const view = await data(await api.get(id, { session }));
    expect(view.access).toEqual({ via: "owner", owned: true, canAttach: false });

    const patched = await api.patch(
      id,
      { title: "Dez", releaseTime: "00:00", startDate: "2026-12-01" },
      { session },
    );
    expect(patched.status).toBe(200);
    expect((await data(patched)).playlist.title).toBe("Dez");

    expect((await api.addTrack(id, { url: yt(1) }, { session })).status).toBe(201);
    const published = await api.publish(id, { session });
    expect(published.status).toBe(200);
    expect((await data(published)).playlist.status).toBe("published");

    const file = await api.export(id, { session });
    expect(file.status).toBe(200);
    expect(await file.json()).toMatchObject({ title: "Dez" });

    expect((await api.remove(id, { session })).status).toBe(204);
    expect((await api.get(id, { session })).status).toBe(404);
  });

  it("sem sessão, com sessão de outra conta ou com sessão inventada: 404, e nada muda", async () => {
    const { id, token } = await owned();
    const bia = await account("bia@exemplo.com");
    for (const session of [undefined, bia.session, "x".repeat(24)]) {
      for (const response of [
        await api.get(id, { session }),
        await api.patch(id, { title: "Invadida" }, { session }),
        await api.addTrack(id, { url: yt(1) }, { session }),
        await api.publish(id, { session }),
        await api.export(id, { session }),
        await api.duplicate(id, { session }),
        await api.remove(id, { session }),
      ]) {
        expect(response.status).toBe(404);
        expect(await data(response)).toMatchObject({ error: { code: "NOT_FOUND" } });
      }
    }
    expect((await playlistOf(token)).title).toBe("");
  });

  it("o mesmo 404 serve para um id que não existe (não dá para saber se a playlist existe)", async () => {
    const { session } = await account("ana@exemplo.com");
    const missing = await api.get("3f2b8c1e-5d4a-4e7b-9c0d-1a2b3c4d5e6f", { session });
    expect(missing.status).toBe(404);
  });

  it("uma chave que não é token nem uuid dá 404 sem ir ao banco", async () => {
    const { session } = await account("ana@exemplo.com");
    for (const key of ["curto", "x".repeat(25), "not-a-uuid-at-all"]) {
      expect((await api.get(key, { session })).status).toBe(404);
    }
  });

  it("duplicar pelo id: a cópia é da conta e tem o próprio link de edição", async () => {
    const { user, session, id } = await owned();
    const copy = await api.duplicate(id, { session });
    expect(copy.status).toBe(201);
    const body = await data(copy);
    expect(body.editToken).toMatch(/^[0-9a-zA-Z]{24}$/);
    expect((await playlistOf(body.editToken)).ownerUserId).toBe(user.id);
  });
});

describe("POST /api/edit/<token>/attach", () => {
  it("guarda na conta da sessão; a view diz que agora é dela", async () => {
    const { user, session } = await account("ana@exemplo.com");
    const { editToken } = await data(await api.create({ body: { timezone: "UTC" } }));
    const before = await data(await api.get(editToken, { session }));
    expect(before.access).toEqual({ via: "token", owned: false, canAttach: true });

    const response = await api.attach(editToken, { session });
    expect(response.status).toBe(200);
    expect((await data(response)).access).toEqual({ via: "token", owned: true, canAttach: false });
    expect((await playlistOf(editToken)).ownerUserId).toBe(user.id);
    expect((await api.attach(editToken, { session })).status).toBe(200);
  });

  it("sem sessão 401; de outra conta 409 LOCKED; token errado 404; id da playlist 404", async () => {
    const ana = await account("ana@exemplo.com");
    const bia = await account("bia@exemplo.com");
    const { editToken } = await data(
      await api.create({ session: ana.session, body: { timezone: "UTC" } }),
    );

    const anonymous = await api.attach(editToken);
    expect(anonymous.status).toBe(401);
    expect(await data(anonymous)).toMatchObject({ error: { code: "UNAUTHENTICATED" } });

    const taken = await api.attach(editToken, { session: bia.session });
    expect(taken.status).toBe(409);
    expect(await data(taken)).toMatchObject({
      error: { code: "LOCKED", message: "Esta playlist já está na conta de outra pessoa." },
    });
    expect((await playlistOf(editToken)).ownerUserId).toBe(ana.user.id);

    expect((await api.attach("x".repeat(24), { session: bia.session })).status).toBe(404);
    const id = (await playlistOf(editToken)).id;
    expect((await api.attach(id, { session: ana.session })).status).toBe(404);
  });

  it("um pedido nascido em outro site é recusado (403) e nada muda", async () => {
    const { session } = await account("ana@exemplo.com");
    const { editToken } = await data(await api.create({ body: { timezone: "UTC" } }));
    const response = await api.attach(editToken, {
      session,
      headers: { "sec-fetch-site": "cross-site" },
    });
    expect(response.status).toBe(403);
    expect((await playlistOf(editToken)).ownerUserId).toBeNull();
  });
});
