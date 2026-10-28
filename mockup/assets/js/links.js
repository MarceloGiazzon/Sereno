/*
 * Sereno — links
 * Interpreta links do YouTube e do Spotify e gera o destino de cada botão.
 * Espelha o futuro packages/core/links. Os destinos por sistema são HIPÓTESES
 * a confirmar no spike de abertura de links (análise, §4.2).
 */
(function () {
  "use strict";

  var S = (window.Sereno = window.Sereno || {});

  var YT_ID = /^[A-Za-z0-9_-]{11}$/;
  var SP_ID = /^[A-Za-z0-9]{22}$/;
  var YT_HOSTS = ["youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"];

  // "90", "1m30s", "1h2m3s" -> segundos
  function parseTime(t) {
    if (!t) return 0;
    if (/^\d+$/.test(t)) return Number(t);
    var m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    if (!m) return 0;
    return (Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60 + (Number(m[3]) || 0);
  }

  function toUrl(raw) {
    try {
      return new URL(raw);
    } catch (e) {
      try {
        return new URL("https://" + raw);
      } catch (e2) {
        return null;
      }
    }
  }

  /**
   * @returns {{platform:'youtube', id:string, start:number, music:boolean}
   *         | {platform:'spotify', id:string|null, needsResolve?:boolean}
   *         | null}
   */
  function parse(input) {
    var raw = String(input || "").trim();
    if (!raw) return null;

    var uri = raw.match(/^spotify:track:([A-Za-z0-9]{22})$/);
    if (uri) return { platform: "spotify", id: uri[1] };

    var url = toUrl(raw);
    if (!url) return null;
    var host = url.hostname.toLowerCase().replace(/^www\./, "");

    if (host === "open.spotify.com") {
      var parts = url.pathname.split("/").filter(Boolean); // aceita /intl-pt/track/ID
      var i = parts.indexOf("track");
      var id = i >= 0 ? parts[i + 1] : null;
      return id && SP_ID.test(id) ? { platform: "spotify", id: id } : null;
    }

    // Link curto: o redirecionamento é resolvido no servidor ao salvar.
    if (host === "spotify.link") return { platform: "spotify", id: null, needsResolve: true };

    if (YT_HOSTS.indexOf(host) >= 0) {
      var ytId = null;
      if (host === "youtu.be") {
        ytId = url.pathname.slice(1).split("/")[0];
      } else if (url.pathname === "/watch") {
        ytId = url.searchParams.get("v");
      } else {
        var mm = url.pathname.match(/^\/(?:live|shorts|embed)\/([^/?#]+)/);
        if (mm) ytId = mm[1];
      }
      if (!ytId || !YT_ID.test(ytId)) return null;
      return {
        platform: "youtube",
        id: ytId,
        music: host === "music.youtube.com",
        start: parseTime(url.searchParams.get("t") || url.searchParams.get("start")),
      };
    }

    return null;
  }

  // Forma canônica guardada no banco (sem parâmetros de rastreamento).
  function canonical(link) {
    if (link.platform === "spotify") return "https://open.spotify.com/track/" + link.id;
    var base = link.music ? "https://music.youtube.com/watch" : "https://www.youtube.com/watch";
    return base + "?v=" + link.id + (link.start ? "&t=" + link.start : "");
  }

  function os() {
    var ua = navigator.userAgent;
    if (/android/i.test(ua)) return "android";
    if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
    return "desktop";
  }

  function androidIntent(httpsUrl, pkg, fallback) {
    var u = new URL(httpsUrl);
    return (
      "intent://" + u.host + u.pathname + u.search +
      "#Intent;scheme=https;package=" + pkg + ";" +
      (fallback ? "S.browser_fallback_url=" + encodeURIComponent(fallback) + ";" : "") +
      "end"
    );
  }

  /** Destinos dos botões do ouvinte para um link já interpretado. */
  function targets(link, system) {
    system = system || os();
    var web = canonical(link);

    if (link.platform === "spotify") {
      return { app: web, browser: null, brave: null, copy: web };
    }

    var pkg = link.music ? "com.google.android.apps.youtube.music" : "com.google.android.youtube";
    var app = web;
    if (system === "android") app = androidIntent(web, pkg, web);
    else if (system === "ios" && !link.music) app = web.replace("https://", "youtube://");

    return {
      app: app,
      browser: web,
      brave: system === "android"
        ? androidIntent(web, "com.brave.browser", "https://play.google.com/store/apps/details?id=com.brave.browser")
        : null, // iOS: sem esquema confirmado; a interface oferece "Copiar link"
      copy: web,
    };
  }

  S.links = { parse: parse, canonical: canonical, targets: targets };

  S.env = {
    os: os,
    isBrave: function () {
      return !!(navigator.brave && typeof navigator.brave.isBrave === "function");
    },
    isInAppBrowser: function () {
      return /Instagram|FBAN|FBAV|Line\/|TikTok|Snapchat/i.test(navigator.userAgent);
    },
  };
})();
