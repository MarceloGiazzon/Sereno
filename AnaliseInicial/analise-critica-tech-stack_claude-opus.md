# Sereno: análise crítica da ideia e da escolha de tech stack

> **Autor:** Claude (Opus 5.5) · **Data:** 28/10/2026 · **Revisão 3**
> **Base:** a ideia original, as quatro análises desta pasta e o perfil do autor do projeto (CV e repositórios), usado para calibrar o "valor de portfólio".
>
> **Decisões do autor (revisão 3, que substitui a revisão 2):**
> 1. **O criador só cola links**, do YouTube ou do Spotify, um por faixa. O link da outra plataforma é opcional.
> 2. **O ouvinte escolhe como ouvir:**
>    - **abrir no app** (Spotify ou YouTube);
>    - **abrir no navegador** (YouTube; o **Brave** é especialmente bom, porque toca com a tela bloqueada).
> 3. **Zero cadastro.** Nenhuma conta de desenvolvedor nem chave de API (Spotify, Google, Odesli), e nenhuma conta de usuário no Sereno. É copiar e colar.
>
> **Premissas do cronograma:** 1 pessoa, cerca de **12 h/semana**, início em **02/11/2026**. Com outra disponibilidade, ajuste os prazos na mesma proporção.
> **Escopo:** opinião técnica e de produto. As seções sobre direito autoral e termos de plataformas trazem a minha leitura, não um parecer jurídico.

---

## 0. Resumo em 2 minutos

1. **A ideia é boa como experiência e fraca como negócio.** Não espere tração de massa. Espere uma ferramenta de nicho (presentes, calendário do advento, aprendizado de idioma com letra e tradução) e **um item de portfólio muito bom**, se o acabamento for de produto.
2. **O diferencial real é o comentário que se reordena.** É o "momento GIF" do README e merece a maior parte do capricho.
3. **A revisão 3 é a melhor decisão tomada até aqui.** Com "só links e zero cadastro", saem do projeto:
   - OAuth, tokens, limite de 5 usuários e Premium do dono;
   - as políticas de desenvolvedor do Spotify (III.5, III.2, III.6, IV.2) e as do YouTube (III.I.9), que valem para apps registrados e players embutidos, não para links;
   - contas de usuário e gestão de senhas.

   O Sereno passa a depender **só de URLs públicas**, a parte mais estável da web. O risco técnico cai muito e o foco volta ao que diferencia o produto.
4. **A tela bloqueada fica resolvida fora do Sereno, de graça na maioria dos casos:**
   - **app do Spotify**: ✅ em qualquer plano;
   - **YouTube no Brave**: ✅ grátis hoje. O Google bloqueou o segundo plano em navegadores no fim de janeiro de 2026 e o Brave contornou em dias, mas é um jogo de gato e rato e pode quebrar de novo;
   - **app do YouTube**: ✅ só com YouTube Premium;
   - **YouTube no Chrome ou no Safari**: ❌.
5. **O ponto técnico novo e subestimado é abrir o link no lugar certo.** No celular, um link `youtube.com` tende a ser "sequestrado" pelo app do YouTube quando ele está instalado. Para manter no navegador, e no Brave, é preciso tratar cada sistema operacional:
   - no Android, *intents* com o pacote do app de destino;
   - no iOS, comportamento dos links universais;
   - e, como última garantia, um botão **"Copiar link"**.

   Isso é testado na primeira semana.
6. **Três das quatro análises anteriores têm um furo grave:** enviam o comentário completo ao navegador. Além disso, num projeto open source, embaralhar com semente derivada do ID da faixa permite calcular o spoiler. O mesmo cuidado vale agora para **os links das faixas futuras**: eles revelam a música.
7. **Recomendação mantida:** **Next.js 16 + TypeScript + PostgreSQL + Drizzle**, agora **sem biblioteca de autenticação**. **Nota 8,10/10.**
   - Depois vêm SvelteKit (7,70), **Astro (7,55, subiu do 5º para o 3º lugar)**, Nuxt (7,45) e Next.js + Supabase (6,85).
   - O Astro sobe porque, sem contas e sem player na página, o Sereno virou um site de conteúdo com duas ilhas interativas, que é o terreno ideal do Astro.
8. **O cronograma encurtou cerca de 4 semanas.** O lançamento público fica em torno de **07/02/2027**, e o **calendário do advento em 1º de dezembro** continua viável.

---

## 1. A ideia, sem anestesia

### 1.1 O que é genuinamente bom

- **Explica-se numa frase:** "uma música por dia, com um bilhete que se monta sozinho".
- **A escassez gera valor.** Wordle e Heardle provaram que um ritual diário atrai. O Heardle foi comprado pelo Spotify e depois encerrado, o que mostra apelo, mas também fragilidade como negócio.
- **O comentário que se reorganiza é original.** É visual, demonstrável e difícil de confundir com outro produto.
- **O custo operacional é quase zero:** texto e metadados, sem hospedar áudio nem usar API paga ou cadastrada.
- **Zero cadastro é um argumento de produto.** "Cole os links, mande o link para alguém" é o fluxo mais curto possível, e qualquer pessoa sobe a própria instância sem pedir chave a ninguém.

### 1.2 O que é fraco (riscos reais)

| Risco | Por que é sério | Mitigação realista |
|---|---|---|
| **Retenção diária na web** | Sem lembrete, o ouvinte esquece por volta do dia 3. No iOS, push na web exige que o site esteja instalado como PWA na tela inicial. | **Arquivo de calendário `.ics` com alarmes** (cada faixa vira um evento com aviso no horário de liberação, sem instalar nada e sem servidor de envio), push para quem instalar a PWA e playlists curtas, de 7 a 14 faixas. |
| **O ouvinte sai da página para ouvir** | O ritual acontece em parte fora do Sereno, no app ou em outra aba. | Desenhar o **momento da liberação** dentro da página: comentário montado e botão "Agora, ouça". Depois, um estado "voltou?" com a letra e a tradução para ler enquanto a música toca. |
| **O lado do criador dá muito trabalho** | 30 faixas × (comentário + letra + tradução) são horas. | Tudo opcional, exceto o link. |
| **Sem contas, o link de edição pode se perder** | Quem perde o link secreto perde a edição. | Mostrar o link com destaque e botões "Copiar" e "Enviar para mim" (WhatsApp ou e-mail via app do aparelho), e guardar a lista "Minhas playlists neste aparelho" no navegador. |
| **Instância pública sem contas atrai abuso** | Qualquer pessoa cria playlists, inclusive spam ou letras com problema de direitos. | Opção `CREATOR_INVITE_CODE` (código para criar, definido pelo dono da instância), limite de criação por IP e playlists **não listadas** por padrão. |
| **Links quebram** | Vídeo removido, privado ou bloqueado na região; faixa fora do catálogo. | Revalidar o link via oEmbed ao salvar e de tempos em tempos, com aviso na página de edição. Ter o link da outra plataforma é um plano B natural. |
| **O YouTube no Brave pode parar de tocar em segundo plano** | O Google e o Brave estão em gato e rato desde janeiro de 2026. | Não prometer nada. O texto da interface diz que "alguns navegadores, como o Brave, permitem…". Não é uma funcionalidade do Sereno. |
| **O ouvinte é passivo** | O Wordle tem tentativa; aqui só se espera. | Extensão futura, fora do MVP: "adivinhe a música pelas palavras". Sem a API do Spotify, a política III.2 dele não se aplica. |
| **Letras e traduções** | Risco de direito autoral (ver §3.4). | Conteúdo do usuário, não listado por padrão e canal de remoção. |
| **Monetização praticamente nula** | — | Não é objetivo. |

