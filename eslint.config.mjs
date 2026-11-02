import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Fora do app: protótipo estático, spike de aparelhos e artefatos gerados.
    "mockup/**",
    "spikes/**",
    "coverage/**",
    "drizzle/**",
    "playwright-report/**",
    "test-results/**",
    // Worktrees de agentes (cópias inteiras do repositório, com o `.next` delas).
    ".claude/**",
  ]),

  // Fronteiras de 02-arquitetura.md
  {
    files: ["src/core/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "next",
                "next/*",
                "react",
                "react-dom",
                "drizzle-orm",
                "drizzle-orm/*",
                "postgres",
                "web-push",
              ],
              message: "src/core é puro.",
            },
            {
              group: ["@/server/*", "@/app/*", "@/components/*"],
              message: "src/core não depende de camadas externas.",
            },
          ],
        },
      ],
      "no-restricted-globals": ["error", { name: "fetch", message: "Sem I/O no core." }],
      "no-restricted-properties": [
        "error",
        { object: "process", property: "env", message: "Configuração entra por parâmetro." },
        { object: "Date", property: "now", message: "Receba `now` por parâmetro." },
        { object: "Math", property: "random", message: "Use RandomSource (core/random.ts)." },
      ],
    },
  },
  {
    files: ["src/server/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["react", "react-dom"], message: "src/server não usa React." },
            {
              group: ["@/components/*", "@/app/*"],
              message: "src/server não depende da interface.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            // `**/server/**` pega o alias (`@/server/…`) e o caminho relativo (`../../server/…`). Um
            // `!…/views/*` depois de `…/server/*` não reinclui nada: o diretório já foi excluído.
            {
              group: ["**/server/**", "!**/server/views", "!**/server/views/**"],
              message: "Componentes não acessam o servidor.",
            },
            {
              group: ["**/server/views/**"],
              allowTypeImports: true,
              message: "Componentes só importam tipos de src/server/views (use `import type`).",
            },
          ],
        },
      ],
    },
  },

  // As rotas e páginas do ouvinte chegam aos dados só por `services` e `views` (`toListenerView` é o único
  // portão do anti-spoiler): `repos` e `db` direto pulariam a view. O tipo do esquema pode.
  {
    files: ["src/app/p/**/*.{ts,tsx}", "src/app/api/p/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/server/repos/**", "**/server/db/**"],
              allowTypeImports: true,
              message:
                "As rotas do ouvinte usam `services` e `views`, não o banco: `toListenerView` é o único portão dos dados.",
            },
          ],
        },
      ],
    },
  },

  // `seededRandom` é previsível: serve para teste, nunca para token, slug ou embaralhamento de verdade.
  // Regra à parte (a do TypeScript) para não ser apagada pelos blocos de cima, que também configuram
  // `no-restricted-imports` e, no ESLint, o último bloco vence sem mesclar.
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}", "src/server/test/**"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/random"],
              importNamePattern: "^seededRandom$",
              message: "`seededRandom` é só de teste: em código de produção use `cryptoRandom`.",
            },
          ],
        },
      ],
    },
  },
]);

export default eslintConfig;
