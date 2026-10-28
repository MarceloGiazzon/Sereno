# Análise de produto: playlist com uma faixa liberada por dia

## 1. Resumo executivo

A ideia tem potencial porque não é apenas mais um lugar para compartilhar playlists. O diferencial é **transformar a escuta em um ritual distribuído no tempo**: uma faixa por dia, um comentário do curador que se revela progressivamente e a expectativa pelo próximo lançamento.

A proposta combina três elementos:

- **Curadoria pessoal:** a seleção e o contexto de quem criou a playlist importam tanto quanto a música.
- **Expectativa temporal:** o ouvinte não recebe tudo de uma vez; ele tem um motivo para voltar amanhã.
- **Contexto emocional e editorial:** comentários, letras autorizadas, traduções e, no futuro, cifras podem aprofundar a relação com cada faixa.

A recomendação é criar um produto próprio, mas não tentar substituir Spotify, YouTube ou Deezer. O site deve controlar a experiência de descoberta, os comentários e o calendário, enquanto os serviços musicais continuam sendo os provedores de reprodução.

## 2. Conceito do produto

Uma playlist é uma sequência de faixas que são liberadas de acordo com um calendário definido pelo criador. A pessoa pode ver que há outras faixas a caminho, mas só consegue ouvir a faixa do dia. Antes de cada lançamento, o comentário do curador aparece embaralhado e passa a ficar legível gradualmente nas 24 horas anteriores à liberação.

Exemplo de playlist: *Canções para atravessar a madrugada* — uma coleção de 12 faixas, com uma música nova por dia. O ouvinte acompanha o progresso, lê o comentário revelado, escuta a faixa e volta no dia seguinte para descobrir o próximo capítulo.

### Princípio de experiência

O produto precisa preservar a sensação de ritual. A interface deve ser íntima, clara e simples, com pouco ruído visual. A música, a mensagem e a contagem regressiva devem ser os elementos principais.

## 3. Experiência do ouvinte

A página de uma playlist pode conter:

1. **Identidade da playlist:** título, descrição, criador e capa.
2. **Faixa liberada:** título, artista, arte disponível e player ou link oficial para ouvir.
3. **Comentário do curador:** texto revelado progressivamente; depois da liberação, fica completamente legível.
4. **Próximo lançamento:** contagem regressiva baseada no horário oficial da playlist.
5. **Histórico:** faixas já liberadas, com seus comentários e conteúdos complementares.
6. **Compartilhamento:** URL simples para enviar a playlist a outras pessoas.

As faixas futuras podem aparecer como capítulos ainda fechados. Isso ajuda a transmitir a continuidade da experiência, sem permitir que o visitante acesse antecipadamente o conteúdo protegido pela regra de lançamento.

### Exemplo de texto de interface

- “Faixa liberada hoje”
- “Uma nova música. Uma nova parte da história.”
- “A próxima faixa chega em…”
- “Uma mensagem a caminho”

O site deve deixar claro quando uma faixa estará disponível, sem transformar a contagem regressiva em um elemento excessivamente chamativo.

## 4. Reprodução musical e integração com plataformas

A arquitetura deve tratar cada serviço musical como um provedor diferente. O site armazena o título, o artista, o serviço, o identificador ou URL oficial e o horário de liberação, mas não extrai nem hospeda áudio das plataformas sem autorização.

| Serviço | Estratégia inicial | Limitações e cuidados |
|---|---|---|
| YouTube | Player oficial incorporado por iframe, quando adequado | A experiência e os controles são os do player do YouTube. O comportamento em segundo plano não deve ser prometido como universal. |
| Spotify | Embed oficial da faixa ou link para abrir no aplicativo | O Web Playback SDK tem condições de uso específicas; a documentação informa que ele não pode ser usado em projetos comerciais sem aprovação prévia por escrito do Spotify. |
| Deezer | Investigar e validar as opções oficiais de incorporação disponíveis antes de implementar | Não prometer compatibilidade até confirmar a integração, os direitos e as condições vigentes. |

A palavra “weezer” mencionada na ideia pode significar o artista Weezer ou ter sido uma referência ao Deezer; esta análise considera Deezer como hipótese, mas isso deve ser confirmado antes de fechar os requisitos.

### Princípio técnico