### 1.3 Onde a ideia brilha (público realista)

1. **Playlist-presente:** aniversário de namoro, "30 dias até o casamento", um amigo que mudou de país.
2. **Calendário do advento musical** em dezembro.
3. **Aprendizado de idiomas:** uma música por dia com letra e tradução.
4. **Clubes de música e newsletters do tipo "uma música por dia"**.

O "artista independente com áudio próprio" das revisões anteriores saiu do escopo, mas pode voltar como provedor no futuro (§4.4).

### 1.4 Veredito

- **Como produto de massa:** improvável, dito com toda a honestidade.
- **Como produto de nicho:** plausível e barato de manter para sempre, sem chave nem conta que possa ser revogada.
- **Como portfólio:** muito bom, **se** executado com acabamento de produto.
  - Para o seu perfil (mais de 25 anos de arquitetura enterprise, GitHub forte em Java, Python e plataforma), o Sereno preenche a **lacuna visível**: produto de consumo, UX mobile e front-end moderno.
  - Com a revisão 3, há menos "integração difícil" para exibir. O peso do portfólio passa a ser **acabamento**: a animação, o momento da liberação, a abertura do link no lugar certo em cada aparelho e a instância que sobe com zero configuração.
- **A armadilha do arquiteto é a superengenharia**, e agora ela seria ainda mais visível: o produto é pequeno de propósito. O sinal de senioridade é:
  - simplicidade justificada;
  - ADRs;
  - um núcleo de domínio com testes;
  - um modelo de ameaça do spoiler;
  - uma instância que qualquer pessoa sobe em 10 minutos.

---

## 2. O que as quatro análises anteriores acertaram e erraram

**Um alerta antes:** as quatro convergem em **Next.js + Supabase + Vercel**. Parte disso é mérito, parte é viés, porque essa é a resposta padrão de modelos de linguagem (incluindo este) para "app web novo". **Consenso entre modelos não é evidência independente.**

| Análise | Acertos | Erros ou pontos desatualizados |
|---|---|---|
| `analise-site-playlist-diaria_claude.md` | A melhor das quatro. Servidor devolve a ordem parcial, técnica FLIP, eventos discretos, "sem cron", alerta de direito autoral nas letras, links "abrir no Spotify/YouTube" como plano B. | (1) Tratava o Spotify Connect como fase 2, o que o projeto agora descartou (sem API). (2) Semente = ID da faixa, **previsível com o código aberto** (§3.1). (3) Não trata o "sequestro" de links pelo app do YouTube. |
| `analise_playlist_musical_Gpt.md` | A mais cuidadosa juridicamente. Acerta "não enviar ao navegador", o "Caminho A: abrir o aplicativo musical" e a validação por retenção. | Não traz algoritmo concreto do embaralhamento nem discute a semente em open source. "Weezer ou Deezer": o Deezer saiu do escopo. |
| `analise_plataforma_playlists.md` | Bom enquadramento como *slow media*. | (1) "**O backend envia o comentário original completo** e o front mascara": **spoiler pelo DevTools**. (2) "App nativo será **mandatório**" para o YouTube em segundo plano: errado. (3) Cron desnecessário. (4) MongoDB, quando o domínio é relacional. |
| `analise-playlist_Brave.md` | Matriz de testes manuais boa. | (1) Parte de **hospedar MP3 de música comercial**, o que viola direito autoral. (2) `ScrambleComment` recebe o `comment` completo: **spoiler**. (3) `Math.random()` e depois `hash(trackId)`: embaralhamento instável e depois previsível. (4) O ScrambleText do GSAP exige o texto final no cliente. |

---

## 3. Os problemas difíceis, e por que quase nenhum depende da stack

### 3.1 O comentário à prova de spoiler

**Modelo de ameaça:** um ouvinte curioso com DevTools que, por ser open source, **também leu o código-fonte do algoritmo**. O objetivo é que, até o instante de liberação **R**, ele saiba apenas o que a animação já mostrou.

**Regras:**

1. **Nada que revele a faixa sai do servidor antes de R.** Isso inclui o texto original, a ordem final das palavras, **o link, o título, o artista e a capa**. Nem em HTML, nem em JSON, nem em props serializadas (RSC, `__NEXT_DATA__`, `__NUXT__`), nem na imagem de compartilhamento, nem no arquivo `.ics`.
2. **Nada do que sai pode ser derivado sem um segredo do servidor.** Não use `seed = track_id`. Ao salvar o comentário, gere aleatoriamente a permutação inicial e a ordem de assentamento das palavras e **guarde as duas no banco**. Alternativa: derive-as de `HMAC(SEGREDO_DA_INSTÂNCIA, track_id ‖ hash(comentário))`. O segredo é gerado na primeira inicialização da instância e nunca vai para o repositório.
3. **Os IDs das palavras precisam ser opacos.** Se o ID for o índice original, **basta ordenar por ID para ler o texto**. Use IDs aleatórios.
4. **Tokenize com `Intl.Segmenter`** (`granularity: 'word'`), não com `split(' ')`. Assim a pontuação fica junto da palavra, quebras de linha viram tokens e idiomas sem espaço funcionam.
5. **O estado é uma função pura do tempo:**
   - `p = (t − (R − 24h)) / 24h`
   - `k = floor(N · e(p))`, onde `N` é o número de palavras e `e` é uma curva de easing
   - em `t ≥ R`, `k = N`
6. **As palavras ainda soltas mantêm ordem relativa estável** entre estados.
7. **A resposta inclui `next_change_at`.** O cliente agenda a próxima busca e o servidor envia `Cache-Control: max-age` até lá.

**Exemplo de resposta:**

```json
GET /api/p/{slug}/tracks/{n}/note
{
  "state": "revealing",
  "progress": 0.42,
  "next_change_at": "2026-12-03T02:47:00Z",
  "tokens": [
    { "id": "k7Qx", "t": "beleza,", "settled": false },
    { "id": "a1Zp", "t": "Esta",    "settled": true  }
  ]
}
```

**"Animação muito lenta", na prática:**

- **Eventos discretos** (uma palavra a cada `24h/N`) com **transições longas**, de 20 a 90 segundos, em `transform`. Quem volta horas depois (evento `visibilitychange`) vê o estado antigo deslizar até o atual.
- **Microderiva ambiente** nas palavras soltas: keyframes CSS sutis, para o texto parecer vivo.
- **Técnica:** FLIP.
  - O Svelte tem `animate:flip` nativo e o Vue tem `<TransitionGroup>`.
  - No React, use Motion (`layout`) ou um FLIP manual de cerca de 60 linhas.
- **Movimento reduzido:** com `prefers-reduced-motion`, trocar por um esmaecimento cruzado (crossfade).
- **Leitor de tela:** não ler as palavras embaralhadas. Anunciar "Mensagem em revelação, 42%".

> **Impacto na escolha de stack:** tudo isso é lógica pura, com cerca de 200 linhas e testes. Muda apenas a **ergonomia da animação no cliente**, em que Svelte e Vue levam vantagem sobre React.

### 3.2 Tela bloqueada: como fica com "só links"

