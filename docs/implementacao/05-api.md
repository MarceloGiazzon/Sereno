# 05 · API

Todas as rotas ficam em `src/app/api/**/route.ts` (Route Handlers), com `export const dynamic = "force-dynamic"` e `export const runtime = "nodejs"`.

## Convenções

- **Entrada:** JSON, validado com Zod. Esquemas em `src/server/http/schemas.ts`, com os limites de `src/core/limits.ts`.
- **Saída de sucesso:** JSON com o recurso.
- **Erro:** sempre no formato abaixo, gerado por `src/server/http/errors.ts`.

```json
{ "error": { "code": "VALIDATION", "message": "Texto legível", "details": { } } }
```

**Desde a T67, `message` sai na língua de quem pediu:** o cookie `sereno_locale`, senão o `Accept-Language`, senão português (a mesma escolha das páginas, `getLocale`). Os textos são as chaves `error.*` dos dicionários; quem lança passa a chave e as variáveis (`limit("error.trackLimit", { max })`), e `HttpError.message` fica em português para os logs. Cliente que decide pelo texto está errado: o contrato é o `code`.

| `code` | HTTP | Quando |
|---|---|---|
| `VALIDATION` | 400 | Corpo ou parâmetros inválidos (`details` = `zodError.flatten()`) |
| `INVITE_REQUIRED` | 403 | A instância exige código de convite e ele faltou ou está errado |
| `NOT_FOUND` | 404 | Token, slug ou faixa inexistente (inclusive token de edição errado; **não** diferencie) |
| `GONE` | 410 | Playlist removida pela moderação |
| `LOCKED` | 409 | Regra de edição violada (faixa liberada ou com o bilhete em revelação, calendário travado) |
| `LIMIT` | 409 | Limite atingido (60 faixas, etc.) |
| `LINK_UNSUPPORTED` | 422 | O link não é de faixa do YouTube nem do Spotify |
| `LINK_UNREACHABLE` | 502 | O oEmbed não respondeu ou respondeu com erro (vídeo privado ou removido) |
| `RATE_LIMITED` | 429 | Limite por IP (`Retry-After` em segundos) |
| `UNAUTHENTICATED` | 401 | Rota de `/api/me/*` sem sessão válida (M9, T123) |
| `INVALID_CREDENTIALS` | 401 | E-mail ou senha errados, **sem distinguir** (M9) |
| `EMAIL_UNVERIFIED` | 403 | Senha certa, e-mail ainda não confirmado (M9) |
| `ACCOUNT_LOCKED` | 429 | Conta travada por 10 senhas erradas seguidas, 15 minutos (`Retry-After` em segundos; M9) |
| `TOKEN_INVALID` | 400 | Token de e-mail vencido, já usado ou inexistente (M9) |
| `ACCESS_REQUIRED` | 403 | Playlist só para convidados, sem acesso (M9, T127) |
| `INVITE_USED` | 409 | Convite já resgatado por outra pessoa (M9, T128) |
| `ACCOUNT_REQUIRED` | 403 | `CREATE_REQUIRES_ACCOUNT=1` e sem sessão (M9, T124) |
| `INTERNAL` | 500 | Erro inesperado (registre o log; não exponha o stack trace) |

```ts
// src/server/http/errors.ts — referência
export class HttpError extends Error {
  // T67: `key` é uma chave `error.*` do dicionário; `handle` a traduz na língua do pedido.
  constructor(public status: number, public code: string, public key: ErrorKey, public vars?: TranslateVars, public details?: unknown) { super(portuguese(key, vars)); }
}
export const notFound = () => new HttpError(404, "NOT_FOUND", "error.notFound");
export const locked = (key: ErrorKey, vars?: TranslateVars) => new HttpError(409, "LOCKED", key, vars);

export function handle<T extends unknown[]>(fn: (...args: T) => Promise<Response>) {
  return async (...args: T): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err instanceof HttpError) {
        return Response.json({ error: { code: err.code, message: err.message, details: err.details } }, {
          status: err.status, headers: { "Cache-Control": "no-store" },
        });
      }
      console.error(err);
      return Response.json({ error: { code: "INTERNAL", message: "Erro interno." } }, { status: 500 });
    }
  };
}
```

- **Cache:** respostas de edição usam `Cache-Control: private, no-store`. Respostas do ouvinte também usam `private, no-store`, exceto o bilhete em revelação, que usa `private, max-age=<s>` (ver abaixo). **Nunca use `public`**, para nenhuma CDN guardar estado.
- **IP do cliente** (para limites): primeiro valor de `x-forwarded-for`; na falta, `x-real-ip`; na falta, `"unknown"`.
- **Token de edição:** vem na URL. O servidor calcula `sha256(token)` e busca por `edit_token_hash`. Compare em tempo constante quando aplicável e **nunca registre o token em log**.

## Limites por IP (em memória, por processo)

| Ação | Limite |
|---|---|
| `POST /api/playlists`, importar e duplicar (somados) | 10 por hora |
| `POST /api/links/resolve` e adicionar faixa | 60 por hora |
| `POST /api/reports` | 5 por hora |
| `POST /api/p/:slug/tracks/:position/reply` | 5 por hora |
| `POST /api/p/:slug/start` | 30 por hora |
| `POST /api/p/:slug/push` | 20 por hora |
| `POST /api/auth/signup`, `resend` e `forgot` (cada um) | 5 por hora |
| `POST /api/auth/verify` e `reset` (cada um) | 20 por hora |
| `POST /api/auth/login` | 10 por 15 minutos |
| `POST /api/me/playlists/attach` e `POST /api/me/claims` (cada um) | 20 por hora |
| `POST /api/c/:code/claim` | 30 por hora |

Implementação: janela deslizante simples num `Map<string, number[]>` (timestamps), limpo a cada 10 minutos. Documente que, com várias réplicas, o limite é por réplica.

---

## Criador

### `POST /api/playlists`: cria um rascunho

Entrada: `{ "inviteCode"?: string }`

- Se `CREATOR_INVITE_CODE` estiver definido e o código não bater, responde **403 `INVITE_REQUIRED`**.
- Cria a playlist com:
  - `status = draft`;
  - `startDate` = amanhã no fuso padrão;
  - `releaseTime = "08:00"`;
  - `timezone` = o enviado pelo cliente em `timezone` (opcional, validado), senão `America/Sao_Paulo`;
  - `slug = rascunho-xxxxxxxx`.
- Gera o token de edição: 24 caracteres base62 de `cryptoRandom`; guarda só o hash.

Saída **201**:

```json
{ "editToken": "k7Qx9mPz2LwRa1B2c3D4e5F6", "editUrl": "https://…/e/k7Qx9mPz2LwRa1B2c3D4e5F6" }
```

A entrada aceita também `{ "timezone"?: string }`.

**Com a sessão aberta (M9, T124)** a playlist nasce **da conta** (`owner_user_id`), e o `editToken` vem na resposta do mesmo jeito (o plano B de quem perde o acesso à conta). Uma sessão que não vale cria como visitante. Com `CREATE_REQUIRES_ACCOUNT=1` na instância, sem sessão responde **403 `ACCOUNT_REQUIRED`** (vale também para importar e duplicar). O `inviteCode` da instância continua sendo pedido de quem está logado.

### A chave do editor (M9, T124): `:token` aceita duas coisas

Todas as rotas `/api/edit/:token/**` (e as páginas `/e/:token` e `/e/:token/previa`) aceitam no segmento da URL:

| Segmento | O que vale | Sem sessão | Com a sessão errada |
|---|---|---|---|
| **token de edição** (24 caracteres, o link de sempre) | quem tem o link edita | funciona | funciona (a sessão só habilita “Guardar na minha conta”) |
| **id da playlist** (uuid) | só a conta dona | **404** | **404** (o mesmo de um id que não existe) |

Qualquer outro formato é 404 sem ir ao banco. O 404 de um uuid sem sessão é igual ao de um token errado: o id não diz se a playlist existe. O código está em `src/server/http/editor-key.ts` (`EditorKey`).

### `POST /api/edit/:token/attach`: “Guardar na minha conta” (T124)

- Dá a playlist, aberta pelo **link de edição**, à conta da sessão. Sem corpo. Só funciona com o token (um id de playlist é 404: quem já é dono não tem o que guardar).
- Sem sessão: **401 `UNAUTHENTICATED`**. A playlist já é de outra conta: **409 `LOCKED`** (`error.ownedByOther`). A mesma conta de novo: 200, sem mudar nada. Pedido de outro site: 403.
- A atribuição é um `UPDATE … WHERE owner_user_id IS NULL` sob a trava da playlist: duas contas ao mesmo tempo, só uma leva.
- O link de edição continua valendo para quem o tem. Saída: `EditorView` (com `access.owned = true`).

### `POST /api/playlists/import`: cria um rascunho a partir de um arquivo (T73)

Entrada: `{ "inviteCode"?: string, "file": <o JSON de "Baixar uma cópia"> }`, até 4 MB (o teto do corpo de uma função na Vercel é 4,5 MB; as outras rotas do criador aceitam 256 KB).

