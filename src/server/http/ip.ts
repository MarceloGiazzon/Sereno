const MAX_LENGTH = 64;

/**
 * IP do cliente, só para os limites por IP: primeiro valor de `x-forwarded-for`; na falta,
 * `x-real-ip`; na falta, "unknown".
 *
 * Esses cabeçalhos só são confiáveis atrás de um proxy que os sobrescreva (o Caddy do
 * deploy com Docker e a Vercel fazem isso). Exposto direto à internet, qualquer um escolhe
 * o próprio "IP" e foge dos limites.
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || headers.get("x-real-ip")?.trim() || "unknown";
  return ip.slice(0, MAX_LENGTH);
}