| Como o ouvinte toca | Tela bloqueada | Condição | Observação |
|---|---|---|---|
| **App do Spotify** | ✅ | Qualquer plano, dentro das regras do plano do ouvinte | O caminho mais confiável |
| **YouTube no Brave** | ✅ grátis, hoje | Ativar a reprodução em segundo plano em *Configurações → Mídia* (o nome da opção varia entre versões) e manter as listas de filtro atualizadas | O Google bloqueou o segundo plano em navegadores para não assinantes por volta do fim de janeiro de 2026; o Brave contornou no Android (30/01) e no iOS (01/02). **Pode quebrar de novo.** |
| **App do YouTube / YouTube Music** | ✅ só com Premium | YouTube Premium | Sem Premium, para ao bloquear ou sair do app |
| **YouTube no Chrome, Safari, Firefox** | ❌ | — | Desde o bloqueio do início de 2026 |
| **Spotify no navegador** | ⚠️ | — | O player web no celular é limitado e empurra para o app; não é foco |

**Consequência:** a tela bloqueada deixou de ser um problema de engenharia do Sereno. O produto só precisa **abrir cada link no lugar que o ouvinte escolheu** (§4) e explicar as opções com uma frase honesta.

Como não há player embutido nem API, **as políticas de desenvolvedor do YouTube e do Spotify não se aplicam ao Sereno**: elas regem clientes da API e apps registrados, não links. O que o ouvinte faz no próprio navegador é escolha dele.

### 3.3 Letras, tradução e cifras

- **Proteção legal:** letra e tradução são obras protegidas (Lei 9.610/98 no Brasil, Lei 9.739 no Uruguai), e a tradução é obra derivada.
- **Abordagem realista:**
  - o campo é preenchido pelo criador, como conteúdo do usuário;
  - playlists são **não listadas por padrão**;
  - há denúncia e remoção;
  - a responsabilidade é de quem opera cada instância.
- **Formatos:** texto puro, com abas "Original" e "Tradução". Sem player na página, **não há letra sincronizada** (nada a sincronizar). Para cifras, o padrão **ChordPro** (`[G]palavra`), com **ChordSheetJS** para renderizar e transpor.

### 3.4 Tempo: a fonte de bugs mais subestimada

- **`release_at` é calculado no servidor** a partir da data inicial, do horário, do **fuso IANA** e da posição. Use uma biblioteca com fuso (Temporal ou Luxon). Cuidado com o horário de verão.
- **Calendário fixo ou por ouvinte?**
  - Fixo: todos ouvem juntos.
  - Por ouvinte ("modo presente"): o dia 1 é o primeiro acesso, identificado por um token anônimo em cookie ou no link. Apagar o cookie só **atrasa**, nunca adianta.
- **Relógio injetável e `day_length` configurável:** 24 horas por padrão; 5 minutos no **modo demo**, para testes e portfólio.
- **Cache:** nunca além de `next_change_at`. Cuidado com geração estática e ISR.
- **Regras de edição:** faixa liberada é imutável. Editar o comentário durante a revelação regenera a permutação.
- **Cron:** **não** é necessário para liberar faixas. Só seria necessário para o push (§3.5), e o `.ics` com alarmes cobre o lembrete sem servidor algum.

### 3.5 Fazer o ouvinte voltar, sem contas

| Canal | Alcance | Custo |
|---|---|---|
| **Prévia rica ao compartilhar** (Open Graph) | **Essencial**: o produto se espalha por WhatsApp e Telegram, cujos robôs não executam JavaScript. **Sem spoiler**: a prévia mostra a playlist, nunca a faixa futura. | Baixo em frameworks com SSR |
| **`.ics` com alarmes** ("Adicionar ao calendário") | Funciona no iPhone e no Android sem instalar nada. O título do evento é neutro ("Sereno · faixa 5 de *Título*") e cada um traz um alarme no horário de liberação. | Baixo. **É o lembrete principal.** |
| **Web Push anônimo** | Android: bom. iOS: só com a PWA instalada (iOS 16.4+). A inscrição não exige conta, só o navegador. | Médio. Exige um job no horário de liberação, e as chaves VAPID são geradas na primeira inicialização. |

---

## 4. Links: o novo núcleo técnico

### 4.1 Entrada (criador)

- **Um link obrigatório por faixa** (YouTube ou Spotify) e o **link da outra plataforma, opcional**. Com os dois, o ouvinte escolhe.
- **Formatos aceitos e normalizados no servidor:**

  | Plataforma | Aceita | Normaliza para | Detalhes |
  |---|---|---|---|
  | YouTube | `youtube.com/watch?v=…`, `m.youtube.com/…`, `youtu.be/…`, `music.youtube.com/watch?v=…`, `youtube.com/live/…` | `https://www.youtube.com/watch?v=<ID>` e, se a origem for o YouTube Music, também `https://music.youtube.com/watch?v=<ID>` | Remove `si`, `feature`, `list` e outros parâmetros de rastreamento; **mantém `t`** (o criador pode escolher o segundo em que a música começa); valida o ID (11 caracteres) |
  | Spotify | `open.spotify.com/track/…`, `open.spotify.com/intl-xx/track/…`, `spotify:track:…`, `spotify.link/…` | `https://open.spotify.com/track/<ID>` | Remove `si`; resolve o redirecionamento de `spotify.link` no servidor; valida o ID (22 caracteres em base62); só faixas, não álbuns nem playlists |

- **Metadados sem cadastro:**
  - **YouTube:** o oEmbed (`youtube.com/oembed`) devolve título, canal e miniatura. O título costuma vir como "Artista - Música (Official Video)", e uma heurística pré-preenche artista e título para o criador revisar.
  - **Spotify:** o oEmbed (`open.spotify.com/oembed`) devolve **título e capa, sem artista**. Artista, álbum, ano e duração aparecem nas meta tags Open Graph da página pública da faixa (`og:description`, `music:duration`), as mesmas que o WhatsApp lê para montar a prévia.
    - **Leitura honesta:** ler essas meta tags é o que todo app de mensagens faz, mas os termos de uso do Spotify proíbem *scraping*. A opção conservadora é usar só o oEmbed e deixar o criador digitar o artista. Recomendo pré-preencher a partir das meta tags, com o campo sempre editável e uma opção da instância para desligar isso.
- **Revalidação:** o oEmbed responde com erro para vídeo removido ou privado. Revalide ao salvar e de tempos em tempos, e avise na página de edição.

### 4.2 Saída (ouvinte): quatro botões, um sistema de decisão

A matriz abaixo é a **hipótese a confirmar no spike** (M0). Os comportamentos de links universais (iOS) e *App Links* (Android) variam com o navegador, o app instalado e a versão do sistema.

| Botão | Android | iOS | Se não der certo |
|---|---|---|---|
| **Abrir no Spotify** | `https://open.spotify.com/track/<ID>` (abre o app se instalado) | Idem (link universal) | Cai na página web do Spotify, que oferece instalar o app |
| **Abrir no app do YouTube** | `intent://www.youtube.com/watch?v=<ID>#Intent;scheme=https;package=com.google.android.youtube;S.browser_fallback_url=<URL>;end` (força o app). Para o YouTube Music, use o pacote `com.google.android.apps.youtube.music`. | `youtube://www.youtube.com/watch?v=<ID>` (esquema do app) ou o link universal | O `browser_fallback_url` abre no navegador (Android); no iOS, sem o app, cai no link `https` |
| **Abrir no navegador** (YouTube) | Link `https` comum. **Se o app do YouTube "sequestrar" o link**, use um *intent* com o pacote do navegador atual (o Brave é detectável por `navigator.brave`) | Link `https` em nova aba. Os links universais podem abrir o app; **tocar e segurar → "Abrir em nova aba"** contorna isso | **Copiar link** e colar na barra de endereço, que sempre fica no navegador |
| **Abrir no Brave** (YouTube; só aparece se o ouvinte **não** estiver no Brave) | `intent://…#Intent;scheme=https;package=com.brave.browser;S.browser_fallback_url=<página do Brave na Play Store>;end` | **Sem esquema confirmado.** O `brave://x-callback-url/open?url=` tem relatos de falhas, e o `brave://open-url?url=` não foi verificado. Até o spike confirmar: copiar link e "abra no Brave" | Copiar link |
| **Copiar link** | Clipboard API | Idem | Sempre funciona |

