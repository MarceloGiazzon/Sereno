# Site de playlist com uma faixa liberada por dia — análise e plano de implementação

## Resumo da ideia

Um site mobile-first para compartilhar playlists em que **apenas uma faixa é liberada por dia**. O criador pode escrever um comentário para cada faixa. O ouvinte só vê esse comentário nas **24 horas que antecedem a liberação**, com as palavras embaralhadas, e uma animação (CSS/JS) muito lenta vai reordenando-as até que, no momento da liberação, o texto esteja 100% na ordem correta. Cada faixa também teria espaço para letra (e, no futuro, cifras), no idioma original e em uma tradução. Um recurso desejado: tocar com a tela bloqueada.

## Avaliação

A graça não está em tocar música (isso já existe em todo lugar), e sim na **escassez e no ritual**: uma faixa por dia, o comentário se organizando devagar, a expectativa pela próxima. É uma mecânica no estilo Wordle, e o comentário embaralhado é o diferencial mais autoral.

Caso de uso forte: **playlist de presente** (por exemplo, 30 músicas para alguém, uma por dia, cada uma com seu comentário).

## Decisões de produto antes de codar

- **Calendário fixo ou por ouvinte?**
  - Fixo: todo mundo recebe a faixa 3 no mesmo dia, o que cria experiência coletiva.
  - Por ouvinte: o dia 1 começa quando a pessoa entra, o que é melhor para presentes e para quem chega atrasado.
  - Dá para oferecer as duas opções por playlist.
- **Fuso e horário de liberação:** definir um fuso por playlist (ex.: 00:00 em America/Sao_Paulo).
- **Fim da playlist:** prever um "modo arquivo", com todas as faixas liberadas.

## Segurança do desbloqueio

Regra de ouro: **o servidor nunca envia ao navegador o que ainda está bloqueado.** Se o ID da faixa, a letra ou o comentário vierem no JSON, qualquer pessoa vê tudo no inspetor do navegador.

- Calcular `release_at` no servidor e filtrar a resposta (com Supabase, usar Row Level Security).
- Os dados bloqueados nem saem do banco para o cliente.

## Comentário embaralhado com reordenação lenta

- O servidor devolve as palavras já numa ordem parcial, calculada a partir de quanto das 24h já passou.
- Forma simples: gerar uma permutação determinística (seed = id da faixa) e, a cada instante, deixar `k = floor(progresso × N)` palavras na posição correta.
- O cliente anima apenas a diferença entre o estado atual e o próximo, usando a técnica **FLIP** (medir posições, aplicar `transform`, deixar a transição CSS rodar).
- "Muito lenta" na prática = **eventos discretos**: a cada X minutos uma palavra vai para o lugar certo, com transição de 2 a 3 segundos.
  - Quem está com a página aberta vê acontecer ao vivo.
  - Quem volta depois já encontra o novo estado.
- O segredo protegido é a ordem das palavras, não as palavras em si.

## Player e tela bloqueada

Resposta honesta: **possível, mas não garantida, e depende do provedor.**

| Provedor | Como funciona | Tela bloqueada |
|---|---|---|
| **YouTube (IFrame API)** | Mais simples; sem login; faixa completa | iOS pausa o iframe; Android é inconsistente. Segundo plano é recurso do Premium; contornar viola os termos |
| **Spotify** | Embed toca faixa completa só logado, senão prévias de 30 s. Web Playback SDK exige Premium e funciona mal em navegador mobile | Melhor caminho: usar a Web API para comandar o app do Spotify (Spotify Connect). O app toca em segundo plano e o site só controla. Exige Premium e aprovação do app |
| **Deezer** | Widget costuma dar prévia de 30 s sem login; suporte a SDK vem sendo reduzido | Limitado |
| **Áudio próprio** (`<audio>` + Media Session API + PWA instalado) | Único caminho realmente confiável, com controles na tela de bloqueio | Funciona, mas só serve para conteúdo próprio ou autorizado |

**Recomendação:** começar com YouTube e botões "abrir no Spotify/YouTube Music" como plano B; deixar o Spotify Connect para uma segunda fase. Conferir a documentação atual de cada provedor, pois as regras mudam com frequência.

## Letras, tradução e cifras

Atenção: **letras e cifras são protegidas por direito autoral**, e a tradução é obra derivada. Publicar sem licença é arriscado (esta análise não é aconselhamento jurídico).

Caminhos possíveis:

- **MVP:** campos de letra preenchidos pelo criador apenas para conteúdo próprio ou de domínio público, com links para fontes externas (como o Cifra Club) nas demais faixas.
- **Depois:** licenciar via Musixmatch ou LyricFind, que oferecem isso para aplicativos.

A estrutura de dados já pode prever múltiplos idiomas (`lang` + texto), mesmo que a exibição venha depois.

## Stack sugerida

- **PWA mobile-first** com SvelteKit, Next.js ou Astro, hospedado na Vercel ou Cloudflare.
- **Supabase** (Postgres + auth + RLS):
  - `playlists`: slug, dono, data de início, fuso
  - `tracks`: posição, provedor, id externo, `release_at`
  - `track_texts`: comentário, letra, idioma
- **Metadados automáticos:** o criador cola o link e o sistema busca título e capa via oEmbed (YouTube e Spotify não exigem autenticação para isso).
- **Web Push** para avisar "a faixa de hoje saiu". No iOS só funciona com o PWA instalado (16.4+), mas é o maior motor de retorno diário.
- **Sem cron:** o estado é calculado na hora da leitura, a partir de `release_at`.

## Roteiro

1. **MVP:** uma playlist, YouTube, desbloqueio no servidor, comentário embaralhado com animação, PWA.
2. **Versão 2:** Spotify, push, letra e tradução escritas pelo criador, página de compartilhamento com imagem de pré-visualização.
3. **Versão 3:** letras licenciadas, cifras, contas de usuário, modo presente.

## Próximo passo sugerido

Montar um protótipo em HTML/JS do recurso mais característico, o **comentário embaralhado que se reorganiza lentamente**, para validar o ritmo da animação antes de investir no resto.
