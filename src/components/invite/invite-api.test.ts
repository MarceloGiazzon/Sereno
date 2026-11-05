import { describe, expect, it, vi } from "vitest";
import type { AuthResult } from "../account/auth-api";
import { claimInvite, claimOutcome } from "./invite-api";

const ok = (data: Record<string, unknown>): AuthResult => ({ ok: true, status: 200, data });
const fail = (status: number, code: string | null = null): AuthResult => ({
  ok: false,
  status,
  code,
  message: null,
});
const TOKEN = "k7Qx9mPz2LwRa1B2c3D4e5F6";

describe("claimInvite", () => {
  it("POST /api/c/<código>/claim, sem corpo, na mesma origem", async () => {
    const doFetch = vi.fn(
      async () => new Response(JSON.stringify({ slug: "a-aaaa1111", claimToken: TOKEN })),
    ) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
    await claimInvite("AbCdEfGhIjKlMnOpQrStUvWx", doFetch);
    expect(doFetch).toHaveBeenCalledWith("/api/c/AbCdEfGhIjKlMnOpQrStUvWx/claim", {
      method: "POST",
      credentials: "same-origin",
    });
  });

  it("o código não escapa do caminho", async () => {
    const doFetch = vi.fn(async () => new Response("{}")) as unknown as typeof fetch &
      ReturnType<typeof vi.fn>;
    await claimInvite("../x?y=1", doFetch);
    expect(doFetch.mock.calls[0]![0]).toBe("/api/c/..%2Fx%3Fy%3D1/claim");
  });
});

describe("claimOutcome", () => {
  it("aberto: o slug e o token novo", () => {
    expect(claimOutcome(ok({ slug: "dezembro-k7qx9m2p", claimToken: TOKEN }))).toEqual({
      kind: "opened",
      slug: "dezembro-k7qx9m2p",
      claimToken: TOKEN,
    });
  });

  it("aberto sem token novo (já era deste aparelho ou desta conta): token nulo", () => {
    expect(claimOutcome(ok({ slug: "a-aaaa1111", claimToken: null }))).toEqual({
      kind: "opened",
      slug: "a-aaaa1111",
      claimToken: null,
    });
    // Um token com a forma errada nunca vai para o `localStorage`.
    expect(claimOutcome(ok({ slug: "a-aaaa1111", claimToken: "curto" }))).toMatchObject({
      kind: "opened",
      claimToken: null,
    });
    expect(claimOutcome(ok({ slug: "a-aaaa1111", claimToken: 5 }))).toMatchObject({
      claimToken: null,
    });
  });

  it("um slug que não tem a forma de um slug não vira caminho: erro", () => {
    for (const slug of ["../etc", "https://mal.com", "A", "", 5, null, undefined, "x".repeat(81)]) {
      expect(claimOutcome(ok({ slug, claimToken: TOKEN })), String(slug)).toEqual({
        kind: "error",
      });
    }
    expect(claimOutcome(ok({}))).toEqual({ kind: "error" });
  });

  it("já aberto por outra pessoa, revogado, removido ou rascunho: recarrega a página", () => {
    expect(claimOutcome(fail(409, "INVITE_USED"))).toEqual({ kind: "reload" });
    expect(claimOutcome(fail(404, "NOT_FOUND"))).toEqual({ kind: "reload" });
    expect(claimOutcome(fail(409, "LOCKED"))).toEqual({ kind: "reload" });
  });

  it("muitas tentativas: limite", () => {
    expect(claimOutcome(fail(429, "RATE_LIMITED"))).toEqual({ kind: "limit" });
  });

  it("sem rede ou erro do servidor: erro", () => {
    expect(claimOutcome(fail(0, "NETWORK"))).toEqual({ kind: "error" });
    expect(claimOutcome(fail(500, "INTERNAL"))).toEqual({ kind: "error" });
    expect(claimOutcome(fail(403, "FORBIDDEN"))).toEqual({ kind: "error" });
  });
});