**Regras de interface:**

- **Mostrar dois botões principais** (o app da plataforma e o navegador), mais "outras opções" com Brave e copiar link. Não despeje cinco botões de uma vez.
- **Lembrar a escolha** do ouvinte no próprio navegador. A partir do segundo dia, é um toque só.
- **Já está no Brave?** Na primeira vez, uma dica única: "para ouvir com a tela bloqueada, ative *Reprodução em segundo plano* em Configurações → Mídia".
- **Navegadores embutidos** (Instagram, Facebook e, às vezes, WhatsApp e Telegram): detectar e pedir primeiro "Abrir o Sereno no navegador", porque dentro deles os links para apps costumam falhar. O link da playlist circula justamente por esses apps.
- **Momento da liberação:** os botões só aparecem depois que o comentário está 100% montado. Ao tocar, a página muda para "Tocando lá fora. Volte para ler a letra" e registra a faixa como ouvida neste aparelho.
- **Texto honesto sobre a tela bloqueada:** "No app do Spotify, toca com a tela bloqueada. No YouTube, isso depende do Premium ou de navegadores como o Brave."

### 4.3 O que isso significa para o código

Tudo isso é um módulo puro e testável, `packages/core/links`, com cerca de 300 linhas e uma tabela de casos de teste por URL de entrada × sistema × navegador. **Não depende de framework.** É exatamente o tipo de código que mostra cuidado de engenharia num portfólio: pequeno, cheio de casos de borda e com testes.

### 4.4 O que saiu do escopo (e pode voltar sem mudar a arquitetura)

| Item | Por que saiu | Como voltaria |
|---|---|---|
| API do Spotify (playlist espelho, Connect, player no computador) | Exige cadastro, Premium do dono, limite de 5 usuários e políticas restritivas | Um pacote opcional que liga quando houver chaves (revisão 2, §4.2) |
| Odesli (links para outras plataformas) | O criador já cola os dois links, se quiser | Botão opcional "sugerir o link equivalente", que funciona sem chave a cerca de 10 requisições por minuto |
| Players embutidos (embed) | No celular, o embed do Spotify costuma tocar só 30 s, e o do YouTube para ao bloquear | Opção "ouvir aqui" no computador, também sem cadastro |
| Deezer, Apple Music, áudio próprio (artistas, Creative Commons) | Escopo enxuto | Novos tipos no módulo de links |
| Contas de usuário | Zero cadastro | Better Auth, se um dia fizer falta |

---

## 5. Critérios de avaliação

| # | Critério | Peso | O que mede |
|---|---|---|---|
| 1 | **Encaixe técnico** | 25 | (a) HTML no servidor para prévias; (b) controle de acesso por tempo no servidor; (c) ergonomia da animação FLIP; (d) PWA e push anônimo; (e) i18n; (f) um job leve para push; (g) **simplicidade para um site de conteúdo com poucas ilhas interativas**, que é o que o Sereno virou |
| 2 | **Velocidade até o produto útil (M2)** | 15 | Horas até o M2, no seu perfil (Java, Python, Postgres, React com Vite, TypeScript) |
| 3 | **Valor de portfólio** (no seu perfil) | 20 | Sinal novo para o seu GitHub, demanda de mercado e visibilidade da arquitetura |
| 4 | **Amigável a contribuidores** | 10 | Popularidade, setup local em minutos, uma única linguagem |
| 5 | **Instância própria** | 20 | Clonar e publicar **sem nenhuma chave**: HTTPS, migrations e segredo automáticos, manter no ar, custo zero ou quase |
| 6 | **Manutenção de longo prazo** | 10 | Estabilidade do ecossistema e volume de mudanças incompatíveis |

**Na revisão 3:** os pesos foram mantidos. No encaixe, saíram "OAuth do Spotify" e "player persistente" e entrou a "simplicidade para um site de conteúdo". A velocidade foi recalculada com o escopo menor.

As notas vão de 0 a 10 por critério, e a nota final é a média ponderada. **São julgamentos, não medições:** diferenças de até 0,5 ponto são ruído.

**Marcos usados em todos os cronogramas:**

- **M0, spikes** (1 semana, iguais para todas as stacks):
  - **matriz de abertura de links**: Android (Chrome e Brave) e iPhone (Safari e Brave), com e sem os apps do Spotify e do YouTube instalados, mais os navegadores do WhatsApp, Instagram e Telegram;
  - reprodução em segundo plano no Brave;
  - protótipo do embaralhamento com relógio acelerado.
- **M1, MVP público:**
  - criador sem conta, com link secreto de edição, colando os links com metadados automáticos;
  - comentário com revelação, calendário fixo, contagem regressiva, histórico, prévia de compartilhamento;
  - os quatro botões de abertura;
  - PWA básica e publicação no ar.
- **M2, retenção e conteúdo:** `.ics` com alarmes, push anônimo, modo presente, letra e tradução, denúncia e código de convite para criar.
- **M3, qualidade e instâncias próprias:** interface em pt/es/en, acessibilidade, testes E2E e Lighthouse, guia de instalação, botão de deploy, demo com relógio acelerado.
- **M4, extras:** cifras (ChordPro com transposição) e, opcionalmente, embed no computador e "sugerir o link equivalente".

---

## 6. As stacks avaliadas

> As justificativas detalhadas de cada nota estão na §7.2.

### S1. Next.js + Supabase + Vercel ("o caminho padrão")

**Composição:** Next.js 16 (App Router), TypeScript, Supabase (Postgres, `pg_cron`, Edge Functions), Vercel.

**Pontos fortes**
- Banco gerenciado e `pg_cron` para o job de push.
- `next/og` gera as imagens de compartilhamento.
- Instância na nuvem com poucos cliques (Vercel + integração do Supabase).

**Pontos fracos**
- **A principal vantagem do Supabase evaporou.** Sem contas, autenticação, storage e Realtime não têm uso. Sobra um Postgres gerenciado que **pausa após 7 dias sem atividade**, com 2 projetos ativos no plano gratuito.
- **A API pública do Supabase (PostgREST com a chave `anon`) é um risco de spoiler.** Na prática, você a desligaria e acessaria o banco só pelo servidor, e aí o Supabase vira "Postgres com pausa".
- O RLS age por linha. Esconder colunas até R exige views ou RPC.
- O App Router tem modelo mental complexo e histórico de CVEs graves (CVE-2025-29927; **CVE-2025-55182 "React2Shell"**, com CVSS 10).

**Cronograma:** M0 1 sem · **M1 4** · M2 6,5 · M3 9,5 · M4 11,5 semanas (cerca de 140 h)

**Nota: 6,85** (Encaixe 7 · Velocidade 8 · Portfólio 7 · Contribuidores 7 · Instância própria 6 · Manutenção 6)

---

### S2. Next.js + PostgreSQL + Drizzle, autohospedável ⭐ recomendada

**Composição:**
- Next.js 16 (App Router) e TypeScript; como variante, React Router 7.
- PostgreSQL com Drizzle ORM. **Sem biblioteca de autenticação**: o link de edição é um token aleatório guardado com hash.
- `web-push` e Serwist (service worker); Motion ou FLIP manual.
- Vitest, fast-check e Playwright para testes.
- Monorepo pnpm com `apps/web`, `packages/core` e `packages/db`.
- **Instância:** botão de deploy na Vercel com Neon, ou `docker compose up` (app, Postgres e Caddy com HTTPS automático) numa VPS.

