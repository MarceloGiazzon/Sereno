# Dúvidas e decisões pendentes

Quando algo não estiver claro no plano, **não invente**. Registre aqui e pare a tarefa (ou siga com a parte que não depende da dúvida).

## Modelo

```md
### D-001 · <título curto>

- **Tarefa:** T13
- **Contexto:** o que eu estava fazendo
- **Dúvida:** o que não sei decidir
- **Opções:** (a) … (b) …
- **Minha sugestão:** (a), porque …
- **Status:** aberta | decidida em <data>: <decisão>
```

## Abertas

### D-001 · Spike de links pendente (aparelhos reais)

- **Tarefa:** T00
- **Contexto:** `spikes/links.html` foi criado como em 11. Os passos 🧑 (publicar em HTTPS, testar nos aparelhos, preencher a tabela e testar o Brave em segundo plano) precisam de uma pessoa.
- **Dúvida:** qual variante de link abre o app ou o navegador certo em cada ambiente.
- **Opções:** (a) uma pessoa faz o spike agora; (b) seguir com as hipóteses de `openTargets` em 04 e fazer o spike antes da T33.
- **Minha sugestão:** (b). O plano prevê isso, a T14 continua possível e o ajuste fica concentrado em `openTargets` e nos testes.
- **Status:** aberta. A T33 foi feita com as hipóteses de `openTargets` (Android: `intent://`, iPhone: `youtube://`, Brave: `intent://` do pacote); no Chrome emulado os `href` saem como o aceite pede, mas **o que o aparelho faz com eles** só o spike diz. Quando houver resultado, o ajuste fica em `src/core/links/targets.ts` e nos testes dele.
- **2026-10-31:** a pessoa perguntou se dava para testar com ferramentas de web scraping. Não: um navegador automatizado só confere o `href` que a página gera (já conferido); o que o aparelho faz ao tocar em `intent://` ou `youtube://` depende do sistema e dos apps instalados. Continua com a pessoa.

### D-032 · O que a revisão por agentes de leitura achou (2026-11-07, pedida na tarefa 6 de TAREFAS-PARA-VOCE)

- **Tarefa:** R-02 (a pessoa escolheu "a + b"). Três revisores só de leitura (anti-spoiler e o portão; contas, sessão e chave do editor; convites, banco e editor). **Cada achado foi conferido por mim no código**; os que dependem de rodar o sistema (tempo de resposta, travas do Postgres) ficam marcados como não medidos.
- **Revisor de convites, banco e editor.** *Conferidos, todos de baixo risco:*
  1. **Corrida na D-028.** Dois convites diferentes da mesma playlist abertos pela mesma pessoa em duas abas, com milissegundos de diferença: `claimInvite` trava só a linha do próprio convite e `findClaimedForAny` não enxerga o claim ainda não confirmado da outra transação, então os dois são gastos e o segundo cookie sobrescreve o primeiro (um convite fica "aberto" sem dono utilizável; quem cria resolve reabrindo). **Não é regressão:** antes da D-028 os dois também eram gastos; ela só não fecha esta janela. Conserto: uma trava por playlist no resgate (`pg_advisory_xact_lock` do id da playlist, antes de travar o convite).
  2. **Corrida na D-029**, a mesma janela: dois resgates paralelos do mesmo aparelho podem gravar o mesmo ouvinte em dois convites. Mesmo conserto (a trava por playlist) e, se quiser por construção, um índice único parcial em `invites(listener_id)`.
  3. **`LIMIT 1` sem `ORDER BY`** em `findClaimedFor`/`findClaimedForAny`: uma conta com dois convites resgatados da mesma playlist (um de cada aparelho, depois do login nos dois) pode ver o convite, e portanto o dia do modo presente, alternar. Já existia desde a T127. Conserto: `ORDER BY claimed_at, id`.
  4. **Aviso que sobrevive** a uma revogação ou a uma troca de audiência feita **no mesmo instante** em que alguém assina (a assinatura é gravada depois do portão, sem trava): `listPending` só confere `status = published`. Janela de milissegundos; o aviso levaria o título.
  5. **Possível deadlock** entre `startListener` (trava o convite e depois insere o ouvinte, que pede a playlist) e uma ação do editor (trava a playlist e depois o convite): o Postgres aborta um dos dois com 500 e tentar de novo funciona. Raciocínio sobre as travas, **não executado**.
  6. **Sem limite de tentativas** em `/admin?token=` e em `POST /api/admin/*`; o token tem de ter 24 caracteres, sem exigência de entropia. Com o `openssl rand -hex 16` da tarefa 11 (128 bits) não é adivinhável.
  7. **Banco:** nenhum `CHECK` para "convite resgatado tem `claimed_at` e o hash do token" (a regra 5.4.3 só vale no código); faltam índices em `invites.listener_id`, `push_subscriptions.invite_id` e `push_subscriptions.listener_id` (só desempenho, cresce com a base).
  8. **Exportar e duplicar não levam a audiência:** a cópia de uma playlist "só para convidados" nasce como "quem tiver o link" (rascunho). Nada vaza, mas surpreende quem publica a cópia sem olhar "Quem pode ouvir".
  9. **Já conhecidos:** o slug de uma playlist publicada e depois fechada continua com o título (limite da D-027); a moderação não remove uma pausada (D-026); o login adota os convites sem conta que estão no aparelho (desenho de 12 · 8.5).
- **Revisor de contas, sessão e chave do editor.** *Conferidos:*
  1. **(média) A conta "cuco".** Quem entra pelo Facebook (conta que nasce sem e-mail) pode pôr o e-mail de outra pessoa em `POST /api/me/email`. Se a dona entra depois pelo Google, a regra 3 liga o Google dela a essa conta, apaga a senha e os links, mas **deixa a identidade do Facebook e as sessões do atacante**, que continua entrando na conta onde ela guarda as playlists. Só é alcançável **com o Facebook ligado** (ou com um Google sem e-mail confirmado, que o Google praticamente não manda). **Como o Facebook ficou para depois, hoje não há como acontecer; conserto antes de ligá-lo:** a regra 3 (e o cadastro e o "esqueci a senha" sobre uma conta com e-mail não confirmado) apaga as outras identidades e as sessões da conta; ou o e-mail novo fica numa coluna "pendente" até ser confirmado.
  2. **(média) O R-27 não cobre quem só clica.** Se o atacante cadastra o e-mail da vítima e a vítima **apenas clica** em "Confirmar meu e-mail" (sem se cadastrar), a conta é verificada, a sessão abre para a vítima e a senha do atacante continua valendo. Já era assim no plano antigo (opção a) e é inerente: o link prova o e-mail, não quem escolheu a senha. O e-mail diz "se não foi você, ignore". Opções: **(d)** a página de confirmação pede uma senha e ela vira a da conta (resolve de vez, custa um campo para todo mundo); (e) só manter a senha se o clique vem do navegador que cadastrou (**não recomendo:** quebra quem cadastra no computador e confirma no celular); (f) aceitar. **Minha sugestão:** (f) agora, (d) se a instância passar a ter gente desconhecida.
  3. **A trava de login revela se o e-mail tem conta** (depois de 10 senhas erradas o 11º pedido devolve 429 `ACCOUNT_LOCKED`, e mais depressa porque não gasta o scrypt; um e-mail inexistente dá sempre 401) **e um único IP consegue manter a conta de outra pessoa travada** (o limite por IP, 10 em 15 minutos, é igual ao da trava). A trava por conta é a R26-3, que você aceitou; o vazamento de existência não estava na lista. Quem trava destrava com "esqueci a senha".
  4. **Login CSRF pelo link de e-mail:** o atacante manda a **sua** URL de verificação à vítima; se ela clicar no botão, entra na conta dele e os convites sem conta do aparelho dela passam para a conta dele. Exige engenharia social.
  5. **Conta sem acesso:** uma conta do Facebook que põe um e-mail com erro de digitação (não confirmado, não pode ser trocado) e depois cria uma senha pode desligar o Facebook; o login pede o e-mail e o link vai para o endereço errado. Só perda de acesso, e só com o Facebook ligado.
  6. **Tempo de resposta** de "esqueci a senha", "reenviar" e "pôr e-mail" pode distinguir e-mails com e sem conta (não gastam o scrypt de equalização): **suspeita, não medida**.
  7. **Não se aplicam a esta instância:** `Sec-Fetch-Site: same-site` passa em `rejectCrossSite` (exigiria um site irmão no mesmo domínio registrável; `vercel.app` está na lista de sufixos públicos, então cada projeto é um site separado) e o primeiro valor de `x-forwarded-for` em `clientIp` (a Vercel e o Caddy do `deploy/` sobrescrevem o cabeçalho).
