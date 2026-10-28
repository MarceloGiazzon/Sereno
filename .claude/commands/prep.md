---
description: Começa a sessão à mão: mostra o ponto de reinício da última sessão (o hook faz isso sozinho quando está ligado).
allowed-tools: Bash(python3 scripts/hooks/session_start_handoff.py:*)
---

Ponto de reinício:

!`python3 scripts/hooks/session_start_handoff.py < /dev/null`

Leia a saída acima. Ela é toda a orientação desta sessão: não refaça nada disso com outras chamadas.

Se houver uma linha PRÓXIMO, é o ponto de reinício declarado pela sessão anterior e é a AÇÃO
PADRÃO: diga em uma frase o que vai começar e comece, sem perguntar se pode. Só pare para
perguntar se o usuário já disse o que quer, se PRÓXIMO for ambíguo ou se executá-lo for destrutivo
ou difícil de desfazer.

Confira antes se PRÓXIMO já foi feito: uma sessão costuma continuar trabalhando depois de gravar o
ponto de reinício, e a linha "desde então" mostra os commits novos. Se já foi feito, diga isso em
uma linha e siga para o próximo passo óbvio do plano (`docs/implementacao/10-tarefas.md`).

Se a saída vier vazia, não há ponto de reinício: leia `docs/implementacao/PROGRESSO.md` e siga a
próxima tarefa. Se o registro estiver marcado VELHO, ou citar um commit que não existe mais aqui,
diga isso com todas as letras em vez de confiar nele.
