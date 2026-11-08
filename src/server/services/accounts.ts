import { MAX_DISPLAY_NAME, normalizeEmail, safeNextPath } from "../../core/auth";
import type { Locale } from "../../i18n";
import { createSession } from "../auth/sessions";
import { db } from "../db/client";
import { authMethods } from "../auth/config";
import type { User } from "../db/schema";
import {
  accountLocked,
  emailUnverified,
  invalidCredentials,
  locked,
  notFound,
  tokenInvalid,
  unauthenticated,
  validation,
} from "../http/errors";
import type { SignupInput } from "../http/schemas";
import {
  toAccountView,
  toOwnedItem,
  toReceivedItem,
  type AccountView,
  type OwnedItem,
  type ReceivedItem,
} from "../views/account";
import { env } from "../env";
import * as playlistsRepo from "../repos/playlists";
import type { Mail } from "../mail/transport";
import {
  alreadyRegistered,
  resetLink,
  resetPassword,
  verifyEmail,
  verifyLink,
} from "../mail/templates";
import type { OAuthProfile, ProviderId } from "../auth/oauth";
import * as emailTokensRepo from "../repos/email-tokens";
import type { Executor } from "../repos/executor";
import * as identitiesRepo from "../repos/identities";
import * as invitesRepo from "../repos/invites";
import * as sessionsRepo from "../repos/sessions";
import * as usersRepo from "../repos/users";
import { burnPasswordTime, hashPassword, verifyPassword } from "../security/password";
import { hashToken, isToken, newToken } from "../security/tokens";

// Conta com e-mail e senha (ADR 0005; 12 · seções 7 e 8.1 a 8.3). Cada função devolve, além do resultado, os
// e-mails que a rota deve mandar: **depois** do COMMIT (o que sai antes de um commit que falha leva um link
// morto) e fora da resposta, para o tempo de resposta não revelar se o e-mail tem conta.

const HOUR_MS = 3_600_000;
export const VERIFY_TTL_MS = 24 * HOUR_MS;
export const RESET_TTL_MS = HOUR_MS;
/** Mais do que isto, do mesmo tipo e para a mesma conta numa hora, não se manda (7.3). */
export const MAX_EMAILS_PER_HOUR = 3;
/** Senhas erradas seguidas até travar a conta (R26-3). */
export const MAX_FAILED_LOGINS = 10;
/** Quanto tempo a conta fica travada (R26-3). */
export const LOCK_MS = 15 * 60_000;
/** Quantos tokens de aparelho um pedido pode anexar de uma vez. */
export const MAX_CLAIM_TOKENS = 200;

const LOCALES: readonly Locale[] = ["pt-BR", "es", "en"];
const localeOf = (value: string): Locale =>
  (LOCALES as readonly string[]).includes(value) ? (value as Locale) : "pt-BR";

/** O que as rotas que abrem uma sessão devolvem: o token (vai no cookie) e para onde a página segue. */
export type SignedIn = { sessionToken: string; next: string };

/**
 * Passa para a conta os convites que os cookies (e, na T130, o `localStorage`) deste aparelho resgataram
 * sem conta. Token com a forma errada é ignorado; no máximo 200.
 */
export async function attachClaims(
  x: Executor,
  userId: string,
  claimTokens: readonly string[],
  now: Date,
): Promise<number> {
  const hashes = [...new Set(claimTokens.filter(isToken))]
    .slice(0, MAX_CLAIM_TOKENS)
    .map(hashToken);
  return invitesRepo.attachClaims(x, userId, hashes, now);
}

/** Abre a sessão e anexa os convites do aparelho. Chamar dentro da transação que decidiu entrar. */
async function openSession(
  x: Executor,
  userId: string,
  claimTokens: readonly string[],
  next: string | undefined,
  now: Date,
): Promise<SignedIn> {
  const sessionToken = await createSession(x, userId, now);
  await attachClaims(x, userId, claimTokens, now);
  return { sessionToken, next: safeNextPath(next) };
}

/**
 * Emite um token de e-mail (o anterior do mesmo tipo deixa de valer). `null` se a conta já pediu
 * `MAX_EMAILS_PER_HOUR` deste tipo na última hora: quem chama não manda o e-mail e responde igual.
 */