Criar uma interface interna uniforme, por exemplo, um componente `TrackPlayer`, com um adaptador por provedor. Assim, a página e as regras de desbloqueio não precisam conhecer os detalhes de cada plataforma.

**Importante:** começar com players e links oficiais reduz a complexidade. Não tentar juntar, extrair ou retransmitir conteúdo musical protegido por fora dos mecanismos autorizados dos serviços.

## 5. Reprodução com a tela bloqueada

Essa funcionalidade é desejável e vale um teste técnico antecipado. Não é totalmente impossível reproduzir áudio em segundo plano na web, mas não há garantia geral para todos os navegadores, celulares e players incorporados.

### Caminho A — abrir o aplicativo musical

O usuário toca em “Ouvir” e abre a música no Spotify, YouTube ou outro serviço. É a opção mais simples para a primeira versão, porque a reprodução fica sob controle do aplicativo de origem.

### Caminho B — site instalável (PWA)

Uma Progressive Web App pode ser instalada na tela inicial. A API Media Session permite registrar título, artista, capa e ações de reprodução para integrar controles aos mecanismos de mídia do sistema operacional, inclusive em algumas telas bloqueadas. O suporte varia por navegador e plataforma e não obriga um player incorporado a continuar reproduzindo.

### Caminho C — reprodução própria licenciada ou aplicativo nativo

Se a reprodução contínua dentro do próprio produto se tornar indispensável, avaliar uma solução com licenças apropriadas e, possivelmente, um aplicativo nativo. Essa opção aumenta de forma significativa a complexidade, o custo e as exigências operacionais e jurídicas.

### Teste recomendado

Antes de construir o restante do produto, testar com celulares e serviços reais:

1. Iniciar a reprodução após uma ação explícita do usuário.
2. Bloquear a tela e verificar se o áudio continua.
3. Testar pausa, retomada e controles da tela bloqueada.
4. Repetir os testes em Android e iPhone, com os navegadores e serviços que serão suportados.

A API Media Session melhora a integração com os controles do dispositivo, mas não garante, por si só, reprodução em segundo plano. A política do navegador, o sistema operacional e o player utilizado continuam influenciando o resultado.

## 6. Comentário que se revela em 24 horas

Esse mecanismo pode se tornar a assinatura do produto. Cada faixa teria um comentário completo, escrito pelo curador. A partir de 24 horas antes do lançamento, o site mostraria as palavras em uma organização embaralhada, que evolui até chegar à ordem correta no instante da liberação.

### Estados sugeridos

- **Antes das 24 horas anteriores:** comentário oculto.
- **24 horas antes:** começa a revelação.
- **Durante o período:** as palavras mudam gradualmente de posição e se aproximam de suas posições finais.
- **No horário da faixa:** texto 100% legível e faixa liberada.

A progressão pode combinar posição, opacidade e pequenos deslocamentos com transições CSS e cálculo de etapas em JavaScript. Não é necessário manter uma animação de alta frequência por 24 horas: o estado deve ser calculado com base no horário atual sempre que a página carregar ou voltar a ficar visível. Assim, a pessoa que entrar poucas vezes também verá o grau correto de revelação.

### Regra de segurança

**O comentário original e a ordem final das palavras não devem ser enviados ao navegador antes da liberação.** O servidor deve retornar somente a representação que pode ser exibida naquele instante. Caso o texto completo seja enviado no HTML, em um JSON ou em uma chamada de API, qualquer pessoa poderá inspecionar os dados e descobrir a mensagem antecipadamente.

Mesmo com isso, o significado pode ser deduzido se as palavras estiverem visíveis. O objetivo é criar suspense e uma experiência estética, não garantir um segredo criptográfico.

### Acessibilidade

- Oferecer uma opção para reduzir ou desativar movimento.
- Evitar flashes, tremores excessivos ou mudanças rápidas demais.
- Garantir uma alternativa compreensível para leitores de tela.
- Não depender apenas da animação para comunicar a data de liberação.

## 7. Letras, traduções e cifras

No futuro, cada faixa pode oferecer uma área editorial com:

- letra no idioma original;
- tradução para um idioma escolhido;
- notas do curador sobre versos e contexto;
- cifras, tonalidade e acordes, em uma fase posterior.

