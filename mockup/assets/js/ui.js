/*
 * Sereno — interações de interface (sem dependências)
 * Tema, abas, copiar, compartilhar, contagem regressiva, botões de abertura,
 * avisos por ambiente e verificação de links no editor.
 */
(function () {
  "use strict";

  var S = (window.Sereno = window.Sereno || {});
  var root = document.documentElement;
  var params = new URLSearchParams(location.search);

  function all(sel, scope) {
    return Array.prototype.slice.call((scope || document).querySelectorAll(sel));
  }

  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch (e) {
      return null;
    }
  }

  // Tema: automático -> claro -> escuro
  function initTheme() {
    var saved = store("sereno-theme");
    if (saved === "light" || saved === "dark") root.dataset.theme = saved;
    var names = { auto: "Tema automático", light: "Tema claro", dark: "Tema escuro" };

    all("[data-theme-toggle]").forEach(function (btn) {
      var label = btn.querySelector("[data-theme-label]") || btn;
      var paint = function () { label.textContent = names[root.dataset.theme || "auto"]; };
      paint();
      btn.addEventListener("click", function () {
        var order = ["auto", "light", "dark"];
        var next = order[(order.indexOf(root.dataset.theme || "auto") + 1) % order.length];
        if (next === "auto") delete root.dataset.theme;
        else root.dataset.theme = next;
        store("sereno-theme", next === "auto" ? null : next);
        paint();
      });
    });
  }

  function initTabs() {
    all("[data-tabs]").forEach(function (tabs) {
      var buttons = all('[role="tab"]', tabs);
      function select(btn, focus) {
        buttons.forEach(function (b) {
          var on = b === btn;
          b.setAttribute("aria-selected", String(on));
          b.tabIndex = on ? 0 : -1;
          document.getElementById(b.getAttribute("aria-controls")).hidden = !on;
        });
        if (focus) btn.focus();
      }
      buttons.forEach(function (b, i) {
        b.addEventListener("click", function () { select(b); });
        b.addEventListener("keydown", function (e) {
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          var d = e.key === "ArrowRight" ? 1 : -1;
          select(buttons[(i + d + buttons.length) % buttons.length], true);
        });
      });
    });
  }

  function flash(el, text) {
    var label = el.querySelector("[data-copy-label]") || el;
    var old = label.textContent;
    label.textContent = text;
    setTimeout(function () { label.textContent = old; }, 1600);
  }

  // data-copy="#seletor" copia o valor de um campo; data-copy-text copia o texto dado.
  function initCopy() {
    all("[data-copy], [data-copy-text]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var src = btn.dataset.copy ? document.querySelector(btn.dataset.copy) : null;
        var text = src ? src.value || src.textContent : btn.dataset.copyText;
        var done = function () { flash(btn, "Copiado"); };
        if (navigator.clipboard && window.isSecureContext) {
          navigator.clipboard.writeText(text).then(done, function () { if (src && src.select) src.select(); });
        } else if (src && src.select) {
          src.select();
          flash(btn, "Selecionado");
        }
      });
    });
  }

  function initShare() {
    all("[data-share]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var src = document.querySelector(btn.dataset.share);
        var url = src ? src.value : location.href;
        if (navigator.share) navigator.share({ title: "Sereno · link de edição", url: url }).catch(function () {});
        else flash(btn, "Copie o link acima");
      });
    });
  }

  // data-countdown="segundos restantes" -> hh:mm:ss
  function initCountdown() {
    all("[data-countdown]").forEach(function (el) {
      var end = Date.now() + Number(el.dataset.countdown) * 1000;
      function pad(n) { return String(n).padStart(2, "0"); }
      function tick() {
        var s = Math.max(0, Math.round((end - Date.now()) / 1000));
        el.textContent = pad(Math.floor(s / 3600)) + ":" + pad(Math.floor((s % 3600) / 60)) + ":" + pad(s % 60);
      }
      tick();
      setInterval(tick, 1000);
    });
  }

  // Botões "abrir": lembra a escolha e mostra o estado "tocando lá fora".
  function initOpenButtons() {
    all("[data-open]").forEach(function (a) {
      a.addEventListener("click", function (e) {
        if (a.getAttribute("href") === "#") e.preventDefault(); // protótipo
        store("sereno-open-pref", a.dataset.open);
        all("[data-playing-banner]").forEach(function (b) { b.hidden = false; });
      });
    });
  }

  // Avisos por ambiente. ?inapp=1, ?brave=1 e ?ios=1 simulam os casos no protótipo.
  function initEnvironment() {
    var env = S.env || {};
    var inApp = params.has("inapp") || (env.isInAppBrowser && env.isInAppBrowser());
    var brave = params.has("brave") || (env.isBrave && env.isBrave());
    all("[data-inapp-notice]").forEach(function (el) { el.hidden = !inApp; });
    all("[data-brave-tip]").forEach(function (el) { el.hidden = !brave; });
    all("[data-hide-in-brave]").forEach(function (el) { el.hidden = brave; });
    // ?ios=1 mostra o cartão de instalar (T84): no app ele só aparece no iPhone fora do app instalado.
    all("[data-ios-install]").forEach(function (el) { el.hidden = !params.has("ios") || inApp; });
    all("[data-ios-install-dismiss]").forEach(function (b) {
      b.addEventListener("click", function () {
        all("[data-ios-install]").forEach(function (el) { el.hidden = true; });
      });
    });
  }

  // Editor: reconhece o link colado sem chamar nenhum serviço.
  function initLinkInputs() {
    all("[data-link-input]").forEach(function (input) {
      var out = document.getElementById(input.dataset.linkInput);
      function update() {
        var v = input.value.trim();
        if (!v || !S.links) {
          out.textContent = "";
          out.dataset.state = "";
          return;
        }
        var r = S.links.parse(v);
        if (!r) {
          out.textContent = "Não reconheci esse link. Use o link de uma faixa do YouTube ou do Spotify.";
          out.dataset.state = "error";
        } else if (r.needsResolve) {
          out.textContent = "Link curto do Spotify: vamos resolver ao salvar.";
          out.dataset.state = "ok";
        } else if (r.platform === "spotify") {
          out.textContent = "Spotify · faixa " + r.id;
          out.dataset.state = "ok";
        } else {
          out.textContent = (r.music ? "YouTube Music" : "YouTube") + " · vídeo " + r.id + (r.start ? " · começa em " + r.start + " s" : "");
          out.dataset.state = "ok";
        }
      }
      input.addEventListener("input", update);
      update();
    });
  }

  // data-count-for="idDoCampo" + data-max -> "123 / 600"
  function initCounters() {
    all("[data-count-for]").forEach(function (out) {
      var field = document.getElementById(out.dataset.countFor);
      var max = out.dataset.max;
      function update() { out.textContent = field.value.length + (max ? " / " + max : ""); }
      field.addEventListener("input", update);
      update();
    });
  }

  function init() {
    initTheme();
    initTabs();
    initCopy();
    initShare();
    initCountdown();
    initOpenButtons();
    initEnvironment();
    initLinkInputs();
    initCounters();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
