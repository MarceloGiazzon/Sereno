import { env } from "./env";

/** Instante atual. Em teste (SERENO_TEST_CLOCK=1, fora de produção), aceita o cabeçalho x-sereno-now (ISO 8601). */
export function getNow(headers?: Headers): Date {
  if (env().testClock && headers) {
    const fake = headers.get("x-sereno-now");
    if (fake) {
      const d = new Date(fake);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }
  return new Date();
}