- **Revisor anti-spoiler (T24, T12, T52, o portão, o relógio).** **Nenhum caminho de código entrega título, artista, capa, IDs, links, bilhete ou ordem final de uma faixa fechada**: todos os chamadores de `toListenerView`, o motor de revelação, o calendário (fuso e horário de verão só atrasam a janela, nunca a adiantam), o portão, a imagem OG, o `.ics`, o feed, o push, as respostas e o cabeçalho `x-sereno-now` (só vale fora de produção; o Dockerfile fixa `NODE_ENV=production`) foram lidos sem achado. *Achados, todos sobre os testes ou de borda:*
  1. **(média) O E2E não pegaria um vazamento da ordem do bilhete (T52).** `e2e/anti-spoiler.spec.ts` (linhas 97 e 112, e as do convidado) procura a **frase inteira** da faixa em revelação, mas o servidor manda as palavras como objetos soltos (`{id, t, settled}`) e o HTML as põe em `<span>` separados: a frase contígua nunca aparece, mesmo que o servidor mandasse tudo na ordem certa, então a asserção não falha nunca (conferi). A ordem é protegida pelos testes unitários (`listener.test.ts`, 1 ms antes da liberação para qualquer semente, e as propriedades de `reveal.test.ts`), que continuam valendo; o E2E só dá uma falsa sensação de cobertura. Conserto: ler as palavras de `/api/p/<slug>/tracks/2/note` e comparar a sequência com a original em vários instantes, o último a 1 ms da liberação.
  2. **(baixa)** O E2E lê o PNG da imagem de compartilhamento como texto, e o texto vem rasterizado: só o status vale ali (a proteção real é `og-image.int.test.ts`, que inspeciona o elemento). A semente do E2E não tem capa, Spotify, letra, tradução, cifra nem epílogo (os testes unitários e de integração cobrem esses campos). O modo "No ritmo de cada um" não está no `anti-spoiler.spec.ts`. O E2E roda em `next dev`, não no build de produção.
  3. **(baixa)** O feed Atom sai com `Cache-Control: public, max-age=60 a 3600`: se a playlist passa a "só convidados" (o feed vira 404), uma cópia guardada em cache de navegador ou proxy ainda mostra o título e as faixas **já liberadas** por até uma hora.
  4. **(baixa, já conhecidas)** O slug de uma playlist publicada e depois fechada mantém o título (D-027); a revelação entrega quase todas as palavras na última hora (D-021: nenhum dado da **música** vaza, só o bilhete, e a ordem completa nunca).
  5. **(baixa, suspeita de desenho)** O slug tem 8 caracteres de um alfabeto de 32 (40 bits) e os GET do ouvinte não têm limite de tentativas: com muitas playlists e o prefixo `playlist-` conhecido, enumerar slugs é possível, e o 403/404 vira um teste de existência (sem conteúdo). A promessa de 143 bits vale só para tokens de edição e de convite. Também: uma playlist removida responde 410 antes do portão, o que revela que o slug existiu.
- **Dúvida:** o que corrigir primeiro.
- **Minha sugestão:** **nada é grave com o que você vai ligar (convites, Google, e-mail).** Pequenos e seguros, que eu faria numa tarefa só: 1, 2 e 3 do primeiro revisor (a trava por playlist no resgate e a ordem do `LIMIT 1`) e o item 3 do segundo revisor só no que é barato (responder igual, gastando o scrypt, quando a conta está travada). A **asserção do bilhete no E2E** (item 1 do revisor anti-spoiler) também vale fazer: é só teste, e é a que mais ajuda a promessa principal. O resto fica para depois, ou para antes de ligar o Facebook (itens 1 e 5 do segundo revisor).
- **Status:** aberta. **T139 (2026-11-08)** corrigiu os itens 1, 2 e 3 do revisor de convites (a trava por playlist no resgate e o desempate por `claimed_at, id`), com testes de concorrência que falham sem a trava. **T140 (2026-11-08)** trocou a asserção do bilhete no E2E por uma que falha se a ordem certa sair. **T141** pôs `X-Frame-Options` e uma CSP conservadora. **Item 3 do revisor de contas (trava de login) não foi feito, de propósito:** igualar só o tempo não fecha o vazamento, porque o código da resposta (429 contra 401) continua distinguindo; fechá-lo de verdade exigiria esconder a trava de quem acerta a senha (o usuário legítimo não saberia por que não entra) ou simular a trava para e-mails que não existem, o que muda a R26-3 que a pessoa aceitou. Quem precisa de um IP só para travar a conta de outra pessoa é limitado pelo mesmo teto de 10 por 15 minutos. Fica para quando a instância tiver gente desconhecida. **Seguem abertos:** os itens 4 a 8 do mesmo revisor e as contas (itens 1 a 6 do segundo revisor, dois deles só com o Facebook ligado).

### D-031 · Duas vulnerabilidades conhecidas em dependências transitivas de `@vercel/queue`

- **Tarefa:** revisão pós-M9 (`pnpm audit --prod`, 2026-11-06)
- **Contexto:** (1) `zod` 4.1.11 (alta, “pode esgotar a memória validando coleções grandes”), que entra por `@vercel/queue > @vercel/oidc > @vercel/cli-config`; o `zod` do app é o 4.6.7, já corrigido. (2) `minimatch` 10.2.6 (moderada, negação de serviço por amplificação de `globparts`), por `@vercel/queue`; a correção é a 11. Os dois ficam dentro do SDK da fila da Vercel (configuração do token OIDC e padrões internos), que nunca recebe texto de uma pessoa. A `@vercel/queue@0.11.0` (a mais nova) mantém `minimatch ^10` e `@vercel/oidc ^3`, então subir a versão não resolve.
- **Dúvida:** vale forçar versões novas (`pnpm.overrides`)?
- **Opções:** (a) deixar como está até a Vercel publicar um `@vercel/queue` que dependa das versões corrigidas; (b) `pnpm.overrides` para `zod >=4.6.6` dentro do SDK (mesma versão maior, risco baixo) e deixar a `minimatch` (a 11 muda de versão maior); (c) trocar a fila por outro mecanismo, o que não vale por isso.
- **Minha sugestão:** (a), e rodar `pnpm audit --prod` de novo a cada atualização. Fica com você porque mexe no `package.json` e no lockfile.
- **Status:** aberta. Nada foi alterado.
- **Atualização (T145):** a auditoria depois de subir o Next para 16.4.6 mostra, no mesmo caminho do SDK, também o `cross-spawn` 7.0.x (uma crítica e duas altas, todas de injeção de comando **só no Windows**), por `@vercel/queue > @vercel/oidc > @vercel/cli-exec > execa`. O site roda em Linux (Vercel ou Docker) e o SDK não chama processos com texto de uma pessoa, então a avaliação é a mesma: (a). O Next em si já não aparece na auditoria.

### D-030 · Um erro do banco dentro de uma página vai para o log do Next com os valores da consulta

- **Tarefa:** T133 (revisão de segurança do M9, item 1 do checklist)
- **Contexto:** o erro do Drizzle (`DrizzleQueryError`) repete os **valores** da consulta na `message` e no `stack` (`Failed query: … params: a,b`). As rotas passam pelo `handle()`, que desde a T133 registra só um resumo (`describeError`). Uma **página** (Server Component) que lança esse erro é registrada pelo próprio Next, com a `message` original. Páginas que consultam dado de conta: `/c/<código>` (o código do convite, em texto, D11), `/e/<token>` (a impressão digital do token), `/conta` e o cabeçalho de toda página (a impressão digital da sessão, que não serve de cookie). Só acontece quando o banco falha no meio do pedido (queda, tempo esgotado).
- **Dúvida:** vale tapar também o log das páginas?
- **Opções:** (a) aceitar: só quem lê o log da hospedagem vê, e quem o lê já tem o banco; (b) um `app/error.tsx` e um `global-error.tsx` não adiantam (o Next registra antes); (c) trocar o `DrizzleQueryError` por um erro sem os valores no cliente do banco (um `Proxy` sobre `db`, que captura e relança), o que mexe em todo acesso ao banco e pede teste próprio; (d) filtrar no dreno de logs da Vercel as linhas com `params:`.
- **Minha sugestão:** (a) agora e (d) se um dia o log for compartilhado com mais gente. (c) só se a instância for de mais pessoas, porque o custo é alto para um risco pequeno.
- **Status:** aberta. A T133 seguiu a opção (a) para as páginas.

### D-029 · Um ouvinte que já tinha cookie antes do convite não é adotado por ele

- **Tarefa:** T131
- **Contexto:** o convite guarda o ouvinte (`invites.listenerId`) só em `startListener`, quando a pessoa **começa** com o convite resgatado. Quem já tinha começado a playlist **antes** de abrir o convite (a playlist era aberta e passou a ser só para convidados, ou o link foi aberto antes do convite) tem um ouvinte no cookie `sereno_l_<slug>` e, como o cookie vem primeiro, continua vendo o dia dele nesse aparelho. O convite, porém, fica sem ouvinte: a mesma conta, em outro aparelho, vê a tela de começar e cria **outro** ouvinte (outro dia 1). Os dois aparelhos passam a mostrar dias diferentes.
- **Dúvida:** o convite deve adotar o ouvinte do cookie quando é resgatado?
- **Opções:** (a) deixar como está, que é o que o plano manda (o ouvinte vem do cookie e só `startListener` grava o convite); (b) `claimInvite` (e `POST /api/c/:code/claim`) recebe também o cookie do ouvinte do aparelho e, numa playlist do modo presente, grava `invites.listenerId` com ele, se o convite ainda não tem; (c) o mesmo na hora de carregar a página, quando o aparelho tem cookie e o convite não tem ouvinte (gravar num GET, que prefiro evitar).
- **Minha sugestão:** (b). É pequena e cobre o caso real (o criador troca a playlist para só convidados depois de a pessoa já ter começado). Fica com você porque a rota de resgate passa a ler mais um cookie e o plano não prevê.
- **Status:** **decidida em 2026-11-07 (T138):** a pessoa escolheu (b). `POST /api/c/:code/claim` passa ao serviço o cookie `sereno_l_<slug>` (por uma função, porque o `slug` só se sabe depois de carregar o convite) e o convite que se gasta herda o ouvinte, nas condições de 05 (modo presente, convite sem ouvinte, token de um ouvinte desta playlist, nenhum outro convite já o usa). A página `/c` continua só lendo (a opção c, descartada). Não adota no caminho do "já é seu" nem no da D-028, que não gastam o convite.

