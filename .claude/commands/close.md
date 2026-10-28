---
description: Fecha a sessão com segurança: grava o ponto de reinício para a próxima retomar sem reconstruir nada. Depois disso pode dar /clear.
argument-hint: [nota opcional sobre onde você está parando]
allowed-tools: Bash(python3 scripts/ai/close_session.py:*), Bash(git add docs/implementacao/sessao:*), Bash(git commit:*), Bash(git status:*)
---

Feche esta sessão.

Monte o ponto de reinício você mesmo, a partir do que aconteceu nesta conversa. Não peça ao usuário
e não releia arquivos para reconstruir. Se o usuário deixou uma nota, ela é: $ARGUMENTS

Depois rode (o `'EOF'` entre aspas faz o shell não mexer em aspas, crases nem `$` do texto; dentro
do JSON, escape aspas duplas com `\"` e não use quebra de linha de verdade):

```
python3 scripts/ai/close_session.py --json <<'EOF'
{
  "summary": "<o que esta sessão realmente fez, em 1 ou 2 frases>",
  "nextStep": "<o ponto de reinício exato, acionável sem ler mais nada>",
  "plan": "<caminho do plano seguido, se houver>",
  "blocked": "<só o que está realmente bloqueado, e por quê; \"\" se nada>",
  "verified": "<o que de fato rodou, com resultado, e o que NÃO rodou; \"none\" se nada>"
}
EOF
```

Regras para os campos, porque um ponto de reinício vago é pior que nenhum:

- **nextStep precisa funcionar a frio.** "Continuar o plano" não serve. "T31: criar
  `src/app/p/[slug]/page.tsx` com `getListenerPage`, ler 06 e `mockup/ouvinte.html` antes" serve.
  Se houver uma pergunta aberta para o usuário, ela entra aqui, junto do que fazer enquanto ele
  não responde.
- **verified é honesto.** Se nada rodou, `none`. Diga o que ficou de fora (CI, E2E, aparelhos
  reais). Nunca insinue verificação que não aconteceu.
- **blocked é bloqueio de verdade**: algo que só o usuário ou um terceiro destrava (autorizar um
  `git push`, revisão humana, teste em aparelho). "Ainda não fiz" não é bloqueio.

Depois que rodar:

1. Se o script avisou SUJO ou NÃO ENVIADO, diga isso primeiro: o ponto de reinício registra o
   estado, não salva o trabalho.
2. Faça o commit à parte só do ponto de reinício (`git add docs/implementacao/sessao`, mensagem
   `chore(sessão): ponto de reinício`, com a linha de co-autoria de costume). Nunca misture com
   código de tarefa e **nunca dê `git push` por conta própria**.
3. Mostre ao usuário a linha PRÓXIMO PASSO que o script imprimiu e diga que já pode dar `/clear`.
