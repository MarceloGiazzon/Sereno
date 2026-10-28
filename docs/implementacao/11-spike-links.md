# 11 · Spike de abertura de links

**Objetivo:** descobrir, em aparelhos reais, qual formato de link abre o **app** ou o **navegador** certo, e se o Brave toca o YouTube com a tela bloqueada. O resultado define `openTargets()` ([04](04-nucleo-de-dominio.md#targetsts)).

**Por que precisa de uma pessoa:** links universais (iOS), *App Links* e *intents* (Android) mudam de comportamento conforme o navegador, os apps instalados e a versão do sistema. Nenhum emulador reproduz isso com fidelidade.

## Página de teste (`spikes/links.html`)

Crie este arquivo exatamente assim. Ele usa um vídeo e uma faixa públicos e estáveis.

```html
<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sereno · spike de links</title>
<style>
  body { font: 16px/1.5 system-ui, sans-serif; margin: 0; padding: 16px; max-width: 640px; margin-inline: auto; background: #f7f6f2; color: #1d1c21 }
  h1 { font-size: 1.25rem } h2 { font-size: 1rem; margin-top: 24px }
  a, button { display: block; width: 100%; box-sizing: border-box; margin: 8px 0; padding: 12px; border: 1px solid #ccc; border-radius: 10px; background: #fff; color: inherit; text-decoration: none; font: inherit; text-align: left }
  code { font-size: .8rem; word-break: break-all; color: #56535d }
  pre { white-space: pre-wrap; background: #fff; padding: 12px; border-radius: 10px; font-size: .8rem }
</style>
</head>
<body>
<h1>Spike de links</h1>
<pre id="env"></pre>

<h2>Spotify</h2>
<a id="V1" href="https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC">V1 · link https do Spotify</a>
<a id="V2" href="spotify:track:4uLU6hMCjMI75M1A2tKUQC">V2 · esquema spotify:</a>

<h2>YouTube: app</h2>
<a id="V3" href="https://www.youtube.com/watch?v=jNQXAC9IVRw">V3 · https www.youtube.com</a>
<a id="V4" href="https://m.youtube.com/watch?v=jNQXAC9IVRw">V4 · https m.youtube.com</a>
<a id="V5" href="youtube://www.youtube.com/watch?v=jNQXAC9IVRw">V5 · youtube:// (iOS)</a>
<a id="V6" href="vnd.youtube:jNQXAC9IVRw">V6 · vnd.youtube: (Android)</a>
<a id="V7" href="intent://www.youtube.com/watch?v=jNQXAC9IVRw#Intent;scheme=https;package=com.google.android.youtube;S.browser_fallback_url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DjNQXAC9IVRw;end">V7 · intent app YouTube (Android)</a>
<a id="V14" href="https://music.youtube.com/watch?v=jNQXAC9IVRw">V14 · https music.youtube.com</a>
<a id="V15" href="intent://music.youtube.com/watch?v=jNQXAC9IVRw#Intent;scheme=https;package=com.google.android.apps.youtube.music;S.browser_fallback_url=https%3A%2F%2Fmusic.youtube.com%2Fwatch%3Fv%3DjNQXAC9IVRw;end">V15 · intent YouTube Music (Android)</a>

<h2>YouTube: ficar no navegador</h2>
<a id="V11" href="https://www.youtube.com/watch?v=jNQXAC9IVRw" target="_blank" rel="noopener">V11 · https com target=_blank</a>
<button id="V12" type="button">V12 · window.open(https)</button>
<button id="V16" type="button">V16 · location.assign(https) depois de 300 ms</button>
<button id="V13" type="button">V13 · copiar link (colar na barra de endereço)</button>

<h2>Brave</h2>
<a id="V8" href="intent://www.youtube.com/watch?v=jNQXAC9IVRw#Intent;scheme=https;package=com.brave.browser;S.browser_fallback_url=https%3A%2F%2Fplay.google.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dcom.brave.browser;end">V8 · intent Brave (Android)</a>
<a id="V9" href="brave://open-url?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DjNQXAC9IVRw">V9 · brave://open-url (iOS)</a>
<a id="V10" href="brave://x-callback-url/open?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DjNQXAC9IVRw">V10 · brave://x-callback-url (iOS)</a>

<script>
  const url = "https://www.youtube.com/watch?v=jNQXAC9IVRw";
  document.getElementById("V12").onclick = () => window.open(url, "_blank", "noopener");
  document.getElementById("V16").onclick = () => setTimeout(() => location.assign(url), 300);
  document.getElementById("V13").onclick = async (e) => {
    try { await navigator.clipboard.writeText(url); e.target.textContent = "V13 · copiado!"; }
    catch (err) { e.target.textContent = "V13 · falhou: " + err; }
  };
  const env = {
    userAgent: navigator.userAgent,
    brave: !!(navigator.brave && navigator.brave.isBrave),
    inApp: /Instagram|FBAN|FBAV|Line\/|TikTok|Snapchat/i.test(navigator.userAgent),
    standalone: matchMedia("(display-mode: standalone)").matches,
    touch: navigator.maxTouchPoints,
  };
  document.getElementById("env").textContent = JSON.stringify(env, null, 2);
</script>
</body>
</html>
```

## Como testar

1. Publique a página em HTTPS: GitHub Pages, Netlify Drop ou `npx serve spikes` com `cloudflared tunnel --url http://localhost:3000`.
2. Para cada **ambiente** da tabela, abra a página e toque em cada variante. Anote o que aconteceu com um dos códigos:

| Código | Significa |
|---|---|
| **A** | Abriu o **app** esperado |
| **N** | Abriu no **navegador atual** (nova aba ou mesma aba) |
| **B** | Abriu no **Brave** (vindo de outro navegador) |
| **L** | Abriu a **loja** de apps |
| **P** | Perguntou ao usuário (diálogo do sistema) |
| **X** | Nada aconteceu, ou deu erro |
| **—** | Não se aplica |

3. Repita os ambientes Android e iOS **com e sem** o app do YouTube instalado (ou desativado).
4. Copie o JSON do bloco "env" de cada ambiente para o fim deste documento (serve para calibrar `detectOS` e `isInAppBrowser`).

## Teste de reprodução em segundo plano (Brave)

Em cada aparelho com o Brave:
1. Ative a reprodução em segundo plano: *Configurações → Mídia* (ou o nome equivalente na versão instalada). Se houver a opção, atualize as listas de filtro em *Shields*.
2. Abra `https://www.youtube.com/watch?v=jNQXAC9IVRw` no Brave e dê play.
3. Bloqueie a tela por 60 segundos. Anote se o som continuou e se os controles apareceram na tela de bloqueio.
4. Repita trocando para outro app em vez de bloquear.

## Resultados

Preencha. Data do teste: ____ · Versões (Android, iOS, Chrome, Brave, Safari, YouTube, Spotify): ____

| Variante | Android Chrome (com app) | Android Chrome (sem app) | Android Brave | iOS Safari (com app) | iOS Safari (sem app) | iOS Brave | WhatsApp (in-app) | Instagram (in-app) |
|---|---|---|---|---|---|---|---|---|
| V1 Spotify https | | | | | | | | |
| V2 spotify: | | | | | | | | |
| V3 youtube https | | | | | | | | |
| V4 m.youtube | | | | | | | | |
| V5 youtube:// | | | | | | | | |
| V6 vnd.youtube | | | | | | | | |
| V7 intent YouTube | | | | | | | | |
| V14 music https | | | | | | | | |
| V15 intent YT Music | | | | | | | | |
| V11 _blank | | | | | | | | |
| V12 window.open | | | | | | | | |
| V16 location.assign | | | | | | | | |
| V13 copiar | | | | | | | | |
| V8 intent Brave | | | | | | | | |
| V9 brave://open-url | | | | | | | | |
| V10 brave://x-callback | | | | | | | | |

| Segundo plano no Brave | Android | iOS |
|---|---|---|
| Tela bloqueada: continua tocando? | | |
| Controles na tela de bloqueio? | | |
| Troca de app: continua tocando? | | |

### Decisão (preencher depois da tabela)

| Botão | Android | iOS | Desktop |
|---|---|---|---|
| Abrir no app do YouTube | V7 (hipótese) | V5 (hipótese) | V3 |
| Abrir no navegador | V3 (hipótese) | V3 (hipótese) | V3 |
| Abrir no Brave | V8 (hipótese) | não exibir (hipótese) | não exibir |
| Abrir no Spotify | V1 (hipótese) | V1 (hipótese) | V1 |

Se "Abrir no navegador" abrir o app em vez do navegador (código **A** onde se esperava **N**), teste V11, V12 e V16. Se nenhum resolver, o botão vira **"Copiar link"** com a instrução "cole na barra de endereço", e essa decisão é registrada aqui.

### JSON de ambiente coletado

```text
(cole aqui)
```
