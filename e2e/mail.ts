import { readdir, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";

// O e-mail falso (`SERENO_FAKE_MAIL=1`, T117): o servidor grava cada e-mail como JSON em `.sereno-mail/` na
// raiz do projeto, e os testes o leem aqui como a pessoa leria a caixa de entrada.

const DIR = path.resolve(process.cwd(), ".sereno-mail");

export type SentMail = {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** O primeiro link com `/verificar-email?token=` ou `/redefinir-senha?token=`, ou `null`. */
  link: string | null;
};

const LINK = /https?:\/\/[^\s"'<>]*\/(?:verificar-email|redefinir-senha)\?token=[^\s"'<>]+/;

/** O e-mail mais novo para este endereço, com o instante em que o arquivo foi gravado. */
async function newestTo(email: string): Promise<{ mail: SentMail; at: number } | null> {
  let names: string[];
  try {
    names = await readdir(DIR);
  } catch {
    return null; // a pasta só nasce no primeiro e-mail
  }
  let best: { mail: SentMail; at: number } | null = null;
  for (const name of names.filter((n) => n.endsWith(".json"))) {
    const file = path.join(DIR, name);
    try {
      const raw = JSON.parse(await readFile(file, "utf8")) as Omit<SentMail, "link">;
      if (raw.to !== email) continue;
      const at = (await stat(file)).mtimeMs;
      if (!best || at >= best.at)
        best = { mail: { ...raw, link: LINK.exec(raw.text)?.[0] ?? null }, at };
    } catch {
      // arquivo ainda sendo escrito: a próxima rodada o lê
    }
  }
  return best;
}

/** O e-mail mais novo para este endereço, ou `null`. */
export async function lastMailTo(email: string): Promise<SentMail | null> {
  return (await newestTo(email))?.mail ?? null;
}

/**
 * Espera chegar um e-mail para este endereço **depois** de `after` (um `Date.now()` tirado antes da ação):
 * o servidor o envia depois de responder.
 */
export async function waitForMailTo(
  email: string,
  { after = 0, timeoutMs = 10_000 }: { after?: number; timeoutMs?: number } = {},
): Promise<SentMail> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = await newestTo(email);
    if (found && found.at >= after) return found.mail;
    if (Date.now() > deadline) throw new Error(`nenhum e-mail para ${email} em ${timeoutMs} ms`);
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}

/** Esvazia a pasta (antes de um roteiro, para não ler o e-mail de uma rodada anterior). */
export async function clearMail(): Promise<void> {
  await rm(DIR, { recursive: true, force: true });
}
