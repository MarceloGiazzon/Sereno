# Sereno

Uma playlist em que o ouvinte recebe **uma música por dia**. Quem cria cola links do YouTube ou do Spotify, cada um com um bilhete; o bilhete da próxima faixa aparece embaralhado 24 h antes e se organiza até a hora da liberação. Sem cadastro e sem chaves de API.

## Desenvolvimento

Requisitos: Node 24 (`.nvmrc`) e pnpm 10.

```bash
pnpm install
pnpm dev     # http://127.0.0.1:3000 (use 127.0.0.1, não localhost)
pnpm build
```

O plano de implementação, as regras do projeto e o progresso estão em [docs/implementacao/](docs/implementacao/README.md) e em [AGENTS.md](AGENTS.md).