### D-028 · Abrir um segundo convite da mesma playlist no mesmo aparelho troca o cookie e deixa o primeiro sem dono utilizável

- **Tarefa:** T128 (o plano, 12 · 11.6, manda assim)
- **Contexto:** o cookie do aparelho é um só por playlist (`sereno_i_<slug>`). Quem abre um convite B da mesma playlist num aparelho que já abriu o A (por exemplo, a mesma pessoa recebeu dois links, ou quem criou testou dois no mesmo navegador) **gasta o B** e o cookie passa a ter o token do B. O A continua "aberto" na lista de quem cria, mas o token dele não está mais em nenhum cookie: só quem abriu logado ainda o alcança, pela conta. Não é um vazamento (ninguém ganha acesso a mais), mas gasta um convite e deixa um "aberto" que ninguém usa.
- **Dúvida:** o resgate deve gastar o segundo convite?
- **Opções:** (a) deixar como está, que é o que o plano manda (o "Pré-visualizar" existe justamente para quem cria não abrir os próprios links); (b) se o pedido **já tem acesso** a esta playlist por outro convite (a conta ou um dos cookies), `claimInvite` responde `ok` sem gastar o novo, que continua pendente para outra pessoa; (c) guardar vários tokens por playlist.
- **Minha sugestão:** (b), que é pequena (a checagem de `isMine` olha também os outros convites da playlist) e evita o convite gasto à toa. Fica com você porque muda o que "abre para uma pessoa só" quer dizer.
- **Status:** **decidida em 2026-11-07 (T137):** a pessoa escolheu (b). `claimInvite` consulta (`findClaimedForAny`) se a conta ou algum dos cookies do aparelho já tem um convite resgatado e não revogado **desta** playlist; se tem, responde `ok` sem token e sem gastar o novo. Convite que outra pessoa já abriu continua `used`. O convite de outra playlist não conta.

### D-027 · O endereço de uma playlist só para convidados leva o título

- **Tarefa:** T127 (achado pelo E2E ao conferir o `<head>` da página)
- **Contexto:** o slug nasce do título quando a playlist é publicada (`para-a-ana-trinta-anos-rqmk4rjp`). Então o **endereço** `/p/<slug>` de uma playlist só para convidados diz o título a quem receber o link, mesmo que a página, a API, as meta tags e a imagem estejam fechadas (D14). É o caso que o plano usa como exemplo ("Para a Ana, 30 anos"). A `og:image` que o Next acrescenta à página também repete a URL com o slug. O convite em si (`/c/<código>`, T128) não tem esse problema, mas o link público que o criador manda no lugar dele sim. O slug não muda depois de publicar.
- **Dúvida:** vale impedir que o título vire parte do endereço quando a playlist é só para convidados?
- **Opções:** (a) deixar como está e avisar no editor, na seção "Quem pode ouvir" (T129): "O endereço da playlist leva o título"; (b) gerar o slug sem o título (`playlist-xxxxxxxx`) quando a audiência é `invite` no momento de publicar, e manter o slug que já existe se a audiência mudar depois; (c) deixar a pessoa editar o slug antes de publicar.
- **Minha sugestão:** (a) agora, com o aviso na T129, e (b) se você quiser que isso valha por construção: é uma linha em `publish` (`makeSlug` com um título vazio) e não muda nada para quem já publicou.
- **Status:** **decidida em 2026-11-07 (T136):** a pessoa escolheu (b). `publish` gera o slug sem o título quando a audiência é `invite` no momento de publicar; quem muda a audiência depois de publicar fica com o endereço de antes (o limite está em 05).

### D-026 · A moderação não remove uma playlist pausada

- **Tarefa:** T126
- **Contexto:** `moderate` (`services/reports.ts`) só remove uma playlist `published`: qualquer outro estado dá `wrong-state`. Uma playlist **pausada** que tem denúncias abertas (feitas antes da pausa) não pode ser removida na tela `/admin` enquanto estiver pausada; quem a pausou pode voltar a publicá-la e aí ela volta a ser removível. A pausa tira a página do ar (o ouvinte só vê "pausada por quem criou" e o título), então não há urgência. O caminho de volta tem um problema parecido: **restaurar** uma removida a põe sempre em `published`, e uma playlist que estava pausada antes de ser removida voltaria ao ar.
- **Dúvida:** a moderação deve poder remover uma pausada?
- **Opções:** (a) deixar como está (a pausa já tira a playlist do ar); (b) permitir remover de `paused`, sabendo que restaurar a põe em `published`; (c) guardar o estado anterior à remoção (uma coluna) e restaurar para ele.
- **Minha sugestão:** (a) por ora. A (c) é a certa se a moderação passar a ser usada de verdade, mas pede migration e mexe em `/admin`, que a T126 não lista.
- **Status:** aberta. A T126 seguiu a opção (a).

### D-025 · "Trazer do aparelho" oferece de novo um link que é de outra conta

- **Tarefa:** T125
- **Contexto:** o cartão "Trazer N playlists deste aparelho" lista o que `sereno-mine` guarda e a conta ainda não tem (pelo `slug`). `POST /api/me/playlists/attach` só dá dono a quem não tem, e **não diz quais links ficaram de fora** (de propósito: quem tem o link sabe que ele existe, mas a resposta não deve virar um teste de "de quem é este link"). Então um link do aparelho que já é de **outra conta** (ou de uma playlist apagada) volta a aparecer no cartão a cada visita a `/conta`, e o botão nunca o leva. Na visita em que se clicou, o cartão some e diz "As outras já são de outra conta, ou não existem mais, e ficam só neste aparelho".
- **Dúvida:** vale lembrar os que ficaram de fora, para o cartão parar de oferecê-los?
- **Opções:** (a) deixar como está (o caso é raro: exige um link de edição de uma playlist que depois foi dada a outra conta); (b) depois de trazer, comparar a lista nova da conta com os `slug` enviados e gravar os que não entraram numa chave `sereno-attach-skipped` do `localStorage`, que `pendingEntries` também ignora; (c) a API devolver os tokens que ficaram de fora (abre o teste "de quem é este link" para quem tem o link, o que só repete o que o `GET /api/edit/<token>` já responde).
- **Minha sugestão:** (a) por ora; (b) se aparecer na prática. É uma mudança só em `AttachLocal.tsx` e `attach-local.ts`.
- **Status:** aberta. A T125 seguiu a opção (a).

### D-024 · O botão "+" de adicionar faixa não envia no celular emulado (390 px), mas Enter no campo envia

- **Tarefa:** T124 (achado ao escrever `e2e/editor-owner.spec.ts`; **não** tem relação com a T124)
- **Contexto:** num editor aberto a 390 px com `isMobile` e `hasTouch` do Playwright, `getByRole("button", { name: "Adicionar faixa" }).click()` e `.tap()` não enviam o formulário de `AddTrack.tsx`: nenhum `POST /tracks` sai, o campo fica com o link e o texto "Link do YouTube reconhecido." (nenhum erro). `press("Enter")` no campo envia normalmente, e com a janela larga (1000 px, sem emulação de celular) o clique funciona. Reproduzido com um token comum (`/nova`, sem conta) e sem nenhuma mudança do M9 no caminho. O botão fica na borda de baixo da tela (`y` de 796 a 844 de 844), e `elementFromPoint` no centro devolve o próprio ícone, ou seja, nada o cobre. **Causa:** `components.css` esconde a `.action-bar` (`display: none`) enquanto um campo de texto tem foco, porque o teclado está aberto; o `mousedown` no "+" tira o foco do campo, a barra (sticky, embaixo) volta e cobre o botão, que está na borda de baixo da tela, e o `click` cai na barra. Sem o teclado do celular de verdade (que encolhe a janela e empurra o "+" para cima), o emulador reproduz o problema.
- **Dúvida:** num celular de verdade, com o teclado aberto, o "+" também falha? (Pelo que se vê, só se o "+" ficar na faixa de baixo da tela quando o teclado é fechado pelo toque.)
- **Opções:** (a) conferir num aparelho real (Chrome Android e Safari iPhone) e, se falhar, esconder a barra por `visibility` com atraso ou ignorar o foco quando o `pointerdown` é num botão; (b) deixar como está, já que o teclado do celular tem "Ir"/Enter, que envia.
- **Minha sugestão:** (a), em T133/T134 (passo com aparelhos reais). Se falhar, é um bug de quem cria no celular, justo o uso principal.
- **Status:** aberta. Os E2E novos da T124 usam Enter no campo; os existentes que adicionam faixa rodam na janela larga. **T129:** o mesmo vale para qualquer botão que o dedo toque logo depois de digitar num campo perto da borda de baixo (“Gerar convites”): o E2E de convites tira o foco do campo antes de clicar.

