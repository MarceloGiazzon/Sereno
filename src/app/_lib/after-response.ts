import { after } from "next/server";
import { sendMail, type Mail } from "@/server/mail/transport";

/** Manda os e-mails e registra a falha **sem** o endereço, só o tipo (12 · seção 11.11). */
async function deliver(mails: Mail[], kind: string): Promise<void> {
  for (const mail of mails) {
    try {
      await sendMail(mail);
    } catch {
      console.error("mail: falhou", { kind });
    }
  }
}

/**
 * Manda os e-mails **depois** de a resposta sair. Assim o tempo de resposta é o mesmo com ou sem e-mail
 * (cadastro, reenvio e "esqueci a senha" não revelam quem tem conta), e um servidor de e-mail lento não
 * segura a pessoa. Na Vercel o `after` mantém a função viva até acabar.
 *
 * Fora de um pedido do Next (os testes de integração chamam a rota direto) o `after` não existe: aí manda
 * na hora e espera, para o teste ler o e-mail em seguida.
 */
export async function sendAfterResponse(mails: Mail[], kind: string): Promise<void> {
  if (mails.length === 0) return;
  try {
    after(() => deliver(mails, kind));
  } catch {
    await deliver(mails, kind);
  }
}
