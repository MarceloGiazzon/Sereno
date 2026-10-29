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

### D-004 · A faixa que passa de “fechada” a “em revelação” só aparece ao recarregar
- **Tarefa:** T33 (a causa está na T24)
- **Contexto:** a contagem (`Countdown`) chama `router.refresh()` ao zerar, então a virada para “liberada” é automática. A virada de `locked` para `revealing` (o bilhete começa a se embaralhar 24 h antes) não é: o cartão continua com “O bilhete aparece 24 h antes da música.” até alguém recarregar. O cliente não tem como saber o instante: a `ListenerView` entrega só `position` e `releaseAt` da faixa fechada, e a janela de revelação é `min(dayLengthSeconds, 24 h)` (`revealWindowMs`), cujo `dayLengthSeconds` a view não traz. Só acontece com a próxima faixa a mais de um dia de distância (antes da primeira faixa, ou calendário com intervalos maiores que um dia); com um dia entre as faixas, a próxima já está sempre em revelação.
- **Dúvida:** vale mostrar o bilhete aparecendo sozinho nesse caso raro?
- **Opções:** (a) deixar como está: o `router.refresh()` da liberação e qualquer recarga acertam; (b) a `toListenerView` incluir `revealStartAt` nas faixas `locked` (não revela nada que `releaseAt` menos 24 h já não diga) e o `Countdown` fazer um refresh nesse instante; (c) o `Countdown` fazer um refresh quando faltar 24 h (errado para dias curtos de teste).
- **Minha sugestão:** (a) por ora. A (b) mexe na T24 (revisão humana pendente) para um caso raro e de pouco custo para quem espera.
- **Status:** aberta

### D-006 · Onde fica o botão de apagar a playlist?
- **Tarefa:** T35
- **Contexto:** a rota `DELETE /api/edit/:token` existe desde a T25 (apaga a playlist e tudo em cascata, 204), mas nenhuma tarefa do plano põe um botão para ela no editor: a lista de componentes de 06 (`ActionBar`, `SharePanel`...) e os arquivos da T35 não o citam, e a T44 (moderação) é sobre denúncias, não sobre o criador apagar a própria playlist. Sem o botão, quem quer retirar uma playlist só consegue pela API.
- **Dúvida:** o editor da primeira versão precisa de um "Apagar playlist"?
- **Opções:** (a) não, fica para depois do lançamento e a rota serve a quem usa `curl` (como em `exemplos-curl.md`); (b) um botão no fim do `SharePanel` (e, para rascunho, no fim da página), com confirmação que pede para digitar o título; (c) só para rascunho.
- **Minha sugestão:** (b), numa tarefa pequena depois da T35, porque o produto não tem conta e o link de edição é a única forma de a pessoa retirar o que publicou (privacidade). Deixei a T35 sem ele para não acrescentar requisito.
- **Status:** aberta

### D-008 · Um aparelho, uma playlist: o `endpoint` do push é único
- **Tarefa:** T42
- **Contexto:** `push_subscriptions.endpoint` é `unique` (03), e o navegador dá **um** endpoint por aparelho. Assinar os avisos de uma segunda playlist no mesmo navegador **move** a linha para ela (o `upsert` é por `endpoint`, como 05 manda), e a primeira deixa de receber. Aconteceu no teste com o Chrome de verdade: assinar o advento tirou a assinatura da playlist de teste. A página da primeira continua dizendo "Avisos ativados", porque o endereço guardado no aparelho ainda confere com o do navegador.
- **Dúvida:** quem recebe duas playlists (de duas pessoas, por exemplo) deve poder ser avisado das duas?
- **Opções:** (a) deixar como está: um aparelho avisa de uma playlist por vez; (b) trocar a restrição por `unique (playlist_id, endpoint)` numa migration. Aí o `upsert` e o `DELETE` já falam em `(playlist, endpoint)`, e o `NotifyButton` já guarda uma marca por slug, mas ao desativar uma playlist ele só pode chamar `subscription.unsubscribe()` se nenhuma outra usar o endpoint (hoje ele sempre chama).
- **Minha sugestão:** (b), numa tarefa pequena depois do M2: é o caso comum de quem ganha duas playlists, e o custo é uma migration e uma condição no botão. Deixei a T42 como 03 e 05 pedem.
- **Status:** aberta

