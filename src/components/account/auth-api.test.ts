import { describe, expect, it, vi } from "vitest";
import {
  destination,
  errorText,
  forgotPassword,
  logIn,
  postAuth,
  resendVerification,
  resetPassword,
  signUp,
  verifyEmail,
  type AuthResult,
} from "./auth-api";

const fakeFetch = (response: Response | Error) =>
  vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("postAuth", () => {
  it("manda JSON com a mesma origem e devolve o corpo do sucesso", async () => {
    const doFetch = fakeFetch(json({ next: "/conta" }));
    const result = await postAuth("/api/auth/login", { email: "a@b.com" }, doFetch);
    expect(result).toEqual({ ok: true, status: 200, data: { next: "/conta" } });
    expect(doFetch).toHaveBeenCalledWith("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "a@b.com" }),
      credentials: "same-origin",
    });
  });

  it("202 também é sucesso", async () => {
    const result = await postAuth("/x", {}, fakeFetch(json({ ok: true }, 202)));
    expect(result).toMatchObject({ ok: true, status: 202, data: { ok: true } });
  });

  it("erro do servidor: o código e o texto, já na língua de quem pediu", async () => {
    const body = { error: { code: "INVALID_CREDENTIALS", message: "E-mail ou senha incorretos." } };
    const result = await postAuth("/x", {}, fakeFetch(json(body, 401)));
    expect(result).toEqual({
      ok: false,
      status: 401,
      code: "INVALID_CREDENTIALS",
      message: "E-mail ou senha incorretos.",
    });
  });

  it("sem rede: status 0 e código NETWORK", async () => {
    expect(await postAuth("/x", {}, fakeFetch(new TypeError("Failed to fetch")))).toEqual({
      ok: false,
      status: 0,
      code: "NETWORK",
      message: null,
    });
  });

  it("resposta que não é JSON (um proxy) não derruba: erro sem código nem texto", async () => {
    const proxy = new Response("<html>502</html>", { status: 502 });
    expect(await postAuth("/x", {}, fakeFetch(proxy))).toEqual({
      ok: false,
      status: 502,
      code: null,
      message: null,
    });
    // E um sucesso sem JSON vira um corpo vazio.
    expect(await postAuth("/x", {}, fakeFetch(new Response("", { status: 200 })))).toMatchObject({
      ok: true,
      data: {},
    });
  });

  it("um corpo de erro de forma inesperada não quebra", async () => {
    for (const body of [null, [], "texto", { error: "x" }, { error: { code: 5, message: {} } }]) {
      expect(await postAuth("/x", {}, fakeFetch(json(body, 400)))).toEqual({
        ok: false,
        status: 400,
        code: null,
        message: null,
      });
    }
  });
});

describe("as chamadas", () => {
  const cases: [string, (f: typeof fetch) => Promise<AuthResult>, string, unknown][] = [
    [
      "signUp",
      (f) =>
        signUp({ email: "a@b.com", password: "12345678", displayName: "Ana", next: "/c/x" }, f),
      "/api/auth/signup",
      { email: "a@b.com", password: "12345678", displayName: "Ana", next: "/c/x" },
    ],
    [
      "logIn",
      (f) => logIn({ email: "a@b.com", password: "x" }, f),
      "/api/auth/login",
      { email: "a@b.com", password: "x" },
    ],
    [
      "resendVerification",
      (f) => resendVerification("a@b.com", f),
      "/api/auth/resend",
      { email: "a@b.com" },
    ],
    ["verifyEmail", (f) => verifyEmail({ token: "t" }, f), "/api/auth/verify", { token: "t" }],
    [
      "forgotPassword",
      (f) => forgotPassword("a@b.com", f),
      "/api/auth/forgot",
      { email: "a@b.com" },
    ],
    [
      "resetPassword",
      (f) => resetPassword({ token: "t", password: "12345678" }, f),
      "/api/auth/reset",
      { token: "t", password: "12345678" },
    ],
  ];
  it.each(cases)(
    "%s fala com a rota certa e manda o corpo certo",
    async (_name, call, path, body) => {
      const doFetch = fakeFetch(json({ ok: true }));
      await call(doFetch);
      expect(doFetch).toHaveBeenCalledTimes(1);
      const [url, init] = doFetch.mock.calls[0] as [string, RequestInit];
      expect(url).toBe(path);
      expect(JSON.parse(init.body as string)).toEqual(body);
    },
  );
});

describe("destination", () => {
  const ok = (data: Record<string, unknown>): AuthResult & { ok: true } => ({
    ok: true,
    status: 200,
    data,
  });

  it("segue o `next` do servidor, e só se for um caminho deste site", () => {
    expect(destination(ok({ next: "/p/doze" }))).toBe("/p/doze");
    expect(destination(ok({ next: "//mal.com" }))).toBe("/conta");
    expect(destination(ok({ next: "https://mal.com" }))).toBe("/conta");
    expect(destination(ok({ next: 42 }))).toBe("/conta");
    expect(destination(ok({}))).toBe("/conta");
    expect(destination(ok({}), "/")).toBe("/");
  });
});

describe("errorText", () => {
  const labels = { network: "Sem rede.", generic: "Algo deu errado." };
  const failure = (over: Partial<AuthResult & { ok: false }>): AuthResult & { ok: false } => ({
    ok: false,
    status: 400,
    code: null,
    message: null,
    ...over,
  });

  it("usa o texto do servidor, que já vem na língua certa", () => {
    expect(
      errorText(failure({ code: "ACCOUNT_LOCKED", message: "Tente em 15 min." }), labels),
    ).toBe("Tente em 15 min.");
  });
  it("sem rede, o texto de rede; sem texto do servidor, o genérico", () => {
    expect(errorText(failure({ code: "NETWORK", status: 0 }), labels)).toBe("Sem rede.");
    expect(errorText(failure({}), labels)).toBe("Algo deu errado.");
  });
});