### D-023 · Cadastrar de novo um e-mail ainda não verificado troca a senha: dá para "sequestrar" um cadastro em andamento

- **Tarefa:** T119 (o plano, 12 · seções 7.3 e 8.1, manda assim)
- **Contexto:** o plano resolve o ataque de quem cadastra o e-mail **alheio** antes da dona: se a dona se cadastra depois, a senha dela **substitui** a do atacante e o link de verificação novo é o dela. O mesmo mecanismo abre o caminho inverso. Alguém que saiba que a pessoa acabou de se cadastrar (e ainda não confirmou) cadastra o mesmo e-mail com **outra** senha; a conta passa a ter a senha do atacante e a pessoa recebe um segundo e-mail de confirmação, igual ao primeiro. Se ela clicar nesse, confirma uma conta cuja senha é do atacante. Exige que o atacante acerte a janela entre o cadastro e a confirmação (e saiba o e-mail), e que a vítima clique no e-mail errado: é raro, mas é real. O limite de 5 cadastros por hora por IP e de 3 e-mails por hora por conta não impede, só limita.
- **Dúvida:** vale trocar a regra do plano?
- **Opções:** (a) manter como está (decisão do plano, 12 · 7.3); (b) só trocar a senha e o nome de uma conta não verificada se o cadastro anterior tem mais de uma hora (dentro dela, manda outro link sem mexer na senha); (c) nunca trocar: quem cadastra de novo recebe o link de verificação e, para trocar a senha, usa "esqueci a senha", que também verifica o e-mail; (d) a verificação pede a senha de novo.
- **Minha sugestão:** (c), porque "esqueci a senha" já cobre a dona legítima (o link prova o e-mail e troca a senha) e nenhum cadastro novo mexe na conta de ninguém. Custo: quem se cadastra duas vezes com senhas diferentes fica com a primeira até pedir a nova senha, e a tela de cadastro deveria dizer "se você já tentou, confirme o e-mail que enviamos ou peça uma nova senha".
- **Status:** **decidida em 2026-11-07 (T135):** a pessoa escolheu (c). Ao implementar, vi que a (c) pura reabre o **cadastro antecipado**: quem cadastra o e-mail da vítima antes dela deixa a senha dele na conta, e a vítima, ao cadastrar de novo e confirmar, ficaria com uma conta que o outro abre (a regra antiga, que trocava a senha, fechava exatamente isso; o plano de 12 · 7.3 existia por causa dele). Então `signup` não troca a senha nem o nome e **apaga a senha guardada** se a digitada for outra; mesma senha, nada muda. Quem confirma o e-mail entra sem senha e a define em "esqueci a senha" ou na Conta. Custo: quem se cadastra duas vezes com senhas diferentes fica sem senha até pedir uma nova (a dica da tela diz isso). Documentada em 05 e em 12 (7.3 e 8.1); é a R-27.

### D-022 · O que a revisão do M8 achou e ainda não foi corrigido

- **Tarefa:** M8 (T94 a T108), revisão de 2026-11-03 por dois agentes só de leitura; cada achado foi conferido no código.
- **Contexto:** os dois defeitos de maior peso viraram a T109 (varredura de links que pulava faixas entre as páginas) e a T110 (erro de campo travado preso na tela). Ficam estes, todos pequenos:
  1. **Espaçamento dos avisos só na Vercel.** `planWake` espaça as tentativas (1, 2, 4… 60 min), mas o agendador do Docker (`scheduler.ts`, a cada 5 min) roda `notifyReleases` e tenta de novo toda assinatura devida, então no Docker a espera real é de 5 min. A remoção continua só depois de 7 dias falhando. Na Vercel, cada nova tentativa usa a chave `wake-<instante>`, e várias mudanças durante uma falha abrem várias cadeias. Nada se perde nem é removido antes da hora.
  2. **(corrigido na T111)** **A reserva do aviso (`claim`) usava o `now` do início da execução.** Com envios lentos e mais de 100 avisos devidos, a reserva pode nascer já vencida e outra execução envia de novo (aviso em dobro). Correção possível: o relógio na hora do `claim`, ou `now()` do Postgres.
  3. **Hora repetida no horário de verão** (`core/calendar/calendar.ts`): o Luxon escolhe a ocorrência pela hora atual, não por um dado da playlist. Só afeta quem começa exatamente no dia da virada, com o horário dentro da hora repetida.
  4. **"Sobre" não reabre** se um erro novo chega quando já havia outro ativo na seção (`hasError` é um booleano), e a faixa recolhida de "Sobre" não tem selo.
  5. **`ReportLink`** (`src/components/listener/ReportLink.tsx`): o diálogo não bloqueia o Esc durante o envio, como a T103 fez em publicar e apagar; o "Cancelar" usa `disabled` de verdade.
  6. **Dois Esc seguidos** num diálogo ocupado (`ActionBar`, `DeletePlaylist`): o `showModal()` que reabre põe o foco no primeiro campo, e não no botão ocupado; e o "Cancelar" com `aria-disabled` não tem aparência de desabilitado (só `.btn[aria-busy]` tem estilo).
  7. **(corrigido na T112)** **`ReplyForm`:** o campo continuava editável durante o envio; apagar tudo nesse intervalo faz o botão focado virar `disabled` de verdade (o foco se perde), e o 201 apaga o que foi digitado depois.
  8. **Leitor de tela:** `aria-busy` num botão costuma ser ignorado e a troca do nome do botão focado para "Enviando…" costuma não ser falada. Só um teste com leitor de tela real confirma.
- **Dúvida:** quais destes vale corrigir agora e quais só registrar.
- **Minha sugestão:** corrigir o 2 e o 7 (pequenos, com teste), documentar o 1 (feito na R-24) e deixar o resto para quando alguém usar o editor num celular de verdade.
- **Status:** itens 2 e 7 corrigidos em 2026-11-03 (T111, T112), a pedido da pessoa; os outros seguem abertos, sem urgência.

### D-020 · Aviso no instante exato na Vercel grátis (sem depender do cron diário)

- **Tarefa:** T62 (nasce de um pedido da pessoa: "Vercel e free, mas a exatidão é crucial")
- **Contexto:** o cron do plano Hobby roda **uma vez por dia e sem garantia de minuto** (a Vercel dispara em qualquer ponto da hora marcada; doc oficial, 2026-07). O plano previa só isso, então o push na Vercel era diário. Nem o agendador do Docker era exato: rodava a cada 5 minutos.
- **Dúvida:** como avisar no segundo certo sem pagar nem exigir conta ou chave de terceiros?
- **Opções:** (a) **Vercel Queues** (beta, grátis no Hobby: 1 milhão de operações; atraso de 0 s a 7 dias; sem chave, a autenticação é o OIDC da própria Vercel) com uma mensagem por instante de liberação e o cron diário de rede de segurança; (b) **Vercel Workflow** com `sleep` até a data (também beta, 50 mil eventos grátis; pede o pacote `workflow` e mudanças no `next.config`, é mais pesado); (c) um **serviço de cron externo** (cron-job.org, Cloudflare Workers, Upstash QStash): grátis e preciso, mas exige conta de terceiros na instância (contra a regra 5) e sem garantia nossa; (d) **GitHub Actions** agendado: sem garantia de minuto (atrasos de dezenas de minutos); (e) **um cron por hora** (Hobby permite até 100 crons, cada um uma vez ao dia): a precisão continua de ±59 min; (f) **função que dorme até a hora**: o limite de 300 s impede e o cron nem acorda no minuto.
- **Minha sugestão e status:** decidida em 2026-10-31, **provisoriamente e pela IA**: opção (a), feita na T62. Como funciona: `planWake` acha o próximo instante em que uma faixa chega para quem pediu aviso; uma mensagem com atraso chega 15 s antes e a função espera o segundo exato (`sleepUntil`, que confere o relógio porque um `setTimeout` pode acordar um instante cedo); avisa com o `notifyReleases` de sempre e agenda o seguinte. A mensagem leva só o instante, e a rota **não usa nada dela**: decide pelo banco e pelo relógio. A chave de idempotência é o instante, então planejar duas vezes manda uma mensagem só. No Docker o mesmo planejamento usa um `setTimeout`. **Riscos assumidos:** (1) a fila e o gatilho `experimentalTriggers`/`queue/v2beta` são **beta** e podem mudar; por isso o cron diário continua e refaz o encadeamento, e o `notifyReleases` recupera atrasos: o pior caso é o push diário de antes, nunca um aviso perdido; (2) entra a dependência `@vercel/queue` (regra 6: registrada aqui; só é usada com `VERCEL=1`); (3) o plano Hobby é de uso **pessoal e não comercial**; (4) um aviso pode sair duas vezes (a fila é "pelo menos uma vez"): o aviso leva `tag` da playlist, então o aparelho troca um pelo outro em vez de empilhar. **T97 (2026-11-02):** cada envio reserva a assinatura no banco por 2 min (`claimed_until`), então a duplicação só volta se um envio demorar mais que isso; uma reserva que ficou para trás vence sozinha e o aviso sai depois, nunca se perde; (5) com muita gente assinando a mesma playlist, os envios saem em lotes de 10 e a cauda passa do segundo exato (o primeiro sai no instante); (6) o caminho do consumidor no `vercel.json` (`src/app/api/queues/wake/route.ts`) e a recepção real da mensagem **só se confirmam num deploy**. A pessoa deve confirmar ou escolher outra opção; trocar a opção só mexe em `queueBackend` (`jobs/wake.ts`), porque o planejamento é comum a todas.

