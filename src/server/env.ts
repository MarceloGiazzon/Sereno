import { z } from "zod";

const bool = z
  .enum(["0", "1"])
  .default("0")
  .transform((v) => v === "1");

const schema = z.object({
  DATABASE_URL: z.url(),
  /** Conexão direta da Neon (a `DATABASE_URL` dela passa pelo pooler); as migrations preferem esta. */
  DATABASE_URL_UNPOOLED: z.url().optional(),
  PUBLIC_URL: z.url().optional(),
  CREATOR_INVITE_CODE: z.string().min(4).optional(),
  /** Com o código definido, ele só passa a ser pedido quando a instância já tem este número de playlists (0: sempre). */
  CREATOR_INVITE_FREE_PLAYLISTS: z.coerce.number().int().min(0).max(1_000_000).default(0),
  ADMIN_TOKEN: z.string().min(24).optional(),
  /** Quem opera esta instância e como falar com a pessoa: aparecem na página de privacidade. */
  OPERATOR_NAME: z.string().trim().max(120).optional(),
  CONTACT_EMAIL: z.string().trim().max(200).optional(),
  ALLOW_SHORT_DAYS: bool,
  /** `1` bloqueia as respostas ao bilhete em toda a instância, mesmo nas playlists que as ligaram (T78). */
  REPLIES_DISABLED: bool,
  SPOTIFY_OG_METADATA: z
    .enum(["0", "1"])
    .default("1")
    .transform((v) => v === "1"),
  RUN_MIGRATIONS_ON_START: bool,
  INTERNAL_SCHEDULER: z.enum(["0", "1"]).optional(),
  CRON_SECRET: z.string().optional(),
  SERENO_TEST_CLOCK: bool,
  SERENO_FAKE_OEMBED: bool,
  /** Contas (M9, ADR 0005). Cada forma de entrar só existe se estiver configurada; os pares vêm juntos. */
  SMTP_URL: z
    .url()
    .refine((value) => /^smtps?:\/\//i.test(value), {
      message: "SMTP_URL deve começar com smtp:// ou smtps://",
    })
    .optional(),
  MAIL_FROM: z.string().trim().min(3).max(200).optional(),
  AUTH_GOOGLE_ID: z.string().trim().min(1).max(300).optional(),
  AUTH_GOOGLE_SECRET: z.string().trim().min(1).max(300).optional(),
  AUTH_FACEBOOK_ID: z.string().trim().min(1).max(300).optional(),
  AUTH_FACEBOOK_SECRET: z.string().trim().min(1).max(300).optional(),
  /** `1` só deixa criar playlist quem está logado (R26-10). Sem nenhuma forma de entrar configurada, ninguém cria. */
  CREATE_REQUIRES_ACCOUNT: bool,
  /** Só em dev e teste (ignoradas em produção): e-mail gravado em `.sereno-mail/` e provedor OAuth falso. */
  SERENO_FAKE_MAIL: bool,
  SERENO_FAKE_OAUTH: bool,
  VERCEL: z.string().optional(),
  VERCEL_PROJECT_PRODUCTION_URL: z.string().optional(),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

/** Pares que vêm juntos: um sem o outro é erro de inicialização. A mensagem diz só o nome que falta. */
const PAIRS = [
  ["SMTP_URL", "MAIL_FROM"],
  ["AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET"],
  ["AUTH_FACEBOOK_ID", "AUTH_FACEBOOK_SECRET"],
] as const;

const checkedSchema = schema.superRefine((raw, ctx) => {
  for (const [first, second] of PAIRS) {
    const hasFirst = raw[first] !== undefined;
    const hasSecond = raw[second] !== undefined;
    if (hasFirst === hasSecond) continue;
    const missing = hasFirst ? second : first;
    const present = hasFirst ? first : second;
    ctx.addIssue({
      code: "custom",
      path: [missing],
      message: `${missing} é obrigatória junto com ${present}`,
    });
  }
});

let cached: ReturnType<typeof build> | undefined;

/** Variável vazia (`CRON_SECRET=` no .env, ou no compose) vale como não definida. */
function withoutEmpty(source: NodeJS.ProcessEnv): Record<string, string> {
  const entries = Object.entries(source).filter(
    (entry): entry is [string, string] => entry[1] !== undefined && entry[1] !== "",
  );
  return Object.fromEntries(entries);
}

function build() {
  const raw = checkedSchema.parse(withoutEmpty(process.env));
  const publicUrl =
    raw.PUBLIC_URL ??
    (raw.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${raw.VERCEL_PROJECT_PRODUCTION_URL}`
      : "http://127.0.0.1:3000");
  const production = raw.NODE_ENV === "production";
  return {
    ...raw,
    publicUrl: publicUrl.replace(/\/$/, ""),
    internalScheduler: raw.INTERNAL_SCHEDULER ? raw.INTERNAL_SCHEDULER === "1" : raw.VERCEL !== "1",
    testClock: raw.SERENO_TEST_CLOCK && !production,
    fakeOembed: raw.SERENO_FAKE_OEMBED && !production,
    fakeMail: raw.SERENO_FAKE_MAIL && !production,
    fakeOauth: raw.SERENO_FAKE_OAUTH && !production,
  };
}

export function env() {
  return (cached ??= build());
}

/** Zera o cache de `env()`. Uso exclusivo de testes. */
export function resetEnvForTests() {
  cached = undefined;
}
