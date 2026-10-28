# ADR 0004 · Um único app em vez de monorepo

- **Status:** aceita · 28/10/2026

## Contexto

A análise sugeria um monorepo pnpm (`apps/web`, `packages/core`, `packages/db`). A implementação será feita em boa parte por uma IA de código menos potente, para quem workspaces, `transpilePackages` e caminhos entre pacotes são fonte frequente de erro.

## Decisão

- **Um único pacote Next.js.** O domínio fica em `src/core/`, com as mesmas garantias de pureza, aplicadas pelo **ESLint** (`no-restricted-imports`, `no-restricted-properties`) em vez de pela fronteira de pacote.
- `src/server/` concentra I/O e regras; `src/components/` só importa tipos do servidor.

## Consequências

- **Positivas:** um `package.json`, um `tsconfig` e um build; menos configuração; a mesma testabilidade do núcleo.
- **Negativas:** a fronteira depende de lint, não do compilador. Se um dia o núcleo for publicado como pacote npm, será preciso extraí-lo, o que é fácil, porque ele já não tem dependências do app.
