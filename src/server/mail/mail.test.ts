import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createT, LOCALES } from "../../i18n";
import { resetEnvForTests } from "../env";

const nodemailerMock = vi.hoisted(() => {
  const sendMail = vi.fn(async () => ({}));
  const createTransport = vi.fn(() => ({ sendMail }));
  return { sendMail, createTransport };
});
vi.mock("nodemailer", () => ({ default: { createTransport: nodemailerMock.createTransport } }));

import { resetMailerForTests, sendMail, type Mail } from "./transport";
import { alreadyRegistered, resetLink, resetPassword, verifyEmail, verifyLink } from "./templates";

const DATABASE_URL = "postgres://sereno:sereno@127.0.0.1:5432/sereno";
const SMTP = "smtps://usuario:SENHA-SECRETA@smtp.exemplo.com:465";
const FROM = "Sereno <no-reply@exemplo.com>";
const KEYS = ["SMTP_URL", "MAIL_FROM", "SERENO_FAKE_MAIL", "NODE_ENV", "PUBLIC_URL"];

function configure(vars: Record<string, string> = {}) {
  vi.stubEnv("DATABASE_URL", DATABASE_URL);
  for (const key of KEYS) vi.stubEnv(key, undefined);
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", undefined);
  for (const [key, value] of Object.entries(vars)) vi.stubEnv(key, value);
  resetEnvForTests();
}

const mail: Mail = {
  to: "ana@exemplo.com",
  subject: "Assunto",
  text: "Corpo em texto",
  html: "<p>Corpo em HTML</p>",
};

let dir: string;

beforeEach(async () => {
  configure();
  resetMailerForTests();
  nodemailerMock.sendMail.mockClear();
  nodemailerMock.createTransport.mockClear();
  dir = await mkdtemp(path.join(tmpdir(), "sereno-mail-"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  resetEnvForTests();
  await rm(dir, { recursive: true, force: true });
});

describe("sendMail com o e-mail falso", () => {
  it("grava o e-mail como JSON na pasta, que nasce sozinha", async () => {
    configure({ SERENO_FAKE_MAIL: "1" });
    const target = path.join(dir, "ainda", "nao-existe");
    await sendMail(mail, target);
    const files = await readdir(target);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-[0-9a-f]{8}\.json$/);
    expect(JSON.parse(await readFile(path.join(target, files[0]!), "utf8"))).toEqual(mail);
    expect(nodemailerMock.createTransport).not.toHaveBeenCalled();
  });

  it("cada e-mail é um arquivo, mesmo no mesmo milissegundo", async () => {
    configure({ SERENO_FAKE_MAIL: "1" });
    await Promise.all(Array.from({ length: 20 }, () => sendMail(mail, dir)));
    expect(await readdir(dir)).toHaveLength(20);
  });

  it("vale mais que o SMTP: em dev nunca sai e-mail de verdade", async () => {
    configure({ SERENO_FAKE_MAIL: "1", SMTP_URL: SMTP, MAIL_FROM: FROM });
    await sendMail(mail, dir);
    expect(await readdir(dir)).toHaveLength(1);
    expect(nodemailerMock.sendMail).not.toHaveBeenCalled();
  });

  it("em produção é ignorado: sem SMTP, falha em vez de gravar um arquivo", async () => {
    configure({ SERENO_FAKE_MAIL: "1", NODE_ENV: "production" });
    await expect(sendMail(mail, dir)).rejects.toThrow(/SMTP_URL/);
    expect(await readdir(dir)).toHaveLength(0);
  });
});

describe("sendMail por SMTP", () => {
  it("manda com o remetente configurado e guarda o transporte", async () => {
    configure({ SMTP_URL: SMTP, MAIL_FROM: FROM });
    await sendMail(mail, dir);
    await sendMail({ ...mail, to: "bia@exemplo.com" }, dir);

    expect(nodemailerMock.createTransport).toHaveBeenCalledTimes(1);
    expect(nodemailerMock.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        url: SMTP,
        connectionTimeout: expect.any(Number),
        greetingTimeout: expect.any(Number),
        socketTimeout: expect.any(Number),
      }),
    );
    expect(nodemailerMock.sendMail).toHaveBeenCalledTimes(2);
    expect(nodemailerMock.sendMail).toHaveBeenNthCalledWith(1, {
      from: FROM,
      to: "ana@exemplo.com",
      subject: "Assunto",
      text: "Corpo em texto",
      html: "<p>Corpo em HTML</p>",
    });
    expect(nodemailerMock.sendMail).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ to: "bia@exemplo.com" }),
    );
    expect(await readdir(dir)).toHaveLength(0); // não grava arquivo
  });

  it("o erro do servidor de e-mail sobe para quem chamou", async () => {
    configure({ SMTP_URL: SMTP, MAIL_FROM: FROM });
    nodemailerMock.sendMail.mockRejectedValueOnce(new Error("conexão recusada"));
    await expect(sendMail(mail, dir)).rejects.toThrow("conexão recusada");
  });

  it("sem SMTP nem e-mail falso, lança um erro que não traz segredo nem endereço", async () => {
    await expect(sendMail(mail, dir)).rejects.toThrow(/SMTP_URL com MAIL_FROM/);
    const error = await sendMail(mail, dir).catch((e: Error) => e);
    expect((error as Error).message).not.toContain("ana@exemplo.com");
    expect(nodemailerMock.createTransport).not.toHaveBeenCalled();
  });
});

