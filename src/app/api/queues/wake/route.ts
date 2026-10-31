import { handleCallback } from "@vercel/queue";
import { env } from "@/server/env";
import { handle, notFound } from "@/server/http/errors";
import { rejectCrossSite } from "@/server/http/respond";
import { runWake } from "@/server/jobs/wake";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
// Espera até 60 s pelo instante e depois envia os avisos; o padrão da Hobby (300 s) sobra, mas fica explícito.
export const maxDuration = 120;

/**
 * O despertar da Vercel Queues (T62): a mensagem chega pouco antes da hora de uma faixa e esta função
 * espera o instante exato, avisa e agenda o próximo. Fora da Vercel a rota não existe. A mensagem não
 * decide nada: o que fazer sai do banco e do relógio, então uma chamada estranha só repete um aviso
 * que já é idempotente.
 */
const callback = handleCallback(async () => {
  await runWake();
});

export const POST = handle(async (request: Request) => {
  rejectCrossSite(request); // a fila chama de servidor para servidor; só um navegador de outro site seria barrado
  if (env().VERCEL !== "1") throw notFound();
  return callback(request);
});
