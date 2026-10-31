import { recordRun } from "./health";
import { notifyReleases } from "./notify-releases";
import { revalidateLinks } from "./revalidate-links";
import { enableTimerWake, ensureWake } from "./wake";

/**
 * O aviso de liberação sai no instante exato, por um despertar agendado (`wake.ts`). Este intervalo de
 * 5 minutos é a rede de segurança (02, "Agendador"): pega o que um despertar perdido deixou para trás e
 * refaz o encadeamento.
 */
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
 * Agendador interno da instância Docker (02, "Agendamento"). Avisa no instante exato de
 * cada liberação (temporizador), repete `notifyReleases` a cada 5 minutos como rede de segurança e roda
 * `revalidateLinks` a cada 6 horas. A liberação das faixas não depende dele: o
 * estado é calculado sempre a partir do tempo. Devolve a função que o para.
 */
export function startScheduler(): () => void {
  const notify = singleFlight("notify", async () => {
    const now = new Date();
    await recordRun("interval", now, await notifyReleases(now));
    await ensureWake(new Date());
  });
  const revalidate = singleFlight("revalidate-links", () => revalidateLinks(new Date()));
  const disableWake = enableTimerWake();
  // O primeiro despertar: o que ficou agendado antes de o processo reiniciar se perdeu com ele.
  void ensureWake(new Date()).catch((err) => console.error("Falha ao agendar o aviso.", err));
  const timers = [
    setInterval(() => void notify(), NOTIFY_EVERY_MS),
    setInterval(() => void revalidate(), REVALIDATE_EVERY_MS),
  ];
  // Os intervalos não devem manter o processo vivo sozinhos (testes, encerramento).
  for (const timer of timers) timer.unref();
  console.log("agendador iniciado");
  return () => {
    timers.forEach((timer) => clearInterval(timer));
    disableWake();
  };
}
