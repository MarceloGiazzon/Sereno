# ADR 0002 · Modelo anti-spoiler

- **Status:** aceita · 28/10/2026

## Contexto

O valor do produto depende de ninguém descobrir a música nem ler o bilhete antes da hora. O código é aberto, então qualquer algoritmo é conhecido pelo "atacante" (um ouvinte curioso com DevTools).

## Decisão

1. **O estado é calculado só no servidor** a partir do tempo. O cliente nunca decide uma liberação.
2. **Uma única porta de saída** para dados do ouvinte: `toListenerView()`. Faixas não liberadas expõem apenas a posição, a fase e a data.
3. **O bilhete em revelação** é enviado como palavras na ordem atual, com IDs opacos e aleatórios. A permutação inicial e a ordem de assentamento são **geradas com `crypto` ao salvar e guardadas no banco**. Nada é derivado do ID da faixa.
4. **Antes da liberação, ao menos 2 palavras ficam soltas** (`k ≤ n − 2`), e uma rotação garante que nunca caiam todas no lugar certo.
5. **Testes de vazamento** (unitários e E2E sobre o HTML bruto, incluindo o payload RSC) são obrigatórios.

## Alternativas rejeitadas

- **Enviar o texto e embaralhar no cliente** (proposta de duas análises iniciais): o texto fica visível no DevTools.
- **Semente derivada do ID da faixa:** com o código aberto, qualquer um recalcula a ordem.
- **Criptografar o texto no cliente com chave liberada na hora:** é complexo e não evita a leitura dos metadados da música.

## Consequências

- O cliente precisa buscar o próximo estado (`nextChangeAt`) para animar.
- Editar um bilhete durante a revelação reembaralha as palavras para quem está olhando. É aceito e o editor avisa.
