# O que falta você fazer

Este guia lista, passo a passo, tudo o que só você pode fazer para o Sereno ficar no ar e pronto para divulgar. O código está pronto e no GitHub. Nenhum passo pede programação.

Faça na ordem. Cada passo diz quanto tempo leva, o que você precisa ter em mãos e como saber que deu certo.

| # | O quê | Tempo | Precisa de |
|---|---|---|---|
| 1 | [Pôr o Sereno no ar na Vercel](#1-pôr-o-sereno-no-ar-na-vercel) | 30 min | Conta no GitHub (você já tem) |
| 2 | [Conferir que funcionou](#2-conferir-que-funcionou) | 10 min | O passo 1 pronto |
| 3 | [Página de privacidade (R-15)](#3-página-de-privacidade-r-15) | 20 min | O passo 1 pronto |
| 4 | [Backup (R-16)](#4-backup-r-16) | 40 min | Este computador (Ubuntu) |
| 5 | [Temas (R-22)](#5-temas-r-22) | 15 min | O passo 1 pronto |
| 6 | [Feed num leitor de verdade (R-19)](#6-feed-num-leitor-de-verdade-r-19) | 15 min | O passo 1 pronto |
| 7 | [Links em celulares de verdade (T00)](#7-links-em-celulares-de-verdade-t00) | 1 a 2 h | Um Android e um iPhone |
| 8 | [Quem modera](#8-quem-modera) | 5 min | Uma decisão |
| 9 | [Contas e convites: Google, Facebook e e-mail (M9, T134)](#9-contas-e-convites-m9-t134) | 1 a 2 h | O passo 1 pronto e o endereço definitivo |

Quando terminar um passo, me diga como foi. Se algo sair diferente do que está escrito, copie a mensagem de erro (ou tire um print) e me mande: não tente consertar sozinho.

---

## Antes de começar: palavras que aparecem aqui

- **Vercel**: a empresa que vai hospedar o Sereno de graça. "Hospedar" é deixar o site ligado num computador deles, acessível pela internet.
- **Neon**: a empresa que guarda o **banco de dados** (onde ficam as playlists, as faixas, os bilhetes). Também é grátis e se liga pela própria Vercel.
- **Deploy**: cada vez que a Vercel pega o código do GitHub e põe uma versão nova no ar. Leva 2 a 4 minutos.
- **Variável de ambiente**: uma configuração que você escreve no painel da Vercel, no formato **nome = valor** (por exemplo `CONTACT_EMAIL = voce@exemplo.com`). O Sereno lê essas configurações quando liga. **Toda vez que você cria ou muda uma, precisa fazer um novo deploy** para ela valer.
- **Terminal**: o programa de linhas de comando do Ubuntu. Abra com **Ctrl + Alt + T**. Para colar um comando nele use **Ctrl + Shift + V** e depois aperte **Enter**.

---

## 1. Pôr o Sereno no ar na Vercel

### 1.1 Gerar a senha dos agendamentos

O Sereno tem tarefas automáticas (mandar o aviso de faixa nova, conferir se os links do YouTube ainda funcionam). A Vercel só deixa elas rodarem se houver uma senha combinada, chamada `CRON_SECRET`.

1. Abra o terminal (**Ctrl + Alt + T**).
2. Cole este comando e aperte Enter:
   ```bash
   openssl rand -hex 24
   ```
3. Vai aparecer uma linha com 48 letras e números, parecida com `3f9a1c…`. **Copie e guarde** num lugar seguro (um gerenciador de senhas ou um arquivo de notas só seu). Você vai colá-la no passo 1.3.

Ninguém precisa digitar essa senha depois: a Vercel a usa sozinha. Se ela vazar, basta gerar outra e trocar.

### 1.2 Criar a conta na Vercel

1. Abra <https://vercel.com/signup>.
2. Escolha **Hobby** (o plano grátis, para uso pessoal).
3. Clique em **Continue with GitHub** e entre com a sua conta do GitHub (`MarceloGiazzon`).
4. Se a Vercel pedir um nome para o seu espaço ("team" ou "scope"), aceite o que ela sugerir.

> **Importante:** o plano Hobby é para uso **pessoal e não comercial**. Se um dia o Sereno virar um serviço pago, será preciso mudar para o plano Pro.

### 1.3 Importar o repositório

1. No painel da Vercel, clique em **Add New…** (canto superior direito) e depois em **Project**.
2. Em **Import Git Repository**, procure **Sereno**.
   - Se ele não aparecer, clique em **Adjust GitHub App Permissions** (ou **Install**), escolha a sua conta, marque **Only select repositories**, selecione **Sereno** e salve. O repositório é privado, por isso a Vercel precisa dessa permissão.
3. Clique em **Import** ao lado de **Sereno**.
4. Na tela seguinte, **não mude** "Framework Preset", "Root Directory" nem "Build and Output Settings". O projeto já diz à Vercel como se montar.
5. Abra a seção **Environment Variables** (clique nela para expandir) e crie estas duas, uma de cada vez (escreva o nome à esquerda, o valor à direita e clique em **Add**):

   | Nome (Key) | Valor (Value) |
   |---|---|
   | `CRON_SECRET` | a linha de 48 caracteres do passo 1.1 |
   | `ENABLE_EXPERIMENTAL_COREPACK` | `1` |

   A segunda faz a Vercel usar a mesma versão da ferramenta de montagem (pnpm) que usamos aqui.
6. Clique em **Deploy**.

**Este primeiro deploy vai falhar, e isso é esperado.** Ainda não existe banco de dados, e o Sereno precisa dele para se montar. Você vai ver uma tela vermelha com algo como "Build Failed" ou um erro citando `DATABASE_URL`. Siga para o 1.4.

### 1.4 Criar o banco de dados (Neon)

1. Volte ao painel do projeto **sereno** na Vercel (clique no nome dele no topo, ou em **Continue to Dashboard**).
2. Clique na aba **Storage**.
3. Clique em **Create Database** (ou **Connect Database**) e escolha **Neon** (aparece como "Serverless Postgres"). Clique em **Continue**.
4. Aceite os termos da Neon, se ela pedir.
5. Nas opções:
   - **Region**: escolha **US East (N. Virginia)**, que aparece como `aws-us-east-1`. Fica perto de onde a Vercel roda o Sereno e deixa tudo mais rápido.
   - **Plan**: o grátis (**Free**).
   - **Name**: pode ser `sereno`.
6. Clique em **Create** (ou **Continue**).
7. Quando ela perguntar a quais **ambientes** ligar o banco (Environments), deixe marcado **só Production**. Desmarque **Preview** e **Development**.

   *Por quê:* toda vez que o Sereno se monta, ele atualiza a estrutura do banco. Se o banco estivesse ligado ao Preview, uma versão de teste podia mexer no banco de verdade.
8. Clique em **Connect**.

A Vercel cria sozinha as variáveis `DATABASE_URL` e `DATABASE_URL_UNPOOLED`. **Não mexa nelas.**

### 1.5 Limitar o gasto do banco (para nunca parar)

O plano grátis da Neon dá 100 horas de processamento por mês. Se acabarem, o banco para até o mês seguinte, e o Sereno fica fora do ar. Para isso não acontecer, limite o tamanho do processamento:

1. Ainda na aba **Storage** da Vercel, clique no banco e depois em **Open in Neon** (abre o painel da Neon).
2. No painel da Neon, vá em **Branches**, clique em **main** (ou **production**) e, na parte **Computes**, clique em **Edit**.
3. Em **Autoscaling**, ponha o máximo (**Max**) em **0.25 CU** e salve.

Os nomes dos botões da Neon mudam de vez em quando. Se não achar, me mande um print da tela.

### 1.6 Variáveis que você deve definir antes de divulgar

Na Vercel, abra o projeto, clique em **Settings** e depois em **Environment Variables**. Para cada linha abaixo: escreva o nome, o valor, deixe o ambiente em **Production** e clique em **Save**.

| Nome | Valor | Para quê |
|---|---|---|
| `OPERATOR_NAME` | Seu nome, como quer que apareça (por exemplo `Marcelo Giazzon`) | A página de privacidade diz quem responde pelo site. É uma exigência da LGPD (a lei brasileira de dados pessoais). |
| `CONTACT_EMAIL` | Um e-mail que você lê | A página de privacidade mostra esse e-mail para quem quiser pedir a remoção dos próprios dados. |
| `CREATOR_INVITE_CODE` | Uma palavra ou frase sua, com 4 caracteres ou mais (por exemplo `natal-da-familia`) | **Recomendado.** Sem ela, qualquer pessoa que achar o site pode criar playlists nele. Com ela, quem cria precisa digitar esse código. Quem só **ouve** nunca precisa dele. |
| `ADMIN_TOKEN` | O resultado de `openssl rand -hex 16` no terminal | Liga a página de moderação (passo 8). Guarde junto com o `CRON_SECRET`. |

E uma opcional:

| Nome | Valor | Para quê |
|---|---|---|
| `REPLIES_DISABLED` | `1` | Só se você **não quiser** que ouvintes possam responder aos bilhetes em nenhuma playlist. Sem ela, cada criador decide na própria playlist, e o padrão é desligado. |

**Endereço do site (`PUBLIC_URL`).** Por enquanto não defina. O Sereno usa sozinho o endereço que a Vercel dá, algo como `https://sereno-xxxx.vercel.app`. Defina **só** se comprar um domínio próprio (veja 1.8), e faça isso **antes de divulgar**: trocar de endereço depois faz quem já está ouvindo no modo "No ritmo de cada um" recomeçar do dia 1, e quem criou perde a lista de playlists salvas no aparelho.

### 1.7 Fazer o deploy de novo

1. Clique na aba **Deployments**.
2. No deploy mais recente (o que falhou), clique nos **três pontinhos (⋯)** à direita e depois em **Redeploy**. Confirme em **Redeploy**.
3. Espere 2 a 4 minutos, até aparecer **Ready** em verde.

Neste deploy, as tabelas do banco são criadas sozinhas.

Daqui em diante, **cada vez que eu enviar código novo para o GitHub (`git push`), a Vercel faz um deploy sozinha.** Você só precisa fazer o "Redeploy" à mão quando mudar uma variável.

> **Nunca** use o comando `vercel deploy` neste computador: ele mandaria junto o arquivo `.env` local, com as senhas de desenvolvimento.

### 1.8 (Opcional) Domínio próprio

Se quiser um endereço como `sereno.seunome.com.br` em vez de `sereno-xxxx.vercel.app`:

1. Compre o domínio num registrador (para `.com.br` é o <https://registro.br>).
2. Na Vercel: **Settings → Domains → Add**, digite o domínio e siga as instruções. Ela vai pedir para você criar um ou dois registros DNS no painel do registrador e mostra exatamente o que copiar.
3. Quando o domínio aparecer como **Valid Configuration**, crie a variável `PUBLIC_URL` com `https://` + o domínio (por exemplo `https://sereno.seunome.com.br`) e faça um **Redeploy**.

---

## 2. Conferir que funcionou

Troque `SEU-ENDERECO` pelo endereço do site (na Vercel, aparece em **Domains** na página inicial do projeto).

1. **O site abre.** Abra `https://SEU-ENDERECO/`. Deve aparecer a página inicial do Sereno.
2. **O banco responde.** Abra `https://SEU-ENDERECO/api/health`. Deve aparecer exatamente isto (o número da versão pode variar):
   ```json
   {"ok":true,"db":true,"version":"0.1.0"}
   ```
   Se aparecer `"db":false`, o banco não está ligado: refaça o 1.4 e me avise.
3. **Os agendamentos existem.** Na Vercel: **Settings → Cron Jobs**. Devem aparecer dois:
   - `/api/cron/notify`, todo dia às 11:05 UTC (8:05 de Brasília). É a rede de segurança do aviso de faixa nova; o aviso normal sai no minuto exato por outro caminho.
   - `/api/cron/revalidate-links`, todo dia às 04:00 UTC. Confere se os links das faixas ainda funcionam.
4. **Criar uma playlist de teste.** Abra `https://SEU-ENDERECO/nova`. Se você definiu o `CREATOR_INVITE_CODE`, ele vai pedir o código. Crie uma playlist com 2 faixas (cole links do YouTube) e publique.
   - **Guarde o link de edição** que aparece (começa com `/e/`). É a única forma de editar a playlist; não há login.
5. **O aviso no celular.** Abra o link público da playlist (começa com `/p/`) no celular, toque em **Avisar quando chegar** e aceite as notificações. Para ver o aviso de verdade, a próxima faixa precisa chegar, então a melhor forma de testar é com a playlist de verdade.
6. Me mande o endereço do site. Eu confiro de fora que a página de saúde e os cabeçalhos de segurança estão certos.

---

## 3. Página de privacidade (R-15)

A página `/privacidade` explica quais dados o Sereno guarda. Eu escrevi o texto, mas **não sou advogado**: leia com atenção.

1. Confira que você definiu `OPERATOR_NAME` e `CONTACT_EMAIL` (passo 1.6) e fez o Redeploy.
2. Abra `https://SEU-ENDERECO/privacidade`.
3. Confira:
   - O seu nome aparece como responsável e o seu e-mail como contato. Se aparecer "o operador não se identificou", a variável não pegou: confira a grafia exata do nome e faça Redeploy.
   - Tudo o que está escrito é verdade para você. Você já decidiu que **não haverá apagamento automático** (os dados ficam enquanto a playlist ou a conta existirem).
   - O texto agora descreve também a **conta (opcional)** e os **convites**: o que se guarda, por quanto tempo e como apagar (`/privacidade#apagar`). Leia essas duas seções com atenção: o “para quem” que quem cria escreve num convite pode ser o nome de outra pessoa, e quem cria vê o nome da conta que abriu cada convite.
4. Troque o idioma em **Idioma**, no rodapé da página e leia as três versões.
5. Me diga o que quer mudar, frase por frase. Eu altero o texto e a data de atualização da página.

Isto precisa estar pronto **antes de divulgar o link** para outras pessoas.

---

## 4. Backup (R-16)

A Neon grátis só deixa voltar no tempo **6 horas**. Se alguém apagar uma playlist por engano ontem, ela se perdeu. O backup é uma cópia completa do banco, **cifrada** (embaralhada com uma senha), que você guarda.

*Por que cifrada:* o banco guarda a chave que assina os avisos push. Quem tivesse essa chave poderia mandar avisos em nome do seu Sereno.

Você vai decidir duas coisas:
- **Onde guardar os arquivos de backup.** Sugestão: uma pasta no Google Drive ou num disco externo. Eles são pequenos (alguns MB).
- **Onde guardar a senha do backup.** Sugestão: um gerenciador de senhas (Bitwarden, 1Password, o do Google). **Nunca no mesmo lugar que os backups.** Sem a senha, o backup não abre, e ninguém consegue recuperá-la.

### 4.1 Instalar o programa que copia o banco (uma vez só)

O Ubuntu 24.04 não traz a versão 17 do programa que copia o banco (`pg_dump`). Instale pelo repositório oficial do Postgres. No terminal, cole uma linha de cada vez (vai pedir a sua senha do computador):

```bash
sudo apt install -y postgresql-common
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh
sudo apt install -y postgresql-client-17
```

Na segunda linha, se aparecer uma pergunta, aperte **Enter** para aceitar.

Para conferir, rode `pg_dump --version`. Deve aparecer `pg_dump (PostgreSQL) 17.` e mais alguns números.

### 4.2 Criar a senha do backup (uma vez só)

```bash
(umask 077; openssl rand -base64 32 > ~/.sereno-backup-key)
cat ~/.sereno-backup-key
```

A segunda linha mostra a senha. **Copie e guarde no gerenciador de senhas agora**, com o nome "Sereno: senha do backup".

### 4.3 Pegar o endereço do banco

1. Na Vercel: **Settings → Environment Variables**.
2. Ache `DATABASE_URL_UNPOOLED`, clique no **olho** para mostrar o valor e copie. É uma linha longa que começa com `postgresql://` e contém uma senha.
3. **Não mande essa linha para ninguém**, nem para mim. Ela dá acesso total ao banco.

### 4.4 Fazer um backup

No terminal (troque `COLE-AQUI` pela linha do 4.3 e mantenha as aspas):

```bash
cd ~/repos/Sereno
BACKUP_DATABASE_URL="COLE-AQUI" BACKUP_PASSPHRASE_FILE=~/.sereno-backup-key BACKUP_DIR=~/backups-sereno ./scripts/backup.sh
```

Deu certo se aparecer um arquivo como `sereno-2026-11-03-1400.sql.gpg` na pasta `~/backups-sereno` (no gerenciador de arquivos, é a pasta **backups-sereno** dentro da sua pasta pessoal). O script confere sozinho que o arquivo abre de volta. Se algo falhar, ele não deixa arquivo pela metade e mostra uma mensagem começando com `backup:`; me mande essa mensagem.

Depois **copie o arquivo para o lugar que você escolheu** (arraste para o Google Drive, por exemplo). O script não envia nada para lugar nenhum e não apaga backups velhos.

### 4.5 Com que frequência

Sugestão: **toda semana** enquanto uma playlist real roda, e **uma vez antes de qualquer mudança grande** (antes de eu pedir uma migração de banco, por exemplo). Para agendar, me peça: posso deixar um lembrete, ou um agendamento que roda quando o computador está ligado.

Me diga onde vai guardar os arquivos e a senha (só o **lugar**, nunca a senha em si) para eu fechar a R-16.

---

## 5. Temas (R-22)

Cada playlist agora pode ter um tema de cores. Para ver todos:

1. Abra o link de edição da playlist de teste (`/e/…`).
2. Desça até a seção **Tema** e escolha um. Salva na hora.
3. Clique em **Pré-visualizar** (na barra de baixo) para ver como quem ouve vai ver.
4. Para ver a versão escura, mude o celular ou o computador para o modo escuro, ou use o botão de tema no topo da página.

Os 14 temas: Sereno, Claro, Escuro, Eco, Fazenda, Deserto, Synthwave, Retrô, Nerd, Halloween, Brasil, México, Argentina e EUA.

Me diga:
- Quais cores quer mudar, em qual tema e se no claro ou no escuro. Pode mandar um print com o que não gostou, ou a cor de referência.
- Se quer **enfeites** além das cores (por exemplo um desenho discreto no topo da página nos temas de Halloween e das bandeiras). Hoje os temas trocam só as cores.
- Se quer **mais temas**, e quais.

Uma limitação de propósito: todas as cores precisam passar no teste de leitura (contraste mínimo para quem enxerga pouco). Por isso o verde do Brasil e do México e o azul da Argentina ficaram um pouco mais escuros que os das bandeiras.

---

## 6. Feed num leitor de verdade (R-19)

O feed é uma lista das faixas já liberadas num formato que leitores de notícias entendem (como o Feedly). Os testes automáticos só provam que o arquivo está bem formado; falta ver num leitor de verdade.

O feed só existe em playlists no modo **"Todos juntos"** e só mostra faixas **já liberadas**.

1. Crie uma playlist de teste no modo **Todos juntos** (seção **Calendário** do editor), com a **Primeira faixa** num dia que já passou (por exemplo ontem) e o **Horário** já passado. Assim pelo menos uma faixa já está liberada. Escreva um bilhete em uma delas.
2. Copie o link público (`https://SEU-ENDERECO/p/…`) e acrescente `/feed.xml` no fim. Fica `https://SEU-ENDERECO/p/nome-da-playlist-xxxx/feed.xml`.
3. Abra um leitor de feeds. Sugestões grátis:
   - No computador: **Thunderbird** (no Ubuntu, já vem instalado ou sai em `sudo snap install thunderbird`): menu **☰ → Nova conta → Feed** e depois **Gerenciar inscrições → Adicionar**.
   - No navegador: <https://feedly.com>, botão **Follow**, e cole o endereço.
4. Confira:
   - Aparece uma entrada por faixa liberada, com título "Faixa N · Título — Artista".
   - O bilhete aparece no texto da entrada.
   - Os links "Ouvir no YouTube" e "Ouvir no Spotify" abrem a música certa.
   - **Nenhuma faixa ainda não liberada aparece.**
5. Me diga o que viu (um print ajuda).

---

## 7. Links em celulares de verdade (T00)

Os botões "Abrir no YouTube", "Abrir no Spotify" e "Abrir no Brave" usam formatos de link diferentes em Android e em iPhone. Cada celular reage de um jeito, conforme os apps instalados, e nenhum simulador reproduz isso. Hoje o Sereno usa o comportamento mais provável; este teste confirma.

**Você precisa de:** pelo menos um Android e um iPhone. O ideal é ter, em cada um, o app do YouTube instalado, e testar também num celular **sem** o app. Também o Brave (navegador), o WhatsApp e o Instagram.

### 7.1 Colocar a página de teste num endereço com HTTPS

A página de teste é o arquivo `spikes/links.html`. Ela precisa de um endereço com HTTPS para os celulares abrirem. Como o repositório é privado, o jeito mais simples é um túnel temporário do seu computador:

1. Instale o `cloudflared` (uma vez só):
   ```bash
   cd /tmp && wget https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb && sudo apt install -y ./cloudflared-linux-amd64.deb
   ```
2. Num terminal, sirva a pasta da página:
   ```bash
   cd ~/repos/Sereno/spikes && python3 -m http.server 8080
   ```
   Deixe esse terminal aberto.
3. Noutro terminal (**Ctrl + Shift + T** abre uma aba nova):
   ```bash
   cloudflared tunnel --url http://localhost:8080
   ```
   Depois de alguns segundos aparece um endereço como `https://palavras-aleatorias.trycloudflare.com`. A página fica em **esse endereço + `/links.html`**.
4. Mande esse endereço para você mesmo pelo WhatsApp (assim já dá para testar o WhatsApp também).

Quando terminar, feche os dois terminais (**Ctrl + C** em cada um). O endereço deixa de existir.

*Alternativa:* se preferir, me peça e eu ponho a página de teste temporariamente dentro do próprio Sereno publicado.

### 7.2 Testar

Em cada celular e em cada navegador da tabela:

1. Abra a página. No topo aparece um bloco de texto com dados do aparelho: copie-o e me mande uma vez por aparelho.
2. Toque em cada botão (V1 a V16), um de cada vez, e anote o que aconteceu com uma letra:
   - **A**: abriu o **app** certo (YouTube, Spotify, YouTube Music, Brave).
   - **N**: abriu no **navegador** (a página do YouTube ou do Spotify).
   - **L**: abriu a loja de apps (Play Store ou App Store).
   - **X**: não aconteceu nada, ou deu erro.
   - **?**: perguntou com qual app abrir.
3. Volte para a página depois de cada toque.

A tabela para preencher está em `docs/implementacao/11-spike-links.md`, seção **Resultados**. Pode preencher num papel ou numa planilha e me mandar uma foto: eu passo para o arquivo.

### 7.3 Brave com a tela bloqueada

No Brave (Android e iPhone): abra um vídeo do YouTube pelo botão V3, dê play, **bloqueie a tela** e anote:
- A música continua tocando com a tela bloqueada?
- Aparecem controles (play/pause) na tela de bloqueio?
- Ao trocar de app, a música continua?

Com os resultados, eu ajusto os botões do Sereno.

---

## 8. Quem modera

Qualquer ouvinte pode **denunciar** uma playlist (link no rodapé da página dela). Alguém precisa olhar essas denúncias e, se for o caso, remover a playlist.

1. Decida quem faz isso (pode ser você).
2. Essa pessoa abre `https://SEU-ENDERECO/admin?token=ADMIN_TOKEN`, trocando `ADMIN_TOKEN` pelo valor que você definiu no passo 1.6. Guarde esse endereço nos favoritos **só no seu aparelho**: quem tem esse link pode remover playlists.
3. Lá aparecem as denúncias, a saúde dos avisos push e o botão **Remover a playlist**.

O Sereno **não avisa** quando chega uma denúncia. Combine olhar a página, por exemplo, uma vez por semana.

Me diga quem será, para eu fechar esse ponto.

---

## 9. Contas e convites (M9, T134)

Isto só vale se você quiser oferecer **entrar com uma conta** (Google, Facebook ou e-mail e senha). Sem isso o Sereno funciona como sempre, e as playlists só para convidados também.

**Faça depois de escolher o endereço definitivo** (o domínio): os endereços de volta do Google e do Facebook e os links dos e-mails ficam presos a ele.

O passo a passo, com os cliques de cada serviço, está em [12 · seção 14](implementacao/12-contas-e-convites.md#14-o-que-só-a-pessoa-faz): Google (14.1), Facebook (14.2), servidor de e-mail (14.3) e como conferir (14.4). As variáveis que você vai pôr na Vercel estão em [self-hosting.md](self-hosting.md#variáveis-de-ambiente). Lembre de fazer um novo deploy depois de cada uma.

Quando terminar, abra `https://SEU-ENDERECO/privacidade#apagar` (o Facebook pede esse endereço como instruções de exclusão de dados) e me diga o que viu em 14.4, principalmente o convite aberto dentro do WhatsApp.

---

## Resumo do que me mandar

- [ ] O endereço do site, quando estiver no ar (passos 1 e 2)
- [ ] As mudanças no texto de privacidade, ou "está bom" (passo 3)
- [ ] O **lugar** onde ficam os backups e a senha (passo 4)
- [ ] O que achou dos temas (passo 5)
- [ ] O que viu no leitor de feed (passo 6)
- [ ] A tabela dos celulares e o bloco de dados de cada aparelho (passo 7)
- [ ] Quem modera (passo 8)
- [ ] O resultado de 14.4: contas, convite no WhatsApp e no navegador do celular (passo 9)

**Nunca me mande** o `CRON_SECRET`, o `ADMIN_TOKEN`, a senha do backup, o `DATABASE_URL`, as chaves secretas do Google e do Facebook nem a `SMTP_URL`.