## Decididas

### D-009 · Quais serviços de push o servidor aceita, e o `subject` do VAPID
- **Tarefa:** T42
- **Contexto:** o `endpoint` de `POST /api/p/:slug/push` vem do navegador de quem visita a página, e o servidor faz um POST nele a cada faixa liberada. Sem restrição, qualquer visitante aponta o servidor para um endereço interno (SSRF); o item 13 de 07 só cobre os `fetch` para YouTube e Spotify. Além disso, o `web-push` só aceita `subject` https ou `mailto:`, e o `PUBLIC_URL` de desenvolvimento é `http://127.0.0.1:3000`.
- **Dúvida:** que hosts aceitar, e o que fazer com o `subject` em http?
- **Opções:** (a) lista fixa dos serviços dos navegadores; (b) qualquer https público; (c) sem restrição, como no exemplo de 05.
- **Minha sugestão:** (a). **Status:** decidida em 2026-10-29, **provisoriamente e pela IA**. O endereço só passa se tiver `https://host/caminho?consulta` (sem `@`, `:`, barra invertida, maiúsculas nem `/../`, até 2048 caracteres), for idêntico à sua forma normalizada pelo `new URL` e o host for `fcm.googleapis.com` (Chrome, Edge, Brave, Opera, Samsung), `push.services.mozilla.com` e subdomínios (Firefox), `*.push.apple.com` (Safari e PWA do iPhone) ou `*.notify.windows.com` (WNS). A forma estrita existe porque o `web-push` lê o endereço com o `url.parse` antigo e o `new URL` pode ler outro host no mesmo texto. Um serviço de push fora da lista (UnifiedPush, por exemplo) recebe 400 ao assinar; é só acrescentar o host em `src/server/security/push-endpoint.ts`. O `subject` é o `PUBLIC_URL` e, quando ele é http (só desenvolvimento), troca o esquema para https. **A pessoa deve confirmar a lista**, e 07 (item 13 e a checklist da T55) deveria citar os hosts de push.

### D-007 · "Pré-visualizar" fica fora do editor até a T46
- **Tarefa:** T35
- **Contexto:** 06 manda a `ActionBar` ter "Pré-visualizar" (abre `/e/<token>/previa`), mas essa rota é da T46 (M2). Um botão que leva a um 404 num marco M1 é pior que a falta dele.
- **Dúvida:** pôr o botão agora (levando a um 404 até a T46) ou só quando a rota existir?
- **Opções:** (a) omitir até a T46 e ela acrescenta o botão; (b) pôr já.
- **Minha sugestão:** (a).
- **Status:** decidida em 2026-10-29, **provisoriamente e pela IA**: opção (a). `ActionBar` não tem o botão; a T46 o acrescenta (a chave `editor.preview` do i18n já existe e fica reservada: o teste de chaves a deixa de fora das "sem uso").


### D-005 · O que o criador pode fazer numa playlist removida pela moderação
- **Tarefa:** T22
- **Contexto:** 03 diz que uma playlist `removed` responde 410 ao ouvinte e que "só o `/admin` reverte". 05 define `GONE` (410), mas não diz o que o token de edição de uma playlist removida pode fazer. A `EditorView` tem `status: "removed"`, então a leitura existe.
- **Dúvida:** o criador pode mudar ou apagar uma playlist removida?
- **Opções:** (a) pode ler; qualquer mudança dá 410, inclusive apagar; (b) pode ler e apagar; (c) nem ler (410).
- **Minha sugestão:** (a). O criador vê que foi removida (a tela mostra o motivo), e nada que apague a denúncia ou o conteúdo acontece por fora do `/admin`. Apagar também dá 410 porque `ON DELETE CASCADE` levaria as denúncias junto.
- **Status:** decidida em 2026-10-29, **provisoriamente e pela IA**: opção (a). `getEditor` devolve a view com `status: "removed"`, `publicUrl: null` e nenhuma faixa editável; `updatePlaylist`, `addTrack`, `updateTrack`, `deleteTrack`, `reorderTracks`, `publish` e `deletePlaylist` respondem `GONE`. Para mudar, é só `assertNotRemoved` em `src/server/services/editor.ts`.