## Decididas

### D-021 · No último passo da revelação, a ordem certa do bilhete pode ser deduzida

- **Tarefa:** revisão do R-02 (T12, T24), feita por um agente de revisão em 2026-10-31 e conferida por mim no código
- **Contexto:** o motor assenta no máximo n − 2 peças antes da liberação (`settledCount`, `src/core/reveal/state.ts`) e garante que as soltas **nunca** estão na ordem certa (rotação em `revealTokens`; D-019, item 4). No passo k = n − 2 sobram duas soltas, marcadas `settled: false` no payload: como nunca estão certas, estão sempre trocadas, e trocá-las de volta dá o bilhete inteiro. É a mesma eliminação que a D-003 aceitou para bilhetes de 2 peças (`reveal.test.ts`, "com 2 peças a ordem mostrada entrega a certa"), só que vale para todo bilhete. Numa janela de 24 h, isso acontece cerca de 9,6 h antes da liberação num bilhete de 4 peças e 4,6 h antes num de 8 (o agente acertou a ordem em 1200 de 1200 bilhetes sorteados com `cryptoRandom`). Nada da **música** vaza: título, artista e links seguem fechados até a hora.
- **Achado vizinho (A2):** cada gravação do bilhete durante a revelação sorteia uma permutação nova (`saveNote`, `services/editor.ts`), e só a faixa liberada trava a edição. Quem consultou a página antes e depois de uma edição junta as peças assentadas dos dois sorteios: com 8 palavras e uma edição às 16 h de 24, a ordem inteira fica dedutível em 23% dos casos, cerca de 3,4 h antes do A1. Depende de o criador editar dentro da janela.
- **Achado de 2026-10-31, segunda rodada (conferido no código):** as peças soltas aparecem sempre na ordem relativa de `initialOrder`, que o ouvinte já viu no passo 0. Quando essa ordem relativa por acaso é a certa, `revealTokens` faz a rotação, e a mudança é **visível**: quem compara deduz que a ordem relativa anterior era a certa e lê o bilhete inteiro. Simulado: acontece em cerca de 1 bilhete em 6, em média de 3 h (20 peças) a 15 h (4 peças) antes da liberação. Por isso "parar em n − 3" sozinho não basta: o sorteio que precisaria da rotação tem de ser recusado já em `prepareNote`, como os que mostram a resposta cedo.
- **Dúvida:** quanto da ordem pode ser deduzível antes da hora? A regra "nada que revele a ordem final" (07, AGENTS.md regra 1) fala da ordem **mostrada**; a dedução não estava no modelo de ameaça.
- **Opções para o A1:** (a) **aceitar**: o "quase pronto" é parte da graça, e a música continua fechada; documentar no ADR 0002; (b) **parar mais cedo**: no máximo n − 3 peças assentadas (sobram 3 soltas, nunca todas certas, ou seja, 5 ordens possíveis em vez de 1); exige subir o mínimo de peças e muda o ritmo do fim; (c) **deixar o último par ao acaso**: a ordem mostrada às vezes estaria certa sem o ouvinte saber (50%), o que contraria o item 4 da D-019; (d) **não mandar `settled`**: ajuda pouco, porque dá para ver quais peças pararam de mexer entre duas consultas.
- **Opções para o A2:** (a) aceitar e avisar no editor que mudar o bilhete durante a revelação o reembaralha; (b) travar o bilhete também durante a revelação; (c) ao regravar, manter a parte já assentada do sorteio anterior quando as peças forem as mesmas.
- **Achados menores:** linhas de antes da T58 não passaram por `showsAnswerEarly` e a leitura não confere de novo (sem dados de produção, risco quase nulo); maiúsculas, pontuação e `groups` dão pistas de ordem (por projeto); a regra do ESLint só bloqueia o alias `@/server/**` e não pega `../../server/…` vindo de um componente (nenhum caso hoje). Lacunas de teste: rotas do ouvinte importando `repos`/`db` direto, `seededRandom` em código de produção, import relativo de componente para o servidor.
- **Minha sugestão e status:** **aberta, para a pessoa**. Não mexi no motor: muda a promessa do produto (ADR 0002). Minha sugestão é (b) para o A1 e (a) para o A2, e fechar as três lacunas de teste numa tarefa curta. Nada disso bloqueia o deploy: nenhum dado da música vaza.
- **Atualização de 2026-10-31, noite (T68, só na branch `d021-bilhete-nao-dedutivel`):** implementei a recomendação de `proximos-passos.md` para a pessoa só precisar dizer sim. Para o A1, (b) e mais: no máximo n − 3 assentadas, com a curva indo até n − 3 (o último passo vem mais tarde); a primeira e a última peça assentam primeiro; `prepareNote` recusa o sorteio que precisaria girar as soltas (`needsRotation`); mínimos sobem para 5 palavras e 5 letras (muda o item 2 da D-019: bilhetes de 4 palavras passam ao modo letras). Para o A2, troquei a (a) pela (b): desde que a revelação começou para alguém (`noteLockedUpTo`), mudar ou tirar o bilhete é 409 `LOCKED`; o que deixa as mesmas peças (espaços) passa e mantém o sorteio; faixa sem bilhete pode ganhar um. Avisar e deixar reembaralhar não fechava o furo. **Não fiz:** travar mover a faixa em revelação (a recomendação não pedia; mover para depois esconde o bilhete e reaparece com o mesmo sorteio, sem vazamento novo) (as três lacunas de teste do ESLint ficaram para a T71, abaixo). **Verificado:** um atacante que conhece o algoritmo e só vê os payloads fica sempre com ao menos 2 bilhetes possíveis (500 + 500 casos, também com peças repetidas); o mesmo atacante acerta 200 de 200 com a regra antiga. **Status:** a pessoa disse sim em 2026-10-31 e a T68 entrou na `main`. **T71 (2026-11-01) fechou as três lacunas de teste do ESLint:** as regras de fronteira passaram a ter testes com o ESLint de verdade (`src/lint-boundaries.test.ts`), e o componente que importa o servidor por caminho relativo, a rota do ouvinte que importa `repos`/`db` direto e o `seededRandom` em código de produção agora são recusados.

### D-016 · `@lhci/cli` como dependência de desenvolvimento

- **Tarefa:** T53
- **Contexto:** a T53 manda rodar o Lighthouse CI com orçamento e diz: "Se `@lhci/cli` não estiver na lista de dependências, registre a aprovação em `DUVIDAS.md` antes". O pacote não está na tabela de 02-arquitetura.
- **Dúvida:** a tarefa nomeia o pacote e prevê esta exceção; basta registrar, ou a pessoa quer decidir antes?
- **Opções:** (a) `@lhci/cli` em `devDependencies`, só para a CI e para `pnpm perf`; (b) rodar o Lighthouse pelo `npx` na CI, sem entrar no `package.json` (sem versão fixa no lockfile); (c) não medir.
- **Minha sugestão:** (a): a versão fica fixa no lockfile e o orçamento roda igual na CI e na máquina de quem desenvolve. Não entra no app (nem no bundle, nem na imagem Docker, que instala só as dependências de produção).
- **Status:** decidida em 2026-11-02 **pela pessoa**: confirmada a opção (a). Antes, aplicada **provisoriamente e pela IA**: opção (a), `@lhci/cli` 0.15.1. Se a pessoa preferir (b), basta tirar o pacote e trocar `pnpm exec lhci` por `npx @lhci/cli@0.15.1` em `scripts/perf.ts`.
- **2026-10-31:** a pessoa pediu uma explicação melhor antes de confirmar; ela foi dada na conversa (o `@lhci/cli` soma cerca de 335 pacotes ao lockfile, só de desenvolvimento). A decisão continua aberta.

### D-019 · Bilhete curto embaralhado por letras: o que a regra deixa em aberto

- **Tarefa:** T58 (nasce da nova regra da D-003)
- **Contexto:** a pessoa decidiu que, com menos de 4 palavras, o bilhete se embaralha **por letras** em vez de ficar escondido. A regra não diz como tratar a pontuação, as palavras de poucas letras, as letras repetidas nem o que mostrar de cada palavra.
- **Dúvida:** como fechar esses detalhes sem entregar o bilhete?
- **Minha sugestão e status:** decidida em 2026-10-31, **provisoriamente e pela IA**. (1) **Todas** as letras do bilhete se embaralham juntas, inclusive entre palavras, e os espaços ficam onde estão: o ouvinte vê o formato (quantas letras tem cada palavra, `groups` no payload) e as letras trocando de lugar. (2) Cada caractere que não é espaço conta como uma letra, pontuação e emoji inclusos (o acento fica junto da letra: o segmentador agrupa). (3) São precisos **4 caracteres ou mais e ao menos 2 diferentes**; abaixo disso ("Oi", "Sim", "aaa") o bilhete só aparece na liberação, porque com 2 caracteres há uma única outra ordem e com 3 a certa sai por eliminação cedo demais. (4) Letras ou palavras repetidas podem fazer um passo mostrar o texto certo por acaso ("a a b b" com as duas palavras trocadas): ao salvar, o servidor confere que **nenhum passo antes da liberação mostra a ordem certa** e sorteia de novo (até 50 vezes); se não achar, o bilhete não se embaralha. Isso vale também para o modo por palavras (era um furo pequeno que já existia). (5) Linhas gravadas antes da T58 com 1 a 3 palavras continuam sem se embaralhar até o bilhete ser salvo de novo (a migration não sabe separar letras); não há dados de produção. (6) O mínimo do modo por palavras passou de 3 para 4 (`MIN_SCRAMBLE_WORDS`) e o de letras é `MIN_SCRAMBLE_LETTERS = 4`. Feita na T58. **2026-11-02:** decidida **pela pessoa**, que confirmou os itens 1 a 4.