async function issueToken(
  x: Executor,
  userId: string,
  kind: "verify" | "reset",
  now: Date,
): Promise<string | null> {
  const recent = await emailTokensRepo.countRecent(
    x,
    userId,
    kind,
    new Date(now.getTime() - HOUR_MS),
  );
  if (recent >= MAX_EMAILS_PER_HOUR) return null;
  await emailTokensRepo.invalidateUnused(x, userId, kind, now);
  const token = newToken();
  await emailTokensRepo.insertToken(x, {
    userId,
    kind,
    tokenHash: hashToken(token),
    expiresAt: new Date(now.getTime() + (kind === "verify" ? VERIFY_TTL_MS : RESET_TTL_MS)),
    createdAt: now,
  });
  return token;
}

function withTo(to: string, body: { subject: string; text: string; html: string }): Mail {
  return { to, ...body };
}

/**
 * Cadastro (8.1). A rota responde 202 sempre, com o mesmo corpo, em qualquer um dos três casos:
 * - e-mail novo: cria a conta (sem verificar) e manda o link de verificação;
 * - e-mail de conta **não** verificada: **não troca** a senha nem o nome (R-27, opção c) e manda outro link; se a
 *   senha digitada agora não é a que está guardada, a guardada é **apagada**, porque pode ser de quem cadastrou o
 *   e-mail alheio antes da dona (quem confirma o e-mail define uma senha em "esqueci a senha" ou na Conta);
 * - e-mail de conta verificada: não muda nada e manda "você já tem uma conta", com o link de nova senha.
 * A senha é processada duas vezes nos três casos (a do cadastro e a conferência), para o tempo não revelar nada.
 */
export async function signup(
  input: SignupInput,
  locale: Locale,
  now: Date,
): Promise<{ mails: Mail[] }> {
  const passwordHash = await hashPassword(input.password);
  const mails: Mail[] = [];

  await db.transaction(async (tx) => {
    let user = await usersRepo.lockByEmail(tx, input.email);
    let created = false;
    if (!user) {
      const inserted = await usersRepo.insertIfAbsent(tx, {
        email: input.email,
        passwordHash,
        displayName: input.displayName,
        locale,
        createdAt: now,
        updatedAt: now,
      });
      if (inserted) {
        user = inserted;
        created = true;
      } else {
        // Dois cadastros do mesmo e-mail ao mesmo tempo: o outro ganhou e já está gravado.
        user = await usersRepo.lockByEmail(tx, input.email);
      }
    }
    if (!user) return; // não acontece: acabou de existir

    // A conferência da senha só tem sentido numa conta que já existia sem verificar; nos outros casos gasta o mesmo
    // tempo à toa, para a resposta não dizer em qual dos três o e-mail está.
    const sameSecret =
      !created && !user.emailVerifiedAt && user.passwordHash !== null
        ? await verifyPassword(input.password, user.passwordHash)
        : (await burnPasswordTime(input.password), false);

    if (user.emailVerifiedAt) {
      const token = await issueToken(tx, user.id, "reset", now);
      if (token)
        mails.push(withTo(input.email, alreadyRegistered(localeOf(user.locale), resetLink(token))));
      return;
    }

    if (!created && user.passwordHash !== null && !sameSecret) {
      // Conta que nunca foi verificada (R-27, opção c). Cadastrar de novo **não** põe a senha nova (quem o faz logo
      // depois da vítima ficaria com a conta quando ela clicasse no segundo e-mail), mas a guardada também não pode
      // ficar: se foi digitada por quem cadastrou o e-mail alheio antes da dona, quem confirmar o e-mail receberia uma
      // conta com a senha dele. Sem senha, a conta só se abre pelo link e quem a confirma cria a sua (7.3).
      await usersRepo.update(tx, user.id, { passwordHash: null }, now);
    }
    const token = await issueToken(tx, user.id, "verify", now);
    if (token) mails.push(withTo(input.email, verifyEmail(locale, verifyLink(token, input.next))));
  });

  return { mails };
}

