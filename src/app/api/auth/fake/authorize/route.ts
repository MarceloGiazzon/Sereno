import { isProviderId } from "@/server/auth/providers";
import { env } from "@/server/env";
import { handle, notFound } from "@/server/http/errors";
import { NO_STORE } from "@/server/http/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

/**
 * A “tela do provedor” falsa (12 · 11.5): só com `SERENO_FAKE_OAUTH=1` fora de produção; senão 404. Um formulário
 * que o teste preenche como uma pessoa faria e que leva a `/api/auth/fake/approve`.
 */
export const GET = handle(async (request: Request) => {
  if (!env().fakeOauth) throw notFound();
  const params = new URL(request.url).searchParams;
  const provider = params.get("provider") ?? "";
  const state = params.get("state") ?? "";
  if (!isProviderId(provider) || state === "" || state.length > 200) throw notFound();

  const name = provider === "google" ? "Google" : "Facebook";
  const html = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${name} (falso)</title></head>
<body style="font-family:system-ui,sans-serif;max-width:28rem;margin:2rem auto;padding:0 1rem">
<h1>${name} (provedor falso, só para teste)</h1>
<form method="get" action="/api/auth/fake/approve">
<input type="hidden" name="provider" value="${escapeHtml(provider)}">
<input type="hidden" name="state" value="${escapeHtml(state)}">
<p><label>Identificador (sub)<br><input name="sub" value="fake-1" required maxlength="100" style="width:100%;font-size:1rem"></label></p>
<p><label>E-mail<br><input name="email" type="email" value="" maxlength="254" style="width:100%;font-size:1rem"></label></p>
<p><label>Nome<br><input name="name" value="Pessoa Falsa" maxlength="200" style="width:100%;font-size:1rem"></label></p>
<p><label><input name="verified" type="checkbox" checked> e-mail verificado pelo provedor</label></p>
<p><button type="submit" style="font-size:1rem;padding:.6rem 1rem">Continuar</button></p>
</form>
</body></html>`;
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": NO_STORE },
  });
});
