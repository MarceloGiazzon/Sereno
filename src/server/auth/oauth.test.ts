import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { resetEnvForTests } from "../env";
import {
  callProvider,
  clearOauthCookie,
  newPkce,
  OAuthError,
  oauthCookie,
  readOauthCookie,
  redirectUri,
  type OAuthCookie,
} from "./oauth";
import { fakeCode, fakeProvider } from "./providers/fake";
import { FACEBOOK_GRAPH_VERSION, facebookProvider } from "./providers/facebook";
import { googleProvider } from "./providers/google";
import { providerFor } from "./providers";

const GOOGLE_ENV = {
  AUTH_GOOGLE_ID: "123-abc.apps.googleusercontent.com",
  AUTH_GOOGLE_SECRET: "GOCSPX-segredo",
};
const FACEBOOK_ENV = {
  AUTH_FACEBOOK_ID: "123456789",
  AUTH_FACEBOOK_SECRET: "chave-secreta-do-facebook",
};
const KEYS = [
  "AUTH_GOOGLE_ID",
  "AUTH_GOOGLE_SECRET",
  "AUTH_FACEBOOK_ID",
  "AUTH_FACEBOOK_SECRET",
  "SERENO_FAKE_OAUTH",
  "PUBLIC_URL",
  "NODE_ENV",
];

function configure(vars: Record<string, string> = {}) {
  vi.stubEnv("DATABASE_URL", "postgres://sereno:sereno@127.0.0.1:5432/sereno");
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", undefined);
  for (const key of KEYS) vi.stubEnv(key, undefined);
  for (const [key, value] of Object.entries(vars)) vi.stubEnv(key, value);
  resetEnvForTests();
}

