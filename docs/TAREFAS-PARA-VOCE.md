# Tarefas que só você pode fazer

**Atualizado em 2026-11-07, depois das suas respostas à Parte 1, com o código no commit `f115366`.** Este arquivo junta, em uma ordem só, tudo o que depende de você: as decisões, os passos nos painéis (Vercel, Neon, Google, Facebook, e-mail), os testes em celulares de verdade e as revisões de texto. Ele não apaga nada dos outros guias ([PASSOS-DA-PESSOA.md](PASSOS-DA-PESSOA.md), [PUBLICAR-NA-VERCEL.md](PUBLICAR-NA-VERCEL.md), [12 · seção 14](implementacao/12-contas-e-convites.md#14-o-que-só-a-pessoa-faz)): usa o que eles têm de certo, corrige o que mudou e põe tudo na ordem em que precisa ser feito.

**Como ler.** Cada tarefa tem o porquê em linguagem simples, o passo a passo, "como saber que deu certo" e "se der errado". Onde há algo que só interessa a quem entende de sistemas, aparece num quadro **Nota técnica**: quem não programa pode pular esses quadros sem perder nada.

**Como me chamar.** Quando terminar uma tarefa, volte ao chat e escreva, por exemplo: "terminei a tarefa 12". Se algo sair diferente do que está escrito, **copie a mensagem de erro ou mande um print**. Não tente consertar sozinho. Algumas tarefas têm uma frase pronta em **Peça-me** para você colar no chat.

---

## 0. A situação em um minuto

| O quê | Estado |
|---|---|
| Código do plano inteiro (T01 a T138) | Pronto e testado em 2026-11-07: `pnpm verify` 2683 testes, `pnpm test:int` 1090 de 1090, E2E 137 de 137 (15,5 min). As quatro mudanças que você pediu (T135 a T138) estão incluídas. |
| Site no ar | `https://sereno-black.vercel.app`, publicado por você pelo painel da Vercel. **Está sem o M9** (contas e convites): conferi de fora em 2026-11-07 e `/entrar` dá 404, porque o código novo **nunca foi enviado**. |
| Código ainda só neste computador | **33 commits** além do que está no GitHub (`origin/main`). Nada é enviado sem você pedir. |
| O que falta | A **T134** (chaves do Google, e-mail e aparelhos reais; o Facebook ficou para depois de 25/12) e as revisões que são suas. Está tudo aqui. |

> ### O prazo que manda em tudo
> O advento é de **1 a 25 de dezembro** (o dia 1 cai numa terça-feira). O plano do M9 diz: **termine o M9 antes de 1/12, ou espere até depois de 25/12**. Entre 1 e 25 só se mexe em correções, porque o M9 mexe na página de quem ouve e no editor.
>
> **Hoje é sábado, 7/11. Você tem 3 semanas e meia.** O calendário abaixo deixa uma semana de folga no fim.

### Calendário sugerido

| Quando | O quê | Tarefas |
|---|---|---|
| Sáb 7 e dom 8/11 | ✅ Decisões respondidas e implementadas (T135 a T138). **Resta a parte da tarefa 1 no painel da Vercel (renomear o projeto)**, antes da tarefa 8. | 1 |
| Seg 9/11 | Você prepara o cofre e faz o backup. | 7, 8 |
| Ter 10/11 | **Enviar o código ao GitHub e conferir o deploy.** Variáveis, Neon e firewall. | 9 a 13 |
| Qua 11 a dom 15/11 | Google e e-mail e senha (o Facebook ficou para depois de 25/12). | 14, 15, 17, 18 |
| Seg 16 a sex 20/11 | Testes no celular, privacidade, temas, feed | 19 a 24 |
| Sáb 21 a sex 27/11 | Montar a playlist de verdade do advento, backup, ensaio geral | 25 |
| **Sáb 28/11** | **Congelamento:** a partir daqui nada novo vai para o ar até 25/12, só correção urgente | 25, 26 |

### Plano B, se o prazo apertar

Se em 21/11 o M9 ainda não estiver no ar e conferido, **não envie o código antes de 26/12**. O advento roda no que já está no ar (que funciona). O custo: ficam fora do ar as correções que estão nos 33 commits, entre elas a **T111** (evita um aviso de nova faixa em dobro). Só as tarefas 7, 8, 11, 12, 13, 21, 24, 25 e 26 continuam valendo no plano B (a 24 testa a fila de avisos, que já está no ar desde a T62). Me diga e eu ajusto a lista.

---

## Parte 1. Decisões (respondidas em 7/11; ficam como registro)

> ✅ **Todas respondidas em 2026-11-07.** Cada tarefa abaixo começa com a resposta e o que mudou; o resto do texto fica só como registro das alternativas (você disse que esses temas podem reaparecer com o uso).

**Regra (antiga):** para cada decisão marquei a minha recomendação com ★. **Se você não responder, eu sigo a ★** e anoto na fila de revisões, como combinamos. Pode responder no chat em uma linha, por exemplo: "1: B. 2: Google e convites. 3: sim a todas, menos a 9. 4: b, b, b, manter". Ao final do arquivo há uma [folha de respostas](#anexo-a-folha-de-respostas).

### Tarefa 1. Escolher o endereço do site

> ✅ **Respondida em 7/11: o projeto passa a se chamar `sonoro-sereno`, sem comprar domínio.** Fica o endereço gratuito da Vercel, **`https://sonoro-sereno.vercel.app`** (a alternativa A, com o nome novo). Conferi de fora: nesse endereço não há nada no ar (a Vercel responde "deployment not found"), então **provavelmente está livre**, mas só o painel confirma. **O que você faz (10 minutos, antes da tarefa 8, uma vez só):**
> 1. Vercel → o projeto → **Settings → General → Project Name**: troque para `sonoro-sereno` e clique **Save**.
> 2. **Settings → Domains → Add**: digite `sonoro-sereno.vercel.app` e **Add**. Se a Vercel disser que o nome já está em uso, mande um print e escolhemos outro (por exemplo `sonoro-sereno-app`).
> 3. Na mesma tela, o endereço antigo `sereno-black.vercel.app` continua funcionando: **não o apague**. Se quiser que quem o abrir caia no novo, clique em **Edit** nele e escolha **Redirect to** `sonoro-sereno.vercel.app`. (Só renomear o projeto **não** garante que o endereço novo exista nem o que acontece com o antigo; por isso o passo 2 é o que vale.)
> 4. Na tarefa 11, `PUBLIC_URL` = `https://sonoro-sereno.vercel.app` (agora **obrigatória**). Em todo lugar deste arquivo em que está `SEU-ENDERECO`, é `sonoro-sereno.vercel.app`.
>
> **O que não mudou:** o nome que aparece na tela continua "Sereno"; mudei só o nome do projeto e o endereço. Se você quis também trocar o nome do produto na interface, me diga. O repositório do GitHub também não precisa mudar.
>
> **Por que fazer já:** os cookies e a lista "Minhas playlists" ficam presos ao endereço. Quem abriu convites ou ouviu no modo "No ritmo de cada um" no endereço antigo recomeça no novo. Se até agora só você usou o site, não custa nada; **se já há gente ouvindo uma playlist nesse modo, me avise antes**.
>
> **Sem comprar domínio, o que se perde:** como `vercel.app` não é seu, não dá para configurar SPF e DKIM, e o e-mail de conta tem mais chance de cair no spam (a tarefa 15 já conta com isso). Serviços gratuitos de subdomínio de terceiros existem, mas dependem de aprovação e podem sair do ar; `vercel.app` é o único que não depende de ninguém além da Vercel. **O endereço é definitivo a partir de 28/11.**

**Quem:** você · **Tempo:** 10 minutos para decidir (mais 1 hora se comprar domínio) · **Quando:** antes de tudo, até dom 8/11.

**Em português simples.** O endereço é o "nome" do site na internet. Os links que você manda para as pessoas, os convites, os links dos e-mails de conta e as telas do Google e do Facebook usam esse endereço. **Trocar de endereço depois de gente usar custa caro:** quem ouvia no modo "No ritmo de cada um" recomeça do dia 1, quem criou perde a lista "Minhas playlists" do aparelho, e as chaves do Google e do Facebook precisam ser refeitas.

**As alternativas**

**A. Ficar em `sereno-black.vercel.app`**
- *O que é:* o endereço que a Vercel deu. É de graça e já funciona.
- *Bom:* nenhum passo novo, nenhum custo.
- *Ruim:* é um endereço feio e longo para mandar em convite e aparece na tela de login do Google. Também não dá para mexer nos "papéis" de e-mail do domínio (veja a nota técnica), então o e-mail de conta tem mais chance de cair no spam.
- *Nota técnica:* o Sereno usa `VERCEL_PROJECT_PRODUCTION_URL` como endereço público quando `PUBLIC_URL` não está definido. Como `vercel.app` está na lista de sufixos públicos, você não controla o DNS do domínio, então não há como configurar SPF e DKIM; o remetente do e-mail só pode ser verificado por endereço (Brevo) ou usar o Gmail. O Google pode reclamar ao aceitar `vercel.app` em "domínios autorizados"; a tarefa 14 diz como contornar.

**B. Domínio `.com.br` no Registro.br** ★
- *O que é:* um nome seu, por exemplo `sereno.seunome.com.br`. Costuma custar algumas dezenas de reais por ano (confira o preço no site). Precisa de CPF.
- *Bom:* link bonito e fácil de ditar; o e-mail de conta fica mais confiável (dá para configurar SPF e DKIM); se um dia trocar de hospedagem, o link continua o mesmo.
- *Ruim:* paga-se por ano; 1 hora de trabalho com DNS (instruções abaixo).

**C. Domínio `.com` em outro registrador** (Cloudflare, Namecheap, GoDaddy)
- *O que é:* o mesmo que B, cobrado em dólar (costuma ser de 10 a 15 dólares por ano), sem exigir CPF.
- *Bom e ruim:* iguais ao B; só muda onde se paga.

★ **Recomendo B** se o link do advento vai para mais gente que a família próxima, ou se você quer que o e-mail de conta chegue na caixa de entrada. Fique em **A** se o público é só a família e você aceita o endereço feio. **Qualquer que seja a escolha, ela é definitiva a partir de 28/11.**

**Se escolheu B ou C, faça agora (o passo a passo):**
1. Abra <https://registro.br> (ou o registrador escolhido), crie a conta e **registre o nome**. Pague (PIX, boleto ou cartão).
2. Na Vercel, abra o projeto **sonoro-sereno → Settings → Domains → Add**. Digite o domínio (por exemplo `sereno.seunome.com.br`) e confirme.
3. A Vercel mostra **um ou dois registros DNS** (um `A` e/ou um `CNAME`, com um valor). **Copie exatamente o que ela mostrar**: os valores podem mudar de projeto para projeto.
4. No painel do registrador, abra a **zona DNS** do domínio (no Registro.br: **Meus domínios → o domínio → DNS → Editar zona**, às vezes em "modo avançado") e crie os registros iguais aos da Vercel. Salve.
5. Volte à Vercel. Espere (de poucos minutos a algumas horas) até o domínio ficar **Valid Configuration**, com cadeado.
6. Siga para a tarefa 11, onde você cria a variável `PUBLIC_URL`.

**Como saber que deu certo:** abrir `https://SEU-DOMINIO/api/health` mostra `{"ok":true,"db":true,...}`.

**Se der errado:** "Invalid Configuration" por mais de 2 horas quase sempre é um registro digitado errado (um espaço no fim, ou o nome do registro). Mande um print da tela de Domains da Vercel e outro da zona DNS.

**Responda:** `1: A`, `1: B` ou `1: C` (e, se B ou C, o domínio).

---

### Tarefa 2. Escolher quais formas de entrar ligar

> ✅ **Respondida em 7/11: convites + Google + e-mail e senha.** Valem as tarefas **14** (Google) e **15** (e-mail). A **16** (Facebook) ficou para depois de 25/12. Você perguntou se dá para **entrar com número de telefone** e quanto custa: a resposta está em [Parte 6, "Entrar com telefone (SMS)"](#entrar-com-telefone-sms-sua-pergunta-de-711). Em uma linha: dá, mas custa por mensagem (cerca de US$ 0,02 a 0,11 por cadastro no Brasil), pede chave e conta de terceiros e é uma tarefa nova de código; recomendo **não** antes de 25/12.

**Quem:** você · **Tempo:** 10 minutos · **Quando:** até dom 8/11.

**Em português simples.** O Sereno sempre funcionou **sem conta**: quem cria guarda um link de edição; quem ouve abre o link público. O M9 acrescentou contas **opcionais**. Cada forma de entrar só aparece quando você configura a chave dela; **sem nenhuma, não existe botão "Entrar" em lugar nenhum** e tudo segue como era. As playlists "só para convidados" e os convites funcionam **sem conta e sem nenhuma chave**.

**O que muda para quem usa**
- *Com conta:* quem criou vê "Minhas playlists" em qualquer aparelho, sem guardar o link de edição. Quem recebeu um convite ouve em qualquer aparelho.
- *Sem conta:* o convite aberto fica preso ao navegador onde foi aberto. **Isto importa:** o WhatsApp e o Instagram abrem links num navegador embutido. Quem abre o convite lá e depois tenta no Chrome vê "Este convite já foi aberto" (o plano tem remédios: o aviso na tela, o botão **Reabrir** para quem criou e o login). Com uma conta (principalmente Google), esse problema some.

**As alternativas (marque uma ou mais)**

| Forma | Esforço seu | Custo | O que precisa | Risco |
|---|---|---|---|---|
| **Só convites, sem conta** | Nenhum | Zero | Nada | Convite aberto no WhatsApp pode ficar "preso" (tem remédio). |
| **+ Google** ★ | 30 min (tarefa 14) | Zero | Conta Google | Baixo. Escopos básicos, sem verificação do Google. |
| **+ E-mail e senha** | 30 a 60 min (tarefa 15) | Zero (Gmail ou Brevo grátis) | Um servidor de e-mail (SMTP) | **Médio:** e-mail pode cair no spam; é a parte com mais casos de erro (esqueci a senha, link vencido). Muda a decisão da R-27 (tarefa 3). |
| **+ Facebook** | 1 a 3 horas (tarefa 16) | Zero | Conta Facebook de desenvolvedor | **Alto:** a Meta pode pedir verificação e demorar dias. Pouco ganho. |

★ **Recomendo: convites + Google.** Cobre o problema do WhatsApp, é rápido e quase não tem o que quebrar em dezembro. **E-mail e senha** só se quiser que quem não tem Google também crie conta. **Facebook, deixe para depois de 25/12**: o código já está pronto e é só configurar as chaves quando quiser (o botão aparece sozinho). Cada forma a mais é mais uma coisa que pode falhar durante o advento.

> **Nota técnica.** `authMethods()` (`src/server/auth/config.ts`) liga cada método pela presença do par de variáveis (`SMTP_URL`+`MAIL_FROM`, `AUTH_GOOGLE_ID`+`AUTH_GOOGLE_SECRET`, `AUTH_FACEBOOK_ID`+`AUTH_FACEBOOK_SECRET`). Uma rota de método desligado responde 404, não 403. Um par incompleto derruba a inicialização do servidor com o nome da variável que falta (nunca o valor). Isso significa: **ao criar variáveis na Vercel, crie sempre o par completo antes do Redeploy.**

**Responda:** `2: convites`, `2: convites + Google` (★), `2: convites + Google + e-mail`, etc.

---

### Tarefa 3. As escolhas da R-26 (12 itens) e a R-27

> ✅ **Respondida em 7/11: "siga suas sugestões"**, ou seja, **valem os 12 itens da R-26 como estão** e a **R-27 pela opção (c)**. **Na hora de implementar achei um problema na (c) pura** e a T135 a fez com **um complemento**: a opção (c) deixaria passar o *cadastro antecipado* (alguém cadastra o e-mail da vítima antes dela, com a senha dele; a vítima depois confirma o e-mail e a conta fica com a senha do outro). Então, ao cadastrar de novo um e-mail ainda não confirmado: (1) a senha nova **nunca** entra e o nome fica o do primeiro cadastro; (2) se a senha digitada for **igual** à guardada (quem não viu o e-mail e tentou de novo), nada muda; (3) se for **diferente**, a guardada é **apagada** e a conta só se abre pelo link. Quem confirma o e-mail entra e define a senha em "Esqueci a senha" ou na tela Conta. A dica da tela de cadastro avisa. Se preferir a (c) pura, é uma linha, mas o cadastro antecipado volta (R-27 em REVISOES.md).

**Quem:** você · **Tempo:** 20 minutos · **Quando:** até dom 8/11.

São escolhas que eu fiz provisoriamente no M9. Cada uma diz **quando importa**. Se você só vai ligar convites e Google, os itens 1, 3 e 5 e a R-27 nem chegam a valer.

**Item 1. O Facebook nunca liga uma conta que já existe pelo e-mail.** *Importa só se ligar o Facebook.* Hoje: se o e-mail do Facebook já existe, a pessoa vê "já existe uma conta com este e-mail", entra pelo jeito de antes e liga o Facebook na tela Conta. Quem se cria pelo Facebook nasce sem e-mail. *Por quê:* o Facebook deixa criar conta com e-mail que não foi confirmado, então confiar nele permitiria a alguém "tomar" a conta de outra pessoa. *Alternativa:* confiar no e-mail do Facebook (mais cômodo, menos seguro). ★ Manter.

**Item 2. O Google liga pelo e-mail.** *Importa só se ligar o Google e o e-mail e senha.* Hoje: se o Google diz que o e-mail está confirmado e já existe uma conta com ele, o Google entra nela. Se essa conta existe mas o e-mail dela **nunca foi confirmado**, o Google a assume e **apaga a senha** dela (defesa contra quem cadastra o e-mail alheio antes da dona). *Alternativa:* nunca ligar sozinho (a pessoa teria de ligar à mão em Conta). ★ Manter.

**Item 3. 10 senhas erradas seguidas travam a conta por 15 minutos.** *Importa só com e-mail e senha.* *Alternativa:* outro número, ou captcha (exigiria chave de terceiros). ★ Manter.

**Item 4. A sessão vence com 30 dias sem uso e com 365 dias de qualquer jeito.** Em palavras: quem não abre o Sereno por 30 dias precisa entrar de novo; ninguém fica logado mais de 1 ano. *Alternativa:* mais curta, ou "lembrar de mim". ★ Manter.

**Item 5. Senha de 8 a 128 caracteres, sem regra de símbolos.** *Alternativa:* exigir maiúscula e número. ★ Manter: as recomendações atuais de segurança (NIST) desaconselham essas regras porque levam a senhas piores.

**Item 6. Apagar a conta pergunta "apagar também as N playlists que você criou?", com a caixa já marcada.** Desmarcada, as playlists continuam e só abrem pelo link de edição; os convites abertos pela conta perdem a ligação com ela. *Alternativas:* sempre apagar tudo, ou nunca apagar as playlists. ★ Manter (a pessoa decide na hora, e o padrão favorece apagar os dados pessoais, o que está de acordo com o espírito da LGPD).

**Item 7. Quem cria vê, em cada convite, se foi aberto, quando e, se foi uma conta, o nome dela.** E a tela do convite avisa quem recebe: "quem te enviou vai ver que você abriu". *Alternativa:* mostrar só "aberto" ou "pendente". ★ Manter: é transparente para os dois lados e o texto de privacidade já diz isso.

**Item 8. Até 200 convites por playlist e 50 por pedido; o "para quem" tem até 60 caracteres e é opcional.** Uma playlist de advento para 20 pessoas cabe com folga. ★ Manter.

**Item 9. Quem cria pode "reabrir" um convite já aberto.** Ele volta a pendente, e quem o tinha perde o acesso e os avisos. Serve para quando a pessoa abriu no WhatsApp e quer usar o Chrome. *Alternativa:* não oferecer (só revogar e gerar outro). ★ Manter: é o remédio do problema do WhatsApp.

**Item 10. Logado, criar playlist continua pedindo o `CREATOR_INVITE_CODE`** (se você definiu). Existe a variável `CREATE_REQUIRES_ACCOUNT=1` para só deixar criar quem tem conta. *Alternativa:* dispensar o código de quem tem conta. ★ Manter. **Não ligue `CREATE_REQUIRES_ACCOUNT` sem ter ao menos uma forma de entrar funcionando:** ninguém conseguiria criar playlist.

**Item 11. Pausar não para o relógio.** Se você pausa a playlist por 3 dias e volta, as faixas que chegariam nesses dias aparecem todas liberadas. *Alternativa:* pausar o calendário (muito mais complexo; mexe no coração do sistema). ★ Manter. **Durante o advento: não pause**, ou as pessoas perdem a "surpresa diária".

**Item 12. O dono logado, ao abrir o próprio `/p/<slug>` "só para convidados", vê a mensagem de "só para convidados" com o botão Pré-visualizar.** Não ganha acesso de ouvinte. *Alternativa:* dar acesso de ouvinte ao dono (mais cômodo, mas apagaria a sua visão de como um convidado sem acesso vê a página). ★ Manter.

#### R-27 (dúvida D-023): cadastro de novo sobre um e-mail que ainda não foi confirmado

*Importa só se ligar e-mail e senha.*

**Em português simples.** Alguém cria uma conta com o e-mail `ana@x.com`, mas ainda não clicou no link de confirmação. Se **outra pessoa** cadastrar o mesmo e-mail com outra senha, o plano manda: a senha nova substitui a antiga e um novo link é enviado. Isso protege a Ana **de verdade** quando um atacante cadastrou o e-mail dela antes (ela se cadastra e retoma a conta). Mas dá para fazer o caminho contrário: o atacante cadastra o e-mail da Ana **logo depois dela, antes de ela confirmar**, e se ela clicar no segundo e-mail, confirma uma conta cuja senha é do atacante. É raro (precisa saber o e-mail, acertar a janela e a vítima clicar no e-mail errado), mas é real.

**Alternativas**
- **a) Manter** (decisão do plano). A janela de ataque existe.
- **b) Só trocar a senha se o cadastro anterior tem mais de 1 hora.** Dentro da primeira hora, reenvia o link sem mexer na senha. Reduz a janela, não a elimina.
- **c) Nunca trocar a senha por cadastro.** Quem cadastra de novo só recebe o link de confirmação; quem quer outra senha usa "Esqueci a senha", que também prova que o e-mail é da pessoa. ★ **Recomendo.** *Custo:* quem se cadastra duas vezes com senhas diferentes fica com a primeira até pedir uma nova; a tela de cadastro passa a dizer "se você já tentou, confirme o e-mail que enviamos ou peça uma nova senha".
- **d) A confirmação pede a senha de novo.** Resolve, mas é um passo a mais para todo mundo.