Uma organização possível é usar abas “Original”, “Tradução” e “Cifras”. A tradução deve indicar claramente o idioma de destino e, se necessário, sua autoria ou fonte.

### Direitos autorais

A incorporação de um player oficial **não significa que o site tenha automaticamente autorização para reproduzir a letra integral ou publicar sua tradução**. A Lei brasileira nº 9.610/1998 trata de direitos autorais e prevê autorização prévia e expressa para modalidades de uso como reprodução e tradução, ressalvadas as disposições legais aplicáveis ao caso concreto.

Para o MVP, a recomendação é publicar comentários originais dos curadores, metadados e links para os players oficiais. Letras completas, traduções e cifras devem entrar depois de verificar licenciamento, autorização, domínio público ou outras bases legais aplicáveis. Não copiar letras de outros sites como atalho.

Essa etapa exige análise jurídica específica antes de qualquer monetização ou publicação em escala.

## 8. Arquitetura sugerida para o MVP

Uma stack enxuta e evolutiva poderia ser:

- **Frontend:** Next.js, TypeScript e CSS/Tailwind, com foco mobile first.
- **Dados e autenticação:** Supabase e PostgreSQL.
- **Backend:** rotas de servidor para validar horários, acesso e visibilidade do conteúdo.
- **Hospedagem:** Vercel para a aplicação e Supabase para os serviços de dados, ou alternativas equivalentes.
- **PWA:** avaliar após o primeiro protótipo responsivo, principalmente para estudar a experiência instalável e a integração com controles de mídia.

A escolha da tecnologia é uma recomendação inicial, não uma exigência. Uma equipe já familiarizada com outra stack pode usar ferramentas equivalentes.

### Modelo de dados inicial

| Entidade | Campos e responsabilidade |
|---|---|
| `users` | Usuários, perfil e configurações do criador |
| `playlists` | Título, descrição, proprietário, visibilidade e fuso horário |
| `tracks` | Posição, provedor, identificador/URL oficial e data de liberação |
| `track_comments` | Comentário do curador, associado a uma faixa |
| `follows` | Relação entre ouvintes e playlists acompanhadas |
| `lyrics` | Conteúdo por idioma, status de autorização e metadados de licenciamento, numa etapa posterior |

### Datas e fuso horário

O horário de liberação deve ser calculado no servidor. Armazenar timestamps de forma consistente e registrar um fuso, como `America/Sao_Paulo`, para definir o calendário da playlist. O navegador pode mostrar a contagem regressiva, mas não pode decidir se uma faixa está liberada.

Não é necessário executar um processo agendado à meia-noite para cada faixa: o backend pode calcular o estado a partir do horário atual e da data cadastrada, desde que aplique a regra de autorização antes de entregar o conteúdo.

### Regra de acesso

Uma faixa está disponível se o horário de referência do servidor for igual ou posterior ao horário de liberação. As consultas e rotas da API devem filtrar conteúdos futuros. A interface deve tratar o estado recebido do servidor como fonte de verdade, sem confiar no relógio ou em parâmetros enviados pelo cliente.

## 9. Escopo do MVP e fases de evolução

### Fase 1 — validação técnica e do conceito

- Criar uma playlist de teste com sete faixas.
- Validar a liberação diária no servidor.
- Implementar a revelação do comentário.
- Testar players oficiais e comportamento com tela bloqueada.
- Convidar um pequeno grupo para usar a playlist durante uma semana.

### Fase 2 — MVP público

- Cadastro de criador.
- Criação e edição de playlists.
- Adição de faixas por links oficiais.
- Programação das datas de liberação.
- Comentários com revelação progressiva.
- Contagem regressiva.
- Histórico das faixas liberadas.
- Compartilhamento por URL.

### Fase 3 — retorno e comunidade

- Seguir playlists.
- Notificações de novas faixas, começando por e-mail.
- Favoritos e histórico pessoal.
- Notificações push como complemento, após avaliar as limitações das plataformas.

### Fase 4 — conteúdo musical aprofundado

- Letras licenciadas ou autorizadas.
- Traduções para idiomas escolhidos.
- Notas por verso.
- Cifras, acordes, tonalidade e transposição, com direitos verificados.
- Avaliar reprodução própria ou aplicativo nativo, se os testes demonstrarem necessidade.

## 10. Como validar se a ideia funciona

