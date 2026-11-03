# 01 · Escopo e decisões

A análise completa e o raciocínio por trás de cada decisão estão em [AnaliseInicial/analise-critica-tech-stack_claude-opus.md](../../AnaliseInicial/analise-critica-tech-stack_claude-opus.md) (revisão 3). Este documento traz apenas **o que construir**.

## Dentro do escopo

### Quem cria (sem conta)

- Cria uma playlist e recebe um **link secreto de edição** (`/e/<token>`).
- Define título, descrição, nome de quem cria, data da primeira faixa, horário, fuso e modo de calendário (`fixed` ou `per_listener`).
- Adiciona faixas colando **um link do YouTube ou do Spotify**. O link da outra plataforma é opcional.
- O sistema preenche título, artista e capa automaticamente (oEmbed e meta tags), e o criador pode editar.
- Escreve um **bilhete** por faixa (até 600 caracteres).
- Opcionalmente, adiciona letra e tradução (M2) e cifras (M4).
- Reordena e remove faixas que ainda não foram liberadas.
- Publica, copia o link público e guarda o link de edição. "Minhas playlists neste aparelho" fica no `localStorage`.
- Exclui a playlist.
- Baixa uma cópia da playlist em JSON, duplica a playlist num rascunho novo e importa um arquivo baixado (M5).

### Quem ouve (sem conta)

- Abre `/p/<slug>`.
- Vê a **faixa de hoje** com o bilhete completo e os botões:
  - abrir no app (YouTube ou Spotify);
  - abrir no navegador (só YouTube);
  - em "outras opções": abrir no Spotify, no Brave, ou copiar o link.
- Vê a **próxima faixa**: contagem regressiva e, nas últimas 24 h, o bilhete embaralhado se organizando. Nada da música aparece.
- Vê a **lista de faixas**: as liberadas, com título; as futuras, fechadas.
- Lê a letra e a tradução em abas (M2).
- Adiciona os horários ao calendário do celular com um `.ics` com alarmes (M2).
- Ativa notificações push anônimas (M2).
- No modo presente, toca em "Começar" e o dia 1 passa a ser aquele momento (M2).
- Denuncia uma playlist (M2).

### Instância

- Sobe com `docker compose up` (app, Postgres e Caddy com HTTPS automático) ou com Vercel + Neon.
- A única variável obrigatória é `DATABASE_URL`.
- Opcionais:
  - `CREATOR_INVITE_CODE`: exige um código para criar playlists;
  - `ADMIN_TOKEN`: habilita a página de moderação;
  - `ALLOW_SHORT_DAYS`: permite "dias" curtos, para demonstração.

## Fora do escopo (não implemente)

| Item | Motivo |
|---|---|
| Contas de usuário, login e senha | Decisão: zero cadastro |
| API do Spotify (OAuth, playlist espelho, Connect, Web Playback SDK) | Exige cadastro, Premium e limite de 5 usuários |
| API de dados do YouTube, chaves do Google | Exige cadastro |
| Players embutidos (iframe do YouTube ou do Spotify) | No celular, não funcionam com a tela bloqueada; ficam como possibilidade futura |
| Odesli / song.link | O criador cola os dois links se quiser |
| Hospedar áudio | Direito autoral |
| Deezer, Apple Music, outros provedores | Escopo enxuto |
| "Adivinhe a música" (jogo) | Fora do MVP |
| Letra sincronizada (karaokê) | Não há player na página |
| App nativo | A web cobre tudo |
| Cache offline de páginas no service worker | Risco de mostrar estado velho; o service worker só cuida de push |

## Decisões técnicas fixas

| Decisão | Escolha | ADR |
|---|---|---|
| Framework | Next.js 16 (App Router), TypeScript estrito | [0001](../adr/0001-stack.md) |
| Organização | **Um único app** com fronteiras de pasta rígidas (`src/core` puro), não monorepo | [0004](../adr/0004-app-unico.md) |
| Banco | PostgreSQL 17 + Drizzle ORM + driver `postgres` | [0001](../adr/0001-stack.md) |
| Autenticação | Nenhuma. Link de edição com token aleatório (guardado como hash SHA-256) | [0003](../adr/0003-so-links-zero-cadastro.md) |
| Fuso e calendário | Luxon | — |
| Validação | Zod | — |
| Estilo | CSS puro portado do `mockup/` (tokens, base, components) | — |
| Animação do bilhete | FLIP manual, sem biblioteca | — |
| Push | `web-push` + service worker escrito à mão (`public/sw.js`) | — |
| i18n | Dicionários próprios em `src/i18n/` (sem biblioteca) | — |
| Testes | Vitest + fast-check (unitários e propriedades) e Playwright (E2E) | — |
| Anti-spoiler | Estado calculado no servidor; bilhete com permutação aleatória guardada no banco e IDs opacos | [0002](../adr/0002-anti-spoiler.md) |

## Limites de conteúdo

| Campo | Limite |
|---|---|
| Título da playlist | 1–80 caracteres (vazio só em rascunho) |
| Descrição | 0–300 |
| Nome de quem cria | 0–40 |
| Faixas por playlist | 1–60 |
| Bilhete | 0–600 |
| Título e artista da faixa | 0–120 cada |
| Letra, tradução ou cifra | 0–10.000 cada |
| URL colada | até 500 |

## Regras de edição depois de publicar

| Situação | Pode editar? |
|---|---|
| Rascunho (`draft`) | Tudo |
| Publicada, campos do calendário (data, horário, fuso, modo, duração do dia) | Só enquanto **nenhuma revelação começou** (no calendário fixo, até 24 h ou um dia curto antes da faixa 1; T100) e (no modo presente) **nenhum ouvinte começou** |
| Publicada, faixa **liberada** | Não pode editar link, bilhete, título nem artista, e não pode mover nem remover. **Pode** editar letra, tradução e cifras. |
| Publicada, faixa **em revelação** | Pode editar título, artista, link, letra, tradução e cifras. **O bilhete não muda** desde que a revelação começou para alguém (D-021); só espaços a mais ou a menos passam, e o sorteio fica. **A faixa também não muda de lugar nem sai** (T100): apagar e pôr de novo, ou mover para depois, daria um segundo sorteio do mesmo bilhete. |
| Publicada, faixa **fechada** | Tudo |
| Adicionar faixas no fim | Sempre (até 60), **menos** depois que o epílogo chegou para algum ouvinte: a faixa nova o empurraria para o dia seguinte (R-21) |
| Epílogo (T76) | Até chegar ao primeiro ouvinte; depois, trava como uma faixa liberada |

No **modo presente**, "liberada" significa **liberada para pelo menos um ouvinte**: vale a posição mais avançada entre todos os ouvintes (ver `maxReachedPosition` em [04](04-nucleo-de-dominio.md#43-calendário)).
