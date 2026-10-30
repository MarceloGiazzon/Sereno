# Exemplos com curl: a API do criador

Roteiro para criar, editar e publicar uma playlist inteira só com `curl`, sem abrir o navegador. Serve para conferir a T25 e para depurar o editor. As rotas estão em [05 · Criador](05-api.md#criador).

**Antes de começar**

- O app no ar em `http://127.0.0.1:3000` (`pnpm db:up && pnpm dev`; use `127.0.0.1`, não `localhost`).
- `curl` e `jq`.
- Internet: adicionar uma faixa consulta o oEmbed do YouTube ou do Spotify. Sem rede, suba o app com `SERENO_FAKE_OEMBED=1 pnpm dev` (só fora de produção): o título vira "Faixa <id>" e o artista "Artista <id>".
- O passo 10 simula o tempo e exige o app com `SERENO_TEST_CLOCK=1 pnpm dev`; os outros passos funcionam com ou sem ela.
- Os blocos abaixo formam **uma sessão só**: rode-os na ordem, no mesmo terminal, porque cada um usa as variáveis do anterior.

O **token de edição** vem na URL (`/api/edit/<token>`) e é a única chave da playlist: quem o tem edita e apaga. Ele só aparece na resposta da criação (no banco fica o hash), então guarde-o. Token errado e playlist inexistente dão o mesmo `404`.

## 1. Criar o rascunho

```bash
BASE=http://127.0.0.1:3000
RESP=$(curl -sS -X POST "$BASE/api/playlists" \
  -H 'Content-Type: application/json' \
  -d '{"timezone":"America/Sao_Paulo"}')
echo "$RESP" | jq .
TOKEN=$(echo "$RESP" | jq -r .editToken)
```

Resposta `201`:

```json
{ "editToken": "k7Qx9mPz2LwRa1B2c3D4e5F6", "editUrl": "http://127.0.0.1:3000/e/k7Qx9mPz2LwRa1B2c3D4e5F6" }
```

- O corpo é opcional. `timezone` é um nome IANA (padrão `America/Sao_Paulo`); o rascunho nasce para começar amanhã, às 08:00, nesse fuso.
- Se a instância tem `CREATOR_INVITE_CODE`, mande `-d '{"inviteCode":"…"}'`; sem ele, ou com ele errado, a resposta é `403 INVITE_REQUIRED`.
- Limite: 10 criações por hora por IP.

## 2. Ver o editor

```bash
curl -sS "$BASE/api/edit/$TOKEN" | jq '{playlist: .playlist | {status, title, startDate, releaseTime, calendarEditable}, faixas: (.tracks | length), limits}'
```

A resposta é a `EditorView` completa (playlist, faixas, limites). Todas as outras rotas de edição devolvem a mesma view já atualizada.

## 3. Dar título e acertar o calendário

```bash
curl -sS -X PATCH "$BASE/api/edit/$TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"title":"Três canções para a semana","description":"Uma por dia, sempre às 8h.","creatorName":"Ana","releaseTime":"08:00"}' \
  | jq '.playlist | {title, description, creatorName, startDate, releaseTime}'
```

Todos os campos são opcionais; um campo que não existe é recusado com `400`. Os do calendário (`timezone`, `releaseTime`, `startDate`, `calendarMode`, `dayLengthSeconds`) só mudam enquanto nenhuma faixa foi liberada; depois, `409 LOCKED`.

## 4. Pré-visualizar um link

```bash
curl -sS -X POST "$BASE/api/links/resolve" \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42"}' | jq .
```

Devolve a plataforma, o id, o início, o link canônico, o título, o artista e a capa. Não precisa de token. Um link que não é de faixa do YouTube ou do Spotify dá `422 LINK_UNSUPPORTED`; um vídeo privado ou removido, `502 LINK_UNREACHABLE`.

## 5. Adicionar faixas

```bash
# YouTube
curl -sS -X POST "$BASE/api/edit/$TOKEN/tracks" \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://www.youtube.com/watch?v=dQw4w9WgXcQ"}' | jq '.tracks | map({position, title, artist})'

# Spotify, com o YouTube como link alternativo (o alternativo precisa ser da outra plataforma)
curl -sS -X POST "$BASE/api/edit/$TOKEN/tracks" \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC","altUrl":"https://www.youtube.com/watch?v=9bZkp7q19f0"}' \
  | jq '.tracks | map({position, title, artist, youtube: .youtube.id, spotify: .spotify.id})'

# Terceira faixa
curl -sS -X POST "$BASE/api/edit/$TOKEN/tracks" \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://youtu.be/kJQP7kiw5Fk"}' | jq '.tracks | length'
```

Resposta `201`. A faixa entra sempre no fim. Título, artista e capa vêm do oEmbed. São 60 faixas no máximo (`409 LIMIT` na 61ª). Pré-visualizar e adicionar (ou trocar o link de uma faixa) dividem o limite de 60 consultas por hora por IP.

## 6. Escrever o bilhete, a letra e acertar o título

```bash
IDS=$(curl -sS "$BASE/api/edit/$TOKEN" | jq -r '.tracks[].id')
A=$(echo "$IDS" | sed -n 1p); B=$(echo "$IDS" | sed -n 2p); C=$(echo "$IDS" | sed -n 3p)

curl -sS -X PATCH "$BASE/api/edit/$TOKEN/tracks/$A" \
  -H 'Content-Type: application/json' \
  -d '{"title":"Meu título","note":"Para começar a semana com o pé direito e o coração leve","lyrics":{"lang":"pt-BR","body":"primeira estrofe\nsegunda estrofe"},"chords":{"body":"C G Am F"}}' \
  | jq '.tracks[0] | {title, note, lyrics, chords}'
```

- `note: ""` apaga o bilhete; `lyrics`, `translation` e `chords` aceitam `null` para apagar.
- `youtubeUrl` e `spotifyUrl` trocam (ou, com `null`, tiram) o link; a faixa precisa ficar com ao menos um. Trocar o link busca título, artista e capa de novo, **a não ser que o mesmo pedido traga `title` e `artist`**.
- Bilhete com 1 ou 2 palavras só aparece para o ouvinte na hora da liberação (não dá para embaralhar).
- Faixa já liberada só aceita `lyrics`, `translation` e `chords`; o resto dá `409 LOCKED`.

## 7. Reordenar e remover

```bash
# A nova ordem, só com as faixas editáveis: C, A, B.
curl -sS -X PUT "$BASE/api/edit/$TOKEN/tracks/order" \
  -H 'Content-Type: application/json' \
  -d "{\"trackIds\":[\"$C\",\"$A\",\"$B\"]}" | jq '.tracks | map({position, title})'

# Tira a faixa B; as posições são renumeradas.
curl -sS -X DELETE "$BASE/api/edit/$TOKEN/tracks/$B" | jq '.tracks | map({position, title})'
```

A lista de `trackIds` tem de ser exatamente a das faixas editáveis, cada uma uma vez; senão, `400`. As já liberadas ficam no topo, onde estão.

## 8. Publicar

```bash
PUB=$(curl -sS -X POST "$BASE/api/edit/$TOKEN/publish")
echo "$PUB" | jq '.playlist | {status, slug, publicUrl}'
SLUG=$(echo "$PUB" | jq -r .playlist.slug)
```

Exige título e ao menos uma faixa (`400` com a mensagem do que falta). Gera o slug definitivo (`tres-cancoes-para-a-semana-xxxxxxxx`). Publicar de novo devolve a mesma view, sem trocar o slug.

## 9. Ver como o ouvinte

```bash
curl -sS "$BASE/api/p/$SLUG" | jq '{kind, playlist: .playlist | {title, trackCount, releasedCount}, tracks}'
```

Antes da primeira liberação, cada faixa traz só `position`, `phase` e `releaseAt`: nenhum título, artista ou link. É a verificação rápida de que o anti-spoiler vale também para o que acabou de ser criado.

## 10. Depois da liberação (simulando o tempo)

Para ver uma faixa travar depois de liberada sem esperar um dia, suba o app com `SERENO_TEST_CLOCK=1 pnpm dev` e mande o cabeçalho `x-sereno-now` com um instante ISO. **Sem essa variável o cabeçalho é ignorado** (e nunca vale em produção).

```bash
INICIO=$(curl -sS "$BASE/api/edit/$TOKEN" | jq -r .playlist.startDate)
DEPOIS=$(date -u -d "$INICIO + 2 days 12 hours" +%Y-%m-%dT%H:%M:%SZ)
echo "daqui a dois dias e meio: $DEPOIS"

# As duas faixas já foram liberadas: não dá mais para editar, mover ou remover.
curl -sS "$BASE/api/edit/$TOKEN" -H "x-sereno-now: $DEPOIS" | jq '.tracks | map({position, phase, editable})'

# O título trava (409 LOCKED)...
curl -sS -X PATCH "$BASE/api/edit/$TOKEN/tracks/$A" -H "x-sereno-now: $DEPOIS" \
  -H 'Content-Type: application/json' -d '{"title":"tarde demais"}' | jq -c .error

# ...e o calendário também (409 LOCKED)...
curl -sS -X PATCH "$BASE/api/edit/$TOKEN" -H "x-sereno-now: $DEPOIS" \
  -H 'Content-Type: application/json' -d '{"releaseTime":"21:00"}' | jq -c .error

# ...mas a letra continua aceita.
curl -sS -X PATCH "$BASE/api/edit/$TOKEN/tracks/$A" -H "x-sereno-now: $DEPOIS" \
  -H 'Content-Type: application/json' -d '{"lyrics":{"lang":"pt-BR","body":"letra corrigida"}}' \
  | jq --arg a "$A" '.tracks[] | select(.id == $a) | {position, lyrics}'

# O ouvinte, nesse instante, já vê as duas faixas.
curl -sS "$BASE/api/p/$SLUG" -H "x-sereno-now: $DEPOIS" | jq '.tracks | map({position, phase, title})'
```

## 11. Denunciar e moderar

A denúncia é pública, sem token. A moderação só existe com `ADMIN_TOKEN` (24 caracteres ou mais) na instância: suba o app com `ADMIN_TOKEN=moderacao-teste-0123456789 pnpm dev`. Sem ele, tudo daqui para baixo dá `404`.

```bash
SLUG=$(curl -sS "$BASE/api/edit/$TOKEN" | jq -r .playlist.slug)

# Denunciar (5 por hora por IP). Os detalhes são opcionais.
curl -sS -X POST "$BASE/api/reports" -H 'Content-Type: application/json' \
  -d "{\"slug\":\"$SLUG\",\"reason\":\"copyright\",\"details\":\"a letra da faixa 2 é minha\"}"
# {"ok":true}  (201)

ADMIN=moderacao-teste-0123456789
ID=$(curl -sS "$BASE/api/edit/$TOKEN" | jq -r .playlist.id)

# Remover: o ouvinte passa a ver 410. Sem o Bearer certo seria 401.
curl -sS -X POST "$BASE/api/admin/playlists/$ID" -H "Authorization: Bearer $ADMIN" \
  -H 'Content-Type: application/json' -d '{"action":"remove"}'
# {"ok":true,"status":"removed"}
curl -sS -o /dev/null -w '%{http_code}\n' "$BASE/api/p/$SLUG"   # 410

# Restaurar:
curl -sS -X POST "$BASE/api/admin/playlists/$ID" -H "Authorization: Bearer $ADMIN" \
  -H 'Content-Type: application/json' -d '{"action":"restore"}'
# {"ok":true,"status":"published"}
```

A página `http://127.0.0.1:3000/admin?token=<ADMIN_TOKEN>` lista as denúncias abertas e tem os mesmos botões. Com o token errado ou sem ele, é uma `404` comum.

## 12. Apagar

```bash
curl -sS -o /dev/null -w '%{http_code}\n' -X DELETE "$BASE/api/edit/$TOKEN"
curl -sS -o /dev/null -w '%{http_code}\n' "$BASE/api/edit/$TOKEN"
```

O primeiro imprime `204` (sem corpo) e o segundo, `404`. Apagar leva junto as faixas, os bilhetes, os textos e os ouvintes.

---

## Erros que você vai ver

Todo erro tem o mesmo formato, `{"error":{"code","message","details"}}`:

| Situação | Resposta |
|---|---|
| Token errado ou playlist apagada | `404 NOT_FOUND` |
| Corpo que não é JSON, campo desconhecido, texto longo demais, data impossível | `400 VALIDATION` (`details` aponta o campo) |
| Convite errado | `403 INVITE_REQUIRED` |
| Pedido de outro site (navegador) | `403 FORBIDDEN` |
| Faixa liberada ou calendário travado | `409 LOCKED` |
| Mais de 60 faixas | `409 LIMIT` |
| Link que não é de faixa, ou alternativo da mesma plataforma | `422 LINK_UNSUPPORTED` |
| Vídeo privado, removido ou serviço fora do ar | `502 LINK_UNREACHABLE` |
| Playlist removida pela moderação | `410 GONE` (o `GET` ainda funciona) |
| Moderação sem o `Bearer` certo | `401 UNAUTHORIZED` (sem `ADMIN_TOKEN` na instância, `404`) |
| Limite por IP estourado | `429 RATE_LIMITED` com `Retry-After` (segundos) |

```bash
# Um erro de verdade, para ver o formato (e o cabeçalho):
curl -sS -i "$BASE/api/edit/token-que-nao-existe" | sed -n '1p;/^cache-control/Ip;$p'
```