beforeEach(() => configure());
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const fakeFetch = (...responses: (Response | Error)[]) => {
  const queue = [...responses];
  return vi.fn(async () => {
    const next = queue.shift();
    if (!next) throw new Error("fetch demais");
    if (next instanceof Error) throw next;
    return next;
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
};
const callOf = (doFetch: ReturnType<typeof fakeFetch>, i = 0) => {
  const [url, init] = (doFetch as unknown as ReturnType<typeof vi.fn>).mock.calls[i] as unknown as [
    string,
    RequestInit,
  ];
  return { url, init };
};

describe("newPkce", () => {
  it("o challenge é o SHA-256 do verifier em base64url (S256), e cada chamada é nova", () => {
    const a = newPkce();
    expect(a.challenge).toBe(createHash("sha256").update(a.verifier).digest("base64url"));
    expect(a.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 bytes
    expect(a.state).toMatch(/^[A-Za-z0-9_-]{22}$/); // 16 bytes
    const b = newPkce();
    expect(new Set([a.verifier, b.verifier, a.state, b.state]).size).toBe(4);
  });
});

describe("redirectUri", () => {
  it("é o PUBLIC_URL da instância mais /api/auth/<provedor>/callback", () => {
    expect(redirectUri("google")).toBe("http://127.0.0.1:3000/api/auth/google/callback");
    configure({ PUBLIC_URL: "https://sereno.exemplo.com/" });
    expect(redirectUri("facebook")).toBe("https://sereno.exemplo.com/api/auth/facebook/callback");
  });
});

describe("google: a URL de autorização, campo a campo", () => {
  it("manda tudo o que o Google pede, com PKCE S256 e o seletor de conta", () => {
    configure(GOOGLE_ENV);
    const url = new URL(
      googleProvider().authorizeUrl({
        state: "estado-aleatorio-123",
        challenge: "desafio-pkce-abc",
        redirectUri: "https://sereno.exemplo.com/api/auth/google/callback",
      }),
    );
    expect(`${url.origin}${url.pathname}`).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: "code",
      client_id: GOOGLE_ENV.AUTH_GOOGLE_ID,
      redirect_uri: "https://sereno.exemplo.com/api/auth/google/callback",
      scope: "openid email profile",
      state: "estado-aleatorio-123",
      code_challenge: "desafio-pkce-abc",
      code_challenge_method: "S256",
      prompt: "select_account",
    });
    expect(url.toString()).not.toContain(GOOGLE_ENV.AUTH_GOOGLE_SECRET); // a chave secreta nunca vai na URL
  });
});

describe("google: a troca do código", () => {
  const input = {
    code: "codigo-do-google",
    verifier: "verificador-pkce",
    redirectUri: "https://sereno.exemplo.com/api/auth/google/callback",
  };

  it("POST no endereço do token, em formulário, com cada campo certo, e devolve o access_token", async () => {
    configure(GOOGLE_ENV);
    const doFetch = fakeFetch(
      json({ access_token: "ya29.token", expires_in: 3600, token_type: "Bearer" }),
    );
    expect(await googleProvider(doFetch).exchange(input)).toBe("ya29.token");

    const { url, init } = callOf(doFetch);
    expect(url).toBe("https://oauth2.googleapis.com/token");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe(
      "application/x-www-form-urlencoded",
    );
    expect(Object.fromEntries(new URLSearchParams(init.body as string))).toEqual({
      grant_type: "authorization_code",
      code: "codigo-do-google",
      client_id: GOOGLE_ENV.AUTH_GOOGLE_ID,
      client_secret: GOOGLE_ENV.AUTH_GOOGLE_SECRET,
      redirect_uri: input.redirectUri,
      code_verifier: "verificador-pkce",
    });
  });

  it("a chamada tem prazo e não segue redirecionamento", async () => {
    configure(GOOGLE_ENV);
    const doFetch = fakeFetch(json({ access_token: "t" }));
    await googleProvider(doFetch).exchange(input);
    const { init } = callOf(doFetch);
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    [
      "resposta de erro",
      () => json({ error: "invalid_grant", error_description: "código GOCSPX-x" }, 400),
    ],
    ["sem access_token", () => json({ id_token: "x" })],
    ["access_token vazio", () => json({ access_token: "" })],
    ["access_token que não é texto", () => json({ access_token: 42 })],
    ["corpo que não é JSON", () => new Response("<html>", { status: 200 })],
    ["JSON que não é objeto", () => json("texto")],
  ])("%s vira OAuthError, sem repetir o que o Google disse", async (_name, response) => {
    configure(GOOGLE_ENV);
    const error = await googleProvider(fakeFetch(response()))
      .exchange(input)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(OAuthError);
    expect((error as Error).message).not.toContain("GOCSPX");
    expect((error as Error).message).not.toContain("invalid_grant");
  });

  it("falha de rede vira OAuthError", async () => {
    configure(GOOGLE_ENV);
    await expect(
      googleProvider(fakeFetch(new TypeError("fetch failed"))).exchange(input),
    ).rejects.toBeInstanceOf(OAuthError);
  });
});

describe("google: o perfil", () => {
  const ask = async (body: unknown, status = 200) => {
    configure(GOOGLE_ENV);
    const doFetch = fakeFetch(json(body, status));
    const profile = await googleProvider(doFetch).profile("ya29.token");
    return { profile, doFetch };
  };

  it("GET no userinfo com o Bearer, e mapeia sub, e-mail, verificação e nome", async () => {
    const { profile, doFetch } = await ask({
      sub: "1098765",
      email: " Ana@Exemplo.COM ",
      email_verified: true,
      name: "  Ana Souza ",
      picture: "https://lh3.googleusercontent.com/x", // não guardamos foto
    });
    const { url, init } = callOf(doFetch);
    expect(url).toBe("https://openidconnect.googleapis.com/v1/userinfo");
    expect(init.method).toBe("GET");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer ya29.token");
    expect(profile).toEqual({
      providerUserId: "1098765",
      email: "ana@exemplo.com",
      emailVerified: true,
      name: "Ana Souza",
    });
  });

  it("e-mail verificado só vale com a garantia do Google (booleano ou texto)", async () => {
    expect(
      (await ask({ sub: "1", email: "a@b.com", email_verified: false })).profile.emailVerified,
    ).toBe(false);
    expect((await ask({ sub: "1", email: "a@b.com" })).profile.emailVerified).toBe(false);
    expect(
      (await ask({ sub: "1", email: "a@b.com", email_verified: "true" })).profile.emailVerified,
    ).toBe(true);
    expect(
      (await ask({ sub: "1", email: "a@b.com", email_verified: "false" })).profile.emailVerified,
    ).toBe(false);
  });

  it("sem e-mail utilizável, nunca é verificado", async () => {
    for (const email of [undefined, "", "isto não é e-mail"]) {
      const { profile } = await ask({
        sub: "1",
        ...(email === undefined ? {} : { email }),
        email_verified: true,
      });
      expect(profile.email).toBeNull();
      expect(profile.emailVerified).toBe(false);
    }
  });

  it("sem nome, o nome é vazio", async () => {
    expect((await ask({ sub: "1", email: "a@b.com", email_verified: true })).profile.name).toBe("");
  });

  it.each([
    ["sem sub", { email: "a@b.com" }],
    ["sub vazio", { sub: "" }],
    ["sub que não é texto", { sub: 12345 }],
    ["e-mail que não é texto", { sub: "1", email: 5 }],
  ])("%s é OAuthError", async (_name, body) => {
    configure(GOOGLE_ENV);
    await expect(googleProvider(fakeFetch(json(body))).profile("t")).rejects.toBeInstanceOf(
      OAuthError,
    );
  });

  it("401 do Google é OAuthError", async () => {
    configure(GOOGLE_ENV);
    await expect(
      googleProvider(fakeFetch(json({ error: "invalid_token" }, 401))).profile("t"),
    ).rejects.toBeInstanceOf(OAuthError);
  });
});

describe("facebook", () => {
  const redirect = "https://sereno.exemplo.com/api/auth/facebook/callback";

  it("a versão da Graph API é uma constante só, no formato vNN.N", () => {
    expect(FACEBOOK_GRAPH_VERSION).toMatch(/^v\d{2}\.\d$/);
  });

  it("a URL de autorização leva cada campo certo, com PKCE S256 e os escopos email e public_profile", () => {
    configure(FACEBOOK_ENV);
    const url = new URL(
      facebookProvider().authorizeUrl({
        state: "estado-123",
        challenge: "desafio-abc",
        redirectUri: redirect,
      }),
    );
    expect(`${url.origin}${url.pathname}`).toBe(
      `https://www.facebook.com/${FACEBOOK_GRAPH_VERSION}/dialog/oauth`,
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: FACEBOOK_ENV.AUTH_FACEBOOK_ID,
      redirect_uri: redirect,
      state: "estado-123",
      response_type: "code",
      scope: "email,public_profile",
      code_challenge: "desafio-abc",
      code_challenge_method: "S256",
    });
    expect(url.toString()).not.toContain(FACEBOOK_ENV.AUTH_FACEBOOK_SECRET);
  });

  it("a troca do código é um GET com cada campo certo, e devolve o access_token", async () => {
    configure(FACEBOOK_ENV);
    const doFetch = fakeFetch(
      json({ access_token: "EAAB-token", token_type: "bearer", expires_in: 5183944 }),
    );
    expect(
      await facebookProvider(doFetch).exchange({
        code: "codigo-fb",
        verifier: "verificador-pkce",
        redirectUri: redirect,
      }),
    ).toBe("EAAB-token");
    const { url, init } = callOf(doFetch);
    const parsed = new URL(url);
    expect(`${parsed.origin}${parsed.pathname}`).toBe(
      `https://graph.facebook.com/${FACEBOOK_GRAPH_VERSION}/oauth/access_token`,
    );
    expect(Object.fromEntries(parsed.searchParams)).toEqual({
      client_id: FACEBOOK_ENV.AUTH_FACEBOOK_ID,
      client_secret: FACEBOOK_ENV.AUTH_FACEBOOK_SECRET,
      redirect_uri: redirect,
      code: "codigo-fb",
      code_verifier: "verificador-pkce",
    });
    expect(init.method).toBe("GET");
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    [
      "erro do Facebook",
      () => json({ error: { message: "Invalid verification code format.", code: 100 } }, 400),
    ],
    ["sem access_token", () => json({ token_type: "bearer" })],
    ["não é JSON", () => new Response("x")],
  ])("a troca com %s é OAuthError, sem repetir a mensagem do Facebook", async (_name, response) => {
    configure(FACEBOOK_ENV);
    const error = await facebookProvider(fakeFetch(response()))
      .exchange({ code: "c", verifier: "v", redirectUri: redirect })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(OAuthError);
    expect((error as Error).message).not.toContain("Invalid verification");
  });

  it("o perfil: GET /me com id, name e email, o token no cabeçalho, e o e-mail NUNCA vale como verificado", async () => {
    configure(FACEBOOK_ENV);
    const doFetch = fakeFetch(
      json({ id: "1234567890", name: " Ana Souza ", email: " Ana@Exemplo.COM " }),
    );
    const profile = await facebookProvider(doFetch).profile("EAAB-token");
    const { url, init } = callOf(doFetch);
    const parsed = new URL(url);
    expect(`${parsed.origin}${parsed.pathname}`).toBe(
      `https://graph.facebook.com/${FACEBOOK_GRAPH_VERSION}/me`,
    );
    expect(parsed.searchParams.get("fields")).toBe("id,name,email");
    expect(url).not.toContain("EAAB-token"); // o token vai no cabeçalho, não na URL
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer EAAB-token");
    expect(profile).toEqual({
      providerUserId: "1234567890",
      email: "ana@exemplo.com",
      emailVerified: false,
      name: "Ana Souza",
    });
  });

  it("sem e-mail (a pessoa não tem, ou não deixou), o e-mail é null; sem nome, vazio", async () => {
    configure(FACEBOOK_ENV);
    const profile = await facebookProvider(fakeFetch(json({ id: "1" }))).profile("t");
    expect(profile).toEqual({ providerUserId: "1", email: null, emailVerified: false, name: "" });
    const noShape = await facebookProvider(
      fakeFetch(json({ id: "1", email: "isto não é e-mail" })),
    ).profile("t");
    expect(noShape.email).toBeNull();
  });

  it.each([
    ["sem id", { name: "Ana" }],
    ["id vazio", { id: "" }],
    ["id numérico (a Graph API manda texto)", { id: 1234567890 }],
  ])("o perfil %s é OAuthError", async (_name, body) => {
    configure(FACEBOOK_ENV);
    await expect(facebookProvider(fakeFetch(json(body))).profile("t")).rejects.toBeInstanceOf(
      OAuthError,
    );
  });

  it("token inválido (401) é OAuthError", async () => {
    configure(FACEBOOK_ENV);
    await expect(
      facebookProvider(fakeFetch(json({ error: { code: 190 } }, 401))).profile("t"),
    ).rejects.toBeInstanceOf(OAuthError);
  });
});

