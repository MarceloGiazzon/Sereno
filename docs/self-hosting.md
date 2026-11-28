# Hospedar o Sereno

Este guia leva uma instância do zero até o ar. Ninguém precisa de conta em serviço de terceiros nem de chave de API: a única coisa obrigatória é um banco PostgreSQL.

Escolha um caminho:

| Caminho               | Para quem                                       | Custo                                                | Avisos push                                                                  |
| --------------------- | ----------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------- |
| **A. VPS com Docker** | Quem tem (ou quer ter) um servidor e um domínio | Uma VPS pequena (cerca de US$ 5 por mês) e o domínio | No horário certo de cada playlist                                            |
| **B. Vercel + Neon**  | Quem quer o mais simples e de graça             | Grátis                                               | No instante exato (Vercel Queues, beta); o cron diário é a rede de segurança |

Tempo esperado: de 15 a 30 minutos, sem contar a espera do DNS.

---

## Caminho A: VPS com Docker

### O que você precisa

- Uma VPS Linux com **Docker** e o plugin **Compose** (`docker compose version` deve funcionar; o antigo `docker-compose`, com hífen, não serve). Se você não for root, use `sudo` nos comandos `docker` ou entre no grupo `docker`. O build da imagem é o passo que mais usa memória: o ideal são 2 GB; com 1 GB, crie antes um arquivo de swap.
- Um **domínio** (ou subdomínio) cujo DNS aponte para o IP da VPS. **Faça isso antes de subir**: o Caddy, que vem junto, só consegue o certificado HTTPS se o domínio já chegar na máquina.
- As portas **80 e 443** liberadas no firewall da VPS.
- O `git` e o `openssl` (já vêm na maioria das VPS).

**Só quer experimentar, sem domínio?** Use `DOMAIN=localhost` no `.env` (passo 1) e rode tudo na sua máquina. O Caddy cria um certificado próprio, que o navegador não reconhece: aceite o aviso no navegador e acrescente `-k` nos `curl`. Os avisos do Caddy sobre `certutil` e o certificado raiz podem ser ignorados.

### 1. Baixe o código e crie o `.env`

```bash
git clone https://github.com/MarceloGiazzon/Sereno.git
cd Sereno/deploy
printf "DOMAIN=sereno.seudominio.com\nPOSTGRES_PASSWORD=%s\n" "$(openssl rand -hex 24)" > .env
```

Troque `sereno.seudominio.com` pelo seu domínio. O arquivo `deploy/.env` guarda a senha do banco: não o publique e faça cópia dele junto com o backup.

### 2. Suba

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

A primeira vez demora alguns minutos (é quando a imagem é construída). Três contêineres sobem: o banco (`db`), o app (`app`) e o Caddy (`caddy`, que cuida do HTTPS). As tabelas são criadas sozinhas no primeiro boot. O log do build pode mostrar um aviso do `QueueClient` sobre a região da Vercel: ele não afeta este caminho.

### 3. Confira

```bash
docker compose -f docker-compose.prod.yml ps
curl -sS https://sereno.seudominio.com/api/health
```