> **Nota técnica.** O ramo é `!created` de `signup` em `src/server/services/accounts.ts`, com o teste "e-mail de conta não verificada". A opção (c) apaga a troca de `passwordHash` e de `displayName` nesse ramo e reenvia só o `email_token` de verificação.

**Responda:** `3: sim a todas`, ou `3: sim, menos o item 9`, e `R-27: c` (★).

---

### Tarefa 4. Quatro escolhas que pedem mudança no código

> ✅ **Respondida em 7/11 (a minha ★: b, b, b, a) e implementada**, com testes que falham se o conserto for desfeito: **D-027** (T136, commit `0a09842`): playlist "só para convidados" publicada nasce com o endereço `/p/playlist-xxxxxxxx`, sem o título; **D-028** (T137, `7e9290e`): quem já tem acesso por outro convite não gasta o segundo; **D-029** (T138, `f115366`): no modo "No ritmo de cada um", o convite herda o ouvinte do aparelho; **R-35.3**: mantido. **Limite da D-027, que você já conhecia:** se mudar a audiência **depois** de publicar, o endereço continua com o título.

**Quem:** você decide, eu implemento · **Quando:** até dom 8/11, para eu fazer na segunda.

Cada uma é uma dúvida que registrei (D-027 a D-029 e o item 3 da R-35). **Em todas, a opção (a) é "deixar como está"** (já funciona, sem risco novo).

#### 4.1. D-027. O endereço da playlist leva o título

**Em português simples.** Quando você publica "Para a Ana, 30 anos", o endereço vira algo como `/p/para-a-ana-trinta-anos-rqmk4rjp`. Numa playlist **só para convidados**, quem recebe o link público (sem convite) não vê nada na página, mas **lê o título no próprio endereço**. E hoje **não há nenhum aviso** no editor sobre isso.

*Importa só para playlist "só para convidados" com título pessoal.* Numa playlist aberta, o título no endereço é normal e inofensivo.

- **a) Deixar e avisar no editor:** escrevo um aviso na seção "Quem pode ouvir": "O endereço da playlist leva o título." Pouco trabalho, e a pessoa que cria decide.
- **b) Gerar o endereço sem o título** (`/p/playlist-xxxxxxxx`) quando a audiência é "só convidados" no momento de publicar. ★ **Recomendo.** *Limite:* se você mudar a audiência **depois** de publicar, o endereço já nasceu e não muda. *Custo técnico:* uma linha em `publish` (`makeSlug` com título vazio); não muda nada para quem já publicou.
- **c) Deixar você editar o endereço antes de publicar.** Mais flexível, mais trabalho (tela, validação, unicidade) e mais coisa para quebrar antes do advento.

#### 4.2. D-028. Abrir um segundo convite da mesma playlist no mesmo aparelho

**Em português simples.** Cada aparelho guarda **um** cookie por playlist. Se a mesma pessoa abre dois convites da mesma playlist no mesmo celular (ou **você**, testando), o segundo é "gasto" e o primeiro fica "Aberto" na sua lista, mas sem ninguém usando. Ninguém ganha acesso a mais: só se desperdiça um convite.

- **a) Deixar** (o botão **Pré-visualizar** existe para você não abrir os seus links; o editor já avisa: "Não abra os links você mesmo").
- **b) Se o aparelho ou a conta já tem acesso por outro convite, o clique responde "ok" sem gastar o novo,** que continua pendente para outra pessoa. ★ **Recomendo.** *Efeito colateral:* duas pessoas que dividem o mesmo celular ficam as duas "dentro" com só um convite gasto.
- **c) Guardar vários convites por playlist no cookie.** Mais completo, mais mudança.

#### 4.3. D-029. Quem já tinha começado a playlist antes de ela virar "só convidados"

*Só importa no modo "No ritmo de cada um" **e** se você mudar a audiência depois de gente já ter começado.* **Se o advento é "Todos juntos" (calendário fixo) ou já nasce "só convidados", isso nunca acontece: responda (a).**

**Em português simples.** Maria começou a ouvir (dia 1 dela) quando a playlist era aberta. Depois você a trocou para "só convidados". Maria abre o convite e continua do dia dela no celular de antes, mas, **em outro aparelho**, o convite não conhece a Maria e ela recomeça do dia 1.