describe("callProvider", () => {
  const schema = z.object({ ok: z.literal(true) });
  it("devolve o corpo validado; fora de 2xx, rede e formato errado são OAuthError", async () => {
    expect(await callProvider("https://x.test", {}, schema, fakeFetch(json({ ok: true })))).toEqual(
      { ok: true },
    );
    for (const response of [
      json({ ok: true }, 500),
      json({ ok: false }),
      json({}),
      new Response("x"),
      new TypeError("rede"),
    ]) {
      await expect(
        callProvider("https://x.test", {}, schema, fakeFetch(response)),
      ).rejects.toBeInstanceOf(OAuthError);
    }
  });
});

describe("o cookie da ida e volta", () => {
  const value: OAuthCookie = {
    state: "estado-aleatorio-123",
    verifier: "v".repeat(43),
    provider: "google",
    mode: "login",
    next: "/p/doze",
  };
  const headersWith = (cookie: string) => new Headers({ cookie });
  const valueOf = (setCookie: string) => setCookie.split(";")[0]!.split("=").slice(1).join("=");

  it("HttpOnly, SameSite=Lax, só em /api/auth, 10 minutos, sem Secure em http", () => {
    const cookie = oauthCookie(value);
    expect(cookie).toMatch(
      /^sereno_oauth=[A-Za-z0-9_-]+; Path=\/api\/auth; Max-Age=600; HttpOnly; SameSite=Lax$/,
    );
  });

  it("com PUBLIC_URL em https, leva Secure (e o de apagar também)", () => {
    configure({ PUBLIC_URL: "https://sereno.exemplo.com" });
    expect(oauthCookie(value)).toMatch(/; HttpOnly; SameSite=Lax; Secure$/);
    expect(clearOauthCookie()).toBe(
      "sereno_oauth=; Path=/api/auth; Max-Age=0; HttpOnly; SameSite=Lax; Secure",
    );
  });

  it("apagar zera o valor e o prazo com os mesmos atributos", () => {
    expect(clearOauthCookie()).toBe(
      "sereno_oauth=; Path=/api/auth; Max-Age=0; HttpOnly; SameSite=Lax",
    );
  });

  it("ida e volta: o que se gravou é o que se lê, no meio de outros cookies", () => {
    const header = `a=1; sereno_session=abc; sereno_oauth=${valueOf(oauthCookie(value))}; b=2`;
    expect(readOauthCookie(headersWith(header))).toEqual(value);
  });

  it.each([
    ["ausente", ""],
    ["vazio", "sereno_oauth="],
    ["lixo", "sereno_oauth=%%%"],
    [
      "base64 de algo que não é JSON",
      `sereno_oauth=${Buffer.from("isto não é json").toString("base64url")}`,
    ],
    [
      "JSON de outra forma",
      `sereno_oauth=${Buffer.from(JSON.stringify({ state: 1 })).toString("base64url")}`,
    ],
    [
      "provedor desconhecido",
      `sereno_oauth=${Buffer.from(JSON.stringify({ ...value, provider: "github" })).toString("base64url")}`,
    ],
    [
      "modo desconhecido",
      `sereno_oauth=${Buffer.from(JSON.stringify({ ...value, mode: "admin" })).toString("base64url")}`,
    ],
    [
      "state curto demais",
      `sereno_oauth=${Buffer.from(JSON.stringify({ ...value, state: "curto" })).toString("base64url")}`,
    ],
    [
      "next enorme",
      `sereno_oauth=${Buffer.from(JSON.stringify({ ...value, next: "/" + "a".repeat(400) })).toString("base64url")}`,
    ],
  ])("%s dá null", (_name, header) => {
    expect(readOauthCookie(headersWith(header))).toBeNull();
  });
});

