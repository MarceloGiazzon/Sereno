# Roteiro de revisão: T24 (o portão de dados) e T12 (o embaralhamento)

Para o item R-02 de [REVISOES.md](REVISOES.md). Cerca de 50 minutos. As linhas citadas são as do commit `d695520` e podem andar uma ou duas linhas com o tempo.

O que já se sabe antes de começar: nenhum dado da **música** (título, artista, capa, IDs ou links) chega ao navegador antes da hora por nenhuma das portas. O ponto fraco é o **bilhete**: no último passo da revelação, a ordem certa pode ser deduzida. Os números e as opções estão na [D-021](DUVIDAS.md).

## 0. Contexto (5 min)

- `docs/adr/0002-anti-spoiler.md`, itens 3 e 4, e `07-seguranca-anti-spoiler.md`, "Modelo de ameaça" e "Regras".
- **Pergunta:** "ordem final das palavras antes de R" vale só para a ordem **mostrada**, ou também para a que se **deduz** do que foi mostrado?

## Parte T24: o portão (20 min)

1. **`src/server/views/listener.ts:15-47`**: os tipos `ListenerTrack`, `PublicPlaylist` e `ListenerView`.
   - Garante: `locked` só tem `position`, `phase` e `releaseAt`; `revealing` só acrescenta `reveal`.
   - Pergunta: algum campo de `PublicPlaylist` diz algo de uma faixa?
2. **`listener.ts:69-86`** (`toPublicPlaylist`) e **`:97-166`** (`toListenerView`).
   - `:103-109`: modo presente sem cookie devolve `needs-start` sem nenhuma faixa.
   - `:122-124`: `locked`.
   - `:128-137`: `revealing` só leva `reveal` se `canScramble`.
   - `:139-156`: `released`, montado campo a campo (não há nenhum `...` no arquivo).
   - Pergunta: uma coluna nova em `tracks` teria algum caminho até aqui sem alguém escrever o campo à mão?
3. **`src/core/calendar/calendar.ts:64-66`** (`phaseAt`, com `>=` na liberação) e **`:77-88`** (`timeline`).
   - Pergunta: as fronteiras batem com `revealProgress` em `src/core/reveal/state.ts:7-12`? (Batem: no instante da liberação já é `released`.)
4. **`src/server/clock.ts:4-12`** e **`src/server/env.ts:45-50`**.
   - Garante: o cabeçalho `x-sereno-now` só vale com `SERENO_TEST_CLOCK` e fora de produção.
   - Pergunta: em algum deploy real, `NODE_ENV` pode ficar diferente de `production`?
5. **`src/server/services/listener.ts`**:
   - `:40-45`: rascunho dá 404 e playlist removida dá 410.
   - `:48-53`: o cookie precisa ter o formato do token e ser desta playlist.
   - `:55-78`: em `needs-start`, nem lê os bilhetes.
   - `:89-117`: o endpoint do bilhete devolve só `{phase:"released"}` para a faixa liberada.
   - Pergunta: todo caminho devolve algo que saiu da `view`?
6. **As portas.** Todas passam por `getListenerPage`:
   - página: `src/app/p/[slug]/page.tsx:19-49`;
   - JSON: `src/app/api/p/[slug]/route.ts:12`;
   - bilhete: `src/app/api/p/[slug]/tracks/[position]/note/route.ts:12-31`, com cache `private` (`src/server/http/respond.ts:6-21`);
   - `.ics`: `src/app/p/[slug]/calendario.ics/route.ts:20-63`, com eventos só das faixas futuras e só a posição e o título da playlist (`:40`);
   - imagem OG: `src/app/p/[slug]/opengraph-image.tsx:26-36`, que vai para `share.tsx:11-25` e `:43-59` e usa só `PublicPlaylist`.
   - Pergunta: algum `page`, `route` ou `opengraph-image` de `src/app/p/**` ou `src/app/api/p/**` importa um repo ou o `db` direto? (Hoje nenhum, e nenhum teste garante isso.)
7. **A fronteira do cliente:**
   - `src/components/listener/ListenerScreen.tsx:40-147` e `NextCard.tsx:35-77`;
   - `eslint.config.mjs:78-99`: os componentes só podem fazer `import type` de `@/server/views`.
   - Pergunta: a regra pega um import relativo como `../../server/...`? (Não pega.)
