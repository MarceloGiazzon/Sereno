import { ZodError, z } from "zod";
import {
  createT,
  DEFAULT_LOCALE,
  getLocale,
  type Locale,
  type MessageKey,
  type TranslateVars,
} from "../../i18n";

// Formato único de erro de 05-api.md:
//   { "error": { "code": "VALIDATION", "message": "...", "details": { } } }
// O texto mora no dicionário (`error.*`) e sai na língua de quem pediu (cookie ou `Accept-Language`;
// sem nenhum dos dois, português). O `code` é que é o contrato; o texto é para pessoas.

export type ErrorKey = Extract<MessageKey, `error.${string}`>;

const portuguese = createT(DEFAULT_LOCALE);

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    public key: ErrorKey,
    public vars?: TranslateVars,
    public details?: unknown,
    public headers?: Record<string, string>,
  ) {
    // `message` fica em português: é o que os logs leem.
    super(portuguese(key, vars));
  }

  /** O texto na língua de quem pediu. */
  text(locale: Locale): string {
    return createT(locale)(this.key, this.vars);
  }
}

export const validation = (key: ErrorKey, details?: unknown, vars?: TranslateVars) =>
  new HttpError(400, "VALIDATION", key, vars, details);
/** Pedido que um navegador mandou de outro site, onde não faz sentido. */
export const forbidden = () => new HttpError(403, "FORBIDDEN", "error.forbidden");
export const inviteRequired = () => new HttpError(403, "INVITE_REQUIRED", "error.inviteRequired");
/** Credencial que falta ou não confere (hoje, só o `CRON_SECRET` das rotas de agendamento). */
export const unauthorized = () => new HttpError(401, "UNAUTHORIZED", "error.unauthorized");
/** Também serve para token de edição errado: não diferencie "não existe" de "não é seu". */
export const notFound = () => new HttpError(404, "NOT_FOUND", "error.notFound");
export const gone = () => new HttpError(410, "GONE", "error.gone");
export const locked = (key: ErrorKey, vars?: TranslateVars) =>
  new HttpError(409, "LOCKED", key, vars);
export const limit = (key: ErrorKey, vars?: TranslateVars) =>
  new HttpError(409, "LIMIT", key, vars);
export const linkUnsupported = (key: ErrorKey, vars?: TranslateVars) =>
  new HttpError(422, "LINK_UNSUPPORTED", key, vars);
export const linkUnreachable = (key: ErrorKey, vars?: TranslateVars) =>
  new HttpError(502, "LINK_UNREACHABLE", key, vars);
export const rateLimited = (retryAfterSec: number) =>
  new HttpError(429, "RATE_LIMITED", "error.rateLimited", undefined, undefined, {
    "Retry-After": String(retryAfterSec),
  });

/**
 * Envolve um Route Handler: devolve o erro no formato acima, nunca com `stack`, e sempre sem cache.
 * Um `ZodError` (de `schema.parse`) vira `VALIDATION`; qualquer outro erro vira `INTERNAL`.
 */
export function handle<T extends unknown[]>(fn: (...args: T) => Promise<Response>) {
  return async (...args: T): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (caught) {
      const request = args.find((arg): arg is Request => arg instanceof Request);
      const locale = request ? getLocale(request.headers) : DEFAULT_LOCALE;
      const err =
        caught instanceof ZodError ? validation("error.invalid", z.flattenError(caught)) : caught;
      if (err instanceof HttpError) {
        return Response.json(
          { error: { code: err.code, message: err.text(locale), details: err.details } },
          { status: err.status, headers: { "Cache-Control": "no-store", ...err.headers } },
        );
      }
      console.error(err);
      return Response.json(
        { error: { code: "INTERNAL", message: createT(locale)("error.internal") } },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      );
    }
  };
}
