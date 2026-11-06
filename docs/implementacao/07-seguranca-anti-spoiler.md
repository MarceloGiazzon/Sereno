# 07 · Segurança e anti-spoiler

O produto depende de uma promessa: **ninguém descobre a música antes da hora.** Este documento define o modelo de ameaça, a estrutura única de dados que o ouvinte recebe e os testes que provam que nada vaza.

## Modelo de ameaça

| Quem | Capacidade | O que não pode conseguir |
|---|---|---|
| Ouvinte curioso | DevTools, "ver código-fonte", aba de rede, leitura do código aberto do Sereno | Título, artista, capa, links ou IDs de faixa futura; texto do bilhete antes de R; ordem final das palavras antes de R |
| Ouvinte com o link | Altera a URL (`/p/slug?…`), cabeçalhos e cookies | Adiantar o calendário; ver outra playlist sem o slug |
| Terceiro | Tenta adivinhar slugs e tokens | Editar playlists; achar playlists não listadas |
| Pré-visualizador de links (WhatsApp, Telegram) | Lê as meta tags e a imagem OG | Ver a faixa do dia seguinte |

## Regras

1. **Uma única porta de saída.** Todo dado do ouvinte sai de `toListenerView()` (`src/server/views/listener.ts`). Páginas (inclusive o encarte, `/p/<slug>/encarte`), APIs, OG, `.ics`, o feed Atom (`/p/<slug>/feed.xml`) e push usam essa função ou os mesmos critérios.
2. **Faixa `locked`** expõe só `position`, `phase` e `releaseAt`.
3. **Faixa `revealing`** expõe `position`, `phase`, `releaseAt` e o `RevealPayload`: as palavras (ou, nos bilhetes de menos de 5 palavras, as letras e o tamanho de cada palavra) na ordem atual, com IDs opacos. **Nada** da música. Bilhete curto demais (`mode: "none"`) não sai: `reveal: null`.
4. **Faixa `released`** expõe tudo: título, artista, capa, links, bilhete original, letra e tradução. O endpoint do bilhete passa a devolver a ordem certa só aqui (T64), com `now ≥ releaseAt` decidido pelo servidor, e nunca a música.
5. **Modo presente:** as fases são calculadas com o `startedAt` do ouvinte do cookie. Sem cookie, a página mostra a tela "Começar" e **nenhuma** faixa.
6. **Rascunho:** responde 404 ao ouvinte. A prévia do criador (`/e/<token>/previa`) é a única exceção.
   **Só para convidados (M9, T127):** sem um convite resgatado nenhuma porta entrega nada da playlist, **nem o título**, e o portão vem **antes** da pausa e de qualquer view (`listenerAccess`, `src/server/services/access.ts`). A tabela de cada porta está em [05-api.md](05-api.md#playlist-só-para-convidados-m9-t127); `<title>`, meta tags e imagem de compartilhamento são genéricos sempre, também para quem tem convite, e o feed não existe (D15). Quem **esquece** de passar `who` a um serviço fecha o portão (`ANONYMOUS`), não o abre.
   **Convite (M9, T128):** a página `/c/<código>` mostra, de um convite pendente, só o título e o nome de quem criou, **nunca uma faixa**, e só **lê**: quem gasta o convite é o `POST /api/c/<código>/claim`, para o robô de prévia do WhatsApp ou um antivírus de e-mail não ficar com ele (D9). As meta tags dela são genéricas. O token do aparelho que o `POST` devolve vai num cookie `HttpOnly` (e, sem conta, no `localStorage` para trazê-lo à conta depois); no banco fica só o hash. O link de um convite (`/c/<código>`) fica em texto no banco (D11) e só aparece na `EditorView` de quem cria.
   **Pausada (M9, T126):** a página e o encarte mostram só "pausada por quem criou" e o título (`toPausedView`, o único outro formato que sai para o ouvinte além da `ListenerView`); as meta tags e a imagem de compartilhamento ficam só com o aviso e a marca; a API, a nota, o `start`, o aviso, a resposta, a denúncia, o `.ics` e o feed dão 404.
7. **Ninguém adianta o relógio:** `getNow()` só aceita `x-sereno-now` com `SERENO_TEST_CLOCK=1` **e** fora de produção.
8. **Tokens:** edição e ouvinte têm 24 caracteres base62 de `cryptoRandom` (cerca de 143 bits). No banco fica só o SHA-256. O slug tem sufixo aleatório de 8 caracteres.
9. **O token de edição não vaza por `Referer`:** as páginas `/e/**` usam `Referrer-Policy: no-referrer`. Links externos no editor usam `rel="noreferrer"`.
10. **Imagem OG e meta tags** da playlist mostram título, descrição e nome de quem criou, **nunca** a faixa do dia.
11. **Push:** o texto é neutro ("Uma nova música chegou em *Título*"; para o epílogo, "Um último bilhete chegou em *Título*", T77). É enviado só **depois** da liberação.
12. **O service worker não guarda HTML nem API em cache.**
13. **SSRF:** o servidor só faz `fetch` para `www.youtube.com/oembed`, `open.spotify.com` e `spotify.link`, montando a URL a partir de IDs validados.
14. **HTML do usuário:** todo texto (bilhete, letra, títulos) é renderizado como texto pelo React. **Nunca** use `dangerouslySetInnerHTML`.

## `ListenerView`

`src/server/views/listener.ts` define os tipos abaixo, que os componentes importam com `import type`.

```ts
import type { RevealPayload } from "@/core/reveal";

export type ListenerTrack =
  | { position: number; phase: "locked"; releaseAt: string; revealStartAt: string } // T66: só horário
  | { position: number; phase: "revealing"; releaseAt: string; reveal: RevealPayload | null }
  | {
      position: number; phase: "released"; releaseAt: string;
      title: string; artist: string; coverUrl: string | null;
      links: { youtube?: { id: string; start: number; music: boolean }; spotify?: { id: string } };
      note: string | null;                                  // texto original
      lyrics: { lang: string; body: string } | null;
      translation: { lang: string; body: string } | null;
      chords: { body: string } | null;
    };

export type ListenerView =
  | { kind: "needs-start"; playlist: PublicPlaylist; serverNow: string }
  | {
      kind: "ready"; playlist: PublicPlaylist; tracks: ListenerTrack[]; serverNow: string;
      // T76: só com epílogo. Antes do instante da posição N+1 (no modo presente, contado do início
      // do ouvinte), só o horário; o texto vem na hora. Não se embaralha.
      epilogue?: { releaseAt: string } | { releaseAt: string; body: string };
    };

export interface PublicPlaylist {
  slug: string;
  title: string;
  description: string | null;
  creatorName: string | null;
  trackCount: number;
  releasedCount: number;
  calendarMode: "fixed" | "per_listener";
  timezone: string;
  releaseTime: string;
  finished: boolean;          // todas liberadas
  theme: Theme;               // T79: o tema da página; não revela nada da música
}
```

### `toListenerView` (referência)

```ts
import { timeline } from "@/core/calendar";
import { revealPayload } from "@/core/reveal";
import type { Playlist, Track, TrackNote, TrackText } from "@/server/db/schema";

export interface ListenerInput {
  playlist: Playlist;
  tracks: Track[];                        // ordenadas por position
  notes: Map<string, TrackNote>;          // por trackId
  texts: Map<string, TrackText[]>;        // por trackId
  listenerStartedAt: Date | null;
  now: Date;
}

export function toListenerView(input: ListenerInput): ListenerView {
  const { playlist: p, tracks, notes, texts, listenerStartedAt, now } = input;
  const cfg = {
    startDate: p.startDate, releaseTime: p.releaseTime, timezone: p.timezone,
    mode: p.calendarMode, dayLengthSeconds: p.dayLengthSeconds,
  };

  const base = {
    slug: p.slug, title: p.title, description: p.description, creatorName: p.creatorName,
    trackCount: tracks.length, calendarMode: p.calendarMode, timezone: p.timezone, releaseTime: p.releaseTime,
  };

  if (p.calendarMode === "per_listener" && !listenerStartedAt) {
    return { kind: "needs-start", playlist: { ...base, releasedCount: 0, finished: false }, serverNow: now.toISOString() };
  }

  const tl = timeline(cfg, tracks.length, now, listenerStartedAt ?? undefined);

  const out: ListenerTrack[] = tracks.map((track, i) => {
    const e = tl[i]!;
    const releaseAt = e.releaseAt.toISOString();

    if (e.phase === "locked")
      return { position: e.position, phase: "locked", releaseAt, revealStartAt: e.revealStartAt.toISOString() };

    const note = notes.get(track.id);
    if (e.phase === "revealing") {
      return {
        position: e.position, phase: "revealing", releaseAt,
        reveal: note ? revealPayload(note, now, e.revealStartAt, e.releaseAt) : null,
      };
    }

    const byKind = (k: TrackText["kind"]) => texts.get(track.id)?.find((x) => x.kind === k) ?? null;
    const lyrics = byKind("lyrics");
    const translation = byKind("translation");
    const chords = byKind("chords");
    return {
      position: e.position, phase: "released", releaseAt,
      title: track.title, artist: track.artist, coverUrl: track.coverUrl,
      links: {
        ...(track.youtubeId ? { youtube: { id: track.youtubeId, start: track.youtubeStart, music: track.youtubeMusic } } : {}),
        ...(track.spotifyId ? { spotify: { id: track.spotifyId } } : {}),
      },
      note: note?.body ?? null,
      lyrics: lyrics ? { lang: lyrics.lang, body: lyrics.body } : null,
      translation: translation ? { lang: translation.lang, body: translation.body } : null,
      chords: chords ? { body: chords.body } : null,
    };
  });

  const releasedCount = out.filter((t) => t.phase === "released").length;
  return {
    kind: "ready",
    playlist: { ...base, releasedCount, finished: releasedCount === tracks.length && tracks.length > 0 },
    tracks: out,
    serverNow: now.toISOString(),
  };
}
```

**Importante:** monte cada objeto campo a campo, como acima. **Nunca** faça `...track` nem `...note`: espalhar o objeto do banco é a forma mais comum de vazar um campo novo sem perceber.

## Testes obrigatórios de vazamento

### Unitários (`src/server/views/listener.test.ts`)

Monte uma playlist em memória com 5 faixas, cada uma com um título, um ID e um bilhete **únicos e fáceis de procurar** (por exemplo, `SEGREDO_TITULO_3`, `yt3_AAAAAAA`, `SEGREDO_BILHETE_3`). Para vários instantes (antes do início, no meio da revelação da faixa 3, um milissegundo antes da liberação da 3, na liberação da 3, no fim):

```ts
const json = JSON.stringify(toListenerView(input));
for (const future of tracksNotReleasedAt(now)) {
  expect(json).not.toContain(future.title);
  expect(json).not.toContain(future.youtubeId);
  expect(json).not.toContain(future.spotifyId);
  expect(json).not.toContain(future.noteBody);
  expect(json).not.toContain(future.coverUrl);
}
```

Também:
- **IDs opacos:** para a faixa em revelação, ordenar os tokens por `id` não reproduz o texto original (rode com 50 sementes; deve falhar em pelo menos 49).
- **Nunca completo antes da hora:** um milissegundo antes da liberação, a sequência de índices exibida **não** é a identidade (para todo bilhete que se embaralha; com letras ou palavras repetidas, vale também o texto exibido, conferido por `showsAnswerEarly`).
- **Modo presente sem cookie:** `kind === "needs-start"` e nenhuma faixa no JSON.
- **Encarte (T74):** `src/app/p/[slug]/encarte/booklet.test.ts` desenha o encarte de hora em hora ao longo da playlist inteira e confere que nada das faixas não liberadas aparece, nem uma palavra solta do bilhete em revelação. As views desses testes vêm de `src/server/test/listener-views.ts`, o mesmo montador da tela do ouvinte.
- **Epílogo (T76):** `src/server/views/listener.test.ts` confere que 1 ms antes do instante N+1 a view não tem `body` e que no instante tem, de 3 em 3 horas antes dele só `releaseAt`, que sem epílogo não há a chave e que no modo presente o instante conta do `startedAt`. O encarte, o feed e a tela do ouvinte têm testes de que o texto só aparece depois da hora.
- **Feed Atom (T75):** `src/app/p/[slug]/feed.test.ts` monta o feed dessas mesmas views para qualquer `now`, nos dois modos, e confere que só faixa `released` vira entrada (nem a em revelação, nem um "em breve"). Título, descrição e bilhete hostis (caracteres de controle, `]]>`, marcação) passam por um leitor de XML estrito (`src/server/test/xml.ts`) e voltam iguais. O feed **não lê o cookie** do ouvinte: no modo presente sai só o cabeçalho, e por isso pode ficar em cache público até a próxima liberação (entre 60 s e 1 h). A URL nunca leva token.

### E2E (`e2e/anti-spoiler.spec.ts`)

1. Crie a playlist pelo seed, com o relógio de teste.
2. Com `x-sereno-now` antes da liberação da faixa 2, baixe:
   - o **HTML bruto** de `/p/<slug>` (`request.get`, não o DOM);
   - `/api/p/<slug>`;
   - `/api/p/<slug>/tracks/2/note`;
   - `/p/<slug>/calendario.ics`;
   - `/p/<slug>/opengraph-image`;
   - o HTML e o payload RSC de `/p/<slug>/encarte` (T74);
   - `/p/<slug>/feed.xml` (T75).
3. Em nenhum deles podem aparecer o título, os IDs, a capa ou o bilhete original da faixa 2. **O HTML bruto inclui o payload RSC**, que é onde o vazamento costuma acontecer.
4. Com o relógio depois da liberação, os mesmos dados **devem** aparecer na página.

## Checklist de revisão de segurança (T55)

- [x] `grep -rn "dangerouslySetInnerHTML" src` não acha nada. **Exceção justificada:** uma ocorrência, `src/app/layout.tsx:32`, que injeta `THEME_INIT_SCRIPT` (constante, sem dado de usuário; texto filho de `<script>` seria escapado pelo React e quebraria o JS). `security-checklist.test.ts` falha se surgir qualquer outra.
- [x] `grep -rn "\.\.\.track\|\.\.\.note\|\.\.\.playlist" src/server/views` não acha nada.
- [x] Nenhum Client Component importa de `@/server` (exceto `import type` de `@/server/views`).
- [x] Todas as rotas da API usam `handle()` e Zod. **Exceção:** `GET /api/health`, que não recebe entrada e responde 503 com corpo próprio. Rota que muda dados também chama `rejectCrossSite()` e lê o corpo só por `readJson(request, schema)`; o teste varre todas as rotas.
- [x] `/e/**` envia `Referrer-Policy: no-referrer`.
- [x] `SERENO_TEST_CLOCK` é ignorado com `NODE_ENV=production` (há teste).
- [x] Tokens e slugs usam `cryptoRandom` (`grep -rn "Math.random" src` só acha testes).
- [x] Os `fetch` do servidor só vão para os hosts permitidos.
- [x] O service worker não tem handler de `fetch`.
- [x] Os testes E2E de vazamento passam.

## Checklist do M9: contas e convites (T132; marcado na T133, 2026-11-06)

As regras do M9 estão em [12 · seção 7](12-contas-e-convites.md#7-segurança) e se somam às de cima. Cada item foi verificado na T133, com a evidência ao lado. As varreduras de código estão em `src/security-checklist.test.ts`.

- [x] Nenhuma rota de conta registra e-mail, senha ou token em `console.*`. **Achado e corrigido na T133:** nenhuma rota chamava `console.*` com um dado seu, mas o `handle()` registrava o erro inteiro (`console.error(err)`), e o erro do Drizzle repete os **valores da consulta** na `message`, no `stack` e em `params` (reproduzido: o código em texto de um convite e o rótulo apareciam). Agora o `handle()` registra `describeError(err)`: nome, código e restrição do Postgres, a primeira linha da mensagem (a consulta com `$1`) e as linhas `at` do stack. Testes: `http/errors.test.ts`, `http/errors.int.test.ts` (com um erro real do banco) e a varredura (os únicos `console.*` da área de conta registram `{ provider }` e `{ kind }`; nenhum `console.*` recebe um erro cru). **Resíduo, que a varredura não cobre:** um erro lançado dentro de uma **página** (Server Component) é registrado pelo próprio Next com a `message` original, que traz `params`. Ver D-030.
- [x] `safeNextPath` em todo `next` que vem do cliente (login, cadastro, verificação, OAuth e convite). `entrar`, `criar-conta` e `verificar-email` (páginas), `auth/start` e `auth/callback` (rotas) e o `openSession` e o link do e-mail (serviço) passam por ele; a rota `verify` só repassa o `next` do corpo ao serviço. A varredura lista os leitores de `next` e falha se surgir um novo sem `safeNextPath`. Testes: `core/auth.test.ts`, `accounts.int.test.ts` ("o `next` sai pelo `safeNextPath`").
- [x] Cada superfície do ouvinte tem um teste "sem acesso, nada sai" para playlist só para convidados. Serviços: `access.int.test.ts` (página, nota, começar, avisos, resposta, denúncia, prévia genérica); rotas: `app/api/access-api.int.test.ts`; todas as portas (página, API, `.ics`, feed, OG, encarte): `e2e/anti-spoiler.spec.ts`. A varredura falha se uma rota ou página nova de `api/p`, de `p` ou `api/reports` não perguntar quem pede (`listenerWhoFrom`) ou usar a prévia genérica; o feed nunca pergunta (D15).
- [x] O cabeçalho recebe só `{ displayName }`: `app/account-header.int.test.ts` (nenhum outro dado da conta chega ao HTML).
- [x] Desligar o último método de entrada é recusado (409 `LOCKED`, `error.lastLoginMethod`): `app/api/me-api.int.test.ts` ("com duas identidades e sem senha, desliga uma; a última, não" e "a senha só conta como forma de entrar se a conta tem e-mail").
- [x] `SERENO_FAKE_MAIL` e `SERENO_FAKE_OAUTH` não fazem nada com `NODE_ENV=production`: `server/env.test.ts`.
- [x] Só o `POST` gasta um convite ou um token de e-mail: `invites.int.test.ts` ("a página do convite só lê (D9)"), `app/c/[code]/invite-page.int.test.ts` e `app/account-pages.test.ts` ("/verificar-email (D10: abrir o link não gasta nada)").
- [x] O token do aparelho (`sereno_i_<slug>`), o da sessão e os de e-mail ficam no banco só como `sha256` (`auth/sessions.int.test.ts`, `accounts.int.test.ts`, `invites.int.test.ts`). O único código em texto é o do convite (D11), e só a visão de quem cria o leva (`toEditorInvite`); a página `/c`, a lista Recebidas e a `ListenerView` não.
- [x] `/c/`, `/verificar-email`, `/redefinir-senha`, `/entrar`, `/criar-conta`, `/esqueci-senha` e `/conta` saem com `Referrer-Policy: no-referrer`, `noindex` e `Cache-Control: private, no-store`, e os prefixos com token ficam fora do log de pedidos: `server/security/next-config.test.ts`.
- [x] A `ListenerView` não mudou de forma (`server/views/listener.test.ts`), e o `<title>` e a imagem de compartilhamento de uma playlist só para convidados são genéricos até para quem tem acesso (`access.int.test.ts`, `og-image.int.test.ts`).
