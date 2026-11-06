# 06 · Telas e componentes

**A fonte de verdade visual é o [`mockup/`](../../mockup/).** Abra `mockup/index.html` no navegador antes de qualquer tarefa de interface. O app precisa ficar **igual** ao protótipo. Onde houver diferença, vale o protótipo, a não ser que este documento diga o contrário.

## Porte do CSS (T30)

1. Copie `mockup/assets/css/tokens.css`, `base.css` e `components.css` para `src/styles/`, **sem alterar** as classes.
2. Importe os três, nessa ordem, em `src/app/layout.tsx`.
3. Remova de `components.css` as seções "Somente demonstração" (`.demo`) e "Galeria de telas" (`.devices`, `.device`).
4. Em produção, `--reveal-duration` vale **45000ms**. Defina em `tokens.css`: `--reveal-duration: 45000ms;`. O protótipo usa 1400ms só para demonstração. Desde a T64 é um **teto**: cada deslize dura metade do tempo até o próximo passo (`slideDuration`, de 400 ms a 45 s), e as barras de progresso usam `--meter-duration` (1400ms); a do bilhete anda pelo relógio, sem transição (`LiveMeter`).
5. CSS novo vai **no fim** de `components.css`, seguindo a convenção bloco/elemento/variante e usando apenas tokens.

## Ícones

`src/components/icons/IconSprite.tsx` renderiza **uma vez**, no `layout`, o `<svg>` com todos os `<symbol>` do protótipo:
- `ouvinte.html`: `i-play`, `i-globe`, `i-copy`, `i-calendar`, `i-lock`, `i-chevron`, `i-check`, `i-info`, `i-arrow`, `i-contrast`;
- `criador.html`: `i-grip`, `i-up`, `i-trash`, `i-plus`, `i-send`, `i-key`;
- novo: `i-bell` (`<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0"/>`) e `i-share` (o "Compartilhar" do iOS: caixa aberta com seta para cima; só no cartão de instalar, T84).

