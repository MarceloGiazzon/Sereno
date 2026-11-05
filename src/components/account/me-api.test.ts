import { describe, expect, it, vi } from "vitest";
import type { AuthResult } from "./auth-api";
import {
  attachClaimTokens,
  attachLocalPlaylists,
  listMyPlaylists,
  ownedOf,
  receivedOf,
} from "./me-api";

const fakeFetch = (body: unknown, status = 200) =>
  vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
  ) as unknown as typeof fetch & ReturnType<typeof vi.fn>;

const ok = (data: Record<string, unknown>): AuthResult => ({ ok: true, status: 200, data });
const row = { id: "3f2b8c1e", status: "draft", title: "", slug: "x" };

describe("ownedOf", () => {
  it("a lista de uma resposta com a forma certa", () => {
    expect(ownedOf(ok({ owned: [row, row], received: [] }))).toEqual([row, row]);
    expect(ownedOf(ok({ owned: [] }))).toEqual([]);
  });

  it("resposta de erro, sem lista, lista que não é lista ou itens sem a forma: null", () => {
    expect(ownedOf({ ok: false, status: 401, code: "UNAUTHENTICATED", message: null })).toBeNull();
    expect(ownedOf(ok({}))).toBeNull();
    expect(ownedOf(ok({ owned: "x" }))).toBeNull();
    expect(ownedOf(ok({ owned: [row, null] }))).toBeNull();
    expect(ownedOf(ok({ owned: [{ id: 1, status: "draft" }] }))).toBeNull();
    expect(ownedOf(ok({ owned: [{ id: "a" }] }))).toBeNull();
  });
});

describe("as chamadas", () => {
  it("listMyPlaylists: GET /api/me/playlists, sem corpo", async () => {
    const doFetch = fakeFetch({ owned: [] });
    await listMyPlaylists(doFetch);
    expect(doFetch).toHaveBeenCalledWith("/api/me/playlists", {
      method: "GET",
      credentials: "same-origin",
    });
  });

  it("attachLocalPlaylists: POST com os tokens em JSON", async () => {
    const doFetch = fakeFetch({ attached: 2 });
    const result = await attachLocalPlaylists(
      ["AAAAAAAAAAAAAAAAAAAAAAAA", "BBBBBBBBBBBBBBBBBBBBBBBB"],
      doFetch,
    );
    expect(result).toEqual({ ok: true, status: 200, data: { attached: 2 } });
    expect(doFetch).toHaveBeenCalledWith("/api/me/playlists/attach", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        editTokens: ["AAAAAAAAAAAAAAAAAAAAAAAA", "BBBBBBBBBBBBBBBBBBBBBBBB"],
      }),
      credentials: "same-origin",
    });
  });

  it("um 401 chega como erro com o status (a tela volta a Entrar)", async () => {
    const result = await attachLocalPlaylists(
      [],
      fakeFetch({ error: { code: "UNAUTHENTICATED", message: "x" } }, 401),
    );
    expect(result).toMatchObject({ ok: false, status: 401, code: "UNAUTHENTICATED" });
  });
});

describe("receivedOf", () => {
  const item = {
    slug: "a-aaaa1111",
    title: "A",
    creatorName: null,
    status: "published",
    claimedAt: "x",
  };

  it("a lista de uma resposta com a forma certa", () => {
    expect(
      receivedOf(ok({ owned: [], received: [item, { ...item, status: "paused" }] })),
    ).toHaveLength(2);
    expect(receivedOf(ok({ received: [] }))).toEqual([]);
  });

  it("resposta de erro, sem lista ou com itens sem a forma: null", () => {
    expect(
      receivedOf({ ok: false, status: 401, code: "UNAUTHENTICATED", message: null }),
    ).toBeNull();
    expect(receivedOf(ok({}))).toBeNull();
    expect(receivedOf(ok({ received: "x" }))).toBeNull();
    expect(receivedOf(ok({ received: [item, null] }))).toBeNull();
    expect(receivedOf(ok({ received: [{ ...item, status: "draft" }] }))).toBeNull();
    expect(receivedOf(ok({ received: [{ ...item, slug: 1 }] }))).toBeNull();
    expect(receivedOf(ok({ received: [{ slug: "a", title: "b" }] }))).toBeNull();
    expect(receivedOf(ok({ received: [{ slug: "a", status: "published" }] }))).toBeNull();
    expect(receivedOf(ok({ received: [{ title: "b", status: "published" }] }))).toBeNull();
    expect(receivedOf(ok({ received: [{ slug: "a", title: 5, status: "paused" }] }))).toBeNull();
  });
});

describe("attachClaimTokens", () => {
  it("POST /api/me/claims com os tokens em JSON", async () => {
    const doFetch = fakeFetch({ attached: 1 });
    const result = await attachClaimTokens(["AAAAAAAAAAAAAAAAAAAAAAAA"], doFetch);
    expect(result).toEqual({ ok: true, status: 200, data: { attached: 1 } });
    expect(doFetch).toHaveBeenCalledWith("/api/me/claims", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tokens: ["AAAAAAAAAAAAAAAAAAAAAAAA"] }),
      credentials: "same-origin",
    });
  });
});
