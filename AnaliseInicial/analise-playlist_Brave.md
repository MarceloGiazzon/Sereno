# Sobre a ideia
A mecânica de uma faixa por dia com contagem regressiva é forte — cria escassez e ritual, parecido com o formato "drop" que artistas usam. O comentário embaralhado que se revela ao longo de 24h é um diferencial visual bom. O principal risco é retenção: se o ouvinte precisa voltar ao site todo dia, a fricção de abrir um app/site vs. simplesmente ouvir no Spotify pode pesar. Funciona melhor se a playlist tiver um tema ou narrativa que justifique a espera.

Arquitetura sugerida
Camada	Opção
Frontend	PWA mobile-first (Next.js ou Vite + React)
Backend	Supabase (auth + DB + storage) ou Firebase
Banco	Postgres (Supabase) ou Firestore
Áudio	MP3 hospedado no seu servidor (ver abaixo)
Deploy	Vercel / Netlify (PWA + Service Worker)


pwa playlist sharing app github

View all
O ponto crítico: áudio com tela bloqueada
Essa é a parte mais difícil e onde a ideia mais sofre. A realidade:

YouTube embed e Spotify embed NÃO funcionam com tela bloqueada. O iframe é suspenso pelo SO.
Web Audio API também é suspenso em background (especialmente iOS). 
O caminho que funciona é: elemento nativo <audio> + Media Session API + arquivos MP3 hospedados por você.
// 1. Elemento de áudio nativo (não Web Audio)
const audio = new Audio('/tracks/faixa-01.mp3');
audio.play();

// 2. Media Session API → controles na tela de bloqueio
if ('mediaSession' in navigator) {
  navigator.mediaSession.metadata = new MediaMetadata({
    title: 'Nome da Faixa',
    artist: 'Artista',
    artwork: [{ src: '/cover-512.png', sizes: '512x512' }]
  });
  navigator.mediaSession.setActionHandler('play', () => audio.play());
  navigator.mediaSession.setActionHandler('pause', () => audio.pause());
}

// 3. iOS: garante que o SO não silencia (Safari 16.4+)
if (navigator.audioSession) {
  navigator.audioSession.type = 'playback';
}

Limitações honestas:

Android: o usuário precisa colocar o browser em "Uso de bateria: Sem restrições" (Config → Apps → Browser → Bateria → Sem restrições). Sem isso, o SO mata a aba.
iOS: funciona melhor com PWA instalada na home. No Safari puro, pode cortar após ~25s em background dependendo da versão.
PWA instalada (Add to Home Screen) melhora bastante, mas não resolve 100%. 
Conclusão prática: hospede os MP3 no seu backend (Supabase Storage, Cloudflare R2, etc.) e use <audio> + Media Session. Não use embed do YouTube/Spotify para o player principal — use links externos como "ouça também no Spotify/YouTube".


web audio api implementation tutorial

View all
Comentário embaralhado (24h)
Lógica:

Ao criar a playlist, o criador escreve o comentário de cada faixa.
O backend armazena: release_date (data/hora de liberação) + comment.
No frontend, 24h antes da liberação, o comentário aparece com palavras embaralhadas.
Um requestAnimationFrame ou setInterval lento (ex: 1 palavra a cada X segundos, calculado para que a última palavra encaixe exatamente na hora da liberação) reposiciona as palavras.
// Pseudocódigo da animação
const words = comment.split(' ');
const shuffled = shuffle(words);
const totalMs = releaseDate - now; // ex: 24h em ms
const interval = totalMs / words.length;

let i = 0;
const timer = setInterval(() => {
  // Move a próxima palavra para a posição correta
  const correctWord = words[i];
  // Encontra o índice de correctWord em shuffled e anima para posição i
  animateWordToPosition(i, correctWord);
  i++;
  if (i >= words.length) clearInterval(timer);
}, interval);

Use CSS transition: transform 0.8s ease em cada <span> de palavra para a animação ser suave.

Letra e cifras
Letra: campo de texto no banco. Para timing (karaoke-style), use formato LRC (timestamps por linha) e sincronize com audio.currentTime.
Cifras: futuramente, armazene em Markdown com tags [G] [Am] e renderize com um parser simples.
Tradução: campo extra lyrics_translation + campo translation_language.
Stack mínima para começar
Next.js (PWA) + Supabase (Postgres + Auth + Storage)
├── /api/tracks/[id]      → devolve { audio_url, comment, release_date, lyrics }
├── /api/playlists/[slug] → devolve { tracks: [...] }
└── public/sw.js          → Service Worker (PWA + offline)

Resumo do que é viável vs. difícil
Funcionalidade	Viabilidade
1 faixa/dia + contagem regressiva	✅ Fácil
Comentário embaralhado 24h	✅ Fácil (CSS/JS)
Letra + tradução	✅ Fácil
Player com tela desbloqueada	✅ Fácil
Player com tela bloqueada (Android)	⚠️ Funciona, mas exige config do usuário
Player com tela bloqueada (iOS)	⚠️ Funciona melhor em PWA instalada; Safari puro é instável
Cifras sincronizadas	⚠️ Médio (precisa de timing preciso)

A ideia é vável. O maior esforço vai estar em testar o playback em background em vários dispositivos e em convencer o usuário a instalar a PWA (ou aceitar a limitação do browser). Comece com o MVP: 1 playlist, 5 faixas, player com <audio> + Media Session, e o comentário embaralhado. Aí itera.


Copy


Produza um arquivo md com sua analise


Formatando análise em arquivo Markdown
# Análise: Site de Playlist com Liberação Diária de Faixas

## 1. Visão Geral

**Conceito:** Site mobile-first onde playlists liberam **uma faixa por dia**, criando escassez e ritual. O criador escreve um comentário por faixa que aparece embaralhado 24h antes da liberação e se reorganiza gradualmente até a faixa ser liberada.

**Pontos fortes:**
- Mecânica de "drop" diário cria antecipação
- Comentário embaralhado é diferencial visual único
- Letra + tradução adiciona valor educativo

**Risco principal:** Retenção. A fricção de "voltar ao site todo dia" vs. simplesmente ouvir no Spotify pode pesar. Funciona melhor com tema/narrativa que justifique a espera.

---

## 2. Arquitetura Sugerida

| Camada | Opção |
|--------|-------|
| Frontend | **PWA** mobile-first (Next.js ou Vite + React) |
| Backend | Supabase (auth + DB + storage) ou Firebase |
| Banco | Postgres (Supabase) ou Firestore |
| Áudio | MP3 hospedado no servidor próprio |
| Deploy | Vercel / Netlify (PWA + Service Worker) |

---

## 3. Ponto Crítico: Áudio com Tela Bloqueada