**Pontos fortes**
- **Zero chaves:** o segredo da instância e as chaves VAPID são gerados na primeira inicialização e as migrations rodam sozinhas. A única variável obrigatória é `DATABASE_URL`, que a integração Vercel + Neon preenche sozinha.
- `docker compose up` deixa um contribuidor rodando o projeto em 2 minutos.
- **O domínio (calendário, revelação, links) fica em TypeScript puro e testável**, inclusive com testes baseados em propriedades e uma tabela de casos para os links.
- O Postgres é a sua casa, e o Drizzle é orientado a SQL.
- **Melhor sinal de portfólio para você:** a língua franca do mercado de produto, com a arquitetura visível no código.

**Pontos fracos**
- **Na Vercel Hobby, o cron roda só uma vez por dia**, o que limita o push. O `.ics` cobre o lembrete. Numa VPS, um intervalo no próprio processo resolve.
- Herda a complexidade do App Router, as mudanças frequentes do Next.js e a superfície do RSC.
- O React não tem animação de lista FLIP nativa.

**Cronograma:** M0 1 sem · **M1 4,5** · M2 7 · M3 10 · M4 12 semanas (cerca de 145 h)

**Nota: 8,10** (Encaixe 8 · Velocidade 8 · Portfólio 8 · Contribuidores 9 · Instância própria 9 · Manutenção 6)

---

### S3. SvelteKit + PostgreSQL + Drizzle

**Composição:** como o S2, trocando Next.js por SvelteKit 2 (Svelte 5).

**Pontos fortes**
- **A melhor ergonomia para o coração do produto:**
  `{#each tokens as t (t.id)}<span animate:flip={{ duration: 60000 }}>{t.t}</span>{/each}`.
- Bundles menores, ótimo para celulares modestos.
- O `adapter-node` é mais simples de autohospedar que o standalone do Next.

**Pontos fracos**
- Mercado de vagas bem menor que o de React.
- O i18n (Paraglide) é menos maduro que o do Nuxt.
- **O SvelteKit 3 está em pré-lançamento** com mudanças incompatíveis.

**Cronograma:** M0 1 sem · **M1 5** · M2 7,5 · M3 10,5 · M4 12,5 semanas (cerca de 150 h)

**Nota: 7,70** (Encaixe 9 · Velocidade 7 · Portfólio 6 · Contribuidores 7 · Instância própria 9 · Manutenção 7)

---

### S4. Nuxt 4 + PostgreSQL + Drizzle

**Pontos fortes**
- `<TransitionGroup>` faz FLIP nativo.
- **O `@nuxtjs/i18n` é o i18n mais maduro** da lista.
- O Nitro tem presets para qualquer hospedagem e tarefas agendadas embutidas, que servem para o push.

**Pontos fracos**
- Mercado menor que o de React.
- A "mágica" de auto-imports confunde contribuidores.
- O Nuxt 5 está a caminho.

**Cronograma:** M0 1 sem · **M1 5** · M2 7,5 · M3 10,5 · M4 12,5 semanas (cerca de 150 h)

**Nota: 7,45** (Encaixe 8 · Velocidade 7 · Portfólio 6 · Contribuidores 7 · Instância própria 9 · Manutenção 7)

---

### S5. Astro + ilha Svelte + PostgreSQL (subiu na revisão 3)

**Composição:** Astro em modo servidor (SSR), ilhas Svelte para o comentário e o editor do criador, Astro Actions para os formulários, Drizzle e PostgreSQL.

**Pontos fortes**
- **O Sereno virou o terreno ideal do Astro.** A página do ouvinte é conteúdo (capa, contagem regressiva, histórico, letra) com **uma** ilha viva (o comentário), e a do criador é um formulário com uma ilha de lista reordenável.
- HTML gerado no servidor por padrão, JavaScript mínimo e prévias de compartilhamento excelentes.
- **Com a ilha Svelte, ganha `animate:flip`.**
- i18n de rotas embutido e adaptadores simples para instâncias próprias.
- A objeção das revisões anteriores ("player persistente", "contas e painel") **deixou de existir**.

**Pontos fracos**
- **Duas mentalidades** no mesmo projeto (páginas Astro e componentes Svelte) e duas tecnologias novas para você.
- PWA e push dependem de integrações (`@vite-pwa/astro`, endpoint próprio).
- Não há jobs embutidos (como no Next).
- Sinal de portfólio médio.

**Cronograma:** M0 1 sem · **M1 5** · M2 7,5 · M3 10,5 · M4 12,5 semanas (cerca de 150 h)

**Nota: 7,55** (Encaixe 8 · Velocidade 7 · Portfólio 6 · Contribuidores 7 · Instância própria 9 · Manutenção 8)

---

### S6. React SPA (Vite + PWA) + Spring Boot 4 (Java 25) + PostgreSQL ("a zona de conforto")

**Pontos fortes**
- Backend rápido e sólido pela sua fluência em Java; `java.time` e `@Scheduled` para o push.
- Muito estável.

**Pontos fracos**
- **A vantagem que a revisão 2 lhe dava (OAuth e jobs para o Spotify) desapareceu.**
- Continua com dois deployables, CORS e a **injeção manual de meta tags** para as prévias de compartilhamento.
- A JVM pesa em hospedagem barata.
- Sinal de portfólio redundante com NPDev e NanoSplit.
- Afasta contribuidores de JavaScript.

**Cronograma:** M0 1 sem · **M1 5,5** · M2 8,5 · M3 12 · M4 14 semanas (cerca de 170 h)

**Nota: 6,00** (Encaixe 6 · Velocidade 6 · Portfólio 6 · Contribuidores 5 · Instância própria 5 · Manutenção 9)

---

### S7. Phoenix LiveView (Elixir) + PostgreSQL ("o curinga")

**Pontos fortes**
- Spoiler impossível por construção, porque o servidor renderiza o estado.
- PubSub para revelar a palavra a todos ao mesmo tempo.
- Oban para jobs; muito distinto num portfólio.

**Pontos fracos**
- Linguagem nova para você.
- **O WebSocket cai** quando o celular vai para segundo plano, o que é frequente agora que o ouvinte sai da página para ouvir.
- PWA desajeitado; poucos contribuidores.

**Cronograma:** M0 1 sem · **M1 7,5** · M2 11 · M3 14,5 · M4 17 semanas (cerca de 205 h)

**Nota: 5,70** (Encaixe 6 · Velocidade 4 · Portfólio 6 · Contribuidores 4 · Instância própria 6 · Manutenção 8)

---

### S8. App nativo (Expo / React Native) + backend

**Pontos fortes**
- Push nativo confiável.
- Estar nas lojas impressiona leigos.

**Pontos fracos**
- **Com "só links", um app nativo não tem o que acrescentar.** A função dele seria abrir outros apps, o que a web faz.
- A web continua obrigatória para quem recebe o link.
- É incompatível com instâncias próprias.
- Custa US$ 99/ano.

**Cronograma:** M0 1 sem · **M1 8** · M2 12 · M3 16 · M4 18 semanas (cerca de 215 h, mais US$ 99/ano)

**Nota: 4,00** (Encaixe 3 · Velocidade 3 · Portfólio 6 · Contribuidores 6 · Instância própria 2 · Manutenção 6)

---

### Consideradas e descartadas

