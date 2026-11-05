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

### Conta (opcional, M9)

Pedido da pessoa em 2026-11-05; decisão na [ADR 0005](../adr/0005-contas-opcionais-e-convites.md) e plano completo em [12 · Contas, publicação e convites](12-contas-e-convites.md). **Tudo o que está acima continua funcionando sem conta.**

- Criar conta e entrar com **e-mail e senha** (com verificação do e-mail), **Google** ou **Facebook**. Cada forma só aparece se a instância tiver as chaves dela ou um servidor de e-mail (SMTP); sem nenhuma, não há botão "Entrar".
- Na conta: **Minhas playlists** (rascunhos, publicadas e pausadas, em qualquer aparelho), editar, salvar rascunho, publicar, **despublicar** (a playlist fica pausada e volta no mesmo endereço) e trazer para a conta as playlists criadas sem conta.
- **Quem pode ouvir:** "quem tiver o link" (como hoje) ou "só quem eu convidar". Nesta, quem cria gera um convite por pessoa (`/c/<código>`, uso único); o primeiro aparelho ou conta que abrir o convite fica dono dele.
- **Convite aberto sem conta** fica guardado no aparelho (cookie e `localStorage`) e passa para a conta quando a pessoa entra ou cria uma.
- **Recebidas:** a lista de playlists que a conta recebeu por convite.

### Instância

- Sobe com `docker compose up` (app, Postgres e Caddy com HTTPS automático) ou com Vercel + Neon.
- A única variável obrigatória é `DATABASE_URL`.
- Opcionais:
  - `CREATOR_INVITE_CODE`: exige um código para criar playlists;
  - `ADMIN_TOKEN`: habilita a página de moderação;
  - `ALLOW_SHORT_DAYS`: permite "dias" curtos, para demonstração;
  - `SMTP_URL` e `MAIL_FROM`: ligam o cadastro por e-mail e senha (M9);
  - `AUTH_GOOGLE_ID` e `AUTH_GOOGLE_SECRET`, `AUTH_FACEBOOK_ID` e `AUTH_FACEBOOK_SECRET`: ligam o Google e o Facebook (M9);
  - `CREATE_REQUIRES_ACCOUNT`: só deixa criar playlist quem está logado (M9).

## Fora do escopo (não implemente)

| Item | Motivo |
|---|---|
| Login por link mágico, Apple, GitHub e outros provedores; autenticação em dois fatores; captcha; coautoria; painel de contas no `/admin` | Fora do M9; a lista está em [12 · seção 16](12-contas-e-convites.md#16-fora-do-escopo-do-m9) |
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
| Autenticação | **Conta opcional (M9):** senha com `scrypt`, sessão em tabela própria e OAuth 2.0 com PKCE escritos à mão, sem biblioteca de auth; só o e-mail usa uma dependência (`nodemailer`). **Sem conta:** link de edição com token aleatório (guardado como hash SHA-256) | [0003](../adr/0003-so-links-zero-cadastro.md), [0005](../adr/0005-contas-opcionais-e-convites.md) |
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
| Pausada (`paused`, M9) | Despublicar não solta nada: valem as mesmas travas de uma publicada, porque quem já ouviu viu as faixas e os bilhetes ([ADR 0005](../adr/0005-contas-opcionais-e-convites.md), D7) |

No **modo presente**, "liberada" significa **liberada para pelo menos um ouvinte**: vale a posição mais avançada entre todos os ouvintes (ver `maxReachedPosition` em [04](04-nucleo-de-dominio.md#43-calendário-srccorecalendarcalendarts)).