### D-018 · Titular da licença MIT e botão de deploy da Vercel

- **Tarefa:** T54
- **Contexto:** 02 manda ter um `LICENSE` (MIT), mas o arquivo não existia, e o README precisa citar a licença. O botão "Deploy na Vercel" de 09 traz um parâmetro `stores` (Neon) que, segundo o próprio 09, "muda de tempos em tempos".
- **Dúvida:** (1) quem é o titular do copyright; (2) se o botão com `stores` funciona hoje.
- **Opções:** (1) o nome da pessoa dona do repositório, ou outro (organização, "Contribuidores do Sereno"); (2) botão com `stores`, ou só `repository-url` e o passo do Neon explicado no guia.
- **Minha sugestão:** (1) "Marcelo Giazzon", tirado do usuário do Git e do GitHub, a confirmar; (2) só `repository-url`, porque não consigo testar o botão aqui.
- **Status:** decidida em 2026-10-31 **pela pessoa**: confirmados o titular "Marcelo Giazzon" e o botão só com `repository-url`.

### D-017 · O orçamento de 120 kB de JS não cabe no Next 16, e a nota 90 de desempenho depende da máquina

- **Tarefa:** T53
- **Contexto:** o orçamento da T53 é desempenho ≥ 90, acessibilidade ≥ 95, boas práticas ≥ 95 e JS inicial ≤ 120 kB comprimido, na página do ouvinte (celular). Medi com o Lighthouse CI 0.15.1 num build de produção (`next start`, gzip), 3 execuções, mediana, uma playlist com faixa de hoje, faixa em revelação e faixa fechada. **Acessibilidade 1,00 e boas práticas 0,96: passam.** **JS: 149,7 kB.** O que não é nosso: só o framework (React DOM 72 kB, roteador do Next 48 kB, runtime do Turbopack e dois chunks pequenos) já soma **136 kB** (medido em `/nova` e em `/`, que chegam a 141 kB com o código das duas telas); o código do ouvinte e o `next/link` acrescentam ~11 kB. **Desempenho: 0,79 a 0,82.** O gargalo é o tempo de bloqueio (TBT ~700 ms com CPU 4x mais lenta): a avaliação do runtime (~460 ms) e do payload RSC (~180 ms) e a hidratação. As páginas mais simples do app (`/nova`, `/`) tiram 0,80 a 0,87 na mesma máquina. Esta máquina tem `benchmarkIndex` 773 (o Lighthouse escala pela CPU de quem mede), então a nota aqui é pessimista; a da CI só se sabe depois de rodar lá.
- **Dúvida:** o que fazer com os dois números que a pilha atual não alcança.
- **Opções:** (a) manter o plano como meta (aviso) e travar a CI num piso um pouco abaixo do que medi; (b) pôr o plano como erro e deixar a CI vermelha até alguém reduzir o framework (não há como sem trocar de pilha: Pages Router, Preact ou sem hidratação, o que a arquitetura de 02 não prevê); (c) trocar a meta de JS para ~160 kB e a de desempenho para ~75 e tratar como definitivas.
- **Minha sugestão:** (a), que é o que está feito. Em `lighthouserc.json`: **erro** se acessibilidade < 0,95, boas práticas < 0,95, desempenho < 0,70 ou JS > 160 kB (pega regressão e é o que faz a CI falhar); **aviso** se desempenho < 0,90 ou JS > 120 kB (a meta do plano continua à vista em todo log). Depois da primeira rodada na CI, subir o piso de desempenho para perto do que o runner entregar.
- **Status:** decidida em 2026-10-31 **pela pessoa**: confirmada a opção (a), como está aplicada em `lighthouserc.json`. Depois da primeira rodada na CI, subir o piso de desempenho.
- **Atualização 2026-11-03 (pela pessoa):** o teto de JS sobe para **200 kB** e passa a ser o único limite, como erro. O aviso de 120 kB saiu de `lighthouserc.json`, porque a pilha atual mede ~152 kB e o aviso aparecia em toda execução. A meta de 120 kB do plano deixa de ser vigiada.

### D-015 · O aviso de push sai sempre em português

- **Tarefa:** T50
- **Contexto:** o `.ics` e a imagem OG já seguem a língua da requisição, e a interface inteira está em es e en. Mas o push é enviado pelo job `notify-releases`, sem requisição, e usa `createT(DEFAULT_LOCALE)`. A inscrição (`push_subscriptions`) não guarda a língua de quem a criou.
- **Dúvida:** vale guardar a língua na inscrição para o aviso sair no idioma de quem o ativou?
- **Opções:** (a) deixar em pt-BR por ora (o aviso é curto: "Uma nova música chegou"); (b) acrescentar a coluna `locale` em `push_subscriptions` (migration), gravá-la em `POST /api/push/subscribe` a partir de `getLocale` e usá-la no job.
- **Minha sugestão:** (b), numa tarefa pequena, porque quem abriu a página em espanhol e recebe o aviso em português estranha. Não fiz na T50 por mexer no schema e na API, fora dos arquivos da tarefa.
- **Status:** decidida em 2026-10-31 **pela pessoa**: opção (b). Tarefa T57.

### D-014 · O que a prévia do criador mostra, e o que ela esconde

- **Tarefa:** T46
- **Contexto:** 10 diz que `/e/[token]/previa?dia=N` renderiza "a mesma árvore do ouvinte" em `revealStart(N) + 60%` da janela, validando o token. Não diz o que fazer com o que só vale para quem ouve de verdade (calendário, push, denúncia), com os componentes que falam com a API pública pelo slug (um rascunho não existe lá), com o modo presente (não há ouvinte) e com a playlist removida.
- **Minha sugestão e status:** decidida em 2026-10-30, **provisoriamente e pela IA**. (1) A prévia usa um slug fictício (`previa`, que nenhum slug real tem: todos terminam em `-` e 8 caracteres), para os componentes não chamarem `/api/p/<slug>/…` nem gravarem o "ouvida" no `localStorage` da playlist de verdade. (2) Calendário (`.ics`), aviso por push e "Denunciar" ficam de fora da prévia (`preview` em `ListenerScreen`); o resto da página é igual. (3) No modo presente a prévia conta a partir da data de início da playlist, sem criar ouvinte nenhum. (4) Playlist removida pela moderação: 404 (não há o que prever). (5) `?dia=` inválido, negativo ou além da última faixa é ajustado, nunca erro. (6) A hora é fixa (60% da janela): a página não "anda" na prévia, e um bilhete em revelação não troca de ordem sozinho. (7) O botão "Pré-visualizar" fica na barra de baixo do editor, antes e depois de publicar, e a barra publicada perdeu o botão desabilitado "Publicada" (com três botões o texto quebrava em duas linhas a 390 px; o cabeçalho e o painel de compartilhar já dizem que está no ar).
- **Confirmada pela pessoa em 2026-10-31.**

### D-013 · O que conta como "link indisponível" e quais faixas a checagem olha

- **Tarefa:** T45
- **Contexto:** 10 diz "marque `ok` ou `broken`" para faixas ainda não liberadas, mas não diz o que fazer com uma faixa de dois links em que só um quebrou, com a falha de rede, nem se rascunho entra.
- **Dúvida:** (1) um link de dois quebrado marca a faixa?; (2) falha de rede marca `broken`?; (3) rascunho entra?
- **Minha sugestão e status:** decidida em 2026-10-30, **provisoriamente e pela IA**. (1) Sim: qualquer link quebrado marca `broken`, porque o criador quer saber mesmo que o outro toque. (2) Não: só 401, 403 e 404 do oEmbed quebram (os mesmos que `resolveLink` trata como "privado, removido ou sem incorporação"); rede fora, tempo esgotado e 5xx não afirmam nada e só a data da checagem anda, para a faixa não ficar na frente da fila para sempre. (3) Sim: o rascunho não tem faixa liberada, e é nele que o criador mais está montando a lista. Um vídeo que o dono desativa só a incorporação também aparece como `broken`, o que está de acordo com o que o editor já recusa ao adicionar.
- **Confirmada pela pessoa em 2026-10-31.**

### D-012 · Como a moderação autentica, o que "remover" faz e quem fica sabendo de uma denúncia

