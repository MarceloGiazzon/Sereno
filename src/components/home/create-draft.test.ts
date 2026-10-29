import { describe, expect, it, vi } from "vitest";
import { createDraft } from "./create-draft";

const TOKEN = "k7Qx9mPz2LwRa1B2c3D4e5F6";

const reply = (status: number, body: unknown) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
const created = () => reply(201, { editToken: TOKEN, editUrl: `https://x.example/e/${TOKEN}` });
const error = (status: number, code: string) => reply(status, { error: { code, message: "m" } });

function fakeFetch(...responses: (Response | Error)[]) {
  const queue = [...responses];
  return vi.fn<typeof fetch>(async () => {
    const next = queue.shift();
    if (!next) throw new Error("pedido a mais do que o esperado");
    if (next instanceof Error) throw next;
    return next;
  });
}

const bodyOf = (doFetch: ReturnType<typeof fakeFetch>, call = 0) =>
  JSON.parse(doFetch.mock.calls[call]![1]!.body as string);

describe("createDraft", () => {
  it("POST /api/playlists em JSON e devolve o token", async () => {
    const doFetch = fakeFetch(created());
    expect(await createDraft({ timezone: "America/Sao_Paulo" }, doFetch)).toEqual({
      kind: "created",
      token: TOKEN,
    });
    expect(doFetch).toHaveBeenCalledTimes(1);
    const [url, init] = doFetch.mock.calls[0]!;
    expect(url).toBe("/api/playlists");
    expect(init!.method).toBe("POST");
    expect(init!.headers).toEqual({ "Content-Type": "application/json" });
    expect(bodyOf(doFetch)).toEqual({ timezone: "America/Sao_Paulo" });
  });

  it("só manda os campos que existem (o servidor recusa campo desconhecido, e vazio não é convite)", async () => {
    const a = fakeFetch(created());
    await createDraft({}, a);
    expect(bodyOf(a)).toEqual({});

    const b = fakeFetch(created());
    await createDraft({ inviteCode: "", timezone: "" }, b);
    expect(bodyOf(b)).toEqual({});

    const c = fakeFetch(created());
    await createDraft({ inviteCode: "segredo-da-casa", timezone: "UTC" }, c);
    expect(bodyOf(c)).toEqual({ inviteCode: "segredo-da-casa", timezone: "UTC" });
  });

  it("403 INVITE_REQUIRED: convite; 429: limite", async () => {
    expect(
      await createDraft({ inviteCode: "x" }, fakeFetch(error(403, "INVITE_REQUIRED"))),
    ).toEqual({
      kind: "invite",
    });
    expect(await createDraft({}, fakeFetch(error(429, "RATE_LIMITED")))).toEqual({ kind: "limit" });
  });

  it("403 que não é de convite (pedido de outro site) é falha, não 'código errado'", async () => {
    expect(await createDraft({}, fakeFetch(error(403, "FORBIDDEN")))).toEqual({ kind: "failed" });
    expect(await createDraft({}, fakeFetch(reply(403, "<html>")))).toEqual({ kind: "failed" });
  });

  it("400 com fuso: tenta de novo sem o fuso, uma vez só", async () => {
    const ok = fakeFetch(error(400, "VALIDATION"), created());
    expect(await createDraft({ timezone: "Etc/Estranho" }, ok)).toEqual({
      kind: "created",
      token: TOKEN,
    });
    expect(ok).toHaveBeenCalledTimes(2);
    expect(bodyOf(ok, 0)).toEqual({ timezone: "Etc/Estranho" });
    expect(bodyOf(ok, 1)).toEqual({});

    const twice = fakeFetch(error(400, "VALIDATION"), error(400, "VALIDATION"));
    expect(await createDraft({ timezone: "Etc/Estranho" }, twice)).toEqual({ kind: "failed" });
    expect(twice).toHaveBeenCalledTimes(2);
  });

  it("400 sem fuso não repete o pedido", async () => {
    const doFetch = fakeFetch(error(400, "VALIDATION"));
    expect(await createDraft({}, doFetch)).toEqual({ kind: "failed" });
    expect(doFetch).toHaveBeenCalledTimes(1);
  });

  it("nunca repete um pedido que pode ter criado o rascunho", async () => {
    for (const first of [created(), error(500, "INTERNAL"), error(429, "RATE_LIMITED")]) {
      const doFetch = fakeFetch(first);
      await createDraft({ timezone: "UTC" }, doFetch);
      expect(doFetch).toHaveBeenCalledTimes(1);
    }
  });

  it("5xx, falta de rede e corpo estranho são falha", async () => {
    expect(await createDraft({}, fakeFetch(error(500, "INTERNAL")))).toEqual({ kind: "failed" });
    expect(await createDraft({}, fakeFetch(new TypeError("Failed to fetch")))).toEqual({
      kind: "failed",
    });
    expect(await createDraft({}, fakeFetch(reply(201, "não é json")))).toEqual({ kind: "failed" });
    expect(await createDraft({}, fakeFetch(reply(201, "null")))).toEqual({ kind: "failed" });
  });

  it("201 sem um token no formato esperado é falha (o caminho viria quebrado)", async () => {
    for (const editToken of [
      undefined,
      "",
      "curto",
      `${TOKEN}x`,
      "../../x",
      7,
      `${TOKEN.slice(1)}/`,
    ]) {
      const response = reply(201, { editToken });
      expect(await createDraft({}, fakeFetch(response)), String(editToken)).toEqual({
        kind: "failed",
      });
    }
  });

  it("falha de rede no segundo pedido (sem fuso) também é falha", async () => {
    const doFetch = fakeFetch(error(400, "VALIDATION"), new TypeError("Failed to fetch"));
    expect(await createDraft({ timezone: "x" }, doFetch)).toEqual({ kind: "failed" });
  });
});