/** Reenviar o link de verificação (8.1, passo 3). Só quem tem conta ainda não verificada recebe. */
export async function resendVerification(
  email: string,
  next: string | undefined,
  now: Date,
): Promise<{ mails: Mail[] }> {
  const mails: Mail[] = [];
  await db.transaction(async (tx) => {
    const user = await usersRepo.lockByEmail(tx, email);
    if (!user || user.emailVerifiedAt) return;
    const token = await issueToken(tx, user.id, "verify", now);
    if (token)
      mails.push(withTo(email, verifyEmail(localeOf(user.locale), verifyLink(token, next))));
  });
  return { mails };
}

/**
 * Confirmar o e-mail (8.1, passo 5): gasta o token, marca a conta como verificada, **abre a sessão** e anexa
 * os convites do aparelho. Token vencido, usado ou inexistente: `TOKEN_INVALID`.
 */
export async function verifyEmailToken(
  token: string,
  next: string | undefined,
  claimTokens: readonly string[],
  now: Date,
): Promise<SignedIn> {
  if (!isToken(token)) throw tokenInvalid();
  const signedIn = await db.transaction(async (tx) => {
    const row = await emailTokensRepo.consumeToken(tx, hashToken(token), "verify", now);
    if (!row) return null;
    const user = await usersRepo.lockById(tx, row.userId);
    if (!user) return null;
    if (!user.emailVerifiedAt) await usersRepo.update(tx, user.id, { emailVerifiedAt: now }, now);
    return openSession(tx, user.id, claimTokens, next, now);
  });
  if (!signedIn) throw tokenInvalid();
  return signedIn;
}

/** Conta uma senha errada: 10 seguidas travam a conta por 15 minutos e o contador zera ao travar (R26-3). */
async function registerFailedPassword(x: Executor, user: User, now: Date): Promise<void> {
  const failed = user.failedLoginCount + 1;
  await usersRepo.update(
    x,
    user.id,
    failed >= MAX_FAILED_LOGINS
      ? { failedLoginCount: 0, lockedUntil: new Date(now.getTime() + LOCK_MS) }
      : { failedLoginCount: failed },
    now,
  );
}

/**
 * Entrar com e-mail e senha (8.2).
 * - conta travada: `ACCOUNT_LOCKED` (429), mesmo com a senha certa;
 * - e-mail que não existe, conta sem senha ou senha errada: o **mesmo** `INVALID_CREDENTIALS`, e a senha errada
 *   conta para a trava (10 seguidas travam por 15 minutos);
 * - senha certa e e-mail não verificado: `EMAIL_UNVERIFIED`;
 * - certo: zera o contador, abre uma sessão nova e anexa os convites do aparelho.
 * O resultado sai da transação e só então vira erro: lançar de dentro desfaria a contagem da senha errada.
 */
export async function login(
  input: { email: string; password: string; next?: string | undefined },
  claimTokens: readonly string[],
  now: Date,
): Promise<SignedIn> {
  const email = normalizeEmail(input.email);

  type Outcome =
    | { kind: "ok"; signedIn: SignedIn }
    | { kind: "bad" }
    | { kind: "locked"; retryAfterSec: number }
    | { kind: "unverified" };

  const outcome: Outcome = await db.transaction(async (tx): Promise<Outcome> => {
    const user = email ? await usersRepo.lockByEmail(tx, email) : undefined;
    if (!user) {
      await burnPasswordTime(input.password); // gasta o mesmo tempo que uma conta que existe
      return { kind: "bad" };
    }
    if (user.lockedUntil && user.lockedUntil > now) {
      return {
        kind: "locked",
        retryAfterSec: Math.ceil((user.lockedUntil.getTime() - now.getTime()) / 1000),
      };
    }
    if (!user.passwordHash) {
      await burnPasswordTime(input.password); // conta que só entra por Google ou Facebook
      return { kind: "bad" };
    }

    if (!(await verifyPassword(input.password, user.passwordHash))) {
      await registerFailedPassword(tx, user, now);
      return { kind: "bad" };
    }

    if (user.failedLoginCount !== 0 || user.lockedUntil) {
      await usersRepo.update(tx, user.id, { failedLoginCount: 0, lockedUntil: null }, now);
    }
    if (!user.emailVerifiedAt) return { kind: "unverified" };
    return { kind: "ok", signedIn: await openSession(tx, user.id, claimTokens, input.next, now) };
  });

  switch (outcome.kind) {
    case "ok":
      return outcome.signedIn;
    case "locked":
      throw accountLocked(outcome.retryAfterSec);
    case "unverified":
      throw emailUnverified();
    case "bad":
      throw invalidCredentials();
  }
}

