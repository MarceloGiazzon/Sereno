import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// Senha com `scrypt` do próprio Node (ADR 0005, D4): sem dependência. N = 2^15, r = 8, p = 1 e 32 bytes
// de chave, com um sal de 16 bytes por senha. O formato guarda os parâmetros, então dá para subir o custo
// depois sem invalidar os hashes de antes.
const N = 2 ** 15;
const R = 8;
const P = 1;
const KEY_LEN = 32;
const SALT_LEN = 16;
// 128 * N * r = 32 MiB; o teto padrão do Node é exatamente 32 MiB e recusa. Folga para 64 MiB.
const MAXMEM = 64 * 1024 * 1024;

function derive(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password.normalize("NFKC"),
      salt,
      KEY_LEN,
      { N: n, r, p, maxmem: MAXMEM },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}

/** `scrypt$N$r$p$<sal base64url>$<hash base64url>` */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LEN);
  const key = await derive(password, salt, N, R, P);
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

/** `false` para senha errada **e** para um hash em formato quebrado; nunca lança por causa do hash. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, n, r, p, saltB64, keyB64] = parts as [string, string, string, string, string, string];
  const expected = Buffer.from(keyB64, "base64url");
  if (expected.length !== KEY_LEN) return false;
  const params = scryptParams(n, r, p);
  if (!params) return false;
  try {
    const key = await derive(
      password,
      Buffer.from(saltB64, "base64url"),
      params.cost,
      params.block,
      params.parallel,
    );
    return timingSafeEqual(key, expected);
  } catch {
    // O que o `scrypt` ainda recusa (memória acima do teto, por exemplo).
    return false;
  }
}

/**
 * Os parâmetros gravados no hash: inteiros positivos, N potência de 2. O `scrypt` do Node trata 0 como
 * "use o padrão" e `NaN` como ausente, então sem esta checagem um hash com `r = 0` conferiria como se
 * tivesse `r = 8`.
 */
function scryptParams(n: string, r: string, p: string) {
  const digits = /^[1-9][0-9]{0,9}$/;
  if (!digits.test(n) || !digits.test(r) || !digits.test(p)) return null;
  const cost = Number(n);
  const block = Number(r);
  const parallel = Number(p);
  const powerOfTwo = cost >= 2 && cost <= 2 ** 24 && (cost & (cost - 1)) === 0;
  return powerOfTwo && block <= 64 && parallel <= 64 ? { cost, block, parallel } : null;
}

let dummy: Promise<string> | undefined;

/** Para o login de um e-mail que não existe gastar o mesmo tempo que um que existe. */
export async function burnPasswordTime(password: string): Promise<void> {
  dummy ??= hashPassword("sereno-dummy-password");
  await verifyPassword(password, await dummy);
}