Os três serviços devem aparecer como `Up` (o `app` mostra `(healthy)` em até um minuto), e o `curl` deve responder um JSON com `"ok":true`. Se ele reclamar do certificado (`SSL certificate problem`), o Caddy ainda não conseguiu o HTTPS: em geral é o DNS que ainda não chegou na VPS (veja [Problemas comuns](#problemas-comuns)). Depois abra `https://sereno.seudominio.com` no celular: a página inicial aparece, e **Criar playlist** leva ao editor.

Pronto. A instância está no ar.

---

## Caminho B: Vercel + Neon

O banco é um Postgres grátis da Neon, ligado ao projeto pela própria Vercel.

1. Faça um _fork_ do repositório no GitHub (se o repositório é seu, importe-o direto).
2. Na Vercel, crie um projeto: **Add New → Project**, e importe o repositório. Não precisa mudar nenhuma configuração de build: o `vercel.json` e o script `vercel-build` já cuidam de tudo. Antes de clicar em **Deploy**, abra **Environment Variables** e crie:
   - **`CRON_SECRET`** com um valor aleatório (por exemplo, o resultado de `openssl rand -hex 24`). **Sem ela, os avisos push e a checagem de links não rodam**: as rotas de agendamento só existem quando essa variável está definida, e a Vercel manda o valor sozinha ao chamá-las.
   - **`ENABLE_EXPERIMENTAL_COREPACK`** = `1`, para a Vercel usar a versão do pnpm fixada no `package.json`.

   **Esse primeiro deploy falha**, porque ainda não há banco (o build roda as migrations). É esperado: siga para o passo 3.
3. Abra **Storage**, escolha **Neon** no marketplace e crie o banco na região **US East (`aws-us-east-1`)**, perto das funções da Vercel (`iad1`, o padrão). Ligue-o a esse projeto **só no ambiente Production**: o build roda as migrations, e uma prévia (qualquer branch enviada) mudaria o banco de produção. A Vercel preenche `DATABASE_URL` sozinha (e `DATABASE_URL_UNPOOLED`, a conexão direta que as migrations preferem).
4. (Recomendado) Em **Settings → Environment Variables**, crie **`PUBLIC_URL`** com o endereço definitivo da instância (`https://…`); sem ela vale o domínio de produção da Vercel. Escolha esse endereço antes de divulgar: trocar de domínio depois faz o ouvinte do modo presente recomeçar e quem criou perder a lista de playlists deste aparelho. Crie também `OPERATOR_NAME` e `CONTACT_EMAIL` (veja a tabela abaixo). Se tiver domínio próprio, adicione-o em **Settings → Domains**.
5. Faça o **Redeploy** (aba **Deployments**, ou um push na `main`). As tabelas são criadas durante o build (`pnpm db:migrate`). Toda mudança de variável pede um novo deploy. Não publique com `vercel deploy` da sua máquina: a CLI envia o `.env` local junto.

No painel da Neon, limite o autoscaling a **0,25 CU**: o plano grátis tem 100 horas de computação por mês e, se acabarem, o banco fica parado até o mês seguinte. Se usar um monitor externo, aponte-o para `/` (que não usa o banco), não para `/api/health`.

Limites do plano grátis (Hobby): o cron da Vercel roda **uma vez por dia e sem garantia de minuto**, então o Sereno não depende dele para avisar na hora. O aviso push é agendado para o **instante exato** de cada faixa pela Vercel Queues (um recurso em **beta**, grátis no Hobby, sem chave nenhuma): a mensagem acorda o app uns segundos antes e ele espera o segundo certo. O cron diário (aviso às 11:05 UTC e checagem de links às 04:00 UTC) fica como rede de segurança e refaz o encadeamento se ele quebrar. Se a Vercel mudar a fila e ela parar, o aviso volta a sair uma vez por dia (nunca se perde). O plano Hobby é de uso pessoal e não comercial.

---

## Variáveis de ambiente

A única obrigatória é `DATABASE_URL`. No caminho A ela é montada pelo compose; no B, pela Neon.

| Variável              | Padrão                                                    | Para que serve                                                                                                                                   |
| --------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`        | — (obrigatória)                                           | Conexão com o Postgres                                                                                                                           |
| `PUBLIC_URL`          | A: `https://<DOMAIN>`; B: o domínio de produção da Vercel | Endereço usado nos links absolutos (imagem de compartilhamento, `.ics`, push)                                                                    |
| `CREATOR_INVITE_CODE` | vazio = qualquer um cria                                  | Se definida (mínimo de 4 caracteres), quem cria uma playlist precisa digitar este código. Útil para uma instância só sua e de quem você convidar |
| `CREATOR_INVITE_FREE_PLAYLISTS` | vazio ou 0 = o código vale desde a primeira | Com `CREATOR_INVITE_CODE` definido, o código só passa a ser pedido quando a instância já tem este número de playlists (rascunhos e removidas contam). Ex.: `50` deixa as 50 primeiras saírem sem código |
| `ADMIN_TOKEN`         | vazio = moderação desligada                               | Liga a página `/admin?token=…`, onde se vê as denúncias e se remove uma playlist. Mínimo de 24 caracteres: `openssl rand -hex 16` serve          |
| `OPERATOR_NAME`       | vazio = "o operador não se identificou"                   | Seu nome (ou o da organização), que a página `/privacidade` mostra como quem responde pela instância                                             |
| `CONTACT_EMAIL`       | vazio = "o operador não informou um contato"              | E-mail para dúvidas e pedidos sobre dados pessoais (LGPD), que a página `/privacidade` mostra. Preencha antes de divulgar a instância            |
| `CRON_SECRET`         | —                                                         | Só no caminho B (veja acima). No A não é preciso: os jobs rodam dentro do app                                                                    |
| `ALLOW_SHORT_DAYS`    | `0`                                                       | `1` deixa criar playlists em que o "dia" dura de 1 a 1440 minutos. É para demonstração (veja abaixo)                                             |
| `REPLIES_DISABLED`    | `0`                                                       | `1` bloqueia em toda a instância as respostas ao bilhete, que quem cria pode ligar por playlist (vêm desligadas). Útil se você não quer moderar texto de ouvinte |
| `SPOTIFY_OG_METADATA` | `1`                                                       | `0` impede que o servidor leia a página pública do Spotify para descobrir o artista de uma faixa                                                 |
| `SMTP_URL`, `MAIL_FROM` | vazios = sem cadastro por e-mail e senha | Servidor de e-mail (`smtps://usuario:senha@servidor:465`) e remetente (`Sereno <no-reply@seudominio.com>`). **As duas juntas, ou nenhuma** |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | vazios = sem Google | Entrar com o Google. As duas juntas, ou nenhuma. Passo a passo em [12 · 14.1](implementacao/12-contas-e-convites.md#141-google-cerca-de-15-minutos) |
| `AUTH_FACEBOOK_ID`, `AUTH_FACEBOOK_SECRET` | vazios = sem Facebook | Entrar com o Facebook. As duas juntas, ou nenhuma. Passo a passo em [12 · 14.2](implementacao/12-contas-e-convites.md#142-facebook-cerca-de-30-minutos-pode-pedir-verificação) |
| `CREATE_REQUIRES_ACCOUNT` | `0` | `1` só deixa criar playlist quem está logado. Precisa de ao menos uma forma de entrar acima: sem nenhuma, ninguém consegue criar |

**Como definir no caminho A:** acrescente a linha ao `deploy/.env` e rode de novo `docker compose -f docker-compose.prod.yml up -d`. O compose repassa ao app as variáveis `CREATOR_INVITE_CODE`, `CREATOR_INVITE_FREE_PLAYLISTS`, `ADMIN_TOKEN`, `OPERATOR_NAME`, `CONTACT_EMAIL`, `ALLOW_SHORT_DAYS`, `REPLIES_DISABLED`, `SMTP_URL`, `MAIL_FROM`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_FACEBOOK_ID`, `AUTH_FACEBOOK_SECRET` e `CREATE_REQUIRES_ACCOUNT`. **No B:** em **Settings → Environment Variables**, e faça um novo deploy.

---

## Operação do dia a dia (caminho A)

Rode os comandos abaixo dentro da pasta `Sereno/deploy`.

**Ver o que está acontecendo**

```bash
docker compose -f docker-compose.prod.yml logs -f app
```

**Atualizar** para a versão mais nova (as tabelas novas, se houver, são criadas no boot):

```bash
git pull
docker compose -f docker-compose.prod.yml up -d --build
```

**Backup.** Todos os dados estão no banco, e o dump leva a chave privada dos avisos push (quem a tem manda avisos como a sua instância). Por isso ele só se guarda **cifrado**. O script `scripts/backup.sh`, rodado na pasta do repositório, gera `sereno-AAAA-MM-DD-HHMM.sql.gpg`, confere que o arquivo abre de volta e que o dump chegou ao fim, e só então o grava (um dump cortado no meio não deixa arquivo nenhum):

```bash
(umask 077; openssl rand -base64 32 > ~/.sereno-backup-key)   # uma vez só
BACKUP_PASSPHRASE_FILE=~/.sereno-backup-key BACKUP_DIR=~/backups ./scripts/backup.sh
```

- **A frase é só sua.** Guarde o arquivo dela num gerenciador de senhas ou noutro lugar, **longe do backup**. Sem ela o backup não abre e ninguém a recupera.
- **Copie o arquivo para fora da VPS** (outro disco, `scp`, `rclone`…). O script não envia nada para lugar nenhum e não apaga backups velhos.
- **Para agendar**, uma linha no `crontab -e`, por exemplo todo dia às 4h: `0 4 * * * cd ~/sereno && BACKUP_PASSPHRASE_FILE=~/.sereno-backup-key BACKUP_DIR=~/backups ./scripts/backup.sh`.
- **No caminho B (Neon):** o plano grátis só restaura as últimas 6 horas, então este backup é o que guarda mais. Instale o cliente do Postgres 17 (`postgresql-client-17`) e aponte para a conexão **direta**: `BACKUP_DATABASE_URL="<DATABASE_URL_UNPOOLED>"`.

**Restaurar** um backup (por exemplo, numa VPS nova, depois de subir tudo uma vez). Isto **substitui** o conteúdo do banco:

```bash
docker compose -f docker-compose.prod.yml stop app
gpg --batch --pinentry-mode loopback --passphrase-file ~/.sereno-backup-key \
  --decrypt sereno-2026-12-01-0400.sql.gpg \
  | docker compose -f docker-compose.prod.yml exec -T db psql -U sereno -d sereno -v ON_ERROR_STOP=1
docker compose -f docker-compose.prod.yml start app
```

No caminho B, troque o último `docker compose … psql` por `psql "<DATABASE_URL_UNPOOLED>" -v ON_ERROR_STOP=1`.

**Parar** (os dados ficam guardados): `docker compose -f docker-compose.prod.yml down`. Acrescentar `-v` apagaria também o banco e os certificados; não use sem backup.

Os links de edição (`/e/…`) das playlists existem **só** com quem as criou: o servidor guarda apenas uma impressão digital deles e não consegue recuperá-los.

---

## Teste a instância com a demonstração

`scripts/examples/demo.json` é uma playlist de 6 faixas no modo presente em que cada "dia" dura **5 minutos**: quem abre toca em **Começar** e recebe uma faixa nova a cada 5 minutos, com o bilhete da próxima se organizando na tela. Dá para ver o produto inteiro em meia hora.

1. Ligue os dias curtos: acrescente `ALLOW_SHORT_DAYS=1` ao `deploy/.env` e rode `docker compose -f docker-compose.prod.yml up -d`.
2. Crie a playlist (ainda na pasta `Sereno/deploy`). O comando usa um contêiner descartável com Node só para rodar o script; ele demora um minuto, porque instala as dependências:

```bash
set -a; . ./.env; set +a
NET=$(docker inspect "$(docker compose -f docker-compose.prod.yml ps -q db)" \
  -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{end}}')
docker run --rm --network "$NET" -v "$(cd .. && pwd)":/app -v /app/node_modules -w /app \
  -e DATABASE_URL="postgres://sereno:$POSTGRES_PASSWORD@db:5432/sereno" \
  -e PUBLIC_URL="https://$DOMAIN" -e ALLOW_SHORT_DAYS=1 -e npm_config_store_dir=/tmp/pnpm-store \
  node:24-alpine sh -c "corepack enable && pnpm install --frozen-lockfile && pnpm seed:json scripts/examples/demo.json"
```

As mensagens `.env not found. Continuing without it.`, o aviso do Corepack e o de atualização do pnpm são esperados: ignore-os (não precisa atualizar nada).

3. O comando imprime o **Link público** (`…/p/demonstracao-…`). Abra no celular e toque em **Começar**.
4. Quando terminar, tire a linha do `.env` (`sed -i '/^ALLOW_SHORT_DAYS=/d' .env`) e rode o `up -d` de novo. Para apagar a playlist de demonstração, abra o **Link de edição** impresso no passo 2 e toque em **Apagar playlist**, no fim da tela (ela pede o título). Pela linha de comando, o mesmo vale com a parte depois de `/e/`, que é o token:

```bash
curl -X DELETE https://sereno.seudominio.com/api/edit/TOKEN
```

Quando dá certo, o `curl` não imprime nada (a resposta é 204, sem corpo); a página pública passa a dar 404.

Em uma máquina de desenvolvimento, o mesmo arquivo funciona com `ALLOW_SHORT_DAYS=1 pnpm seed:json scripts/examples/demo.json`.

### Contas e convites (opcionais)

**Nada disto é preciso para criar, publicar, ouvir e convidar**: sem nenhuma das variáveis acima o Sereno funciona como sempre, só que sem contas. Cada forma de entrar (e-mail e senha, Google, Facebook) só aparece na tela de entrar quando a instância a configura; as playlists só para convidados e os convites funcionam com ou sem conta.

- **Escolha o endereço definitivo antes.** Os endereços de volta do Google e do Facebook e os links dos e-mails usam o `PUBLIC_URL`; trocar de domínio depois exige refazer a configuração deles e derruba as sessões de todo mundo.
- **Os passos em cada serviço** (Google, Facebook, SMTP) estão em [12 · seção 14](implementacao/12-contas-e-convites.md#14-o-que-só-a-pessoa-faz). Nunca ponha as chaves secretas nem a `SMTP_URL` em lugar público.
- **`SERENO_FAKE_MAIL` e `SERENO_FAKE_OAUTH` são só para desenvolvimento e testes** e não fazem nada em produção.
- **A página `/privacidade`** descreve a conta e os convites. Ela diz que a conta é opcional e vale para a sua instância com ou sem as variáveis acima: confira o texto com `OPERATOR_NAME` e `CONTACT_EMAIL` preenchidos antes de divulgar.

---

## Segurança da instância

- **Sempre atrás de HTTPS e de um proxy que reescreve `X-Forwarded-For`.** O Caddy do caminho A e a Vercel fazem isso. Se você colocar o app direto na internet, qualquer pessoa escolhe o próprio IP e foge dos limites de uso.
- O `ADMIN_TOKEN` viaja na barra de endereços de `/admin`. Se você pôs outro proxy na frente que registra os endereços, o token ficará no registro dele: troque-o se isso for um problema.
- O servidor só fala com `www.youtube.com`, `open.spotify.com`, `spotify.link` e com os serviços de push dos navegadores. Se você liga as contas, fala também com o servidor de e-mail que configurou e, para entrar, com o Google (`accounts.google.com`, `oauth2.googleapis.com`, `openidconnect.googleapis.com`) e o Facebook (`www.facebook.com`, `graph.facebook.com`). Não há outros destinos.
- Nada que revele uma faixa ainda fechada sai do servidor antes da hora. Isso é parte do produto, e há testes que o garantem (`pnpm test:e2e`).

---

## Problemas comuns

| Sintoma                                                                      | Causa provável                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O Caddy não consegue o certificado (`caddy` reinicia ou o navegador reclama) | O DNS ainda não aponta para a VPS, ou as portas 80 e 443 estão fechadas. Corrija e rode `docker compose -f docker-compose.prod.yml restart caddy`                                                                       |
| `defina DOMAIN no .env` ou `defina POSTGRES_PASSWORD no .env` ao subir       | O arquivo `.env` precisa estar em `Sereno/deploy`, ao lado do `docker-compose.prod.yml`                                                                                                                                 |
| O build para por falta de memória                                            | Crie um swap de 2 GB ou construa em outra máquina                                                                                                                                                                       |
| O app reinicia sem parar                                                     | `docker compose -f docker-compose.prod.yml logs app`: costuma ser a senha do banco diferente da usada no primeiro boot (o volume do banco guarda a primeira)                                                            |
| A demonstração recusa o `dayLengthSeconds`                                   | `ALLOW_SHORT_DAYS=1` não chegou ao app: confira o `.env` e rode o `up -d` de novo                                                                                                                                       |
| Na Vercel, o aviso push nunca chega                                          | Falta `CRON_SECRET` (a rede de segurança diária não existe sem ela). No painel da Vercel, na observabilidade de Queues do projeto, veja se há mensagens no tópico `wake` e se o consumidor `/api/queues/wake` as recebe |
| Na Vercel, o aviso chega só uma vez por dia                                  | A fila não está acordando o app: confirme que o deploy registrou o consumidor `/api/queues/wake` e que o recurso Queues (beta) está disponível na sua conta                                                             |