A métrica principal não deve ser apenas o número de playlists criadas, mas o retorno do ouvinte ao longo dos dias.

Perguntas de validação:

- A pessoa volta no dia seguinte para descobrir a próxima faixa?
- O comentário progressivo desperta curiosidade ou se torna incômodo?
- Os ouvintes continuam acompanhando depois de cinco ou sete lançamentos?
- Criadores conseguem montar uma playlist sem esforço excessivo?
- A reprodução com os serviços disponíveis é suficientemente fluida?

Começar com poucas playlists curadas, com sete a quatorze faixas, permite testar o ritual sem investir de início em recomendação algorítmica, rede social complexa ou player universal.

## 11. Principais riscos e como reduzi-los

| Risco | Mitigação sugerida |
|---|---|
| A reprodução varia por plataforma ou dispositivo | Usar players oficiais, indicar quando será necessário abrir o aplicativo e testar os casos prioritários. |
| O usuário encontra o comentário antes da hora | Não entregar o texto completo nem a ordem final ao navegador antes da liberação. |
| As pessoas não voltam diariamente | Testar playlists curtas, medir retorno por dia e ajustar o ritmo com base no comportamento observado. |
| Letras e traduções geram problemas jurídicos | Não publicar conteúdo integral sem verificar direitos e obter a autorização necessária. |
| A contagem regressiva diverge por fuso ou relógio local | Validar horários no servidor e definir claramente o fuso da playlist. |
| A animação prejudica acessibilidade ou desempenho | Oferecer redução de movimento e calcular o estágio com base no tempo real, sem animação contínua desnecessária. |

## 12. Recomendação final

Vale produzir um protótipo. O diferencial está menos na quantidade de músicas e mais em **curadoria pessoal, expectativa temporal e contexto emocional**. O comentário que se reorganiza lentamente pode dar personalidade ao produto sem exigir que ele concorra diretamente com os catálogos dos grandes serviços.

A ordem de prioridades recomendada é:

1. Fazer o desbloqueio e a revelação do comentário funcionarem com precisão.
2. Verificar cedo o que é possível fazer com a tela bloqueada nos dispositivos e serviços escolhidos.
3. Validar se os ouvintes realmente retornam a cada dia.
4. Adicionar comunidade e notificações somente quando o ritual básico estiver funcionando.
5. Planejar letras, traduções e cifras como uma etapa própria de licenciamento e conteúdo.

A primeira versão não precisa substituir o aplicativo musical do usuário. Precisa fazer a pessoa pensar: **“Quero voltar amanhã para descobrir qual é a próxima faixa.”**

## Referências oficiais e técnicas

- [YouTube — Embedded Players and Player Parameters](https://developers.google.com/youtube/player_parameters): documentação para incorporar o player do YouTube.
- [Spotify for Developers — Creating an Embed](https://developer.spotify.com/documentation/embeds/tutorials/creating-an-embed): instruções para incorporar faixas, álbuns e playlists.
- [Spotify for Developers — Web Playback SDK](https://developer.spotify.com/documentation/web-playback-sdk): documentação e limitações do player web do Spotify.
- [Spotify for Developers — Getting Started with Web Playback SDK](https://developer.spotify.com/documentation/web-playback-sdk/tutorials/getting-started): inclui observações sobre usos comerciais e requisitos de autenticação.
- [MDN — Media Session API](https://developer.mozilla.org/en-US/docs/Web/API/Media_Session_API): metadados e controles de mídia integrados ao navegador e ao sistema operacional; disponibilidade limitada em parte dos navegadores.
- [Planalto — Lei nº 9.610/1998](https://www.planalto.gov.br/ccivil_03/leis/l9610.htm): legislação brasileira sobre direitos autorais.
- [Câmara dos Deputados — texto atualizado da Lei nº 9.610/1998](https://www2.camara.leg.br/legin/fed/lei/1998/lei-9610-19-fevereiro-1998-365399-normaatualizada-pl.html): referência adicional sobre direitos patrimoniais e autorização para usos como reprodução e tradução.

---

*Documento de análise inicial. As condições técnicas e os termos das plataformas podem mudar; devem ser conferidos novamente antes da implementação. A seção de direitos autorais é uma orientação geral de produto, não um parecer jurídico.*
