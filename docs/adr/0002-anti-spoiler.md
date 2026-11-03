# ADR 0002 · Modelo anti-spoiler

- **Status:** aceita · 28/10/2026

## Contexto

O valor do produto depende de ninguém descobrir a música nem ler o bilhete antes da hora. O código é aberto, então qualquer algoritmo é conhecido pelo "atacante" (um ouvinte curioso com DevTools).

## Decisão

1. **O estado é calculado só no servidor** a partir do tempo. O cliente nunca decide uma liberação.
2. **Uma única porta de saída** para dados do ouvinte: `toListenerView()`. Faixas não liberadas expõem apenas a posição, a fase e a data.
3. **O bilhete em revelação** é enviado como palavras na ordem atual, com IDs opacos e aleatórios. A permutação inicial e a ordem de assentamento são **geradas com `crypto` ao salvar e guardadas no banco**. Nada é derivado do ID da faixa.
4. **Antes da liberação, ao menos 3 peças ficam soltas** (`k ≤ n − 3`), nunca todas no lugar certo, e a ordem certa **não pode ser deduzida** do que o navegador recebeu: sobram sempre ao menos 2 bilhetes possíveis (D-021). Até 2026-10-31 eram 2 soltas, e como nunca estavam certas, estavam sempre trocadas: trocá-las de volta dava o bilhete. Por isso: 3 soltas, a primeira e a última peça assentam primeiro, nenhum sorteio que precise girar as soltas (a rotação era visível), no mínimo 5 peças e, desde que alguém viu o bilhete embaralhado, ele não muda nem sai (dois sorteios do mesmo texto, comparados, ajudam a deduzir).
5. **Testes de vazamento** (unitários e E2E sobre o HTML bruto, incluindo o payload RSC) são obrigatórios.

## Alternativas rejeitadas

- **Enviar o texto e embaralhar no cliente** (proposta de duas análises iniciais): o texto fica visível no DevTools.
- **Semente derivada do ID da faixa:** com o código aberto, qualquer um recalcula a ordem.
- **Criptografar o texto no cliente com chave liberada na hora:** é complexo e não evita a leitura dos metadados da música.

## Consequências

- O cliente precisa buscar o próximo estado (`nextChangeAt`) para animar.
- Desde a T68 (D-021), o bilhete trava quando a revelação começa para alguém: um sorteio novo do mesmo texto, comparado com o anterior, ajudaria a deduzir a ordem. Nenhum dado da música vazava pelo caminho antigo.