- **Tarefa:** T44
- **Contexto:** 05 diz só que a moderação existe com `ADMIN_TOKEN`, que a comparação é em tempo constante, que a página lista as denúncias abertas e que as ações são `remove`, `restore` e `resolve-report`. Ficaram em aberto: como a rota autentica, o que acontece com as denúncias quando se remove, como restaurar uma playlist sem denúncia aberta e se alguém é avisado de uma denúncia nova (sem e-mail nem chave de terceiros, regra 5 do AGENTS).
- **Dúvida:** (1) autenticação da rota; (2) remover resolve as denúncias?; (3) como restaurar depois de resolvê-las; (4) aviso de denúncia nova; (5) limite de tentativas no `ADMIN_TOKEN`.
- **Opções e minha sugestão:** (1) `Authorization: Bearer` na rota (a página usa `?token=`, como 05 manda); token errado é 401 na rota e 404 na página, e sem `ADMIN_TOKEN` os dois dão 404. (2) Não: remover e resolver são ações separadas, para não perder o rastro; uma playlist removida com denúncia aberta fica no cartão da denúncia, com o botão de restaurar. (3) A página tem uma seção "Playlists removidas" com as que não aparecem acima, e restaurar não depende de haver denúncia. (4) Ninguém é avisado: quem cuida da instância abre `/admin` (o criador não é avisado, e o ouvinte que denunciou não recebe resposta). (5) Nenhum limite: o token tem pelo menos 24 caracteres (`env.ts`) e a comparação não revela o tamanho; um limitador por IP não acrescentaria nada a isso e atrapalharia quem modera muitas denúncias de uma vez.
- **Status:** decidida em 2026-10-30, **provisoriamente e pela IA**, com estas opções. Dois efeitos que a pessoa deve saber: **o token vai na consulta da URL** (`/admin?token=…`), então um proxy que registra a consulta (Caddy com `log`, a Vercel) o guarda; o `next dev` não o registra (`next.config.ts`), a página manda `no-referrer`, e 05 avisa para não registrar `/admin` ou girar o `ADMIN_TOKEN`. **Só 200 denúncias abertas são carregadas por vez**, as mais antigas (a página avisa quando há mais), para uma enxurrada de denúncias não pesar a página.
- **Confirmada pela pessoa em 2026-10-31.**

### D-011 · `tokenize` deixa um espaço fino (U+202F) dentro de uma palavra, e o teste de propriedade cai de vez em quando

- **Tarefa:** T12 (achado na T43; corrigido em commit à parte)
- **Contexto:** `pnpm verify` falhou uma vez em `src/core/reveal/tokenize.test.ts` ("tokenize(s).join("") é s sem espaços em branco"). Reproduz com `pnpm exec vitest run src/core/reveal/tokenize.test.ts` repetido até sortear o caractere (2 falhas em 7 rodadas nesta sessão; semente `-1101114649`, contraexemplo `["\u202f0", "pt"]`). O `Intl.Segmenter` classifica o U+202F (espaço fino sem quebra, que o macOS e o iOS inserem em horários como "8:00 AM") como parte da palavra quando ele encosta num dígito ou letra, então o token sai como `"\u202f0"` e carrega um espaço. Isso também quebra a regra "nenhum token contém espaço" do teste vizinho. Efeito para o usuário: pequeno (um "12 h" com esse espaço vira uma palavra só no embaralhado e na contagem), nenhum vazamento. Efeito no projeto: o `pnpm verify` e o CI falham de forma intermitente.
- **Dúvida:** corrigir o `tokenize` ou o teste?
- **Opções:** (a) no `tokenize`, trocar todo caractere `\s` por um espaço comum antes de segmentar (`text.replace(/\s/g, " ")`), de modo que nenhum token tenha espaço; (b) tirar o U+202F do gerador do teste; (c) deixar como está.
- **Minha sugestão:** (a). O `prepareNote` grava as palavras e as permutações na hora de salvar o bilhete e nada no servidor reexecuta o `tokenize` na leitura (só `prepare.ts` e a contagem do editor o chamam), então os bilhetes já salvos não mudam; só `editor-state.noteWords` (a contagem para o aviso de bilhete curto) e os bilhetes salvos daqui em diante passam a contar certo. Como é o motor de embaralhar, que 04 marca para revisão humana, deixei sem tocar.
- **Status:** decidida em 2026-10-30 **pela pessoa**: opção (a). `tokenize` troca todo `\s` por um espaço comum antes de segmentar. A busca por todos os pontos de código `\s` achou dois que o segmentador cola numa palavra: o U+202F e o U+FEFF; os dois ficam cobertos. Teste novo com os dois e com os outros espaços do JS, mais uma varredura de todos os `\s` de 16 bits; três mutantes (sem a troca, só o U+202F, apagar em vez de trocar) derrubados e 20 rodadas seguidas do teste de propriedade sem falha.

### D-010 · Idiomas oferecidos para a letra e o que "Nenhuma" faz na tradução

- **Tarefa:** T43
- **Contexto:** o servidor aceita qualquer tag BCP 47 como idioma da letra e da tradução, mas o editor precisa de uma tela para escolher. O protótipo (`criador.html`) só mostra Português, Espanhol e Inglês, e uma lista "Nenhuma" para a tradução. Escolher "Nenhuma" num toque, com a tradução já escrita, apagaria o texto.
- **Dúvida:** que idiomas listar, qual é o padrão, e o que acontece ao escolher "Nenhuma" com texto?
- **Opções:** (a) lista fixa curta, padrão no idioma da interface, "Nenhuma" bloqueada enquanto há texto; (b) campo livre para a tag; (c) "Nenhuma" apaga a tradução na hora.
- **Minha sugestão:** (a). **Status:** decidida em 2026-10-30, **provisoriamente e pela IA**. Dez idiomas em `LYRIC_LANGUAGES` (`pt es en fr it de ca ja ko ru`), com o nome vindo do `Intl.DisplayNames` na língua da interface; um idioma já guardado fora da lista (vindo do seed ou da API) continua escolhível. O padrão da letra é o idioma da interface. "Nenhuma" fica desabilitada enquanto a tradução tem texto, e a dica diz como tirá-la (apagar o texto). Quem quiser outro idioma na tela acrescenta o código em `src/components/editor/lyrics.ts`. **A pessoa deve confirmar a lista.**
- **Confirmada pela pessoa em 2026-10-31.**

### D-009 · Quais serviços de push o servidor aceita, e o `subject` do VAPID

- **Tarefa:** T42
- **Contexto:** o `endpoint` de `POST /api/p/:slug/push` vem do navegador de quem visita a página, e o servidor faz um POST nele a cada faixa liberada. Sem restrição, qualquer visitante aponta o servidor para um endereço interno (SSRF); o item 13 de 07 só cobre os `fetch` para YouTube e Spotify. Além disso, o `web-push` só aceita `subject` https ou `mailto:`, e o `PUBLIC_URL` de desenvolvimento é `http://127.0.0.1:3000`.
- **Dúvida:** que hosts aceitar, e o que fazer com o `subject` em http?
- **Opções:** (a) lista fixa dos serviços dos navegadores; (b) qualquer https público; (c) sem restrição, como no exemplo de 05.
- **Minha sugestão:** (a). **Status:** decidida em 2026-10-29, **provisoriamente e pela IA**. O endereço só passa se tiver `https://host/caminho?consulta` (sem `@`, `:`, barra invertida, maiúsculas nem `/../`, até 2048 caracteres), for idêntico à sua forma normalizada pelo `new URL` e o host for `fcm.googleapis.com` (Chrome, Edge, Brave, Opera, Samsung), `push.services.mozilla.com` e subdomínios (Firefox), `*.push.apple.com` (Safari e PWA do iPhone) ou `*.notify.windows.com` (WNS). A forma estrita existe porque o `web-push` lê o endereço com o `url.parse` antigo e o `new URL` pode ler outro host no mesmo texto. Um serviço de push fora da lista (UnifiedPush, por exemplo) recebe 400 ao assinar; é só acrescentar o host em `src/server/security/push-endpoint.ts`. O `subject` é o `PUBLIC_URL` e, quando ele é http (só desenvolvimento), troca o esquema para https. **A pessoa deve confirmar a lista**, e 07 (item 13 e a checklist da T55) deveria citar os hosts de push.
- **Confirmada pela pessoa em 2026-10-31.**

### D-008 · Um aparelho, uma playlist: o `endpoint` do push é único

- **Tarefa:** T42
- **Contexto:** `push_subscriptions.endpoint` é `unique` (03), e o navegador dá **um** endpoint por aparelho. Assinar os avisos de uma segunda playlist no mesmo navegador **move** a linha para ela (o `upsert` é por `endpoint`, como 05 manda), e a primeira deixa de receber. Aconteceu no teste com o Chrome de verdade: assinar o advento tirou a assinatura da playlist de teste. A página da primeira continua dizendo "Avisos ativados", porque o endereço guardado no aparelho ainda confere com o do navegador.
- **Dúvida:** quem recebe duas playlists (de duas pessoas, por exemplo) deve poder ser avisado das duas?
- **Opções:** (a) deixar como está: um aparelho avisa de uma playlist por vez; (b) trocar a restrição por `unique (playlist_id, endpoint)` numa migration. Aí o `upsert` e o `DELETE` já falam em `(playlist, endpoint)`, e o `NotifyButton` já guarda uma marca por slug, mas ao desativar uma playlist ele só pode chamar `subscription.unsubscribe()` se nenhuma outra usar o endpoint (hoje ele sempre chama).
- **Minha sugestão:** (b), numa tarefa pequena depois do M2: é o caso comum de quem ganha duas playlists, e o custo é uma migration e uma condição no botão. Deixei a T42 como 03 e 05 pedem.
- **Status:** decidida em 2026-10-31 **pela pessoa**: opção (b), junto com a D-015, numa só migration. Tarefa T57.