- **a) Deixar** (o plano manda assim).
- **b) O resgate do convite adota o ouvinte que já está no cookie do aparelho,** se o convite ainda não tem ouvinte. ★ **Recomendo** se você pretende mudar a audiência com a playlist no ar. *Custo:* a rota de resgate passa a ler um cookie a mais.
- **c) Gravar isso ao abrir a página.** Evito: mudaria dados num pedido de leitura (GET).

#### 4.4. R-35 item 3. O aviso de "nova faixa" anota o convite

**Em português simples.** Quando alguém pede "Avisar quando chegar" tendo entrado por um convite, o aviso guarda de qual convite veio, **mesmo numa playlist aberta**. Se você **revoga esse convite**, o aviso daquela pessoa é apagado, ainda que ela continue podendo ouvir pelo link público.

- **a) Manter** ★. É raro: convites só aparecem para gerar quando a audiência é "só convidados". Só acontece se você voltar a playlist para "Quem tiver o link" **e** depois revogar convites. *Truque:* depois de voltar para "Quem tiver o link", **não revogue** os convites antigos.
- **b) Gravar o convite só quando a playlist é "só convidados".** Evita a surpresa; é uma mudança pequena, mas toca no caminho do aviso, que é a parte mais delicada do advento.

**Responda:** `4: b, b, b, a` (D-027, D-028, D-029, R-35.3). Sem resposta, vale a ★: **b, b, b, a**.

---

### Tarefa 5. Escolher quem modera

> ✅ **Respondida em 7/11: (c) ninguém, por enquanto.** Isso só é razoável **com o `CREATOR_INVITE_CODE` definido** (assim só quem tem o código cria playlists): na tarefa 11 ele passa a ser **obrigatório**. As denúncias que chegarem ficam guardadas sem ninguém olhar; se um dia alguém avisar de um abuso, crie o `ADMIN_TOKEN` (2 minutos) e abra `/admin`. **Um detalhe que a sua resposta não cobria:** a mesma tela `/admin` mostra se os **avisos de nova faixa** estão saindo (o selo da R-14), e isso importa no advento. Por isso eu ainda recomendo criar o `ADMIN_TOKEN` na tarefa 11, só para olhar esse selo; "ninguém modera" quer dizer apenas que você não vai olhar as denúncias.

**Quem:** você · **Tempo:** 5 minutos · **Quando:** até a tarefa 11.

**Em português simples.** Qualquer ouvinte pode **denunciar** uma playlist (link "Denunciar" no rodapé). Alguém precisa olhar as denúncias e, se for o caso, **remover** a playlist. O Sereno **não avisa** quando chega uma denúncia: é preciso abrir a página de moderação.

**As alternativas**
- **a) Só você** ★. Salve nos favoritos, **só do seu aparelho**, o endereço `https://SEU-ENDERECO/admin?token=ADMIN_TOKEN` (o token é criado na tarefa 11) e abra uma vez por semana. Quem tem esse endereço pode remover playlists: não compartilhe.
- **b) Outra pessoa de confiança.** Você passa o endereço a ela (por um canal privado). Se um dia quiser tirar o acesso, troque o `ADMIN_TOKEN` na Vercel.
- **c) Ninguém** (aceitar o risco). Razoável **só** se o `CREATOR_INVITE_CODE` está definido (assim só quem tem o código cria playlists), porque o risco de abuso fica baixíssimo.

> **Nota técnica.** `/admin` responde 404 se o token falta, não confere ou se `ADMIN_TOKEN` não existe na instância (mesma resposta de qualquer endereço inexistente). O token tem de ter **pelo menos 24 caracteres**. Como viaja na barra de endereços, se algum proxy na frente registra endereços, o token fica no registro dele (a Vercel não o mostra no painel de uso).

**Responda:** `5: a` (ou `5: b, fulana`).

---

### Tarefa 6. Decidir como revisar o código crítico (R-02)

> ✅ **Respondida em 7/11: (a) + (b).** Aceito o que existe e lancei **três revisores só de leitura** (anti-spoiler e o portão; contas, sessão e chave do editor; convites, banco e editor). **Resultado (7/11): nenhum achado quebra a promessa anti-spoiler**; o que sobrou são corridas de milissegundos, endurecimentos e lacunas de teste, tudo em [D-032](implementacao/DUVIDAS.md) e na R-02, com cada achado conferido por mim no código. O mais útil: o teste E2E do bilhete não pegaria a ordem certa (os testes unitários pegam). **Nada é grave com o que você vai ligar (convites, Google, e-mail);** dois achados sobre contas só valem com o Facebook ligado, que ficou para depois de 25/12. Se quiser, eu faço antes do congelamento uma tarefa pequena com o conserto das corridas do resgate e o teste do bilhete: é só dizer "faça". A (c), o amigo desenvolvedor, continua aberta se aparecer alguém (o roteiro de 50 minutos está em [revisao-t24-t12.md](implementacao/revisao-t24-t12.md)).

**Quem:** você · **Tempo:** 5 minutos para decidir · **Quando:** até dom 15/11.

**Em português simples.** Seis partes do código decidem se o Sereno cumpre a sua promessa (**nunca revelar uma faixa antes da hora**) ou guardam dado pessoal. O plano recomenda que **um humano** as leia. Você não programa, então tem escolhas:

| Parte | O que protege |
|---|---|
| T12 | O embaralhamento do bilhete (o texto da dica) |
| T24 (`toListenerView`) | **O único portão** por onde os dados chegam ao navegador de quem ouve |
| T04 | O banco de dados |
| T35 | O editor |
| T52 | O teste automático anti-spoiler |
| M9: T124 e T127 | A chave do editor (conta) e o portão "só convidados" (R-28, R-31) |

**As alternativas**
- **a) Aceitar como está.** Evidência que já existe: 2683 testes, testes que **quebram o código de propósito** para provar que os testes pegam (mutação), uma revisão de segurança item a item e um teste de atacante. Não é igual a um olhar humano externo.
- **b) Pedir uma revisão por agentes de IA que só leem** ★ (eu os lanço, confiro cada achado no código e te conto o que é real). Barata, rápida, acha coisas que eu não vejo; **não** substitui uma pessoa.
- **c) Um amigo desenvolvedor.** O roteiro de 50 minutos já está pronto em [revisao-t24-t12.md](implementacao/revisao-t24-t12.md), com arquivo e linha de cada trecho. É a opção mais forte.
- **d) Contratar uma revisão.** Só se o Sereno virar um serviço aberto a muita gente.

★ **Recomendo (a) + (b) antes de 1/12**, e (c) se você tiver um amigo disposto.

**Peça-me:** "faça a revisão por agentes de leitura do M9 e de T24/T12".

---

## Parte 2. Preparar e colocar o M9 no ar

### Tarefa 7. Montar o seu cofre de senhas

**Quem:** você · **Tempo:** 20 minutos · **Quando:** seg 9/11, **antes de qualquer outra coisa da Parte 2**.

**Por quê.** Daqui em diante você vai gerar várias senhas e chaves. Algumas **só aparecem uma vez**. Perder o `ADMIN_TOKEN` é incômodo; perder a senha do backup **torna o backup inútil e sem volta**.