describe("o provedor falso (dev e teste)", () => {
  beforeEach(() => configure({ SERENO_FAKE_OAUTH: "1" }));

  it("a URL de autorização leva ao formulário local, com o provedor e o state", () => {
    const url = new URL(
      fakeProvider("google").authorizeUrl({
        state: "estado-123",
        challenge: "x",
        redirectUri: "y",
      }),
    );
    expect(`${url.origin}${url.pathname}`).toBe("http://127.0.0.1:3000/api/auth/fake/authorize");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      provider: "google",
      state: "estado-123",
    });
  });

  it("o código é o perfil: troca devolve o mesmo código, e o perfil o decodifica", async () => {
    const provider = fakeProvider("google");
    const code = fakeCode({ sub: "g-1", email: "Ana@Exemplo.com", verified: true, name: " Ana " });
    const token = await provider.exchange({ code, verifier: "v", redirectUri: "r" });
    expect(token).toBe(code);
    expect(await provider.profile(token)).toEqual({
      providerUserId: "g-1",
      email: "ana@exemplo.com",
      emailVerified: true,
      name: "Ana",
    });
  });

  it("o Facebook falso nunca garante o e-mail, como o de verdade", async () => {
    const code = fakeCode({ sub: "f-1", email: "ana@exemplo.com", verified: true, name: "Ana" });
    expect((await fakeProvider("facebook").profile(code)).emailVerified).toBe(false);
  });

  it("o Google falso sem e-mail, ou sem marcar a caixa, não é verificado", async () => {
    const google = fakeProvider("google");
    expect(
      (await google.profile(fakeCode({ sub: "1", verified: true, name: "" }))).emailVerified,
    ).toBe(false);
    expect(
      (await google.profile(fakeCode({ sub: "1", email: "a@b.com", verified: false, name: "" })))
        .emailVerified,
    ).toBe(false);
  });

  it("um código que não é um perfil é OAuthError", async () => {
    for (const code of [
      "",
      "lixo",
      Buffer.from("{}").toString("base64url"),
      Buffer.from(JSON.stringify({ sub: "" })).toString("base64url"),
    ]) {
      await expect(fakeProvider("google").profile(code)).rejects.toBeInstanceOf(OAuthError);
    }
  });
});