/**
 * "Esqueci a senha" (8.3, passo 1). Se há conta com o e-mail (com senha ou não, verificada ou não), manda o
 * link de 1 hora; senão, nada. A rota responde 202 do mesmo jeito.
 */
export async function requestPasswordReset(email: string, now: Date): Promise<{ mails: Mail[] }> {
  const mails: Mail[] = [];
  await db.transaction(async (tx) => {
    const user = await usersRepo.lockByEmail(tx, email);
    if (!user) return;
    const token = await issueToken(tx, user.id, "reset", now);
    if (token) mails.push(withTo(email, resetPassword(localeOf(user.locale), resetLink(token))));
  });
  return { mails };
}

/**
 * Nova senha (8.3, passos 2 e 3): grava a senha, marca o e-mail como verificado se ainda não era (o link
 * prova que a pessoa o recebe), zera a trava, **derruba todas as sessões** da conta e abre uma nova só neste
 * aparelho. Token vencido, usado ou inexistente: `TOKEN_INVALID`.
 */
export async function resetPasswordWithToken(
  input: { token: string; password: string },
  claimTokens: readonly string[],
  now: Date,
): Promise<SignedIn> {
  if (!isToken(input.token)) throw tokenInvalid();
  const passwordHash = await hashPassword(input.password);
  const signedIn = await db.transaction(async (tx) => {
    const row = await emailTokensRepo.consumeToken(tx, hashToken(input.token), "reset", now);
    if (!row) return null;
    const user = await usersRepo.lockById(tx, row.userId);
    if (!user) return null;
    await usersRepo.update(
      tx,
      user.id,
      {
        passwordHash,
        emailVerifiedAt: user.emailVerifiedAt ?? now,
        failedLoginCount: 0,
        lockedUntil: null,
      },
      now,
    );
    await sessionsRepo.removeAllForUser(tx, user.id);
    // Os outros links pendentes deixam de valer: a senha nova é a que vale.
    await emailTokensRepo.invalidateUnused(tx, user.id, "reset", now);
    await emailTokensRepo.invalidateUnused(tx, user.id, "verify", now);
    return openSession(tx, user.id, claimTokens, "/conta", now);
  });
  if (!signedIn) throw tokenInvalid();
  return signedIn;
}

// --- Entrar com Google ou Facebook (12 · 8.4) ---

const isUniqueViolation = (error: unknown): boolean => {
  const e = error as { code?: unknown; cause?: { code?: unknown } } | null;
  return e?.code === "23505" || e?.cause?.code === "23505";
};

/** O nome do perfil, cortado em 60 caracteres (pelos que se veem). */
const profileName = (name: string) => Array.from(name.trim()).slice(0, MAX_DISPLAY_NAME).join("");

export type ProfileOutcome =
  | { kind: "ok"; signedIn: SignedIn }
  /** Facebook com o e-mail de uma conta que já existe: não liga sozinho (R26-1). */
  | { kind: "email-in-use" };

/**
 * A volta de um login com o Google ou o Facebook (modo `login`). As regras, na ordem (8.4):
 * 1. já existe a identidade `(provedor, id)`: entra nessa conta;
 * 2. Google com e-mail verificado e conta de mesmo e-mail **verificada**: liga a identidade a ela e entra (R26-2);
 * 3. o mesmo, mas a conta **não verificada**: liga, verifica o e-mail, **apaga a senha** e os links de e-mail dela e
 *    entra (R26-2: a senha pode ser de quem cadastrou o e-mail alheio antes);
 * 4. Facebook com o e-mail de uma conta que existe: não liga (`email-in-use`, R26-1);
 * 5. senão, cria a conta: Google com o e-mail já verificado; Facebook **sem e-mail** (o e-mail fica só na identidade).
 * Dois retornos ao mesmo tempo que criariam a mesma conta: o que perde tenta de novo e entra na que o outro criou.
 */
