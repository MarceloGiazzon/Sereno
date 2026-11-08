# Sereno

**[English](README.md)** · **[Português](README.pt-BR.md)** · **[Español](README.es.md)**

Uma playlist em que o ouvinte recebe **uma música por dia**.

Quem cria cola links do YouTube ou do Spotify e escreve um bilhete para cada faixa. Quem ouve abre um link, sem conta e sem instalar nada: vê a faixa de hoje com o bilhete e, de olho no relógio, o bilhete da próxima faixa **se organizando aos poucos** nas 24 horas antes da liberação. Da música em si, nem o título aparece antes da hora.

![A página de apresentação do Sereno: o bilhete da próxima faixa em três momentos, embaralhado, na metade e inteiro](docs/media/sobre-pt-BR.png)

<!-- 🧑 Gravar o GIF do bilhete se organizando em docs/media/sereno.gif (390 px de largura) e pôr aqui:
![O bilhete da próxima faixa se organizando](docs/media/sereno.gif)
-->

- **Zero cadastro.** Quem cria recebe um link secreto de edição; quem ouve só abre o link público.
- **Zero chaves.** Nenhuma conta ou chave de API de terceiros. A única variável obrigatória é `DATABASE_URL`.
- **Sem spoiler por construção.** Uma faixa fechada não chega ao navegador de ninguém: nem título, nem artista, nem capa, nem link, nem o texto do bilhete. O tempo é decidido no servidor.
- **Só links.** O Sereno não hospeda áudio nem coloca player na página; ele abre a música no app do YouTube ou do Spotify do próprio ouvinte.
- Letra e tradução, calendário (`.ics`), aviso por push, modo presente (cada ouvinte começa no seu dia 1), idiomas pt-BR, español e English.
- Exportar, duplicar e importar; encarte para ler e imprimir; feed Atom; epílogo; responder ao bilhete; temas por playlist.

## Suba a sua instância

Qualquer pessoa pode hospedar o Sereno. Os passos completos estão em **[docs/self-hosting.md](docs/self-hosting.md)**.

**Na Vercel, de graça** (com um banco Neon; o aviso push sai no instante de cada faixa pela Vercel Queues, em beta, e um cron diário é a rede de segurança):

[![Deploy na Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/MarceloGiazzon/Sereno)

Ao importar, defina `CRON_SECRET` e `ENABLE_EXPERIMENTAL_COREPACK=1`. O primeiro deploy falha sem banco: crie-o em **Storage → Neon** (só no ambiente Production) e faça o redeploy. `PUBLIC_URL` é recomendada para fixar o domínio (o guia explica).

**Numa VPS com Docker** (HTTPS automático com Caddy e avisos push no horário certo):

```bash
git clone https://github.com/MarceloGiazzon/Sereno.git && cd Sereno/deploy
printf "DOMAIN=sereno.seudominio.com\nPOSTGRES_PASSWORD=%s\n" "$(openssl rand -hex 24)" > .env
docker compose -f docker-compose.prod.yml up -d --build
```

O DNS do domínio precisa apontar para a VPS antes de subir. Para ver o produto funcionando em meia hora, o guia traz uma playlist de demonstração em que cada "dia" dura 5 minutos (`scripts/examples/demo.json`).

## Desenvolvimento

Requisitos: Node 24 (`.nvmrc`), pnpm 10 e Docker (para o Postgres).

```bash
pnpm install
cp .env.example .env
pnpm db:up          # Postgres de desenvolvimento
pnpm db:migrate
pnpm dev            # http://127.0.0.1:3000 (use 127.0.0.1, não localhost)
```

| Comando | O que faz |
|---|---|
| `pnpm verify` | lint, typecheck e testes unitários (rode antes de cada commit) |
| `pnpm test:int` | testes de integração, contra o banco |
| `pnpm test:e2e` | testes de ponta a ponta (Playwright), com o relógio controlado |
| `pnpm perf` | build de produção e orçamento de desempenho (Lighthouse CI) |
| `pnpm seed:json <arquivo>` | cria uma playlist a partir de um JSON (exemplos em `scripts/examples/`) |
| `pnpm db:generate` / `pnpm db:migrate` | gera e aplica migrations |

Quem escreve código aqui (pessoa ou agente) deve ler o [AGENTS.md](AGENTS.md). O plano de implementação, o progresso e as dúvidas em aberto estão em [docs/implementacao/](docs/implementacao/README.md).

## Arquitetura em 10 linhas

1. Um único app **Next.js 16** (App Router, React 19, TypeScript) e um **PostgreSQL** com Drizzle. Sem monorepo e sem serviços externos; na Vercel, o aviso exato usa a Vercel Queues (beta) da própria plataforma.
2. `src/core/` é **puro**: calendário de liberação, motor do bilhete embaralhado, leitura de links. Não importa `next`, `react`, banco nem relógio; recebe `now` como parâmetro.
3. `src/server/` tem o acesso ao banco, os serviços (criar, editar, ouvir), as rotas de API e os jobs (aviso push, checagem de links).
4. Os dados do ouvinte saem **somente** de `toListenerView()`, que decide o que já pode ser mostrado. Páginas, JSON, feed, encarte, imagem de compartilhamento, `.ics` e push passam por ela.
5. O bilhete em revelação é calculado no servidor a cada consulta; o cliente só anima o que recebeu.
6. Quem cria é identificado por um token longo no link; o banco guarda só o hash. Quem ouve no modo presente tem um cookie anônimo.
7. `src/components/` e `src/styles/` implementam o protótipo de `mockup/`, em CSS próprio, sem Tailwind nem biblioteca de componentes.
8. Textos da interface passam por `t()` (`src/i18n/`), em três idiomas.
9. Os testes incluem uma E2E obrigatória que baixa todas as saídas públicas com o relógio antes da liberação e exige que nada da faixa fechada apareça.
10. A instância sobe com Docker Compose (app, Postgres, Caddy) ou na Vercel; o app roda os próprios jobs, ou a Vercel os chama por cron.

## Decisões de arquitetura

- [ADR 0001 · Stack: Next.js + PostgreSQL + Drizzle](docs/adr/0001-stack.md)
- [ADR 0002 · Modelo anti-spoiler](docs/adr/0002-anti-spoiler.md)
- [ADR 0003 · Só links e zero cadastro](docs/adr/0003-so-links-zero-cadastro.md)
- [ADR 0004 · Um único app em vez de monorepo](docs/adr/0004-app-unico.md)

## Licença

[MIT](LICENSE).