- Conta no **mesmo** limite por IP de `POST /api/playlists` (10 por hora, somados) e pede o mesmo convite.
- O arquivo é validado pelo esquema de [03](03-modelo-de-dados.md#dados-de-exemplo-seed-de-desenvolvimento). Um `publish: true` nele não vale aqui: importar sempre dá **rascunho**, com slug, token e sorteio do bilhete novos.
- Arquivo que não vale: **400 `VALIDATION`** com `error.message` na língua de quem pediu e `details.fields`, os lugares do problema já traduzidos (no máximo 10, sem repetir): `["Faixa 2 · Link", "Fuso horário", "O arquivo · campo desconhecido: capa"]`. Nada é gravado.
- Saída **201**: `{ editToken, editUrl }`, como criar.

### `POST /api/edit/:token/duplicate`: um rascunho novo com o conteúdo desta playlist (T73)

- Sem corpo. O mesmo limite por IP de `POST /api/playlists`; **não** pede o convite, porque o link de edição já prova que a playlist nasceu nesta instância (R-18).
- A cópia é um rascunho com o conteúdo do arquivo de exportação (faixas, bilhetes, letras, traduções e cifras) e o título com o sufixo "(cópia)" na língua de quem pediu, cortado para caber nos 80 caracteres. Não herda ouvintes, assinaturas de aviso nem denúncias, e o bilhete é sorteado de novo.
- Token errado: 404. Playlist removida pela moderação: **410 `GONE`**.
- Saída **201**: `{ editToken, editUrl }`. O editor guarda a cópia em "Minhas playlists" e leva até ela.

### `GET /api/edit/:token` → `EditorView`

```ts
type EditorView = {
  playlist: {
    id: string; slug: string; status: "draft" | "published" | "removed";
    title: string; description: string | null; creatorName: string | null;
    timezone: string; releaseTime: string; startDate: string;
    calendarMode: "fixed" | "per_listener"; dayLengthSeconds: number;
    publicUrl: string | null;           // null num rascunho ou removida; publicada e pausada têm o mesmo endereço
    calendarEditable: boolean;
    listenerCount: number;
    epilogue: string;                   // T76: "" se não houver
    epilogueReleaseAt: string | null;   // o instante da posição N+1; null sem faixas
    epilogueEditable: boolean;          // falso depois que chegou para alguém
    repliesEnabled: boolean;            // T78: a chave de quem cria (vem desligada)
    repliesBlocked: boolean;            // T78: REPLIES_DISABLED=1 na instância
    theme: Theme;                       // T79: um id de THEMES (src/core/themes.ts)
  };
  tracks: Array<{
    id: string; position: number;
    title: string; artist: string; coverUrl: string | null;
    youtube: { id: string; start: number; music: boolean; url: string } | null;
    spotify: { id: string; url: string } | null;
    linkStatus: "unknown" | "ok" | "broken";
    note: string;                       // "" se não houver
    lyrics: { lang: string; body: string } | null;
    translation: { lang: string; body: string } | null;
    chords: { body: string } | null;
    releaseAt: string;                  // ISO; no modo presente, como se o ouvinte começasse "agora"
    phase: "locked" | "revealing" | "released";   // para um ouvinte hipotético que começou no primeiro dia
    editable: boolean;                  // link, bilhete, título, artista, mover e remover
  }>;
  // T78: as respostas ao bilhete, a mais nova primeiro (no máximo 200); `total` conta todas.
  replies: {
    total: number;
    items: Array<{ id: string; trackId: string; position: number; body: string; createdAt: string }>;
  };
  limits: { maxTracks: number; maxNote: number; maxEpilogue: number };
  allowShortDays: boolean;
  // T124: como este editor foi aberto e o que a conta da sessão pode fazer. Nunca traz o id da conta.
  access: {
    via: "token" | "owner";    // "owner": aberto por /e/<id> com a sessão; não há link de edição na tela
    owned: boolean;            // a playlist é da conta desta sessão
    canAttach: boolean;        // há sessão, a playlist não tem dono e foi aberta pelo token: “Guardar na minha conta”
  };
  // M9, T128: os convites desta playlist (só quem cria os vê), do mais antigo ao mais novo.
  invites: {
    max: number;               // 200
    items: Array<{
      id: string; label: string;
      url: string;             // `${publicUrl}/c/<código>`: o código fica só aqui (D11)
      status: "pending" | "claimed" | "revoked";
      claimedAt: string | null;
      claimedBy: { kind: "account"; displayName: string } | { kind: "device" } | null;
    }>;
  };
};
```

### `PATCH /api/edit/:token`: altera a playlist

Entrada (todos os campos opcionais):

```ts
z.object({
  title: z.string().max(80),
  description: z.string().max(300).nullable(),
  creatorName: z.string().max(40).nullable(),
  timezone: z.string().refine(isValidTimezone),
  releaseTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  calendarMode: z.enum(["fixed", "per_listener"]),
  dayLengthSeconds: z.number().int(),   // 86400, ou 60..86400 se ALLOW_SHORT_DAYS
  epilogue: z.string().max(600).nullable(),   // T76; em branco vira null
  repliesEnabled: z.boolean(),          // T78: quem ouve pode responder ao bilhete
  theme: z.enum(THEMES),                // T79: id desconhecido dá 400
  audience: z.enum(["link", "invite"]),  // M9, T127 (D8): quem pode ouvir; "invite" = só quem foi convidado
}).partial().strict()
```

- Campos de calendário com `calendarEditable === false` → **409 `LOCKED`**: `error.calendarStarted` (modo presente com ouvinte), `error.calendarReleased` (a faixa 1 já foi liberada) ou `error.calendarRevealing` (o bilhete da faixa 1 já começou a se revelar, T100).
- `epilogue` depois que o epílogo chegou para algum ouvinte (`epilogueEditable === false`) → **409 `LOCKED`**.
- `audience` não trava como o calendário: dá para mudar a qualquer hora (uma removida pela moderação dá 410). **Passar de `link` a `invite` apaga as assinaturas de aviso dessa playlist**: o aviso leva o título, e quem não tem convite não pode mais saber dele; quem tem convite assina de novo. Voltar a `link` não apaga nada.
- Saída: `EditorView` (`playlist.audience`).

### `POST /api/edit/:token/tracks`: adiciona uma faixa no fim

Entrada: `{ "url": string, "altUrl"?: string }`

Passos do serviço:
1. Interprete `url` com `parseMusicLink`; se for `null`, responde 422.
2. Se for `spotify.link`, resolva o redirecionamento (ver serviço de links).
3. Busque os metadados (ver abaixo).
4. Se `altUrl` vier, interprete-o: precisa ser da **outra** plataforma, senão 422.
5. Insira na posição `N + 1`. Se já houver 60 faixas, responde 409 `LIMIT`. Se o epílogo já chegou para algum ouvinte, responde 409 `LOCKED` (a faixa nova o empurraria para o dia seguinte; R-21).

Saída **201**: `EditorView`.

### `PATCH /api/edit/:token/tracks/:trackId`

Entrada (opcionais):

```ts
z.object({
  title: z.string().max(120),
  artist: z.string().max(120),
  youtubeUrl: z.string().max(500).nullable(),   // null remove (só se houver spotify)
  spotifyUrl: z.string().max(500).nullable(),   // null remove (só se houver youtube)
  note: z.string().max(600),                    // "" remove o bilhete
  lyrics: z.object({ lang: z.string().min(2).max(10), body: z.string().max(10000) }).nullable(),
  translation: z.object({ lang: z.string().min(2).max(10), body: z.string().max(10000) }).nullable(),
  chords: z.object({ body: z.string().max(10000) }).nullable(),
}).partial().strict()
```

- Se a faixa **não é editável** (`editable === false`), só `lyrics`, `translation` e `chords` são aceitos; os demais campos → 409.
- Mudou o link: rebusque os metadados **apenas** se `title` e `artist` não vierem no mesmo pedido.
- Mudou `note`: chame `prepareNote()` e grave tudo em `track_notes`.
- **Bilhete já visto embaralhado** (`noteEditable === false`: a revelação começou para alguém; D-021): mudar ou tirar o bilhete → 409 `LOCKED`. Só passa o que deixa as mesmas peças (espaços a mais ou a menos), e o sorteio guardado fica. Faixa sem bilhete pode ganhar um (é um sorteio só).

Saída: `EditorView`.

### `DELETE /api/edit/:token/tracks/:trackId`

- Só para faixas que ainda se movem (`movable === true`); renumera as posições. Faixa liberada → 409 `LOCKED` (`error.removeReleased`); faixa com o bilhete em revelação → 409 `LOCKED` (`error.removeRevealing`, T100: apagar e pôr de novo daria um segundo sorteio). Saída: `EditorView`.

### `PUT /api/edit/:token/tracks/order`

Entrada: `{ "trackIds": string[] }`, com **somente as faixas que se movem** (`movable`), na nova ordem.

- As faixas liberadas e as que têm o bilhete em revelação ficam onde estão (sempre as primeiras posições). As outras ocupam as seguintes, na ordem enviada.
- Os IDs precisam ser exatamente o conjunto das que se movem, senão 400. Se a lista inclui uma faixa em revelação (a lista de antes da T100, com as "editáveis"), 409 `LOCKED` (`error.moveRevealing`).
- Use a transação em duas fases de [03](03-modelo-de-dados.md#regras-de-integridade-que-o-código-precisa-garantir).

Saída: `EditorView`.

### `POST /api/edit/:token/publish`

- Exige título não vazio e pelo menos 1 faixa; senão 400 com uma mensagem específica.
- Gera o slug definitivo com `makeSlug(title)`, define `status = published` e `publishedAt = now`. **Numa playlist `audience = invite` o slug nasce sem o título** (`playlist-xxxxxxxx`, D-027): o endereço é público mesmo com a página fechada. O slug não muda depois: passar a `invite` **depois** de publicar mantém o endereço com o título.
- Republicar uma playlist já publicada não faz nada (idempotente).
- **Publicar de novo uma pausada (M9, T126, D7):** volta a `published` **mantendo** o `slug` e o `publishedAt`; não confere título nem faixas de novo (o título de uma pausada nunca fica vazio). Depois de publicar, a fila de avisos é acordada (`wakeAfterChange`): quem pediu aviso pode ter uma faixa devida.

Saída: `EditorView` (com `publicUrl`).

### `POST /api/edit/:token/unpublish`: despublicar é pausar (M9, T126)

- Sem corpo. Só de uma **publicada**: passa a `paused`, no mesmo endereço, com as mesmas travas de edição de uma publicada (o calendário e as faixas já liberadas continuam travados: quem já ouviu viu o que foi liberado).
- Um rascunho ou uma pausada responde **409 `LOCKED`** (`error.cannotUnpublish`); uma removida pela moderação, **410 `GONE`**; token errado, 404. Pedido de outro site, 403.
- Saída: `EditorView`, com `status: "paused"` e `publicUrl` (o endereço continua).
- O relógio **não para** (R26-11): as faixas que chegariam durante a pausa aparecem liberadas quando a playlist volta.

**O que o ouvinte vê de uma pausada** (igual a um rascunho, menos a página):

| Rota | Resposta |
|---|---|
| `/p/<slug>` e `/p/<slug>/encarte` | a mensagem "Esta playlist está pausada por quem criou." e o **título**, nada mais (nem faixa, descrição ou quem criou); meta tags só com o aviso e a imagem de compartilhamento só com a marca |
| `GET /api/p/<slug>`, a nota, `start`, `push` (assinar), a resposta ao bilhete, a denúncia, `calendario.ics` e `feed.xml` | **404** |
| `DELETE /api/p/<slug>/push` (cancelar o aviso) | continua funcionando |

Os avisos param (`notifyReleases` só olha `published`). Um feed que um cache público já guardava vence em até 1 h.

### `DELETE /api/edit/:token`

- Apaga a playlist e tudo em cascata. Saída: **204**. O editor chama esta rota pelo botão "Apagar playlist" (T56), que pede o título; numa playlist removida pela moderação responde `GONE`.

### `DELETE /api/edit/:token/replies/:replyId` e `DELETE /api/edit/:token/replies` (T78)

- Apagam uma resposta ao bilhete ou todas as da playlist. Saída: `EditorView`.
- Uma resposta de outra playlist, que já sumiu ou com id fora do formato: 404. Valem também na playlist removida pela moderação (apagar o que quem ouve escreveu não muda nada público).
- Ligar e desligar as respostas é o campo `repliesEnabled` do `PATCH /api/edit/:token`. Desligar não apaga as que já chegaram.

### `GET /api/edit/:token/export`: a playlist em arquivo (T72)

- Devolve o JSON da playlist no formato de [03](03-modelo-de-dados.md#dados-de-exemplo-seed-de-desenvolvimento), o mesmo do `pnpm seed:json`, com `"version": 1`. Leva tudo o que quem cria escreveu (também as faixas que ainda não chegaram, porque só o link de edição chega aqui) e nada da instância: slug, token, status, ouvintes, assinaturas, denúncias e o sorteio do bilhete ficam de fora.
- Cabeçalhos: `Content-Type: application/json; charset=utf-8`, `Content-Disposition: attachment; filename="sereno-<slug>.json"`, `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`.
- Token errado: 404. A playlist removida pela moderação também se exporta (o texto é de quem criou).
- O arquivo leva o `theme` (T79). Importar aceita o arquivo sem ele, ou com um id desconhecido, e usa `sereno`; duplicar copia o tema.
- O editor chama esta rota pelo botão "Baixar uma cópia", depois de esperar a fila de salvamento.

### `POST /api/links/resolve`: pré-visualização do link no editor

Entrada: `{ "url": string }`. Saída:

```json
{ "platform": "youtube", "id": "dQw4w9WgXcQ", "start": 42, "music": false,
  "canonicalUrl": "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42",
  "title": "Never Gonna Give You Up", "artist": "Rick Astley", "coverUrl": "https://i.ytimg.com/…" }
```

### Serviço de links (`src/server/services/links.ts`)

| Passo | Como |
|---|---|
| oEmbed do YouTube | `GET https://www.youtube.com/oembed?url=<canonical>&format=json` → `title`, `author_name`, `thumbnail_url`. Aplique `guessFromYouTube(title, author_name)`. |
| oEmbed do Spotify | `GET https://open.spotify.com/oembed?url=<canonical>` → `title`, `thumbnail_url`. |
| Artista no Spotify | Se `SPOTIFY_OG_METADATA` estiver ligado: `GET <canonical>` com `User-Agent: Mozilla/5.0 (compatible; SerenoBot/1.0)` → `readMetaTags(html, ["og:description", "music:musician_description"])` → artista. Em falha, artista vazio (o criador digita). |
| `spotify.link` | `fetch(shortUrl, { redirect: "manual" })` → cabeçalho `location` → `parseMusicLink`. No máximo 3 saltos. |
| Tempo limite | `AbortSignal.timeout(5000)` em toda chamada externa |
| Falha do oEmbed | 401, 403 ou 404 → `LINK_UNREACHABLE`. Na revalidação periódica, marque `link_status = broken`. |
| Segurança | Só faça `fetch` para os hosts fixos acima. Nunca para uma URL arbitrária vinda do usuário (SSRF). |

---

## Ouvinte

### `GET /api/p/:slug` → `ListenerView`

A mesma estrutura que a página usa ([07](07-seguranca-anti-spoiler.md#listenerview)). Lê o cookie do ouvinte (modo presente). `Cache-Control: private, no-store`.

### Convites (M9, T128)

**Quem cria** (rotas de `/api/edit/:token/…`, que também aceitam o id da playlist com a sessão da dona; todas pedem `rejectCrossSite`; saída sempre a `EditorView`, com o bloco `invites`):

| Rota | Entrada | Regras |
|---|---|---|
| `POST …/invites` | `{ "labels": string[] 1..50 }` **ou** `{ "count": 1..50 }` | **201.** Cada nome é aparado (até 60) e os vazios saem; só vazios dá 400 (`error.inviteLabels`). Até **200** convites por playlist, de qualquer estado: passar disso é **409 `LIMIT`** (`error.inviteLimit`) e não gera nenhum. Funciona num rascunho; removida, 410. A ordem do lote é a dos nomes. |
| `PATCH …/invites/:inviteId` | `{ "label": string ≤60 }` | Aparado; vazio vale. O convite de outra playlist, ou que não existe, ou um id que não é uuid: 404. |
| `POST …/invites/:inviteId/revoke` | — | O convite deixa de valer, **também para quem já abriu**, que perde o acesso e os avisos pedidos por ele. Idempotente. |
| `POST …/invites/:inviteId/reopen` | — | Só de um convite **já aberto** (outro estado: **409 `LOCKED`**, `error.cannotReopen`). Volta a pendente, esquecendo quem o abriu (conta, aparelho e ouvinte), e quem o tinha perde o acesso e os avisos (R26-9). O link continua o mesmo. |

**Quem recebe:**

- `GET /c/<código>` (página, T128): **só lê** (D9). Convite pendente: o nome de quem criou (ou "Alguém"), o título e os botões, nunca uma faixa; já aberto por esta conta ou por este aparelho: redireciona (no servidor) a `/p/<slug>`; já aberto por outra pessoa: "Este convite já foi aberto."; revogado, inexistente, sem forma de código ou playlist removida: "Este convite não vale mais."; playlist ainda rascunho: "ainda não foi publicada". As meta tags são genéricas ("Um convite no Sereno"), com `Referrer-Policy: no-referrer` e `noindex`.
- `POST /api/c/:code/claim` (sem corpo): abre o convite **uma vez**. **200 `{ "slug", "claimToken" }`**: com a sessão, o convite fica ligado à conta; em qualquer caso, a este aparelho, e o token novo vai em `Set-Cookie: sereno_i_<slug>=<token>; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax` (mais `Secure` em https); no banco só o hash. Se este aparelho (qualquer um dos cookies `sereno_i_*`) ou esta conta **já tinha** aberto este convite: 200 com `claimToken: null` e sem cookie. **O mesmo vale se já tem acesso à playlist por outro convite** (D-028, a conta ou um dos cookies, de um convite resgatado e não revogado): 200 com `claimToken: null`, sem cookie, e o convite que se abriu **continua pendente** para outra pessoa. **No modo presente** (D-029), o convite que se gasta herda o ouvinte do cookie `sereno_l_<slug>` do aparelho, se esse token é de um ouvinte **desta** playlist, o convite ainda não tem ouvinte e nenhum outro convite já usa aquele ouvinte; assim a conta que começou a playlist antes de ela virar "só convidados" vê o mesmo dia em outro aparelho. Aberto por outra pessoa: **409 `INVITE_USED`**; código que não vale: **404**; rascunho: **409 `LOCKED`** (`error.notPublished`). Limite de **30 por hora por IP**. Dois pedidos ao mesmo tempo passam um de cada vez: uma abre e a outra recebe 409.

### Playlist só para convidados (M9, T127)

Uma playlist com `audience = "invite"` só abre para quem tem um convite **resgatado** (não pendente, não revogado) dela: a **conta** que o resgatou (`claimed_user_id`, em qualquer aparelho) ou o **aparelho** que tem o cookie `sereno_i_<slug>` com o token dele. O servidor lê os dois cookies do pedido (a sessão e o do aparelho); nada do corpo ou da URL conta. A ordem é sempre: rascunho (404) e removida (410), **o portão**, a pausa (404 para quem age; a mensagem de pausada para a página), a view. Sem acesso, nada da playlist sai (nem o título, nem quem criou, nem o tema):

| Rota | Sem acesso |
|---|---|
| `GET /api/p/:slug`, `GET …/tracks/:n/note`, `POST …/start`, `POST` e `DELETE …/push`, `POST …/tracks/:n/reply`, `POST /api/reports` | **403 `ACCESS_REQUIRED`** (`error.accessRequired`) |
| `GET /p/:slug/calendario.ics` | 404 |
| `GET /p/:slug/feed.xml` | 404 **sempre**, também com convite (D15: o leitor de feed não leva cookie) |
| `/p/:slug` e `/p/:slug/encarte` | a mensagem "Esta playlist é só para convidados.", com "Entrar" (volta à página) para quem não entrou e, **só para a dona logada**, "Pré-visualizar" (R26-12) |
| `<title>`, meta tags e `opengraph-image` | **sempre** genéricos ("Uma playlist no Sereno" e só a marca), **também para quem tem convite**: o robô da prévia não leva cookie, e um link encaminhado não deve mostrar o título |

Uma playlist **pausada** e só para convidados, sem acesso, mostra o portão (não diz que está pausada). Com acesso, as mesmas respostas de uma pausada (a página diz que está pausada; o resto, 404). Uma playlist para quem tiver o link não muda em nada.

### `GET /api/p/:slug/tracks/:position/note`

Usado pelo componente do bilhete para buscar o próximo estado.

| Fase da faixa | Resposta |
|---|---|
| `locked` | `{ "phase": "locked", "revealStartAt": "<ISO>" }` |
| `revealing` | `{ "phase": "revealing", "reveal": RevealPayload }`, com `Cache-Control: private, max-age=<segundos até nextChangeAt, entre 1 e 300>` |
| `released` | `{ "phase": "released", "reveal": RevealPayload }` com todas as peças assentadas, na ordem certa e com os mesmos ids (bilhete que não se embaralha: só `{ "phase": "released" }`). O cliente assenta as últimas peças no cartão, segura o bilhete inteiro um instante e faz `router.refresh()` para receber a faixa completa pela página (T64, R-13). |

Este endpoint **nunca** devolve dados da música, e a ordem certa do bilhete só sai com `now ≥ releaseAt`, quando a faixa liberada já mostra o mesmo texto.

### `POST /api/p/:slug/start`: modo presente

- Se a playlist não for `per_listener`, responde 400.
- Se já houver um cookie válido, não faz nada.
- **Com convite (M9, T131):** quem entra com um convite resgatado (a conta, ou o cookie do convite) tem o ouvinte **no convite** (`invites.listenerId`). Se o convite já tem ouvinte, responde `{ "ok": true }` sem criar outro e **sem cookie**: o aparelho segue o convite (o cookie do ouvinte, se existir, vem primeiro). Se não tem, cria o ouvinte e o grava no convite, numa transação com trava nele: dois aparelhos começando ao mesmo tempo criam um só. Um convite revogado no meio dá 403 `ACCESS_REQUIRED`.
- Senão, cria o ouvinte (`token` de 24 caracteres base62; guarda o hash) e grava o cookie:
  - nome: `sereno_l_<slug>`;
  - atributos: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age=31536000` e `Secure` quando `PUBLIC_URL` começa com `https`.
- Saída: `{ "ok": true }`. O cliente faz `router.refresh()`.

### `GET /p/:slug/calendario.ics`

- Gera com `buildIcs()`. Os eventos são as faixas **ainda não liberadas** para este ouvinte.
  - `summary`: `t("ics.summary", { n, title })`, por exemplo "Sereno · faixa 5 de “Doze canções…”".
  - `description`: "Uma nova música chegou." mais a URL.
- Cabeçalhos: `Content-Type: text/calendar; charset=utf-8` e `Content-Disposition: attachment; filename="sereno-<slug>.ics"`.
- No modo presente, só funciona com o ouvinte: o do cookie ou, com um convite resgatado, o do convite (sem nenhum, devolve o calendário vazio com o nome).
- Com epílogo ainda por chegar (T77), um evento a mais no instante N+1: UID `<slug>-epilogo@sereno`, `summary` `t("ics.epilogueSummary", { title })`, sem o texto do epílogo.

### `GET /p/:slug/feed.xml`

- Atom 1.0 gerado com `buildAtom()` (`src/core/feed/atom.ts`) a partir da `ListenerView`. Uma entrada por faixa **liberada**, da mais nova para a mais antiga:
  - `id`: `urn:sereno:<slug>:<posição>`; `updated` e `published`: o `releaseAt`;
  - `title`: `t("feed.entryTitle", { n, title, artist })`, por exemplo "Faixa 03 · Título — Artista";
  - `content` (HTML): o bilhete e os links; os links também saem como `<link rel="related">`.
  - O epílogo (T76), depois da hora, é uma entrada a mais no topo: id `urn:sereno:<slug>:epilogo`, título `t("feed.epilogue")`, só o texto. Antes da hora não aparece, e o cache vai até ele.
- Não lê cookie: no modo presente sai só o cabeçalho da playlist, sem entradas, e a página não anuncia o feed. No calendário fixo a página o anuncia com `<link rel="alternate" type="application/atom+xml">`.
- Cabeçalhos: `Content-Type: application/atom+xml; charset=utf-8`, `Cache-Control: public, max-age=<s>` (até a próxima liberação, entre 60 s e 1 h), `Vary: Accept-Language` e `X-Robots-Tag: noindex`.
- Rascunho ou inexistente: 404; removida: 410.

### `GET /api/push/key` → `{ "publicKey": "<VAPID público>" }`

Gera o par VAPID na primeira chamada e guarda em `instance_settings` com `INSERT … ON CONFLICT DO NOTHING`; depois relê.

### `POST /api/p/:slug/push`

Entrada: `PushSubscription.toJSON()`, ou seja, `{ endpoint, keys: { p256dh, auth } }`.

- Faz *upsert* por `(playlist, endpoint)` e associa o ouvinte, se houver cookie. O mesmo aparelho pode assinar várias playlists (uma linha por playlist); assinar de novo a mesma só renova a linha.
- Guarda `locale`, a língua da requisição (cookie `sereno_locale`, depois `Accept-Language`, senão `pt-BR`): o aviso dessa assinatura sai nela.
- `lastNotifiedPosition` = posições já liberadas agora (para não notificar o passado).

Saída **201** `{ "ok": true }`.

### `DELETE /api/p/:slug/push`

Entrada: `{ endpoint }`. Saída 204. Remove só a assinatura desta playlist; as outras do mesmo aparelho ficam. Quem chama (o `NotifyButton`) só cancela a assinatura do navegador se nenhuma outra playlist do aparelho a usa.

### `POST /api/p/:slug/tracks/:position/reply`: responder ao bilhete (T78)

Entrada: `{ "body": string(1..600) }`. Saída 201 `{ "ok": true }`.

- `body` sai aparado; vazio ou só espaços, mais de 600 caracteres, o caractere nulo ou campo desconhecido: 400. Não há nome nem conta, e o servidor não guarda nada de quem escreveu (nem IP nem ouvinte).
- Só para faixa **liberada** para quem responde: o servidor decide pela hora dele e, no modo presente, pelo início do ouvinte do cookie. Faixa fechada, em revelação ou inexistente, posição fora do formato, modo presente sem cookie, rascunho, slug inexistente, a chave `repliesEnabled` desligada (o padrão) ou `REPLIES_DISABLED=1` na instância: o mesmo **404**, sem confirmar que a faixa existe. Playlist removida: 410.
- 5 por hora por IP, contando toda tentativa (a recusada também). Pedido que nasceu em outro site: 403.
- A resposta **nunca** aparece para o ouvinte: a `ListenerView` só leva `repliesOpen` (a chave ligada e a instância sem bloqueio), para a página mostrar o formulário. Só a `EditorView` lê as respostas. Não há aviso por push para quem cria.

### `POST /api/reports`

Entrada: `{ "slug": string, "reason": "copyright" | "offensive" | "spam" | "other", "details"?: string(≤500) }`. Saída 201 `{ "ok": true }`.

- `details` sai aparado, e em branco vira nulo. Campo desconhecido é 400.
- Rascunho, slug inexistente ou fora do formato: 404 (não confirma que o rascunho existe). Playlist removida: 410.
- 5 por hora por IP, contando toda tentativa (a inválida também). Pedido que nasceu em outro site: 403.
- **Uma denúncia não muda a playlist.** Só a moderação a remove.

---

## Conta (M9)

O plano completo está em [12 · seção 9.2](12-contas-e-convites.md#92-conta-e-autenticação). **Cada rota de `/api/auth/*` só existe se o método dela estiver ligado**: sem SMTP (ou `SERENO_FAKE_MAIL=1` em dev e teste), `signup`, `resend`, `verify`, `login`, `forgot` e `reset` respondem `404 NOT_FOUND`, como se não existissem. Todas as de e-mail e senha:

- só aceitam `Content-Type: application/json` (texto simples, formulário ou sem tipo dão `400 VALIDATION`: um formulário de outro site não consegue mandar JSON, e isso fecha o CSRF de login e de cadastro) e corpo de até 8 KB;
- recusam pedido de outro site (`403 FORBIDDEN`, `rejectCrossSite`) e têm limite por IP (tabela acima);
- respondem com `Cache-Control: private, no-store`;
- **nunca registram** e-mail, senha ou token em log; uma falha de envio registra só `mail: falhou { kind }`.

| Rota | Entrada | Saída |
|---|---|---|
| `POST /api/auth/signup` | `{ email, password: 8..128, displayName: 1..60, next? }` | `202 { "ok": true }` **sempre**, para e-mail novo, ainda não verificado ou já verificado |
| `POST /api/auth/resend` | `{ email }` | `202 { "ok": true }` sempre |
| `POST /api/auth/verify` | `{ token, next? }` | `200 { "next" }` + `Set-Cookie` da sessão; `400 TOKEN_INVALID` |
| `POST /api/auth/login` | `{ email, password, next? }` | `200 { "next" }` + `Set-Cookie`; `401 INVALID_CREDENTIALS`; `403 EMAIL_UNVERIFIED`; `429 ACCOUNT_LOCKED` |
| `POST /api/auth/forgot` | `{ email }` | `202 { "ok": true }` sempre |
| `POST /api/auth/reset` | `{ token, password: 8..128 }` | `200 { "next": "/conta" }` + `Set-Cookie`; `400 TOKEN_INVALID` |
| `POST /api/auth/logout` | — | `204` + cookie apagado; **sempre**, tenha ou não sessão, e funciona mesmo sem nenhuma forma de entrar configurada |

- **O que o e-mail faz.** O cadastro de um e-mail novo cria a conta sem verificar e manda o link de verificação (24 h). O de uma conta **não verificada** **não troca** a senha nem o nome (R-27) e manda outro link (o anterior deixa de valer); se a senha digitada agora não é a guardada, a guardada é **apagada** (pode ser de quem cadastrou o e-mail alheio antes da dona), e quem confirma o e-mail define a sua em "esqueci a senha" ou na Conta. O de uma conta **verificada** não muda nada e manda "você já tem uma conta", com o link de nova senha (1 h). Mais de 3 e-mails do mesmo tipo por conta numa hora: o quarto não sai, e a resposta é a mesma. O envio acontece **depois** do commit e **depois** de a resposta sair (`after` do Next; nos testes, na hora), para o tempo de resposta não revelar quem tem conta.
- **O token só se gasta no POST.** O link do e-mail (`/verificar-email?token=…`, `/redefinir-senha?token=…`) abre uma página com um botão; um robô de prévia ou um antivírus que abre o link não gasta nada (D10). O `next` do cadastro vai no link e volta em `verify`, sempre passando por `safeNextPath`.
- **Sessão.** `Set-Cookie: sereno_session=<token>; Path=/; Max-Age=34560000; HttpOnly; SameSite=Lax` (mais `Secure` com `PUBLIC_URL` em https). Todo login e toda verificação abrem uma sessão **nova**; a nova senha derruba todas as outras da conta. Cada sessão que nasce também anexa à conta os convites dos cookies `sereno_i_*` do aparelho (T128 cria esses cookies).
- **Trava.** 10 senhas erradas seguidas travam a conta por 15 minutos, **mesmo para a senha certa**; a trava vale entre réplicas porque está no banco. O contador zera num acerto e ao travar.
- **Mesmo erro, mesmo tempo.** E-mail que não existe, e-mail sem forma de e-mail, conta que só entra por Google ou Facebook e senha errada dão o mesmo `401 INVALID_CREDENTIALS`, e as quatro gastam o tempo de uma conferência de senha.

### Google e Facebook: `/api/auth/:provider/*` (T121 e T122)

`:provider` é `google` ou `facebook`; outro valor, ou um provedor que a instância não configurou (`AUTH_<PROVEDOR>_ID` e `_SECRET`), dá **404**. São rotas `GET` de navegação: a pessoa nunca vê JSON, e todo problema volta como um redirecionamento.

| Rota | Entrada | Saída |
|---|---|---|
| `GET /api/auth/:provider/start` | query `mode=login` (padrão) ou `link`, `next?` (passa por `safeNextPath`) | **302** ao provedor + cookie `sereno_oauth` (`HttpOnly`, `SameSite=Lax`, `Path=/api/auth`, 10 minutos) com `state`, `verifier` (PKCE, S256), provedor, modo e `next`. `mode=link` (“Ligar” em Conta) exige a sessão; sem ela, vai a `/entrar`. 30 por hora por IP |
| `GET /api/auth/:provider/callback` | query `code` e `state` (ou `error`) | **302** a `next` (modo `login`: abre uma sessão **nova** e anexa à conta os convites e playlists do aparelho; modo `link`: volta a `/conta`) ou a `/entrar?erro=<código>`. **Sempre** apaga o cookie `sereno_oauth` |

- O `state` do cookie é comparado em tempo constante com o da URL; sem cookie ou diferente é erro. O `verifier` nunca sai do servidor.
- As regras de quem entra (conta nova, e-mail de conta existente, identidade já ligada a outra conta) estão em [12 · 8.4](12-contas-e-convites.md#84-google-e-facebook). Nenhum erro de log leva o código, o token ou o perfil.
- **Só em dev e testes** (`SERENO_FAKE_OAUTH=1`, ignorada em produção; senão **404**): `GET /api/auth/fake/authorize` e `GET /api/auth/fake/approve` fazem o papel do provedor, sem internet. O `approve` volta sempre ao `callback` **da própria instância**, nunca a um endereço do pedido.

### Minha conta: `/api/me/*` (T123 e T125)

Toda rota daqui exige a sessão (**401 `UNAUTHENTICATED`** sem ela) e funciona mesmo que a instância tenha desligado as formas de entrar depois. As que mudam algo recusam pedido de outro site (`403`) e só aceitam JSON. Resposta sempre com `Cache-Control: private, no-store`. O plano, com os tipos, está em [12 · seção 9.2](12-contas-e-convites.md#92-conta-e-autenticação).

| Rota | Entrada | Saída |
|---|---|---|
| `GET /api/me` | — | `AccountView` (nome, e-mail, línguas, formas de entrar ligadas, `ownedPlaylists`; nunca o hash da senha, a trava nem ids) |
| `PATCH /api/me` | `{ displayName?: 1..60, locale? }` | `AccountView` |
| `POST /api/me/password` | `{ currentPassword?, newPassword: 8..128 }` | `AccountView` + sessão nova (as outras caem) |
| `POST /api/me/email` | `{ email }` (conta sem e-mail) | `202` |
| `DELETE /api/me/identities/:provider` | — | `AccountView`; `409` se for a última forma de entrar |
| `POST /api/me/logout-all` | — | `204` |
| `DELETE /api/me` | `{ confirm, deletePlaylists }` | `204` + cookie apagado |
| `GET /api/me/playlists` | — | `{ owned: OwnedItem[], received: ReceivedItem[] }` (T125 e T130) |
| `POST /api/me/playlists/attach` | `{ editTokens: string[] ≤100 }` | `{ attached: number }` (T125) |
| `POST /api/me/claims` | `{ tokens: string[] ≤200 }` | `{ attached: number }` (T130) |

```ts
type OwnedItem = {
  id: string;                 // o editor abre em /e/<id>
  slug: string;               // acréscimo ao plano: a página inicial não repete o que a conta já tem
  title: string;              // "" num rascunho sem título
  status: "draft" | "published" | "paused" | "removed";
  audience: "link" | "invite";
  publicUrl: string | null;   // só publicada ou pausada
  trackCount: number;
  updatedAt: string;
};
```

```ts
type ReceivedItem = {
  slug: string;
  title: string;
  creatorName: string | null;   // o nome que quem criou deu a si mesmo
  status: "published" | "paused";
  claimedAt: string;            // quando o convite foi aberto
};
```

- **`received`** (T130): as playlists **no ar** (publicadas ou pausadas) cujo convite **esta conta abriu**, a aberta por último primeiro, no máximo 200, uma vez por playlist (com dois convites, vale o mais recente). Convite revogado, reaberto ou de rascunho ou playlist removida não entra. **Nada das faixas.**
- **`POST /api/me/claims`** passa para a conta os convites que o aparelho abriu sem ela, pelos tokens que a página `/conta` lê do `localStorage` (`sereno-received`). É o mesmo `attachClaims` que roda quando uma sessão nasce com os cookies `sereno_i_*`; este cobre o cookie apagado com o `localStorage` ainda lá. **Só passa o convite resgatado que ainda não é de ninguém**: um que é de outra conta nunca muda de dono, e a resposta não diz quais ficaram de fora. Repetidos contam uma vez, token com a forma errada é ignorado; mais de 200, campo desconhecido ou item que não é texto: `400 VALIDATION`.
- **`GET /api/me/playlists`** lista as playlists que a conta criou (as removidas pela moderação também: são dela), a alterada por último primeiro, **no máximo 200**. Não traz faixas, bilhetes, o hash do token nem o id da conta.
- **`POST /api/me/playlists/attach`** traz para a conta as playlists cujos links de edição o aparelho guardava (`sereno-mine`). **Só ganha dono quem ainda não tem**: o que é de outra conta, não existe ou chega com a forma errada não conta, e a resposta **não diz quais** links ficaram de fora. Repetidos contam uma vez; só os 100 primeiros valem. Não muda `updated_at` (anexar não é editar). Mais de 100 itens, campo desconhecido ou item que não é texto: `400 VALIDATION`. Conta no limite de 20 por hora por IP (cada pedido testa até 100 links).

## Sistema

### `GET /api/health`

`{ "ok": true, "db": true, "version": "<package.json version>" }`. Faz `select 1`.

### `POST /api/queues/wake`

- O consumidor da Vercel Queues (T62): a mensagem `{ "at": "<ISO>" }` chega 15 s antes de uma faixa chegar para quem pediu aviso. A rota espera o instante (no máximo 60 s), roda `notifyReleases` e agenda o próximo despertar. **Não usa nada da mensagem**: decide pelo banco e pelo relógio.
- Só existe na Vercel (`VERCEL=1`); em qualquer outro lugar responde 404. A validação da chamada é do `handleCallback` do SDK.

### `GET /api/cron/notify` e `GET /api/cron/revalidate-links`

- Exigem `Authorization: Bearer <CRON_SECRET>`. Sem `CRON_SECRET` configurado, respondem 404.
- Chamam os mesmos serviços do agendador interno. `/api/cron/notify` também reagenda o próximo despertar (`ensureWake`): é o que refaz o encadeamento se ele quebrou.
- Saída: `{ "due": n, "sent": n, "failed": n, "gone": n }` (assinaturas com aviso devido, enviados, falhas que serão tentadas de novo e aparelhos que sumiram) ou `{ "checked": n }`. O aviso também fica registrado para o `/admin` (abaixo).
- **Revalidação de links:** verifica até 100 faixas **ainda não liberadas** (e de rascunhos), a de `linkCheckedAt` mais antigo primeiro e as nunca checadas na frente, consultando só o oEmbed de cada link (401, 403 e 404 quebram; rede fora e erro do serviço não provam nada). A faixa fica `broken` se **qualquer** um dos seus links quebrou, `ok` se todos abriram; se algum não pôde ser checado e nenhum quebrou, o estado fica como estava e só a data anda. Não é uma edição: `updatedAt` não muda, e o resultado de um link que o criador trocou no meio da checagem é descartado. Tirar um link volta o estado a `unknown`. No Docker roda a cada 6 horas; na Vercel, uma vez por dia (`vercel.json`).

### Moderação: `GET /admin?token=…` (página) e `POST /api/admin/playlists/:id`

- Só existem se `ADMIN_TOKEN` estiver definido (mínimo de 24 caracteres). Comparação em tempo constante (`crypto.timingSafeEqual`). Sem `ADMIN_TOKEN`, a página e a rota respondem 404.
- **A página** lista as denúncias abertas, agrupadas por playlist (a mais antiga primeiro, no máximo 200 de uma vez), com o link da playlist e os botões; e, à parte, as playlists removidas que não têm denúncia aberta, para poderem ser restauradas. Token ausente, errado ou repetido na consulta: 404, igual a qualquer endereço que não existe. Responde com `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow` e `no-store`, e o `next dev` não registra o endereço (o token vai na consulta). **Atrás de um proxy que registra a consulta (Caddy com `log`, a Vercel), o token fica nesse registro:** não registre `/admin` ou gire o `ADMIN_TOKEN` depois de usá-lo num lugar assim.
- **Avisos de faixa nova (T65):** a página mostra também se os avisos estão saindo. Cada origem do aviso (o despertar no instante exato, o cron diário da Vercel e o intervalo de 5 minutos do Docker) grava a sua última execução em `instance_settings` (`notices.wake`, `notices.cron`, `notices.interval`: hora e contagens), e `ensureWake` grava o último despertar planejado (`notices.next-wake`). Uma linha por chave, sobrescrita a cada vez, sem nada de playlist, faixa ou assinante; uma falha ao gravar só vai para o log. A página soma a isso quantas assinaturas há e quantas têm falha pendente, e mostra um selo: **em dia**; **ninguém assinou**; **atrasado**, se nenhuma origem rodou nas últimas 26 h ou se um despertar planejado passou 15 min sem acontecer; **com falhas**, se a última execução teve falha ou há assinatura com falha pendente. Os registros do Hobby da Vercel duram 1 h, por isso o banco.
- **A rota** exige `Authorization: Bearer <ADMIN_TOKEN>`; sem ele ou com outro, 401 `UNAUTHORIZED`. A autenticação vem antes de tudo (id, corpo): quem não tem o token não descobre sequer quais ids existem. Pedido que nasceu em outro site: 403.
- Ações: `{ "action": "remove" }`, `{ "action": "restore" }` ou `{ "action": "resolve-report", "reportId": uuid }` (só esta leva `reportId`; campo a mais é 400). Resposta 200 `{ "ok": true, "status": "published" | "removed" }`. Id fora do formato ou inexistente: 404.
  - `remove`: só de `published` para `removed` (guarda `removed_at`); repetir não muda nada. Rascunho: 409 `LOCKED`, para nunca ser público por aqui.
  - `restore`: só de `removed` para `published` (limpa `removed_at`); repetir não muda nada. Rascunho: 409 `LOCKED`.
  - `resolve-report`: marca a denúncia **desta playlist** (a de outra, ou inexistente, é 404); repetir não muda a data da primeira vez. Remover **não** resolve as denúncias: resolver é uma ação à parte.
  - Enquanto removida, a playlist dá 410 ao ouvinte (página, API, `.ics`, imagem), não recebe avisos de push e o criador só a lê (D-005).
