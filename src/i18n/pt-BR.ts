// Todas as strings da interface (06, "i18n"). `es.ts` e `en.ts` têm as mesmas chaves.
// Chaves além das de 06: `app.brand` (a marca em minúsculas, como no protótipo) e `app.tagline`
// (a descrição da página para as meta tags).

export const messages = {
  "app.name": "Sereno",
  "app.brand": "sereno",
  "app.tagline": "Uma música por dia.",
  "app.footer": "Sereno · código aberto",
  "theme.auto": "Tema automático",
  "theme.light": "Tema claro",
  "theme.dark": "Tema escuro",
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
  "listener.noteRevealing":
    "O bilhete de {name} está se organizando. Quando a música chegar, ele estará inteiro.",
  "listener.noteSoon": "O bilhete aparece 24 h antes da música.",
  "listener.allTracks": "Todas as faixas",
  "listener.releasedOf": "{n} de {total} liberadas",
  "listener.locked": "Fechada",
  "listener.trackN": "Faixa {n}",
  "listener.finished": "Playlist completa. Todas as músicas chegaram.",
  "listener.start.title": "Esta playlist começa quando você quiser.",
  "listener.start.body": "Uma música por dia, a partir de agora.",
  "listener.start.cta": "Começar hoje",
  "listener.playingOutside": "Tocando lá fora. Volte aqui para ler a letra.",
  "listener.lockScreenHint":
    "No app do Spotify a música continua com a tela bloqueada. No YouTube, isso depende do Premium ou de navegadores como o Brave.",
  "listener.braveTip":
    "Você está no Brave. Para ouvir com a tela bloqueada, ative Reprodução em segundo plano em Configurações → Mídia.",
  "listener.inApp":
    "Você está dentro do navegador de outro app. Para abrir as músicas no app certo, toque em ⋯ e escolha Abrir no navegador.",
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
  "editor.saved": "Rascunho salvo",
  "editor.saving": "Salvando…",
  "editor.error": "Não foi possível salvar",
  "editor.publish": "Publicar",
  "editor.preview": "Pré-visualizar",
  "editor.addDay": "Adicionar o dia {n}",
  "editor.pastePlaceholder": "Cole um link do YouTube ou do Spotify",
  "editor.note": "Bilhete",
  "editor.noteHint":
    "Aparece embaralhado 24 h antes da faixa e se organiza até a hora em que ela chega.",
  "editor.editLinkWarning":
    "Guarde o link de edição. Sem conta, ele é a única forma de alterar esta playlist. Não compartilhe com quem vai ouvir.",
  "ics.summary": "Sereno · faixa {n} de “{title}”",
  "ics.description": "Uma nova música chegou.",
  "push.title": "Uma nova música chegou",
  "push.body": "Faixa {n} de “{title}”",
} as const;

export type MessageKey = keyof typeof messages;
/** Forma de todo dicionário: as mesmas chaves, qualquer texto. */
export type Dictionary = Record<MessageKey, string>;