describe("modelos", () => {
  const url = "https://sereno.exemplo.com/verificar-email?token=abc123&next=%2Fc%2Fx";
  const templates = [
    ["verifyEmail", verifyEmail],
    ["resetPassword", resetPassword],
    ["alreadyRegistered", alreadyRegistered],
  ] as const;

  describe.each(templates)("%s", (_name, build) => {
    it.each(LOCALES)("em %s: assunto, texto e HTML com o link", (locale) => {
      const body = build(locale, url);
      expect(body.subject.length).toBeGreaterThan(5);
      expect(body.subject.length).toBeLessThanOrEqual(70);
      expect(body.text).toContain(url);
      expect(body.text.endsWith("\n")).toBe(true);
      expect(body.text).toContain(createT(locale)("mail.footer"));
      // O HTML põe o link no atributo e no texto, com & escapado.
      expect(body.html).toContain(`href="${url.replaceAll("&", "&amp;")}"`);
      expect(body.html).toContain(`<html lang="${locale}">`);
      for (const part of [body.subject, body.text, body.html]) expect(part).not.toMatch(/\{\w+\}/);
    });

    it("o assunto não leva o link nem nome de ninguém, e as três línguas diferem", () => {
      const subjects = LOCALES.map((locale) => build(locale, url).subject);
      expect(new Set(subjects).size).toBe(LOCALES.length);
      for (const subject of subjects) expect(subject).not.toContain("http");
    });
  });

  it("o texto de cada modelo diz o prazo e o que fazer se não foi a pessoa", () => {
    expect(verifyEmail("pt-BR", url).text).toContain("24 horas");
    expect(resetPassword("pt-BR", url).text).toContain("1 hora");
    expect(verifyEmail("en", url).text).toContain("24 hours");
    expect(resetPassword("es", url).text).toContain("1 hora");
    expect(alreadyRegistered("pt-BR", url).text).toContain("já tem uma conta");
  });

  it("escapa o HTML: um link com aspas e tags não vira marcação", () => {
    const hostile = "https://x.test/?a=\"><script>alert(1)</script>&b='1'";
    const { html } = verifyEmail("pt-BR", hostile);
    expect(html).not.toContain("<script>");
    expect(html).not.toContain('"><script>');
    expect(html).not.toContain('a="');
    expect(html).toContain("&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;&amp;b=&#39;1&#39;");
  });
});

describe("links", () => {
  beforeEach(() => configure({ PUBLIC_URL: "https://sereno.exemplo.com/" }));

  it("começam com o endereço da instância", () => {
    expect(verifyLink("tok123")).toBe("https://sereno.exemplo.com/verificar-email?token=tok123");
    expect(resetLink("tok123")).toBe("https://sereno.exemplo.com/redefinir-senha?token=tok123");
    for (const link of [verifyLink("t"), resetLink("t")])
      expect(link.startsWith("https://sereno.exemplo.com/")).toBe(true);
  });

  it("sem PUBLIC_URL, o endereço de desenvolvimento", () => {
    configure();
    expect(verifyLink("t").startsWith("http://127.0.0.1:3000/verificar-email?")).toBe(true);
  });

  it("o `next` vai junto só se for um caminho deste site e não o padrão", () => {
    expect(verifyLink("t", "/c/abc")).toBe(
      "https://sereno.exemplo.com/verificar-email?token=t&next=%2Fc%2Fabc",
    );
    for (const next of [
      "/conta",
      undefined,
      "",
      "//mal.com",
      "https://mal.com",
      "/a\nb",
      "javascript:x",
    ]) {
      expect(verifyLink("t", next)).toBe("https://sereno.exemplo.com/verificar-email?token=t");
    }
  });
});

describe("a pasta do e-mail falso e o rastreamento do build", () => {
  it("o caminho dinâmico da pasta leva `turbopackIgnore`: sem isso, o build rastreia o projeto inteiro (e o .env) para a saída", async () => {
    // O Turbopack avisa ("Dynamic filesystem access causes tracing of the whole project") e leva para `.next/standalone` o
    // projeto todo: docs, e2e, mockup, o código-fonte e arquivos locais. A pasta do e-mail falso só existe em dev e teste.
    const source = await readFile(path.join(process.cwd(), "src/server/mail/transport.ts"), "utf8");
    expect(source).toMatch(/path\.resolve\(\/\*\s*turbopackIgnore:\s*true\s*\*\/\s*fakeDir\)/);
  });
});