export async function signInWithProfile(
  provider: ProviderId,
  profile: OAuthProfile,
  context: { locale: Locale; claimTokens: readonly string[]; next: string | undefined },
  now: Date,
): Promise<ProfileOutcome> {
  const attempt = () =>
    db.transaction(async (tx): Promise<ProfileOutcome> => {
      const open = async (userId: string): Promise<ProfileOutcome> => ({
        kind: "ok",
        signedIn: await openSession(tx, userId, context.claimTokens, context.next, now),
      });

      const identity = await identitiesRepo.findByProvider(tx, provider, profile.providerUserId);
      if (identity) return open(identity.userId); // regra 1

      const email = profile.email;
      const existing = email ? await usersRepo.lockByEmail(tx, email) : undefined;
      const addIdentity = (userId: string) =>
        identitiesRepo.insert(tx, {
          userId,
          provider,
          providerUserId: profile.providerUserId,
          email,
          createdAt: now,
        });

      if (existing && provider === "google" && profile.emailVerified) {
        if (!existing.emailVerifiedAt) {
          // Regra 3: quem tem o e-mail é o Google; a senha que estava na conta não é mais de confiança.
          await usersRepo.update(
            tx,
            existing.id,
            { emailVerifiedAt: now, passwordHash: null },
            now,
          );
          await emailTokensRepo.removeAllForUser(tx, existing.id);
        }
        await addIdentity(existing.id); // regras 2 e 3
        return open(existing.id);
      }

      if (existing && provider === "facebook") return { kind: "email-in-use" }; // regra 4

      // Regra 5. Google sem a garantia do e-mail também nasce sem ele: não se reivindica um endereço não provado.
      const verifiedEmail = provider === "google" && profile.emailVerified ? email : null;
      const user = await usersRepo.insert(tx, {
        email: verifiedEmail,
        emailVerifiedAt: verifiedEmail ? now : null,
        displayName: profileName(profile.name),
        locale: context.locale,
        createdAt: now,
        updatedAt: now,
      });
      await addIdentity(user.id);
      return open(user.id);
    });

  try {
    return await attempt();
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return attempt();
  }
}

export type LinkOutcome =
  | "linked"
  | "already-linked"
  /** A identidade do provedor já é de **outra** conta. */
  | "in-use"
  /** Esta conta já tem outra identidade do mesmo provedor (outro Google, por exemplo). */
  | "provider-taken";

/** O modo `link` (“Ligar o Google” em Conta): põe a identidade na conta da sessão, se ela ainda não é de ninguém. */
export async function linkIdentity(
  userId: string,
  provider: ProviderId,
  profile: OAuthProfile,
  now: Date,
): Promise<LinkOutcome> {
  const attempt = () =>
    db.transaction(async (tx): Promise<LinkOutcome> => {
      const found = await identitiesRepo.findByProvider(tx, provider, profile.providerUserId);
      if (found) return found.userId === userId ? "already-linked" : "in-use";
      const mine = await identitiesRepo.listByUser(tx, userId);
      const sameProvider = mine.find((identity) => identity.provider === provider);
      // Se a identidade que a leitura acima não viu (outra ligação igual acabou de confirmar) é **esta mesma**, a conta já a
      // tem: é `already-linked`, e não "outra do mesmo provedor".
      if (sameProvider) {
        return sameProvider.providerUserId === profile.providerUserId
          ? "already-linked"
          : "provider-taken";
      }
      await identitiesRepo.insert(tx, {
        userId,
        provider,
        providerUserId: profile.providerUserId,
        email: profile.email,
        createdAt: now,
      });
      return "linked";
    });
  try {
    return await attempt();
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return attempt();
  }
}

// --- A tela Conta (12 · 9.2, `/api/me/*`) ---

/** A conta como a tela a vê. */
export async function readAccountView(x: Executor, user: User): Promise<AccountView> {
  const [identities, ownedPlaylists] = await Promise.all([
    identitiesRepo.listByUser(x, user.id),
    playlistsRepo.countOwned(x, user.id),
  ]);
  return toAccountView({ user, identities, available: authMethods(), ownedPlaylists });
}

/** “Recebidas” da conta (12 · 9.2): as playlists no ar cujo convite esta conta abriu, a mais recente primeiro. */
export async function listReceived(x: Executor, userId: string): Promise<ReceivedItem[]> {
  const rows = await invitesRepo.listReceivedBy(x, userId);
  return rows.map(toReceivedItem);
}