| Opção | Por que ficou de fora |
|---|---|
| **Firebase (Firestore)** | O domínio é relacional, o lock-in é total e controlar o acesso por tempo com regras por documento é frágil. |
| **Flutter (web + mobile)** | Desenha em canvas: SEO, prévias de compartilhamento e acessibilidade ruins. |
| **Laravel ou Rails + Inertia** | Muito produtivos, mas exigiriam uma linguagem nova sem ganho de mercado claro para você. |
| **Go + HTMX / templ** | **Ficou mais interessante com o escopo enxuto** (um binário, HTML no servidor, instância trivial). Mesmo assim, a animação e a lógica de links no cliente viram JavaScript solto, e o sinal de portfólio é médio. É uma boa alternativa "minimalista" se a sua prioridade for operação, não portfólio. |
| **.NET** | Os mesmos prós e contras do S6, sem a sua fluência em Java. |
| **Microsserviços, Kubernetes, event sourcing** | Superengenharia, ainda mais evidente num produto pequeno de propósito. |

---

## 7. Ranking

### 7.1 Matriz comparativa

| # | Stack | Encaixe (25) | Velocidade (15) | Portfólio (20) | Contribuidores (10) | Instância própria (20) | Manutenção (10) | **Nota** | M1 | M2 | M4 | Horas |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | **S2** Next.js + Postgres + Drizzle | 8 | 8 | 8 | 9 | 9 | 6 | **8,10** | 4,5 | 7 | 12 | ~145 |
| 2 | **S3** SvelteKit + Postgres | 9 | 7 | 6 | 7 | 9 | 7 | **7,70** | 5 | 7,5 | 12,5 | ~150 |
| 3 | **S5** Astro + ilha Svelte | 8 | 7 | 6 | 7 | 9 | 8 | **7,55** | 5 | 7,5 | 12,5 | ~150 |
| 4 | **S4** Nuxt + Postgres | 8 | 7 | 6 | 7 | 9 | 7 | **7,45** | 5 | 7,5 | 12,5 | ~150 |
| 5 | **S1** Next.js + Supabase | 7 | 8 | 7 | 7 | 6 | 6 | **6,85** | 4 | 6,5 | 11,5 | ~140 |
| 6 | **S6** SPA + Spring Boot | 6 | 6 | 6 | 5 | 5 | 9 | **6,00** | 5,5 | 8,5 | 14 | ~170 |
| 7 | **S7** Phoenix LiveView | 6 | 4 | 6 | 4 | 6 | 8 | **5,70** | 7,5 | 11 | 17 | ~205 |
| 8 | **S8** Expo nativo + web | 3 | 3 | 6 | 6 | 2 | 6 | **4,00** | 8 | 12 | 18 | ~215 |

*Os marcos estão em semanas acumuladas, a cerca de 12 h/semana. Duas casas decimais servem só para permitir conferir a conta; a precisão real é de ±0,5.*

**Mudança em relação à revisão 2** (efeito de "só links e zero cadastro"):

| Stack | Rev. 2 | Rev. 3 | Por quê |
|---|---|---|---|
| S2 | 7,95 | **8,10** | Sem autenticação nem Spotify, há menos montagem; a velocidade sobe de 7 para 8 |
| S3 | 7,70 | 7,70 | Sem mudança relevante |
| S5 | 6,90 | **7,55** | Sem contas e sem player, o Sereno virou um site de conteúdo com ilhas; o encaixe sobe de 6 para 8 |
| S4 | 7,45 | 7,45 | Sem mudança relevante |
| S1 | 7,00 | 6,85 | A vantagem do Supabase (Auth, integrações) evaporou; sobram a pausa e a API pública como risco de spoiler |
| S6 | 6,25 | 6,00 | A vantagem de OAuth e jobs para o Spotify desapareceu |
| S7 | 5,70 | 5,70 | Ganhos e perdas se anulam |
| S8 | 4,65 | 4,00 | Um app que só abre outros apps não tem o que acrescentar |

### 7.2 Por que cada nota

#### Critério 1: Encaixe técnico (peso 25)

Itens avaliados:
- **(a)** prévias de compartilhamento com HTML do servidor;
- **(b)** controle de acesso por tempo no servidor;
- **(c)** animação FLIP;
- **(d)** PWA e push anônimo;
- **(e)** i18n;
- **(f)** job leve para push;
- **(g)** simplicidade para "site de conteúdo com poucas ilhas".

| Stack | Nota | Motivo |
|---|---|---|
| S1 | 7 | (a)(d)(e) ✅ e (f) ✅ com `pg_cron`. **(b) ⚠️**: o RLS age por linha, e a API pública do Supabase precisa ser desligada ou blindada para não vazar faixas futuras. (c) ⚠️: o React não tem FLIP nativo. (g) ⚠️: o Supabase adiciona uma peça que o projeto não usa mais. |
| S2 | 8 | (a)(d)(e) ✅. **(b) ✅**: função pura em `packages/core`, chamada no servidor e testável. (f) ⚠️: o cron da Vercel Hobby é diário (o `.ics` compensa); trivial numa VPS. Não leva 9 por (c) e pela superfície do RSC, que é desproporcional para um site deste tamanho (g). |
| S3 | 9 | Tudo que o S2 tem, mais **(c) excelente** (`animate:flip`), bundles menores e um modelo de servidor e cliente simples (g). (e) ⚠️: Paraglide é bom, mas menos maduro. |
| S4 | 8 | (c) ✅ `<TransitionGroup>`, **(e) é o melhor da lista** e (f) ✅ com tarefas do Nitro. Fica abaixo do S3 pelo runtime maior e por um fluxo servidor/cliente menos explícito (auto-imports e o payload `__NUXT__`), que pede atenção extra para nada vazar antes de R. |
| S5 | 8 | **(a)(g) excelentes**, porque é exatamente o caso de uso do Astro. (c) ✅ via ilha Svelte. (b) ✅ em modo servidor. (e) ✅ com i18n de rotas embutido. (d)(f) ⚠️: PWA por integração e nenhum job embutido. Não leva 9 pelas duas mentalidades no mesmo código. |
| S6 | 6 | (b)(f) **excelentes** com Spring e `@Scheduled`, mas **(a) ❌ por padrão** (injetar meta tags por playlist é trabalho extra num requisito essencial), (c) ⚠️ React e (g) ❌: dois serviços para um site pequeno. |
| S7 | 6 | **(b) perfeito** (o servidor renderiza) e (f) excelente com Oban. Porém (d) ⚠️: o WebSocket cai **exatamente quando o ouvinte sai para o app de música**, o que agora é o fluxo principal. PWA desajeitado. |
| S8 | 3 | (a) ❌: a web continua obrigatória para as prévias e para quem recebe o link. Abrir outros apps é algo que a web já faz. Duplica superfícies sem ganho. |

#### Critério 2: Velocidade até o produto útil (peso 15)

Este critério reflete as semanas até o M2 no seu perfil: você já usa React, Vite e TypeScript, mas ainda não App Router, Svelte, Astro, Vue nem Elixir.

| Stack | Nota | Motivo |
|---|---|---|
| S1 | 8 | Cerca de 6,5 semanas. Banco e `pg_cron` prontos, mas, sem contas, sobra pouca vantagem real sobre o S2, e o trabalho de blindar o RLS e a API pública come parte do ganho. |
| S2 | 8 | Cerca de 7 semanas. **Sem auth nem Spotify, a montagem que pesava na revisão 2 sumiu.** Resta a curva do App Router (cerca de 1 semana). |
| S3 | 7 | Cerca de 7,5 semanas. O Svelte é novo, mas pequeno, e o código mais curto compensa parte da curva. |
| S4 | 7 | Cerca de 7,5 semanas. O Vue é novo, mas as convenções aceleram depois da curva. |
| S5 | 7 | Cerca de 7,5 semanas. Astro e Svelte são dois aprendizados, mas o escopo é exatamente o que o Astro faz rápido. |
| S6 | 6 | Cerca de 8,5 semanas. O backend sai rápido, mas há dois projetos e a injeção de meta tags. |
| S7 | 4 | Cerca de 11 semanas. Elixir, OTP e LiveView do zero. |
| S8 | 3 | Cerca de 12 semanas. App, web obrigatória e lojas. |

