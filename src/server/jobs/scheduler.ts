import { notifyReleases } from "./notify-releases";

/** O aviso de liberação roda a cada 5 minutos (02, "Agendador"). */
const NOTIFY_EVERY_MS = 5 * 60 * 1000;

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
 * minutos; a T45 acrescenta a revalidação de links. A liberação das faixas não depende dele: o
 * estado é calculado sempre a partir do tempo. Devolve a função que o para.
 */
export function startScheduler(): () => void {
  const notify = singleFlight("notify", () => notifyReleases(new Date()));
  const timer = setInterval(() => void notify(), NOTIFY_EVERY_MS);
  // O intervalo não deve manter o processo vivo sozinho (testes, encerramento).
  timer.unref();
  console.log("agendador iniciado");
  return () => clearInterval(timer);
}
