import { safeNextPath } from "../../core/auth";
import { createT, type Locale, type MessageKey } from "../../i18n";
import { env } from "../env";

// Os três e-mails da conta (ADR 0005). O texto vem das chaves `mail.*` nas três línguas. **Nunca** o nome
// da pessoa no assunto nem no corpo: um e-mail encaminhado ou visto na tela de bloqueio não deve expor nada.

export type MailBody = { subject: string; text: string; html: string };

/** O link da verificação de e-mail: abre uma página com um botão, só o POST gasta o token (D10). */
export function verifyLink(token: string, next?: string): string {
  const url = new URL(`${env().publicUrl}/verificar-email`);
  url.searchParams.set("token", token);
  // Só um caminho deste site, e só se não for o padrão (`/conta`): o link fica curto.
  const safe = safeNextPath(next, "");
  if (safe !== "" && safe !== "/conta") url.searchParams.set("next", safe);
  return url.toString();
}

/** O link da nova senha. */
export function resetLink(token: string): string {
  const url = new URL(`${env().publicUrl}/redefinir-senha`);
  url.searchParams.set("token", token);
  return url.toString();
}

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

type Parts = {
  subject: MessageKey;
  /** Os parágrafos, na ordem, antes do botão. */
  before: MessageKey[];
  button: MessageKey;
  /** Os parágrafos depois do botão. */
  after: MessageKey[];
};

function render(locale: Locale, url: string, parts: Parts): MailBody {
  const t = createT(locale);
  const before = parts.before.map((key) => t(key));
  const after = parts.after.map((key) => t(key));
  const button = t(parts.button);
  const fallback = t("mail.linkFallback");
  const footer = t("mail.footer");

  const text = [...before, `${button}: ${url}`, ...after, footer].join("\n\n") + "\n";

  const p = (value: string) => `<p style="margin:0 0 16px">${escapeHtml(value)}</p>`;
  const link = escapeHtml(url);
  const html = [
    "<!doctype html>",
    `<html lang="${locale}"><body style="margin:0;padding:24px;background:#f6f5f1;color:#1f2430;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;font-size:16px;line-height:1.5">`,
    '<div style="max-width:480px;margin:0 auto;background:#ffffff;padding:24px;border-radius:12px">',
    ...before.map(p),
    `<p style="margin:0 0 16px"><a href="${link}" style="display:inline-block;padding:12px 20px;background:#2f4b8f;color:#ffffff;border-radius:8px;text-decoration:none;font-weight:600">${escapeHtml(button)}</a></p>`,
    `<p style="margin:0 0 16px;font-size:14px;color:#4b5263">${escapeHtml(fallback)}<br><a href="${link}" style="color:#2f4b8f;word-break:break-all">${link}</a></p>`,
    ...after.map(p),
    `<p style="margin:24px 0 0;font-size:13px;color:#6b7280">${escapeHtml(footer)}</p>`,
    "</div></body></html>",
  ].join("\n");

  return { subject: t(parts.subject), text, html };
}

/** Confirmar o endereço, depois do cadastro. Vale 24 horas. */
export function verifyEmail(locale: Locale, url: string): MailBody {
  return render(locale, url, {
    subject: "mail.verify.subject",
    before: ["mail.verify.intro"],
    button: "mail.verify.button",
    after: ["mail.verify.expires", "mail.verify.ignore"],
  });
}

/** Criar uma nova senha, depois de "esqueci a senha". Vale 1 hora. */
export function resetPassword(locale: Locale, url: string): MailBody {
  return render(locale, url, {
    subject: "mail.reset.subject",
    before: ["mail.reset.intro"],
    button: "mail.reset.button",
    after: ["mail.reset.expires", "mail.reset.ignore"],
  });
}

/** Alguém tentou cadastrar um e-mail que já tem conta: o aviso leva ao link de nova senha. */
export function alreadyRegistered(locale: Locale, resetUrl: string): MailBody {
  return render(locale, resetUrl, {
    subject: "mail.exists.subject",
    before: ["mail.exists.intro", "mail.exists.hint"],
    button: "mail.exists.button",
    after: ["mail.exists.ignore"],
  });
}
