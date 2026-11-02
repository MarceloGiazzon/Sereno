# Protótipo de interface

HTML, CSS e JavaScript estáticos, sem build nem dependências. Abra `index.html` no navegador ou sirva a pasta (`npx serve mockup`, `python3 -m http.server -d mockup`).

| Página | Para quem |
|---|---|
| `index.html` | Visão geral, com as duas telas lado a lado em tamanho de celular |
| `criador.html` | Quem cria a playlist: dados da playlist, faixas (links, bilhete, letra), compartilhamento |
| `ouvinte.html` | Quem ouve: faixa do dia com botões de abertura, bilhete em revelação, lista de faixas |

Estados simulados: `ouvinte.html?inapp=1` (navegador embutido) `ouvinte.html?brave=1` (ouvinte já no Brave) e `ouvinte.html?ios=1` (iPhone fora do app instalado: o cartão com o passo a passo para pôr o Sereno na tela de início).

## Estrutura para reaproveitar

```
assets/css/tokens.css      cores, tipografia, espaço, raio, sombra, movimento; tema claro/escuro
assets/css/base.css        reset, tipografia, utilitários (.page, .stack, .cluster, .grid-2)
assets/css/components.css  componentes (.btn, .card, .badge, .track, .note, .scramble, .tabs, .day, .field, …)
assets/js/links.js         Sereno.links.parse/canonical/targets e Sereno.env (sistema, Brave, navegador embutido)
assets/js/scramble.js      Sereno.Scramble: estado do bilhete em função do progresso + animação FLIP
assets/js/ui.js            tema, abas, copiar, compartilhar, contagem regressiva, avisos por ambiente
```

- **Tokens primeiro.** Nenhum componente usa cor ou medida literal. Para mudar a identidade visual, edite só `tokens.css`. O tema segue o sistema e pode ser forçado com `data-theme="light|dark"` no `<html>`.
- **Classes no padrão bloco/elemento/variante** (`.track-editor__head`, `.btn--primary`). Estados usam `.is-*` ou atributos ARIA (`aria-selected`, `hidden`), o que facilita portar para componentes de qualquer framework.
- **Comportamento por atributos `data-*`**, sem IDs fixos no JavaScript, então os mesmos scripts servem a várias instâncias na página.
- `links.js` espelha o futuro `packages/core/links`. Os destinos por sistema operacional são hipóteses a confirmar no spike de abertura de links (análise, §4.2).

## O que é só do protótipo

- **O texto do bilhete embaralhado está no HTML** (`data-scramble-text`). Em produção, o servidor envia só os tokens na ordem atual, com IDs opacos, e o cliente apenas anima entre estados (análise, §3.1).
- **`--reveal-duration` é de 1,4 s** para a demonstração. Em produção, a transição dura de 20 a 90 s.
- O bloco `.demo` (controle deslizante e "Acelerar 24 h") não existe no app.
- Os botões de abertura usam `href="#"`. No app, os endereços vêm de `Sereno.links.targets()`.
- Músicas, artistas e letras são fictícios.
