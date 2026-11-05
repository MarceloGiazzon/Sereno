import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  HttpError,
  forbidden,
  gone,
  handle,
  inviteRequired,
  limit,
  linkUnreachable,
  linkUnsupported,
  locked,
  notFound,
  rateLimited,
  validation,
  accessRequired,
  accountLocked,
  accountRequired,
  emailUnverified,
  invalidCredentials,
  inviteUsed,
  tokenInvalid,
  unauthenticated,
} from "./errors";
import { createT } from "../../i18n";

afterEach(() => {
  vi.restoreAllMocks();
});

const body = async (response: Response) => (await response.json()) as Record<string, unknown>;

describe("os erros da tabela de 05-api.md", () => {
  it.each([
    [validation("error.invalid"), 400, "VALIDATION"],
    [forbidden(), 403, "FORBIDDEN"],
    [inviteRequired(), 403, "INVITE_REQUIRED"],
    [notFound(), 404, "NOT_FOUND"],
    [gone(), 410, "GONE"],
    [locked("error.trackReleased"), 409, "LOCKED"],
    [limit("error.trackLimit", { max: 365 }), 409, "LIMIT"],
    [linkUnsupported("error.linkPaste"), 422, "LINK_UNSUPPORTED"],
    [linkUnreachable("error.serviceDown", { service: "YouTube" }), 502, "LINK_UNREACHABLE"],
    [rateLimited(7), 429, "RATE_LIMITED"],
    [unauthenticated(), 401, "UNAUTHENTICATED"],
    [invalidCredentials(), 401, "INVALID_CREDENTIALS"],
    [emailUnverified(), 403, "EMAIL_UNVERIFIED"],
    [accountLocked(900), 429, "ACCOUNT_LOCKED"],
    [tokenInvalid(), 400, "TOKEN_INVALID"],
    [accessRequired(), 403, "ACCESS_REQUIRED"],
    [inviteUsed(), 409, "INVITE_USED"],
    [accountRequired(), 403, "ACCOUNT_REQUIRED"],
  ])("%#: HTTP %i, código %s", (error, status, code) => {
    expect(error).toBeInstanceOf(HttpError);
    expect(error.status).toBe(status);
    expect(error.code).toBe(code);
  });

  it("rateLimited leva o Retry-After", () => {
    expect(rateLimited(42).headers).toEqual({ "Retry-After": "42" });
  });

  it("accountLocked leva o Retry-After em segundos e os minutos arredondados para cima no texto", () => {
    expect(accountLocked(890).headers).toEqual({ "Retry-After": "890" });
    expect(accountLocked(890).vars).toEqual({ minutes: 15 });
    expect(accountLocked(900).vars).toEqual({ minutes: 15 });
    expect(accountLocked(901).vars).toEqual({ minutes: 16 });
    expect(accountLocked(61).vars).toEqual({ minutes: 2 });
    expect(accountLocked(1).vars).toEqual({ minutes: 1 }); // nunca "0 min"
    expect(accountLocked(0).vars).toEqual({ minutes: 1 });
    expect(accountLocked(890).message).toBe(
      "Muitas tentativas de entrar. Tente de novo em 15 min.",
    );
    expect(accountLocked(890).text("en")).toBe("Too many sign-in attempts. Try again in 15 min.");
  });

  it("os erros da conta têm texto nas três línguas, e as três diferem", () => {
    for (const error of [
      unauthenticated(),
      invalidCredentials(),
      emailUnverified(),
      accountLocked(60),
      tokenInvalid(),
      accessRequired(),
      inviteUsed(),
      accountRequired(),
    ]) {
      const texts = (["pt-BR", "es", "en"] as const).map((locale) => error.text(locale));
      expect(new Set(texts).size, error.code).toBe(3);
      for (const text of texts) expect(text, error.code).not.toMatch(/^error\./);
    }
    expect(createT("pt-BR")("error.invalidCredentials")).toBe("E-mail ou senha incorretos.");
  });
});

