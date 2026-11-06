import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../env";

export type Mail = { to: string; subject: string; text: string; html: string };

/** Onde o e-mail falso é gravado (`SERENO_FAKE_MAIL=1`, só em dev e teste). Fora do git. */
export const FAKE_MAIL_DIR = ".sereno-mail";

// Numa variável global, como o cliente do banco: em dev cada rota ganha a sua cópia do módulo, e sem isto
// cada uma abriria a sua conexão com o servidor de e-mail.
const shared = globalThis as unknown as { serenoMailer?: Transporter };

/**
 * Manda um e-mail (ADR 0005). Com `SERENO_FAKE_MAIL=1` fora de produção grava um JSON em `.sereno-mail/` em
 * vez de enviar; senão fala SMTP com a `SMTP_URL`. Sem nenhum dos dois lança erro: as rotas de conta já
 * respondem 404 sem SMTP, então isto não deveria ser chamado.
 *
 * Chame **depois** do `COMMIT` da transação que criou o token: um e-mail que sai antes de um commit que
 * falha leva um link morto. O erro que sobe daqui não traz o endereço de ninguém no texto que a gente
 * escreve; quem chama registra só o tipo (`console.error("mail: falhou", { kind })`).
 */
export async function sendMail(mail: Mail, fakeDir: string = FAKE_MAIL_DIR): Promise<void> {
  const e = env();
  if (e.fakeMail) {
    // Só em desenvolvimento e teste: o caminho vem de um argumento, e sem o comentário o Turbopack passa a rastrear o
    // projeto inteiro (inclusive o `.env`) para dentro da saída de produção.
    const dir = path.resolve(/* turbopackIgnore: true */ fakeDir);
    await mkdir(dir, { recursive: true });
    // O instante primeiro, para a pasta ficar em ordem; o sufixo aleatório evita colisão no mesmo milissegundo.
    const stamp = new Date().toISOString().replaceAll(":", "-").replaceAll(".", "-");
    const name = `${stamp}-${randomBytes(4).toString("hex")}.json`;
    await writeFile(path.join(dir, name), JSON.stringify(mail, null, 2), "utf8");
    return;
  }
  if (e.SMTP_URL && e.MAIL_FROM) {
    shared.serenoMailer ??= nodemailer.createTransport({
      url: e.SMTP_URL,
      // Numa função serverless um servidor que não responde seguraria a resposta até o limite da plataforma.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    await shared.serenoMailer.sendMail({
      from: e.MAIL_FROM,
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    });
    return;
  }
  throw new Error("mail: nem SMTP_URL com MAIL_FROM nem SERENO_FAKE_MAIL estão configurados");
}

/** Só para teste: esquece o transporte guardado. */
export function resetMailerForTests(): void {
  shared.serenoMailer = undefined;
}