#### Critério 3: Valor de portfólio (peso 20)

Este critério mede o sinal **novo** para um GitHub que já mostra Java/Spring, Python/FastAPI e engenharia de plataforma.

| Stack | Nota | Motivo |
|---|---|---|
| S1 | 7 | React e Next são o mais pedido em vagas de produto. Mas "Next + Supabase" é o projeto de portfólio mais comum, e aqui o Supabase seria quase decorativo. |
| S2 | 8 | O mesmo sinal de mercado, **mais arquitetura visível**: núcleo puro com calendário, revelação e links testados por propriedades e tabelas de casos, modelo de ameaça, ADRs e uma instância com zero configuração. Não leva 9 porque Next é "esperado", não diferenciador. |
| S3 | 6 | Mostra gosto técnico, mas a demanda de vagas é bem menor, sobretudo na América Latina. |
| S4 | 6 | O Vue tem demanda razoável no Brasil, mas menor que a do React. |
| S5 | 6 | **Agora é uma escolha defensável** (a ferramenta certa para um site de conteúdo), o que um revisor técnico reconhece. A demanda de vagas por Astro é pequena. |
| S6 | 6 | Forte para vagas enterprise, mas redundante com NPDev e NanoSplit. |
| S7 | 6 | Muito distinto, mas o mercado é pequeno. |
| S8 | 6 | Um app na loja impressiona leigos, mas um app que só abre outros apps levanta a pergunta "por que existe?" num revisor técnico. |

#### Critério 4: Amigável a contribuidores (peso 10)

| Stack | Nota | Motivo |
|---|---|---|
| S1 | 7 | Popular, mas rodar localmente exige Supabase CLI e Docker. |
| S2 | 9 | A stack mais popular, com **`docker compose up` e um único Postgres**. O núcleo puro facilita PRs pequenos. Casos novos de links (um navegador, um formato de URL) viram PRs de uma linha na tabela de testes. |
| S3 | 7 | O Svelte é querido e fácil de ler, mas o público é menor. |
| S4 | 7 | Idem para o Vue, e os auto-imports confundem. |
| S5 | 7 | O Astro é popular, mas convivem duas mentalidades. |
| S6 | 5 | Duas linguagens e dois toolchains. |
| S7 | 4 | O público de Elixir é pequeno. |
| S8 | 6 | React Native é popular, mas o build nativo afasta a contribuição casual. |

#### Critério 5: Instância própria (peso 20)

O que uma pessoa semi-técnica precisa fazer, agora **sem nenhuma chave de API**:
1. clonar o repositório;
2. publicar com HTTPS;
3. ter as migrations e os segredos gerados sozinhos;
4. manter no ar;
5. pagar zero ou quase.

| Stack | Nota | Motivo |
|---|---|---|
| S1 | 6 | Na nuvem é fácil (Vercel + integração do Supabase), mas as migrations exigem CLI ou integração com GitHub, o plano gratuito **pausa após 7 dias sem uso** (uma playlist encerrada sai do ar até alguém reativar) e autohospedar num servidor próprio exige a pilha inteira do Supabase. |
| S2 | 9 | **Dois caminhos simples:** (1) botão de deploy da Vercel com Neon pelo marketplace (a variável `DATABASE_URL` é preenchida sozinha; o banco hiberna e acorda sem intervenção); (2) `docker compose up` com app, Postgres e Caddy (HTTPS automático) numa VPS de cerca de US$ 5/mês. Segredo, chaves VAPID e migrations são automáticos. Perde 1 ponto pelo cron diário da Vercel Hobby e pelas peculiaridades de autohospedar o Next. |
| S3 | 9 | Idem ao S2, via `adapter-vercel` ou `adapter-node`. |
| S4 | 9 | Idem, com os presets do Nitro. |
| S5 | 9 | Idem, com os adaptadores do Astro. |
| S6 | 5 | Dois serviços e nenhum botão de deploy gratuito equivalente. A JVM sofre em planos que hibernam, e a VPS precisa de cerca de 1 GB de RAM. |
| S7 | 6 | Uma imagem Docker e um Postgres numa VPS são simples, mas não há opção gratuita de um clique, e a configuração de release é estranha para leigos. |
| S8 | 2 | Cada instância precisaria do próprio app nas lojas. Na prática, inviável. |

#### Critério 6: Manutenção de longo prazo (peso 10)

| Stack | Nota | Motivo |
|---|---|---|
| S1 | 6 | O Next muda bastante e tem histórico de CVEs graves no RSC. O Supabase muda políticas da plataforma. |
| S2 | 6 | As mesmas mudanças do Next. Postgres e Drizzle são estáveis. Sem biblioteca de autenticação, há uma dependência a menos para atualizar. |
| S3 | 7 | O Svelte 5 está estável, mas o SvelteKit 3 traz uma migração no horizonte. |
| S4 | 7 | O Nuxt 4 está estável, e o Nuxt 5 vem com transição anunciada. |
| S5 | 8 | O Astro é conservador com quebras e há pouco JavaScript a manter. |
| S6 | 9 | Spring Boot e Java LTS: o ecossistema mais estável da lista. |
| S7 | 8 | Phoenix e Elixir são estáveis. |
| S8 | 6 | SDKs do Expo e políticas das lojas mudam todo ano. |

### 7.3 Como o ranking muda conforme o objetivo

- **Se o único objetivo for chegar a 1º de dezembro:** S1 ou S2, praticamente empatados.
- **Vagas de produto, front-end ou full-stack TypeScript:** S2.
- **Capricho técnico e produto mais leve possível:** S3 (SvelteKit) ou S5 (Astro com ilha Svelte). A escolha entre os dois depende de você preferir "um framework só" (SvelteKit) ou "HTML por padrão" (Astro).
- **Operação mínima, portfólio secundário:** Go + HTMX (descartado acima, mas legítimo nesse cenário).
- **Vagas de arquitetura enterprise Java:** o S6 sobe, mas a história "arquiteto sênior que entrega produto de consumo enxuto" vale mais do que "mais um Spring Boot".

---

## 8. Recomendação e arquitetura proposta

**Stack:** S2, ou seja, Next.js 16 + TypeScript + PostgreSQL + Drizzle, sem biblioteca de autenticação.

```
sereno/
├── apps/web/              # Next.js: páginas do ouvinte e do criador, API, imagens OG, PWA
├── packages/core/         # domínio puro, sem framework:
│   ├── calendar/          #   release_at, fusos, modo fixo/por ouvinte, day_length
│   ├── reveal/            #   tokenização (Intl.Segmenter), permutação, estado(t), next_change_at
│   ├── clock/             #   relógio injetável (real, fixo, acelerado)
│   ├── links/             #   parse/normalização de URLs YouTube/Spotify + geração dos botões por SO/navegador
│   └── ics/               #   geração do calendário com alarmes, sem spoiler
├── packages/db/           # schema Drizzle + migrations (rodam na inicialização)
├── docs/
│   ├── adr/               # 0001-stack, 0002-modelo-anti-spoiler, 0003-so-links-zero-cadastro
│   └── self-hosting.md    # Vercel+Neon (um clique) ou VPS+Docker (um comando)
├── docker-compose.yml     # app + postgres + caddy (HTTPS automático)
├── .env.example           # obrigatória: DATABASE_URL. Opcionais: CREATOR_INVITE_CODE, PUBLIC_URL
└── .github/workflows/     # lint, typecheck, vitest, playwright, lighthouse
```