describe("handle", () => {
  it("devolve a resposta da função sem mexer nela", async () => {
    const response = Response.json({ ok: true }, { status: 201, headers: { "X-Teste": "1" } });
    const result = await handle(async () => response)();
    expect(result).toBe(response);
  });

  it("repassa os argumentos", async () => {
    const handler = handle(async (a: number, b: string) => Response.json({ a, b }));
    expect(await body(await handler(7, "x"))).toEqual({ a: 7, b: "x" });
  });

  it("HttpError vira o formato único, sem cache", async () => {
    const response = await handle(async () => {
      throw notFound();
    })();
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await body(response)).toEqual({
      error: { code: "NOT_FOUND", message: "Não encontrado." },
    });
  });

  it("os detalhes do erro vão no corpo", async () => {
    const response = await handle(async () => {
      throw validation("error.badJson", { campo: "título" });
    })();
    expect(await body(response)).toEqual({
      error: {
        code: "VALIDATION",
        message: "O corpo do pedido precisa ser um JSON válido.",
        details: { campo: "título" },
      },
    });
  });

  it("o texto sai na língua de quem pediu, com as variáveis; o código não muda (T67)", async () => {
    const handler = handle<[Request]>(async () => {
      throw limit("error.trackLimit", { max: 365 });
    });
    const ask = async (headers: Record<string, string>) =>
      body(await handler(new Request("http://sereno.test/api", { headers })));
    expect(await ask({ "accept-language": "es-AR,es;q=0.9" })).toEqual({
      error: { code: "LIMIT", message: "Una playlist tiene como máximo 365 canciones." },
    });
    expect(await ask({ "accept-language": "en-US" })).toEqual({
      error: { code: "LIMIT", message: "A playlist has at most 365 tracks." },
    });
    // O cookie da língua escolhida vale mais que o navegador.
    expect(await ask({ "accept-language": "en-US", cookie: "sereno_locale=pt-BR" })).toEqual({
      error: { code: "LIMIT", message: "Uma playlist tem no máximo 365 faixas." },
    });
    // Língua que não existe, ou nenhuma: português.
    expect(await ask({ "accept-language": "de-DE" })).toEqual({
      error: { code: "LIMIT", message: "Uma playlist tem no máximo 365 faixas." },
    });
  });

  it("o erro interno também é traduzido, e `message` do objeto fica em português para os logs", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = handle<[Request]>(async () => {
      throw new Error("boom");
    });
    const response = await handler(
      new Request("http://sereno.test/api", { headers: { "accept-language": "en" } }),
    );
    expect(await body(response)).toEqual({
      error: { code: "INTERNAL", message: "Internal error." },
    });
    expect(locked("error.removeReleased").message).toBe(
      "Esta faixa já foi liberada e não pode ser removida.",
    );
  });

  it("429 leva o Retry-After e continua sem cache", async () => {
    const response = await handle(async () => {
      throw rateLimited(90);
    })();
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("90");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("ZodError vira VALIDATION com os campos que falharam", async () => {
    const schema = z.object({ title: z.string().min(1), tracks: z.number().int() });
    const response = await handle(async () => {
      schema.parse({ title: "", tracks: "x" });
      return Response.json({});
    })();
    expect(response.status).toBe(400);
    const { error } = (await body(response)) as {
      error: { code: string; details: { fieldErrors: Record<string, string[]> } };
    };
    expect(error.code).toBe("VALIDATION");
    expect(Object.keys(error.details.fieldErrors).sort()).toEqual(["title", "tracks"]);
  });

  it("erro inesperado vira INTERNAL, registra no log e não expõe nada", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const secret = new Error("senha=hunter2 em /home/marcelo/segredo.ts");
    const response = await handle(async () => {
      throw secret;
    })();
    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const text = JSON.stringify(await body(response));
    expect(text).toBe('{"error":{"code":"INTERNAL","message":"Erro interno."}}');
    expect(text).not.toContain("hunter2");
    expect(text).not.toContain("stack");
    expect(spy).toHaveBeenCalledWith(secret);
  });

  it("até um valor que não é Error é tratado", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handle(async () => {
      throw "texto solto";
    })();
    expect(response.status).toBe(500);
  });
});