/** Quantos links de edição um pedido pode trazer do aparelho (a forma errada fica de fora). */
export const MAX_ATTACH_TOKENS = 100;

/** “Minhas playlists” da conta (12 · 9.2): rascunhos, publicadas, pausadas e removidas, a mais recente primeiro. */
export async function listOwned(x: Executor, userId: string): Promise<OwnedItem[]> {
  const rows = await playlistsRepo.listOwned(x, userId);
  const baseUrl = env().publicUrl;
  return rows.map((row) => toOwnedItem({ ...row, baseUrl }));
}

/**
 * Traz para a conta as playlists que o aparelho guardava só pelo link de edição (`sereno-mine`). Só ganha dono quem
 * ainda não tem; o que é de outra conta, não existe ou chega com a forma errada não conta nem avisa (a resposta não
 * diz qual link é de quem). Devolve quantas passaram a ser desta conta.
 */
export async function attachPlaylists(
  x: Executor,
  userId: string,
  editTokens: readonly string[],
): Promise<number> {
  const hashes = new Set<string>();
  for (const token of editTokens.slice(0, MAX_ATTACH_TOKENS)) {
    if (isToken(token)) hashes.add(hashToken(token));
  }
  return playlistsRepo.attachByTokenHashes(x, userId, [...hashes]);
}

/** Mudar o nome e a língua dos e-mails. Um corpo vazio não muda nada. */
export async function updateProfile(
  userId: string,
  patch: { displayName?: string | undefined; locale?: "pt-BR" | "es" | "en" | undefined },
  now: Date,
): Promise<AccountView> {
  return db.transaction(async (tx) => {
    const user = await usersRepo.lockById(tx, userId);
    if (!user) throw unauthenticated();
    const changes: { displayName?: string; locale?: string } = {};
    if (patch.displayName !== undefined) changes.displayName = patch.displayName;
    if (patch.locale !== undefined) changes.locale = patch.locale;
    const updated =
      Object.keys(changes).length > 0
        ? ((await usersRepo.update(tx, userId, changes, now)) ?? user)
        : user;
    return readAccountView(tx, updated);
  });
}

/** Uma senha só serve para entrar se a conta tem e-mail: sem ele não há como digitar o usuário. */
const hasUsablePassword = (user: User) => user.passwordHash !== null && user.email !== null;

/**
 * Trocar a senha, ou criar uma (conta que entrava só por Google ou Facebook). Quem já tem senha precisa digitar a
 * atual, e um erro conta para a trava de 10 seguidas, como no login (uma sessão roubada não serve para adivinhar a
 * senha). Uma senha só se cria em conta com e-mail. Gravar **derruba todas as sessões** e abre uma só, nova, neste
 * aparelho.
 */
export async function changePassword(
  userId: string,
  input: { currentPassword?: string | undefined; newPassword: string },
  now: Date,
): Promise<{ view: AccountView; sessionToken: string }> {
  const passwordHash = await hashPassword(input.newPassword);

  type Outcome =
    | { kind: "ok"; view: AccountView; sessionToken: string }
    | { kind: "bad" }
    | { kind: "locked"; retryAfterSec: number };

  const outcome = await db.transaction(async (tx): Promise<Outcome> => {
    const user = await usersRepo.lockById(tx, userId);
    if (!user) throw unauthenticated();
    if (user.lockedUntil && user.lockedUntil > now) {
      return {
        kind: "locked",
        retryAfterSec: Math.ceil((user.lockedUntil.getTime() - now.getTime()) / 1000),
      };
    }
    if (user.passwordHash) {
      if (!input.currentPassword) throw validation("error.currentPasswordRequired");
      if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
        await registerFailedPassword(tx, user, now);
        return { kind: "bad" };
      }
    } else if (user.email === null) {
      throw locked("error.passwordNeedsEmail");
    }
    const updated = await usersRepo.update(
      tx,
      userId,
      { passwordHash, failedLoginCount: 0, lockedUntil: null },
      now,
    );
    await sessionsRepo.removeAllForUser(tx, userId);
    const sessionToken = await createSession(tx, userId, now);
    return { kind: "ok", view: await readAccountView(tx, updated ?? user), sessionToken };
  });

  if (outcome.kind === "locked") throw accountLocked(outcome.retryAfterSec);
  if (outcome.kind === "bad") throw invalidCredentials();
  return { view: outcome.view, sessionToken: outcome.sessionToken };
}

