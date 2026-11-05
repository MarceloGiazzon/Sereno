# ADR 0005 · Contas opcionais e convites de uso único

- **Status:** aceita · 05/11/2026
- **Substitui em parte:** [0003 · Só links e zero cadastro](0003-so-links-zero-cadastro.md) (a decisão "sem contas")

## Contexto

Em 05/11/2026 a pessoa que opera o projeto pediu:

> Quero a opção de registro de usuários. Entrar com Google ou Facebook ou e-mail e senha (verificar e-mail). Permite editar, despublicar, salvar rascunho, publicar…
>
> Opção de enviar só para uma pessoa. Envia um link com um código de uso único. Enviar para x pessoas gera x códigos únicos. Se quem abrir está logado, fica registrado como ok. Se não está registrado, salva no localStorage e se futuramente a pessoa se logar ou criar uma conta, anexa essas playlists com seu código único no seu usuário.

A [ADR 0003](0003-so-links-zero-cadastro.md) decidiu o contrário ("sem contas") e o [AGENTS.md](../../AGENTS.md) dizia, na regra 5, que nenhuma funcionalidade pode exigir conta ou chave de terceiros. O que sustentava aquela decisão continua verdadeiro: o fluxo mais curto possível, a instância que sobe só com `DATABASE_URL` e a ausência de dependência de APIs que mudam. O pedido não a derruba; ele acrescenta um caminho **opcional** ao lado dela.

O plano completo (modelo de dados, API, telas, código de referência e as tarefas T113 a T134) está em [12 · Contas, publicação e convites](../implementacao/12-contas-e-convites.md).

## Decisão

| # | Decisão |
|---|---|
| D1 | **A conta é opcional.** Tudo o que funciona hoje sem conta (link de edição, link público, convite aberto sem conta) continua igual. |
| D2 | **Cada forma de entrar só existe se estiver configurada:** e-mail e senha exigem SMTP; Google e Facebook exigem as chaves deles. Sem nenhuma, as rotas de conta respondem 404 e a interface não mostra "Entrar". |
| D3 | **Convites funcionam sem nenhuma chave e sem conta.** Um código de uso único não depende de terceiros. |
| D4 | **Autenticação escrita à mão, sem biblioteca de auth:** senha com `scrypt` de `node:crypto`, sessão em tabela própria, OAuth 2.0 com PKCE por `fetch`. |
| D5 | **Uma dependência nova: `nodemailer`** (e `@types/nodemailer` em dev), só para mandar e-mail por SMTP. |
| D6 | **Sessão por cookie `HttpOnly`** com token aleatório; no banco, só o hash. |
| D7 | **Despublicar é pausar:** status novo `paused`. As travas de edição continuam como numa publicada e o endereço (`slug`) se mantém. |
| D8 | **A audiência é um campo da playlist:** `link` (padrão, como hoje) ou `invite` (só convidados). |
| D9 | **Abrir o convite exige um clique (POST), nunca só o GET.** Os apps de mensagem e os antivírus de e-mail abrem links sozinhos para gerar a prévia. |
| D10 | **O mesmo vale para o link de verificação de e-mail e o de nova senha.** A página tem um botão, e só o POST gasta o token. |
| D11 | **O código do convite fica em texto no banco** (não só o hash), para quem cria poder copiar o link de novo. O token de edição continua só como hash. |
| D12 | **O dono edita por `/e/<id da playlist>`** com a sessão, pelas mesmas rotas `/api/edit/<chave>/...`. A "chave" é o token de edição ou o uuid da playlist com a sessão do dono. |
| D13 | **Nada da conta vai para a página do ouvinte** além de `{ displayName }` no cabeçalho. A `ListenerView` não muda de forma. |
| D14 | **Playlist só para convidados, sem acesso, não mostra nada:** nem o título, nem o nome de quem criou. Só a mensagem "só para convidados". |
| D15 | **O feed Atom não existe para playlist só para convidados** (404 sempre): leitor de feed não leva cookie, e um feed aberto vazaria tudo. |

As escolhas provisórias do plano (a Facebook que nunca liga pelo e-mail, o bloqueio de login, a validade da sessão, o que apagar com a conta, e outras) estão na revisão **R-26** de [REVISOES.md](../implementacao/REVISOES.md).

## Alternativas rejeitadas

- **Uma biblioteca de auth (Auth.js, Lucia e parecidas):** é muita superfície para pouco uso. A API delas muda com frequência, e a senha, a sessão e o OAuth com PKCE são poucas linhas, testáveis e sem dependência nova (D4).
- **Obrigar a conta para tudo:** quebraria o "zero cadastro" de quem só quer criar um link e mandar. A conta fica opcional (D1).
- **Gastar o convite no GET:** o robô de prévia do WhatsApp ficaria com o convite antes da pessoa (D9).
- **Guardar o convite só no `localStorage`:** o Safari do iPhone o apaga depois de 7 dias sem visita. O cookie `HttpOnly`, gravado pelo servidor, é o registro principal; o `localStorage` guarda a mesma coisa (o pedido) e cobre o caso de o cookie ter sido apagado.

## Consequências

- **Positivas:** quem cria vê as suas playlists em qualquer aparelho, pode pausar e publicar de novo, e pode mandar um link por pessoa; quem recebe pode ouvir em qualquer aparelho depois de criar uma conta; uma instância sem chaves continua exatamente como é hoje.
- **Negativas:**
  - o banco passa a guardar dados pessoais (nome, e-mail, hash de senha, ids do Google e do Facebook, sessões), o que pede texto novo na página de privacidade e o direito de apagar a conta;
  - a página do ouvinte e a chave do editor ganham um portão novo, que precisa de teste de "sem acesso, nada sai" em cada superfície;
  - o advento começa em 1/12 e o M9 mexe nessas duas áreas: termine antes disso, ou deixe para depois de 25/12;
  - trocar de domínio depois de ligar as contas quebra os endereços de volta do Google e do Facebook, os links dos e-mails e as sessões.
