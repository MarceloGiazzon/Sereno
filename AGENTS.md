# AGENTS.md — regras para quem implementa o Sereno

Este arquivo vale para qualquer agente de IA (ou pessoa) que escreva código neste repositório. Leia inteiro antes da primeira tarefa.

## Onde está tudo

- **Plano de implementação:** [docs/implementacao/README.md](docs/implementacao/README.md). Comece por ele.
- **Tarefas, em ordem:** [docs/implementacao/10-tarefas.md](docs/implementacao/10-tarefas.md)
- **Contas e convites (M9, T113 a T134):** [docs/implementacao/12-contas-e-convites.md](docs/implementacao/12-contas-e-convites.md). É o plano inteiro do M9; leia-o uma vez antes da T113.
- **Progresso:** [docs/implementacao/PROGRESSO.md](docs/implementacao/PROGRESSO.md), que você atualiza ao terminar cada tarefa
- **Dúvidas:** [docs/implementacao/DUVIDAS.md](docs/implementacao/DUVIDAS.md), onde você registra o que não souber decidir
- **Revisões da pessoa:** [docs/implementacao/REVISOES.md](docs/implementacao/REVISOES.md). Tudo que depende de uma pessoa, ou foi decidido provisoriamente para não parar, entra aí ao fechar a tarefa. Não espere a resposta: siga adiante com a decisão em vigor.
- **Protótipo visual (fonte de verdade da interface):** [mockup/](mockup/)
- **Decisões de arquitetura:** [docs/adr/](docs/adr/)

## Como trabalhar

1. **Uma tarefa por vez**, na ordem de `10-tarefas.md`. Não adiante tarefas futuras.
2. Antes de codar, leia as seções citadas no campo **"Ler antes"** da tarefa.
3. Crie ou altere **apenas** os arquivos listados na tarefa. Se precisar de outro, explique o motivo no commit.
4. Ao terminar, rode `pnpm verify` (lint, typecheck e testes). **A tarefa só termina com tudo verde.**
5. Marque a tarefa em `PROGRESSO.md` e faça **um commit por tarefa**: `T13: calendário de liberação`.
6. **Se travar ou ficar em dúvida, pare e registre em `DUVIDAS.md`.** Não invente requisito.

## Regras que não podem ser quebradas

1. **Anti-spoiler.** Nada que revele uma faixa ainda não liberada pode chegar ao navegador: título, artista, capa, IDs ou links do YouTube e do Spotify, o texto do bilhete ou a ordem final das palavras. Isso vale para HTML, JSON, props de componentes cliente, payload RSC, imagem OG, `.ics` e push. Os dados do ouvinte saem **somente** de `toListenerView()` em `src/server/views/listener.ts`. Detalhes em [07-seguranca-anti-spoiler.md](docs/implementacao/07-seguranca-anti-spoiler.md).
2. **O tempo é decidido no servidor.** O cliente nunca decide se uma faixa foi liberada; ele só exibe o que o servidor mandou.
3. **`src/core/` é puro.** Não importa `next`, `react`, banco, `fetch`, `process.env` nem `Date.now()` direto. Recebe `now` como parâmetro. O ESLint bloqueia esses imports.
4. **Aleatoriedade de segurança vem de `crypto`.** Nunca use `Math.random()` para tokens, slugs ou embaralhamento real.
5. **Zero chaves obrigatórias.** A única variável obrigatória é `DATABASE_URL`. Nenhuma funcionalidade **essencial** pode exigir conta ou chave de terceiros: criar, publicar, ouvir e convidar funcionam sem nada. Entrar com Google, Facebook ou e-mail e senha só aparece quando a instância configura as chaves ou o SMTP ([ADR 0005](docs/adr/0005-contas-opcionais-e-convites.md)).
6. **Não adicione dependências** além das listadas em [02-arquitetura.md](docs/implementacao/02-arquitetura.md#dependências) (o M9 acrescentou `nodemailer`). Se achar que precisa, registre em `DUVIDAS.md`.
7. **Sem Tailwind e sem biblioteca de componentes.** Use os CSS de `src/styles/`, portados do `mockup/`.
8. **Textos da interface passam por `t()`** (`src/i18n/`), desde a primeira tela.

## Comandos

```bash
pnpm dev            # app em http://127.0.0.1:3000 (use 127.0.0.1, não localhost)
pnpm verify         # lint + typecheck + testes unitários (obrigatório antes de cada commit)
pnpm test           # vitest
pnpm test:e2e       # playwright
pnpm db:up          # sobe o Postgres de desenvolvimento (docker compose)
pnpm db:generate    # gera migration a partir do schema
pnpm db:migrate     # aplica migrations
```

## Armadilhas conhecidas (Next.js 16)

- `params`, `searchParams`, `cookies()` e `headers()` são **assíncronos**: use `await`.
- O antigo `middleware.ts` agora se chama **`proxy.ts`**. Este projeto não usa nenhum dos dois.
- O comando `next lint` não existe mais. Use `eslint .`.
- Páginas e rotas que dependem do tempo precisam de `export const dynamic = "force-dynamic"`. Se a versão instalada recusar, use `await connection()` de `next/server`.
- Tudo que um Server Component passa para um Client Component vai para o HTML. Passe **somente** objetos da `ListenerView`.