/**
 * Pôr um e-mail numa conta que não tem (a do Facebook): grava como **não verificado** e manda o link. Se o e-mail já
 * é de **outra** conta, a resposta é a mesma e quem recebe o aviso “você já tem uma conta” é o dono dele: não se
 * revela quem tem conta, e nada é ligado.
 */
export async function addEmail(
  userId: string,
  email: string,
  now: Date,
): Promise<{ mails: Mail[] }> {
  const attempt = () =>
    db.transaction(async (tx) => {
      const mails: Mail[] = [];
      const user = await usersRepo.lockById(tx, userId);
      if (!user) throw unauthenticated();
      if (user.email !== null) throw locked("error.emailAlreadySet");

      const owner = await usersRepo.lockByEmail(tx, email);
      if (owner) {
        const token = await issueToken(tx, owner.id, "reset", now);
        if (token) {
          mails.push(withTo(email, alreadyRegistered(localeOf(owner.locale), resetLink(token))));
        }
        return { mails };
      }
      await usersRepo.update(tx, userId, { email, emailVerifiedAt: null }, now);
      const token = await issueToken(tx, userId, "verify", now);
      if (token) mails.push(withTo(email, verifyEmail(localeOf(user.locale), verifyLink(token))));
      return { mails };
    });
  try {
    return await attempt();
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return attempt(); // outro cadastro levou o e-mail no meio: agora ele existe
  }
}

/**
 * Desligar o Google ou o Facebook da conta. Recusado (`LOCKED`, `error.lastLoginMethod`) se for a **última** forma
 * de entrar: sem senha utilizável e sem outra identidade, a conta ficaria sem como abrir (12 · 5.4, item 2).
 */
export async function unlinkIdentity(userId: string, provider: ProviderId): Promise<AccountView> {
  return db.transaction(async (tx) => {
    const user = await usersRepo.lockById(tx, userId);
    if (!user) throw unauthenticated();
    const identities = await identitiesRepo.listByUser(tx, userId);
    if (!identities.some((identity) => identity.provider === provider)) throw notFound();
    if (!hasUsablePassword(user) && identities.length <= 1) throw locked("error.lastLoginMethod");
    await identitiesRepo.remove(tx, userId, provider);
    return readAccountView(tx, user);
  });
}

/** Sair de todos os aparelhos, **inclusive este**. */
export async function logoutAll(userId: string): Promise<void> {
  await sessionsRepo.removeAllForUser(db, userId);
}

/** O que a pessoa digita para apagar a conta: o e-mail; sem e-mail, o nome; sem nenhum, uma palavra. */
function confirmMatches(user: User, confirm: string): boolean {
  if (user.email !== null) return normalizeEmail(confirm) === user.email;
  if (user.displayName.trim() !== "") return confirm.trim() === user.displayName.trim();
  return ["apagar", "borrar", "delete"].includes(confirm.trim().toLowerCase());
}

/**
 * Apagar a conta (R26-6). A pessoa digita o e-mail (ou o nome) para confirmar. Com `deletePlaylists`, as playlists que
 * ela criou saem junto (faixas, bilhetes e ouvintes em cascata); sem, ficam sem dono e só abrem pelo link de edição.
 * As sessões, as identidades e os links de e-mail saem em cascata, e os convites que a conta abriu perdem a ligação
 * com ela. Devolve quantas playlists foram apagadas.
 */
export async function deleteAccount(
  userId: string,
  input: { confirm: string; deletePlaylists: boolean },
): Promise<{ deletedPlaylists: number }> {
  return db.transaction(async (tx) => {
    const user = await usersRepo.lockById(tx, userId);
    if (!user) throw unauthenticated();
    if (!confirmMatches(user, input.confirm)) throw validation("error.confirmMismatch");
    const deletedPlaylists = input.deletePlaylists
      ? await playlistsRepo.removeOwnedBy(tx, userId)
      : 0;
    await usersRepo.remove(tx, userId);
    return { deletedPlaylists };
  });
}