```tsx
// src/components/icons/Icon.tsx
export type IconName = "play" | "globe" | "copy" | "calendar" | "lock" | "chevron" | "check" | "info" | "arrow"
  | "contrast" | "grip" | "up" | "trash" | "plus" | "send" | "key" | "bell" | "share";

export function Icon({ name, label, className }: { name: IconName; label?: string; className?: string }) {
  return (
    <svg className={`icon${className ? ` ${className}` : ""}`} role={label ? "img" : undefined}
         aria-label={label} aria-hidden={label ? undefined : true}>
      <use href={`#i-${name}`} />
    </svg>
  );
}
```

## i18n

- `src/i18n/pt-BR.ts` exporta um objeto `messages` com **todas** as strings. `es.ts` e `en.ts` têm as mesmas chaves (preenchidas na T50; até lá, copiam o pt-BR).
- `src/i18n/index.ts` exporta `getLocale(headers)` (cookie `sereno_locale` ou `Accept-Language`; padrão `pt-BR`) e `createT(locale)`, que devolve `t(key, vars?)`.
- **Interpolação:** `"Dia {n} de {total}"` com `t("day.of", { n: 5, total: 12 })`.
- **Datas e horas:** sempre `Intl.DateTimeFormat(locale, { timeZone: playlist.timezone, … })`.
- Em Client Components, receba `t` pronto não dá (funções não serializam). Passe as **strings já traduzidas** como props, ou use um `I18nProvider` cliente que recebe o dicionário do locale.

Chaves mínimas (nomes sugeridos; mantenha o padrão):

```ts
export const messages = {
  "app.name": "Sereno",
  "app.footer": "Sereno · código aberto",
  "theme.auto": "Tema automático", "theme.light": "Tema claro", "theme.dark": "Tema escuro",
  "home.title": "Uma música por dia, com um bilhete que se monta sozinho.",
  "home.cta": "Criar playlist",
  "home.mine": "Minhas playlists neste aparelho",
  "listener.by": "Uma playlist de {name}",
  "listener.dayOf": "Dia {n} de {total}",
  "listener.today": "Hoje · faixa {n}",
  "listener.latest": "Última faixa · faixa {n}",
  "listener.releasedAt": "Liberada às {time}",
  "listener.tomorrow": "Amanhã · faixa {n}",
  "listener.next": "Próxima · faixa {n}",
  "listener.arrivesIn": "Chega em",
  "listener.noteRevealing": "O bilhete de {name} está se organizando. Quando a música chegar, ele estará inteiro.",
  "listener.noteSoon": "O bilhete aparece {lead} antes da música.", // T66: {lead} = "24 h", ou "5 min" num dia curto
  "listener.allTracks": "Todas as faixas",
  "listener.releasedOf": "{n} de {total} liberadas",
  "listener.locked": "Fechada",
  "listener.trackN": "Faixa {n}",
  "listener.finished": "Playlist completa. Todas as músicas chegaram.",
  "listener.start.title": "Esta playlist começa quando você quiser.",
  "listener.start.body": "Uma música por dia, a partir de agora.",
  "listener.start.cta": "Começar hoje",
  "listener.playingOutside": "Tocando lá fora. Volte aqui para ler a letra.",
  "listener.lockScreenHint": "No app do Spotify a música continua com a tela bloqueada. No YouTube, isso depende do Premium ou de navegadores como o Brave.",
  "listener.braveTip": "Você está no Brave. Para ouvir com a tela bloqueada, ative Reprodução em segundo plano em Configurações → Mídia.",
  "listener.inApp": "Você está dentro do navegador de outro app. Para abrir as músicas no app certo, toque em ⋯ e escolha Abrir no navegador.",
  "listener.calendar": "Adicionar ao calendário",
  "listener.calendarHint": "Avisa na hora de cada faixa, sem revelar a música.",
  "listener.notify": "Avisar quando chegar",
  "listener.report": "Denunciar",
  "open.youtubeApp": "Abrir no app do YouTube",
  "open.ytMusicApp": "Abrir no YouTube Music",
  "open.browser": "Abrir no navegador",
  "open.spotifyApp": "Abrir no Spotify",
  "open.brave": "Abrir no Brave",
  "open.copy": "Copiar link",
  "open.copied": "Copiado",
  "open.more": "Outras opções",
  "lyrics.original": "Original · {lang}",
  "lyrics.translation": "Tradução · {lang}",
  "editor.create": "Criar playlist",
  "editor.saved": "Rascunho salvo", "editor.saving": "Salvando…", "editor.error": "Não foi possível salvar",
  "editor.publish": "Publicar", "editor.preview": "Pré-visualizar",
  "editor.addDay": "Adicionar o dia {n}",
  "editor.pastePlaceholder": "Cole um link do YouTube ou do Spotify",
  "editor.note": "Bilhete",
  "editor.noteHint": "Aparece embaralhado {lead} antes da faixa e se organiza até a hora em que ela chega.",
  "editor.editLinkWarning": "Guarde o link de edição. Sem conta, ele é a única forma de alterar esta playlist. Não compartilhe com quem vai ouvir.",
  "ics.summary": "Sereno · faixa {n} de “{title}”",
  "ics.description": "Uma nova música chegou.",
  "push.title": "Uma nova música chegou",
  "push.body": "Faixa {n} de “{title}”",
} as const;
```

---

## Tela do ouvinte: `/p/[slug]`

Arquivo: `src/app/p/[slug]/page.tsx` (Server Component, `force-dynamic`). Referência visual: `mockup/ouvinte.html`.

### Estados da página

| Estado | Condição | O que mostrar |
|---|---|---|
| Não encontrada | Slug inexistente ou rascunho | `notFound()` |
| Removida | `status = removed` | Mensagem "Esta playlist foi removida." (HTTP 410 via `not-found` customizado ou página simples) |
| Pausada (T126) | `status = paused` | `MessageScreen`: "Esta playlist está pausada por quem criou." e o título como linha de apoio; nada mais da playlist |
| Só para convidados, sem acesso (T127) | `audience = invite` e sem convite resgatado (vale também para a pausada) | `MessageScreen`: "Esta playlist é só para convidados." e uma dica; botão **Entrar** (volta à página) para quem não entrou, se a instância tem como entrar, e **Pré-visualizar** só para a dona logada. Nada da playlist: nem título, nem quem criou, nem tema. O encarte mostra a mesma tela. O `<title>` e a imagem de compartilhamento são genéricos sempre |
| Começar | `kind = "needs-start"` | `PlaylistHero` + cartão com `listener.start.*` e o botão "Começar hoje" (`StartButton`, cliente: `POST /start` e depois `router.refresh()`) |
| Antes da primeira faixa | Nenhuma `released` | `PlaylistHero` + `NextCard` (faixa 1) + `DayList` |
| Normal | Pelo menos uma `released` e pelo menos uma futura | `PlaylistHero` + `TodayCard` (a última liberada) + `NextCard` (a primeira não liberada) + `Reminders` + `DayList` + "Ler o encarte" + "Sobre esta playlist" |
| Completa | `finished` | `PlaylistHero` + aviso `listener.finished` + `TodayCard` (a última) + `DayList` |

**Ordem da página (T83):** a faixa do dia vem logo depois do título. De cima para baixo: `InAppNotice`, `PlaylistHero`, aviso de playlist completa, epílogo que chegou, `TodayCard`, `NextCard`, epílogo que falta, `Reminders` (só enquanto falta faixa ou epílogo, e nunca na prévia), "Todas as faixas" (`DayList`, depois dela o botão "Ler o encarte") e "Sobre esta playlist". Não há barra de progresso: o selo "Dia N de T" e o "N de T liberadas" da lista contam o progresso.

**`introSeen` (`format.ts`):** a descrição fica no cabeçalho (`PlaylistHero intro`) na primeira visita e vai para "Sobre esta playlist" depois. É `calendarMode === "per_listener" || releasedCount >= 2`, decidido no servidor a partir do que a `ListenerView` já tem: sem `localStorage` (a página saltaria depois de aparecer), sem cookie novo e sem campo novo na view. A tela "Começar" mostra sempre o cabeçalho inteiro. Sem descrição, não há a seção "Sobre". Provisório (R-23).

O rótulo do `TodayCard` é "Hoje · faixa N" se a liberação foi há menos de `dayLengthSeconds`; senão, "Última faixa · faixa N". O do `NextCard` é "Amanhã · faixa N" se faltar menos de 24 h e a data local for o dia seguinte; senão, "Próxima · faixa N".

### Componentes

| Componente | Servidor ou cliente | Props | Classes do protótipo |
|---|---|---|---|
| `AppHeader` | servidor | `right?: ReactNode` | `.app-header`, `.brand` |
| `AppFooter` | servidor (com `LocaleSwitcher` e `ThemeToggle` clientes) | `children` (o "Denunciar") | `.app-footer`, `.app-footer__meta` (texto e "Privacidade") e `.app-footer__controls` (os `children`, a língua e o tema). **Diverge do protótipo de propósito**: ele não tem língua nem privacidade. A língua é um `<select>` nativo (T92, não controlado; cookie `sereno_locale` e `router.refresh()`; sem JavaScript não troca); a 40 rem ou menos o tema fica só com o ícone (o rótulo segue como nome acessível) e o rodapé cabe em até 160 px de altura. |
| `ThemeToggle` | **cliente** | rótulos | `.btn--ghost .btn--sm` + `data-theme` no `<html>` (`localStorage` `sereno-theme`, com `try/catch`) |
| `InAppNotice` | **cliente** | texto | `.callout--warn`; aparece se `isInAppBrowser(navigator.userAgent)` |
| `PlaylistHero` | servidor | `playlist`, `t`, `intro` | `.eyebrow`, `.display`, `.muted` (a descrição, só com `intro`) |
| `Reminders` | servidor | `slug`, `t` | `.section-title`, `.cluster`, botões `.btn--sm` (calendário e notificar) |
| `TodayCard` | servidor | `track: released`, `labels` | `.card`, `.track`, `.cover`, `.note`, `.note__by` |
| `OpenButtons` | **cliente** | `links`, `labels` | `.btn--primary .btn--block` (um só à vista), `.btn--block` e `.disclosure` (o resto), `.banner`, `.callout` |
| `LyricsTabs` | **cliente** | `lyrics`, `translation` | `.tabs`, `.lyrics` |
| `NextCard` | servidor | `track: locked \| revealing`, `labels` | `.card--quiet`, `.next-head`, `.cover--locked`, `.countdown` |
| `Countdown` | **cliente** | `targetIso`, `serverNowIso` | `.countdown`; chama `router.refresh()` ao zerar |
| `ScrambleNote` | **cliente** | `slug`, `position`, `initial: RevealPayload` | `.scramble`, `.scramble__word`, `.is-settled`, `.meter` |
| `DayList` | servidor | `tracks`, `labels` | `.days`, `.day`, `.day--today`, `.day--locked` |
| `HeardMarker` | **cliente** | `slug`, `position` | o ✓ de "ouvida" vem do `localStorage` (`sereno-heard-<slug>`) |
| `NotifyButton` | **cliente** (M2) | `slug` | `.btn--sm` com `i-bell` |
| `InstallHint` | **cliente** (T84) | `labels`, `line` | `.callout`, `.steps`; no iPhone fora do app instalado e fora de navegador embutido: título, 3 passos e "Agora não" (guarda `sereno-install-hint-dismissed`); depois só a linha curta |
| `ReportLink` | **cliente** (M2) | `slug` | link discreto no rodapé, que abre um `<dialog>` |
| `CoverImage` | servidor | `url`, `fallbackText`, `colors` | `<img referrerPolicy="no-referrer" loading="lazy">` dentro de `.cover`; sem `url`, mostra o gradiente com as iniciais |

### `OpenButtons`: comportamento exato

1. No `useEffect` (só no cliente), calcule `os = detectOS(navigator.userAgent, navigator.maxTouchPoints, navigator.platform)` e `inBrave = !!navigator.brave?.isBrave`.
2. `const { buttons, copyUrl } = openTargets(links, os, { inBrave })`.
3. **Antes de montar**, ou seja, no HTML do servidor, renderize os botões com os destinos de `os = "desktop"` (links `https` simples). Isso evita diferença de hidratação e funciona sem JavaScript.
4. **Um só botão à vista (T85):** `arrangeButtons` devolve `{ main, more }`. O `main` recebe `.btn--primary .btn--block`; **todo o resto** (o "Abrir no navegador" primeiro, depois o Spotify e o Brave), o "Copiar link" e o texto da tela bloqueada vão para dentro de `<details class="disclosure">` ("Outras opções"). Os `primary` de `openTargets` são, em ordem, os candidatos ao destaque; a tela mostra só o primeiro. A dica do Brave continua à vista (aparece uma vez e pede uma ação). Provisório (R-23).
5. **Preferência:** se `localStorage["sereno-open-pref"]` tiver um `kind` presente em `buttons`, esse botão vira o `main` (e o antigo vai para "Outras opções"). Vale na visita seguinte, não no clique.
6. **Ao clicar:** grave `sereno-open-pref = kind`, marque a faixa como ouvida (`sereno-heard-<slug>`) e mostre o `.banner` "Tocando lá fora". **Não** chame `preventDefault`.
7. Se `inBrave`, mostre o `.callout` com `listener.braveTip` (uma única vez, controlado por `localStorage["sereno-brave-tip-seen"]`).
8. Mostre `listener.lockScreenHint` no fim de "Outras opções" (não à vista).
9. Todos os `<a>` externos levam `rel="noopener noreferrer"`. **Não** use `target="_blank"` nos links de app (atrapalha os *intents* e os links universais); use-o só no botão de navegador, se o spike mostrar que ajuda.

### `ScrambleNote`: comportamento exato

Referência: `mockup/assets/js/scramble.js`, **sem** a parte de calcular o estado. No app, quem calcula é o servidor.

```tsx
"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { RevealPayload } from "@/core/reveal";