### O problema

- **YouTube embed e Spotify embed NÃO funcionam com tela bloqueada** (iframe suspenso pelo SO)
- **Web Audio API** também é suspenso em background (especialmente iOS)

### Solução viável

Elemento nativo `<audio>` + **Media Session API** + arquivos MP3 hospedados:

```js
// 1. Elemento de áudio nativo (não Web Audio)
const audio = new Audio('/tracks/faixa-01.mp3');
audio.play();

// 2. Media Session API → controles na tela de bloqueio
if ('mediaSession' in navigator) {
  navigator.mediaSession.metadata = new MediaMetadata({
    title: 'Nome da Faixa',
    artist: 'Artista',
    artwork: [{ src: '/cover-512.png', sizes: '512x512' }]
  });
  navigator.mediaSession.setActionHandler('play', () => audio.play());
  navigator.mediaSession.setActionHandler('pause', () => audio.pause());
}

// 3. iOS: garante que o SO não silencia (Safari 16.4+)
if (navigator.audioSession) {
  navigator.audioSession.type = 'playback';
}

Limitações por plataforma
Plataforma	Situação
Android	Funciona, mas exige: Config → Apps → Browser → Bateria → "Sem restrições"
iOS (Safari puro)	Instável, pode cortar após ~25s em background
iOS (PWA instalada)	Funciona bem; melhor experiência

Recomendação
Hospede MP3 no backend (Supabase Storage, Cloudflare R2, etc.)
Use <audio> + Media Session como player principal
Links externos (Spotify/YouTube) como "ouça também em..."
Incentive instalação da PWA (Add to Home Screen)
4. Comentário Embaralhado (24h)
Fluxo
Criador escreve comentário de cada faixa ao montar a playlist
Backend armazena: release_date + comment
24h antes da liberação → comentário aparece com palavras embaralhadas
Animação lenta reposiciona palavras até a liberação exata
Implementação
// Pseudocódigo da animação
const words = comment.split(' ');
const shuffled = shuffle(words);
const totalMs = releaseDate - now; // ex: 24h em ms
const interval = totalMs / words.length;

let i = 0;
const timer = setInterval(() => {
  const correctWord = words[i];
  animateWordToPosition(i, correctWord); // CSS transition: transform 0.8s ease
  i++;
  if (i >= words.length) clearInterval(timer);
}, interval);

Cada palavra é um <span> com transition: transform 0.8s ease para suavidade.

5. Letra e Cifras
Recurso	Abordagem
Letra (original)	Campo de texto no banco
Letra (tradução)	Campo lyrics_translation + translation_language
Timing karaoke	Formato LRC (timestamps por linha) + sync com audio.currentTime
Cifras (futuro)	Markdown com tags [G] [Am] + parser simples

6. Stack Mínima (MVP)
Next.js (PWA) + Supabase (Postgres + Auth + Storage)
├── /api/tracks/[id]      → { audio_url, comment, release_date, lyrics }
├── /api/playlists/[slug] → { tracks: [...] }
└── public/sw.js          → Service Worker (PWA + offline)

MVP sugerido: 1 playlist, 5 faixas, player com <audio> + Media Session, comentário embaralhado.

7. Matriz de Viabilidade
Funcionalidade	Viabilidade
1 faixa/dia + contagem regressiva	✅ Fácil
Comentário embaralhado 24h	✅ Fácil (CSS/JS)
Letra + tradução	✅ Fácil
Player com tela desbloqueada	✅ Fácil
Player com tela bloqueada (Android)	⚠️ Funciona, exige config do usuário
Player com tela bloqueada (iOS)	⚠️ PWA instalada = OK; Safari puro = instável
Cifras sincronizadas	⚠️ Médio (timing preciso)

8. Conclusão
A ideia é viável. O maior esforço está em:

Testar playback em background em vários dispositivos
Convencer o usuário a instalar a PWA (ou aceitar limitações do browser)
Garantir que a experiência de "voltar todo dia" seja recompensadora o suficiente
Próximo passo: prototipar o MVP com 1 playlist de 5 faixas e validar a retenção antes de investir em cifras e tradutores.



Copy


Elaborate


Researched Media Session API and PWA audio constraints
# Análise Técnica: Site de Playlist com Liberação Diária de Faixas

> Documento de análise e plano de implementação.
> Última atualização: 28 de outubro de 2026.

---

## 1. Visão Geral

### Conceito

Site **mobile-first** (PWA) onde playlists liberam **uma faixa por dia**, criando escassez e ritual. O criador da playlist escreve um comentário por faixa que aparece **embaralhado 24h antes** da liberação e se reorganiza gradualmente até o momento exato em que a faixa é liberada.

### Proposta de Valor

| Para o Criador | Para o Ouvinte |
|---|---|
| Narra a playlist com contexto diário | Experiência de "drop" diário (como lançamento de álbum) |
| Comentário vira parte da experiência | Antecipação + recompensa ao voltar |
| Letra + tradução adiciona valor educativo | Conteúdo rico, não só áudio |

### Pontos Fortes

- **Escassez programada** → retenção diária
- **Comentário embaralhado** → diferencial visual único, virality potencial
- **Letra + tradução** → valor educativo e de estudo
- **Mobile-first PWA** → sem fricção de instalação de app

### Riscos Principais

| Risco | Severidade | Mitigação |
|---|---|---|
| Retenção (voltar todo dia vs. Spotify) | Alta | Tema/narrativa forte; notificação push na liberação |
| Áudio com tela bloqueada (iOS) | Alta | Ver §5 — é o maior desafio técnico |
| Direitos autorais ao hospedar MP3 | Média-Alta | Ver §9 — opções legais |
| Fricção de instalação PWA no iOS | Média | Onboarding claro; fallback para Safari |

---

## 2. Arquitetura

### Visão Geral

┌─────────────────────────────────────────────────────────────────┐
│ CLIENTE (PWA) │
│ Next.js + React + Service Worker + Media Session API │
└──────────────────────────────┬──────────────────────────────────┘
│ HTTPS
┌──────────────────────────────▼──────────────────────────────────┐
│ BACKEND (Supabase) │
│ ┌──────────┐ ┌──────────────┐ ┌─────────────┐ ┌────────┐ │
│ │ Auth │ │ Postgres │ │ Storage │ │ Edge │ │
│ │ (OAuth + │ │ (playlists, │ │ (MP3s, │ │ Func- │ │
│ │ Email) │ │ tracks) │ │ covers) │ │ tions │ │
│ └──────────┘ └──────────────┘ └─────────────┘ └────────┘ │
└─────────────────────────────────────────────────────────────────┘
│
┌──────────────────────────────▼──────────────────────────────────┐
│ CDN / STORAGE (Cloudflare R2) │
│ Arquivos MP3 + imagens (baixo custo) │
└─────────────────────────────────────────────────────────────────┘


### Escolhas e Justificativas

| Decisão | Escolha | Por quê |
|---|---|---|
| Framework | **Next.js 15** (App Router) | SSR para SEO das playlists, RSC para performance, ecossistema PWA maduro |
| Estilo | **Tailwind CSS** | Mobile-first, dark mode, utility-first = rápido |
| Backend | **Supabase** | Auth + Postgres + Storage + Edge Functions em um só lugar; RLS (Row Level Security) para proteger dados |
| Áudio | **Cloudflare R2** (ou Supabase Storage) | R2: egress gratuito (importante para streaming de MP3), S3-compatible, barato |
| Deploy | **Vercel** | Zero-config com Next.js, edge functions, global CDN |
| PWA | **@serwist/next** (sucessor do next-pwa) | next-pwa está descontinuado; Serwist é mantido e tem melhor suporte a Next.js App Router |
| Animações | **GSAP** (ScrambleTextPlugin) | Plugin pronto para efeito de scramble; ou implementação customizada (ver §6) |
| Banco | **Postgres** (via Supabase) | Relacional faz sentido: playlists → tracks → lyrics |

### Estrutura de Pastas

project/
├── app/
│ ├── (public)/
│ │ ├── page.tsx # Home: lista de playlists
│ │ ├── playlists/[slug]/
│ │ │ ├── page.tsx # Página da playlist (lista de faixas)
│ │ │ └── [trackId]/
│ │ │ └── page.tsx # Player da faixa do dia
│ ├── (auth)/
│ │ ├── login/page.tsx
│ │ └── dashboard/
│ │ ├── page.tsx # Minhas playlists
│ │ └── create/page.tsx # Criar playlist
│ ├── api/
│ │ ├── tracks/[id]/route.ts # GET: dados da faixa
│ │ ├── playlists/[slug]/route.ts
│ │ └── auth/callback/route.ts
│ ├── layout.tsx
│ └── manifest.ts # PWA manifest (Next.js App Router)
├── components/
│ ├── player/
│ │ ├── AudioPlayer.tsx # + Media Session
│ │ ├── LockScreenControls.tsx # Configuração da Media Session
│ │ └── PlayerUI.tsx # UI do player (progresso, etc.)
│ ├── comment/
│ │ ├── ScrambleComment.tsx # Comentário embaralhado
│ │ └── WordSpan.tsx # Palavra individual animável
│ ├── lyrics/
│ │ ├── LyricsDisplay.tsx # Letra com timing (LRC)
│ │ ├── LyricsTranslation.tsx # Tradução
│ │ └── ChordsDisplay.tsx # Cifras (futuro)
│ ├── playlist/
│ │ ├── TrackCard.tsx # Card da faixa (bloqueada/liberada)
│ │ └── CountdownTimer.tsx # Contagem regressiva
│ └── ui/ # Componentes base (botões, etc.)
├── lib/
│ ├── supabase/
│ │ ├── client.ts # Supabase browser client
│ │ ├── server.ts # Supabase server client
│ │ └── middleware.ts # Auth middleware
│ ├── audio/
│ │ └── mediaSession.ts # Lógica da Media Session API
│ └── utils/
│ ├── shuffle.ts # Funções de embaralhamento
│ └── lrc.ts # Parser de formato LRC
├── public/
│ ├── icons/ # Ícones PWA (192, 512, maskable)
│ └── sw.js # Service Worker (gerado pelo Serwist)
├── supabase/
│ ├── migrations/ # SQL migrations
│ └── seed.sql
├── next.config.ts
├── tailwind.config.ts
└── package.json


---

## 3. Banco de Dados (Schema)

### Diagrama

users
├── id (uuid, pk)
├── email
├── password_hash
├── display_name
├── avatar_url
└── created_at

playlists
├── id (uuid, pk)
├── owner_id (uuid, fk → users.id)
├── slug (text, unique)
├── title
├── description
├── cover_url
├── theme (text) # "narrativa" da playlist
├── is_public (boolean)
├── daily_offset (int) # hora do dia (0-23) em que a faixa libera
├── start_date (date) # data da 1ª faixa
└── created_at

tracks
├── id (uuid, pk)
├── playlist_id (uuid, fk → playlists.id)
├── position (int) # ordem na playlist
├── title
├── artist
├── album (nullable)
├── audio_url (text) # URL do MP3 no R2/Storage
├── cover_url (text) # artwork 512x512
├── duration (int) # segundos
├── release_date (timestamptz) # quando libera (calculado)
├── comment (text) # comentário do criador
├── comment_reveal_start (timestamptz) # = release_date - 24h
├── external_urls (jsonb) # { spotify: "...", youtube: "..." }
└── created_at

lyrics
├── id (uuid, pk)
├── track_id (uuid, fk → tracks.id)
├── language (text) # "original", "pt-BR", "en", etc.
├── content (text) # letra em texto puro
├── lrc_content (text) # letra em formato LRC (com timestamps)
├── is_translation (boolean)
└── created_at

chords (futuro)
├── id (uuid, pk)
├── track_id (uuid, fk → tracks.id)
├── content (text) # cifras em markdown com [G] [Am] etc.
├── tuning (text, nullable) # "Standard", "Drop D", etc.
└── created_at

subscriptions (ouvintes que seguem uma playlist)
├── id (uuid, pk)
├── user_id (uuid, fk → users.id)
├── playlist_id (uuid, fk → playlists.id)
└── created_at


### Migrations (SQL)

```sql
-- playlists
create table playlists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users(id),
  slug text unique not null,
  title text not null,
  description text,
  cover_url text,
  theme text,
  is_public boolean default false,
  daily_offset int default 0,
  start_date date not null,
  created_at timestamptz default now()
);