### D-003 · Bilhete de uma palavra aparece inteiro durante a revelação
- **Tarefa:** T12 (a decisão afeta T22 e T24)
- **Contexto:** o motor limita `k` a `n − 2` para nunca completar o texto antes da hora. Com `n = 1` não há como embaralhar: `settledCount(1, p)` é 0, mas a única palavra já cai na única posição, que é a certa. `revealTokens` e `revealPayload` mostram o bilhete inteiro nas 24 h de revelação. O documento 07 só garante "nunca completo antes da hora" para bilhetes com 2 ou mais palavras. O código de `core/reveal` está como em 04; o furo está na regra de quem o chama.
- **Dúvida:** o que fazer com bilhetes de 0 ou 1 palavra enquanto a faixa está em `revealing`.
- **Opções:** (a) exigir pelo menos 2 palavras ao salvar o bilhete (erro de validação na T22); (b) a `toListenerView` não envia `RevealPayload` quando `n < 2` e só mostra o bilhete na liberação, sem restringir o criador; (c) aceitar como está.
- **Minha sugestão:** (b), na T24, com um aviso no editor (T35) de que bilhetes de uma palavra só aparecem na hora. Garante o anti-spoiler por construção e deixa o criador escrever "Saudade.".
- **Status:** decidida em 2026-10-28, **provisoriamente e pela IA, à espera de revisão humana** (a T24 pede revisão): opção (b), mas ampliada de "menos de 2" para "menos de 3 palavras". Com 2 palavras o motor, que nunca mostra a ordem certa, entrega a certa por eliminação (a outra), como um teste novo mostra em 50 sementes; então embaralhar 1 ou 2 palavras não esconde nada. `core/reveal` ganhou `MIN_SCRAMBLE_WORDS = 3` e `canScramble(n)`; `toListenerView` manda `reveal: null` para bilhetes mais curtos, que só aparecem na liberação, e o criador não é restringido. O aviso no editor de que bilhetes de 1 ou 2 palavras só aparecem na hora está em `TrackEditor` (T35). Para reverter, basta mudar `MIN_SCRAMBLE_WORDS`.

### D-002 · Ferramentas do ambiente: Node 24, pnpm 10 e Docker ausentes
- **Tarefa:** T01 (bloqueia T01 a T05 e tudo que vem depois)
- **Contexto:** a máquina tem Node v18.19.1 e npm 9.2.0. Não há `pnpm`, `docker`, `psql`, gerenciador de versões do Node (nvm, fnm, volta) nem `sudo` sem senha. O plano exige Node 24 (`.nvmrc`), pnpm 10 e PostgreSQL 17 via Docker. O Next.js 16 não roda no Node 18 (pede 20.9 ou mais).
- **Dúvida:** como obter as ferramentas sem mexer no sistema por conta própria.
- **Opções:** (a) a pessoa instala Node 24 e pnpm 10 (e o Docker, para T03) e reabre a sessão; (b) a IA instala o `fnm` e o Node 24 só no diretório do usuário, e o pnpm via `corepack`; (c) avançar só nas tarefas de `src/core` (T10 a T16) com o Node 18, o que a T02 ainda impede, pois depende do Vitest e do ESLint do projeto.
- **Minha sugestão:** (a) ou (b), à escolha da pessoa. O Docker pede `sudo`, então fica com ela.
- **Status:** decidida em 2026-10-28: Node 24.22.1 e pnpm 10.34.9 instalados em `~/.local` (fnm 1.39.0), sem alterar o `.bashrc`; em um shell novo, rode `eval "$(~/.local/bin/fnm env --shell bash)" && fnm use 24`. Docker 29.9.2 e Compose v5.6.1 instalados pela pessoa. Uma sessão aberta antes de entrar no grupo `docker` precisa de `sg docker -c "<comando>"` (ou de um novo login).

