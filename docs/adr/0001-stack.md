# ADR 0001 · Stack: Next.js + PostgreSQL + Drizzle

- **Status:** aceita · 28/10/2026
- **Contexto completo:** [AnaliseInicial/analise-critica-tech-stack_claude-opus.md](../../AnaliseInicial/analise-critica-tech-stack_claude-opus.md), revisão 3, §5 a §8

## Contexto

O Sereno é um site mobile-first de conteúdo, com duas partes interativas (o bilhete em revelação e o editor). Ele precisa de:
- HTML renderizado no servidor, para as prévias de compartilhamento;
- controle de acesso por tempo no servidor;
- instâncias que qualquer pessoa sobe sem chaves de terceiros.

O projeto também serve de portfólio para um arquiteto com histórico forte em Java e Python.

## Decisão

- **Next.js 16** (App Router) com **TypeScript** estrito, em **um único app** (ver ADR 0004).
- **PostgreSQL 17** com **Drizzle ORM** e o driver `postgres`.
- **Sem biblioteca de autenticação** (ver ADR 0003).
- CSS puro portado do protótipo; nenhuma biblioteca de UI.
- Instância com Docker (VPS) ou com Vercel + Neon.

## Alternativas consideradas

SvelteKit (7,70), Astro com ilha Svelte (7,55), Nuxt (7,45), Next.js + Supabase (6,85), React SPA + Spring Boot (6,00), Phoenix LiveView (5,70) e app nativo (4,00). As notas e os critérios estão na análise.

## Consequências

- **Positivas:** o maior ecossistema e mercado; um só idioma de ponta a ponta; Postgres puro, sem lock-in; `docker compose up` para contribuidores.
- **Negativas:**
  - a complexidade do App Router e do RSC, cuja superfície já teve CVEs graves (é preciso manter a versão atualizada);
  - o React não tem FLIP nativo (o componente faz à mão);
  - o cron da Vercel Hobby é diário.
