// Minimaler Service Worker: macht die App installierbar (PWA-Kriterium) und cacht das
// statische App-Shell (HTML/JS/CSS/Icons) fürs schnellere Laden bzw. bei kurzzeitig
// fehlendem Netz. API-Aufrufe (/api/...) werden NIE gecacht - die App braucht dafür
// immer aktuelle Daten vom Server, ein Offline-Modus mit Datenspeicherung ist bewusst
// nicht Teil dieser Version.
const CACHE_NAME = "rechnung-shell-v2";
const APP_SHELL = ["/", "/manifest.json"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.pathname.startsWith("/api/")) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});

// Push-Nachrichten (z.B. "Druck fertig"): Anzeige und Klick -> App öffnen
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: "Meldung", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Rechnungssoftware", {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: data.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      // App schon offen: nach vorne holen und dort zur Meldung springen (ohne Neuladen); sonst neu öffnen
      const c = list.find((w) => "focus" in w);
      if (c) {
        c.postMessage({ type: "open", url });
        return c.focus();
      }
      return self.clients.openWindow(url);
    })
  );
});
