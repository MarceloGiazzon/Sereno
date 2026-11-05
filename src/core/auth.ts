// Funções puras da conta (M9, ADR 0005): e-mail, senha e o caminho de retorno. Sem I/O, sem banco.
// Os limites daqui valem para o servidor (Zod) e para os `maxLength` da interface.

export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 128;
export const MAX_EMAIL = 254;
export const MAX_DISPLAY_NAME = 60;
export const MAX_INVITE_LABEL = 60;
export const MAX_INVITES_PER_PLAYLIST = 200;
export const MAX_INVITES_PER_REQUEST = 50;

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * O e-mail como é gravado e comparado: NFC, sem espaços nas pontas e em minúsculas. `null` se não tem a
 * forma de um e-mail. Nunca grave o e-mail como veio.
 */
export function normalizeEmail(raw: string): string | null {
  const email = raw.normalize("NFC").trim().toLowerCase();
  if (email.length === 0 || email.length > MAX_EMAIL || !EMAIL_SHAPE.test(email)) return null;
  return email;
}

/**
 * Só um caminho deste site. Qualquer outra coisa (outro endereço, `//outro.site`, `javascript:`) vira
 * `fallback`. Use em **todo** `next` que vem do cliente: login, cadastro, verificação, OAuth e convite.
 * O `fallback` é sempre um literal nosso, nunca um valor do pedido.
 */
export function safeNextPath(raw: unknown, fallback = "/conta"): string {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 300) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  // Controles (o navegador tira TAB e quebra de linha de uma URL, então "/\t/x" viraria "//x") e a barra
  // invertida, que alguns navegadores tratam como "/".
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) return fallback;
  return raw;
}

/** O problema da senha, ou `null` se serve. Só o tamanho conta: sem regra de símbolos (R26-5). */
export function passwordProblem(password: string): "short" | "long" | null {
  if (password.length < MIN_PASSWORD) return "short";
  if (password.length > MAX_PASSWORD) return "long";
  return null;
}