describe("providerFor", () => {
  it("sem nada configurado, nenhum provedor", () => {
    expect(providerFor("google")).toBeNull();
    expect(providerFor("facebook")).toBeNull();
  });

  it("com as chaves do Google, o Google de verdade", () => {
    configure(GOOGLE_ENV);
    expect(providerFor("google")?.id).toBe("google");
    expect(providerFor("facebook")).toBeNull();
  });

  it("com as chaves do Facebook, o Facebook de verdade; com as duas, cada um o seu", () => {
    configure(FACEBOOK_ENV);
    expect(providerFor("facebook")?.id).toBe("facebook");
    expect(providerFor("google")).toBeNull();
    configure({ ...FACEBOOK_ENV, ...GOOGLE_ENV });
    expect(providerFor("google")?.id).toBe("google");
    expect(providerFor("facebook")?.id).toBe("facebook");
  });

  it("só o ID, sem a chave secreta, não liga (a validação do `env` recusa o par incompleto)", () => {
    configure({ AUTH_GOOGLE_ID: "x" });
    expect(() => providerFor("google")).toThrow();
  });

  it("o provedor falso vale mais que as chaves de verdade, e cobre os dois", () => {
    configure({ ...GOOGLE_ENV, SERENO_FAKE_OAUTH: "1" });
    const google = providerFor("google")!;
    expect(google.authorizeUrl({ state: "s", challenge: "c", redirectUri: "r" })).toContain(
      "/api/auth/fake/authorize",
    );
    expect(providerFor("facebook")?.id).toBe("facebook");
  });

  it("em produção o falso não vale", () => {
    configure({ SERENO_FAKE_OAUTH: "1", NODE_ENV: "production" });
    expect(providerFor("google")).toBeNull();
  });

  it("um nome que não é provedor dá null", () => {
    configure({ SERENO_FAKE_OAUTH: "1" });
    for (const id of ["fake", "github", "GOOGLE", "", "../x", "google "])
      expect(providerFor(id), id).toBeNull();
  });
});
