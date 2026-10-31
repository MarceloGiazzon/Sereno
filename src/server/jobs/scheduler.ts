import { notifyReleases } from "./notify-releases";
import { revalidateLinks } from "./revalidate-links";

/** O aviso de liberação roda a cada 5 minutos (02, "Agendador"). */
const NOTIFY_EVERY_MS = 5 * 60 * 1000;
/** A checagem de links roda a cada 6 horas. */
const REVALIDATE_EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * Executa `job` sem sobrepor: se a execução anterior ainda não terminou (um serviço de push
 * lento, por exemplo), esta é pulada. Erros são registrados e nunca derrubam o agendador.
 * Devolve se rodou. A trava é em memória, por processo.
 */
export function singleFlight(name: string, job: () => Promise<unknown>): () => Promise<boolean> {
  let running = false;
  return async () => {
    if (running) return false;
    running = true;
    try {
      await job();
    } catch (err) {
      console.error(`Falha no agendador (${name}).`, err);
    } finally {
      running = false;
    }
    return true;
  };
}

/**
 * Agendador interno da instância Docker (02, "Agendamento"). Roda `notifyReleases` a cada 5
 * minutos e `revalidateLinks` a cada 6 horas. A liberação das faixas não depende dele: o
 * estado é calculado sempre a partir do tempo. Devolve a função que o para.
 */
export function startScheduler(): () => void {
  const notify = singleFlight("notify", () => notifyReleases(new Date()));
  const revalidate = singleFlight("revalidate-links", () => revalidateLinks(new Date()));
  const timers = [
    setInterval(() => void notify(), NOTIFY_EVERY_MS),
    setInterval(() => void revalidate(), REVALIDATE_EVERY_MS),
  ];
  // Os intervalos não devem manter o processo vivo sozinhos (testes, encerramento).
  for (const timer of timers) timer.unref();
  console.log("agendador iniciado");
  return () => timers.forEach((timer) => clearInterval(timer));
}