export function ScrambleNote({ slug, position, initial, srLabel }: {
  slug: string; position: number; initial: RevealPayload; srLabel: (pct: number) => string;
}) {
  const [state, setState] = useState(initial);
  const container = useRef<HTMLParagraphElement>(null);
  const rects = useRef(new Map<string, DOMRect>());
  const router = useRouter();

  // FLIP: antes de aplicar o novo estado, guardamos as posições atuais (ver fetchNext).
  useLayoutEffect(() => {
    const el = container.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const moved: HTMLElement[] = [];
    el.querySelectorAll<HTMLElement>("[data-id]").forEach((node) => {
      const before = rects.current.get(node.dataset.id!);
      if (!before) return;
      const after = node.getBoundingClientRect();
      const dx = before.left - after.left, dy = before.top - after.top;
      if (!dx && !dy) return;
      node.style.transition = "none";
      node.style.transform = `translate(${dx}px, ${dy}px)`;
      moved.push(node);
    });
    if (!moved.length) return;
    void el.offsetWidth;
    moved.forEach((node) => {
      node.style.transition = "transform var(--reveal-duration) var(--ease-reveal), color var(--dur) var(--ease)";
      node.style.transform = "";
    });
  }, [state]);

  async function fetchNext() {
    const res = await fetch(`/api/p/${slug}/tracks/${position}/note`, { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    if (data.phase === "released") { router.refresh(); return; }
    if (data.phase !== "revealing") return;
    const el = container.current;
    rects.current.clear();
    el?.querySelectorAll<HTMLElement>("[data-id]").forEach((n) => rects.current.set(n.dataset.id!, n.getBoundingClientRect()));
    setState(data.reveal);
  }

  // Agenda a próxima busca para nextChangeAt (+0–3 s de folga); refaz ao voltar para a aba.
  useEffect(() => {
    if (!state.nextChangeAt) return;
    const wait = Math.min(new Date(state.nextChangeAt).getTime() - Date.now() + Math.random() * 3000, 2_000_000_000);
    const id = window.setTimeout(fetchNext, Math.max(1000, wait));
    const onVisible = () => { if (document.visibilityState === "visible") fetchNext(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearTimeout(id); document.removeEventListener("visibilitychange", onVisible); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.nextChangeAt]);

  const pct = Math.round(state.progress * 100);
  return (
    <>
      <p ref={container} className={`scramble${state.settled === state.total ? " is-complete" : ""}`} aria-hidden="true">
        {state.tokens.map((tk, i) => (
          <span key={tk.id} data-id={tk.id} className={`scramble__word${tk.settled ? " is-settled" : ""}`}
                style={{ ["--drift-delay" as string]: `${-((i * 7) % 60) / 10}s` }}>
            <span>{tk.t}</span>
          </span>
        ))}
      </p>
      <p className="visually-hidden" aria-live="polite">{srLabel(pct)}</p>
      <div className="meter" style={{ ["--value" as string]: `${pct}%` }}><div className="meter__bar" /></div>
    </>
  );
}
```

Observações:
- O `Math.random()` aqui é só um atraso para espalhar requisições, não segurança. O ESLint não bloqueia `src/components`.
- `srLabel` não pode ser uma função vinda do servidor. Passe a string modelo (`"Mensagem em revelação, {pct}%."`) e formate no cliente.
- O React reordena os `<span>` pela `key` (`tk.id`). Isso é o que torna o FLIP possível.


**Desde a T64 (R-13):**
- o deslize de cada passo dura `slideDuration(nextChangeAt)`, e as peças em voo (`.is-moving`) passam por cima das paradas;
- a barra anda pelo relógio entre os passos (`meterValue`) e só chega a 100% com o bilhete completo vindo do servidor;
- na liberação, o endpoint do bilhete devolve `released` com o bilhete inteiro (mesmos ids); o cartão assenta as últimas peças (1,2 s), segura o bilhete inteiro (2,5 s) e só então faz `router.refresh()`. A contagem do cartão espera `RELEASE_GRACE_MS` depois de zerar, como rede de segurança;
- no modo letras, o bilhete não reserva as três linhas do modo palavras (`.scramble--letters`).

### `Countdown`

- Calcula `offset = Date.parse(serverNowIso) - Date.now()` uma vez e mostra `alvo - (agora + offset)` em `hh:mm:ss` (acima de 99 h, mostre "N dias").
- Atualiza a cada segundo. Ao chegar a zero, chama `router.refresh()` uma única vez.
- No HTML do servidor, renderize o valor já calculado com `serverNow`, para não haver salto.

---

## Tela do criador: `/e/[token]`

Arquivo: `src/app/e/[token]/page.tsx` (Server) busca a `EditorView` e renderiza `<Editor initial={view} token={token} />` (cliente). Referência visual: `mockup/criador.html`.

### Componentes

| Componente | Responsabilidade |
|---|---|
| `Editor` | Estado global (`EditorView`), fila de salvamento, indicador "Salvando… / Rascunho salvo / Não foi possível salvar" no cabeçalho. **Cabeçalho da página (T87):** no rascunho recém-criado (`isNewDraft` da view com que a página abriu: rascunho, sem título e sem faixas) convida a criar ("Criar playlist / Uma música por dia, do seu jeito / Cole links…") e não pula enquanto se digita o primeiro título; fora dele diz "Editar playlist", o título salvo (ou "Playlist sem título") e a linha de estado (`editorStatusLine`: "Publicada · 6 faixas", "Rascunho · 3 faixas", "Removida"). Com o foco no campo Título o `h1` mantém o último valor, para a quebra de linha não empurrar o campo. A aba é "Editar playlist · Sereno". |
| `PlaylistForm` | Seção "Sobre a playlist". Campos de calendário ficam `disabled` se `calendarEditable === false`, com a dica do motivo. |
| `TrackEditor` | Faixa aberta: prévia do link, título, artista, link alternativo, bilhete (contador), letra e tradução (`disclosure--field`), ações (mover, remover) |
| `TrackRow` | Faixa recolhida (`.track-editor--collapsed`). Clicar abre o `TrackEditor`; **só uma aberta por vez**. |
| `AddTrack` | Campo "Adicionar o dia N", reconhecimento instantâneo com `parseMusicLink` (sem rede) e botão "+". Ao enviar: `POST /tracks`. Mostra o erro do servidor abaixo do campo. |
| `SharePanel` | Só aparece depois de publicar: link público e link de edição, com "Copiar" e "Enviar para mim" (`navigator.share`). Aberto pela conta (`access.via === "owner"`, T124) não há link de edição na tela: no lugar, "Esta playlist está na sua conta. Para editar, entre em Conta." e o botão para `/conta` |
| `UnpublishPlaylist` | T126: "Despublicar" em "Mais opções", só numa publicada. Despublicar é **pausar**; a confirmação é uma janela da própria página (sem `confirm()`), no padrão do "Apagar playlist" (o Esc não fecha durante o envio). Pausada, o cabeçalho diz "Pausada · N faixas", há o aviso "Pausada: quem abrir o link vê que ela está pausada…", o painel de compartilhar continua e a barra de baixo troca "Publicar" por **"Publicar de novo"** (sem confirmação: é voltar ao que já estava no ar) |
| `Audience` + `Invites` | T129: a seção **Quem pode ouvir** (fechada ao abrir, como Tema e Respostas; fica depois de Faixas e do painel de compartilhar, e some numa playlist removida): "Quem tiver o link" (padrão) ou "Só quem eu convidar". Numa playlist **no ar** (publicada ou pausada) mudar a audiência pede confirmação na própria página, nos dois sentidos ("Quem já tem o link e não tem convite deixa de conseguir abrir…" / "Qualquer pessoa com o link passa a conseguir abrir…"); num rascunho vale na hora. Com "Só quem eu convidar" aparece **Convites**: o aviso fixo ("Cada link abre para uma pessoa só. Não abra os links você mesmo: use Pré-visualizar."), o campo "Para quem (um nome por linha)" com **Gerar N convites** (ou, com o campo vazio, a quantidade de 1 a 50 e **Gerar N convites sem nome**; o botão se desliga com o motivo, em vez de receber 400 ou 409) e a lista: o "para quem" editável (salva ao sair do campo), o estado ("Ainda não aberto", "Aberto em 3/12 às 14:20", "Aberto por Ana Souza em 3/12", "Revogado") e **Copiar link** (`CopyButton`), **Enviar** (`SendToMe`, só onde o aparelho compartilha), **Reabrir** (só de um aberto) e **Revogar**, os dois com confirmação dentro da página. Um revogado só mostra o estado. Com mais de 20, os 20 primeiros e "Mostrar todos (N)". A linha do cabeçalho ganha "· Só convidados" e o painel de compartilhar diz que o link público não abre sem convite. A lógica (o que se gera, o que o servidor aceitaria, o que cada convite oferece) está em `invites.ts`, sem React |
| Recebidas (T130) | `ReceivedList` (`components/invite/`): uma linha por playlist recebida por convite, com o título, "de <quem criou>" (ou "de alguém"), "Pausada" se for o caso e **Abrir** (`/p/<slug>`). Em `/conta` a seção **Recebidas** lista as da conta (`GET /api/me/playlists`) e, se não há nenhuma, diz que os convites abertos aparecem ali, em qualquer aparelho. O `AttachLocal` manda sozinho, **uma vez por sessão** (marca em `sessionStorage` com a própria lista, então um convite novo manda de novo), os tokens de `sereno-received` a `POST /api/me/claims`; se algum passou, diz "N convites deste aparelho foram para a sua conta." e busca as listas de novo. Na página inicial de quem **não** entrou, **Recebidas neste aparelho** (`Received.tsx`) lista os convites do `localStorage`, só com o título e **Abrir**; quem entrou os vê em `/conta` |
| `SendToMe` | O "Enviar" do menu de compartilhar do aparelho (`navigator.share`), do "Enviar para mim" do link de edição e do "Enviar" de cada convite |
| `ClaimScreen` (`components/invite/`) | T128: o convite pendente em `/c/<código>`: "**<quem criou ou Alguém>** te enviou uma playlist: **<título>**.", a frase de que abre para uma pessoa só, o `InAppNotice` (dentro do WhatsApp o convite ficaria ligado ao navegador de lá) e os botões. Só o **Abrir** (`POST /api/c/<código>/claim`) gasta o convite. Logada: "Você está como <nome>. Quem te enviou vai ver que você abriu." e **Abrir**. Sem conta e com como entrar: **Abrir neste aparelho** e **Entrar e abrir** (`/entrar?next=/c/<código>`), com "Com uma conta, você ouve em qualquer aparelho." Depois de abrir, sem conta, o token também vai para `localStorage["sereno-received"]` (`receivedStore.ts`) e a pessoa segue a `/p/<slug>`. Um convite que já não é o que a página mostrava (aberto por outra pessoa, revogado) recarrega a página |
| `AttachToAccount` | T124: "Guardar na minha conta", só quando `access.canAttach` (sessão aberta, playlist sem dono, aberta pelo link de edição). Espera a fila esvaziar, chama `POST /api/edit/<token>/attach` e passa a dizer "Guardada na sua conta."; o erro (por exemplo, a playlist já é de outra conta) aparece no próprio cartão |
| `EditorSection` | Seção que abre e fecha (T91), padrão acordeão da WAI-ARIA: `section.card[aria-labelledby]`, `h2.section-title` com um `button.section-toggle` dentro (`aria-expanded`, `aria-controls`, chevron com `.icon--flip` quando aberta); fechada, um resumo ligado por `aria-describedby`. O corpo (`div#<id>-body[hidden]`) fica **sempre montado**, para não perder o estado de `Replies` e `DeletePlaylist`. Seções: **Sobre a playlist** (aberta só no rascunho; abre sozinha, **uma vez**, quando aparece um erro num campo dela (`ABOUT_FIELDS`; `section-open.ts`: depois disso a pessoa manda, e digitar não a fecha); o erro do tema abre a seção do tema e aparece embaixo da grade; faixa recolhida com erro de salvar ganha o selo "Não salvou" e uma linha de alerta; resumo `aboutSummary`), **Tema** (fechada, resumo com o nome e a amostra), **Respostas** (fechada, resumo com Ligadas/Desligadas e a contagem), **Mais opções** (fechada, com `PlaylistFile` e `DeletePlaylist`). **Faixas** e **Compartilhar** ficam sempre abertas, sem botão. Na publicada todas as faixas começam recolhidas; o rascunho abre a primeira editável. Nada é lembrado entre visitas (provisório, R-23). |
| `ThemePicker` | Tema (T79, T90): grade de rádios (3 colunas a 390 px); cada opção é um mini cartão (`ThemePreview`, `span.theme-preview[data-palette][aria-hidden]` só com tokens, sem texto) e, embaixo, o rádio e o nome. Só a amostra leva `data-palette`; o quadro da opção fica nas cores do editor. A amostra segue o esquema de agora do editor (metades clara e escura ficam para depois da R-22). Sem `style=` inline. O protótipo não tem o seletor. |
| `ActionBar` | "Pré-visualizar" (abre `/e/<token>/previa`) e "Publicar" (confirmação em `<dialog>` mostrando "A primeira música chega em <data e hora>"). **Com o dedo (`pointer: coarse`) a barra some enquanto um campo de texto editável tem foco** (T89, só CSS: `.page:has(:is(.input:not([readonly]), .textarea):focus) ~ .action-bar`): o teclado cobriria a barra ou a barra, o campo. Selects, rádios, botões e campos só de leitura não escondem; com o mouse a barra fica. Navegador sem `:has()` fica como antes. |
| `MyPlaylistsStore` | Funções para ler e gravar `localStorage["sereno-mine"]`: `[{ title, slug, editUrl, updatedAt }]` |

### Salvamento

- Campos de texto: `PATCH` com *debounce* de 800 ms depois da última tecla, e imediato no `blur`.
- Selects, datas e radios: `PATCH` imediato.
- **Fila:** um pedido por vez. Se outro chegar enquanto o primeiro está em andamento, guarde só o último (por campo) e envie depois.
- A resposta (`EditorView`) **substitui** o estado. Para não apagar o que a pessoa está digitando, mantenha o valor local de um campo que estiver com foco.
- Em erro 409 (`LOCKED`), mostre a mensagem no campo e restaure o valor do servidor.
- Depois de cada resposta bem-sucedida, atualize `sereno-mine` com o título e o `editUrl`.

### Fluxo de criação

1. `/` → "Criar playlist" → `/nova`.
2. `/nova`:
   - sem `CREATOR_INVITE_CODE`, um botão "Começar", que envia `POST /api/playlists { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }`;
   - com código, um campo para ele.
3. Resposta → `router.replace(editUrl)`.
4. No editor, a primeira coisa visível é a seção "Sobre a playlist", com o título em foco (o rascunho a abre; a publicada a mostra fechada, com o resumo do calendário).

---

## Tela inicial: `/`

- `AppHeader`.
- `.display` com `home.title`, uma frase de apoio e um botão `.btn--primary` "Criar playlist".
- **"Como funciona"**, em 3 passos curtos: cole os links, escreva os bilhetes, mande o link.
- **"Minhas playlists neste aparelho"** (cliente): lista `sereno-mine` com o título e os links "Editar" e "Abrir". Se estiver vazia, não mostra a seção.
- **Quem entrou (M9, T125):** com playlists na conta, "Minhas playlists" lê da **conta** (`OwnedList`: título, selo do estado, faixas, "Editar" em `/e/<id>` e "Abrir"; as 5 mais recentes, e "Ver todas (N)" leva a `/conta` quando há mais). O bloco do aparelho vira **"Neste aparelho"** e só mostra o que a conta ainda não tem (comparado pelo `slug`; uma entrada sem `slug` fica). Conta sem playlists: a página é a de sempre.
- **`/conta` · Minhas playlists (T125):** a mesma `OwnedList` com todas as da conta (até 200), o botão "Nova playlist" (leva a `/nova`; criar logado já grava a conta como dona) e, só no navegador, o cartão **"Trazer N playlists deste aparelho"** (`AttachLocal`): as de `sereno-mine` que a conta ainda não tem, mandadas a `POST /api/me/playlists/attach`. Diz quantas foram e, se sobraram, que "ficam só neste aparelho"; o cartão não volta com o que já foi mandado nesta visita.
- `AppFooter`.

## Tela de privacidade: `/privacidade`

- `PrivacyScreen` (servidor): `AppHeader`, `.eyebrow`, `h1.display`, o parágrafo de abertura e a data (`PRIVACY_UPDATED`, que **muda junto com o texto**), depois **nove seções**, nesta ordem: **Quem responde** (o nome e o contato vêm de `OPERATOR_NAME` e `CONTACT_EMAIL`; o e-mail só vira `mailto:` se tiver forma de e-mail), **O que fica no servidor**, **Conta (opcional)**, **Convites**, **O que fica no seu aparelho**, **Outros serviços**, **Por quanto tempo**, **Seus direitos** e **Como apagar seus dados** (`#apagar`).
- As quatro primeiras de “o que fica guardado” são a mesma estrutura (`STORED`: frase de abertura, lista e, se houver, uma frase de fecho); o resto é lista simples.
- **M9 (T132):** a **conta** diz que é opcional (só existe se a instância oferece entrar e se a pessoa cria uma; criar, publicar, ouvir e convidar funcionam sem ela) e o que guarda (nome, e-mail, hash da senha, ids do Google e do Facebook sem foto, sessões sem IP, e-mails só por ação da pessoa, playlists ligadas à conta). Os **convites** dizem que o “para quem” de quem cria pode ser o nome de outra pessoa, que quem cria vê o nome da conta que abriu, o cookie do aparelho e que o convite guarda o ouvinte do modo presente. A página vale **com ou sem** as formas de entrar configuradas: ela não esconde a conta quando `authEnabled` é falso, porque uma conta criada antes continua existindo.
- **`#apagar`** (T122): âncora única na seção, que o Facebook pede como “instruções de exclusão de dados”. Cinco itens: playlist, convites, conta, Facebook e pedido ao operador.
- Todo o texto passa por `t()` (`privacy.*`, nas três línguas). Rascunho meu, **não é parecer jurídico** (R-15).

---

## Acessibilidade (verifique em cada tela)

- Um `<h1>` por página; seções com `aria-labelledby`.
- Botões têm texto; botões só com ícone têm `aria-label`.
- Foco visível (já está em `base.css`). Ordem de tabulação natural.
- Botão ocupado não perde o foco (`aria-disabled`, não `disabled`; `BusyButton`, T103): o clique é ignorado, o leitor de tela anuncia `aria-busy` e o teclado do celular não fecha. O campo de link do editor fica `readOnly`, não `disabled`, durante o envio. Os diálogos de publicar e de apagar não fecham com Esc no meio do envio, e `AdminButton` só volta depois de a lista atualizar. Ao enviar uma resposta ao bilhete, o foco vai para a mensagem "Resposta enviada".
- Contraste: use apenas os tokens (já calibrados).
- `prefers-reduced-motion`: o FLIP e a deriva já se desligam pelo CSS e pelo teste no `useLayoutEffect`.
- O bilhete embaralhado é `aria-hidden`; leitores de tela recebem o texto de progresso.
- O alvo é medido com `pointer: coarse` ligado: a guarda (`e2e/mobile.spec.ts`) tem o piso em 44 px e o desenho fica em 48 px (`--tap-min`); a única exceção automática é o link dentro de frase, e toda outra vai para `ALLOW` com o motivo.
- Áreas de toque com pelo menos 48 px (`--tap-min`) com o dedo (`pointer: coarse`), inclusive link solto fora de frase, que leva `.tap-link`. Link dentro de frase é a exceção (WCAG 2.5.8). `touch.test.ts` confere.
- Campos (`.input`, `.textarea`, `.select`, `.input--mono`) sempre com `font-size` de 16 px ou mais, com qualquer ponteiro (evita o zoom do iOS; Android com caneta e iPad com trackpad não casam com `coarse`).