### D-007 · "Pré-visualizar" fica fora do editor até a T46

- **Tarefa:** T35
- **Contexto:** 06 manda a `ActionBar` ter "Pré-visualizar" (abre `/e/<token>/previa`), mas essa rota é da T46 (M2). Um botão que leva a um 404 num marco M1 é pior que a falta dele.
- **Dúvida:** pôr o botão agora (levando a um 404 até a T46) ou só quando a rota existir?
- **Opções:** (a) omitir até a T46 e ela acrescenta o botão; (b) pôr já.
- **Minha sugestão:** (a).
- **Status:** decidida em 2026-10-29, **provisoriamente e pela IA**: opção (a). `ActionBar` não tem o botão; a T46 o acrescentou (2026-10-30; a chave `editor.preview` passou a ser usada e o teste de chaves não a deixa mais de fora).
- **Confirmada pela pessoa em 2026-10-31.**

### D-006 · Onde fica o botão de apagar a playlist?

- **Tarefa:** T35
- **Contexto:** a rota `DELETE /api/edit/:token` existe desde a T25 (apaga a playlist e tudo em cascata, 204), mas nenhuma tarefa do plano põe um botão para ela no editor: a lista de componentes de 06 (`ActionBar`, `SharePanel`...) e os arquivos da T35 não o citam, e a T44 (moderação) é sobre denúncias, não sobre o criador apagar a própria playlist. Sem o botão, quem quer retirar uma playlist só consegue pela API.
- **Dúvida:** o editor da primeira versão precisa de um "Apagar playlist"?
- **Opções:** (a) não, fica para depois do lançamento e a rota serve a quem usa `curl` (como em `exemplos-curl.md`); (b) um botão no fim do `SharePanel` (e, para rascunho, no fim da página), com confirmação que pede para digitar o título; (c) só para rascunho.
- **Minha sugestão:** (b), numa tarefa pequena depois da T35, porque o produto não tem conta e o link de edição é a única forma de a pessoa retirar o que publicou (privacidade). Deixei a T35 sem ele para não acrescentar requisito.
- **Status:** decidida em 2026-10-31 **pela pessoa**: opção (b). Tarefa T56.

### D-005 · O que o criador pode fazer numa playlist removida pela moderação

- **Tarefa:** T22
- **Contexto:** 03 diz que uma playlist `removed` responde 410 ao ouvinte e que "só o `/admin` reverte". 05 define `GONE` (410), mas não diz o que o token de edição de uma playlist removida pode fazer. A `EditorView` tem `status: "removed"`, então a leitura existe.
- **Dúvida:** o criador pode mudar ou apagar uma playlist removida?
- **Opções:** (a) pode ler; qualquer mudança dá 410, inclusive apagar; (b) pode ler e apagar; (c) nem ler (410).
- **Minha sugestão:** (a). O criador vê que foi removida (a tela mostra o motivo), e nada que apague a denúncia ou o conteúdo acontece por fora do `/admin`. Apagar também dá 410 porque `ON DELETE CASCADE` levaria as denúncias junto.
- **Status:** decidida em 2026-10-29, **provisoriamente e pela IA**: opção (a). `getEditor` devolve a view com `status: "removed"`, `publicUrl: null` e nenhuma faixa editável; `updatePlaylist`, `addTrack`, `updateTrack`, `deleteTrack`, `reorderTracks`, `publish` e `deletePlaylist` respondem `GONE`. Para mudar, é só `assertNotRemoved` em `src/server/services/editor.ts`.
- **Confirmada pela pessoa em 2026-10-31.**

### D-004 · A faixa que passa de “fechada” a “em revelação” só aparece ao recarregar

- **Tarefa:** T33 (a causa está na T24)
- **Contexto:** a contagem (`Countdown`) chama `router.refresh()` ao zerar, então a virada para “liberada” é automática. A virada de `locked` para `revealing` (o bilhete começa a se embaralhar 24 h antes) não é: o cartão continua com “O bilhete aparece 24 h antes da música.” até alguém recarregar. O cliente não tem como saber o instante: a `ListenerView` entrega só `position` e `releaseAt` da faixa fechada, e a janela de revelação é `min(dayLengthSeconds, 24 h)` (`revealWindowMs`), cujo `dayLengthSeconds` a view não traz. Só acontece com a próxima faixa a mais de um dia de distância (antes da primeira faixa, ou calendário com intervalos maiores que um dia); com um dia entre as faixas, a próxima já está sempre em revelação.
- **Dúvida:** vale mostrar o bilhete aparecendo sozinho nesse caso raro?
- **Opções:** (a) deixar como está: o `router.refresh()` da liberação e qualquer recarga acertam; (b) a `toListenerView` incluir `revealStartAt` nas faixas `locked` (não revela nada que `releaseAt` menos 24 h já não diga) e o `Countdown` fazer um refresh nesse instante; (c) o `Countdown` fazer um refresh quando faltar 24 h (errado para dias curtos de teste).
- **Minha sugestão:** (a) por ora. A (b) mexe na T24 (revisão humana pendente) para um caso raro e de pouco custo para quem espera.
- **Status:** decidida em 2026-10-31 **pela pessoa**: opção (a), fica como está.

### D-003 · Bilhete de uma palavra aparece inteiro durante a revelação

- **Tarefa:** T12 (a decisão afeta T22 e T24)
- **Contexto:** o motor limita `k` a `n − 2` para nunca completar o texto antes da hora. Com `n = 1` não há como embaralhar: `settledCount(1, p)` é 0, mas a única palavra já cai na única posição, que é a certa. `revealTokens` e `revealPayload` mostram o bilhete inteiro nas 24 h de revelação. O documento 07 só garante "nunca completo antes da hora" para bilhetes com 2 ou mais palavras. O código de `core/reveal` está como em 04; o furo está na regra de quem o chama.
- **Dúvida:** o que fazer com bilhetes de 0 ou 1 palavra enquanto a faixa está em `revealing`.
- **Opções:** (a) exigir pelo menos 2 palavras ao salvar o bilhete (erro de validação na T22); (b) a `toListenerView` não envia `RevealPayload` quando `n < 2` e só mostra o bilhete na liberação, sem restringir o criador; (c) aceitar como está.
- **Minha sugestão:** (b), na T24, com um aviso no editor (T35) de que bilhetes de uma palavra só aparecem na hora. Garante o anti-spoiler por construção e deixa o criador escrever "Saudade.".
- **Status:** decidida em 2026-10-28, **provisoriamente e pela IA, à espera de revisão humana** (a T24 pede revisão): opção (b), mas ampliada de "menos de 2" para "menos de 3 palavras". Com 2 palavras o motor, que nunca mostra a ordem certa, entrega a certa por eliminação (a outra), como um teste novo mostra em 50 sementes; então embaralhar 1 ou 2 palavras não esconde nada. `core/reveal` ganhou `MIN_SCRAMBLE_WORDS = 3` e `canScramble(n)`; `toListenerView` manda `reveal: null` para bilhetes mais curtos, que só aparecem na liberação, e o criador não é restringido. O aviso no editor de que bilhetes de 1 ou 2 palavras só aparecem na hora está em `TrackEditor` (T35). Para reverter, basta mudar `MIN_SCRAMBLE_WORDS`.
- **Nova decisão (2026-10-31, pela pessoa):** a regra mudou. Com **menos de 4 palavras** o bilhete passa a ser embaralhado **por letras**, em vez de ficar escondido até a liberação; com 4 ou mais, continua por palavras. Os detalhes que a regra deixa em aberto (bilhete curtíssimo, pontuação, letras repetidas) estão na D-019. Tarefa T58; até ela ficar pronta vale o que está acima.

### D-002 · Ferramentas do ambiente: Node 24, pnpm 10 e Docker ausentes

- **Tarefa:** T01 (bloqueia T01 a T05 e tudo que vem depois)
- **Contexto:** a máquina tem Node v18.19.1 e npm 9.2.0. Não há `pnpm`, `docker`, `psql`, gerenciador de versões do Node (nvm, fnm, volta) nem `sudo` sem senha. O plano exige Node 24 (`.nvmrc`), pnpm 10 e PostgreSQL 17 via Docker. O Next.js 16 não roda no Node 18 (pede 20.9 ou mais).
- **Dúvida:** como obter as ferramentas sem mexer no sistema por conta própria.
- **Opções:** (a) a pessoa instala Node 24 e pnpm 10 (e o Docker, para T03) e reabre a sessão; (b) a IA instala o `fnm` e o Node 24 só no diretório do usuário, e o pnpm via `corepack`; (c) avançar só nas tarefas de `src/core` (T10 a T16) com o Node 18, o que a T02 ainda impede, pois depende do Vitest e do ESLint do projeto.
- **Minha sugestão:** (a) ou (b), à escolha da pessoa. O Docker pede `sudo`, então fica com ela.
- **Status:** decidida em 2026-10-28: Node 24.22.1 e pnpm 10.34.9 instalados em `~/.local` (fnm 1.39.0), sem alterar o `.bashrc`; em um shell novo, rode `eval "$(~/.local/bin/fnm env --shell bash)" && fnm use 24`. Docker 29.9.2 e Compose v5.6.1 instalados pela pessoa. Uma sessão aberta antes de entrar no grupo `docker` precisa de `sg docker -c "<comando>"` (ou de um novo login).
