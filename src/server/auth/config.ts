import { env } from "../env";

export type AuthMethods = { password: boolean; google: boolean; facebook: boolean; any: boolean };

/**
 * Quais formas de entrar esta instância tem (ADR 0005, D2). Uma função só, usada pelas rotas, pelas
 * páginas e pelos testes. E-mail e senha exigem um servidor de e-mail (ou o e-mail falso, em dev e
 * teste); o Google e o Facebook exigem as chaves deles (ou o provedor falso). Uma rota de um método
 * desligado responde 404: a instância simplesmente não tem aquilo.
 */
export function authMethods(): AuthMethods {
  const e = env();
  const password = Boolean(e.SMTP_URL && e.MAIL_FROM) || e.fakeMail;
  const google = Boolean(e.AUTH_GOOGLE_ID && e.AUTH_GOOGLE_SECRET) || e.fakeOauth;
  const facebook = Boolean(e.AUTH_FACEBOOK_ID && e.AUTH_FACEBOOK_SECRET) || e.fakeOauth;
  return { password, google, facebook, any: password || google || facebook };
}
