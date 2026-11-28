import { describe, expect, it, vi } from "vitest";
import { editorApi } from "./api";
import { TOKEN, makeView } from "./fixtures";

const reply = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : typeof body === "string" ? body : JSON.stringify(body), {
    status,
  });

function fake(response: Response | Error) {
  return vi.fn<typeof fetch>(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
}

describe("editorApi", () => {
  it("cada rota usa o método e o caminho de 05-api.md, com o token codificado", async () => {
    const doFetch = fake(reply(200, makeView()));
    const api = editorApi(TOKEN, doFetch);
    await api.get();
    await api.patchPlaylist({ title: "x" });
    await api.addTrack({ url: "https://youtu.be/dQw4w9WgXcQ" });
    await api.patchTrack("t-1", { note: "n" });
    await api.deleteTrack("t-1");
    await api.reorder(["a", "b"]);
    await api.publish();
    await api.unpublish();
    await api.generateInvites({ labels: ["Ana"] });
    await api.labelInvite("i-1", "Bia");
    await api.revokeInvite("i-1");
    await api.reopenInvite("i-1");
    await api.attach();
    await api.deletePlaylist();
    await api.deleteReply("r-1");
    await api.deleteAllReplies();
    const sent = doFetch.mock.calls.map(([url, init]) => `${init?.method} ${url}`);
    expect(sent).toEqual([
      `GET /api/edit/${TOKEN}`,
      `PATCH /api/edit/${TOKEN}`,
      `POST /api/edit/${TOKEN}/tracks`,
      `PATCH /api/edit/${TOKEN}/tracks/t-1`,
      `DELETE /api/edit/${TOKEN}/tracks/t-1`,
      `PUT /api/edit/${TOKEN}/tracks/order`,
      `POST /api/edit/${TOKEN}/publish`,
      `POST /api/edit/${TOKEN}/unpublish`,
      `POST /api/edit/${TOKEN}/invites`,
      `PATCH /api/edit/${TOKEN}/invites/i-1`,
      `POST /api/edit/${TOKEN}/invites/i-1/revoke`,
      `POST /api/edit/${TOKEN}/invites/i-1/reopen`,
      `POST /api/edit/${TOKEN}/attach`,
      `DELETE /api/edit/${TOKEN}`,
      `DELETE /api/edit/${TOKEN}/replies/r-1`,
      `DELETE /api/edit/${TOKEN}/replies`,
    ]);
  });

  it("manda JSON só quando há corpo", async () => {
    const doFetch = fake(reply(200, makeView()));
    const api = editorApi(TOKEN, doFetch);
    await api.patchPlaylist({ title: "x", description: null });
    await api.reorder(["a"]);
    await api.get();
    const [, patch] = doFetch.mock.calls[0]!;
    expect(patch?.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(patch?.body as string)).toEqual({ title: "x", description: null });
    expect(JSON.parse(doFetch.mock.calls[1]![1]?.body as string)).toEqual({ trackIds: ["a"] });
    expect(doFetch.mock.calls[2]![1]?.body).toBeUndefined();
    expect(doFetch.mock.calls[2]![1]?.headers).toBeUndefined();
  });

  it("um token ou id estranho não escapa do caminho", async () => {
    const doFetch = fake(reply(200, makeView()));
    const api = editorApi("a/b?c", doFetch);
    await api.deleteTrack("../x");
    expect(doFetch.mock.calls[0]![0]).toBe("/api/edit/a%2Fb%3Fc/tracks/..%2Fx");
  });

  it("sucesso devolve a view", async () => {
    const view = makeView();
    expect(await editorApi(TOKEN, fake(reply(200, view))).get()).toEqual({ ok: true, view });
    expect(await editorApi(TOKEN, fake(reply(201, view))).addTrack({ url: "x" })).toMatchObject({
      ok: true,
    });
  });

  it("erro no formato de 05 volta com status, código e mensagem", async () => {
    const response = reply(409, { error: { code: "LOCKED", message: "Já liberada." } });
    expect(await editorApi(TOKEN, fake(response)).patchTrack("t", {})).toEqual({
      ok: false,
      status: 409,
      code: "LOCKED",
      message: "Já liberada.",
    });
  });

  it("rede fora do ar é status 0 e NETWORK", async () => {
    expect(await editorApi(TOKEN, fake(new TypeError("Failed to fetch"))).get()).toEqual({
      ok: false,
      status: 0,
      code: "NETWORK",
      message: "",
    });
  });

  it("resposta que não é do app (proxy, HTML, vazia) é INTERNAL, com o status que veio", async () => {
    for (const response of [
      reply(502, "<html>Bad Gateway</html>"),
      reply(500),
      reply(404, "null"),
    ]) {
      const result = await editorApi(TOKEN, fake(response)).get();
      expect(result).toMatchObject({ ok: false, code: "INTERNAL", message: "" });
    }
    expect((await editorApi(TOKEN, fake(reply(502, "x"))).get()).ok).toBe(false);
  });

  it("200 sem uma view é erro, não uma tela vazia", async () => {
    for (const body of [{}, "texto", null, { playlist: {} }, []]) {
      const result = await editorApi(TOKEN, fake(reply(200, body))).get();
      expect(result, JSON.stringify(body)).toMatchObject({ ok: false, code: "INTERNAL" });
    }
  });
});

describe("editorApi.deletePlaylist", () => {
  it("204 sem corpo é sucesso (não é a EditorView que as outras rotas devolvem)", async () => {
    expect(await editorApi(TOKEN, fake(reply(204))).deletePlaylist()).toEqual({ ok: true });
  });

  it("a recusa do servidor vem no formato único, com o status", async () => {
    const doFetch = fake(reply(404, { error: { code: "NOT_FOUND", message: "Não encontrada." } }));
    expect(await editorApi(TOKEN, doFetch).deletePlaylist()).toEqual({
      ok: false,
      status: 404,
      code: "NOT_FOUND",
      message: "Não encontrada.",
    });
  });

  it("um 502 de proxy (corpo que não é JSON) e a rede fora são falhas, nunca sucesso", async () => {
    const proxy = await editorApi(TOKEN, fake(reply(502, "Bad Gateway"))).deletePlaylist();
    expect(proxy).toMatchObject({ ok: false, status: 502, code: "INTERNAL" });
    const offline = await editorApi(TOKEN, fake(new TypeError("fetch failed"))).deletePlaylist();
    expect(offline).toMatchObject({ ok: false, status: 0, code: "NETWORK" });
  });
});

describe("editorApi.duplicate (T73)", () => {
  const COPY = "k7Qx9mPz2LwRa1B2c3D4e5F6";

  it("POST /api/edit/:token/duplicate, sem corpo; 201 devolve o token da cópia", async () => {
    const doFetch = fake(reply(201, { editToken: COPY, editUrl: `https://x/e/${COPY}` }));
    expect(await editorApi(TOKEN, doFetch).duplicate()).toEqual({ ok: true, token: COPY });
    const [url, init] = doFetch.mock.calls[0]!;
    expect(`${init?.method} ${url}`).toBe(`POST /api/edit/${TOKEN}/duplicate`);
    expect(init?.body).toBeUndefined();
  });

  it("com o código (T144), manda JSON com ele; o código nunca vai na URL", async () => {
    const doFetch = fake(reply(201, { editToken: COPY, editUrl: `https://x/e/${COPY}` }));
    expect(await editorApi(TOKEN, doFetch).duplicate("segredo")).toEqual({ ok: true, token: COPY });
    const [url, init] = doFetch.mock.calls[0]!;
    expect(String(url)).toBe(`/api/edit/${TOKEN}/duplicate`);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ inviteCode: "segredo" });
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
  });

  it("201 sem um token no formato certo é falha (nunca se navega para um link inventado)", async () => {
    for (const body of [{}, { editToken: "../admin" }, { editToken: 42 }, "ok"]) {
      const result = await editorApi(TOKEN, fake(reply(201, body))).duplicate();
      expect(result, JSON.stringify(body)).toMatchObject({ ok: false, code: "INTERNAL" });
    }
  });

  it("a recusa do servidor vem no formato único; a rede fora é NETWORK", async () => {
    const gone = fake(reply(410, { error: { code: "GONE", message: "Removida." } }));
    expect(await editorApi(TOKEN, gone).duplicate()).toEqual({
      ok: false,
      status: 410,
      code: "GONE",
      message: "Removida.",
    });
    const offline = await editorApi(TOKEN, fake(new TypeError("fetch failed"))).duplicate();
    expect(offline).toMatchObject({ ok: false, status: 0, code: "NETWORK" });
  });

  it("convites: o corpo de gerar e o nome vão em JSON, e o id não escapa do caminho", async () => {
    const doFetch = fake(reply(200, makeView()));
    const api = editorApi(TOKEN, doFetch);
    await api.generateInvites({ count: 3 });
    await api.labelInvite("../x?y", "Bia");
    expect(JSON.parse(doFetch.mock.calls[0]![1]?.body as string)).toEqual({ count: 3 });
    expect(doFetch.mock.calls[1]![0]).toBe(`/api/edit/${TOKEN}/invites/..%2Fx%3Fy`);
    expect(JSON.parse(doFetch.mock.calls[1]![1]?.body as string)).toEqual({ label: "Bia" });
  });
});
