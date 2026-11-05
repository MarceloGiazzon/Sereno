# Plano de implementação do Sereno

Este conjunto de documentos descreve **como construir o Sereno do zero até o lançamento**, em tarefas pequenas e verificáveis. Ele foi escrito para ser seguido por uma IA de código (ou uma pessoa) que não participou das discussões de produto. Tudo o que é preciso decidir já está decidido aqui; o que não estiver, vai para [DUVIDAS.md](DUVIDAS.md).

## O que é o Sereno, em 5 linhas

- Alguém cria uma playlist colando **links do YouTube ou do Spotify**, um por dia, cada um com um **bilhete**.
- Quem recebe o link vê **uma faixa liberada por dia**.
- O bilhete da próxima faixa aparece **embaralhado 24 h antes** e se organiza devagar, até ficar completo na hora da liberação.
- O ouvinte toca a música **no app ou no navegador** (o Brave toca o YouTube com a tela bloqueada).
- **Zero cadastro obrigatório:** criar, publicar, ouvir e convidar funcionam sem conta e sem chaves de API. Qualquer pessoa pode subir a própria instância. A conta (e-mail e senha, Google, Facebook) é **opcional** desde o M9 e só aparece quando a instância configura as chaves ([ADR 0005](../adr/0005-contas-opcionais-e-convites.md)).

## Ordem de leitura

| # | Documento | Quando ler |
|---|---|---|
| — | [AGENTS.md](../../AGENTS.md) | **Antes de tudo.** Regras inegociáveis e comandos. |
| 01 | [Escopo e decisões](01-escopo-e-decisoes.md) | Uma vez, no início |
| 02 | [Arquitetura](02-arquitetura.md) | Uma vez; volte sempre que criar um arquivo novo |
| 03 | [Modelo de dados](03-modelo-de-dados.md) | Tarefas de banco (T04, T20) |
| 04 | [Núcleo de domínio](04-nucleo-de-dominio.md) | Tarefas T10 a T16 (código de referência completo) |
| 05 | [API](05-api.md) | Tarefas de rotas (T25, T26 e outras) |
| 06 | [Telas e componentes](06-telas-e-componentes.md) | Tarefas de interface (T30 em diante) |
| 07 | [Segurança e anti-spoiler](07-seguranca-anti-spoiler.md) | **Antes de qualquer tarefa que entregue dados ao ouvinte** |
| 08 | [Testes](08-testes.md) | Em toda tarefa (cada uma tem testes) |
| 09 | [Infraestrutura e deploy](09-infra-e-deploy.md) | Tarefas T03, T05, T38 e T54 |
| 10 | [Tarefas](10-tarefas.md) | **O roteiro.** Siga na ordem. |
| 11 | [Spike de abertura de links](11-spike-links.md) | Tarefa T00 (feita com aparelhos reais por uma pessoa) |
| 12 | [Contas e convites](12-contas-e-convites.md) | **Antes da T113.** O plano inteiro do M9 (T113 a T134); depois, a cada tarefa, as seções do "Ler antes" |
| — | [PROGRESSO.md](PROGRESSO.md) | Atualize ao fim de cada tarefa |
| — | [DUVIDAS.md](DUVIDAS.md) | Sempre que travar |
| — | [REVISOES.md](REVISOES.md) | O que depende de uma pessoa ou foi decidido provisoriamente (sem bloquear) |
| — | [Glossário](#glossário) | Quando um termo não estiver claro |

## Marcos

| Marco | O que entrega | Tarefas | Meta (12 h/semana a partir de 02/11/2026) |
|---|---|---|---|
| **M0: fundação** | Projeto criado, banco, CI, spike de links feito | T00–T05 | 08/11 |
| **M1-advento** | Página do ouvinte completa; playlist criada por JSON | T10–T16, T20–T21, T24, T26, T30–T33, T36, T38, T39 | 30/11 |
| **M1: MVP** | Tela de criação sem conta, publicação, compartilhamento | T22, T23, T25, T27, T34, T35 | 13/12 |
| **M2: retenção e conteúdo** | `.ics`, modo presente, push, letra e tradução, denúncia | T40–T46 | 17/01 |
| **M3: qualidade e lançamento** | i18n pt/es/en, acessibilidade, E2E, guia de instalação | T50–T55 | 07/02 |
| **M4: extras** | Cifras, reordenação por arrastar | T60–T61 | 21/02 |
| **M9: contas e convites** | Conta opcional (e-mail e senha, Google, Facebook), despublicar, playlist só para convidados com convites de uso único | T113–T134 | **antes de 1/12**, ou depois de 25/12 (o advento mexe nas mesmas áreas) |

A **rota do advento** (M1-advento) existe para que uma playlist real comece a rodar em 1º de dezembro. Nela, a playlist é criada a partir de um arquivo JSON (T39), e a tela de criação vem depois.

## Como usar este plano com uma IA

Peça **uma tarefa por vez**, colando este modelo:

```text
Implemente a tarefa T13 de docs/implementacao/10-tarefas.md.
Antes, leia AGENTS.md e as seções indicadas em "Ler antes" da tarefa.
Altere apenas os arquivos listados. Ao terminar, rode `pnpm verify`,
mostre a saída, marque a tarefa em PROGRESSO.md e faça o commit "T13: <título>".
Se algo estiver ambíguo, registre em DUVIDAS.md e pare.
```

**Revisão humana recomendada** depois de: T04 (schema), T12 (motor de revelação), T24 (view do ouvinte), T35 (editor) e T52 (testes E2E anti-spoiler).

## Glossário

| Termo | Significado |
|---|---|
| **Faixa** | Uma música da playlist, identificada por `position` (1, 2, 3…). |
| **Liberação (`releaseAt`)** | Instante em que a faixa fica disponível. |
| **Janela de revelação** | As 24 h antes da liberação (ou `dayLengthSeconds`, se for menor). Nela, o bilhete aparece embaralhado. |
| **Fase** | `locked` (antes da janela), `revealing` (dentro da janela) ou `released` (liberada). |
| **Bilhete (`note`)** | Comentário do criador para uma faixa. |
| **Token** | Uma palavra do bilhete, com a pontuação colada. |
| **Assentada (`settled`)** | Palavra que já está na posição final. |
| **Calendário fixo** | Todos os ouvintes recebem a mesma faixa no mesmo dia. |
| **Modo presente (`per_listener`)** | O dia 1 começa quando cada ouvinte abre a playlist pela primeira vez. |
| **Link de edição** | URL secreta `/e/<token>`, a forma de editar uma playlist criada sem conta. Com conta (opcional, M9), o dono também edita por `/e/<id da playlist>`. |
| **Instância** | Uma cópia do Sereno no ar, operada por alguém. |
| **Spoiler** | Qualquer informação que permita saber a música antes da liberação. |