-- tracks
create table tracks (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null references playlists(id) on delete cascade,
  position int not null,
  title text not null,
  artist text not null,
  album text,
  audio_url text not null,
  cover_url text,
  duration int,
  release_date timestamptz not null,
  comment text,
  comment_reveal_start timestamptz not null,
  external_urls jsonb default '{}',
  created_at timestamptz default now(),
  unique(playlist_id, position)
);

-- lyrics
create table lyrics (
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references tracks(id) on delete cascade,
  language text not null,
  content text not null,
  lrc_content text,
  is_translation boolean default false,
  created_at timestamptz default now(),
  unique(track_id, language)
);

-- subscriptions
create table subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  playlist_id uuid not null references playlists(id),
  created_at timestamptz default now(),
  unique(user_id, playlist_id)
);

-- RLS (Row Level Security)
alter table playlists enable row level security;
alter table tracks enable row level security;
alter table lyrics enable row level security;

-- Playlists públicas são visíveis para todos
create policy "public_playlists" on playlists
  for select using (is_public = true or owner_id = auth.uid());

-- Tracks de playlists públicas são visíveis (mas áudio só após release_date)
create policy "public_tracks" on tracks
  for select using (
    exists (
      select 1 from playlists p
      where p.id = tracks.playlist_id
      and (p.is_public = true or p.owner_id = auth.uid())
    )
  );

