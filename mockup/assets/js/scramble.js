/*
 * Sereno — bilhete embaralhado (demonstração no cliente)
 *
 * ATENÇÃO: aqui o texto original está no navegador só para o protótipo.
 * Em produção o servidor calcula o estado e envia apenas os tokens na ordem
 * atual, com IDs opacos (análise, §3.1). O cliente só faz o FLIP entre estados.
 *
 * Uso: <p class="scramble" data-scramble data-scramble-text="…" data-seed="7" data-progress="0.42">
 * Controles opcionais, na mesma <section>: [data-scramble-range], [data-scramble-play],
 * [data-scramble-meter], [data-scramble-label], [data-scramble-sr].
 */
(function () {
  "use strict";

  var S = (window.Sereno = window.Sereno || {});
  var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  // PRNG determinístico (mulberry32): mesma semente, mesmo embaralhamento.
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffled(n, rand) {
    var arr = [];
    for (var i = 0; i < n; i++) arr.push(i);
    for (var j = n - 1; j > 0; j--) {
      var k = Math.floor(rand() * (j + 1));
      var tmp = arr[j];
      arr[j] = arr[k];
      arr[k] = tmp;
    }
    return arr;
  }

  // Palavras com a pontuação grudada (Intl.Segmenter quando disponível).
  function tokenize(text, lang) {
    if (!("Segmenter" in Intl)) return text.split(/\s+/).filter(Boolean);
    var out = [];
    var pending = "";
    var afterSpace = true;
    var seg = new Intl.Segmenter(lang || "pt", { granularity: "word" });
    for (var it = seg.segment(text)[Symbol.iterator](), s = it.next(); !s.done; s = it.next()) {
      var piece = s.value.segment;
      if (s.value.isWordLike) {
        out.push(pending + piece);
        pending = "";
        afterSpace = false;
      } else if (/\S/.test(piece)) {
        // Pontuação colada à palavra anterior (vírgula) ou à próxima (aspas de abertura).
        if (out.length && !afterSpace) out[out.length - 1] += piece.trim();
        else pending += piece.trim();
      } else {
        afterSpace = true;
      }
    }
    if (pending && out.length) out[out.length - 1] += pending;
    return out;
  }

  function opaqueId(rand) {
    return Math.floor(rand() * 2176782336).toString(36).padStart(6, "0");
  }

  function mount(el, opts) {
    opts = opts || {};
    var words = tokenize(opts.text || "", opts.lang);
    var n = words.length;
    var rand = rng(opts.seed || 1);
    var initial = shuffled(n, rand); // posição -> palavra no início da revelação
    var settleOrder = shuffled(n, rand); // ordem em que as posições se acertam
    var onChange = opts.onChange || function () {};

    var nodes = words.map(function (w, i) {
      var outer = document.createElement("span");
      outer.className = "scramble__word";
      outer.dataset.id = opaqueId(rand);
      outer.style.setProperty("--drift-delay", (-rand() * 6).toFixed(2) + "s");
      var inner = document.createElement("span");
      inner.textContent = w;
      outer.appendChild(inner);
      return outer;
    });

    // Estado puro em função do progresso p ∈ [0, 1].
    function stateAt(p) {
      // Antes da liberação ficam ao menos 2 palavras soltas: com 1, ela cairia no lugar certo.
      var k = p >= 1 ? n : n < 2 ? 0 : Math.min(n - 2, Math.floor(n * Math.pow(Math.max(0, p), 1.35)));
      var settled = {};
      settleOrder.slice(0, k).forEach(function (pos) { settled[pos] = true; });
      var loose = initial.filter(function (w) { return !settled[w]; });
      var free = [];
      for (var f = 0; f < n; f++) if (!settled[f]) free.push(f);
      var allRight = loose.length > 1 && loose.every(function (w, idx) { return w === free[idx]; });
      if (allRight) loose.push(loose.shift()); // rotação: nenhuma solta fica no lugar
      var display = new Array(n);
      var j = 0;
      for (var pos = 0; pos < n; pos++) display[pos] = settled[pos] ? pos : loose[j++];
      return { display: display, settled: settled, k: k };
    }

    function render(p, animate) {
      var st = stateAt(p);
      var first = animate && !reducedMotion.matches
        ? nodes.map(function (node) { return node.getBoundingClientRect(); })
        : null;

      st.display.forEach(function (wordIndex) { el.appendChild(nodes[wordIndex]); });
      nodes.forEach(function (node, i) { node.classList.toggle("is-settled", !!st.settled[i]); });
      el.classList.toggle("is-complete", st.k === n);

      if (first) {
        nodes.forEach(function (node, i) {
          var last = node.getBoundingClientRect();
          var dx = first[i].left - last.left;
          var dy = first[i].top - last.top;
          if (!dx && !dy) return;
          node.style.transition = "none";
          node.style.transform = "translate(" + dx + "px," + dy + "px)";
        });
        void el.offsetWidth; // força o layout antes de soltar a transição
        nodes.forEach(function (node) {
          node.style.transition = "transform var(--reveal-duration) var(--ease-reveal), color var(--dur) var(--ease)";
          node.style.transform = "";
        });
      }

      onChange({ progress: p, settled: st.k, total: n });
    }

    var current = Math.min(1, Math.max(0, opts.progress || 0));
    render(current, false);

    return {
      total: n,
      get progress() { return current; },
      setProgress: function (p, animate) {
        current = Math.min(1, Math.max(0, p));
        render(current, animate !== false);
      },
    };
  }

  function autoInit() {
    document.querySelectorAll("[data-scramble]").forEach(function (el) {
      var scope = el.closest("section") || document;
      var range = scope.querySelector("[data-scramble-range]");
      var play = scope.querySelector("[data-scramble-play]");
      var meter = scope.querySelector("[data-scramble-meter]");
      var label = scope.querySelector("[data-scramble-label]");
      var sr = scope.querySelector("[data-scramble-sr]");

      var ctrl = mount(el, {
        text: el.dataset.scrambleText,
        seed: Number(el.dataset.seed) || 1,
        lang: el.dataset.lang,
        progress: Number(el.dataset.progress) || 0,
        onChange: function (s) {
          var pct = Math.round(s.progress * 100);
          if (meter) meter.style.setProperty("--value", pct + "%");
          if (label) label.textContent = pct + "%";
          if (range && Number(range.value) !== pct) range.value = pct;
          if (sr) sr.textContent = s.progress >= 1 ? "Mensagem completa." : "Mensagem em revelação, " + pct + "%.";
        },
      });

      if (range) {
        range.addEventListener("input", function () { ctrl.setProgress(range.value / 100); });
      }

      // "Acelerar 24 h": eventos discretos, uma palavra por passo, como em produção.
      if (play) {
        var timer = null;
        play.addEventListener("click", function () {
          if (timer) {
            clearInterval(timer);
            timer = null;
            play.textContent = "Acelerar 24 h";
            return;
          }
          if (ctrl.progress >= 1) ctrl.setProgress(0, false);
          play.textContent = "Pausar";
          var step = 1 / ctrl.total;
          timer = setInterval(function () {
            var next = Math.min(1, ctrl.progress + step);
            ctrl.setProgress(next);
            if (next >= 1) {
              clearInterval(timer);
              timer = null;
              play.textContent = "Recomeçar";
            }
          }, 900);
        });
      }
    });
  }

  S.Scramble = { mount: mount, tokenize: tokenize, autoInit: autoInit };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", autoInit);
  else autoInit();
})();