**Modelo de dados mínimo:**
- `playlists`: slug, hash do token de edição, título, fuso, horário de liberação, data inicial, `calendar_mode`, `day_length`, visibilidade.
- `tracks`: posição, `youtube_id`, `youtube_start`, `youtube_music` (booleano), `spotify_id` (pelo menos um dos IDs), título, artista, capa, `last_checked_at`, `link_status`.
- `track_notes`: comentário, permutação e ordem de assentamento (nunca expostas).
- `track_texts`: tipo (`lyrics`, `translation` ou `chords`), idioma, corpo.
- `listeners`: token anônimo e início no modo presente.
- `push_subscriptions`: anônimas, por playlist.
- `instance_settings`: segredo da instância e chaves VAPID, gerados na primeira inicialização.

**Princípios inegociáveis:**
1. A liberação é decidida apenas no servidor.
2. O relógio é injetável.
3. **Nada que revele a faixa** (texto, ordem, link, título, capa) vai ao cliente antes de R.
4. Zero chaves obrigatórias.
5. A lógica de links é pura e coberta por uma tabela de casos.

**Licença:** MIT, para máxima adoção e clareza no portfólio.

---

## 9. Cronograma detalhado da stack recomendada (com a rota do advento)

Este calendário real inclui **cerca de 3 semanas de folga** pelas festas de fim de ano e antecipa a experiência do ouvinte para chegar a 1º de dezembro.

| Semana | Datas | Entregas | Marco |
|---|---|---|---|
| 1 | 02–08/nov | **Spikes.** (1) **Matriz de abertura de links:** Android (Chrome e Brave) e iPhone (Safari e Brave), com e sem os apps do Spotify e do YouTube, mais os navegadores do WhatsApp, Instagram e Telegram. Testar: link universal do Spotify, link universal e *intent* do YouTube, *intent* para o Brave, `youtube://` no iOS e permanência no navegador. (2) Reprodução em segundo plano no Brave. (3) Protótipo do embaralhamento com relógio acelerado. **Critério de decisão:** a animação ficou bonita? | **M0** |
| 2 | 09–15/nov | Monorepo; `packages/core` (calendário, revelação, relógio, **links com a tabela de casos do spike**) com Vitest e fast-check; schema Drizzle; `docker compose`; CI; geração automática do segredo da instância | |
| 3 | 16–22/nov | Página do ouvinte: os quatro botões com detecção de sistema e navegador, preferência lembrada, aviso para navegadores embutidos, momento da liberação; contagem regressiva; histórico; faixas futuras fechadas | |
| 4 | 23–29/nov | Interface do embaralhamento (FLIP e movimento reduzido); meta tags e imagem OG sem spoiler; manifest da PWA; deploy e domínio; **playlist do advento criada por JSON** | **M1-advento (30/nov)** |
| 5–6 | 30/nov–13/dez | Criador sem conta: colar o link, validar e normalizar, metadados via oEmbed (e, para o Spotify, pré-preenchimento do artista), link opcional da outra plataforma, comentário, reordenação, calendário; link de edição e "Minhas playlists neste aparelho"; código de convite e limite por IP. Enquanto isso, o advento roda em produção com amigos e família. | **M1** |
| 7–9 | 14/dez–03/jan | (capacidade reduzida) **`.ics` com alarmes**, interface em pt/es/en, correções a partir do uso no advento | |
| 10–11 | 04–17/jan | Modo presente (calendário por ouvinte); push anônimo (VAPID automático) com job de liberação; letra e tradução; denúncia e remoção; revalidação de links quebrados | **M2** |
| 12–14 | 18/jan–07/fev | Playwright E2E, Lighthouse, acessibilidade, README com GIF, ADRs, demo com relógio acelerado; **`docs/self-hosting.md`, botão de deploy e um teste de instalação feito por outra pessoa**; lançamento público | **M3 (~07/fev)** |
| 15–16 | 08–21/fev | Cifras (ChordPro com transposição); opcionais: embed no computador e "sugerir o link equivalente" | **M4** |

**Se a semana 4 apertar,** corte nesta ordem: imagem OG dinâmica (passe a estática), botão "Abrir no Brave" (fica o "Copiar link"), aviso de navegador embutido. **Nunca corte** o modelo anti-spoiler nem os botões de app e navegador.

---

## 10. Próximos 7 dias

1. **Decidir:** (a) qual vaga ou objetivo de portfólio é prioridade (§7.3); (b) se o 1º de dezembro é uma meta.
2. **Spike da matriz de links:** uma página HTML estática com os botões candidatos (cada variante de link e *intent*) e um formulário para anotar o resultado, testada nos aparelhos e navegadores listados. **É o teste mais importante da revisão 3**, porque define o módulo `links`.
3. **Protótipo do embaralhamento** com relógio acelerado.
4. **Escrever os ADRs** 0001 (stack), 0002 (anti-spoiler) e 0003 (só links, zero cadastro), além do README e do `LICENSE`.

---

## Fontes consultadas (em 28/10/2026)

- YouTube oEmbed (testado sem chave em 28/10/2026): `https://www.youtube.com/oembed?url=…&format=json` devolve título, canal e miniatura.
- Spotify oEmbed (testado sem chave em 28/10/2026): `https://open.spotify.com/oembed?url=…` devolve título e capa, sem artista; a página pública da faixa traz `og:description` (artista · álbum · ano) e `music:duration`.
- Techloy, bloqueio do YouTube em segundo plano em navegadores e a resposta do Brave (jan–fev/2026): https://www.techloy.com/youtube-blocked-background-play-for-free-users-heres-how-brave-browser-lets-you-bypass-it/
- Brave Community, abrir links de outros apps no Brave para iOS (esquemas de URL instáveis): https://community.brave.com/t/opening-links-from-external-apps-in-brave-ios-app-again/532675
- Brave Community, x-callback-url no iOS: https://community.brave.com/t/brave-browser-x-callback-urls-no-longer-working-on-ios/40146
- YouTube API Services, Developer Policies (III.I.9; valem para clientes da API e players embutidos, não para links): https://developers.google.com/youtube/terms/developer-policies
- Spotify, Developer Policy (vale para apps registrados; o Sereno não registra app): https://developer.spotify.com/policy
- Spotify, guia de migração do modo de desenvolvimento (fev/2026), motivo de não usar a API: https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide
- MDN, `Intl.Segmenter`: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Segmenter
- MDN, Clipboard API: https://developer.mozilla.org/en-US/docs/Web/API/Clipboard_API
- Datadog Security Labs, CVE-2025-55182 (React2Shell): https://securitylabs.datadoghq.com/articles/cve-2025-55182-react2shell-remote-code-execution-react-server-components/
- Supabase, limites do plano gratuito e pausa por inatividade (fonte secundária; confira em supabase.com/pricing): https://www.cloudzero.com/blog/supabase-pricing/
- Versões de Next.js, Nuxt e SvelteKit (agregador): https://releases.sh/collections/frontend-frameworks
- Lei 9.610/1998 (direitos autorais, Brasil): https://www.planalto.gov.br/ccivil_03/leis/l9610.htm

*O comportamento de links universais, App Links e da reprodução em segundo plano no Brave muda com versões de sistema, de navegador e de apps. A matriz da §4.2 deve ser revalidada antes de cada marco.*
