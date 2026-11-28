# 12 · Contas, publicação e convites de uso único (M9)

Pedido da pessoa em 2026-11-05, com prioridade sobre o resto. Este documento é **o plano inteiro do M9**: o que construir, as decisões já tomadas, o modelo de dados, a API, as telas, o código de referência dos pontos delicados e as tarefas T113 a T134, em ordem.

Quem implementa: leia o documento **inteiro** uma vez antes da T113. Depois, a cada tarefa, releia as seções do campo **"Ler antes"**. Valem todas as regras do [AGENTS.md](../../AGENTS.md); a T113 ajusta as duas que este pedido muda (regras 5 e 6).

---

## Sumário

1. [O que a pessoa pediu](#1-o-que-a-pessoa-pediu)
2. [O que muda no produto, em linguagem simples](#2-o-que-muda-no-produto-em-linguagem-simples)
3. [Decisões](#3-decisões) (o que já está decidido; o que é provisório vai para a R-26)
4. [Glossário do M9](#4-glossário-do-m9)
5. [Modelo de dados](#5-modelo-de-dados)
6. [Variáveis de ambiente](#6-variáveis-de-ambiente)
7. [Segurança](#7-segurança)
8. [Fluxos, passo a passo](#8-fluxos-passo-a-passo)
9. [API](#9-api)
10. [Telas](#10-telas)
11. [Código de referência](#11-código-de-referência)
12. [Testes](#12-testes)
13. [Tarefas T113 a T134](#13-tarefas)
14. [O que só a pessoa faz](#14-o-que-só-a-pessoa-faz)
15. [Riscos e cuidados](#15-riscos-e-cuidados)
16. [Fora do escopo do M9](#16-fora-do-escopo-do-m9)

---

## 1. O que a pessoa pediu

> Quero a opção de registro de usuários. Entrar com Google ou Facebook ou e-mail e senha (verificar e-mail). Permite editar, despublicar, salvar rascunho, publicar…
>
> Opção de enviar só para uma pessoa. Envia um link com um código de uso único. Enviar para x pessoas gera x códigos únicos. Se quem abrir está logado, fica registrado como ok. Se não está registrado, salva no localStorage e se futuramente a pessoa se logar ou criar uma conta, anexa essas playlists com seu código único no seu usuário.

Traduzindo em requisitos:

| # | Requisito | Onde no plano |
|---|---|---|
| P1 | Criar conta e entrar com **e-mail e senha**, com **verificação do e-mail** | T116, T119, T120 |
| P2 | Entrar com **Google** | T121 |
| P3 | Entrar com **Facebook** | T122 |
| P4 | Na conta: **editar**, **salvar rascunho**, **publicar** e **despublicar** as próprias playlists | T124, T125, T126 |
| P5 | Playlist **só para convidados**: cada convidado recebe um link com um **código de uso único** | T127, T128, T129 |
| P6 | Gerar **x códigos** de uma vez para x pessoas | T128, T129 |
| P7 | Quem abre o convite **logado** fica registrado na hora | T128 |
| P8 | Quem abre **sem conta** fica registrado no aparelho (cookie e `localStorage`); quando entrar ou criar conta, os convites **passam para a conta** | T128, T130 |

---

## 2. O que muda no produto, em linguagem simples

**Hoje** não existe conta. Quem cria recebe um link secreto de edição (`/e/<token>`), e qualquer pessoa com o link público (`/p/<slug>`) ouve a playlist.

**Depois do M9:**

- **A conta é opcional.** Tudo o que funciona hoje sem conta continua funcionando igual: criar pelo link de edição, ouvir pelo link público. Uma instância sem nenhuma chave configurada nem mostra o botão "Entrar".
- **Quem cria pode ter conta.** Logado, a pessoa vê em **Minhas playlists** os rascunhos, as publicadas e as pausadas, em qualquer aparelho, sem precisar guardar o link de edição. Pode trazer para a conta as playlists que já criou sem conta.
- **Despublicar** vira **pausar**. A playlist pausada mostra "pausada por quem criou" e não manda aviso. **Publicar de novo** a devolve no mesmo endereço.
- **Quem pode ouvir** passa a ter duas opções:
  - **Quem tiver o link**: como hoje.
  - **Só convidados**: o link público sozinho não abre nada. Quem cria gera um convite por pessoa (`/c/<código>`). O primeiro aparelho ou conta que abrir o convite fica dono dele. Depois disso, o mesmo link não serve para mais ninguém.
- **Convite aberto sem conta** fica guardado no aparelho. Se a pessoa entrar ou criar conta depois, o convite passa para a conta e funciona em qualquer aparelho.

---

## 3. Decisões

### 3.1 Decisões fixas (não reabra)

| # | Decisão | Por quê |
|---|---|---|
| D1 | **Conta é opcional.** Todo o fluxo sem conta (link de edição, link público, convite aberto sem conta) continua. | Preserva o "zero cadastro" para quem quer, e a instância continua subindo só com `DATABASE_URL`. |
| D2 | **Cada método de entrada só existe se estiver configurado.** E-mail e senha exigem SMTP; Google e Facebook exigem as chaves deles. Sem nenhum, as rotas de conta respondem 404 e a interface não mostra "Entrar". | Regra 5 do AGENTS.md (zero chaves obrigatórias), na forma ajustada pela T113. |
| D3 | **Convites funcionam sem nenhuma chave e sem conta.** | O pedido P8. Nada de terceiros é preciso para um código de uso único. |
| D4 | **Autenticação escrita à mão, sem biblioteca de auth.** Senha com `scrypt` de `node:crypto`; sessão em tabela própria; OAuth 2.0 com PKCE por `fetch`. | Regra 6 (dependências mínimas). São poucas linhas, testáveis, e evitam uma dependência grande que muda de API com frequência. |
| D5 | **Uma dependência nova: `nodemailer`** (e `@types/nodemailer` em dev), só para mandar e-mail por SMTP. | Falar SMTP à mão é arriscado. O `nodemailer` não tem dependências e funciona com qualquer provedor (Gmail, Brevo, Resend, servidor próprio). |
| D6 | **Sessão por cookie `HttpOnly`** com token aleatório; no banco, só o hash. | O mesmo modelo dos tokens de edição e do ouvinte. Funciona em Server Components sem JavaScript no cliente. |
| D7 | **Despublicar = status novo `paused`.** As travas de edição continuam como numa publicada, e o endereço (`slug`) se mantém. | Quem já ouviu viu faixas e bilhetes, e liberar a edição de novo permitiria mudar o que essas pessoas já viram. |
| D8 | **A audiência é um campo da playlist:** `link` (padrão, como hoje) ou `invite` (só convidados). | O pedido P5, sem quebrar as playlists existentes. |
| D9 | **Abrir o convite exige um clique (POST), nunca só o GET.** | O WhatsApp, o Telegram, o iMessage e os antivírus de e-mail abrem links sozinhos para gerar a prévia. Se o GET gastasse o código, o robô ficaria com o convite. |
| D10 | **O mesmo vale para o link de verificação de e-mail e o de nova senha:** a página tem um botão, e só o POST gasta o token. | Mesmo motivo (scanners de e-mail). |
| D11 | **O código do convite fica em texto no banco** (não só o hash). | Quem cria precisa poder copiar o link de novo a qualquer momento. Quem lê o banco já vê a playlist inteira, então o código não abre nada a mais. O token de edição continua só como hash. |
| D12 | **Dono da playlist edita por `/e/<id da playlist>`** com a sessão, usando as mesmas rotas `/api/edit/<chave>/...`. A "chave" é ou o token de edição (24 caracteres) ou o uuid da playlist com a sessão do dono. | Reaproveita todas as rotas e telas do editor sem duplicar nada. Um uuid sem a sessão do dono dá 404, igual a um token errado. |
| D13 | **Nada da conta vai para a página do ouvinte** além de `{ displayName }` no cabeçalho. A `ListenerView` não muda de forma. | Regra 1 (anti-spoiler) e privacidade. |
| D14 | **Playlist só para convidados, sem acesso:** a página e a API não mostram **nada** dela, nem o título nem o nome de quem criou. Só a mensagem "só para convidados". | O título pode ser pessoal ("Para a Ana, 30 anos"). |
| D15 | **Feed Atom (`feed.xml`) não existe para playlist só para convidados** (404 sempre). | Leitor de feed não leva cookie, e um feed aberto vazaria tudo. |

### 3.2 Decisões provisórias (vão para a R-26; siga com elas)

Cada uma está marcada como **Provisório (R-26)** onde aparece. A T113 registra a R-26 em [REVISOES.md](REVISOES.md) com esta lista.

| # | Decisão provisória | Alternativa |
|---|---|---|
| R26-1 | **Facebook nunca liga contas pelo e-mail.** Se o e-mail do Facebook já existe numa conta, a pessoa vê "já existe uma conta com este e-mail: entre com o método de antes e ligue o Facebook em Conta". Conta criada pelo Facebook nasce **sem e-mail** (o e-mail fica só na identidade). | Confiar no e-mail do Facebook como verificado. |
| R26-2 | **Google liga pelo e-mail** quando `email_verified` é verdadeiro. Se a conta de mesmo e-mail ainda não foi verificada, o Google a assume e **apaga a senha** dela (defesa contra quem cadastra o e-mail alheio antes). | Nunca ligar automaticamente. |
| R26-3 | **Bloqueio de login:** 10 senhas erradas seguidas travam a conta por 15 minutos. | Outros números, ou captcha (exigiria chave de terceiros). |
| R26-4 | **Sessão:** vence com 30 dias sem uso, e com 365 dias de qualquer jeito. | Mais curta, ou "lembrar de mim". |
| R26-5 | **Senha:** de 8 a 128 caracteres, sem regra de símbolos. | Exigir maiúscula, número etc. (o NIST desaconselha). |
| R26-6 | **Apagar a conta** pergunta "apagar também as N playlists que você criou?", com a caixa **marcada**. Desmarcada, as playlists continuam e só abrem pelo link de edição. Convites abertos pela conta perdem a ligação com ela. | Sempre apagar, ou nunca apagar. |
| R26-7 | **Quem cria vê, em cada convite**, se foi aberto, quando e, se foi aberto por uma conta, o **nome** dela. A tela do convite avisa: "quem te enviou vai ver que você abriu". | Mostrar só "aberto" ou "pendente". |
| R26-8 | Até **200 convites por playlist** e **50 por pedido**. O rótulo do convite ("para quem") tem até 60 caracteres e é opcional. | Outros limites. |
| R26-9 | **Reabrir um convite** (o "liberar de novo"): ele volta a pendente, e quem o tinha perde o acesso e os avisos. Serve para quando a pessoa abriu num navegador e quer usar outro. | Não oferecer: só revogar e gerar outro. |
| R26-10 | **Logado, criar playlist continua pedindo o `CREATOR_INVITE_CODE`** (se a instância o tiver). A variável nova `CREATE_REQUIRES_ACCOUNT=1` faz a instância só deixar criar com conta. | O código de convite dispensado para quem tem conta. |
| R26-11 | **Pausar não para o relógio.** As faixas que chegariam durante a pausa aparecem liberadas quando a playlist volta. | Pausar o calendário (muito mais complexo: mexe no núcleo). |
| R26-12 | **Quem cria, logado como dono**, ao abrir o próprio `/p/<slug>` só para convidados, vê a mensagem de "só para convidados" com um botão **Pré-visualizar** (não ganha acesso de ouvinte). | Dar acesso de ouvinte ao dono. |

---

## 4. Glossário do M9

| Termo | Significado |
|---|---|
| **Conta (`user`)** | Uma pessoa registrada. Pode ter e-mail e senha, Google, Facebook, ou vários ao mesmo tempo. |
| **Identidade (`auth_identity`)** | A ligação de uma conta com o Google ou o Facebook (o id da pessoa naquele provedor). |
| **Sessão** | O "estar logado" num navegador: um token no cookie `sereno_session`; no banco, só o hash. |
| **Dono (`owner`)** | A conta que criou a playlist ou a trouxe para si. Uma playlist tem no máximo um dono, ou nenhum (criada sem conta). |
| **Chave de edição (`EditorKey`)** | O que abre o editor: o token de edição **ou** o id da playlist com a sessão do dono. |
| **Pausada (`paused`)** | Playlist despublicada: o endereço existe, mas mostra "pausada" e não manda aviso. |
| **Audiência** | Quem pode ouvir: `link` (quem tiver o link) ou `invite` (só convidados). |
| **Convite (`invite`)** | Um código de uso único de uma playlist. Link: `/c/<código>`. |
| **Resgatar (`claim`)** | O primeiro clique em "Abrir" no convite. Liga o convite a uma conta (se logado) e ao aparelho. |
| **Token do aparelho (`claimToken`)** | O segredo que o aparelho ganha ao resgatar. Fica no cookie `sereno_i_<slug>` e no `localStorage` (`sereno-received`). No banco, só o hash. |
| **Anexar** | Passar para a conta algo que estava só no aparelho: convites resgatados sem conta, ou playlists criadas sem conta. |

---

## 5. Modelo de dados

Migration nova: **`0008`** (gere com `pnpm db:generate`; o nome do arquivo é aleatório). Tudo entra em `src/server/db/schema.ts`.

### 5.1 Enums novos e alterados

```ts
export const playlistStatus = pgEnum("playlist_status", ["draft", "published", "paused", "removed"]);
export const playlistAudience = pgEnum("playlist_audience", ["link", "invite"]);
export const authProvider = pgEnum("auth_provider", ["google", "facebook"]);
export const emailTokenKind = pgEnum("email_token_kind", ["verify", "reset"]);
export const inviteStatus = pgEnum("invite_status", ["pending", "claimed", "revoked"]);
```

**Cuidado com o `ALTER TYPE ... ADD VALUE`:** o drizzle-kit gera `ALTER TYPE "playlist_status" ADD VALUE 'paused' BEFORE 'removed';`. No Postgres 17 isso roda dentro de uma transação, mas **o valor novo não pode ser usado na mesma transação**. Não escreva na migration nenhum `UPDATE` ou `DEFAULT` que use `'paused'`.

### 5.2 Tabelas novas

```ts
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Normalizado (`normalizeEmail`). Nulo em conta criada pelo Facebook (R26-1). */
    email: text("email"),
    emailVerifiedAt: ts("email_verified_at"),
    /** `scrypt$N$r$p$sal$hash` (ver 11.1). Nulo se a conta só entra por Google ou Facebook. */
    passwordHash: text("password_hash"),
    displayName: text("display_name").notNull().default(""),
    /** A língua dos e-mails: a da interface quando a conta foi criada; muda em Conta. */
    locale: text("locale").notNull().default("pt-BR"),
    failedLoginCount: integer("failed_login_count").notNull().default(0),
    lockedUntil: ts("locked_until"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("users_email_uq").on(t.email), // vários nulos são permitidos no Postgres
    check("users_display_name", sql`char_length(${t.displayName}) <= 60`),
  ],
);

export const authIdentities = pgTable(
  "auth_identities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    provider: authProvider("provider").notNull(),
    /** O `sub` do Google ou o `id` do Facebook. Nunca o e-mail. */
    providerUserId: text("provider_user_id").notNull(),
    /** O e-mail que o provedor mandou ao ligar (só para mostrar em Conta). */
    email: text("email"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("auth_identities_provider_uq").on(t.provider, t.providerUserId),
    uniqueIndex("auth_identities_user_provider_uq").on(t.userId, t.provider),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: ts("created_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    /** Desliza: `lastSeenAt + 30 dias`, nunca além de `createdAt + 365 dias` (R26-4). */
    expiresAt: ts("expires_at").notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const emailTokens = pgTable(
  "email_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    kind: emailTokenKind("kind").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("email_tokens_user_kind_idx").on(t.userId, t.kind)],
);

export const invites = pgTable(
  "invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    playlistId: uuid("playlist_id").notNull().references(() => playlists.id, { onDelete: "cascade" }),
    /** 24 caracteres base62 (`newToken()`), em texto (D11). */
    code: text("code").notNull().unique(),
    /** "Para quem", escrito por quem cria. Só o editor vê. */
    label: text("label").notNull().default(""),
    status: inviteStatus("status").notNull().default("pending"),
    claimedAt: ts("claimed_at"),
    claimedUserId: uuid("claimed_user_id").references(() => users.id, { onDelete: "set null" }),
    /** sha256 do token do aparelho que resgatou. */
    claimTokenHash: text("claim_token_hash").unique(),
    /** Modo presente: o ouvinte deste convite (o dia 1 dele), em qualquer aparelho (T131). */
    listenerId: uuid("listener_id").references(() => listeners.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("invites_playlist_idx").on(t.playlistId),
    index("invites_claimed_user_idx").on(t.claimedUserId),
    check("invites_label", sql`char_length(${t.label}) <= 60`),
  ],
);
```

A ordem das declarações importa para o TypeScript: `users` antes de `playlists` (que agora referencia `users`), e `invites` depois de `listeners`. Se der erro de referência circular, use a forma com função (`references(() => users.id)`), que já está acima.

### 5.3 Colunas novas em tabelas existentes

```ts
// playlists
ownerUserId: uuid("owner_user_id").references(() => users.id, { onDelete: "set null" }),
audience: playlistAudience("audience").notNull().default("link"),
// e um índice: index("playlists_owner_idx").on(t.ownerUserId)

// push_subscriptions
/** O convite pelo qual o aviso foi pedido; revogar ou reabrir o convite apaga o aviso (T131). */
inviteId: uuid("invite_id").references(() => invites.id, { onDelete: "cascade" }),
```

Tipos para exportar no fim do arquivo: `User`, `AuthIdentity`, `Session`, `EmailToken`, `Invite`.

### 5.4 Regras de integridade que o código garante

1. O e-mail é sempre gravado normalizado (`normalizeEmail`, 11.3). Nunca grave o e-mail como veio.
2. Uma conta sem `passwordHash` e sem nenhuma identidade não pode existir. Desligar o último método é recusado (409 `LOCKED`, `error.lastLoginMethod`). **Exceção desde a R-27:** a conta criada por e-mail que ainda não foi verificada e teve a senha apagada por um segundo cadastro com outra senha fica sem forma de entrar até a pessoa confirmar o e-mail (o link abre a sessão) e criar a senha, em "esqueci a senha" ou na Conta; o "esqueci a senha" funciona sem senha.
3. `invites.status = 'claimed'` implica `claimedAt` e `claimTokenHash` preenchidos. Reabrir zera os quatro campos de resgate (`claimedAt`, `claimedUserId`, `claimTokenHash`, `listenerId`).
4. Todo resgate roda numa transação com `SELECT ... FOR UPDATE` no convite (11.6). Dois cliques ao mesmo tempo: um ganha, o outro recebe `INVITE_USED`.
5. `playlists.status = 'paused'` só nasce de `published`. Publicar de novo leva a `published`. A moderação continua podendo levar qualquer status a `removed`. Restaurar da moderação leva a `published` (como hoje).

---

## 6. Variáveis de ambiente

Todas **opcionais**. Acrescente ao `schema` de `src/server/env.ts`, ao `.env.example` e à tabela de [02 · Variáveis](02-arquitetura.md#variáveis-de-ambiente).

| Variável | Exemplo | Para quê |
|---|---|---|
| `SMTP_URL` | `smtps://usuario:senha@smtp-relay.brevo.com:465` | Servidor de e-mail. Sem ele (e sem `SERENO_FAKE_MAIL`), **não há cadastro por e-mail e senha**. |
| `MAIL_FROM` | `Sereno <no-reply@seudominio.com>` | Remetente. Obrigatório junto com `SMTP_URL`. |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | `1234-abc.apps.googleusercontent.com`, `GOCSPX-…` | Entrar com Google. As duas juntas, ou nenhuma. |
| `AUTH_FACEBOOK_ID`, `AUTH_FACEBOOK_SECRET` | `123456789`, `abcdef…` | Entrar com Facebook. As duas juntas, ou nenhuma. |
| `CREATE_REQUIRES_ACCOUNT` | `1` | Só deixa criar playlist quem está logado (R26-10). Padrão `0`. |
| `SERENO_FAKE_MAIL` | `1` | **Só em dev e testes** (ignorada em produção, como `SERENO_FAKE_OEMBED`): grava cada e-mail como JSON em `.sereno-mail/` em vez de enviar. |
| `SERENO_FAKE_OAUTH` | `1` | **Só em dev e testes** (ignorada em produção): Google e Facebook viram um provedor falso local (11.5), para os testes não dependerem da internet. |

No `build()` de `env.ts`, acrescente:

```ts
fakeMail: raw.SERENO_FAKE_MAIL && !production,
fakeOauth: raw.SERENO_FAKE_OAUTH && !production,
```

E valide os pares com `superRefine` no `schema`: `SMTP_URL` sem `MAIL_FROM` (ou o contrário) é erro de inicialização, e o mesmo vale para `AUTH_GOOGLE_*` e `AUTH_FACEBOOK_*`. A mensagem do erro diz o nome da variável que falta, sem o valor.

Acrescente `.sereno-mail/` ao `.gitignore`.

### 6.1 Quais métodos estão ligados

Uma função só, usada por rotas, páginas e testes. Fica em `src/server/auth/config.ts`:

```ts
export type AuthMethods = { password: boolean; google: boolean; facebook: boolean; any: boolean };

export function authMethods(): AuthMethods {
  const e = env();
  const password = Boolean(e.SMTP_URL && e.MAIL_FROM) || e.fakeMail;
  const google = Boolean(e.AUTH_GOOGLE_ID && e.AUTH_GOOGLE_SECRET) || e.fakeOauth;
  const facebook = Boolean(e.AUTH_FACEBOOK_ID && e.AUTH_FACEBOOK_SECRET) || e.fakeOauth;
  return { password, google, facebook, any: password || google || facebook };
}
```

Uma rota de um método desligado responde **404** (`notFound()`), não 403: a instância simplesmente não tem aquilo.

---

## 7. Segurança

Leia junto com [07-seguranca-anti-spoiler.md](07-seguranca-anti-spoiler.md). As regras de lá continuam valendo; estas se somam.

### 7.1 Anti-spoiler e privacidade

1. **A `ListenerView` não muda.** O acesso de convidado é decidido **antes** de montar a view: sem acesso, a página nem chama `toListenerView`.
2. **Sem acesso a uma playlist só para convidados,** nenhuma superfície entrega nada dela: página, `GET /api/p/:slug`, bilhete, `.ics`, encarte, imagem OG, `generateMetadata`, push, resposta, denúncia. A lista completa, com o comportamento de cada uma, está em [8.6](#86-o-portão-do-ouvinte-playlist-só-para-convidados).
3. **O `<title>` e a OG** de uma playlist só para convidados são sempre genéricos ("Uma playlist no Sereno"), **mesmo para quem tem acesso**: o robô da prévia não leva cookie, e um link encaminhado não deve mostrar o título.
4. **Para o componente cliente do cabeçalho vai só `{ displayName }`.** Nunca o objeto `User`, o e-mail, o id ou a sessão.
5. **A página `/c/<código>`** mostra o título e o nome de quem criou (é o convite), mas **nada das faixas**. A OG dela é genérica.

### 7.2 Senhas, tokens e sessões

| Item | Regra |
|---|---|
| Hash de senha | `scrypt` (N = 2^15, r = 8, p = 1, 32 bytes, sal de 16 bytes) em `src/server/security/password.ts` (11.1). Comparação com `timingSafeEqual`. |
| E-mail que não existe no login | Roda `verifyPassword` contra um hash falso fixo, para o tempo de resposta não revelar se a conta existe. |
| Tokens (sessão, e-mail, aparelho, código do convite) | `newToken()` de `security/tokens.ts` (24 base62, de `crypto`). No banco, só `hashToken()` (sha256), **menos o código do convite (D11)**. |
| Validade | Verificação de e-mail: 24 h. Nova senha: 1 h. Uso único (`usedAt`). Pedir um novo invalida os anteriores do mesmo tipo. |
| Sessão nova | **Sempre um token novo** a cada login (sem fixação de sessão). Trocar ou redefinir a senha apaga **todas** as sessões da conta e abre uma nova só no aparelho atual. |
| Cookie `sereno_session` | `HttpOnly; SameSite=Lax; Path=/; Max-Age=34560000` (400 dias, o teto dos navegadores; quem decide o vencimento é o servidor), e `Secure` quando `publicUrl` é https (igual a `listenerCookie`). |
| Cookie `sereno_oauth` | `HttpOnly; SameSite=Lax; Path=/api/auth; Max-Age=600`. Guarda `state`, `verifier`, `provider`, `mode` e `next` (11.4). Apagado no retorno. |
| Cookie `sereno_i_<slug>` | O token do aparelho. `HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000`; `Secure` em https. |

### 7.3 Ataques e defesas

| Ataque | Defesa |
|---|---|
| Descobrir se um e-mail tem conta | Cadastro, reenvio e "esqueci a senha" respondem **sempre 202** com o mesmo corpo. O login responde o mesmo `INVALID_CREDENTIALS` para e-mail inexistente e senha errada, no mesmo tempo. |
| Força bruta de senha | Limite por IP em memória (10 por 15 min) **e** trava por conta no banco (R26-3), que vale entre instâncias da Vercel. A regra do firewall da Vercel (`POST /api/*`) cobre o resto. |
| Cadastrar o e-mail de outra pessoa antes dela | Conta não verificada não entra nem tem nada. Cadastrar de novo o mesmo e-mail ainda não verificado **não troca** a senha nem o nome e manda outro link; se a senha digitada não é a guardada, a guardada é **apagada** (R-27, decidida em 2026-11-07: o plano antes mandava substituir, o que deixava o caminho inverso aberto, e a opção "nunca trocar" pura deixaria o cadastro antecipado aberto). Quem confirma o e-mail define a senha em "esqueci a senha" ou na Conta. O Google com e-mail verificado assume a conta e apaga a senha (R26-2). |
| Redirecionamento aberto (`?next=https://mal.com`) | `safeNextPath` (11.3) em **todo** `next` que vem do cliente: login, cadastro, verificação, OAuth e convite. |
| CSRF | Toda rota que muda algo chama `rejectCrossSite(request)`. As rotas de conta também exigem `Content-Type: application/json` (o `readJson` já recusa outro tipo; confira). O cookie de sessão é `SameSite=Lax`. |
| CSRF de login no OAuth | O `state` aleatório no cookie é comparado com o da volta (`safeEqual`). Sem cookie, ou diferente: erro. |
| Roubo do código na volta do OAuth | PKCE (S256). O `verifier` nunca sai do servidor, só do cookie `HttpOnly`. |
| Robô de prévia gastando convite ou token de e-mail | D9 e D10: só o POST gasta. |
| Token em log ou no `Referer` | `next.config.ts`: acrescente `/c/`, `/verificar-email`, `/redefinir-senha` e `/api/auth/` ao `logging.incomingRequests.ignore`, e um bloco de `headers()` para `/c/:path*`, `/verificar-email`, `/redefinir-senha`, `/entrar`, `/criar-conta` e `/conta/:path*` com `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow` e `Cache-Control: private, no-store`. |
| Uuid de playlist adivinhado no editor | Sem a sessão do dono: 404, igual a um token errado (D12). |
| Convite de uma playlist usado em outra | O resgate devolve o `slug` da playlist do convite; o portão confere `invite.playlistId === playlist.id`. |
| `localStorage` adulterado | O cliente só manda ao servidor tokens no formato de `newToken()`, no máximo 200; o servidor compara por hash e ignora o resto. |

### 7.4 Checklist do M9 (acrescente ao de [07](07-seguranca-anti-spoiler.md#checklist-de-revisão-de-segurança-t55) na T132)

- [ ] Nenhuma rota de conta registra e-mail, senha ou token em `console.*`.
- [ ] `safeNextPath` em todo `next`.
- [ ] Cada superfície do ouvinte tem um teste "sem acesso, nada sai" para playlist só para convidados (12.3).
- [ ] O cabeçalho recebe só `{ displayName }`.
- [ ] Desligar o último método de entrada é recusado.
- [ ] `SERENO_FAKE_MAIL` e `SERENO_FAKE_OAUTH` não fazem nada com `NODE_ENV=production` (teste em `env.test.ts`).

---

## 8. Fluxos, passo a passo

### 8.1 Criar conta com e-mail e senha

1. `/criar-conta`: nome, e-mail, senha (com "mostrar senha"), e o link "Já tenho conta".
2. `POST /api/auth/signup` → **202**, sempre. Por dentro:
   - e-mail de conta **verificada** → manda o e-mail "Você já tem uma conta" (com o link de nova senha) e não muda nada;
   - e-mail de conta **não verificada** → **não troca** a senha nem o nome (R-27) e manda um link de verificação novo; se a senha digitada não é a guardada, apaga a guardada (ver 7.3);
   - e-mail novo → cria a conta (`emailVerifiedAt` nulo) e manda o link.
   - Mais de 3 e-mails do mesmo tipo para a mesma conta na última hora: não manda, e responde 202 do mesmo jeito.
3. A tela mostra "Enviamos um link para <e-mail>. Ele vale por 24 horas.", com o botão "Reenviar" (`POST /api/auth/resend`).
4. O e-mail leva a `/verificar-email?token=…`. A página mostra o botão **Confirmar meu e-mail** (D10).
5. `POST /api/auth/verify` → marca o token como usado, preenche `emailVerifiedAt`, **abre a sessão**, anexa os convites dos cookies deste aparelho (8.5) e devolve `{ next: "/conta" }`.

### 8.2 Entrar com e-mail e senha

1. `/entrar?next=/c/abc`: botões "Continuar com Google" e "Continuar com Facebook" (os que estiverem ligados), um separador "ou", e e-mail, senha, "Esqueci a senha" e "Criar conta".
2. `POST /api/auth/login`:
   - conta travada → 429 `ACCOUNT_LOCKED` com `Retry-After`;
   - senha errada ou conta inexistente → 401 `INVALID_CREDENTIALS` (soma 1 em `failedLoginCount`; ao chegar a 10, `lockedUntil = now + 15 min` e o contador zera);
   - senha certa e e-mail não verificado → 403 `EMAIL_UNVERIFIED` (a tela oferece "Reenviar o link");
   - certo → zera o contador, abre a sessão, anexa os convites dos cookies, `{ next }`.
3. O cliente navega para `next` (já validado pelo servidor).

### 8.3 Esqueci a senha

1. `/esqueci-senha` → `POST /api/auth/forgot` → 202 sempre. Se existir conta com o e-mail (com senha ou não), manda o link de 1 h.
2. `/redefinir-senha?token=…`: nova senha duas vezes e o botão **Salvar**.
3. `POST /api/auth/reset` → grava a senha, preenche `emailVerifiedAt` se estava nulo (o link prova o e-mail), zera a trava, **apaga todas as sessões**, abre uma nova, `{ next: "/conta" }`.

### 8.4 Google e Facebook

1. O botão é um link `GET /api/auth/google/start?mode=login&next=/conta`.
2. `start`: gera `state` e `verifier`, grava o cookie `sereno_oauth` e redireciona (302) ao provedor.
3. O provedor volta a `GET /api/auth/google/callback?code=…&state=…`.
4. `callback`: confere o `state`, troca o `code` pelo token (com o `verifier`), busca o perfil e aplica as regras abaixo. No fim, abre a sessão, anexa os convites dos cookies e redireciona a `next`. Em qualquer erro, redireciona a `/entrar?erro=<código>` (a página traduz o código).

**Regras da volta, em ordem (modo `login`):**

| # | Situação | O que fazer |
|---|---|---|
| 1 | Já existe identidade `(provider, providerUserId)` | Entra nessa conta. |
| 2 | Google com `email_verified = true`, e existe conta com o mesmo e-mail **verificado** | Liga a identidade a essa conta e entra (R26-2). |
| 3 | Google com `email_verified = true`, e existe conta com o mesmo e-mail **não verificado** | Liga, preenche `emailVerifiedAt`, **apaga `passwordHash`**, apaga os `email_tokens` dela e entra (R26-2). |
| 4 | Facebook, e existe conta com o mesmo e-mail | **Não liga** (R26-1). Redireciona a `/entrar?erro=email-em-uso&provedor=facebook`. |
| 5 | Nenhuma das anteriores | Cria a conta: Google com `email` e `emailVerifiedAt = now`; Facebook com `email = null`. `displayName` = o nome do perfil, cortado em 60. Cria a identidade e entra. |

**Modo `link`** (o botão "Ligar o Google" em Conta; exige sessão): se a identidade já é de **outra** conta → `/conta?erro=identidade-em-uso`; se já é desta, nada muda; senão, cria a identidade para a conta da sessão. Volta a `/conta`.

Os detalhes de cada provedor (endereços, parâmetros, campos) estão em 11.4.

### 8.5 Anexar à conta o que estava no aparelho

**Convites resgatados sem conta.** Sempre que uma sessão nasce (8.1, 8.2, 8.3 e 8.4), o servidor lê **todos** os cookies `sereno_i_*` do pedido (no máximo 50) e chama `attachClaims(userId, tokens)`:

```sql
UPDATE invites SET claimed_user_id = $user, updated_at = now()
WHERE claim_token_hash = ANY($hashes) AND claimed_user_id IS NULL AND status = 'claimed';
```

Além disso, a página `/conta` tem um componente cliente (`AttachLocal`) que, uma vez por sessão (marca no `sessionStorage`), lê `sereno-received` do `localStorage` e manda os tokens a `POST /api/me/claims`. É o mesmo `attachClaims`. Por que os dois caminhos:

- o cookie funciona sem JavaScript e chega já no login;
- o `localStorage` é o que a pessoa pediu, e cobre quando o cookie foi apagado e o `localStorage` não.

**Limitação a explicar na tela:** no iPhone, o Safari apaga o `localStorage` de um site depois de 7 dias sem visita. O cookie `HttpOnly` gravado pelo servidor não sofre esse corte. Por isso o cookie é o registro principal, e a tela do convite sugere criar conta.

Um convite já ligado a **outra** conta nunca muda de dono por aqui.

**Playlists criadas sem conta.** Na `/conta`, se o `localStorage` tem `sereno-mine` (a lista atual "Minhas playlists neste aparelho", com os links de edição), aparece o cartão "Trazer N playlists deste aparelho para a sua conta" → `POST /api/me/playlists/attach { editTokens }`. Só ganha dono quem ainda não tem (`owner_user_id IS NULL`). Também no editor aberto pelo link de edição, logado: o botão **Guardar na minha conta** (`POST /api/edit/:token/attach`).

### 8.6 O portão do ouvinte (playlist só para convidados)

A função `listenerAccess` (11.7) decide. Quem tem acesso:

- a conta logada que resgatou um convite desta playlist (`claimedUserId`), em qualquer aparelho;
- o aparelho que tem o cookie `sereno_i_<slug>` de um convite resgatado desta playlist.

Em todos os casos, o convite precisa estar `claimed` (revogado não vale).

| Superfície | Sem acesso, numa playlist só para convidados |
|---|---|
| `/p/<slug>` (página) | `MessageScreen` com "Esta playlist é só para convidados", um texto curto e, se houver métodos de entrada, o botão **Entrar** (`/entrar?next=/p/<slug>`). Se quem olha é o dono logado, mais o botão **Pré-visualizar** (R26-12). **Nada** da playlist: nem título, nem nome de quem criou, nem tema. |
| `generateMetadata` de `/p/<slug>` | Título genérico e `robots: noindex` (sempre, com ou sem acesso; 7.1, item 3). |
| `opengraph-image` | A imagem genérica (sempre, com ou sem acesso). |
| `GET /api/p/:slug` | 403 `ACCESS_REQUIRED`. |
| `GET /api/p/:slug/tracks/:position/note` | 403 `ACCESS_REQUIRED`. |
| `POST /api/p/:slug/start` | 403 `ACCESS_REQUIRED`. |
| `GET /p/:slug/calendario.ics` | 404. |
| `GET /p/:slug/feed.xml` | 404 **sempre** (D15). |
| `/p/<slug>/encarte` | A mesma `MessageScreen` da página. |
| `POST /api/p/:slug/push` e `DELETE` | 403 `ACCESS_REQUIRED`. |
| `POST /api/p/:slug/tracks/:position/reply` | 403 `ACCESS_REQUIRED`. |
| `POST /api/reports` | 403 `ACCESS_REQUIRED` (sem acesso, não há o que denunciar). |

A ordem é sempre esta: **carregar a playlist → tratar rascunho, removida e pausada → portão → montar a view.** Uma playlist pausada **e** só para convidados, sem acesso, mostra o portão (não diz "pausada" a quem não é convidado).

Playlist com audiência `link`: tudo como hoje. `listenerAccess` ainda procura o convite, se houver, para o modo presente seguir a conta (T131).

### 8.7 Convidar (quem cria)

1. No editor, a seção nova **Quem pode ouvir** (logo depois de "Calendário"):
   - opção **Quem tiver o link** (padrão) e opção **Só quem eu convidar**;
   - escolher "Só quem eu convidar" → `PATCH /api/edit/:key { audience: "invite" }`. Se já está publicada, um aviso antes: "Quem já tem o link e não tem convite deixa de conseguir abrir."
2. Com "Só quem eu convidar", aparece **Convites**:
   - um campo "Para quem (um nome por linha)" e o botão **Gerar convites**. Linhas em branco são ignoradas. Com o campo vazio, um número (1 a 50) e o botão **Gerar N convites sem nome**;
   - `POST /api/edit/:key/invites { labels }` ou `{ count }`;
   - a lista de convites: rótulo (editável), estado ("Ainda não aberto", "Aberto em 3/12 às 14:20", "Aberto por Ana Souza em 3/12", "Revogado"), e os botões **Copiar link**, **Enviar** (o menu de compartilhar do aparelho, como o "Enviar para mim" atual), **Revogar** e, para um aberto, **Reabrir** (R26-9).
3. Na lista do editor, o link é `${publicUrl}/c/<código>`. Um aviso fixo acima da lista: "Cada link abre para uma pessoa só. Não abra os links você mesmo: use Pré-visualizar."
4. Rascunho também pode gerar convites, mas o convite só abre depois de publicar (antes disso, `/c/<código>` diz "Esta playlist ainda não foi publicada").

### 8.8 Abrir o convite (quem recebe)

`GET /c/<código>` (página, sem gastar nada):

| Estado | O que a página mostra |
|---|---|
| Código fora do formato, inexistente, revogado, ou playlist apagada ou removida | "Este convite não vale mais." Sem nada da playlist. |
| Playlist em rascunho | "Esta playlist ainda não foi publicada. Tente de novo mais tarde." |
| `pending` | "**<Nome de quem criou ou 'Alguém'>** te enviou uma playlist: **<título>**." / "Este link abre para uma pessoa só: ao tocar em Abrir, ele fica ligado a você." / Logado: "Você está como <nome>. Quem te enviou vai ver que você abriu." e o botão **Abrir**. / Sem sessão e com métodos de entrada: os botões **Abrir neste aparelho** e **Entrar e abrir** (`/entrar?next=/c/<código>`), e a frase "Com uma conta, você ouve em qualquer aparelho." / Num navegador embutido (WhatsApp, Instagram), o `InAppNotice` que já existe, **antes** dos botões: abrir no navegador do celular primeiro. |
| `claimed` por esta conta ou por este aparelho | Redireciona (no servidor) a `/p/<slug>`. |
| `claimed` por outra pessoa | "Este convite já foi aberto." / "Se foi você, em outro navegador ou aparelho, entre com a conta que usou, ou peça a quem te enviou para reabrir o convite." / O botão **Entrar** (se houver métodos de entrada). |

O botão **Abrir** chama `POST /api/c/<código>/claim`. A resposta tem `{ slug, claimToken | null }` e o `Set-Cookie` de `sereno_i_<slug>` quando há token novo. O cliente grava `{ slug, title, claimToken, claimedAt }` em `sereno-received` (11.8) e navega a `/p/<slug>`. **Quem já tem acesso à playlist por outro convite** (a conta ou um cookie, de um convite resgatado e não revogado) recebe `claimToken: null` e **não gasta** o convite novo, que segue pendente (D-028, decidida em 2026-11-07, T137). O efeito colateral: duas pessoas que dividem o mesmo aparelho ficam as duas dentro com um convite só. **No modo presente** (D-029, T138), o convite que se gasta herda o ouvinte do cookie `sereno_l_<slug>` do aparelho (só se for de um ouvinte desta playlist, o convite ainda não tiver ouvinte e nenhum outro convite o usar): quem começou antes de a playlist virar só para convidados continua no mesmo dia em outro aparelho. Só o `POST` faz isso, nunca a página (um GET não grava nada).

### 8.9 Pausar e publicar de novo

- No editor de uma publicada: **Despublicar** (na seção "Mais opções"). Uma confirmação dentro da página (não use `confirm()`): "A playlist fica pausada: quem abrir o link vê que ela está pausada, e os avisos param. Você pode publicar de novo quando quiser, no mesmo endereço." → `POST /api/edit/:key/unpublish`.
- Pausada: o selo "Pausada" no topo do editor e, na barra de baixo, **Publicar de novo** no lugar de "Publicar" (`POST /api/edit/:key/publish`, que agora aceita `paused`).
- Para o ouvinte (com acesso, se for só para convidados): `MessageScreen` "Esta playlist está pausada por quem criou." Nada da playlist além do título. `.ics`, feed, nota, start, push e reply de uma pausada: 404 (igual a rascunho).
- O aviso diário e a fila (`notifyReleases`, `wake`) só olham `published` (`repos/push.ts` já filtra assim: confira). Ao publicar de novo, chame `wakeAfterChange()`.

---

## 9. API

Convenções de [05-api.md](05-api.md#convenções): JSON, Zod, `handle()`, `rejectCrossSite` em tudo o que muda algo, `Cache-Control: private, no-store`, erro no formato de sempre, mensagens pelas chaves `error.*`.

### 9.1 Códigos de erro novos

| `code` | HTTP | Chave `error.*` | Quando |
|---|---|---|---|
| `UNAUTHENTICATED` | 401 | `error.unauthenticated` | Rota de `/api/me/*` sem sessão válida |
| `INVALID_CREDENTIALS` | 401 | `error.invalidCredentials` | E-mail ou senha errados (sem distinguir) |
| `EMAIL_UNVERIFIED` | 403 | `error.emailUnverified` | Senha certa, e-mail não verificado |
| `ACCOUNT_LOCKED` | 429 | `error.accountLocked` | Trava por senhas erradas (`Retry-After`) |
| `TOKEN_INVALID` | 400 | `error.tokenInvalid` | Token de e-mail vencido, usado ou inexistente |
| `ACCESS_REQUIRED` | 403 | `error.accessRequired` | Playlist só para convidados, sem acesso |
| `INVITE_USED` | 409 | `error.inviteUsed` | Convite já resgatado por outra pessoa |
| `ACCOUNT_REQUIRED` | 403 | `error.accountRequired` | `CREATE_REQUIRES_ACCOUNT=1` e sem sessão |

Mais as chaves de `LOCKED` (409) novas: `error.lastLoginMethod`, `error.inviteLimit`, `error.notPublished` e `error.cannotUnpublish`.

### 9.2 Conta e autenticação

Cada rota de `/api/auth/*` começa com `if (!authMethods().<método>) throw notFound();`.

| Rota | Entrada (Zod) | Saída | Limite por IP |
|---|---|---|---|
| `POST /api/auth/signup` | `{ email: string ≤254, password: string 8..128, displayName: string 1..60 (trim), next?: string }` | 202 `{ ok: true }` | 5/h |
| `POST /api/auth/resend` | `{ email }` | 202 `{ ok: true }` | 5/h |
| `POST /api/auth/verify` | `{ token: string }` | 200 `{ next }` + `Set-Cookie` de sessão | 20/h |
| `POST /api/auth/login` | `{ email, password: string 1..128, next?: string }` | 200 `{ next }` + `Set-Cookie` | 10 por 15 min |
| `POST /api/auth/forgot` | `{ email }` | 202 `{ ok: true }` | 5/h |
| `POST /api/auth/reset` | `{ token, password: 8..128 }` | 200 `{ next: "/conta" }` + `Set-Cookie` | 20/h |
| `POST /api/auth/logout` | — | 204 + cookie apagado (`Max-Age=0`) | — |
| `GET /api/auth/:provider/start` | query `mode=login\|link`, `next?` | 302 ao provedor + cookie `sereno_oauth` | 30/h |
| `GET /api/auth/:provider/callback` | query `code`, `state` (ou `error`) | 302 a `next` ou a `/entrar?erro=…` | — |
| `GET /api/auth/fake/authorize` | **Só com `fakeOauth`**; senão 404. Ver 11.5 | página HTML mínima | — |

`:provider` é `google` ou `facebook`; outro valor → 404. O `next` do signup vai junto no link de verificação (`/verificar-email?token=…&next=…`), sempre passando por `safeNextPath`.

| Rota | Entrada | Saída |
|---|---|---|
| `GET /api/me` | — | `AccountView` (abaixo) |
| `PATCH /api/me` | `{ displayName?: 1..60, locale?: "pt-BR"\|"es"\|"en" }` `.strict()` | `AccountView` |
| `POST /api/me/password` | `{ currentPassword?: string, newPassword: 8..128 }`. `currentPassword` obrigatório se a conta já tem senha | `AccountView` + nova sessão (as outras caem) |
| `POST /api/me/email` | `{ email }`. Só para conta **sem e-mail** (a do Facebook): grava como não verificado e manda o link | 202 |
| `DELETE /api/me/identities/:provider` | — | `AccountView`; 409 `error.lastLoginMethod` se for o último método |
| `POST /api/me/logout-all` | — | 204; apaga todas as sessões, inclusive a atual |
| `DELETE /api/me` | `{ confirm: string, deletePlaylists: boolean }`. `confirm` é o e-mail da conta, ou o nome se não houver e-mail | 204 + cookie apagado |
| `POST /api/me/claims` | `{ tokens: string[] ≤200 }` (cada um no formato de `newToken`) | `{ attached: number }` |
| `POST /api/me/playlists/attach` | `{ editTokens: string[] ≤100 }` | `{ attached: number }` |
| `GET /api/me/playlists` | — | `{ owned: OwnedItem[], received: ReceivedItem[] }` |

Toda rota de `/api/me/*` sem sessão → 401 `UNAUTHENTICATED`.

```ts
// src/server/views/account.ts
export type AccountView = {
  displayName: string;
  email: string | null;
  emailVerified: boolean;
  locale: "pt-BR" | "es" | "en";
  hasPassword: boolean;
  identities: Array<{ provider: "google" | "facebook"; email: string | null }>;
  /** Para a tela saber quais botões "Ligar" mostrar. */
  available: { password: boolean; google: boolean; facebook: boolean };
};

export type OwnedItem = {
  id: string;                 // uuid da playlist: o editor abre em /e/<id>
  title: string;              // "" num rascunho sem título
  status: "draft" | "published" | "paused" | "removed";
  audience: "link" | "invite";
  publicUrl: string | null;   // só publicada ou pausada
  trackCount: number;
  updatedAt: string;
};

export type ReceivedItem = {
  slug: string;
  title: string;
  creatorName: string | null;
  status: "published" | "paused";
  claimedAt: string;
};
```

`ReceivedItem` **não leva nada das faixas.** Só entram convites `claimed` desta conta, de playlists `published` ou `paused`.

### 9.3 Editor: a chave de edição

Todas as rotas de `src/app/api/edit/[token]/**` passam a resolver o segmento com `editorKeyFrom(segment, request.headers)` (11.9), e as funções exportadas dos serviços do editor (`editor.ts`, `export.ts`, `preview.ts`, `import.ts` na parte de duplicar) trocam o parâmetro `token: string` por `key: EditorKey`. **O nome da pasta `[token]` não muda.** As páginas `/e/[token]` e `/e/[token]/previa` fazem o mesmo com `editorKeyFromCookies(segment)`.

Rotas novas do editor:

| Rota | Entrada | Saída | Regras |
|---|---|---|---|
| `POST /api/edit/:key/unpublish` | — | `EditorView` | Só de `published`; outro status → 409 `error.cannotUnpublish`. Grava `status = "paused"`. |
| `POST /api/edit/:key/publish` | — | `EditorView` | Como hoje, e agora também de `paused` → `published`, **mantendo** `slug` e `publishedAt`. Depois, `wakeAfterChange()`. |
| `POST /api/edit/:key/attach` | — | `EditorView` | Exige sessão (401) e chave do tipo token. Grava o dono se ainda não houver; se já for de outra conta, 409 `LOCKED`. |
| `POST /api/edit/:key/invites` | `{ labels: string[] 1..50 (cada um ≤60, trim, vazios fora) }` **ou** `{ count: 1..50 }` | 201 `EditorView` | Total da playlist acima de 200 → 409 `LIMIT` `error.inviteLimit`. Removida → 410. |
| `PATCH /api/edit/:key/invites/:inviteId` | `{ label: string ≤60 }` | `EditorView` | O convite precisa ser desta playlist (senão 404). |
| `POST /api/edit/:key/invites/:inviteId/revoke` | — | `EditorView` | `status = "revoked"`; apaga os avisos push do convite. |
| `POST /api/edit/:key/invites/:inviteId/reopen` | — | `EditorView` | Só de `claimed`. Volta a `pending`, zera os campos de resgate e apaga os avisos push do convite (R26-9). |

`PATCH /api/edit/:key` ganha `audience: z.enum(["link", "invite"])`. Não é campo de calendário e não trava.

`POST /api/playlists`, importar e duplicar: com sessão, gravam `ownerUserId` = a conta. Com `CREATE_REQUIRES_ACCOUNT=1` e sem sessão → 403 `ACCOUNT_REQUIRED`. A resposta continua devolvendo o token de edição (quem tem conta também recebe o link, que é o plano B).

`EditorView` ganha:

```ts
playlist: {
  // ...tudo o que já existe, e:
  status: "draft" | "published" | "paused" | "removed";
  audience: "link" | "invite";
};
access: {
  /** Como este editor foi aberto. */
  via: "token" | "owner";
  /** A playlist tem dono e é a conta desta sessão. */
  owned: boolean;
  /** Há sessão, a playlist não tem dono e o editor foi aberto pelo token: mostra "Guardar na minha conta". */
  canAttach: boolean;
};
invites: {
  max: number; // 200
  items: Array<{
    id: string;
    label: string;
    url: string;                       // `${publicUrl}/c/${code}`
    status: "pending" | "claimed" | "revoked";
    claimedAt: string | null;
    claimedBy: { kind: "account"; displayName: string } | { kind: "device" } | null;
  }>;
};
```

`publicUrl` passa a existir também em `paused`.

### 9.4 Convite (quem recebe)

| Rota | Entrada | Saída | Limite por IP |
|---|---|---|---|
| `POST /api/c/:code/claim` | — | 200 `{ slug, claimToken: string \| null }` + `Set-Cookie: sereno_i_<slug>` quando há token novo; 409 `INVITE_USED`; 404 (inexistente, revogado, playlist apagada ou removida); 409 `LOCKED` `error.notPublished` (rascunho) | 30/h |

`:code` fora do formato de `newToken()` → 404 sem ir ao banco.

### 9.5 Ouvinte

As rotas de `src/app/api/p/[slug]/**` e as páginas de `src/app/p/[slug]/**` passam pelo portão (8.6). A leitura do pedido ganha dois valores: o token de sessão (`readSessionToken(headers)`) e o token do aparelho (`readClaimToken(headers, slug)`), os dois em `src/server/http/respond.ts`, no mesmo estilo de `readListenerToken`.

`ListenerPageResult` ganha `{ kind: "invite-only"; ownerPreviewKey: string | null }` e `{ kind: "paused"; title: string }`. O `ownerPreviewKey` é o uuid da playlist só quando quem olha é o dono logado (R26-12); caso contrário, `null`.

---

## 10. Telas

**Não há mockup para as telas novas.** Monte-as só com as classes que já existem em `src/styles/` (cartões, campos, botões, `MessageScreen`, seções recolhíveis do editor). Não crie CSS novo além de ajustes pequenos em `src/styles/components.css`. Cada texto passa por `t()`, nas três línguas.

| Rota | Arquivo | Tipo | Conteúdo |
|---|---|---|---|
| `/entrar` | `src/app/entrar/page.tsx` + `src/components/account/LoginForm.tsx` | RSC + cliente | 8.2. Mostra `?erro=` traduzido. Já logado → redireciona a `next`. |
| `/criar-conta` | `src/app/criar-conta/page.tsx` + `SignupForm.tsx` | RSC + cliente | 8.1. Sem o método de senha → 404. |
| `/verificar-email` | `src/app/verificar-email/page.tsx` + `VerifyButton.tsx` | RSC + cliente | O botão Confirmar (D10). |
| `/esqueci-senha` | `src/app/esqueci-senha/page.tsx` + `ForgotForm.tsx` | RSC + cliente | 8.3. |
| `/redefinir-senha` | `src/app/redefinir-senha/page.tsx` + `ResetForm.tsx` | RSC + cliente | 8.3. |
| `/conta` | `src/app/conta/page.tsx` + `src/components/account/AccountScreen.tsx` | RSC + cliente | Sem sessão → redireciona a `/entrar?next=/conta`. Três seções: **Minhas playlists** (rascunhos, publicadas, pausadas, com o selo do status e o link "Editar" para `/e/<id>`; o botão "Nova playlist"; o cartão "Trazer do aparelho"), **Recebidas** (título, de quem, "Abrir"), **Conta** (nome, e-mail, métodos ligados com Ligar e Desligar, senha, sair, sair de todos os aparelhos, apagar a conta). |
| `/c/[code]` | `src/app/c/[code]/page.tsx` + `src/components/invite/ClaimScreen.tsx` | RSC + cliente | 8.8. |

**Cabeçalho.** `AppHeader` ganha a prop `account?: { displayName: string } | null` e `authEnabled?: boolean`:

- com `account`: um link "Conta" (o nome, cortado em 20 caracteres) para `/conta`;
- sem `account` e com `authEnabled`: um link "Entrar" (`/entrar?next=<caminho atual>`);
- com `authEnabled` falso: nada (como hoje).

Quem renderiza o `AppHeader` (a página inicial, `/nova`, o editor, a prévia, a página do ouvinte, o encarte, `MessageScreen`, a privacidade e a moderação) passa essas duas props, lidas no servidor por `currentAccount()` (11.10). **Na moderação, não passe** (`/admin` fica como está).

**Página inicial.** Logado: "Minhas playlists" lê da conta (o link "Ver todas" vai a `/conta`), e o bloco atual do `localStorage` vira "Neste aparelho", só se houver algo que a conta ainda não tem. Sem conta, nada muda, além de uma lista "Recebidas neste aparelho" (de `sereno-received`), se houver.

**Editor.** A seção **Quem pode ouvir** (8.7); **Despublicar** e **Publicar de novo** (8.9); o botão **Guardar na minha conta** quando `access.canAttach`; o painel de compartilhar sem o "link de edição" quando `access.via === "owner"`, com o texto "Esta playlist está na sua conta. Para editar, entre em Conta."; e o `editor-state.ts` **não grava** em `sereno-mine` quando a chave não é um token (`!EDIT_TOKEN_SHAPE.test(key)`).

**Privacidade (`/privacidade`).** As seções novas: conta (o que se guarda: nome, e-mail, hash da senha, ids do Google e do Facebook, sessões sem IP), convites (o rótulo que quem cria escreve pode ser um nome de outra pessoa; quem cria vê quem abriu, R26-7), e **"Como apagar seus dados"** com a âncora `#apagar` (o Facebook exige esse endereço; T122).

---

## 11. Código de referência

Copie e adapte. Os nomes de função são os que as tarefas e os testes usam.

### 11.1 Senha: `src/server/security/password.ts`

```ts
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const N = 2 ** 15;
const R = 8;
const P = 1;
const KEY_LEN = 32;
const SALT_LEN = 16;
// 128 * N * r = 32 MiB; o teto padrão do Node é exatamente 32 MiB e recusa. Folga para 64 MiB.
const MAXMEM = 64 * 1024 * 1024;

function derive(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, KEY_LEN, { N: n, r, p, maxmem: MAXMEM }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

/** `scrypt$N$r$p$<sal base64url>$<hash base64url>` */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LEN);
  const key = await derive(password, salt, N, R, P);
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, n, r, p, saltB64, keyB64] = parts as [string, string, string, string, string, string];
  const expected = Buffer.from(keyB64, "base64url");
  if (expected.length !== KEY_LEN) return false;
  const key = await derive(password, Buffer.from(saltB64, "base64url"), Number(n), Number(r), Number(p));
  return timingSafeEqual(key, expected);
}

let dummy: Promise<string> | undefined;
/** Para o login de um e-mail que não existe gastar o mesmo tempo que um que existe. */
export async function burnPasswordTime(password: string): Promise<void> {
  dummy ??= hashPassword("sereno-dummy-password");
  await verifyPassword(password, await dummy);
}
```

Testes (`password.test.ts`): ida e volta; senha errada dá `false`; dois hashes da mesma senha são diferentes; formato quebrado dá `false` sem lançar; `NFKC` (a "é" composta e a decomposta valem a mesma senha). **Não** teste o tempo.

### 11.2 Sessão: `src/server/auth/sessions.ts`

```ts
const DAY_MS = 86_400_000;
const IDLE_DAYS = 30;
const MAX_DAYS = 365;
export const SESSION_COOKIE = "sereno_session";
const TOKEN_SHAPE = /^[0-9a-zA-Z]{24}$/;

export async function createSession(x: Executor, userId: string, now: Date): Promise<string> {
  const token = newToken();
  await sessionsRepo.insert(x, {
    userId,
    tokenHash: hashToken(token),
    createdAt: now,
    lastSeenAt: now,
    expiresAt: new Date(now.getTime() + IDLE_DAYS * DAY_MS),
  });
  return token;
}

/** A conta da sessão, ou `null`. Renova o vencimento no máximo uma vez por dia (pouca escrita no banco). */
export async function resolveSession(x: Executor, token: string | undefined, now: Date) {
  if (!token || !TOKEN_SHAPE.test(token)) return null;
  const found = await sessionsRepo.findWithUser(x, hashToken(token)); // { session, user } | undefined
  if (!found) return null;
  const { session, user } = found;
  const hardLimit = session.createdAt.getTime() + MAX_DAYS * DAY_MS;
  if (session.expiresAt <= now || now.getTime() >= hardLimit) {
    await sessionsRepo.remove(x, session.id);
    return null;
  }
  if (now.getTime() - session.lastSeenAt.getTime() > DAY_MS) {
    const expires = Math.min(now.getTime() + IDLE_DAYS * DAY_MS, hardLimit);
    await sessionsRepo.touch(x, session.id, now, new Date(expires));
  }
  return { session, user };
}

export function sessionCookie(token: string): string {
  const secure = env().publicUrl.startsWith("https");
  return `${SESSION_COOKIE}=${token}; Path=/; Max-Age=34560000; HttpOnly; SameSite=Lax` + (secure ? "; Secure" : "");
}

export function clearSessionCookie(): string {
  const secure = env().publicUrl.startsWith("https");
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax` + (secure ? "; Secure" : "");
}
```

Uma rota que abre sessão responde com `json(body, { headers: { "Set-Cookie": sessionCookie(token) } })`. Confira se o `json()` de `respond.ts` aceita `headers` no `init`; se não aceitar, estenda-o (é o mesmo arquivo).

### 11.3 Funções puras: `src/core/auth.ts`

```ts
export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 128;
export const MAX_EMAIL = 254;
export const MAX_DISPLAY_NAME = 60;
export const MAX_INVITE_LABEL = 60;
export const MAX_INVITES_PER_PLAYLIST = 200;
export const MAX_INVITES_PER_REQUEST = 50;

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** `null` se não tem a forma de um e-mail. */
export function normalizeEmail(raw: string): string | null {
  const email = raw.normalize("NFC").trim().toLowerCase();
  if (email.length === 0 || email.length > MAX_EMAIL || !EMAIL_SHAPE.test(email)) return null;
  return email;
}

/** Só um caminho deste site. Qualquer outra coisa vira `fallback`. */
export function safeNextPath(raw: unknown, fallback = "/conta"): string {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 300) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  // Controles e barra invertida: alguns navegadores tratam "\" como "/".
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) return fallback;
  return raw;
}

export function passwordProblem(password: string): "short" | "long" | null {
  if (password.length < MIN_PASSWORD) return "short";
  if (password.length > MAX_PASSWORD) return "long";
  return null;
}
```

Testes (`auth.test.ts`), no mínimo: `"/p/x"` passa; `"//mal.com"`, `"/\\mal.com"`, `"https://mal.com"`, `"javascript:alert(1)"`, `"/a\nb"`, `""` e `null` caem no `fallback`; `" Ana@Exemplo.COM "` vira `"ana@exemplo.com"`; `"ana@exemplo"` dá `null`.

### 11.4 OAuth: `src/server/auth/oauth.ts` e os provedores

```ts
import { createHash, randomBytes } from "node:crypto";

export type OAuthProfile = {
  providerUserId: string;
  email: string | null;          // já normalizado, ou null
  emailVerified: boolean;        // Facebook: sempre false (R26-1)
  name: string;
};

export type Provider = {
  id: "google" | "facebook";
  authorizeUrl(input: { state: string; challenge: string; redirectUri: string }): string;
  exchange(input: { code: string; verifier: string; redirectUri: string }): Promise<string>; // access token
  profile(accessToken: string): Promise<OAuthProfile>;
};

export function newPkce() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge, state: randomBytes(16).toString("base64url") };
}

export const redirectUri = (provider: Provider["id"]) => `${env().publicUrl}/api/auth/${provider}/callback`;

/** Cookie da ida e volta: base64url de um JSON. Não é segredo de longo prazo, mas é HttpOnly. */
export type OAuthCookie = { state: string; verifier: string; provider: Provider["id"]; mode: "login" | "link"; next: string };
```

Toda chamada de rede usa `fetch(url, { signal: AbortSignal.timeout(8000), redirect: "error" })`. Resposta não-2xx ou JSON sem os campos esperados → `throw new OAuthError("provider")`. Valide as respostas com Zod.

**Google** (`src/server/auth/providers/google.ts`):

| Passo | Detalhe |
|---|---|
| Autorizar | `https://accounts.google.com/o/oauth2/v2/auth` com `response_type=code`, `client_id`, `redirect_uri`, `scope=openid email profile`, `state`, `code_challenge`, `code_challenge_method=S256` e `prompt=select_account` |
| Trocar | `POST https://oauth2.googleapis.com/token`, corpo `application/x-www-form-urlencoded`: `grant_type=authorization_code`, `code`, `client_id`, `client_secret`, `redirect_uri`, `code_verifier`. Lê `access_token` |
| Perfil | `GET https://openidconnect.googleapis.com/v1/userinfo` com `Authorization: Bearer <access_token>`. Campos: `sub` (→ `providerUserId`), `email`, `email_verified` (booleano), `name` |

**Facebook** (`src/server/auth/providers/facebook.ts`). A versão da Graph API fica numa constante `FACEBOOK_GRAPH_VERSION`. Antes de implementar, confira a versão atual em <https://developers.facebook.com/docs/graph-api/changelog> e escreva-a no comentário da constante.

| Passo | Detalhe |
|---|---|
| Autorizar | `https://www.facebook.com/<versão>/dialog/oauth` com `client_id`, `redirect_uri`, `state`, `response_type=code`, `scope=email,public_profile`, `code_challenge` e `code_challenge_method=S256` |
| Trocar | `GET https://graph.facebook.com/<versão>/oauth/access_token?client_id=…&client_secret=…&redirect_uri=…&code=…&code_verifier=…`. Lê `access_token` |
| Perfil | `GET https://graph.facebook.com/<versão>/me?fields=id,name,email`, com o token no cabeçalho `Authorization: Bearer`. `email` pode não vir. `emailVerified` é sempre `false` |

**Rota `start`** (`src/app/api/auth/[provider]/start/route.ts`): resolve o provedor (desligado ou desconhecido → 404); `mode=link` sem sessão → 302 a `/entrar`; gera `newPkce()`; grava `sereno_oauth` com `{ state, verifier, provider, mode, next: safeNextPath(next) }`; 302 a `authorizeUrl(...)`.

**Rota `callback`**: lê e apaga `sereno_oauth`; se `?error=` (a pessoa cancelou) → `/entrar?erro=cancelado`; confere `cookie.provider === :provider` e `safeEqual(cookie.state, query.state)`; `exchange` → `profile` → `signInWithProfile` (as regras de 8.4, num serviço `src/server/services/accounts.ts`, dentro de `db.transaction`) → `createSession` → `attachClaims` → 302 a `cookie.next` com o `Set-Cookie` da sessão e o que apaga `sereno_oauth`. Num redirect com cookie, use `new Response(null, { status: 302, headers })` com `headers.append("Set-Cookie", …)` duas vezes (não use `Headers` com objeto literal, que perde o segundo cookie).

### 11.5 O provedor falso (só dev e testes)

Com `env().fakeOauth`, `providerFor(id)` devolve um provedor falso com o mesmo `id`:

- `authorizeUrl` → `${publicUrl}/api/auth/fake/authorize?provider=<id>&state=…`;
- a rota `GET /api/auth/fake/authorize` (404 sem `fakeOauth`) devolve um HTML mínimo com um formulário `GET` para `/api/auth/fake/approve`, com os campos `provider` e `state` (ocultos), `sub`, `email`, `name` e a caixa `verified`;
- a rota `GET /api/auth/fake/approve` (404 sem `fakeOauth`) monta `code = base64url(JSON.stringify({ sub, email, verified, name }))` e redireciona (302) a `${publicUrl}/api/auth/<provider>/callback?code=…&state=…`. Ela **não** aceita um `redirect_uri` vindo do pedido (seria um redirecionamento aberto);
- nos testes E2E, o Playwright preenche esse formulário como uma pessoa faria;
- `exchange` devolve o próprio `code` como "token"; `profile` decodifica o JSON.

Assim o E2E testa todas as regras de 8.4 sem internet. O Facebook falso sempre devolve `emailVerified: false`, como o de verdade.

### 11.6 Resgate do convite: `src/server/services/invites.ts`

```ts
export type ClaimResult =
  | { kind: "ok"; slug: string; claimToken: string | null }
  | { kind: "used" }
  | { kind: "not-published" }
  | { kind: "not-found" };

const CODE_SHAPE = /^[0-9a-zA-Z]{24}$/;

export async function claimInvite(
  code: string,
  who: { userId: string | null; claimTokens: string[] },
  now: Date,
): Promise<ClaimResult> {
  if (!CODE_SHAPE.test(code)) return { kind: "not-found" };
  return db.transaction(async (tx) => {
    const invite = await invitesRepo.lockByCode(tx, code); // SELECT ... FOR UPDATE
    if (!invite || invite.status === "revoked") return { kind: "not-found" };
    const playlist = await playlistsRepo.findById(tx, invite.playlistId);
    if (!playlist || playlist.status === "removed") return { kind: "not-found" };
    if (playlist.status === "draft") return { kind: "not-published" };

    if (invite.status === "claimed") {
      const hashes = who.claimTokens.map(hashToken);
      const mine =
        (who.userId !== null && invite.claimedUserId === who.userId) ||
        (invite.claimTokenHash !== null && hashes.some((h) => safeEqual(h, invite.claimTokenHash!)));
      return mine ? { kind: "ok", slug: playlist.slug, claimToken: null } : { kind: "used" };
    }

    const claimToken = newToken();
    await invitesRepo.update(tx, invite.id, {
      status: "claimed",
      claimedAt: now,
      claimedUserId: who.userId,
      claimTokenHash: hashToken(claimToken),
      updatedAt: now,
    });
    return { kind: "ok", slug: playlist.slug, claimToken };
  });
}
```

A rota lê `who.claimTokens` de **todos** os cookies `sereno_i_*` do pedido (helper `readAllClaimTokens(headers)` em `respond.ts`, no máximo 50 valores, cada um no formato de `newToken`).

Teste de concorrência (`invites.int.test.ts`): duas chamadas `claimInvite` em paralelo (`Promise.all`), sem cookie e sem conta → exatamente um `ok` com token e um `used`.

### 11.7 O portão: `src/server/services/access.ts`

```ts
export type ListenerWho = { userId: string | null; claimToken: string | null };
export type Access = { ok: true; invite: Invite | null } | { ok: false };

/** Decide se quem pede pode ver a playlist. Chame DEPOIS de tratar rascunho, removida e pausada. */
export async function listenerAccess(x: Executor, playlist: Playlist, who: ListenerWho): Promise<Access> {
  const claimHash = who.claimToken && TOKEN_SHAPE.test(who.claimToken) ? hashToken(who.claimToken) : null;
  const invite =
    who.userId || claimHash
      ? await invitesRepo.findClaimedFor(x, playlist.id, { userId: who.userId, claimTokenHash: claimHash })
      : undefined;
  if (playlist.audience === "invite" && !invite) return { ok: false };
  return { ok: true, invite: invite ?? null };
}
```

`findClaimedFor`: `status = 'claimed' AND playlist_id = $1 AND (claimed_user_id = $user OR claim_token_hash = $hash)`, `LIMIT 1`, com o `OR` montado só com os lados que existem.

`getListenerPage`, `getNoteState`, `startListener`, `subscribePush`, `replyToNote`, o `.ics`, o encarte e `createReport` recebem `who` e chamam `listenerAccess`. A sessão é resolvida **na rota ou na página** (`resolveSession`) e entra no serviço só como `userId`.

### 11.8 O `localStorage` dos convites: `src/components/invite/receivedStore.ts`

No mesmo estilo de `myPlaylistsStore.ts` (leia-o antes): chave `sereno-received`, no máximo 100 itens, cada um `{ slug, title, claimToken, claimedAt }`, com tudo validado na leitura (slug no formato, token no formato de `newToken`, título cortado em 80). Funções: `readReceived()`, `addReceived(entry)` (substitui o mesmo slug), `receivedTokens()` (só os tokens, para `POST /api/me/claims`). Use `readStored`/`writeStored` de `components/shared/browser.ts`, que já tratam o `localStorage` indisponível.

### 11.9 A chave de edição: `src/server/http/editor-key.ts`

```ts
export type EditorKey =
  | { kind: "token"; token: string }
  | { kind: "owner"; playlistId: string; userId: string };

const TOKEN_SHAPE = /^[0-9a-zA-Z]{24}$/;

/** O segmento `[token]` da URL vira uma chave. Qualquer outra coisa é 404, igual a um token errado. */
export async function editorKeyFrom(segment: string, headers: Headers, now: Date): Promise<EditorKey> {
  if (TOKEN_SHAPE.test(segment)) return { kind: "token", token: segment };
  if (isUuid(segment)) {
    const session = await resolveSession(db, readSessionToken(headers), now);
    if (session) return { kind: "owner", playlistId: segment.toLowerCase(), userId: session.user.id };
  }
  throw notFound();
}
```

No `editor.ts`, troque `findPlaylist(x, token)` e `lockPlaylist(x, token)` por:

```ts
async function findPlaylist(x: Executor, key: EditorKey): Promise<Playlist> {
  const playlist =
    key.kind === "token"
      ? await playlistsRepo.findByEditTokenHash(x, hashToken(key.token))
      : await playlistsRepo.findOwned(x, key.playlistId, key.userId); // id E dono
  if (!playlist) throw notFound();
  return playlist;
}
// lockPlaylist: o mesmo com lockByEditTokenHash / lockOwned (FOR UPDATE)
```

O resto do serviço não muda, porque já trabalha com o `playlist` carregado. Para as páginas, `src/app/_lib/editor-key.ts` faz o mesmo a partir de `cookies()` (Next 16: `await cookies()`).

### 11.10 A conta nas páginas: `src/app/_lib/session.ts`

```ts
import { cookies, headers } from "next/headers";
import { cache } from "react";

/** A conta deste pedido (uma ida ao banco por pedido, graças ao `cache`). Só para Server Components. */
export const currentUser = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const found = await resolveSession(db, token, getNow(await headers()));
  return found?.user ?? null;
});

/** O que o cabeçalho pode receber: só o nome (D13). */
export async function currentAccount() {
  const user = await currentUser();
  return { account: user ? { displayName: user.displayName } : null, authEnabled: authMethods().any };
}
```

Pastas que começam com `_` dentro de `src/app` não viram rota no Next.

### 11.11 E-mail: `src/server/mail/`

- `transport.ts`: `sendMail({ to, subject, text, html })`. Com `fakeMail` → grava `.sereno-mail/<ISO>-<aleatório>.json` com `{ to, subject, text, html }` (cria a pasta com `mkdir -p`). Com `SMTP_URL` → `nodemailer.createTransport(SMTP_URL)` (guarde o transporte num `globalThis`, como o cliente do banco). Sem nenhum → lança erro (não deveria ser chamado: as rotas já dão 404).
- `templates.ts`: `verifyEmail(locale, url)`, `resetPassword(locale, url)`, `alreadyRegistered(locale, resetUrl)`. Assunto e corpo pelas chaves `mail.*` dos dicionários. O HTML é simples (um parágrafo, um botão-link, o link em texto). Nunca ponha o nome da pessoa no assunto.
- Falha de envio: registre `console.error("mail: falhou", { kind })`, **sem** o endereço, e responda 202 do mesmo jeito (não revele nada ao cliente).
- O envio acontece **depois** do `COMMIT` da transação que criou o token.

Helper de teste `e2e/mail.ts`: `lastMailTo(email)` lê o JSON mais novo de `.sereno-mail/` com aquele `to` e extrai o primeiro link com `/verificar-email?token=` ou `/redefinir-senha?token=`.

---

## 12. Testes

Siga [08-testes.md](08-testes.md). Para cada tarefa: testes unitários do que é puro, testes de integração (`*.int.test.ts`, banco real `sereno_test`) dos serviços, e E2E onde houver tela. Mantenha o hábito das **mutações**: quebre o código de propósito (tire o `safeNextPath`, tire o portão de uma rota, troque `claimed` por `pending`) e confirme que um teste falha. Registre as mutações na nota do PROGRESSO.

### 12.1 Unitários

- `src/core/auth.test.ts` (11.3), `password.test.ts` (11.1), `env.test.ts` (pares de variáveis; os `fake*` desligados em produção), `editor-key.test.ts` (token, uuid sem sessão → 404, lixo → 404), `receivedStore.test.ts` (adulteração do `localStorage`).

### 12.2 Integração (serviços com banco)

| Arquivo | Casos mínimos |
|---|---|
| `accounts.int.test.ts` | Cadastro novo; cadastro de e-mail verificado não muda nada e manda "já tem conta"; de não verificado não troca a senha e apaga a guardada se a digitada for outra (R-27); verificar abre sessão; token usado ou vencido dá `TOKEN_INVALID`; login certo, errado e inexistente (mesmo `code`); 10 erros travam; trava vence sozinha; e-mail não verificado dá `EMAIL_UNVERIFIED`; nova senha derruba as outras sessões; as 5 regras de 8.4 (uma linha de teste cada); modo `link` com identidade de outra conta; desligar o último método recusa; apagar a conta com e sem `deletePlaylists`. |
| `sessions.int.test.ts` | Vence com 30 dias parada; renova com uso; nunca passa de 365 dias; token fora do formato nem vai ao banco. |
| `invites.int.test.ts` | Gerar por `labels` e por `count`; limite de 200; resgate logado, sem conta, repetido (mesmo aparelho, mesma conta), por outra pessoa (`used`), concorrente (11.6); revogar; reabrir zera tudo; `attachClaims` não rouba convite de outra conta. |
| `access.int.test.ts` | **Uma linha por superfície da tabela 8.6**, sem acesso e com acesso. Sem acesso: a resposta **não contém** o título, o `creatorName`, nenhum título de faixa nem nenhuma palavra do bilhete (procure as strings no corpo). |
| `editor-owner.int.test.ts` | Dono edita por uuid; outra conta com o mesmo uuid → 404; sem sessão → 404; `attach` só sem dono; criar logado grava o dono; `CREATE_REQUIRES_ACCOUNT`. |
| `pause.int.test.ts` | Despublicar só de publicada; pausada some do aviso diário e da fila; publicar de novo mantém o `slug` e o `publishedAt`; as travas de edição continuam iguais às de publicada. |

### 12.3 E2E (Playwright, com `SERENO_FAKE_MAIL=1` e `SERENO_FAKE_OAUTH=1` no `webServer` de `playwright.config.ts`)

| Spec | Roteiro |
|---|---|
| `e2e/account-password.spec.ts` | Criar conta → ler o e-mail falso → confirmar → `/conta` → sair → entrar → esqueci a senha → redefinir → entrar com a nova. |
| `e2e/account-oauth.spec.ts` | Google falso cria conta; Google falso com o e-mail de uma conta existente liga; Facebook falso com e-mail existente mostra "email-em-uso". |
| `e2e/invite.spec.ts` | Quem cria (pelo link de edição) muda para "Só quem eu convidar", gera 2 convites, publica. Contexto B (sem conta) abre o convite 1 → vê a playlist. Contexto C abre o mesmo convite 1 → "já foi aberto". Contexto C abre `/p/<slug>` direto → "só para convidados" e **nenhum título de faixa no HTML**. Contexto B cria conta → em outro contexto D, entra na mesma conta → `/p/<slug>` abre (o convite passou para a conta). Quem cria revoga o convite 1 → B perde o acesso. |
| `e2e/anti-spoiler.spec.ts` | Acrescente: playlist só para convidados, sem acesso, em todas as superfícies (página, API, `.ics`, feed, OG, encarte). |
| `e2e/pause.spec.ts` | Publicar → despublicar → o ouvinte vê "pausada" → publicar de novo → o ouvinte vê a faixa. |

---

## 13. Tarefas

Legenda e definição de pronto: as de [10-tarefas.md](10-tarefas.md). Uma tarefa por commit (`T1xx: <título>`), `pnpm verify` verde, `pnpm test:int` verde, `pnpm prettier --check src e2e`, PROGRESSO atualizado. Antes de cada commit que muda uma view, rode o `pnpm test:int` inteiro.

### T113 🤖 Documentos: ADR 0005, AGENTS e escopo
- **Depende de:** —
- **Ler antes:** este documento inteiro; [ADR 0003](../adr/0003-so-links-zero-cadastro.md); [01](01-escopo-e-decisoes.md); [02 · Dependências](02-arquitetura.md#dependências)
- **Arquivos:** `docs/adr/0005-contas-opcionais-e-convites.md` (criar), `AGENTS.md`, `docs/adr/0003-so-links-zero-cadastro.md` (só o status), `docs/implementacao/01-escopo-e-decisoes.md`, `docs/implementacao/02-arquitetura.md`, `docs/implementacao/10-tarefas.md`, `docs/implementacao/README.md`, `docs/implementacao/PROGRESSO.md`, `docs/implementacao/REVISOES.md`.
- **Passos:**
  1. ADR 0005, no formato das outras: Contexto (o pedido de 2026-11-05), Decisão (D1 a D15), Consequências. Status "aceita · 05/11/2026".
  2. ADR 0003: status "aceita · 28/10/2026 · em parte substituída pela 0005 (contas opcionais)".
  3. AGENTS.md, regra 5, nova redação: "**Zero chaves obrigatórias.** A única variável obrigatória é `DATABASE_URL`. Nenhuma funcionalidade **essencial** pode exigir conta ou chave de terceiros: criar, publicar, ouvir e convidar funcionam sem nada. Entrar com Google, Facebook ou e-mail e senha só aparece quando a instância configura as chaves ou o SMTP (ADR 0005)." Regra 6: acrescente "(o M9 acrescentou `nodemailer`)".
  4. 01: tire "Contas de usuário, login e senha" da tabela "Fora do escopo"; acrescente a seção "Conta (opcional, M9)" e a linha da autenticação em "Decisões técnicas fixas" apontando para a ADR 0005.
  5. 02: `nodemailer` (prod) e `@types/nodemailer` (dev) na tabela de dependências; as variáveis de 6; na fronteira de `src/server/**`, `nodemailer` passa a ser permitido.
  6. 10-tarefas: uma seção "M9 · Contas e convites (pedido da pessoa, 2026-11-05)" com a lista T113 a T134, cada uma com o título e o link para este documento (não copie o conteúdo das tarefas).
  7. README: a linha "12 · Contas e convites" na tabela de leitura, e o M9 na tabela de marcos.
  8. PROGRESSO: as linhas T113 a T134 desmarcadas.
  9. REVISOES: a R-26 com a lista R26-1 a R26-12 (3.2).
- **Aceite:** `pnpm verify` verde (só docs mudaram); os links entre os documentos abrem.

### T114 🤖 Schema e migration 0008
- **Depende de:** T113
- **Ler antes:** [5](#5-modelo-de-dados); [03](03-modelo-de-dados.md)
- **Arquivos:** `src/server/db/schema.ts`, `drizzle/0008_*.sql` e `drizzle/meta/*` (gerados), `docs/implementacao/03-modelo-de-dados.md`.
- **Passos:**
  1. Acrescente os enums, as tabelas e as colunas de 5, na ordem de declaração certa.
  2. `pnpm db:generate`. Abra o SQL e confira: o `ADD VALUE 'paused'`, as FKs com `ON DELETE` certo (`set null` em `owner_user_id`, `claimed_user_id` e `listener_id`; `cascade` no resto), os índices únicos e os `check`.
  3. `pnpm db:migrate` no banco de dev e no de teste.
  4. Onde o TypeScript reclamar de `status` sem `"paused"` (views, switches), acrescente o caso **sem mudar comportamento**: trate `paused` como `published` por enquanto, com um comentário `// T126`.
  5. 03: as tabelas novas e as colunas, com as regras de 5.4.
- **Aceite:** `pnpm verify` e `pnpm test:int` verdes; `\d invites` no psql mostra as colunas e os índices.
- **Revisão humana recomendada.**

### T115 🤖 Núcleo: `core/auth`
- **Depende de:** T113
- **Ler antes:** [11.3](#113-funções-puras-srccoreauthts)
- **Arquivos:** `src/core/auth.ts`, `src/core/auth.test.ts`.
- **Aceite:** os testes de 11.3 passam, mais uma propriedade (fast-check) de que `safeNextPath` sempre devolve algo que começa com uma `/` e não com `//`.

### T116 🤖 Senha, sessão e repositórios de conta
- **Depende de:** T114, T115
- **Ler antes:** [7.2](#72-senhas-tokens-e-sessões), [11.1](#111-senha-srcserversecuritypasswordts), [11.2](#112-sessão-srcserverauthsessionsts)
- **Arquivos:** `src/server/security/password.ts` e `.test.ts`, `src/server/auth/sessions.ts`, `src/server/auth/config.ts`, `src/server/repos/users.ts`, `identities.ts`, `sessions.ts`, `email-tokens.ts`, `src/server/auth/sessions.int.test.ts`, `src/server/env.ts` e `.test.ts`, `.env.example`, `src/server/http/respond.ts` (`readSessionToken`, `readClaimToken`, `readAllClaimTokens`).
- **Passos:** implemente 11.1, 11.2 e 6.1, e os repositórios com funções pequenas (`findByEmail`, `insert`, `update`, `findWithUser`, `touch`, `remove`, `removeAllForUser`, `insertToken`, `consumeToken`, `countRecent`).
- **Aceite:** os testes de 12.1 e `sessions.int.test.ts` passam.

### T117 🤖 E-mail: transporte, modelos e dicionários
- **Depende de:** T116
- **Ler antes:** [11.11](#1111-e-mail-srcservermail), [06 · i18n](06-telas-e-componentes.md#i18n)
- **Arquivos:** `package.json` e `pnpm-lock.yaml` (`nodemailer`, `@types/nodemailer`), `src/server/mail/transport.ts`, `templates.ts`, `mail.test.ts`, `src/i18n/pt-BR.ts`, `es.ts`, `en.ts` (chaves `mail.*`), `.gitignore`, `eslint.config.mjs` (se a fronteira de `src/server` listar pacotes permitidos), `e2e/mail.ts`.
- **Aceite:** com `SERENO_FAKE_MAIL=1`, um teste chama `sendMail` e lê o JSON gravado; os três modelos têm texto nas três línguas; o link do modelo começa com `publicUrl`.

### T118 🤖 Sessão nas páginas e no cabeçalho
- **Depende de:** T116
- **Ler antes:** [10 · Cabeçalho](#10-telas), [11.10](#1110-a-conta-nas-páginas-srcapp_libsessionts)
- **Arquivos:** `src/app/_lib/session.ts`, `src/components/layout/AppHeader.tsx`, os arquivos que renderizam `AppHeader` (veja a lista em 10), `src/app/api/auth/logout/route.ts`, `src/i18n/*` (`auth.signIn`, `auth.account`), `next.config.ts` (os cabeçalhos e o `logging` de 7.3), `src/server/security/next-config.test.ts`.
- **Passos:** `currentAccount()` nas páginas, as props novas no `AppHeader`, a rota de saída.
- **Aceite:** com uma sessão criada no teste, a página inicial mostra o nome; sem sessão e sem métodos, o cabeçalho é idêntico ao de hoje (teste de HTML); o HTML do ouvinte não contém o e-mail da conta.

### T119 🤖 Cadastro, verificação, login e nova senha (servidor)
- **Depende de:** T117, T118
- **Ler antes:** [8.1 a 8.3](#81-criar-conta-com-e-mail-e-senha), [9.1](#91-códigos-de-erro-novos), [9.2](#92-conta-e-autenticação), [7.3](#73-ataques-e-defesas)
- **Arquivos:** `src/server/services/accounts.ts`, `src/server/services/accounts.int.test.ts`, `src/server/http/errors.ts`, `src/server/http/schemas.ts`, `src/server/security/limiters.ts`, `src/app/api/auth/{signup,resend,verify,login,forgot,reset}/route.ts`, `src/app/api/auth-api.int.test.ts`, `src/i18n/*` (`error.*`), `docs/implementacao/05-api.md`, `docs/implementacao/exemplos-curl.md`.
- **Passos:** as rotas finas, a lógica no serviço; `attachClaims` já pode existir aqui (vazio de convites até a T128, mas com o SQL de 8.5); o envio de e-mail depois do commit.
- **Aceite:** os casos de `accounts.int.test.ts` (12.2) da parte de senha passam; `exemplos-curl.md` ganha a seção "Conta" e roda inteira contra `pnpm dev` com `SERENO_FAKE_MAIL=1`.

### T120 🤖 Telas de entrar, criar conta, verificar e nova senha
- **Depende de:** T119
- **Ler antes:** [10](#10-telas), [06 · Acessibilidade](06-telas-e-componentes.md#acessibilidade-verifique-em-cada-tela)
- **Arquivos:** `src/app/{entrar,criar-conta,verificar-email,esqueci-senha,redefinir-senha}/page.tsx`, `src/components/account/{LoginForm,SignupForm,VerifyButton,ForgotForm,ResetForm}.tsx`, `src/components/account/auth-api.ts` (chamadas `fetch` do cliente), `src/i18n/*` (`auth.*`), `src/app/account-pages.test.ts`, `e2e/account-password.spec.ts`.
- **Regras:** campos com `autocomplete` certo (`email`, `current-password`, `new-password`, `name`); erros ao lado do campo com `aria-describedby`; o botão ocupado usa o `BusyButton` que já existe; a 390 px nada transborda; `?erro=` mostra o texto traduzido.
- **Aceite:** `e2e/account-password.spec.ts` verde; conferido no Chrome a 390 px, claro e escuro.

### T121 🤖 Entrar com Google (e o provedor falso)
- **Depende de:** T119
- **Ler antes:** [8.4](#84-google-e-facebook), [11.4](#114-oauth-srcserverauthoauthts-e-os-provedores), [11.5](#115-o-provedor-falso-só-dev-e-testes)
- **Arquivos:** `src/server/auth/oauth.ts`, `src/server/auth/providers/google.ts`, `src/server/auth/providers/fake.ts`, `src/server/auth/providers/index.ts` (`providerFor`), `src/server/services/accounts.ts` (`signInWithProfile`, `linkIdentity`), `src/app/api/auth/[provider]/{start,callback}/route.ts`, `src/app/api/auth/fake/{authorize,approve}/route.ts`, `src/components/account/LoginForm.tsx` (o botão), `src/server/auth/oauth.test.ts` (com `fetch` simulado), `e2e/account-oauth.spec.ts`.
- **Aceite:** as regras 1, 2, 3 e 5 de 8.4 e o modo `link` passam no teste de integração e no E2E com o provedor falso; um `state` diferente dá `/entrar?erro=state`; o `google.ts` foi testado com `fetch` simulado (os parâmetros da URL de autorização e o corpo da troca conferidos campo a campo).

### T122 🤖 Entrar com Facebook
- **Depende de:** T121
- **Ler antes:** [11.4 · Facebook](#114-oauth-srcserverauthoauthts-e-os-provedores)
- **Arquivos:** `src/server/auth/providers/facebook.ts`, `src/server/auth/providers/index.ts`, `src/server/auth/oauth.test.ts`, `src/components/account/LoginForm.tsx`, `src/components/privacy/PrivacyScreen.tsx` (a seção `#apagar`), `src/i18n/*`.
- **Aceite:** a regra 4 de 8.4 no E2E (`email-em-uso`); conta nova do Facebook nasce sem e-mail; `/privacidade#apagar` existe nas três línguas.

### T123 🤖 A página Conta
- **Depende de:** T120 (e T121 para os botões de ligar)
- **Ler antes:** [9.2](#92-conta-e-autenticação), [10](#10-telas)
- **Arquivos:** `src/app/conta/page.tsx`, `src/components/account/AccountScreen.tsx`, `src/server/views/account.ts` e `.test.ts`, `src/app/api/me/route.ts` (`GET`, `PATCH`, `DELETE`), `src/app/api/me/{password,email,logout-all}/route.ts`, `src/app/api/me/identities/[provider]/route.ts`, `src/server/services/accounts.ts`, `src/app/api/me-api.int.test.ts`, `src/i18n/*`.
- **Nesta tarefa**, a seção "Minhas playlists" e a "Recebidas" mostram só um texto "Em breve" (entram na T125 e na T130).
- **Regras:** apagar a conta usa um diálogo da própria página com o campo de confirmação (nada de `confirm()`); sair de todos os aparelhos também derruba esta sessão.
- **Aceite:** testes de integração das rotas `/api/me/*`; desligar o último método dá 409; E2E: trocar o nome e sair.

### T124 🤖 Dono da playlist: a chave de edição
- **Depende de:** T118
- **Ler antes:** [D12](#31-decisões-fixas-não-reabra), [9.3](#93-editor-a-chave-de-edição), [11.9](#119-a-chave-de-edição-srcserverhttpeditor-keyts)
- **Arquivos:** `src/server/http/editor-key.ts` e `.test.ts`, `src/app/_lib/editor-key.ts`, `src/server/services/editor.ts`, `export.ts`, `preview.ts`, `import.ts`, `src/server/repos/playlists.ts` (`findOwned`, `lockOwned`, `setOwner`), `src/server/views/editor.ts` (o bloco `access`), todas as rotas de `src/app/api/edit/[token]/**`, `src/app/api/edit/[token]/attach/route.ts` (criar), `src/app/api/playlists/route.ts` e `import/route.ts`, `src/app/e/[token]/page.tsx` e `previa/page.tsx`, `src/components/editor/editor-state.ts`, `SharePanel.tsx`, `src/server/env.ts` (`CREATE_REQUIRES_ACCOUNT`), `src/server/services/editor-owner.int.test.ts`, os testes de integração do editor que quebrarem com a troca de assinatura.
- **Passos:**
  1. `EditorKey` e `editorKeyFrom` (11.9).
  2. Troque a assinatura dos serviços (`token` → `key`). É mecânico: o compilador mostra cada lugar. Nos testes existentes, use `{ kind: "token", token }`.
  3. Criar, importar e duplicar com sessão gravam o dono.
  4. O editor no cliente: a chave é opaca (pode ser um token ou um uuid); só grava em `sereno-mine` quando é token; o painel de compartilhar some com o link de edição quando `access.via === "owner"`; o botão "Guardar na minha conta" quando `access.canAttach`.
- **Aceite:** `editor-owner.int.test.ts` (12.2) passa; todos os testes de editor de antes continuam verdes; no Chrome, um editor aberto por `/e/<uuid>` logado salva, publica e pré-visualiza.
- **Revisão humana recomendada** (mexe na porta de entrada de todo o editor).

### T125 🤖 Minhas playlists na conta
- **Depende de:** T123, T124
- **Arquivos:** `src/app/api/me/playlists/route.ts` e `attach/route.ts`, `src/server/services/accounts.ts` (`listOwned`, `attachPlaylists`), `src/server/views/account.ts` (`OwnedItem`), `src/components/account/AccountScreen.tsx` (a seção), `src/components/account/AttachLocal.tsx`, `src/components/home/MyPlaylists.tsx`, `src/app/page.tsx`, `src/i18n/*`, testes.
- **Aceite:** um rascunho criado logado aparece na conta em outro navegador logado; "Trazer do aparelho" anexa só o que não tem dono; a página inicial logada lista da conta.

### T126 🤖 Despublicar (pausar) e publicar de novo
- **Depende de:** T124
- **Ler antes:** [D7](#31-decisões-fixas-não-reabra), [8.9](#89-pausar-e-publicar-de-novo), R26-11
- **Arquivos:** `src/server/services/editor.ts` (`unpublish`, `publish`), `src/app/api/edit/[token]/unpublish/route.ts`, `src/server/services/listener.ts` (`paused`), `src/server/views/editor.ts`, `src/app/p/[slug]/page.tsx`, `encarte/page.tsx`, `calendario.ics/route.ts`, `feed.xml/route.ts`, `src/app/api/p/[slug]/**`, `src/server/repos/push.ts` (confira o filtro), `src/server/jobs/wake.ts` (confira), `src/components/editor/*` (o botão, o selo, a confirmação), `src/i18n/*`, `src/server/services/pause.int.test.ts`, `e2e/pause.spec.ts`. Tire os comentários `// T126` da T114.
- **Aceite:** os casos de `pause.int.test.ts` e o E2E passam; uma pausada não aparece em `notifyReleases` (teste).

### T127 🤖 Audiência "só convidados" e o portão do ouvinte
- **Depende de:** T114, T118
- **Ler antes:** [D8, D13, D14, D15](#31-decisões-fixas-não-reabra), [7.1](#71-anti-spoiler-e-privacidade), [8.6](#86-o-portão-do-ouvinte-playlist-só-para-convidados), [11.7](#117-o-portão-srcserverservicesaccessts), [07](07-seguranca-anti-spoiler.md) inteiro
- **Arquivos:** `src/server/services/access.ts`, `src/server/repos/invites.ts` (`findClaimedFor` e o básico), `src/server/http/schemas.ts` (`audience` no `playlistPatch`), `src/server/services/editor.ts` e `views/editor.ts` (o campo), `src/server/services/listener.ts`, `push.ts`, `replies.ts`, `reports.ts`, todas as rotas e páginas de `src/app/p/[slug]/**` e `src/app/api/p/[slug]/**`, `src/app/api/reports/route.ts`, `src/app/p/[slug]/share.tsx` (metadados genéricos), `opengraph-image.tsx`, `src/components/listener/MessageScreen.tsx` (o botão Entrar e o Pré-visualizar), `src/i18n/*`, `src/server/services/access.int.test.ts`, `e2e/anti-spoiler.spec.ts`.
- **Passos:**
  1. `listenerAccess` (11.7) e o repositório.
  2. Cada serviço do ouvinte recebe `who` e chama o portão na ordem de 8.6. Cada rota e página lê `who` do pedido (sessão e cookie do aparelho).
  3. Os testes de `access.int.test.ts`: os convites são inseridos direto pelo repositório (a API de convites só vem na T128).
  4. **Não mude a forma da `ListenerView`.**
- **Aceite:** `access.int.test.ts` com uma linha por superfície de 8.6; o E2E anti-spoiler ampliado verde; as regras de fronteira do ESLint (rotas do ouvinte não importam `repos` nem `db`) continuam valendo, e por isso o portão fica no serviço.
- **Revisão humana recomendada** (anti-spoiler).

### T128 🤖 Convites: gerar, resgatar, revogar e reabrir (servidor e a página `/c`)
- **Depende de:** T127
- **Ler antes:** [D9, D11](#31-decisões-fixas-não-reabra), [8.7](#87-convidar-quem-cria), [8.8](#88-abrir-o-convite-quem-recebe), [9.3](#93-editor-a-chave-de-edição), [9.4](#94-convite-quem-recebe), [11.6](#116-resgate-do-convite-srcserverservicesinvitests), [11.8](#118-o-localstorage-dos-convites-srccomponentsinvitereceivedstorets)
- **Arquivos:** `src/server/services/invites.ts` e `.int.test.ts`, `src/server/repos/invites.ts`, `src/server/views/editor.ts` (o bloco `invites`), `src/app/api/edit/[token]/invites/route.ts`, `invites/[inviteId]/route.ts`, `invites/[inviteId]/revoke/route.ts`, `invites/[inviteId]/reopen/route.ts`, `src/app/api/c/[code]/claim/route.ts`, `src/app/c/[code]/page.tsx`, `src/components/invite/ClaimScreen.tsx`, `src/components/invite/receivedStore.ts` e `.test.ts`, `src/server/http/respond.ts` (o cookie `sereno_i_`), `src/server/services/accounts.ts` (`attachClaims` de verdade), `src/i18n/*`, `next.config.ts` (`/c/`), `docs/implementacao/05-api.md`, `exemplos-curl.md`.
- **Aceite:** os casos de `invites.int.test.ts` (12.2), inclusive o concorrente; a página `/c/<código>` aberta por `curl` (o robô de prévia) **não** muda o status do convite (teste); logado, o resgate grava `claimedUserId`; sem conta, o cookie e o `localStorage` recebem o token.

### T129 🤖 Convites no editor
- **Depende de:** T128
- **Ler antes:** [8.7](#87-convidar-quem-cria), R26-7, R26-9
- **Arquivos:** `src/components/editor/Audience.tsx` (a seção "Quem pode ouvir"), `src/components/editor/Invites.tsx`, `src/components/editor/Editor.tsx` (encaixar a seção), `src/components/editor/api.ts`, `src/components/editor/messages.ts`, `src/i18n/*`, `e2e/invite.spec.ts` (a parte de quem cria).
- **Regras:** a lista de convites com mais de 20 itens mostra os 20 primeiros e "Mostrar todos"; Copiar usa o `CopyButton` que já existe; Enviar usa o mesmo mecanismo do "Enviar para mim" (`SendToMe`); revogar e reabrir pedem confirmação dentro da página; a seção nasce fechada, como Tema e Respostas.
- **Aceite:** no Chrome a 390 px, gerar 3 convites por nomes, copiar um, revogar outro; o estado "Aberto por <nome>" aparece depois de um resgate logado.

### T130 🤖 Recebidas: anexar à conta e listar
- **Depende de:** T128, T123
- **Ler antes:** [8.5](#85-anexar-à-conta-o-que-estava-no-aparelho)
- **Arquivos:** `src/app/api/me/claims/route.ts`, `src/server/services/accounts.ts` (`listReceived`), `src/server/views/account.ts` (`ReceivedItem`), `src/components/account/AttachLocal.tsx` (os convites também), `src/components/account/AccountScreen.tsx` (a seção Recebidas), `src/components/home/Received.tsx` (sem conta, do `localStorage`), `src/app/page.tsx`, as rotas que abrem sessão (chamam `attachClaims` com `readAllClaimTokens`), `src/i18n/*`, testes.
- **Aceite:** o roteiro de `e2e/invite.spec.ts` do contexto B criando conta e o contexto D entrando na mesma conta passa; um token do `localStorage` cujo cookie foi apagado também anexa (E2E: apague o cookie antes de entrar).

### T131 🤖 Modo presente e avisos com convite
- **Depende de:** T128
- **Ler antes:** [5.3](#53-colunas-novas-em-tabelas-existentes), [8.6](#86-o-portão-do-ouvinte-playlist-só-para-convidados), [04 · calendário](04-nucleo-de-dominio.md#43-calendário-srccorecalendarcalendarts)
- **Arquivos:** `src/server/services/listener.ts` (`findListener` com o convite; `startListener` grava `invites.listenerId`), `src/server/services/push.ts` (grava `inviteId`), `src/server/services/invites.ts` (revogar e reabrir apagam os avisos e soltam o ouvinte), `src/server/repos/push.ts`, `src/server/repos/listeners.ts` (`findById`), testes.
- **Regras:** o ouvinte vem primeiro do cookie `sereno_l_<slug>`; sem ele, de `invite.listenerId`. Começar com um convite que já tem ouvinte é "já começou" (não cria outro).
- **Aceite:** teste de integração: o convite resgatado começa no aparelho A, a conta entra no aparelho B (sem o cookie do ouvinte) e vê o mesmo dia; revogar apaga as linhas de `push_subscriptions` do convite.

### T132 🤖 Privacidade, documentos e checklist
- **Depende de:** T122, T130, T131
- **Arquivos:** `src/components/privacy/PrivacyScreen.tsx`, `src/i18n/*` (`privacy.*`), `docs/implementacao/07-seguranca-anti-spoiler.md` (o checklist de 7.4), `docs/implementacao/05-api.md`, `docs/implementacao/06-telas-e-componentes.md`, `docs/PASSOS-DA-PESSOA.md` (aponta para a seção 14 daqui), `docs/self-hosting.md` (as variáveis novas), `docs/implementacao/REVISOES.md` (a R-15 ganha "texto novo de conta e convites").
- **Aceite:** a página de privacidade descreve conta, convites e `#apagar` nas três línguas; `pnpm verify` verde.

### T133 🤖 E2E completo e revisão de segurança do M9
- **Depende de:** T132
- **Arquivos:** os specs de 12.3, `playwright.config.ts` (as duas variáveis falsas no `webServer`), `e2e/helpers.ts`, `e2e/mobile.spec.ts` (as telas novas na varredura de 390 px), `src/security-checklist.test.ts` (as entradas novas).
- **Passos:** rode o E2E inteiro; percorra o checklist de 7.4 item a item e anote o resultado na nota do PROGRESSO; peça a revisão de agentes só de leitura, se a pessoa quiser.
- **Aceite:** E2E inteiro verde; checklist marcado.

### T134 🧑 Chaves, SMTP e teste em aparelhos reais
- **Depende de:** T133
- **Passos:** a seção [14](#14-o-que-só-a-pessoa-faz).
- **Aceite:** em produção, entrar com cada método configurado; um convite aberto no WhatsApp de um celular real, depois no navegador do celular, e o resultado anotado na R-26.

---

## 14. O que só a pessoa faz

Faça **depois** de escolher o endereço definitivo (o domínio). Os endereços de volta do Google e do Facebook e os links dos e-mails usam o `PUBLIC_URL`; trocar de domínio depois exige refazer os passos 14.1 e 14.2 e derruba as sessões de todo mundo.

Troque `SEU-ENDERECO` pelo endereço do site (decidido em 2026-11-07: `sonoro-sereno.vercel.app`, o projeto da Vercel renomeado para `sonoro-sereno`; até então era `sereno-black.vercel.app`).

### 14.1 Google (cerca de 15 minutos)

1. Abra <https://console.cloud.google.com/> e entre com a sua conta Google.
2. No topo, **Selecionar projeto → Novo projeto**, nome `Sereno`, **Criar**.
3. Menu **APIs e serviços → Tela de consentimento OAuth** (ou "Google Auth Platform → Branding"): tipo **Externo**; nome do app `Sereno`; e-mail de suporte; domínio autorizado `SEU-ENDERECO` (sem `https://`); link da política de privacidade `https://SEU-ENDERECO/privacidade`. Escopos: só `openid`, `email` e `profile` (não pedem verificação do Google).
4. **Clientes → Criar cliente → Aplicativo da Web**. Em **URIs de redirecionamento autorizados**, adicione `https://SEU-ENDERECO/api/auth/google/callback`. **Criar**.
5. Copie o **ID do cliente** e a **Chave secreta do cliente**.
6. Em **Público** (ou "Publishing status"), clique em **Publicar app** (sai do modo de teste, que só aceita os e-mails que você listar).
7. Na Vercel, crie `AUTH_GOOGLE_ID` e `AUTH_GOOGLE_SECRET` (Production) e faça **Redeploy**.

### 14.2 Facebook (cerca de 30 minutos; pode pedir verificação)

1. Abra <https://developers.facebook.com/> → **Meus apps → Criar app**.
2. Caso de uso: **Autenticar e solicitar dados de usuários com o Login do Facebook**. Nome `Sereno`.
3. Em **Casos de uso → Personalizar**, confira que as permissões `email` e `public_profile` estão adicionadas.
4. **Login do Facebook → Configurações**: em **URIs de redirecionamento do OAuth válidos**, `https://SEU-ENDERECO/api/auth/facebook/callback`. Deixe ligados "Login do OAuth do cliente" e "Login do OAuth na Web".
5. **Configurações do app → Básico**: URL da política de privacidade `https://SEU-ENDERECO/privacidade`; URL das instruções de exclusão de dados `https://SEU-ENDERECO/privacidade#apagar`; ícone; categoria. Copie o **ID do app** e a **Chave secreta do app**.
6. Mude o app de **Desenvolvimento** para **Ao vivo** (Publicar). A Meta pode pedir a verificação da empresa ou do desenvolvedor; se pedir, me mande um print.
7. Na Vercel, `AUTH_FACEBOOK_ID` e `AUTH_FACEBOOK_SECRET`, e **Redeploy**.

### 14.3 SMTP, para o e-mail e senha (cerca de 15 minutos)

Escolha um:

| Opção | Bom para | Como |
|---|---|---|
| **Gmail com senha de app** | Começar já, sem domínio próprio. Até ~500 e-mails por dia. Os e-mails saem do seu Gmail. | Ative a verificação em 2 etapas na conta Google → <https://myaccount.google.com/apppasswords> → crie a senha "Sereno". `SMTP_URL = smtps://SEU-GMAIL%40gmail.com:SENHA-DE-APP@smtp.gmail.com:465` (o `@` do usuário vira `%40`) e `MAIL_FROM = Sereno <SEU-GMAIL@gmail.com>`. |
| **Brevo** (grátis até 300 por dia) | Remetente com nome próprio, painel de entregas. | Crie a conta em <https://www.brevo.com/>, verifique o remetente, e em **SMTP & API** copie usuário e chave. `SMTP_URL = smtp://USUARIO:CHAVE@smtp-relay.brevo.com:587`. |

Com domínio próprio, configure o SPF e o DKIM que o provedor pedir, ou os e-mails caem no spam.

Na Vercel, crie `SMTP_URL` e `MAIL_FROM` e faça **Redeploy**.

### 14.4 Conferir

1. `https://SEU-ENDERECO/entrar` mostra os botões dos métodos configurados.
2. Crie uma conta por e-mail: o e-mail chega (olhe o spam), o link confirma e você cai em Conta.
3. Saia e entre com o Google; saia e entre com o Facebook.
4. Crie uma playlist "Só quem eu convidar", gere 2 convites, publique, mande um para o seu celular pelo WhatsApp e abra. Anote o que aconteceu dentro do WhatsApp e depois no navegador do celular (R-26).

**Nunca me mande** as chaves secretas nem a `SMTP_URL`.

---

## 15. Riscos e cuidados

| Risco | O que fazer |
|---|---|
| **Uma playlist real pode estar rodando.** O M9 mexe na página do ouvinte (o portão) e no editor (a chave). | Publique o M9 só depois de conferido; com uma playlist real rodando, prefira correções pequenas. Uma playlist de audiência `link` sem conta precisa se comportar exatamente como hoje, e os testes atuais provam isso: nenhum deles pode ser apagado ou afrouxado. |
| **Convite aberto num navegador embutido** (WhatsApp, Instagram): o cookie fica preso nele, e no navegador do celular o convite aparece como "já aberto". | O `InAppNotice` antes do botão Abrir; a sugestão de criar conta; o Reabrir (R26-9). Confirmar em aparelho real (T134). |
| **Safari apaga o `localStorage` depois de 7 dias sem visita.** | O cookie é o registro principal (8.5). |
| **Trocar de domínio depois de ligar as contas.** | Sessões, endereços de volta do OAuth e links de e-mail quebram. Escolha o domínio antes da T134. |
| **Cota grátis da Neon.** Sessões e convites escrevem no banco. | A sessão renova no máximo uma vez por dia; não grave "visto por último" em cada página. |
| **E-mail no spam.** | Gmail com senha de app ou Brevo com remetente verificado; com domínio, SPF e DKIM. |
| **A Meta mudar a Graph API.** | A versão numa constante só (11.4). Se o login do Facebook quebrar, o resto continua. |
| **LGPD.** Conta e rótulos de convite são dados pessoais. | A T132 atualiza a privacidade; apagar a conta existe (R26-6); nada de IP guardado. A R-15 precisa da sua leitura de novo. |

---

## 16. Fora do escopo do M9

Não implemente; se parecer necessário, registre em `DUVIDAS.md`.

- Trocar o e-mail de uma conta que já tem e-mail.
- Login por link mágico (sem senha), Apple, GitHub ou outros provedores.
- Autenticação em dois fatores.
- Foto de perfil (o Google manda, mas não guardamos: privacidade e imagens externas).
- Convite para mais de uma pessoa no mesmo código, ou convite com validade em dias.
- Avisar quem cria por e-mail quando um convite é aberto.
- Coautoria (duas contas editando a mesma playlist).
- Gerar um novo link de edição (girar o token) pela conta.
- Painel de moderação de contas no `/admin`.
- Captcha.
