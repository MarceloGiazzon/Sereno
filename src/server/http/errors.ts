import { ZodError, z } from "zod";

// Formato único de erro de 05-api.md:
//   { "error": { "code": "VALIDATION", "message": "...", "details": { } } }

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
    public headers?: Record<string, string>,
  ) {
    super(message);
  }
}

export const validation = (message: string, details?: unknown) =>
  new HttpError(400, "VALIDATION", message, details);
/** Pedido que um navegador mandou de outro site, onde não faz sentido. */
export const forbidden = (message = "Pedido recusado.") => new HttpError(403, "FORBIDDEN", message);
export const inviteRequired = () =>
  new HttpError(403, "INVITE_REQUIRED", "Esta instância exige um código de convite.");
/** Credencial que falta ou não confere (hoje, só o `CRON_SECRET` das rotas de agendamento). */
export const unauthorized = () => new HttpError(401, "UNAUTHORIZED", "Não autorizado.");
/** Também serve para token de edição errado: não diferencie "não existe" de "não é seu". */
export const notFound = () => new HttpError(404, "NOT_FOUND", "Não encontrado.");
export const gone = () => new HttpError(410, "GONE", "Esta playlist foi removida.");
export const locked = (message: string) => new HttpError(409, "LOCKED", message);
export const limit = (message: string) => new HttpError(409, "LIMIT", message);
export const linkUnsupported = (message: string) => new HttpError(422, "LINK_UNSUPPORTED", message);
export const linkUnreachable = (message: string) => new HttpError(502, "LINK_UNREACHABLE", message);
export const rateLimited = (retryAfterSec: number) =>
  new HttpError(429, "RATE_LIMITED", "Muitas tentativas. Tente de novo daqui a pouco.", undefined, {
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
      const err =
        caught instanceof ZodError
          ? validation("Dados inválidos.", z.flattenError(caught))
          : caught;
      if (err instanceof HttpError) {
        return Response.json(
          { error: { code: err.code, message: err.message, details: err.details } },
          { status: err.status, headers: { "Cache-Control": "no-store", ...err.headers } },
        );
      }
      console.error(err);
      return Response.json(
        { error: { code: "INTERNAL", message: "Erro interno." } },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      );
    }
  };
}
