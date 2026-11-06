import { defineConfig } from "@playwright/test";

const BASE_URL = "http://127.0.0.1:3000";

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  // Todas as specs falam com o mesmo servidor e o mesmo banco; cada uma semeia a própria playlist.
  fullyParallel: false,
  workers: 1,
  // As asserções esperam até 10 s, e não os 5 s do padrão: numa rodada de 137 testes com a máquina ocupada o `next dev` às vezes
  // leva mais de 5 s para responder (um teste que leva 7 s levou 22 s e perdeu por isso, e passou 8 de 8 sozinho).
  expect: { timeout: 10_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE_URL,
    viewport: { width: 390, height: 844 },
    locale: "pt-BR",
    trace: "retain-on-failure",
    // O Google Chrome do sistema (o runner do GitHub também tem). Para usar o Chromium do
    // Playwright, rode `pnpm exec playwright install chromium` e defina E2E_BUNDLED_CHROMIUM=1.
    ...(process.env.E2E_BUNDLED_CHROMIUM ? {} : { channel: "chrome" }),
  },
  webServer: {
    // O relógio de teste (`x-sereno-now`) é ignorado com NODE_ENV=production, e `next start`
    // sempre roda em produção; por isso o servidor dos E2E é o `next dev`.
    command: "pnpm dev",
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      SERENO_TEST_CLOCK: "1",
      ALLOW_SHORT_DAYS: "1",
      SERENO_FAKE_OEMBED: "1",
      // Contas (M9): o e-mail vira um arquivo em `.sereno-mail/`, que os testes leem (`e2e/mail.ts`). Um servidor
      // já no ar (`reuseExistingServer`) sem esta variável responde 404 nas rotas de conta.
      SERENO_FAKE_MAIL: "1",
      // Google e Facebook viram um provedor falso local (`/api/auth/fake/*`), para nenhum teste sair da máquina.
      SERENO_FAKE_OAUTH: "1",
    },
  },
});