**Passo a passo**
1. Escolha **um** gerenciador de senhas: Bitwarden (grátis, <https://bitwarden.com>) ou o do Google/Firefox. Instale a extensão no navegador e o app no celular.
2. Ative a verificação em duas etapas nas contas que mandam no Sereno: **GitHub, Vercel, Neon, Google** (e Meta, se usar o Facebook).
3. Crie uma pasta "Sereno" no cofre e **uma anotação para cada item** da tabela, já com o nome (o valor entra quando você o criar):

| Anotação | Criada em | Onde mais fica |
|---|---|---|
| Sereno: CRON_SECRET | já existe | Vercel |
| Sereno: ADMIN_TOKEN (recomendada, para o selo da saúde dos avisos) | tarefa 11 | Vercel |
| Sereno: código de convite (CREATOR_INVITE_CODE) | tarefa 11 (não existe ainda na produção) | Vercel |
| Sereno: DATABASE_URL (Neon) | já existe | Vercel (ícone de olho) |
| Sereno: senha do backup | tarefa 8 | **só aqui** |
| Sereno: link de edição de cada playlist (`/e/…`) | ao criar | **só aqui** (a menos que use conta) |
| Sereno: Google ID e secret | tarefa 14 | Vercel |
| Sereno: SMTP (Gmail app password / Brevo key) | tarefa 15 | Vercel |
| Sereno: Facebook ID e secret (só depois de 25/12) | tarefa 16 | Vercel |

**Como saber que deu certo:** você consegue abrir o cofre no celular.

---

### Tarefa 8. Fazer um backup antes de enviar o código

**Quem:** você (comandos no terminal) · **Tempo:** 40 minutos na primeira vez, 2 minutos depois · **Quando:** seg 9/11, **antes da tarefa 9**.

**Por quê.** O plano grátis da Neon só deixa "voltar no tempo" **6 horas**. A atualização do M9 **só acrescenta** tabelas e colunas (conferi a migration `0008`: não apaga nem altera nenhum dado), então o risco é baixo, mas **uma cópia completa antes de mexer no banco de produção é o hábito certo**. O backup sai **cifrado** (embaralhado com uma senha), porque o banco guarda a chave que assina os avisos push: quem a tivesse mandaria avisos em nome do seu Sereno.

**Passo a passo**
1. **Instalar o programa que copia o banco** (uma vez só). Abra o terminal (**Ctrl + Alt + T**). Cole uma linha por vez com **Ctrl + Shift + V** e **Enter** (vai pedir a senha do computador; ao digitá-la nada aparece na tela, é normal):
   ```bash
   sudo apt install -y postgresql-common
   sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh
   sudo apt install -y postgresql-client-17
   ```
   Se na segunda linha aparecer uma pergunta, aperte **Enter**. Confira: `pg_dump --version` deve mostrar `pg_dump (PostgreSQL) 17.`
2. **Criar a senha do backup** (uma vez só):
   ```bash
   (umask 077; openssl rand -base64 32 > ~/.sereno-backup-key)
   cat ~/.sereno-backup-key
   ```
   A segunda linha mostra a senha. **Copie agora para o cofre** (anotação "Sereno: senha do backup"). **Sem ela, o backup não abre e ninguém consegue recuperá-la.**
3. **Pegar o endereço do banco:** na Vercel, projeto **sonoro-sereno → Settings → Environment Variables**, ache `DATABASE_URL_UNPOOLED`, clique no **olho** e copie o valor (uma linha longa que começa com `postgresql://` e contém uma senha). **Não mande para ninguém, nem para mim.**
4. **Rodar o backup.** Troque `COLE-AQUI` pela linha copiada (mantenha as aspas) e **comece a linha com um espaço**: no Ubuntu isso faz o terminal **não guardar** o comando no histórico, e o comando contém a senha do banco.
   ```bash
   cd ~/repos/Sereno
    BACKUP_DATABASE_URL="COLE-AQUI" BACKUP_PASSPHRASE_FILE=~/.sereno-backup-key BACKUP_DIR=~/backups-sereno ./scripts/backup.sh
   ```
5. **Conferir:** `ls -lh ~/backups-sereno` deve listar um arquivo como `sereno-2026-11-09-1400.sql.gpg` com alguns KB ou MB. O script já confere sozinho que o arquivo abre de volta.
6. **Copiar o arquivo para fora deste computador** (arraste para o Google Drive, um disco externo ou outro computador). **Nunca guarde a senha do backup no mesmo lugar do arquivo.** O script não envia nada para fora e não apaga backups antigos.

**Como saber que deu certo:** existe um arquivo `.sereno-….sql.gpg` e uma cópia dele em outro lugar.

**Se der errado:** o script não deixa arquivo pela metade e mostra uma mensagem que começa com `backup:`. Me mande essa mensagem (e **só ela**, sem o endereço do banco).

**Rotina:** uma vez por semana em dezembro e **antes de qualquer mudança grande**. Posso agendar um lembrete se pedir.

> **Nota técnica.** `scripts/backup.sh` roda `pg_dump` 17 e cifra com `gpg --symmetric` (AES-256), usando o arquivo de frase de `BACKUP_PASSPHRASE_FILE`. O `pg_dump` 17 acrescenta `\unrestrict` depois de "dump complete"; o script não confere a última linha por isso. A restauração está em [self-hosting.md](self-hosting.md) ("Backup"); **não restaure sozinho sem me chamar**, porque sobrescreve o banco de produção.

---

### Tarefa 9. Enviar o código ao GitHub e deixar a Vercel publicar

**Quem:** você autoriza, eu executo · **Tempo:** 5 minutos seus, 10 de espera · **Quando:** ter 10/11 · **Depende de:** tarefas 4, 7, 8 e das mudanças que eu fizer a partir delas.

**Em português simples.** "Enviar" é o `git push`: leva os 33 commits para o GitHub. A Vercel está ligada ao GitHub, então **sozinha** monta uma versão nova e a põe no ar (de 2 a 5 minutos). No começo dessa montagem ela **atualiza a estrutura do banco** (a migration do M9). Os dois arquivos seus que estão soltos (`Ajude me escolher.txt` e `docs/PUBLICAR-NA-VERCEL.md`) **não vão**: nunca foram adicionados ao git.

**Antes de pedir o envio, confirme**
- [ ] O backup da tarefa 8 foi feito e copiado para fora.
- [x] As decisões da Parte 1 foram respondidas e implementadas (T135 a T138, em 7/11).
- [x] Rodei de novo `pnpm verify` (2683), `pnpm test:int` (1090) e o E2E depois dessas mudanças (7/11, resultado no topo deste arquivo). Antes do push eu repito.

**Passo a passo**
1. **Peça-me:** "pode fazer o push". (Se preferir fazer você: `cd ~/repos/Sereno && git push origin main`.)
2. Abra <https://github.com/MarceloGiazzon/Sereno/actions>: a CI começa (verificação, testes de ponta a ponta e Lighthouse). Leva de 10 a 20 minutos; **a Vercel não espera por ela**.
3. Abra a Vercel, projeto **sonoro-sereno → Deployments**. O deploy novo aparece como **Building** e deve virar **Ready** (verde).

**Como saber que deu certo:** a Vercel mostra **Ready** e a CI do GitHub fica verde. Siga para a tarefa 10.

**Se der errado**
- *Build Failed:* **a versão antiga continua no ar** (a Vercel não troca se a montagem falha). Abra o deploy → **Build Logs**, copie as últimas 30 linhas e me mande (sem segredos). A migration só acrescenta colunas com valor padrão, então o código antigo continua funcionando com o banco já atualizado.
- *Algo estranho depois de Ready:* **Deployments → (⋯ no deploy anterior) → Instant Rollback** (ou "Promote to Production") devolve a versão antiga em segundos. Nos planos grátis o retorno pode ficar limitado ao deploy imediatamente anterior, o que é o caso aqui. O banco **não** volta atrás, mas, como a mudança só acrescenta, a versão antiga convive com ele.

> **Nota técnica.** O comando de montagem é `vercel-build` = `pnpm db:migrate && next build` (`package.json`). Migrations novas: `0008_loose_living_lightning.sql` (tipos `auth_provider`, `email_token_kind`, `invite_status`, `playlist_audience`; `ALTER TYPE playlist_status ADD VALUE 'paused'`; tabelas `users`, `sessions`, `auth_identities`, `email_tokens`, `invites`; colunas `playlists.owner_user_id`, `playlists.audience` com padrão `link` e `push_subscriptions.invite_id`). O banco da produção é ligado só ao ambiente **Production**, então um push em outra branch (Preview) **não** toca nele. **Nunca** rode `vercel deploy` deste computador: a CLI envia o `.env` local junto.

---

### Tarefa 10. Conferir o deploy novo

**Quem:** você · **Tempo:** 10 minutos · **Quando:** logo depois da tarefa 9.

Troque `SEU-ENDERECO` pelo endereço do site. Estas conferências **não criam nada**.

- [ ] `https://SEU-ENDERECO/api/health` mostra `{"ok":true,"db":true,"version":"0.1.0"}`. Se aparecer `"db":false`, o banco não respondeu: me avise na hora.
- [ ] A página inicial abre normalmente.
- [ ] Uma playlist que já existia **abre** e a faixa de hoje aparece como antes.
- [ ] `https://SEU-ENDERECO/privacidade` agora tem as seções **Conta (opcional)** e **Convites**.
- [ ] `https://SEU-ENDERECO/entrar` dá **404**. **Isso é o esperado** enquanto nenhuma forma de entrar estiver configurada (as tarefas 14 a 16 as ligam).
- [ ] `https://SEU-ENDERECO/nova` abre e pede o código de convite (se você definiu o `CREATOR_INVITE_CODE`).
- [ ] Na Vercel, **Logs** (ou **Runtime Logs**) do último deploy não mostra erros vermelhos repetidos.

**Se alguma falhar:** print + me chame; se for grave, faça o Instant Rollback da tarefa 9.

---

### Tarefa 11. Definir as variáveis do site

**Quem:** você · **Tempo:** 20 minutos · **Quando:** ter 10/11, depois da tarefa 10.

**Em português simples.** Variáveis de ambiente são configurações do site escritas no painel da Vercel no formato **nome = valor**. O site as lê quando liga. **Toda vez que você cria ou muda uma, precisa fazer um Redeploy** para ela valer.

**Como criar uma variável (vale para esta e as próximas tarefas)**
1. Vercel → projeto **sonoro-sereno** → **Settings** → **Environment Variables**.
2. Em **Key**, o nome; em **Value**, o valor.
3. Em **Environments**, deixe marcado **só Production**.
4. Se a Vercel oferecer o botão **Sensitive** (ou "Mark as sensitive"), **ligue** para segredos: depois de salvo, ninguém consegue ler o valor (nem você), por isso ele **precisa estar no cofre**. Para dados públicos (nome, e-mail de contato), não precisa.
5. **Save**. Depois de criar **todas** as variáveis da tarefa, faça **um** Redeploy: **Deployments → ⋯ no deploy mais recente → Redeploy → Redeploy**.

**As variáveis**

| Nome | Valor | Para quê | Obrigatória? |
|---|---|---|---|
| `OPERATOR_NAME` | Seu nome como quer que apareça (`Marcelo Giazzon`) | A página de privacidade diz quem responde pelo site (LGPD). Em 2026-11-05 **não estava definida**. | **Sim, antes de divulgar** |
| `CONTACT_EMAIL` | Um e-mail que você lê | A página de privacidade mostra para quem quiser pedir remoção de dados. Em 2026-11-05 **não estava definida**. | **Sim, antes de divulgar** |
| `ADMIN_TOKEN` | A saída do comando `openssl rand -hex 16` (32 caracteres; o mínimo é 24) | Liga a tela `/admin`, que mostra o selo da **saúde dos avisos** (importa no advento) e as denúncias (você escolheu não olhá-las, tarefa 5). Confira antes se já existe; se existir, não crie outra. | Recomendada |
| `CREATOR_INVITE_CODE` | **Escolha um código seu** (4 caracteres ou mais; para o cofre) | Sem ele, qualquer pessoa que achar o site cria playlists. **Conferi em 8/11 e ele NÃO está definido na produção** (um pedido de criar sem código foi aceito; apaguei o rascunho de teste). É a condição da sua escolha de não moderar (tarefa 5). | **Sim, e é a primeira da lista** |
| `CRON_SECRET` | Já existe | Senha dos agendamentos. **Confira**, não mude. | Sim |
| `PUBLIC_URL` | `https://sonoro-sereno.vercel.app` (**sem barra no final**) | Fixa o endereço do site (links de e-mail, volta do Google, convites). Hoje o Sereno o deduz sozinho; **fixar evita surpresa depois de renomear o projeto e com o Google.** | **Sim** |
| `REPLIES_DISABLED` | `1` | Só se **não** quiser que ouvintes respondam aos bilhetes em nenhuma playlist. | Opcional |

**Nunca crie na produção:** `ALLOW_SHORT_DAYS` (dias de poucos minutos, só para testes), `SERENO_FAKE_MAIL`, `SERENO_FAKE_OAUTH`, `SERENO_TEST_CLOCK`, `SERENO_FAKE_OEMBED`, `CREATE_REQUIRES_ACCOUNT` (sem ter uma forma de entrar funcionando, **ninguém** conseguiria criar playlists).

Para gerar o `ADMIN_TOKEN`, no terminal: `openssl rand -hex 16`. Copie o resultado **para o cofre** antes de colar na Vercel.

**Como saber que deu certo:** depois do Redeploy, `https://SEU-ENDERECO/privacidade` mostra o seu nome e o seu e-mail no lugar de "o operador não se identificou". E `https://SEU-ENDERECO/admin?token=SEU-ADMIN-TOKEN` abre a moderação (sem o token, ou com um errado, dá 404, de propósito).

**Se der errado:** se a privacidade ainda mostra "não se identificou", confira a grafia exata do nome da variável (sem espaço) e se fez o Redeploy.

---

### Tarefa 12. Limitar o gasto do banco na Neon

**Quem:** você · **Tempo:** 5 minutos · **Quando:** ter 10/11.

**Por quê.** O plano grátis da Neon dá **100 horas de processamento por mês**. Se o banco "crescer sozinho" para um tamanho maior, essas horas acabam antes do fim do mês e o **banco para até o mês virar, levando o Sereno junto**. Travar o tamanho no mínimo (0,25 CU) garante que a cota dure o mês inteiro. É a proteção que mais importa em dezembro.

**Passo a passo**
1. Vercel → projeto **sonoro-sereno** → aba **Storage** → clique no banco → **Open in Neon** (abre o painel da Neon, já logado).
2. Menu da esquerda → **Branches** → a branch **main** (ou **production**).
3. Na parte **Computes**, **Edit** (ou ⋯ → **Edit**).
4. Em **Autoscaling**, deixe o mínimo **e** o máximo em **0.25 CU**.
5. Deixe **Scale to zero** (ou "Suspend compute after inactivity") **ligado**: faz o banco "dormir" quando ninguém usa, sem gastar horas.
6. **Save**.

**Como saber que deu certo:** o compute mostra **0.25 CU** (ou "0.25 ↔ 0.25").

**Efeito que você vai notar:** o **primeiro acesso depois de um tempo parado** pode demorar de 1 a 3 segundos (o banco acordando). É normal.

**Se der errado:** os nomes dos botões da Neon mudam. Mande um print da tela de Computes.

---

### Tarefa 13. Criar a regra de limite de pedidos no firewall da Vercel

**Quem:** você · **Tempo:** 10 minutos · **Quando:** ter 10/11.

**Por quê.** O Sereno conta os pedidos de cada pessoa para frear abusos, mas guarda a conta **na memória de cada instância**, e na Vercel as instâncias nascem e morrem o tempo todo. A conta quase não segura nada. A regra do firewall vale para todas as instâncias juntas. Ela só limita quem **muda** dados (criar, editar, apagar, responder, e agora entrar e abrir convites): quem só **abre e ouve** nunca é afetado.

**Limite do plano Hobby:** 3 regras personalizadas no total, e **1 delas pode ser de limite de taxa**. Esta usa a única.

**Passo a passo**
1. Vercel → projeto **sonoro-sereno** → aba **Firewall**.
2. **Configure** (ou **Edit rules**) → **+ New Rule** (ou **Add Rule**).
3. **Name:** `limite-api`.
4. Em **If**, duas condições ligadas por **AND**:
   - **Request Path** · **Starts with** · `/api/`
   - **Method** · **Is any of** (ou uma regra por método ligadas por **OR**) · `POST`, `PATCH`, `DELETE`
5. Em **Then**, escolha **Rate Limit** e preencha: Strategy **Fixed Window**; Time Window **60** segundos; Request Limit **120**; contar por **IP**; ao passar do limite, **Too Many Requests (429)**.
6. **Save Rule**.
7. **A regra só vale depois de publicar:** clique em **Review Changes** e depois em **Publish** (o botão aparece no topo da página do Firewall).

**Por que 120 por minuto:** o editor salva sozinho enquanto você digita e isso gera vários pedidos `PATCH` seguidos. 120 deixa folga e ainda barra um robô. Uma família inteira na mesma rede (mesmo IP) abrindo convites ao mesmo tempo também cabe.

**Como saber que deu certo:** a regra aparece como **Active** na página do Firewall.

**Se der errado:** se a Vercel disser que o seu plano não permite, ou se os campos tiverem outros nomes, mande um print. Se, ao editar, você vir "muitas tentativas", me diga e eu sugiro um número maior.

---

## Parte 3. Contas: Google e e-mail (o Facebook ficou para depois de 25/12)

**Pré-requisitos:** tarefas 1 e 9 prontas (o site com M9 no ar e o endereço **definitivo** decidido). Troque `SEU-ENDERECO` pelo endereço (só o nome, **sem** `https://`, onde estiver escrito "domínio"; **com** `https://` onde estiver escrito "endereço completo"). **Nunca me mande** as chaves secretas.

### Tarefa 14. Entrar com Google

**Quem:** você · **Tempo:** 30 minutos · **Quando:** qua 11 a dom 15/11 · **Só se** escolheu Google na tarefa 2.

**Por quê.** O Sereno precisa de um "ID de cliente" e de uma "chave secreta" que o Google dá ao app. Eles dizem ao Google "quem somos" e para onde devolver a pessoa depois de ela entrar.

**Passo a passo.** O Google trocou o nome da área: o que era "Tela de consentimento OAuth" hoje é o **Google Auth Platform**, com as seções **Branding**, **Audience**, **Data Access** e **Clients**. Os nomes na sua tela podem variar um pouco.
1. Abra <https://console.cloud.google.com/> e entre com a conta Google que será **dona** do Sereno (use uma que você manterá para sempre).
2. No topo, clique no **seletor de projeto → Novo projeto**. Nome: `Sereno`. **Criar**. Confira que o projeto `Sereno` ficou selecionado no topo.
3. Na busca do topo, digite **Google Auth Platform** e abra. Se for a primeira vez, clique em **Primeiros passos** (Get started) e preencha:
   - **Nome do app:** `Sereno`; **E-mail de suporte:** o seu.
   - **Público (Audience):** **Externo**.
   - **Dados de contato:** o seu e-mail. Aceite a política. **Criar**.
4. **Branding** (menu da esquerda):
   - **Página inicial do app:** o endereço completo do site.
   - **Link da política de privacidade:** `https://SEU-ENDERECO/privacidade`.
   - **Domínios autorizados:** o domínio do site (`SEU-ENDERECO`). **Se o Google recusar** por ser um subdomínio de `vercel.app`, tente `vercel.app`; se também recusar, mande um print (é o caso em que um domínio próprio, tarefa 1-B, resolve).
   - **Não envie logotipo.** Com logotipo o Google exige uma verificação de marca, que é demorada. O nome `Sereno` e o e-mail bastam.
   - **Salvar.** Se aparecer **Publish branding** ou **Verify branding**, clique.
5. **Data Access** (Acesso a dados): **Add or remove scopes** → marque só `openid`, `.../auth/userinfo.email` e `.../auth/userinfo.profile` → **Update** → **Save**. Esses três **não** exigem verificação do Google.
6. **Clients** (Clientes) → **Create client** (Criar cliente) → tipo **Web application** (Aplicativo da Web). Nome: `Sereno web`.
   - **Authorized JavaScript origins:** deixe vazio.
   - **Authorized redirect URIs** → **Add URI**: `https://SEU-ENDERECO/api/auth/google/callback` (**exato**: com `https://`, sem barra no final, sem espaço).
   - **Create**.
7. Aparecem o **Client ID** e o **Client secret**. **Copie os dois agora para o cofre**: em clientes novos o Google mostra a chave **uma vez só**. Se perder, crie uma chave nova no mesmo cliente.
8. **Audience** (Público) → **Publish app** (Publicar app) → confirme. O status deve mudar de **Testing** para **In production**. Em "Testing", só e-mails que você listar conseguem entrar e a permissão expira em 7 dias.
9. Na Vercel, crie as **duas juntas** (Production; o secret como **Sensitive**): `AUTH_GOOGLE_ID` e `AUTH_GOOGLE_SECRET`. **Redeploy.**

**Como saber que deu certo:** `https://SEU-ENDERECO/entrar` agora **abre** e mostra o botão **Continuar com Google**. Clique, escolha sua conta, aceite: você cai em **Conta** com o seu nome.

**Se der errado**
- `redirect_uri_mismatch` (erro 400): o endereço de volta cadastrado **não é idêntico** ao do Sereno. Confira `https`, o domínio, ausência de barra no fim e que `PUBLIC_URL` (tarefa 11) é o mesmo domínio.
- "Acesso bloqueado: este app não foi verificado" ou "só testadores": você esqueceu o passo 8.
- `/entrar` ainda dá 404: faltou o **par completo** das variáveis, ou o Redeploy.

> **Nota técnica.** Fluxo OAuth 2.0 com PKCE feito à mão (`src/server/auth/oauth.ts`): `GET /api/auth/google/start` gera `state` e `verifier`, grava o cookie `sereno_oauth` e redireciona; `GET /api/auth/google/callback` troca o `code` pelo token, busca o perfil e aplica as regras R26-1/R26-2. `redirectUri()` é `publicUrl + /api/auth/<provedor>/callback`. Trocar de domínio exige refazer os passos 4 e 6 e derruba as sessões. Fala com `accounts.google.com`, `oauth2.googleapis.com` e `openidconnect.googleapis.com` (única saída de rede além do YouTube, Spotify e push).

---

### Tarefa 15. E-mail e senha (SMTP)

**Quem:** você · **Tempo:** 30 a 60 minutos · **Quando:** qua 11 a dom 15/11 · **Vale:** você escolheu e-mail e senha na tarefa 2.

**Por quê.** Para criar conta com e-mail, o Sereno precisa **mandar e-mails** (confirmar o endereço, "esqueci a senha"). Isso exige um servidor de e-mail (SMTP).

**Escolha uma opção**

| | **A. Gmail com senha de app** | **B. Brevo** (grátis até 300 e-mails por dia) |
|---|---|---|
| Bom para | Começar hoje, sem domínio próprio. Até cerca de 500 por dia. | Remetente com nome próprio e painel de entregas. |
| Contra | Os e-mails saem **do seu Gmail** e têm mais chance de cair no spam. | A conta nova passa por uma análise da Brevo (pode levar algumas horas ou um dia). Os e-mails levam o selo "Sent with Brevo" no plano grátis. |
| Com domínio próprio | Não melhora | **Configure SPF e DKIM** que a Brevo pedir: sem eles, o e-mail cai no spam. |

#### Opção A: Gmail com senha de app
1. Em <https://myaccount.google.com/security>, ligue a **Verificação em duas etapas** (sem ela a opção de senha de app não aparece). **Segurança só por chave física, conta de trabalho ou "Proteção Avançada" também bloqueiam** a opção; use outra conta Gmail se for o caso.
2. Abra <https://myaccount.google.com/apppasswords>. Se der 404, busque **Senhas de app** na busca da conta.
3. Dê um nome (`Sereno`) e **Criar**. O Google mostra **16 letras** (os espaços são só para ler). **Copie agora para o cofre.** Só aparece uma vez.
4. Na Vercel, crie (Production):
   - `SMTP_URL` = `smtps://SEU-GMAIL%40gmail.com:AS16LETRAS@smtp.gmail.com:465`
     (o `@` do seu e-mail vira **`%40`**; as 16 letras **sem espaços**).
   - `MAIL_FROM` = `Sereno <SEU-GMAIL@gmail.com>`
5. **Redeploy.**
- **Atenção:** se você trocar a senha principal do Google, **todas as senhas de app são revogadas** e os e-mails param de sair.

#### Opção B: Brevo
1. Crie a conta em <https://www.brevo.com/>. Se pedir dados do negócio, preencha como pessoa física/projeto pessoal.
2. Cadastre e **verifique o remetente**: no painel, em **Senders, Domains & Dedicated IPs → Senders → Add a sender** (os nomes podem variar), com o e-mail que será o remetente. A Brevo manda um link para esse e-mail.
3. Em **Settings → SMTP & API → aba SMTP**, copie o **login SMTP** (parece um e-mail, como `a1b2c3001@smtp-brevo.com`, e **não é** o e-mail da sua conta) e clique em **Generate a new SMTP key** para criar a **chave SMTP** (**não** é a chave de API). Copie os dois para o cofre.
4. Monte a `SMTP_URL` assim: `smtp://LOGIN:CHAVE@smtp-relay.brevo.com:587`.
   **Cuidado com o `@` do login: escreva `%40`.** Exemplo: `smtp://a1b2c3001%40smtp-brevo.com:CHAVE@smtp-relay.brevo.com:587`. Se a chave tiver caracteres como `/`, `+`, `:` ou `@`, eles também precisam ser "codificados". Um jeito sem programar: no terminal, com **um espaço antes** do comando (para não ficar no histórico), `python3 -c 'import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1],safe=""))' 'TEXTO'` e use o resultado no lugar do texto.
5. `MAIL_FROM` = `Sereno <o-remetente-verificado@...>` (**o mesmo** que você verificou no passo 2).
6. **Redeploy.**

**Como saber que deu certo (as duas opções):** `https://SEU-ENDERECO/entrar` agora mostra o formulário de e-mail e senha. Faça o teste completo da [tarefa 17](#tarefa-17-conferir-que-as-contas-funcionam).

**Se der errado**
- `/entrar` dá 404: faltou uma das duas variáveis (`SMTP_URL` e `MAIL_FROM` vêm **juntas**), ou o Redeploy.
- O e-mail não chega: olhe o **spam**; confira o `%40`; confira que o remetente é o verificado; na Brevo, veja o painel de entregas.
- A **inicialização do site falha** logo depois de criar as variáveis: a `SMTP_URL` está sem `smtp://` ou `smtps://` no início, ou falta `MAIL_FROM`. Corrija e faça Redeploy (o aviso de erro cita o **nome** da variável, nunca o valor).

> **Nota técnica.** `nodemailer` com a opção `url` (`src/server/mail/transport.ts`), conexão com limite de 10 s e socket de 20 s. Porta 465 usa `smtps://` (TLS direto); 587 usa `smtp://` e sobe para STARTTLS. O e-mail é enviado **depois** da resposta (`after()`), então um SMTP lento não trava a tela. O link de confirmação e o de nova senha abrem uma página com um **botão**, e só o POST gasta o token (scanners de e-mail abrem links sozinhos). Com domínio próprio: crie os registros que a Brevo mostrar (um TXT de DKIM, o `include:spf.brevo.com` no SPF e um TXT de verificação).

---

### Tarefa 16. Entrar com Facebook (ADIADA por escolha sua: só depois de 25/12)

**Quem:** você · **Tempo:** 1 a 3 horas, e a Meta pode demorar dias · **Quando:** se for fazer, **comece até dom 14/11**.

**Por quê.** Mesma lógica do Google. A Meta é a mais burocrática: pode pedir verificação de empresa ou de desenvolvedor.

**Passo a passo.** Os nomes da Meta mudam com frequência; se algo não bater, mande um print.
1. Abra <https://developers.facebook.com/> e entre com o seu Facebook. Na primeira vez, registre-se como desenvolvedor (pede confirmação por celular).
2. **Meus apps → Criar app.** Nome `Sereno`; e-mail de contato. Caso de uso: **Autenticar e solicitar dados de usuários com o Login do Facebook**.
3. Em **Casos de uso → Personalizar**, confira que as permissões `public_profile` (padrão) e `email` estão adicionadas.
4. **Login do Facebook → Configurações.** Em **URIs de redirecionamento do OAuth válidos**, ponha `https://SEU-ENDERECO/api/auth/facebook/callback` (exato). Deixe **Login do OAuth do cliente** e **Login do OAuth na Web** ligados e **Forçar HTTPS** ligado. Salve.
5. **Configurações do app → Básico:**
   - **URL da política de privacidade:** `https://SEU-ENDERECO/privacidade`
   - **Exclusão de dados do usuário** (URL de instruções): `https://SEU-ENDERECO/privacidade#apagar`
   - **Ícone do app** (1024 × 1024; qualquer imagem simples serve), **Categoria** e **Domínios do app** (`SEU-ENDERECO`).
   - Copie o **ID do app** e a **Chave secreta do app** (pede a sua senha do Facebook para mostrar). **Para o cofre.**
6. No topo, mude o app de **Desenvolvimento** para **Ao vivo** (Live). **Enquanto estiver em Desenvolvimento, só você e os testadores cadastrados entram.** Se a Meta pedir verificação, mande um print.
7. Na Vercel, crie o **par** `AUTH_FACEBOOK_ID` e `AUTH_FACEBOOK_SECRET` (secret como **Sensitive**). **Redeploy.**

**Como saber que deu certo:** `https://SEU-ENDERECO/entrar` mostra **Continuar com Facebook**; ao clicar, você volta logado.

**Atenção (R26-1):** uma conta criada pelo Facebook **nasce sem e-mail**. Para ter senha, a pessoa adiciona e confirma um e-mail na tela **Conta**.

---

### Tarefa 17. Conferir que as contas funcionam

**Quem:** você · **Tempo:** 40 minutos · **Quando:** logo depois de cada forma de entrar ficar pronta.

**Dica:** para testar sem inventar e-mails, use **`seugmail+teste1@gmail.com`**, `+teste2` etc.: o Gmail entrega tudo na sua caixa. Se o Sereno recusar o `+`, me avise. **Use contas de teste para o passo de apagar conta.** Não apague a sua conta principal.

Marque o que viu (se não for o esperado, anote o que apareceu):

**E-mail e senha** (se ligado)
- [ ] `/criar-conta`: cria a conta; aparece "Confira o seu e-mail".
- [ ] O e-mail chega (olhe o spam); o link abre uma página **com um botão**; ao clicar, você cai em **Conta**.
- [ ] **Sair** e **Entrar** de novo com e-mail e senha funcionam.
- [ ] "Esqueci a senha" manda um e-mail; o link deixa escolher uma senha nova.
- [ ] Errar a senha **3 vezes** mostra erro sem travar (10 erros seguidos travam por 15 minutos: não precisa testar).

**Google** (se ligado)
- [ ] **Continuar com Google** leva ao Google e volta logado, em **Conta**.
- [ ] Com o **mesmo** e-mail de uma conta de e-mail e senha já confirmada: o Google entra **na mesma conta** (R26-2).

**Facebook** (se ligado)
- [ ] **Continuar com Facebook** volta logado.

**A tela Conta** (qualquer método)
- [ ] **Salvar o nome** funciona. A língua dos e-mails muda.
- [ ] **Sair de todos os aparelhos** funciona.
- [ ] *(com conta de teste)* **Apagar a conta** pede para digitar `apagar`, oferece a caixa "Apagar também as N playlists", e a conta some.

**Minhas playlists e convites logada**
- [ ] Criar uma playlist logada: aparece em **Minhas playlists** na Conta e na página inicial.
- [ ] Abrir a playlist **por `/conta`** (editar sem usar o link de edição).
- [ ] Uma playlist criada **antes** de entrar: aparece o cartão **Trazer para a conta**; depois de trazer, vai para a lista.
- [ ] **Despublicar** (em "Mais opções"; se não achar, procure a seção **Despublicar**) pede confirmação; a página pública passa a dizer "pausada por quem criou"; **Publicar de novo** a devolve.

**Me mande:** "tarefa 17 feita" e o que saiu diferente.

---

## Parte 4. Testes em celulares de verdade e revisões de texto

### Tarefa 18. Ensaiar a playlist "só para convidados"

**Quem:** você · **Tempo:** 20 minutos · **Quando:** qua 11 a dom 15/11, pelo computador, antes do celular.

**Em português simples.** Vamos criar uma playlist de teste e ver o que o criador vê.

**Passo a passo**
1. Abra `https://SEU-ENDERECO/nova` (digite o código de convite se pedir). Crie a playlist, com **2 ou 3 faixas** (cole links do YouTube).
2. Na seção **Quem pode ouvir**, escolha **Só quem eu convidar**. (Se já estiver publicada, o editor pede confirmação.)
3. Em **Convites**, no campo **Para quem (um nome por linha)**, escreva `Teste A` e `Teste B` (uma linha cada) e toque em **Gerar 2 convites**. Cada um aparece na lista como **Ainda não aberto**, com **Copiar link**, **Enviar** e **Revogar**.
4. **Publique.**
5. **Sem abrir os links de convite você mesmo** (use **Pré-visualizar** para ver como fica; senão você gasta o convite).

**Como saber que deu certo:** a lista mostra 2 convites e o painel de compartilhar diz "Só para convidados: o link público não abre sem um convite".

**Teste da porta fechada** (a promessa de privacidade). Em uma **janela anônima**, abra o **link público** da playlist (`/p/…`). Você deve ver só "Esta playlist é só para convidados": **nenhum título, nenhuma faixa**.

---

### Tarefa 19. Convites no WhatsApp, em celular de verdade (o aceite da T134)

**Quem:** você · **Tempo:** 40 minutos · **Quando:** seg 16 a qui 19/11 · **Precisa de:** um Android e um iPhone (se só tiver um, faça o que tiver) e a playlist da tarefa 18.

**Em português simples.** Este é o teste mais importante do M9. O WhatsApp e o Instagram abrem os links em um **navegador próprio**. O convite abre **uma vez só** e fica ligado ao navegador em que foi aberto. Queremos ver, num celular de verdade, o que acontece e se os remédios (aviso na tela, botão **Reabrir**, login) funcionam.

**Passo a passo (repita no Android e no iPhone)**
1. No editor, no convite **Teste A**, toque em **Copiar link** (ou **Enviar**, que abre o menu de compartilhar do aparelho). Mande-o para você mesmo pelo WhatsApp ("Mensagem para você mesmo") ou para uma pessoa de confiança que topar o teste.
2. **Teste 1: toque no link dentro do WhatsApp.** Anote:
   - Abriu dentro do WhatsApp ou no navegador do celular?
   - Apareceu o aviso **"Você está dentro de outro app. Abra este link no navegador do celular antes de tocar em Abrir…"**? (Era o esperado se abriu dentro do WhatsApp.)
   - A tela diz "**<seu nome ou Alguém>** te enviou uma playlist: …" e tem o botão **Abrir** (ou **Abrir neste aparelho**)?
3. **Teste 2: toque em Abrir.** A playlist abre? A faixa de hoje aparece?
4. **Teste 3: o mesmo link, agora no navegador do celular.** No WhatsApp, pressione o link e **copie**; cole na barra do Chrome (Android) ou do Safari (iPhone). Anote o que aparece:
   - Se o convite foi aberto **dentro** do WhatsApp, o esperado é **"Este convite já foi aberto"** com a dica de entrar na conta ou pedir para reabrir.
   - Se o WhatsApp tinha aberto no navegador do celular, o esperado é a playlist abrir direto.
5. **Teste 4: o remédio "Reabrir".** No computador, no editor, o convite **Teste A** agora aparece como **Aberto em …**. Toque em **Reabrir** e confirme. Volte ao celular e abra o link **primeiro no navegador do celular**: deve funcionar.
6. **Teste 5: com conta (se ligou alguma).** Com o convite **Teste B** (ainda não aberto), abra o link e toque em **Entrar e abrir**; entre; a playlist abre. Depois, **em outro aparelho** (o computador), entre com a mesma conta: o convite aparece em **Recebidas** na tela Conta e abre.
7. **Teste 6: revogar.** No computador, em **Teste A**, toque em **Revogar** e confirme. No celular, recarregue a playlist: deve voltar a "Esta playlist é só para convidados".
8. **Teste 7: avisos.** Com um convite aberto, na playlist, em **Receber avisos**, toque em **Avisar quando chegar** e aceite as notificações. (No iPhone, isso só funciona com o Sereno instalado na tela de início: veja a tarefa 20.)

**O que me mandar** (tabela para preencher; copie e cole):

| Teste | Android | iPhone |
|---|---|---|
| 1. Onde o WhatsApp abriu o link (dentro / navegador) | | |
| 1. Apareceu o aviso de "dentro de outro app"? | | |
| 2. Abrir funcionou? | | |
| 3. Link aberto de novo no navegador: o que apareceu? | | |
| 4. Depois de Reabrir, funcionou no navegador? | | |
| 5. Entrar e abrir; depois em outro aparelho | | |
| 6. Depois de Revogar, o que aparece? | | |
| 7. O aviso chegou? | | |
| D-024: ver abaixo | | |

**D-024: o botão "+" de adicionar faixa.** No editor, **no celular**, na seção de faixas, cole um link do YouTube no campo "Cole o link aqui" e **toque direto no "+"** (sem apertar o botão **Ir** do teclado). A faixa é adicionada? Anote **sim** ou **não**, em cada aparelho. No emulador, o toque cai na barra de baixo que reaparece e o botão não envia (as telas só se comportam assim quando o teclado está fechado e o "+" está na borda de baixo). Se falhar num celular de verdade, é um defeito para eu corrigir **antes** do advento, porque é o uso principal de quem cria no celular.

---

### Tarefa 20. Links de abrir YouTube e Spotify nos celulares (T00, D-001) e o iPhone na tela de início

**Quem:** você · **Tempo:** 30 minutos (caminho rápido) ou 1 a 2 horas (completo) · **Quando:** seg 16 a sex 20/11.

**Em português simples.** Os botões "Abrir no app do YouTube", "Abrir no Spotify", "Abrir no Brave" usam formatos de link que **cada celular trata de um jeito**, conforme os apps instalados. Nenhum simulador reproduz isso. Hoje o Sereno usa o comportamento **mais provável**; este teste confirma.

#### Caminho rápido (comece por ele)

Teste o **próprio Sereno**, sem preparar nada. Em cada celular (um Android e um iPhone; o ideal é ter, em um deles, também um celular **sem** o app do YouTube):
1. Abra uma playlist de teste **com a primeira faixa já liberada** (no editor, modo **Todos juntos**, **Primeira faixa** num dia que já passou e **Horário** já passado), com uma faixa que tenha link do YouTube **e** do Spotify.
2. No cartão da faixa de hoje, toque em cada botão (**Abrir no app do YouTube**, **Abrir no Spotify**, e os de **Outras opções**: **Abrir no navegador**, **Abrir no YouTube Music**, **Abrir no Brave** se estiver instalado).
3. Para cada toque, anote uma letra: **A** abriu o **app** certo; **N** abriu no **navegador**; **L** abriu a **loja** de apps; **X** não aconteceu nada ou deu erro; **?** perguntou com qual app abrir.
4. Teste também abrindo a playlist **de dentro do WhatsApp** e do **Instagram**: deve aparecer o aviso azul "Você está dentro do navegador de outro app… toque em ⋯ e escolha Abrir no navegador".
5. **Brave com a tela bloqueada** (Android e iPhone): abra uma faixa do YouTube pelo botão do Brave, dê play, **bloqueie a tela** e anote: a música continua? Aparecem os controles de play/pause na tela de bloqueio? Continua ao trocar de app?

**Se tudo der A ou N como esperado, você terminou.** Só se algo falhar (X ou L inesperados) vale o caminho completo.

#### Caminho completo (só se o rápido falhou): a página de teste `spikes/links.html`

Ela testa 16 variantes de link (V1 a V16), um botão para cada, para eu achar qual formato funciona. Precisa de um endereço com HTTPS para os celulares abrirem. **Duas formas:**
- **Forma 1: um túnel temporário** (terminal). Instale o `cloudflared` uma vez: `cd /tmp && wget https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb && sudo apt install -y ./cloudflared-linux-amd64.deb`. Em um terminal: `cd ~/repos/Sereno/spikes && python3 -m http.server 8080` (deixe aberto). Em outro (**Ctrl + Shift + T**): `cloudflared tunnel --url http://localhost:8080`. Aparece um endereço `https://palavras-aleatorias.trycloudflare.com`; **a página é esse endereço + `/links.html`**. Mande-o para você pelo WhatsApp (assim também testa o WhatsApp). Ao terminar, **Ctrl + C** nos dois terminais: o endereço deixa de existir.
- **Forma 2: peça-me** que ponha a página de teste dentro do próprio Sereno e a tire depois. **Se quiser isso, me diga antes de eu fazer o push da tarefa 9**, para ir no mesmo deploy. **Peça-me:** "ponha a página de teste de links no site".

Em cada celular, abra a página: no topo, um bloco de texto com os dados do aparelho (**copie e me mande uma vez por aparelho**). Toque em cada botão, **um de cada vez**, anote A, N, L, X ou ? como acima e volte à página. A tabela de resultados está em [11-spike-links.md](implementacao/11-spike-links.md) (seção **Resultados**): preencha num papel ou planilha e me mande uma foto; eu passo para o arquivo e ajusto `openTargets`.

#### O iPhone na tela de início (R-23, item 4)

No iPhone, os **avisos só funcionam com o Sereno na tela de início**. O Sereno mostra um cartão "Receba os avisos no iPhone" com o passo a passo.
1. No Safari, abra uma playlist. Deve aparecer o cartão com 3 passos (**Compartilhar → Adicionar à Tela de Início → abrir pelo ícone e tocar em Avisar quando chegar**). Toque em **Agora não** uma vez: ele deve sumir e não voltar.
2. Siga os passos: **Compartilhar → Adicionar à Tela de Início**.
3. Abra o Sereno **pelo ícone novo**. **Anote qual página abriu: a playlist ou a página inicial?** Este é o risco que registrei (o manifesto tem `start_url: "/"`): o ícone pode abrir a página inicial e, no modo "No ritmo de cada um", o app instalado pode não reconhecer o ouvinte.
4. Navegue até a playlist, toque em **Avisar quando chegar** e aceite.

**Me mande** o resultado do passo 3 e se o aviso chegou depois.

**Também olhe, no celular (R-23, itens 3 e 6):** na página de quem ouve, a **faixa do dia vem logo depois do título**? Os botões de abrir estão **em "Outras opções"**? No editor, as seções **Tema**, **Respostas** e **Mais opções** começam **fechadas**? A barra **Pré-visualizar / Publicar** some enquanto você digita? Diga o que estranhou.

---

### Tarefa 21. Ler a página de privacidade (R-15)

**Quem:** você · **Tempo:** 30 minutos · **Quando:** antes de divulgar o link a qualquer pessoa, até sex 20/11 · **Depende de:** `OPERATOR_NAME` e `CONTACT_EMAIL` definidos (tarefa 11).

**Por quê.** A página `/privacidade` explica quais dados o Sereno guarda. **Eu a escrevi e não sou advogado: leia com atenção.** O texto agora descreve também **conta** e **convites**, que são **dados pessoais** (LGPD).

**Passo a passo**
1. Abra `https://SEU-ENDERECO/privacidade` e leia as seções, em especial **Conta (opcional)**, **Convites** e **Como apagar seus dados**.
2. **Troque o idioma** no rodapé e leia também as versões em inglês e espanhol.
3. Confirme, ponto a ponto, que cada afirmação **é verdade para a sua instância**:
   - [ ] Seu nome e seu e-mail aparecem como responsável e contato.
   - [ ] Não há apagamento automático: os dados ficam enquanto a playlist ou a conta existirem (decisão sua de 2026-11-02).
   - [ ] O texto diz que a conta guarda nome, e-mail, o resumo (hash) da senha e os ids do Google e do Facebook; as sessões **não guardam IP**; os e-mails só saem por ação da pessoa.
   - [ ] O texto diz que o "para quem" de um convite pode ser o **nome de outra pessoa**, e que **quem cria vê o nome da conta que abriu cada convite**.
   - [ ] Os cookies descritos (sessão, convite, login, ouvinte) conferem com o que você aceita.
   - [ ] A seção **Como apagar seus dados** (`#apagar`) diz como alguém pede remoção; se você ligou o Facebook, esse é **o endereço que a Meta exige**.
4. **Me diga o que quer mudar, frase por frase.** Eu altero o texto e a data de atualização.

**Alternativas se ficar em dúvida jurídica:** (a) manter como está, para uso entre família e amigos; (b) consultar um advogado antes de divulgar para o público; (c) apagar playlists paradas depois de N meses, o que seria uma **tarefa nova**.

---

### Tarefa 22. Ver os temas (R-22)

**Quem:** você · **Tempo:** 15 minutos · **Quando:** até sex 20/11.

**Em português simples.** Cada playlist pode ter um tema de cores. São 14: Sereno (padrão), Claro, Escuro, Eco, Fazenda, Deserto, Synthwave, Retrô, Nerd, Halloween, Brasil, México, Argentina e EUA. Cada um tem versão **clara** e **escura**.

**Passo a passo**
1. Abra o editor da playlist de teste, desça até **Tema** e escolha um. Salva na hora.
2. Toque em **Pré-visualizar** para ver como quem ouve vai ver.
3. Para ver o escuro: ponha o celular ou o computador no modo escuro, ou use o botão de tema no topo.
4. Veja pelo menos os 3 ou 4 que você usaria.

**Me diga:** quais cores quer mudar, em qual tema e se é no claro ou no escuro (um print ajuda); se quer **enfeites** além das cores (um desenho discreto no topo, para Halloween e bandeiras); se quer **mais temas**. Uma limitação de propósito: todas as cores passam no teste de leitura (contraste mínimo), por isso o verde do Brasil e do México e o azul da Argentina ficaram um pouco mais escuros que os das bandeiras.

---

### Tarefa 23. Abrir o feed num leitor de verdade (R-19)

**Quem:** você · **Tempo:** 15 minutos · **Quando:** até sex 20/11 · **Opcional** se você não pretende divulgar o feed.

**Em português simples.** O feed é uma lista das faixas **já liberadas**, num formato que leitores de notícias (Feedly, Thunderbird) entendem. Os testes só provam que o arquivo está bem formado. **O feed só existe em playlists "Todos juntos" e abertas** (não existe em "No ritmo de cada um" nem em "só para convidados").

**Passo a passo**
1. Crie uma playlist de teste (aberta, modo **Todos juntos**) com a **Primeira faixa** num dia que já passou e o **Horário** já passado. Escreva um bilhete em uma faixa.
2. Copie o link público (`https://SEU-ENDERECO/p/…`) e acrescente `/feed.xml`.
3. Abra num leitor: no navegador, <https://feedly.com> → **Follow** → cole o endereço; ou no computador, **Thunderbird** → **Nova conta → Feed**.
4. Confira: uma entrada por faixa liberada ("Faixa N · Título — Artista"); o bilhete no texto; os links "Ouvir no YouTube" e "Ouvir no Spotify" abrem a música certa; **nenhuma faixa ainda não liberada aparece**.

**Me diga** o que viu (um print ajuda).

---

### Tarefa 24. Conferir os agendamentos e o aviso no minuto exato (R-06)

**Quem:** você · **Tempo:** 30 minutos (a maior parte é espera) · **Quando:** qua 11 a sex 20/11, **antes de montar a playlist de verdade**.

**Em português simples.** O aviso de "chegou a faixa de hoje" precisa sair **no minuto exato**. No plano grátis da Vercel os agendamentos comuns só rodam **uma vez por dia** e com até 1 hora de erro, então o Sereno usa uma **fila com atraso** (a Vercel Queues, ainda em beta) para agendar o minuto exato, e deixa o agendamento diário só como **rede de segurança**. Localmente mediu 30 ms depois do horário. Só um deploy de verdade confirma isso: é o que você vai testar.

**Passo a passo**
1. **Conferir os agendamentos.** Vercel → **Settings → Cron Jobs**. Devem aparecer dois: `/api/cron/notify` (todo dia às 11:05 UTC, 8:05 de Brasília: a rede de segurança dos avisos) e `/api/cron/revalidate-links` (todo dia às 04:00 UTC: confere se os links das faixas ainda funcionam).
2. **Montar o teste.** Crie uma playlist de teste (aberta), com 2 faixas, no modo **Todos juntos**. **Primeira faixa:** hoje. **Horário: daqui a 10 minutos** (por exemplo, se são 15:42, ponha 15:52). Fuso `America/Sao_Paulo`. Se o editor recusar o horário, me avise. **Publique.**
3. **No celular Android (Chrome),** abra o link público da playlist, vá em **Receber avisos** e toque em **Avisar quando chegar**; aceite as notificações do site. (No iPhone isso depende da tela de início: veja a tarefa 20.)
4. **Espere o minuto chegar** (deixe o celular com a tela ligada ou bloqueada, tanto faz).
5. **Anote** a hora em que a notificação chegou. **O esperado é no próprio minuto** (segundos de diferença).
6. **Limpe:** no editor, no fim da tela (ou em **Mais opções**), **Apagar playlist** (pede o título para confirmar).

**Como saber que deu certo:** a notificação chegou no minuto marcado.

**Se der errado**
- A notificação **não chegou** no minuto, mas chegou **no dia seguinte perto das 8:05**: o aviso exato (a fila) **não está funcionando** e quem segurou foi o agendamento diário. **Mande: "o aviso não chegou no minuto"**, mais um print do projeto na Vercel (a aba **Queues**, se existir, e **Logs** filtrando por `/api/queues/wake`). Eu investigo; a alternativa é o caminho com Docker (descrito em [self-hosting.md](self-hosting.md)).
- Nunca chegou: confira se aceitou as notificações do site no navegador e que o celular não está em "não perturbe".

> **Nota técnica.** `src/server/jobs/wake.ts` planeja o **próximo instante** em que alguma faixa chega para quem pediu aviso e agenda **uma** mensagem na Vercel Queues (beta), com chave de idempotência igual ao instante e 15 s de antecedência; o consumidor é `POST /api/queues/wake`, ligado por `experimentalTriggers` no `vercel.json`. Ao acordar, espera o instante exato (`sleepUntil`) e roda `notifyReleases`. Entrega "pelo menos uma vez"; o aviso leva `tag` da playlist, então duplicata é inofensiva. Limites: atraso de 0 s a 7 dias, 1 milhão de operações grátis no Hobby. O plano Hobby da Vercel é de **uso pessoal e não comercial** (R-10).

---

## Parte 5. O advento

### Tarefa 25. Montar a playlist de verdade e congelar

**Quem:** você · **Tempo:** algumas horas, espalhadas · **Quando:** sáb 21 a sex 27/11 para montar; **sáb 28/11 congela** · **Depende de:** tudo acima.

**Em português simples.** É a playlist de 25 faixas, uma por dia, de 1 a 25 de dezembro. Este passo não é "teste": é o produto.

**Antes de começar, decida**
- **Todos juntos** ou **No ritmo de cada um?** Em **Todos juntos**, todo mundo ouve a mesma faixa no mesmo dia (dia 1 = 1/12 para todos). Em **No ritmo de cada um**, o "dia 1" é quando **cada pessoa** abre a playlist. Para um advento, **Todos juntos** é o natural; o feed e o calendário só existem nele.
- **Quem pode ouvir:** **Quem tiver o link** (como sempre) ou **Só quem eu convidar** (um convite por pessoa, com as decisões da tarefa 4).

**Passo a passo**
1. Abra `https://SEU-ENDERECO/nova` (com o código de convite). **Anote o link de edição `/e/…` no cofre assim que criar: é a única chave** (a menos que esteja logado e use a conta).
2. Preencha **Título**, **descrição**, **seu nome**, **Primeira faixa: 2026-12-01**, **Horário** (por exemplo 08:00), **fuso `America/Sao_Paulo`**, modo.
3. Acrescente as **25 faixas**, cada uma com o link do YouTube e/ou do Spotify. O título e o artista vêm sozinhos; confira.
4. Escreva os **bilhetes** (a dica de cada faixa). **Regras que você precisa saber:**
   - Um bilhete **embaralha-se** nas horas anteriores à faixa (a revelação começa **24 h antes**). Com **5 palavras ou mais**, embaralham-se as palavras; mais curto que isso, as **letras**; com **menos de 5 letras** (ou só letras iguais) ele **não embaralha e só aparece inteiro na hora da música**. O editor mostra esse aviso embaixo do bilhete curto.
   - **O bilhete de uma faixa trava quando a revelação dela começa** (24 h antes). Ajustes de espaços passam; mudar texto depois não.
   - **O calendário fixo trava cerca de 24 h antes da faixa 1**, ou seja, **na manhã de 30/11** (se a faixa 1 for 8h do dia 1). **Termine de montar tudo até 29/11.**
   - Uma faixa **em revelação não pode ser movida nem removida**.
5. Use **Pré-visualizar** e `?dia=N` para ver cada dia como quem ouve veria.
6. Escolha o **Tema** (tarefa 22).
7. **Publique.** O sistema mostra a data em que a primeira faixa chega.
8. Teste como ouvinte: abra o link público numa **janela anônima** e no celular de outra pessoa; a faixa 1 deve aparecer **bloqueada** (título e capa escondidos) até 1/12.
9. **Faça um backup** (tarefa 8) e **uma cópia do link de edição** em lugar seguro.

**O congelamento (a partir de sáb 28/11):**
- Sem deploys novos, **exceto correções urgentes** (e, se fizer, **avise-me**: eu rodo tudo antes).
- Sem mudar variáveis na Vercel (cada uma exige Redeploy e é um risco).
- Sem trocar de domínio.
- Sem pausar a playlist (R26-11: os dias pausados chegam todos de uma vez).
- Sem mexer em calendário e bilhetes já travados.

**Se algo quebrar durante dezembro:** (1) **não pânico**; (2) abra `https://SEU-ENDERECO/api/health`; (3) se estiver ruim logo depois de um deploy, **Instant Rollback** (tarefa 9); (4) me mande o print e a hora.

---

### Tarefa 26. A rotina de dezembro

**Quem:** você · **Tempo:** 10 minutos por semana · **Quando:** de 1 a 25/12.

- [ ] **1 vez por semana:** fazer o **backup** (tarefa 8, passo 4) e copiá-lo para fora.
- [ ] **1 vez por semana:** abrir `https://SEU-ENDERECO/admin?token=…` (se criou o `ADMIN_TOKEN`) e olhar o **selo da saúde dos avisos** (as denúncias você escolheu não olhar; se alguém avisar de um abuso, olhe): **Atrasado** (nenhuma origem de aviso rodou nas últimas 26 horas, ou um despertar planejado passou 15 minutos sem acontecer) ou **Com falhas** (a última execução falhou). Se aparecer, me avise com um print (R-14).
- [ ] **Na semana de 7/12 e de 21/12:** abrir o painel da Neon e olhar **Usage** (horas de computação do mês): com o teto de 0,25 CU, deve ficar longe das 100 horas. Se passar de 80, me avise.
- [ ] **No dia 1/12, no horário da faixa:** abrir a playlist e conferir que a faixa 1 **apareceu** e que **o aviso chegou** no seu celular.
- [ ] **Depois de 25/12:** o M9 e o resto podem voltar a receber atualizações normais.

---

## Parte 6. Pode esperar (depois de 25/12)

| Item | O quê | Padrão se você não fizer nada |
|---|---|---|
| **R-08** | Gravar o GIF de demonstração (`docs/media/sereno.gif`). Não há `ffmpeg` nesta máquina; é uma tarefa sua, com a instância no ar. | O README fica sem GIF |
| **R-09** | Subir o piso do Lighthouse (hoje o desempenho só falha abaixo de 0,70; medido 0,99). Sugestão: 0,90. | Mantém 0,70 |
| **R-10** | O plano **Hobby** da Vercel é de **uso pessoal e não comercial**. | Aceito. Se o Sereno passar a ter fim comercial, mude para o plano Pro ou para uma VPS |
| **R-13** | Animação da revelação: ficam pequenas imperfeições (peças que se cruzam no voo em dias curtos). | Mantém |
| **R-25 / D-022** | 6 pequenos itens que dependem de teste com leitor de tela e celular (Esc em diálogos, hora repetida do horário de verão, etc.). | Mantém |
| **D-030** | Erros do banco dentro de uma **página** vão para o log do Next com os valores da consulta (invite code, impressão digital da sessão). Só quem lê o log da Vercel vê. ★ Aceitar. Só filtre o log (`params:`) se um dia compartilhar o log com mais gente. | Aceito |
| **D-031** | Duas vulnerabilidades em bibliotecas **da própria Vercel** (`@vercel/queue`: `zod` e `minimatch`), que **nunca recebem texto de uma pessoa**. Subir a versão não resolve (já está na mais nova). ★ Aceitar e eu rodo `pnpm audit --prod` de novo a cada atualização. | Aceito |
| **D-025** | O cartão "Trazer N playlists deste aparelho" pode voltar a oferecer um link que é de outra conta (caso raro). | Aceito |
| **D-026** | A moderação não remove uma playlist **pausada** (a pausa já a tira do ar). | Aceito |
| **Facebook** | A tarefa 16 (entrar com Facebook). O código está pronto; só faltam as chaves. O botão aparece sozinho quando elas existirem. | Sem botão do Facebook |
| **Telefone** | Entrar com número de telefone (SMS). Veja abaixo. | Não existe |

### Entrar com telefone (SMS): sua pergunta de 7/11

**Dá para adicionar? Dá, mas não é só ligar uma chave:** o Google e o Facebook já estavam no código; o telefone **não está**. Seria uma tarefa nova de código (cadastro por número, código de 6 dígitos por SMS, limites contra abuso, tela, textos nos três idiomas, privacidade, testes): de 6 a 10 horas minhas, em torno de uma tarefa do tamanho da T122. E pede uma conta num serviço de SMS.

**Quanto custa (valores de 2026, confira antes de decidir; mudam):**
- **Twilio Verify:** US$ 0,05 por verificação concluída **mais** o SMS, que para o Brasil aparece como cerca de US$ 0,06 (fontes de terceiros; a página da Twilio só mostra o preço dos EUA). Dá **cerca de US$ 0,11 por pessoa que se cadastra**, e o SMS que não chega ou é reenviado também é cobrado. 100 pessoas custam uns US$ 11.
- **Firebase / Google Identity Platform:** a tabela oficial do Google lista o Brasil a **US$ 0,02 por SMS**, mas exige o plano **Blaze** (cartão de crédito) e as bibliotecas do Firebase no site, o que fere a regra de não acrescentar dependências sem você decidir (AGENTS.md, regra 6) e a de que nenhuma função essencial dependa de terceiros (regra 5, que continuaria valendo porque seria opcional).
- **Não existe forma gratuita** de mandar SMS em produção.

**Os riscos que pesam mais do que o preço**
1. **Fraude de SMS** ("SMS pumping"): robôs pedem códigos para números de tarifa alta e **você paga a conta**. Defender exige limite por número e por endereço de rede e, em geral, um captcha (outra chave de terceiros). Num projeto de família, é o maior risco de uma fatura inesperada.
2. **Dado pessoal:** o número de telefone é dado pessoal na LGPD. Teria de entrar na página de privacidade, e a conta passaria a guardar mais do que hoje (nome, e-mail, hash da senha e ids do Google).
3. **Entrega no Brasil:** SMS de remetente internacional costuma chegar com atraso ou ser filtrado pelas operadoras; um remetente local pode exigir cadastro. Eu não verifiquei isto, é o que o setor costuma dizer.
4. **O que ele resolveria já está coberto:** o problema real que as contas resolvem (convite aberto dentro do WhatsApp que depois "não abre" no Chrome) o **Google** resolve, e o e-mail e senha cobre quem não tem Google. Quem só tem WhatsApp abre o link do convite e vê a playlist; só perde a vantagem de ver em outro aparelho.

**Minha recomendação:** **não antes de 25/12.** Se depois do advento sobrar gente que não consegue entrar por Google nem por e-mail, a gente reavalia, com um teto de gasto no serviço de SMS e limite por número. Se você quiser mesmo assim, diga e eu escrevo o plano (uma tarefa M10) para você aprovar; só começo depois.

Fontes dos preços: [Twilio Verify (página oficial)](https://www.twilio.com/en-us/verify/pricing), [Twilio Verify, custos e alternativas](https://www.engagelab.com/blog/twilio-verify-pricing), [Identity Platform (tabela oficial do Google)](https://cloud.google.com/identity-platform/pricing), [Firebase Auth, custos de SMS](https://supertokens.com/blog/firebase-pricing).

---

## Anexo A. Folha de respostas

Copie, preencha e cole no chat. Onde está **★**, é a minha recomendação; **sem resposta, vale a ★** (como combinamos: decido, registro em REVISOES.md, e você revisa depois).

| # | Pergunta | ★ | Sua resposta |
|---|---|---|---|
| 1 | Endereço do site (tarefa 1) | **B** se divulgar além da família; **A** se não | **Projeto `sonoro-sereno`, endereço grátis `sonoro-sereno.vercel.app`** (como A, com o nome novo) |
| 2 | Formas de entrar (tarefa 2) | Convites + Google | **Convites + Google + e-mail e senha** (telefone: pergunta respondida na Parte 6) |
| 3 | R-26, itens 1 a 12 (tarefa 3) | Sim a todas | **Sim a todas** |
| 3b | R-27 / D-023 (cadastro sobre e-mail não confirmado) | **c** | **c** (T135, com o complemento da senha guardada apagada) |
| 4a | D-027 (endereço leva o título) | **b** | **b** (T136) |
| 4b | D-028 (segundo convite no mesmo aparelho) | **b** | **b** (T137) |
| 4c | D-029 (ouvinte que já tinha cookie) | **b** (ou **a** se "Todos juntos") | **b** (T138) |
| 4d | R-35 item 3 (aviso anota o convite) | **a** (manter) | **a** |
| 5 | Quem modera (tarefa 5) | **a** (você) | **c** (ninguém, por enquanto; `CREATOR_INVITE_CODE` obrigatório) |
| 6 | Como revisar o código crítico (tarefa 6) | **a + b** | **a + b** (revisores lançados em 7/11) |

### As revisões R-28 a R-36 em uma linha cada

Cada uma está inteira em [REVISOES.md](implementacao/REVISOES.md). Se você responder "sim a todas", valem todas as decisões em vigor.

| ID | Em palavras simples | ★ |
|---|---|---|
| **R-28** | **A porta do editor mudou.** O editor agora abre por duas chaves: o link de edição (como sempre) ou, para quem é dono e está logado, o `id` da playlist. Quem tenta com o `id` sem ser dono vê o mesmo "não encontrado" de um link errado. "Guardar na minha conta" só vale para playlist **sem dono**. Se `CREATE_REQUIRES_ACCOUNT=1` sem nenhum jeito de entrar, ninguém cria playlist (por isso a tarefa 11 manda **não** criar essa variável). | Sim |
| **R-29** | **Minhas playlists na conta.** A lista mostra até 200 (inclusive as removidas pela moderação, com selo), a mais recente primeiro; a página inicial mostra as 5 mais novas; trazer playlists do aparelho tem limite de 20 por hora. | Sim |
| **R-30** | **Despublicar é pausar.** "Publicar de novo" não pede confirmação; "Despublicar" pede. A página pausada diz "pausada por quem criou"; `.ics`, feed, avisos e respostas dão "não encontrado". Cancelar o aviso continua funcionando. | Sim |
| **R-31** | **O portão de "só convidados"** (parte que protege a privacidade). Se um trecho esquece de passar quem está pedindo, o portão **fecha** (nunca abre). Título, imagem de compartilhamento e meta tags são **sempre genéricos**, mesmo para quem tem convite. O feed nunca existe para essa playlist. Passar uma playlist de "link" a "só convidados" **apaga os avisos já pedidos**. O endereço leva o título (D-027, tarefa 4.1). | Sim |
| **R-32** | **Convites.** A lista segue a ordem de criação; revogar é idempotente; reabrir um convite que não está aberto dá erro; um convite revogado depois de aberto continua mostrando quem o abriu; pausada, a playlist ainda deixa abrir o convite; o código do convite fica em texto no banco (o plano manda, para você poder copiar o link de novo). O item 7 é a D-028 (tarefa 4.2). | Sim |
| **R-33** | **Convites no editor.** A seção "Quem pode ouvir" fica depois de Faixas e do compartilhar, antes de Tema. Mudar a audiência de uma playlist **no ar** pede confirmação **nos dois sentidos**. O "para quem" salva ao sair do campo. Convite revogado só mostra o estado (sem Copiar). "Gerar" se desliga mostrando o motivo (mais de 50 nomes, passaria de 200). | Sim |
| **R-34** | **Recebidas.** Os convites guardados no aparelho vão **sozinhos** para a conta ao abrir `/conta`, uma vez por sessão. "Recebidas" lista playlists no ar (publicadas ou pausadas), uma linha por playlist, até 200. A lista do aparelho **não é apagada** depois de trazer. | Sim |
| **R-35** | **Modo presente e avisos com convite.** O cookie do ouvinte vem primeiro; quem abre um convite que já tem ouvinte recebe "já começou"; **revogar solta o ouvinte** do convite; entre o portão e a trava, um convite revogado dá 403 por alguns milissegundos. O item 3 é a tarefa 4.4. | Sim (item 3: a) |
| **R-36** | **Revisão de segurança do M9.** O log de erros inesperados passou a ser um **resumo** (nome, código e restrição do Postgres, a primeira linha da mensagem): e-mail, hash de senha, rótulo e código de convite **não vão mais para o log**. O resíduo é a D-030 (só em páginas). A revisão por agentes de leitura **não foi pedida** (tarefa 6). A varredura de 390 px passou; celular de verdade fica para a tarefa 19. | Sim (item 2: aceitar) |

### Itens antigos que ainda estão abertos, e onde cada um está neste arquivo

| ID | O quê | Tarefa |
|---|---|---|
| R-02 / R-12 | Revisão humana do código crítico | 6 |
| R-03 / D-001 | O que cada aparelho faz com os botões de abrir | 20 |
| R-06 | Aviso no minuto exato na Vercel | 24 |
| R-07 | Publicar a instância e rodar o advento | 9, 25 |
| R-14 | Selo de saúde dos avisos | 26 |
| R-15 | Página de privacidade | 21 |
| R-16 | Onde guardar o backup e a senha | 8 |
| R-19 | Feed num leitor de verdade | 23 |
| R-22 | Temas | 22 |
| R-23 | Celular e iPhone (M7) | 19, 20 |
| R-26 | Contas e convites (M9) | 3, 17, 19 |

---

## Anexo B. Glossário

| Palavra | Quer dizer |
|---|---|
| **Vercel** | Quem hospeda o Sereno de graça (deixa o site ligado). |
| **Neon** | Quem guarda o banco de dados (playlists, faixas, bilhetes, contas, convites). |
| **Deploy** | Cada vez que a Vercel pega o código do GitHub e põe uma versão nova no ar. 2 a 5 minutos. |
| **Redeploy** | Refazer o deploy à mão (necessário depois de criar ou mudar uma variável). |
| **Variável de ambiente** | Configuração do site escrita no painel da Vercel como **nome = valor**. |
| **Migration** | Atualização da estrutura do banco (tabelas e colunas). Roda sozinha no começo de cada deploy. A do M9 só **acrescenta**. |
| **Push (`git push`)** | Enviar os commits deste computador ao GitHub. |
| **CI** | Verificação automática que o GitHub roda depois de um push (testes e medições). |
| **Domínio / DNS** | O nome do site / a "agenda" que diz à internet para onde esse nome aponta. |
| **SPF / DKIM** | "Carimbos" no DNS que provam que um e-mail veio mesmo do seu domínio. Sem eles, e-mails caem no spam. |
| **SMTP** | O "correio" que envia e-mails de verdade. |
| **OAuth / "Entrar com Google"** | O jeito de o Google confirmar quem a pessoa é sem o Sereno ver a senha dela. |
| **URI de redirecionamento** | O endereço para onde o Google/Facebook devolvem a pessoa. Precisa ser **idêntico** ao cadastrado. |
| **Cookie** | Um bilhetinho que o navegador guarda no aparelho (por exemplo, "este aparelho abriu o convite X"). |
| **Slug** | O pedaço final do endereço da playlist (`/p/para-a-ana-…`). |
| **Token de edição / link de edição (`/e/…`)** | A chave secreta de quem criou: quem a tem edita a playlist. |
| **Bilhete** | A dica escrita para cada faixa, que se embaralha até a hora de a faixa chegar. |
| **Convite** | Link de uso único (`/c/…`) que dá acesso a uma playlist "só para convidados". |
| **Hash** | O "resumo" irreversível de uma senha; o Sereno guarda isso, nunca a senha. |
| **Cofre de senhas** | O programa (Bitwarden etc.) onde você guarda chaves e senhas. |

---

## Anexo C. Problemas comuns

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| Mudei uma variável e nada mudou | Faltou o **Redeploy** | Deployments → ⋯ → Redeploy |
| `/entrar` dá 404 | Nenhuma forma de entrar configurada, ou só **uma metade** do par de variáveis | Crie o par completo e faça o Redeploy |
| O site não sobe depois de criar variáveis | Valor inválido (`SMTP_URL` sem `smtp://`, `ADMIN_TOKEN` com menos de 24 caracteres, `PUBLIC_URL` sem `https://`) | Corrija o valor e faça Redeploy; o erro cita o **nome** da variável |
| `redirect_uri_mismatch` (Google) / "URL bloqueada" (Facebook) | O endereço de volta cadastrado não é idêntico ao do Sereno | Confira `https`, o domínio, ausência de barra no fim |
| O e-mail não chega | Spam, `%40` esquecido no `SMTP_URL`, remetente não verificado | Veja a pasta de spam e a tarefa 15 |
| "Este convite já foi aberto" | O convite foi aberto no navegador embutido do WhatsApp e agora você está em outro | **Reabrir** no editor e abrir **primeiro** no navegador do celular; ou entrar com conta |
| A conta travou depois de errar a senha | 10 erros seguidos travam por 15 minutos | Esperar 15 minutos ou usar "Esqueci a senha" |
| "Muitas tentativas" ao editar | A regra do firewall (120 por minuto) foi atingida | Esperar um minuto; me diga se for frequente |
| O primeiro acesso demora uns segundos | O banco "dormindo" (Scale to zero da Neon) | Normal; a segunda visita é rápida |
| Build falhou na Vercel | Qualquer erro de montagem | A versão antiga continua no ar; mande as últimas 30 linhas do **Build Logs** |

---

## Anexo D. O que nunca me mandar

`CRON_SECRET`, `ADMIN_TOKEN`, a senha do backup, o `DATABASE_URL` (ou `DATABASE_URL_UNPOOLED`), a chave secreta do Google (`AUTH_GOOGLE_SECRET`), a do Facebook (`AUTH_FACEBOOK_SECRET`), a `SMTP_URL` (a senha de app do Gmail ou a chave SMTP da Brevo), os links de edição `/e/…` de playlists de verdade, e o link de moderação `/admin?token=…`.

Pode mandar: prints (cubra qualquer segredo antes), mensagens de erro, o **nome** das variáveis, endereços **públicos** do site e de playlists abertas, e os resultados das tabelas deste arquivo.

---

## Anexo E. Onde está cada coisa

| Quero… | Abra |
|---|---|
| A lista antiga de passos (1 a 9) | [PASSOS-DA-PESSOA.md](PASSOS-DA-PESSOA.md) |
| O guia de publicar pela linha de comando | [PUBLICAR-NA-VERCEL.md](PUBLICAR-NA-VERCEL.md) (arquivo seu, ainda não versionado) |
| O plano do M9 inteiro e os passos de Google, Facebook e SMTP | [12-contas-e-convites.md](implementacao/12-contas-e-convites.md), seção 14 |
| A fila de revisões (R-01 a R-36) | [REVISOES.md](implementacao/REVISOES.md) |
| As dúvidas (D-001 a D-031) | [DUVIDAS.md](implementacao/DUVIDAS.md) |
| O roteiro de revisão de código de 50 minutos | [revisao-t24-t12.md](implementacao/revisao-t24-t12.md) |
| Subir o Sereno num servidor próprio (Docker) e restaurar backup | [self-hosting.md](self-hosting.md) |
| A página de teste de links nos celulares | `spikes/links.html` e [11-spike-links.md](implementacao/11-spike-links.md) |
