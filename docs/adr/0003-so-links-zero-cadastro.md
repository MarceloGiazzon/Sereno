# ADR 0003 · Só links e zero cadastro

- **Status:** aceita · 28/10/2026 · em parte substituída pela [0005](0005-contas-opcionais-e-convites.md) (contas opcionais). Continua valendo: faixas são links, sem chave de terceiros obrigatória, e quem não quer conta não precisa de nenhuma.

## Contexto

As revisões anteriores da análise avaliaram:
- integrar a API do Spotify, que exige Premium do dono do app, limita a 5 usuários e tem políticas que proíbem misturar serviços, jogos e sincronização visual;
- usar players embutidos, que no celular não tocam com a tela bloqueada;
- criar contas de usuário.

O autor decidiu que o criador só cola links do YouTube ou do Spotify e que ninguém precisa se cadastrar em nada.

## Decisão

- **Faixas são links do YouTube e/ou do Spotify.** Os metadados vêm do oEmbed público (e das meta tags públicas do Spotify para o artista, com uma opção para desligar).
- **O ouvinte abre a música fora do Sereno:** no app (YouTube ou Spotify), no navegador ou no Brave, ou copia o link. A tela bloqueada fica a cargo do app ou do navegador escolhido.
- **Sem contas.** O criador recebe um link secreto de edição (token de 24 caracteres; no banco, só o hash). No modo presente, o ouvinte é identificado por um cookie anônimo.
- **Nenhuma chave de terceiros é obrigatória.** As chaves VAPID do push são geradas pela própria instância.

## Consequências

- **Positivas:** sem dependência de APIs que mudam ou são revogadas; as políticas de desenvolvedor do Spotify e do YouTube não se aplicam; a instância sobe com uma única variável; o fluxo de uso é o mais curto possível.
- **Negativas:**
  - o ouvinte sai da página para ouvir;
  - não há player integrado;
  - perder o link de edição significa perder a edição (mitigado com "Minhas playlists neste aparelho" e "Enviar para mim");
  - uma instância pública sem contas exige código de convite e limites por IP contra abuso.
