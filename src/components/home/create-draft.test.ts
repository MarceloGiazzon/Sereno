import { describe, expect, it, vi } from "vitest";
import { MAX_IMPORT_BYTES, createDraft, importDraft } from "./create-draft";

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

describe("importDraft (T73)", () => {
  const file = {
    title: "Doze",
    timezone: "UTC",
    releaseTime: "08:00",
    startDate: "2026-12-01",
    tracks: [],
  };
  const text = JSON.stringify(file);

  it("POST /api/playlists/import com o arquivo já lido como JSON e devolve o token", async () => {
    const doFetch = fakeFetch(created());
    expect(await importDraft({ text }, doFetch)).toEqual({ kind: "created", token: TOKEN });
    const [url, init] = doFetch.mock.calls[0]!;
    expect(url).toBe("/api/playlists/import");
    expect(init!.method).toBe("POST");
    expect(bodyOf(doFetch)).toEqual({ file });
  });

  it("o convite vai junto quando existe; vazio não vai", async () => {
    const a = fakeFetch(created());
    await importDraft({ text, inviteCode: "segredo" }, a);
    expect(bodyOf(a)).toEqual({ file, inviteCode: "segredo" });
    const b = fakeFetch(created());
    await importDraft({ text, inviteCode: "" }, b);
    expect(bodyOf(b)).toEqual({ file });
  });

  it("texto que não é JSON nem sai do aparelho", async () => {
    const doFetch = fakeFetch();
    for (const bad of ["", "{", "não é json", "<html>"]) {
      expect(await importDraft({ text: bad }, doFetch)).toEqual({ kind: "unreadable" });
    }
    expect(doFetch).not.toHaveBeenCalled();
  });

  it("acima de 4 MB (contados em bytes, não em letras) também não sai do aparelho", async () => {
    const doFetch = fakeFetch();
    const accents = `"${"á".repeat(MAX_IMPORT_BYTES / 2)}"`; // metade das letras, o dobro dos bytes
    expect(await importDraft({ text: accents }, doFetch)).toEqual({ kind: "tooBig" });
    expect(doFetch).not.toHaveBeenCalled();
  });

  it("400 do servidor: a mensagem dele e os lugares do problema", async () => {
    const doFetch = fakeFetch(
      reply(400, {
        error: {
          code: "VALIDATION",
          message: "Esse arquivo não vale como playlist do Sereno.",
          details: { fields: ["Faixa 2 · Link", 3, "Fuso horário"] },
        },
      }),
    );
    expect(await importDraft({ text }, doFetch)).toEqual({
      kind: "invalid",
      message: "Esse arquivo não vale como playlist do Sereno.",
      fields: ["Faixa 2 · Link", "Fuso horário"],
    });
  });

  it("400 sem mensagem (um proxy, por exemplo) é falha comum", async () => {
    expect(await importDraft({ text }, fakeFetch(reply(400, "Bad Request")))).toEqual({
      kind: "failed",
    });
  });

  it("convite, limite, rede e 201 sem token", async () => {
    expect(await importDraft({ text }, fakeFetch(error(403, "INVITE_REQUIRED")))).toEqual({
      kind: "invite",
    });
    expect(await importDraft({ text }, fakeFetch(error(429, "RATE_LIMITED")))).toEqual({
      kind: "limit",
    });
    expect(await importDraft({ text }, fakeFetch(new TypeError("offline")))).toEqual({
      kind: "failed",
    });
    expect(await importDraft({ text }, fakeFetch(reply(201, { editToken: "curto" })))).toEqual({
      kind: "failed",
    });
  });

  it("nunca tenta de novo: outro pedido criaria outra playlist", async () => {
    const doFetch = fakeFetch(reply(500, "erro"), created());
    expect(await importDraft({ text }, doFetch)).toEqual({ kind: "failed" });
    expect(doFetch).toHaveBeenCalledTimes(1);
  });
});
