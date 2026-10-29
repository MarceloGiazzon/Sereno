// Service worker do Sereno: só avisos (push). Sem `fetch` handler e sem cache de propósito: a página
// do ouvinte depende da hora e nada dela pode ser guardado pronto (07-seguranca-anti-spoiler.md).

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

/** Só abre endereços do próprio site: qualquer outra coisa cai na página inicial. */
function sameOriginUrl(url) {
  const home = self.location.origin + "/";
  if (typeof url !== "string" || url === "") return home;
  try {
    const parsed = new URL(url, self.location.origin);
    return parsed.origin === self.location.origin ? parsed.href : home;
  } catch {
    return home;
  }
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    // Payload que não é JSON: mostra o aviso genérico.
  }
  if (data === null || typeof data !== "object") data = {};
  const title = data.title || "Sereno";
  const tag = data.tag || undefined;
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-72.png",
      data: { url: sameOriginUrl(data.url) },
      tag,
      // A tag (o slug) faz o aviso de hoje trocar o de ontem; sem `renotify` a troca seria
      // silenciosa. O navegador recusa `renotify` sem `tag`.
      renotify: tag !== undefined,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = sameOriginUrl(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of all) if (c.url === url && "focus" in c) return c.focus();
      return self.clients.openWindow(url);
    })(),
  );
});
