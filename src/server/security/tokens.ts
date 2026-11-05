import { createHash, timingSafeEqual } from "node:crypto";
import { cryptoRandom, randomString } from "../../core/random";

/** A forma de um token de `newToken()`. Qualquer outra coisa nem vai ao banco. */
export const TOKEN_SHAPE = /^[0-9a-zA-Z]{24}$/;

export const isToken = (value: string): boolean => TOKEN_SHAPE.test(value);

/**
 * Token de edição, de ouvinte, de sessão, de e-mail, de aparelho ou código de convite: 24 caracteres
 * base62 (cerca de 143 bits) de fonte criptográfica.
 */
export function newToken(): string {
  return randomString(24, cryptoRandom);
}

/** SHA-256 em hex (64 caracteres). No banco fica só o hash, nunca o token. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Comparação em tempo constante. Compara os SHA-256 dos dois lados: têm sempre 32 bytes,
 * então o tempo não revela o tamanho do segredo (o `timingSafeEqual` puro lança erro
 * se os tamanhos diferem).
 */
export function safeEqual(a: string, b: string): boolean {
  const left = createHash("sha256").update(a).digest();
  const right = createHash("sha256").update(b).digest();
  return timingSafeEqual(left, right);
}