8. **Push e jobs:**
   - `src/server/jobs/notify-releases.ts:18-54`: conta só o que já foi liberado em `now`; o texto do aviso leva só a posição e o título da playlist.
   - `src/server/repos/push.ts:75-98`: só playlists publicadas.
   - `src/server/jobs/wake.ts:80-88`: a mensagem da fila leva só o instante. `:192-206`: decide pelo relógio, nunca pela mensagem.
   - `src/server/services/preview.ts:36-67`: só com o token de edição, e usa a mesma view.
9. **Os testes:** `src/server/views/listener.test.ts:147-198`, `:336-384` e `:541` em diante (propriedade com 400 playlists); `src/security-checklist.test.ts:35-48`; `e2e/anti-spoiler.spec.ts:78-125`.

## Parte T12: o embaralhamento (20 min)

10. **`src/core/random.ts:9-24`** (`cryptoRandom`, que descarta sorteios para não favorecer nenhum resultado), **`:40-47`** (Fisher–Yates) e **`:27-37`** (`seededRandom`, só para testes).
    - Pergunta: quem chama `prepareNote` em produção passa uma fonte de aleatoriedade? (Ninguém passa: `editor.ts:442` e `seed.ts:186` usam o padrão, `cryptoRandom`.)
11. **`src/core/reveal/mode.ts:31-60`** (`splitLetters` e `planNote`): por palavras, por letras ou nenhum dos dois (D-019).
    - Pergunta: `groups`, o tamanho de cada palavra no modo letras, é informação aceitável?
12. **`src/core/reveal/prepare.ts:27-58`**:
    - sorteia `initialOrder`, `settleOrder` e IDs aleatórios;
    - recusa sorteios em que `showsAnswerEarly` dá verdadeiro;
    - cai em `none` depois de 50 tentativas.
13. **`src/core/reveal/state.ts`**:
    - `:29-36`: `showsAnswerEarly`;
    - `:39-43`: o limite `k ≤ n − 2`;
    - `:52-69`: `revealTokens`, com a rotação em `:58-60` e a marca `settled` em `:66`;
    - `:100-117`: o que o cliente recebe.
    - **Pergunta central:** com n − 2 peças assentadas e marcadas, e 2 soltas que nunca estão na ordem certa, o ouvinte consegue deduzir a resposta? (Consegue: é o A1 da D-021.)
14. **`src/server/services/editor.ts`**:
    - `:435-444` (`saveNote`): texto novo gera uma permutação nova;
    - `:330-344` (`requireOpenFields`): só a faixa liberada trava;
    - `:482-493`: reordenar.
    - Pergunta: o que um ouvinte ganha ao comparar o estado antes e depois de uma edição durante a revelação? (O A2 da D-021.)
15. **Os testes:**
    - `src/core/reveal/reveal.test.ts:104-112`: o caso de 2 peças, resolvido por eliminação;
    - `reveal.test.ts:248-287` (busca exaustiva) e `:491-580` (peças repetidas);
    - `src/server/views/listener.test.ts:363-384`.

## Lacunas de teste encontradas

1. Nenhum teste confere que a ordem certa **não** se deduz dos `tokens` com `settled` (só existe o caso de 2 peças, que afirma justamente a dedução).
2. Nenhuma análise do que se ganha juntando dois estados de revelação do mesmo bilhete depois de uma edição.
3. O checklist procura `Math.random`, mas nada impede `seededRandom` ou uma fonte fixa em código de produção.
4. Nada verifica que as rotas e páginas do ouvinte, a imagem OG e o `.ics` não importam `@/server/repos` nem `@/server/db` direto.
5. Nem teste nem regra pega um import relativo (`../../server/…`) de um componente para o servidor.
6. Nada testa a leitura de um bilhete gravado antes da T58, sem a conferência de `showsAnswerEarly`.
7. A imagem OG só é testada pelo texto que recebe (`ogCardText` com `PublicPlaylist`): o E2E baixa o PNG, mas não dá para procurar texto nele.