Lógica de release_date
-- Ao criar uma playlist com N tracks, start_date e daily_offset:
-- track.position = 1 → release_date = start_date + daily_offset hours
-- track.position = 2 → release_date = start_date + 1 day + daily_offset hours
-- ...
-- comment_reveal_start = release_date - interval '24 hours'

4. API Design
Endpoints
Método	Rota	Auth	Descrição
GET	/api/playlists	Não	Lista playlists públicas
GET	/api/playlists/[slug]	Não	Dados da playlist + tracks (com status: locked/released)
GET	/api/tracks/[id]	Não	Faixa individual (audio_url só se now >= release_date)
POST	/api/playlists	Sim	Criar playlist
POST	/api/playlists/[id]/tracks	Sim	Adicionar faixa (upload MP3 + metadata)
PUT	/api/tracks/[id]	Sim	Editar faixa (comentário, letra, etc.)
POST	/api/playlists/[id]/subscribe	Sim	Assinar playlist

Resposta: GET /api/tracks/[id]
{
  "id": "uuid",
  "title": "Bohemian Rhapsody",
  "artist": "Queen",
  "album": "A Night at the Opera",
  "duration": 354,
  "cover_url": "https://r2.example.com/covers/queen-br-512.png",
  "release_date": "2026-11-01T12:00:00Z",
  "comment_reveal_start": "2026-10-31T12:00:00Z",
  "comment": "Esta faixa é sobre o caos e a beleza de não ter controle...",
  "audio_url": "https://r2.example.com/tracks/queen-br.mp3",
  "lyrics": [
    {
      "language": "en",
      "is_translation": false,
      "content": "Is this the real life? Is this just fantasy?...",
      "lrc_content": "[00:00.00]Is this the real life?\n[00:03.20]Is this just fantasy?..."
    },
    {
      "language": "pt-BR",
      "is_translation": true,
      "content": "Isto é a vida real? Isto é apenas fantasia?...",
      "lrc_content": null
    }
  ],
  "external_urls": {
    "spotify": "https://open.spotify.com/track/...",
    "youtube": "https://youtube.com/watch?v=..."
  },
  "status": "released"  // "locked" | "revealing" | "released"
}

Segurança: O audio_url não é retornado enquanto now < release_date. O campo status é calculado no backend:

locked: now < comment_reveal_start
revealing: comment_reveal_start <= now < release_date
released: now >= release_date
Edge Function: Notificação de Liberação
// supabase/functions/notify-release/index.ts
// Trigger: cron diário (Supabase Edge Function + cron)
// Para cada track que libera hoje, envia push notification
// para todos os assinantes da playlist.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async () => {
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_KEY')!);

  const now = new Date();
  const startOfDay = new Date(now.setHours(0, 0, 0, 0));
  const endOfDay = new Date(now.setHours(23, 59, 59, 999));

  // Tracks que liberam hoje
  const { data: releasingTracks } = await supabase
    .from('tracks')
    .select('id, title, artist, playlist_id, playlist(slug, title)')
    .gte('release_date', startOfDay.toISOString())
    .lte('release_date', endOfDay.toISOString());

  for (const track of releasingTracks ?? []) {
    const { data: subscribers } = await supabase
      .from('subscriptions')
      .select('user_id')
      .eq('playlist_id', track.playlist_id);

    for (const sub of subscribers ?? []) {
      await supabase.from('notifications').insert({
        user_id: sub.user_id,
        title: `🎵 Nova faixa: ${track.title}`,
        body: `${track.artist} — ouça agora!`,
        data: { trackId: track.id, playlistSlug: track.playlist.slug },
      });
    }
  }

  return new Response(JSON.stringify({ sent: true }), { status: 200 });
});

5. Player de Áudio (Ponto Crítico)
O Problema
Esta é a parte mais difícil da implementação. O objetivo é que o áudio continue tocando com a tela bloqueada, com controles visíveis na tela de bloqueio.

Por que YouTube/Spotify Embed NÃO Funciona
Abordagem	Tela Desbloqueada	Tela Bloqueada
<iframe> YouTube	✅	❌ SO suspende o iframe
<iframe> Spotify	✅	❌ SO suspende o iframe
Web Audio API (AudioContext)	✅	❌ Suspenso em background (iOS)
<audio> nativo + Media Session	✅	⚠️ Funciona com condições

Solução: <audio> + Media Session API
// components/player/AudioPlayer.tsx
'use client';

import { useEffect, useRef, useState } from 'react'; 

interface AudioPlayerProps {
  src: string;
  title: string;
  artist: string;
  artwork: string;
  onEnded?: () => void;
}

export function AudioPlayer({ src, title, artist, artwork, onEnded }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    // --- Media Session API ---
    if ('mediaSession' in navigator) {
      // Metadados → aparecem na tela de bloqueio / notification
      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist,
        album: 'Playlist Diária',
        artwork: [
          { src: artwork, sizes: '512x512', type: 'image/png' },
        ],
      });

      // Controles na tela de bloqueio
      navigator.mediaSession.setActionHandler('play', () => {
        audio.play();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        audio.pause();
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (details.seekTime !== undefined) {
          audio.currentTime = details.seekTime;
        }
      });
      navigator.mediaSession.setActionHandler('seekbackward', () => {
        audio.currentTime = Math.max(0, audio.currentTime - 15);
      });
      navigator.mediaSession.setActionHandler('seekforward', () => {
        audio.currentTime = Math.min(duration, audio.currentTime + 15);
      });
    }

    // --- iOS: tipo de sessão de áudio ---
    // Sem isso, o silent switch silencia o player
    if (navigator.audioSession) {
      (navigator as any).audioSession.type = 'playback';
    }

    // --- Event listeners ---
    const onTimeUpdate = () => setCurrentTime(audio.currentTime);
    const onLoadedMetadata = () => {
      setDuration(audio.duration);
      // Atualiza posição na Media Session (para seek na tela de bloqueio)
      if ('mediaSession' in navigator) {
        navigator.mediaSession.setPositionState({
          duration: audio.duration,
          playbackRate: audio.playbackRate,
          position: Math.min(audio.currentTime, audio.duration),
        });
      }
    };
    const onEnded = () => {
      setIsPlaying(false);
      onEnded?.();
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('ended', onEnded);
    };
  }, [src, title, artist, artwork, duration, onEnded]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'paused';
      }
    } else {
      await audio.play();
      setIsPlaying(true);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'playing';
      }
    }
  };

  const seek = (time: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = time;
    if ('mediaSession' in navigator) {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: audio.playbackRate,
        position: time,
      });
    }
  };

  return (
    <div className="player-container">
      <audio ref={audioRef} src={src} preload="auto" />
      {/* UI: artwork, título, barra de progresso, botão play/pause */}
      <button onClick={togglePlay} className="play-btn">
        {isPlaying ? '⏸' : '▶'}
      </button>
      <input
        type="range"
        min={0}
        max={duration || 0}
        value={currentTime}
        onChange={(e) => seek(Number(e.target.value))}
        className="progress-bar"
      />
      <span>{formatTime(currentTime)} / {formatTime(duration)}</span>
    </div>
  );
}

