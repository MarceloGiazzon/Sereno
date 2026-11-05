# Exemplos com curl: a API do criador

Roteiro para criar, editar e publicar uma playlist inteira só com `curl`, sem abrir o navegador. Serve para conferir a T25 e para depurar o editor. As rotas estão em [05 · Criador](05-api.md#criador).

**Antes de começar**

- O app no ar em `http://127.0.0.1:3000` (`pnpm db:up && pnpm dev`; use `127.0.0.1`, não `localhost`).
- `curl` e `jq`.
- Internet: adicionar uma faixa consulta o oEmbed do YouTube ou do Spotify. Sem rede, suba o app com `SERENO_FAKE_OEMBED=1 pnpm dev` (só fora de produção): o título vira "Faixa <id>" e o artista "Artista <id>".
- O passo 10 simula o tempo e exige o app com `SERENO_TEST_CLOCK=1 pnpm dev`; os outros passos funcionam com ou sem ela.
- Os blocos abaixo formam **uma sessão só**: rode-os na ordem, no mesmo terminal, porque cada um usa as variáveis do anterior.

O **token de edição** vem na URL (`/api/edit/<token>`) e é a única chave da playlist: quem o tem edita e apaga. Ele só aparece na resposta da criação (no banco fica o hash), então guarde-o. Token errado e playlist inexistente dão o mesmo `404`. Com uma conta (M9), o mesmo segmento aceita também o **id da playlist** junto com o cookie da sessão da dona (`/api/edit/<id>`); sem a sessão certa o id também dá `404`. Ver a seção 13.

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

**Despublicar é pausar (M9, T126).** A playlist continua no mesmo endereço, mas quem abre o link vê que ela está pausada e a API do ouvinte, o `.ics` e o feed dão `404`, como num rascunho. Publicar de novo a devolve, com o mesmo `slug`:

```bash
curl -sS -X POST "$BASE/api/edit/$TOKEN/unpublish" | jq -c '.playlist | {status, publicUrl}'
# {"status":"paused","publicUrl":"http://127.0.0.1:3000/p/tres-cancoes-para-a-semana-xxxxxxxx"}
curl -sS -o /dev/null -w '%{http_code}\n' "$BASE/api/p/$SLUG"                                   # 404
curl -sS "$BASE/p/$SLUG" | grep -o 'Esta playlist está pausada por quem criou\.' | head -1       # a página diz que está pausada
curl -sS -X POST "$BASE/api/edit/$TOKEN/unpublish" | jq -c '.error.code'                       # "LOCKED": já está pausada

curl -sS -X POST "$BASE/api/edit/$TOKEN/publish" | jq -c '.playlist | {status, slug}'           # {"status":"published","slug":"…"} (o mesmo)
```

## 9. Ver como o ouvinte

```bash
curl -sS "$BASE/api/p/$SLUG" | jq '{kind, playlist: .playlist | {title, trackCount, releasedCount}, tracks}'
```

Antes da primeira liberação, cada faixa traz só `position`, `phase` e `releaseAt`: nenhum título, artista ou link. É a verificação rápida de que o anti-spoiler vale também para o que acabou de ser criado.

**Só para convidados (M9, T127).** Com `audience: "invite"` a playlist não abre para ninguém sem um convite resgatado, e nada dela (nem o título) sai. A API responde `403 ACCESS_REQUIRED`; o `.ics` e o feed, `404`; e a página, "Esta playlist é só para convidados." Sem ter como resgatar um convite ainda (a página `/c/<código>` vem na T128), o roteiro só confere a negativa e a volta:

```bash
curl -sS -X PATCH "$BASE/api/edit/$TOKEN" -H 'Content-Type: application/json' -d '{"audience":"invite"}' | jq -c .playlist.audience   # "invite"
curl -sS -i "$BASE/api/p/$SLUG" | sed -n '1p;$p'                                      # HTTP/1.1 403 Forbidden … {"error":{"code":"ACCESS_REQUIRED",…}}
curl -sS -o /dev/null -w '%{http_code}\n' "$BASE/p/$SLUG/calendario.ics"               # 404
curl -sS -o /dev/null -w '%{http_code}\n' "$BASE/p/$SLUG/feed.xml"                     # 404
curl -sS "$BASE/p/$SLUG" | grep -o 'Esta playlist é só para convidados\.' | head -1     # a página nega, sem o título
curl -sS "$BASE/p/$SLUG" | grep -c "$(echo "$PUB" | jq -r .playlist.title)"            # 0: nem o título aparece

curl -sS -X PATCH "$BASE/api/edit/$TOKEN" -H 'Content-Type: application/json' -d '{"audience":"link"}' | jq -c .playlist.audience     # "link"
curl -sS -o /dev/null -w '%{http_code}\n' "$BASE/api/p/$SLUG"                           # 200 de novo
```

**Convites (M9, T128).** Quem cria gera um link por pessoa (`/c/<código>`); quem recebe abre **uma vez**, e só pelo `POST` (a página nunca gasta o convite). Cada "aparelho" abaixo é um arquivo de cookies diferente:

```bash
curl -sS -X PATCH "$BASE/api/edit/$TOKEN" -H 'Content-Type: application/json' -d '{"audience":"invite"}' -o /dev/null
GEROU=$(curl -sS -X POST "$BASE/api/edit/$TOKEN/invites" -H 'Content-Type: application/json' -d '{"labels":["Ana","Bia"]}')
echo "$GEROU" | jq -c '.invites.items | map({label, status})'              # [{"label":"Ana","status":"pending"},{"label":"Bia","status":"pending"}]
CODIGO=$(echo "$GEROU" | jq -r '.invites.items[0].url' | sed 's|.*/c/||')
ID=$(echo "$GEROU" | jq -r '.invites.items[0].id')

# O robô de prévia só abre a página: o convite continua pendente.
curl -sS "$BASE/c/$CODIGO" | grep -o 'te enviou uma playlist' | head -1                # te enviou uma playlist
curl -sS "$BASE/api/edit/$TOKEN" | jq -c '.invites.items[0].status'                    # "pending"

# A pessoa abre: o aparelho dela (arquivo de cookies A) fica com o convite.
A=$(mktemp); B=$(mktemp)
curl -sS -c "$A" -X POST "$BASE/api/c/$CODIGO/claim" | jq -c '{slug: (.slug | test("^[a-z0-9-]+$")), claimToken: (.claimToken | length)}'   # {"slug":true,"claimToken":24}
grep -c "HttpOnly.*sereno_i_" "$A"                                                    # 1: o cookie é HttpOnly
curl -sS -o /dev/null -w '%{http_code}\n' -b "$A" "$BASE/api/p/$SLUG"                  # 200: com o cookie a playlist abre
curl -sS -o /dev/null -w '%{http_code}\n' "$BASE/api/p/$SLUG"                          # 403: sem ele, não

# De novo no mesmo aparelho: 200 sem token novo. Outra pessoa (cookies B): 409.
curl -sS -b "$A" -X POST "$BASE/api/c/$CODIGO/claim" | jq -c .claimToken               # null
curl -sS -b "$B" -X POST "$BASE/api/c/$CODIGO/claim" | jq -c .error.code               # "INVITE_USED"
curl -sS "$BASE/api/edit/$TOKEN" | jq -c '.invites.items[0] | {status, claimedBy}'     # {"status":"claimed","claimedBy":{"kind":"device"}}

# Reabrir: volta a pendente e quem tinha perde o acesso; outra pessoa abre o mesmo link.
curl -sS -X POST "$BASE/api/edit/$TOKEN/invites/$ID/reopen" | jq -c '.invites.items[0].status'        # "pending"
curl -sS -o /dev/null -w '%{http_code}\n' -b "$A" "$BASE/api/p/$SLUG"                  # 403
curl -sS -c "$B" -X POST "$BASE/api/c/$CODIGO/claim" | jq -c '.claimToken | length'    # 24

# Revogar: o link deixa de valer, também para quem abriu.
curl -sS -X POST "$BASE/api/edit/$TOKEN/invites/$ID/revoke" | jq -c '.invites.items[0].status'         # "revoked"
curl -sS -o /dev/null -w '%{http_code}\n' -b "$B" "$BASE/api/p/$SLUG"                  # 403
curl -sS -X POST "$BASE/api/c/$CODIGO/claim" -o /dev/null -w '%{http_code}\n'          # 404
rm -f "$A" "$B"
curl -sS -X PATCH "$BASE/api/edit/$TOKEN" -H 'Content-Type: application/json' -d '{"audience":"link"}' -o /dev/null
```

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

## 13. Conta (M9)

Cadastro, verificação do e-mail, entrar, esqueci a senha, a trava e sair. As rotas estão em [05 · Conta](05-api.md#conta-m9). **Exige o app com o e-mail falso**: `SERENO_FAKE_MAIL=1 pnpm dev` (só fora de produção). Em vez de mandar e-mail, o servidor grava cada um como JSON em `.sereno-mail/`, na pasta onde o app roda. Sem essa variável (e sem `SMTP_URL`), todas as rotas abaixo dão `404`. Este bloco é independente dos anteriores; rode-o da raiz do projeto.

```bash
BASE=http://127.0.0.1:3000
JAR=$(mktemp)                       # onde o curl guarda o cookie da sessão
EMAIL="teste-$RANDOM@exemplo.com"
SENHA="uma senha boa"
# Os limites por IP são de 5 cadastros por hora e 10 entradas por 15 minutos: um IP novo a cada rodada
# deixa repetir o roteiro (o servidor lê o primeiro valor de x-forwarded-for).
IP="x-forwarded-for: 10.77.$((RANDOM % 250)).$((RANDOM % 250))"
JSON='Content-Type: application/json'

# O e-mail sai DEPOIS da resposta (para o tempo de resposta não revelar quem tem conta), então esta função
# espera por ele: imprime o link do e-mail mais novo para o endereço ($1) com o tipo de link ($2:
# verificar-email ou redefinir-senha). Os JSON de .sereno-mail/ têm o instante no nome, então `ls -r` os
# lista do mais novo para o mais antigo.
link_para() {
  for _ in $(seq 1 50); do
    for f in $(ls -r .sereno-mail/*.json 2>/dev/null); do
      if grep -q "\"to\": \"$1\"" "$f" && grep -q "/$2?" "$f"; then
        jq -r .text "$f" | grep -oE 'https?://[^ ]+' | head -1
        return 0
      fi
    done
    sleep 0.1
  done
  echo "nenhum e-mail ($2) para $1" >&2
  return 1
}
token_do() { sed -E 's/.*[?&]token=([^&]+).*/\1/'; }
```

**Cadastrar.** A resposta é `202 {"ok":true}` **sempre**, com e-mail novo ou já cadastrado: não dá para descobrir quem tem conta.

```bash
curl -sS -i -X POST "$BASE/api/auth/signup" -H "$JSON" -H "$IP" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$SENHA\",\"displayName\":\"Ana\"}" | sed -n '1p;/^cache-control/Ip;$p'
# HTTP/1.1 202 Accepted
# cache-control: private, no-store
# {"ok":true}

LINK=$(link_para "$EMAIL" verificar-email); echo "$LINK"      # http://127.0.0.1:3000/verificar-email?token=…
VERIFICA=$(echo "$LINK" | token_do)
```

**Sem confirmar o e-mail, entrar não funciona** (`403 EMAIL_UNVERIFIED`, só com a senha certa; com a errada seria `401`):

```bash
curl -sS -X POST "$BASE/api/auth/login" -H "$JSON" -H "$IP" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$SENHA\"}" | jq -c .error.code        # "EMAIL_UNVERIFIED"
```

**Confirmar.** O link do e-mail só abre uma página com um botão; quem gasta o token é este `POST`, e ele **abre a sessão** (cookie `HttpOnly`):

```bash
curl -sS -c "$JAR" -X POST "$BASE/api/auth/verify" -H "$JSON" -H "$IP" -d "{\"token\":\"$VERIFICA\"}"
# {"next":"/conta"}
grep -o 'HttpOnly.*sereno_session' "$JAR" | head -1                                      # o cookie é HttpOnly

# A página inicial, com esse cookie, já mostra o nome da conta no cabeçalho:
curl -sS -b "$JAR" "$BASE/" | grep -o 'href="/conta"[^>]*>[^<]*'                         # …>Ana

# O token vale uma vez só:
curl -sS -X POST "$BASE/api/auth/verify" -H "$JSON" -H "$IP" -d "{\"token\":\"$VERIFICA\"}" | jq -c .error.code   # "TOKEN_INVALID"
```

**Entrar, com a senha errada e com a certa.** E-mail que não existe dá exatamente o mesmo erro da senha errada:

```bash
curl -sS -X POST "$BASE/api/auth/login" -H "$JSON" -H "$IP" -d "{\"email\":\"$EMAIL\",\"password\":\"errada!!\"}" | jq -c .error
curl -sS -X POST "$BASE/api/auth/login" -H "$JSON" -H "$IP" -d '{"email":"ninguem@exemplo.com","password":"errada!!"}' | jq -c .error
# os dois: {"code":"INVALID_CREDENTIALS","message":"E-mail ou senha incorretos."}

curl -sS -c "$JAR" -X POST "$BASE/api/auth/login" -H "$JSON" -H "$IP" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$SENHA\",\"next\":\"/p/uma-playlist\"}"
# {"next":"/p/uma-playlist"}   (um `next` que não é um caminho deste site, como https://mal.com, volta como "/conta")
```

**Esqueci a senha.** `202` com ou sem conta; o e-mail só sai se houver. Gravar a senha nova **derruba as outras sessões** e abre uma só, neste aparelho:

```bash
curl -sS -X POST "$BASE/api/auth/forgot" -H "$JSON" -H "$IP" -d "{\"email\":\"$EMAIL\"}"   # {"ok":true}
RESET=$(link_para "$EMAIL" redefinir-senha | token_do)
curl -sS -c "$JAR" -X POST "$BASE/api/auth/reset" -H "$JSON" -H "$IP" \
  -d "{\"token\":\"$RESET\",\"password\":\"uma senha novinha\"}"                    # {"next":"/conta"}
curl -sS -X POST "$BASE/api/auth/login" -H "$JSON" -H "$IP" -d "{\"email\":\"$EMAIL\",\"password\":\"$SENHA\"}" | jq -c .error.code   # a antiga: "INVALID_CREDENTIALS"
```

**A playlist da conta (T124).** Com a sessão aberta, criar grava a conta como dona, e a playlist abre também pelo **id**, sem o link de edição. Continua no mesmo roteiro: o `$JAR` tem a sessão que o `reset` acima abriu.

```bash
# Criar logado: o link de edição vem do mesmo jeito (o plano B de quem perde a conta).
CRIADA=$(curl -sS -b "$JAR" -X POST "$BASE/api/playlists" -H "$JSON" -H "$IP" -d '{"timezone":"UTC"}')
TOKEN=$(echo "$CRIADA" | jq -r .editToken)
ID=$(curl -sS "$BASE/api/edit/$TOKEN" | jq -r .playlist.id); echo "$ID"

# Pelo id, com a sessão: abre, edita e a view diz que veio pela conta (e nunca traz o id da conta).
curl -sS -b "$JAR" "$BASE/api/edit/$ID" | jq -c .access                  # {"via":"owner","owned":true,"canAttach":false}
curl -sS -b "$JAR" -X PATCH "$BASE/api/edit/$ID" -H "$JSON" -H "$IP" -d '{"title":"Pela conta"}' | jq -c .playlist.title   # "Pela conta"

# Sem a sessão, o id é 404, o mesmo de um id que não existe:
curl -sS -o /dev/null -w '%{http_code}\n' "$BASE/api/edit/$ID"                                     # 404
curl -sS -o /dev/null -w '%{http_code}\n' -b "$JAR" "$BASE/api/edit/3f2b8c1e-5d4a-4e7b-9c0d-1a2b3c4d5e6f"   # 404

# O link de edição continua valendo para quem o tem; com a sessão, a playlist já é da conta:
curl -sS -b "$JAR" "$BASE/api/edit/$TOKEN" | jq -c .access               # {"via":"token","owned":true,"canAttach":false}
```

**Guardar na minha conta.** Uma playlist criada sem conta passa à conta da sessão com `POST /api/edit/<token>/attach`, só se ainda não tem dona. Sem sessão é `401`; de outra conta, `409`:

```bash
SEM_CONTA=$(curl -sS -X POST "$BASE/api/playlists" -H "$JSON" -H "$IP" -d '{"timezone":"UTC"}' | jq -r .editToken)
curl -sS -b "$JAR" "$BASE/api/edit/$SEM_CONTA" | jq -c .access           # {"via":"token","owned":false,"canAttach":true}

curl -sS -X POST "$BASE/api/edit/$SEM_CONTA/attach" -H "$IP" | jq -c .error.code        # "UNAUTHENTICATED" (sem a sessão)
curl -sS -b "$JAR" -X POST "$BASE/api/edit/$SEM_CONTA/attach" -H "$IP" | jq -c .access   # {"via":"token","owned":true,"canAttach":false}
curl -sS -b "$JAR" -X POST "$BASE/api/edit/$SEM_CONTA/attach" -H "$IP" | jq -c .access   # igual: a mesma conta de novo não muda nada
curl -sS -b "$JAR" -X POST "$BASE/api/edit/$ID/attach" -H "$IP" -o /dev/null -w '%{http_code}\n'   # 404: quem já é dona não tem o que guardar
```

**Minhas playlists e trazer as do aparelho (T125).** `GET /api/me/playlists` lista as da conta, a alterada por último primeiro. `POST /api/me/playlists/attach` traz as que o aparelho guardava só pelo link de edição: só ganha dono quem ainda não tem, e a resposta só diz quantas:

```bash
curl -sS -b "$JAR" "$BASE/api/me/playlists" | jq -c '{total: (.owned | length), primeira: .owned[0] | {status, title, trackCount, audience}, received}'
# {"total":2,"primeira":{"status":"draft","title":"","trackCount":0,"audience":"link"},"received":[]}

OUTRA=$(curl -sS -X POST "$BASE/api/playlists" -H "$JSON" -H "$IP" -d '{"timezone":"UTC"}' | jq -r .editToken)
curl -sS -b "$JAR" -X POST "$BASE/api/me/playlists/attach" -H "$JSON" -H "$IP" \
  -d "{\"editTokens\":[\"$OUTRA\",\"$OUTRA\",\"$TOKEN\",\"não é um token\",\"x\"]}"         # {"attached":1} (a $TOKEN já é da conta; o lixo e o repetido não contam)
curl -sS -b "$JAR" "$BASE/api/me/playlists" | jq -c '.owned | length'                              # 3
curl -sS -X POST "$BASE/api/me/playlists/attach" -H "$JSON" -H "$IP" -d '{"editTokens":[]}' | jq -c .error.code   # "UNAUTHENTICATED"
```

**Convites abertos sem conta passam para a conta (T130).** `POST /api/me/claims` traz os convites que o aparelho abriu antes de a pessoa entrar (os tokens que a página guarda em `sereno-received`); a lista "Recebidas" sai em `GET /api/me/playlists`. O trecho cria uma playlist só para convidados (precisa de rede, como nas seções 3 a 5), abre o convite **sem conta** e depois passa o token do aparelho para a conta de `$JAR`:

```bash
NOVA=$(curl -sS -X POST "$BASE/api/playlists" -H "$JSON" -H "$IP" -d '{"timezone":"UTC"}' | jq -r .editToken)
curl -sS -X PATCH "$BASE/api/edit/$NOVA" -H "$JSON" -d '{"title":"Para quem recebeu","audience":"invite"}' -o /dev/null
curl -sS -X POST "$BASE/api/edit/$NOVA/tracks" -H "$JSON" -H "$IP" -d '{"url":"https://youtu.be/dQw4w9WgXcQ"}' -o /dev/null
curl -sS -X POST "$BASE/api/edit/$NOVA/publish" -o /dev/null
CONVITE=$(curl -sS -X POST "$BASE/api/edit/$NOVA/invites" -H "$JSON" -d '{"count":1}' | jq -r '.invites.items[0].url' | sed 's|.*/c/||')
APARELHO=$(curl -sS -X POST "$BASE/api/c/$CONVITE/claim" | jq -r .claimToken)        # aberto sem conta: o token do aparelho

curl -sS -b "$JAR" -X POST "$BASE/api/me/claims" -H "$JSON" -H "$IP" -d "{\"tokens\":[\"$APARELHO\",\"curto\",\"$APARELHO\"]}"   # {"attached":1} (o lixo e o repetido não contam)
curl -sS -b "$JAR" "$BASE/api/me/playlists" | jq -c '.received | map({title, status, creatorName})'  # [{"title":"Para quem recebeu","status":"published","creatorName":null}]
curl -sS -b "$JAR" -X POST "$BASE/api/me/claims" -H "$JSON" -H "$IP" -d "{\"tokens\":[\"$APARELHO\"]}"                         # {"attached":0}: já é da conta
curl -sS -X POST "$BASE/api/me/claims" -H "$JSON" -H "$IP" -d '{"tokens":[]}' | jq -c .error.code                                # "UNAUTHENTICATED"
curl -sS -X DELETE "$BASE/api/edit/$NOVA" -o /dev/null
```

**A trava.** Dez senhas erradas seguidas travam a conta por 15 minutos, até para a senha certa (`429 ACCOUNT_LOCKED`, com `Retry-After` em segundos). O IP muda a cada tentativa só para não esbarrar no limite de 10 por 15 minutos de um IP:

```bash
for i in $(seq 1 10); do
  curl -sS -o /dev/null -X POST "$BASE/api/auth/login" -H "$JSON" -H "x-forwarded-for: 10.88.0.$i" \
    -d "{\"email\":\"$EMAIL\",\"password\":\"errada $i\"}"
done
curl -sS -i -X POST "$BASE/api/auth/login" -H "$JSON" -H "x-forwarded-for: 10.88.0.99" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"uma senha novinha\"}" | sed -n '1p;/^retry-after/Ip;$p'
# HTTP/1.1 429 Too Many Requests
# retry-after: 900
# {"error":{"code":"ACCOUNT_LOCKED","message":"Muitas tentativas de entrar. Tente de novo em 15 min."}}
```

**Sair.** `204` e o cookie apagado; sair duas vezes não é erro:

```bash
curl -sS -i -b "$JAR" -c "$JAR" -X POST "$BASE/api/auth/logout" | sed -n '1p;/^set-cookie/Ip'
# HTTP/1.1 204 No Content
# set-cookie: sereno_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax
```

Para apagar o que o roteiro deixou: `rm -f "$JAR"` e `rm -rf .sereno-mail`. A conta de teste fica no banco (a página Conta, T123, passa a ter "apagar a conta").

---

## Erros que você vai ver

Todo erro tem o mesmo formato, `{"error":{"code","message","details"}}`:

| Situação | Resposta |
|---|---|
| Token errado ou playlist apagada (ou o id da playlist sem a sessão da dona) | `404 NOT_FOUND` |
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
| E-mail ou senha errados | `401 INVALID_CREDENTIALS` (o mesmo para e-mail que não existe) |
| Senha certa, e-mail não confirmado | `403 EMAIL_UNVERIFIED` |
| Dez senhas erradas seguidas | `429 ACCOUNT_LOCKED` com `Retry-After` (segundos) |
| Token de e-mail vencido, usado ou desconhecido | `400 TOKEN_INVALID` |
| Rota de conta sem SMTP configurado | `404 NOT_FOUND` |
| Criar sem sessão numa instância com `CREATE_REQUIRES_ACCOUNT=1` | `403 ACCOUNT_REQUIRED` |
| “Guardar na minha conta” sem sessão | `401 UNAUTHENTICATED` |
| “Guardar na minha conta” de uma playlist que já é de outra conta | `409 LOCKED` |

```bash
# Um erro de verdade, para ver o formato (e o cabeçalho):
curl -sS -i "$BASE/api/edit/token-que-nao-existe" | sed -n '1p;/^cache-control/Ip;$p'
```
