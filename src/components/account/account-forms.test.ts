import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createT } from "@/i18n";
import { ForgotForm } from "./ForgotForm";
import { LoginForm } from "./LoginForm";
import { ResetForm } from "./ResetForm";
import { SignupForm } from "./SignupForm";
import { VerifyButton } from "./VerifyButton";
import { forgotLabels, loginLabels, resetLabels, signupLabels, verifyLabels } from "./labels";

// A marcação das telas de conta: o que o navegador (e o leitor de tela) recebem antes de qualquer toque. O que
// acontece depois do toque (erros ao lado do campo, botão ocupado, navegação) está em e2e/account-password.spec.ts.
const t = createT("pt-BR");
const render = (element: Parameters<typeof renderToStaticMarkup>[0]) =>
  renderToStaticMarkup(element);

const inputOf = (html: string, id: string) =>
  html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))![0];

describe("LoginForm", () => {
  const html = render(
    createElement(LoginForm, {
      labels: loginLabels(t),
      next: "/p/doze",
      links: { forgot: "/esqueci-senha", create: "/criar-conta?next=%2Fp%2Fdoze" },
      notice: null,
    }),
  );

  it("e-mail e senha com o autocomplete certo, ligados ao rótulo", () => {
    const email = inputOf(html, "login-email");
    expect(email).toContain('type="email"');
    expect(email).toMatch(/autocomplete="email"/i);
    expect(html).toMatch(/<label[^>]*for="login-email"[^>]*>E-mail<\/label>/);
    const password = inputOf(html, "login-password");
    expect(password).toContain('type="password"');
    expect(password).toMatch(/autocomplete="current-password"/i);
    expect(html).toMatch(/<label[^>]*for="login-password"[^>]*>Senha<\/label>/);
  });

  it("o formulário não usa a validação do navegador (os erros são nossos, ao lado do campo)", () => {
    expect(html).toMatch(/novalidate/i);
  });

  it("“Mostrar” a senha é um botão que não envia o formulário, com o estado em aria-pressed", () => {
    expect(html).toMatch(
      /<button[^>]*class="btn btn--ghost btn--sm"[^>]*type="button"[^>]*aria-pressed="false"[^>]*aria-controls="login-password"[^>]*aria-label="Mostrar a senha"[^>]*>Mostrar<\/button>/,
    );
  });

  it("tem o botão de entrar, “Esqueci a senha” e “Criar conta” com o caminho de volta", () => {
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>Entrar<\/button>/);
    // Dois botões de largura toda (alvo de toque de 44 px), não links soltos de uma linha.
    expect(html).toContain(
      '<a class="btn btn--ghost btn--block" href="/esqueci-senha">Esqueci a senha</a>',
    );
    expect(html).toContain(
      '<a class="btn btn--block" href="/criar-conta?next=%2Fp%2Fdoze">Criar conta</a>',
    );
  });

  it("sem aviso e sem erro na primeira tela", () => {
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain("aria-invalid");
  });

  it("o aviso de uma volta de login com Google ou Facebook aparece como alerta", () => {
    const withNotice = render(
      createElement(LoginForm, {
        labels: loginLabels(t),
        next: "/conta",
        links: { forgot: "/esqueci-senha", create: "/criar-conta" },
        notice: "Você cancelou a entrada.",
      }),
    );
    expect(withNotice).toContain('role="alert"');
    expect(withNotice).toContain("Você cancelou a entrada.");
  });
});

describe("SignupForm", () => {
  const html = render(
    createElement(SignupForm, { labels: signupLabels(t), next: undefined, loginHref: "/entrar" }),
  );

  it("nome, e-mail e senha nova com o autocomplete certo", () => {
    expect(inputOf(html, "signup-name")).toMatch(/autocomplete="name"/i);
    expect(inputOf(html, "signup-name")).toMatch(/maxlength="60"/i);
    expect(inputOf(html, "signup-email")).toContain('type="email"');
    expect(inputOf(html, "signup-email")).toMatch(/autocomplete="email"/i);
    expect(inputOf(html, "signup-password")).toContain('type="password"');
    expect(inputOf(html, "signup-password")).toMatch(/autocomplete="new-password"/i);
  });

  it("a dica da senha e a do nome estão ligadas aos campos por aria-describedby", () => {
    expect(inputOf(html, "signup-password")).toContain('aria-describedby="signup-password-hint"');
    expect(html).toContain('id="signup-password-hint"');
    expect(html).toContain("De 8 a 128 caracteres.");
    expect(inputOf(html, "signup-name")).toContain('aria-describedby="signup-name-hint"');
  });

  it("tem “Criar conta” e o link “Já tenho conta”", () => {
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>Criar conta<\/button>/);
    expect(html).toContain(
      '<a class="btn btn--ghost btn--block" href="/entrar">Já tenho conta</a>',
    );
  });
});

describe("VerifyButton", () => {
  it("é só um botão: abrir a página não confirma nada (D10)", () => {
    const html = render(
      createElement(VerifyButton, {
        labels: verifyLabels(t),
        token: "k7Qx9mPz2LwRa1B2c3D4e5F6",
        next: undefined,
        loginHref: "/entrar",
      }),
    );
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>Confirmar meu e-mail<\/button>/);
    expect(html).not.toContain("<form");
    expect(html).not.toContain('role="alert"');
  });
});

describe("ForgotForm", () => {
  const html = render(createElement(ForgotForm, { labels: forgotLabels(t), loginHref: "/entrar" }));
  it("pede só o e-mail, e leva de volta a Entrar", () => {
    expect(inputOf(html, "forgot-email")).toContain('type="email"');
    expect(inputOf(html, "forgot-email")).toMatch(/autocomplete="email"/i);
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>Enviar o link<\/button>/);
    expect(html).toContain(
      '<a class="btn btn--ghost btn--block" href="/entrar">Voltar para Entrar</a>',
    );
  });
});

describe("ResetForm", () => {
  const html = render(
    createElement(ResetForm, {
      labels: resetLabels(t),
      token: "k7Qx9mPz2LwRa1B2c3D4e5F6",
      forgotHref: "/esqueci-senha",
    }),
  );
  it("duas senhas novas, as duas com new-password, cada uma com o seu botão de mostrar", () => {
    for (const id of ["reset-password", "reset-repeat"]) {
      expect(inputOf(html, id)).toContain('type="password"');
      expect(inputOf(html, id)).toMatch(/autocomplete="new-password"/i);
      expect(html).toContain(`aria-controls="${id}"`);
    }
    expect(html).toMatch(/<label[^>]*for="reset-repeat"[^>]*>Repita a nova senha<\/label>/);
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>Salvar<\/button>/);
  });
});

describe("textos nas três línguas", () => {
  it("cada formulário monta os rótulos em es e en sem sobrar chave crua", () => {
    for (const locale of ["es", "en"] as const) {
      const tr = createT(locale);
      const all = JSON.stringify([
        loginLabels(tr),
        signupLabels(tr),
        verifyLabels(tr),
        forgotLabels(tr),
        resetLabels(tr),
      ]);
      expect(all, locale).not.toMatch(/"auth\./);
    }
    expect(loginLabels(createT("en")).submit).toBe("Sign in");
    expect(loginLabels(createT("es")).forgot).toBe("Olvidé la contraseña");
  });
});