function formatTime(s: number) {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

Status por Plataforma (2026)
Plataforma	<audio> + Media Session	Condições
Android (Chrome)	✅ Funciona	Config → Apps → Chrome → Bateria → "Sem restrições". Sem isso, o SO mata a aba.
Android (PWA instalada)	✅ Funciona melhor	PWA instalada tem tratamento mais favorável de background
iOS Safari (aba)	⚠️ Funciona	Áudio continua com tela bloqueada, mas pode cortar após ~30s se o SO decidir
iOS PWA (standalone)	⚠️ Instável	WebKit bug #198277 (marcado como fix em 2022, mas relatórios persistem).  iOS 26 trouxe regressões reportadas pela comunidade.
iOS Safari (workaround)	⚠️	Usar "display": "minimal-ui" no manifest → abre como aba Safari (não standalone) → áudio funciona melhor

Workaround iOS: minimal-ui
// app/manifest.ts
import { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  const isIOS = /* detect via UA ou Accept header */;

  return {
    name: 'Playlist Diária',
    short_name: 'Playlist',
    description: 'Uma faixa por dia, com contexto.',
    // iOS: minimal-ui abre como aba Safari → background audio funciona melhor
    display: isIOS ? 'minimal-ui' : 'standalone',
    start_url: '/',
    theme_color: '#0f0f0f',
    background_color: '#000000',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

Nota: minimal-ui não é suportado como PWA standalone no iOS — ele abre a URL como uma aba Safari normal. Isso significa que o usuário perde a "experiência de app", mas ganha background audio funcional.  É um trade-off:

Android: standalone (experiência de app)
iOS: minimal-ui (funcionalidade > estética)
Estratégia de Áudio — Resumo
┌─────────────────────────────────────────────────────────────┐
│                    ESTRATÉGIA DE ÁUDIO                       │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  1. Player principal: <audio> nativo + Media Session API   │
│     → Funciona em todas as plataformas (com ressalvas iOS) │
│                                                             │
│  2. Arquivos MP3 hospedados no Cloudflare R2               │
│     → Egress gratuito, CDN global, S3-compatible           │
│     → Formato: MP3 128-192 kbps (bom equilíbrio)           │
│                                                             │
│  3. Links externos como complemento:                        │
│     → "Ouvir no Spotify" / "Assistir no YouTube"           │
│     → Para quem quer a experiência "oficial"                │
│                                                             │
│  4. iOS: manifest com display: "minimal-ui"                │
│     → Abre como aba Safari → background audio OK           │
│                                                             │
│  5. Android: onboarding para "Bateria: Sem restrições"     │
│     → Modal de primeira vez explicando o passo              │
│                                                             │
└─────────────────────────────────────────────────────────────┘

6. Comentário Embaralhado (24h)
Conceito
T-24h: Comentário aparece com palavras embaralhadas
T-24h → T-0: Palavras vão se reposicionando gradualmente
T-0: Comentário 100% legível + faixa liberada 
Implementação
// components/comment/ScrambleComment.tsx
'use client';

import { useEffect, useRef, useState } from 'react';

interface ScrambleCommentProps {
  comment: string;
  revealStart: Date;   // T-24h
  releaseDate: Date;   // T-0
}

export function ScrambleComment({ comment, revealStart, releaseDate }: ScrambleCommentProps) {
  const [words, setWords] = useState<string[]>([]);
  const [resolved, setResolved] = useState<number[]>([]); // índices já na posição correta
  const containerRef = useRef<HTMLDivElement>(null);

  const originalWords = comment.split(' ');
  const totalMs = releaseDate.getTime() - revealStart.getTime();
  const intervalMs = totalMs / originalWords.length;

  useEffect(() => {
    const now = new Date();

    // Antes de T-24h: não mostra nada
    if (now < revealStart) return;

    // Depois de T-0: mostra tudo
    if (now >= releaseDate) {
      setWords(originalWords);
      setResolved(originalWords.map((_, i) => i));
      return;
    }

    // Entre T-24h e T-0: embaralha e vai resolvendo
    const shuffled = shuffleArray([...originalWords]);
    setWords(shuffled);

    // Calcula quantas palavras já deveriam estar resolvidas
    const elapsed = now.getTime() - revealStart.getTime();
    const resolvedCount = Math.min(
      Math.floor(elapsed / intervalMs),
      originalWords.length
    );
    setResolved(Array.from({ length: resolvedCount }, (_, i) => i));

    // Timer: resolve a próxima palavra a cada intervalMs
    const timer = setInterval(() => {
      const currentNow = new Date();
      const currentElapsed = currentNow.getTime() - revealStart.getTime();
      const currentResolved = Math.min(
        Math.floor(currentElapsed / intervalMs),
        originalWords.length
      );

      setResolved(Array.from({ length: currentResolved }, (_, i) => i));

      if (currentResolved >= originalWords.length) {
        clearInterval(timer);
      }
    }, intervalMs);

    return () => clearInterval(timer);
  }, [comment, revealStart, releaseDate]);

  // Renderiza palavras: resolvidas em posição correta, embaralhadas nas outras
  const displayWords = words.map((word, i) => ({
    text: resolved.includes(i) ? originalWords[i] : word,
    isResolved: resolved.includes(i),
  }));

  return (
    <div ref={containerRef} className="scramble-comment">
      {displayWords.map((w, i) => (
        <span
          key={i}
          className={`word ${w.isResolved ? 'word-resolved' : 'word-scrambled'}`}
          style={{
            transition: 'transform 0.8s ease, opacity 0.8s ease, color 0.8s ease',
          }}
        >
          {w.text}
        </span>
      ))}
    </div>
  );
}

// Fisher-Yates shuffle
function shuffleArray<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/* styles.css */
.scramble-comment {
  font-size: 1.1rem;
  line-height: 1.8;
  display: flex;
  flex-wrap: wrap;
  gap: 0.3em;
}

.word {
  display: inline-block;
  transition: transform 0.8s ease, opacity 0.8s ease, color 0.8s ease;
}

.word-scrambled {
  color: #555;
  opacity: 0.6;
  transform: translateY(2px) rotate(1deg);
}

.word-resolved {
  color: #fff;
  opacity: 1;
  transform: translateY(0) rotate(0deg);
}

Alternativa: GSAP ScrambleTextPlugin
Se preferir o efeito de "caracteres aleatórios" (em vez de palavras embaralhadas):

import gsap from 'gsap';
import { ScrambleTextPlugin } from 'gsap/ScrambleTextPlugin';

gsap.registerPlugin(ScrambleTextPlugin);

// Duração = 24h (em segundos)
const duration = (releaseDate - revealStart) / 1000;

gsap.to(element, {
  scrambleText: {
    text: comment,
    delimiter: ' ',  // revela palavra a palavra (não caractere a caractere)
  },
  duration: duration,
  ease: 'none',      // linear: velocidade constante
});

Nota: GSAP ScrambleText com delimiter: ' ' revela palavra a palavra, o que é mais legível que caractere a caractere para um texto longo. A duração de 24h é longa, mas o efeito é sutil — o usuário percebe a mudança gradual ao longo do dia.

Persistência do Estado
Problema: se o usuário recarrega a página, o embaralhamento precisa ser determinístico (mesmo shuffle toda vez).

// Seed determinístico baseado no ID da track
function seededShuffle<T>(arr: T[], seed: number): T[] {
  const a = [...arr];
  let s = seed;
  const random = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// seed = hash(trackId)
const seed = simpleHash(trackId);
const shuffled = seededShuffle(words, seed);

7. Letra e Cifras
Formato LRC (LyricRip)
[00:00.00]Is this the real life?
[00:03.20]Is this just fantasy?
[00:06.40]Caught in a landslide
[00:09.60]No escape from reality
[00:12.80]Open your eyes
[00:16.00]Look up to the skies and see

Parser LRC
// lib/utils/lrc.ts
export interface LrcLine {
  time: number;  // segundos
  text: string;
}

export function parseLRC(lrc: string): LrcLine[] {
  const lines = lrc.split('\n');
  const result: LrcLine[] = [];
  const regex = /\[(\d{2}):(\d{2})[.:](\d{2,3})\](.*)/;

  for (const line of lines) {
    const match = line.match(regex);
    if (match) {
      const [, min, sec, ms, text] = match;
      const time = parseInt(min) * 60 + parseInt(sec) + parseInt(ms) / (ms.length === 2 ? 100 : 1000);
      if (text.trim()) {
        result.push({ time, text: text.trim() });
      }
    }
  }

  return result.sort((a, b) => a.time - b.time);
}

Componente de Letra com Timing
// components/lyrics/LyricsDisplay.tsx
'use client';

import { useEffect, useState } from 'react';
import { parseLRC, LrcLine } from '@/lib/utils/lrc';

interface LyricsDisplayProps {
  lrcContent: string;
  currentTime: number; // vem do audio element
}

export function LyricsDisplay({ lrcContent, currentTime }: LyricsDisplayProps) {
  const [lines] = useState<LrcLine[]>(() => parseLRC(lrcContent));
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const idx = lines.findIndex((l, i) => {
      const next = lines[i + 1];
      return currentTime >= l.time && (next ? currentTime < next.time : true);
    });
    if (idx !== -1) setActiveIndex(idx);
  }, [currentTime, lines]);

  return (
    <div className="lyrics-container">
      {lines.map((line, i) => (
        <p
          key={i}
          className={`lyric-line ${i === activeIndex ? 'lyric-active' : ''} ${i < activeIndex ? 'lyric-past' : ''}`}
        >
          {line.text}
        </p>
      ))}
    </div>
  );
}

.lyrics-container {
  max-height: 60vh;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

.lyric-line {
  padding: 0.4em 0;
  color: #666;
  transition: color 0.3s, transform 0.3s;
  font-size: 1rem;
}

.lyric-active {
  color: #fff;
  font-size: 1.15rem;
  transform: scale(1.02);
}

.lyric-past {
  color: #444;
}

Cifras (Futuro)
Formato: Markdown com tags de acordes [G] [Am] [C#m7]

[Intro: G - D - Em - C]

[G]Baba oylem [D]baba oylem
[Em]Baba oylem [C]baba oylem

Parser simples:

function parseChords(content: string) {
  const chordRegex = /\[([A-G](?:#|b)?(?:m|maj|dim|aug|sus\d|add\d|7|9|11|13)*)\]/g;
  // Retorna array de { position, chord } para overlay no texto
}

8. PWA: Service Worker e Offline
Configuração Serwist (sucessor do next-pwa)
// next.config.ts
import type { NextConfig } from 'next';
import withSerwistInit from '@serwist/next';

const serwist = withSerwistInit({
  swSrc: 'public/sw.ts',
  swDest: 'public/sw.js',
  disable: process.env.NODE_ENV === 'development',
  cacheOnFrontEndNav: true,
});

const nextConfig: NextConfig = {
  reactStrictMode: true,
};

export default serwist(nextConfig);

// public/sw.ts
import { defaultCache } from '@serwist/next/precaching';
import { Serwist } from 'serwist';
import { NetworkFirst, CacheFirst, StaleWhileRevalidate } from 'serwist/strategies';

declare const self: ServiceWorkerGlobalScope & {
  waitUntil: (fn: Promise<void>) => void;
};

const serwist = new Serwist({
  precacheEntries: defaultCache,
  navigateFallback: '/~offline',
  navigateFallbackDenylist: [/^\/api\//],
  runtimeCaching: [
    // Áudio: CacheFirst (não faz sentido revalidar MP3)
    {
      urlPattern: ({ request }) => request.destination === 'audio',
      handler: new CacheFirst({
        cacheName: 'audio-cache',
        expiration: { maxEntries: 50, maxAgeSeconds: 30 * 24 * 60 * 60 },
      }),
    },
    // Imagens: StaleWhileRevalidate
    {
      urlPattern: ({ request }) => request.destination === 'image',
      handler: new StaleWhileRevalidate({
        cacheName: 'image-cache',
      }),
    },
    // API: NetworkFirst
    {
      urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
      handler: new NetworkFirst({
        cacheName: 'api-cache',
        networkTimeoutSeconds: 5,
      }),
    },
  ],
});

serwist.addEventListener('fetch', (event) => {
  serwist.fetchDidMutate?.(event);
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    serwist.skipWaiting();
  }
});

Offline
Páginas: precacheadas pelo Serwist
Áudio: CacheFirst → uma vez baixado, disponível offline
API: NetworkFirst com fallback para cache
Fallback: página /~offline com mensagem amigável
Push Notifications
// Solicitar permissão (após o usuário assinar uma playlist)
async function subscribeToPush() {
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(PUBLIC_VAPID_KEY),
  });

  // Envia a subscription para o backend
  await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(subscription),
  });
}

Nota: Push notifications em PWA no iOS são suportadas desde iOS 16.4, mas exigem que a PWA esteja instalada na home screen.

9. Direitos Autorais (Ponto Importante)
O Problema
Hospedar MP3 de músicas com direitos autorais sem permissão é ilegal na maioria das jurisdições, incluindo o Brasil (Lei 9.610/1998 - Lei de Direitos Autorais).

Opções Legais
Opção	Viabilidade	Restrições
Embed YouTube/Spotify	✅ Legal	Não funciona com tela bloqueada
Músicas em domínio público	✅ Legal	Catálogo limitado (música clássica antiga)
Músicas Creative Commons	✅ Legal	Catálogo limitado (Jamendo, FMA, etc.)
Artistas independentes (acordo direto)	✅ Legal	Negociação individual
Hospedar MP3 de música comercial	❌ Ilegal	Risco de DMCA takedown / ação judicial
Uso pessoal (1 usuário)	⚠️ Cinza	Tecnicamente violação, mas risco baixo

Recomendação Prática
Para MVP / uso pessoal:

Hospedar MP3s que você já possui (CD, compra digital)
Risco: baixo se o site for privado (não público)
Se for público: alto risco de DMCA
Para uso público / comercial:

Opção A: Usar embed YouTube/Spotify como player principal (funciona com tela desbloqueada) + aceitar que a tela bloqueada não funciona
Opção B: Focar em músicas independentes / CC e oferecer a experiência completa com <audio>
Opção C: Negociar com artistas independentes (muitos aceitam, especialmente se o site dá visibilidade)
Opção D: Licenciamento via distribuidoras (DistroKid, etc.) — viável se a playlist for de um artista específico
Abordagem Híbrida (Recomendada)
┌─────────────────────────────────────────────────────────┐
│              ESTRATÉGIA DE ÁUDIO HÍBRIDA                │
├─────────────────────────────────────────────────────────┤
│                                                         │
│  Faixa com direitos autorais:                           │
│    → Player: <iframe> YouTube/Spotify                  │
│    → Tela bloqueada: NÃO funciona (aceitar)             │
│    → Link "Abrir no app" como alternativa              │
│                                                         │
│  Faixa independente / CC / acordo:                      │
│    → Player: <audio> + Media Session                   │
│    → Tela bloqueada: Funciona ✅                        │
│    → Experiência completa                               │
│                                                         │
│  O criador da playlist escolhe o modo por faixa.        │
│                                                         │
└─────────────────────────────────────────────────────────┘

10. UX Flow
Fluxo do Ouvinte
1. Descobre playlist (link, share, home)
       │
       ▼
2. Vê a playlist: lista de faixas
   ├── Faixa do dia: 🎵 PLAY (liberada)
   ├── Amanhã: 🔒 14h 23min 45s (contagem regressiva)
   ├── Depois: 🔒 🔒 🔒 (bloqueadas)
       │
       ▼
3. Toca a faixa do dia
   ├── Player: <audio> + Media Session
   ├── Comentário (100% legível, já liberado)
   ├── Letra original (com timing LRC)
   ├── Letra traduzida (toggle)
   └── "Ouvir também no Spotify/YouTube"
       │
       ▼
4. Dia seguinte: notificação push
   "🎵 Nova faixa liberada: [título] por [artista]"
       │
       ▼
5. Volta → faixa nova liberada
   ├── Comentário: 100% legível
   ├── Faixa anterior: ainda disponível (replay)
   └── Próxima: contagem regressiva + comentário embaralhado

Fluxo do Criador
1. Cria playlist (título, tema, cover, data inicial, hora diária)
       │
       ▼
2. Adiciona faixas (upload MP3 ou URL, metadata)
       │
       ▼
3. Para cada faixa:
   ├── Escreve comentário (o que será embaralhado)
   ├── Adiciona letra original
   ├── Adiciona tradução (opcional)
   ├── Adiciona links externos (Spotify/YouTube)
   └── Define se o áudio é "hospedado" ou "embed"
       │
       ▼
4. Publica playlist
   → release_dates são calculados automaticamente
   → comment_reveal_start = release_date - 24h

Tela do Player (Wireframe)
┌─────────────────────────────────┐
│  ←  Playlist: "Viagem"    ⋯   │
├─────────────────────────────────┤
│                                 │
│         ┌───────────────┐       │
│         │               │       │
│         │    ARTWORK    │       │
│         │    512x512    │       │
│         │               │       │
│         └───────────────┘       │
│                                 │
│   Bohemian Rhapsody             │
│   Queen                         │
│                                 │
│   ▶  2:34 ──────●────── 5:54   │
│                                 │
├─────────────────────────────────┤
│  📝 Comentário                  │
│  "Esta faixa é sobre o caos e  │
│   a beleza de não ter controle  │
│   sobre as emoções..."          │
├─────────────────────────────────┤
│  📄 Letra        [EN | PT-BR]  │
│                                 │
│   Is this the real life?        │
│   Is this just fantasy?         │
│   Caught in a landslide         │
│   No escape from reality        │
│   Open your eyes                │
│   Look up to the skies and see  │
│                                 │
├─────────────────────────────────┤
│  🔗 Spotify    🔗 YouTube       │
└─────────────────────────────────┘

Tela: Faixa Bloqueada (Comentário Embaralhado)
┌─────────────────────────────────┐
│  ←  Playlist: "Viagem"    ⋯   │
├─────────────────────────────────┤
│                                 │
│         ┌───────────────┐       │
│         │    🔒         │       │
│         │   BLUR        │       │
│         │               │       │
│         └───────────────┘       │
│                                 │
│   ████████████                  │
│   Artista                       │
│                                 │
│   ⏱ 14h 23min 45s              │
│                                 │
├─────────────────────────────────┤
│  📝 Prévia do comentário        │
│                                 │
│  controle sobre as emoções      │
│  Esta caos e beleza             │
│  não ter e a do                │
│  sobre esta é faixa             │
│                                 │
│  (palavras embaralhadas,        │
│   vão se organizando ao        │
│   longo de 24h)                 │
└─────────────────────────────────┘

11. Testes
Estratégia de Testes
Camada	Ferramenta	O que testar
Unit	Vitest	Parser LRC, shuffle determinístico, cálculo de release_date
Component	Testing Library	ScrambleComment (estados: locked/revealing/released), LyricsDisplay
Integration	Playwright	Fluxo completo: criar playlist → adicionar faixa → liberar → tocar
E2E (mobile)	BrowserStack / Sauce Labs	Audio playback com tela bloqueada (Android + iOS)
Performance	Lighthouse CI	LCP < 2.5s, CLS < 0.1, TBT < 200ms

Teste Crítico: Audio Background
// e2e/audio-background.spec.ts
import { test, expect, devices } from '@playwright/test';

test.describe('Audio Background Playback', () => {
  test('audio continues after screen lock (Android)', async ({ page }) => {
    // 1. Navega para a página da faixa
    // 2. Clica play
    // 3. Simula screen lock (ou usa adb shell)
    // 4. Espera 30s
    // 5. Verifica que audio.currentTime > 0 (ainda tocando)
  });

  test('Media Session metadata is set', async ({ page }) => {
    // 1. Toca a faixa
    // 2. Verifica navigator.mediaSession.metadata
    // 3. Verifica que artwork, title, artist estão corretos
  });
});

Nota: Testar audio background de forma automatizada é difícil. O ideal é ter um device lab com 2-3 dispositivos (Android + iOS) para testes manuais regulares.

Checklist de Testes Manuais
[ ] Android: Chrome → tocar → bloquear tela → áudio continua?
[ ] Android: PWA instalada → tocar → bloquear tela → áudio continua?
[ ] Android: Controles na tela de bloqueio aparecem?
[ ] Android: Seek na tela de bloqueio funciona?
[ ] iOS Safari: tocar → bloquear tela → áudio continua?
[ ] iOS PWA (standalone): tocar → bloquear tela → áudio continua?
[ ] iOS PWA (minimal-ui): tocar → bloquear tela → áudio continua?
[ ] iOS: Silent switch → áudio é silenciado? (deve ser NÃO com audioSession.type = 'playback')
[ ] iOS: Notificação push chega com a playlist em background?
[ ] Comentário embaralhado: recarregar página → mesmo shuffle?
[ ] Comentário: na hora exata da liberação → 100% legível?
[ ] Letra LRC: timing sincronizado com o áudio? 
12. Roadmap / MVP
Fase 1: MVP (2-3 semanas)
┌─────────────────────────────────────────────────────────┐
│  MVP: 1 playlist, 5 faixas, player básico               │
├─────────────────────────────────────────────────────────┤
│  ✅ Next.js + Tailwind + Supabase                       │
│  ✅ 1 playlist com 5 faixas (hardcoded ou seed)         │
│  ✅ Player: <audio> + Media Session                     │
│  ✅ 1 faixa/dia (release_date fixo)                     │
│  ✅ Comentário embaralhado (24h)                        │
│  ✅ Letra original (texto puro, sem LRC)                │
│  ✅ Mobile-first (375px base)                           │
│  ✅ PWA: manifest + Service Worker básico               │
│  ❌ Auth (hardcoded owner)                              │
│  ❌ Criação de playlists                                │
│  ❌ Push notifications                                  │
│  ❌ Tradução                                            │
│  ❌ Cifras                                              │
│  ❌ LRC (timing)                                        │
└─────────────────────────────────────────────────────────┘

Fase 2: Core (2-3 semanas)
├── Auth (Supabase Auth: email + Google)
├── Criação de playlists (CRUD completo)
├── Upload de MP3 (Supabase Storage / R2)
├── Letra com LRC (timing sincronizado)
├── Tradução (1 idioma)
├── Push notifications (liberação diária)
├── Assinatura de playlists
└── Onboarding iOS (minimal-ui) + Android (bateria)

Fase 3: Polish (2 semanas)
├── Cifras (parser + display)
├── Múltiplas traduções
├── Share (OG tags, link compartilhável)
├── Dark/Light mode
├── Offline completo (Service Worker)
├── Analytics (qual faixa é mais ouvida, retenção diária)
└── Testes E2E (Playwright)

Fase 4: Scale (contínuo)
├── Múltiplos idiomas de tradução
├── Cifras sincronizadas com o áudio
├── Moderação (report de faixas com copyright)
├── Monetização (ads? premium?)
├── API pública (integração com outras apps)
└── App nativo (Capacitor/React Native) se iOS PWA continuar instável

13. Matriz de Viabilidade (Resumo)
Funcionalidade	Viabilidade	Esforço	Risco
1 faixa/dia + contagem regressiva	✅ Fácil	Baixo	Baixo
Comentário embaralhado 24h	✅ Fácil	Baixo-Médio	Baixo
Letra (texto puro) + tradução	✅ Fácil	Baixo	Baixo
Letra com timing (LRC)	✅ Médio	Médio	Baixo
Player com tela desbloqueada	✅ Fácil	Baixo	Baixo
Player com tela bloqueada (Android)	⚠️ Funciona	Médio	Médio (config do usuário)
Player com tela bloqueada (iOS)	⚠️ Instável	Alto	Alto (depende da versão do iOS)
Push notifications (liberação)	✅ Médio	Médio	Baixo (iOS: exige PWA instalada)
Cifras (display estático)	✅ Fácil	Baixo	Baixo
Cifras sincronizadas	⚠️ Médio	Alto	Médio (timing preciso)
Offline completo	✅ Médio	Médio	Baixo
Direitos autorais (hospedar MP3)	⚠️ Legal	—	Alto se público

14. Conclusão
A ideia é viável e interessante. O formato de "drop diário" com comentário embaralhado tem potencial de engajamento e viralidade.

O que vai determinar o sucesso
Retenção → A mecânica de "voltar todo dia" precisa ser recompensadora. O comentário + letra + contexto são a recompensa.
iOS → O maior risco técnico. Se o áudio não funcionar com tela bloqueada no iOS, a experiência principal quebra. O workaround minimal-ui ajuda, mas não é perfeito.
Direitos autorais → Se o site for público, precisa de estratégia legal clara. A abordagem híbrida (embed para comercial, <audio> para independente) é o caminho mais seguro.
Próximo Passo
Prototipar o MVP em 1 semana:

Next.js + Tailwind + Supabase
1 playlist com 5 faixas (MP3s de domínio público para testar)
Player com <audio> + Media Session
Comentário embaralhado
Testar em 1 Android + 1 iPhone
Isso valida as duas dúvidas críticas: (1) o áudio funciona em background? (2) o comentário embaralhado é visualmente bom?

Se sim → iterar. Se não → ajustar a estratégia (ex: aceitar que iOS não suporta tela bloqueada e focar em Android + desktop).
