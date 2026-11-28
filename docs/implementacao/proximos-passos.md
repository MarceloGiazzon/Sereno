# Próximos passos (proposta de 2026-10-31)

Depois da T62, o plano de código terminou. Esta é a proposta de ordem para o que vem, montada com cinco investigações em paralelo, cujos achados principais foram conferidos no código:

- prontidão para o lançamento;
- roteiro de deploy;
- correção do bilhete dedutível;
- animação da revelação;
- ideias de produto.

Vale até a pessoa decidir outra coisa; os itens de decisão estão em [REVISOES.md](REVISOES.md).

## Fase 0: deixar o deploy seguro (código pequeno, sem decisão)

Uma tarefa curta, **T63 "pronto para a Vercel"**:

- `package.json`: `"node": "24.x"`. Com `>=24`, a Vercel usaria o Node 26, e o app é testado no 24.
- Migrations pela conexão direta da Neon: `migrate.ts` prefere `DATABASE_URL_UNPOOLED` quando existir, que fica opcional em `env.ts`. A Neon recomenda conexão direta para migrations.
- `wakeAfterChange` só quando muda o calendário ou o status de uma playlist publicada. Hoje cada salvamento automático do título acorda a fila.
- `name: sereno` no `docker-compose.prod.yml` (R-08), antes que exista uma instância A, porque o nome muda os volumes.
- Calar o aviso do `QueueClient` fora da Vercel (R-08).
- Docs:
  - README: o push não é mais "uma vez por dia".
  - 09: o botão de deploy sem `stores`, como manda a D-018.
  - `self-hosting.md` (caminho B): ligar a Neon **só a Production**, porque o `vercel-build` migra o banco em todo build e uma prévia migraria a produção. Explicar também `ENABLE_EXPERIMENTAL_COREPACK=1` e a região (função em `iad1` e Neon em `aws-us-east-1`).

## Fase 1: publicar (R-07)

**Decisão da pessoa antes: o domínio definitivo.** Trocar de domínio depois tem custo:

- o ouvinte do modo presente perde o cookie e recomeça;
- quem criou playlists perde a lista "Minhas playlists", que fica no `localStorage` do domínio.

Por isso `PUBLIC_URL` precisa ser definida à mão.

Roteiro, pela CLI da Vercel 65.9.0 depois do login:

1. **Projeto e repositório:** `link --yes --project sereno` e `git connect`.
2. **Banco Neon:** `integration add neon -e production --no-env-pull`, na região `us-east-1`.
3. **Variáveis:** `CRON_SECRET`, `ADMIN_TOKEN` e `PUBLIC_URL` (via `env add`, valores aleatórios pelo `openssl`), mais `ENABLE_EXPERIMENTAL_COREPACK=1`.
4. **Deploy pelo Git**, nunca pelo `vercel deploy` local. O CLI envia o `.env` local, que tem `PUBLIC_URL=127.0.0.1` e o relógio de teste, e não há `.vercelignore`.

No painel da Neon e da Vercel:

- Neon: autoscaling no máximo em 0,25 CU. A cota grátis é de 100 CU-horas por mês; estourada, o app fica fora do ar até virar o mês.
- Vercel: uma regra de limite de taxa no firewall para `POST|PATCH|DELETE /api/*`. Os limitadores do app ficam em memória por instância e valem pouco sem servidor fixo, e o `PATCH` de faixa não tem limite nenhum.
- Manter `ALLOW_SHORT_DAYS=0` em produção. A demonstração é semeada de fora.

Conferir:

- R-06: o aviso no instante exato, com uma playlist de teste.
- R-03: os botões de abrir no YouTube e no Spotify em aparelhos reais.
- O tempo da primeira resposta com o banco frio.

## Fase 2: antes de divulgar o link

| Ordem | O quê                                                                                                                                                                                                                                                                                                                              | Tamanho         | Depende de você                                      |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ---------------------------------------------------- |
| 1     | ✅ **Feito na T68, confirmado em 2026-10-31. Bilhete não dedutível (D-021, R-11)**: no máximo n − 3 peças assentadas, bordas primeiro, último passo mais tarde, sorteio que precisaria de rotação recusado, mínimos sobem para 5; o bilhete trava quando a revelação começa (mudar só espaços continua livre); teste de um "atacante" que lê só o que o navegador recebe | médio           | Não (confirmado)                                     |
| 2     | ✅ **Feito na T69 (rascunho; revisão na R-15). Privacidade e contato (LGPD)**: página nas três línguas, com o que se guarda, os operadores (Vercel, Neon, serviços de push), as capas carregadas do YouTube e do Spotify e o prazo; e-mail de contato no rodapé                                                                                                                 | médio           | Nome do controlador e e-mail                         |
| 3     | ✅ **Script feito na T70; falta você escolher o destino e a chave (R-16). Backup cifrado fora da Neon**: o Neon grátis só restaura as últimas 6 h; o dump leva a chave VAPID privada, então tem de ser cifrado (o repositório é público)                                                                                                                                                                   | pequeno         | Onde guardar e com que chave                         |
| 4     | ✅ **Feito na T64. Animação da revelação (R-13)**: duração do deslize proporcional ao intervalo entre passos, barra que acompanha o tempo, o bilhete assenta inteiro no cartão na liberação antes de a página mudar, sem vão no modo letras; depois, regravar o GIF                                                                            | médio           | Não                                                  |
| 5     | **Moderação viva**: `ADMIN_TOKEN` definido e rotina de abrir `/admin`; depois, push para quem modera a cada denúncia nova                                                                                                                                                                                                          | pequeno + médio | Quem modera                                          |
| 6     | ✅ **Feito na T65. Saúde dos avisos no `/admin`**: último despertar, último cron, enviados e falhas. Os logs do Hobby duram 1 h                                                                                                                                                                                                                     | médio           | Não                                                  |
| 7     | ✅ **Feito na T67.** Mensagens de erro do servidor traduzidas (hoje saem em português nas três línguas)                                                                                                                                                                                                                                                 | pequeno a médio | Só se divulgar fora do Brasil                        |

## Fase 3: M5 "O presente que fica" (depois do advento)

Feed RSS/Atom; exportar, importar e duplicar; epílogo (um bilhete sem música no dia N+1); encarte para ler e imprimir; responder ao bilhete (desligado por padrão).

Escrito como as tarefas T72 a T78 em [10-tarefas.md](10-tarefas.md) (M5), com as escolhas provisórias na R-17. T72 a T75 não mexem no motor nem nos instantes; T76 e T77 mexem nos instantes e não entram com uma playlist real rodando.

Nada de mexer no motor da revelação nem nos instantes enquanto uma playlist real estiver rodando.

Ideias guardadas para depois:

- **A várias mãos:** ideia grande, merece um marco próprio.
- **Imagem pronta no GHCR:** barata, de infraestrutura.
- **Ideias ousadas que mudam o modelo de ameaça:** um arquivo selado com cifra de trava de tempo, a playlist publicada no fediverso e um jogo de adivinhar a música.

## Riscos de operação que convém conhecer

- **Hobby da Vercel:** 4 h de CPU ativa por mês. Quem estoura costuma esperar até 30 dias, então é preciso ter escrito o caminho de saída: Pro ou o caminho A, já testado.
- **Neon grátis:** 1 GB de armazenamento e 100 CU-horas por mês. Um monitor externo batendo em `/api/health` mantém o banco acordado e esgota a cota; se houver monitor, ele deve apontar para `/`, que não usa o banco.
- **Pool de conexões:** `max: 10` sem `idle_timeout`. Medir no painel da Neon se impede o banco de dormir.
