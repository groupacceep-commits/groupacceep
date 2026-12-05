/* =========================================================
   ACCEEP Group – Service worker (application installable)
   • Pages, CSS et JS : réseau d'abord (toujours la dernière version),
     copie locale en secours si le téléphone est hors ligne.
   • Images : copie locale d'abord (chargement rapide).
   • Supabase, Google, Resend… (autres domaines) : jamais mis en cache.
   ========================================================= */
const VERSION = "acceep-v1";
const PRECACHE = ["/", "/solutions", "/contact", "/assets/css/style.css", "/assets/css/sections.css", "/assets/css/engineering.css",
  "/assets/css/energy.css", "/assets/js/config.js", "/assets/js/i18n.js", "/assets/js/main.js", "/assets/img/logo-acceep-300.png", "/assets/img/icon-192.png"];
const PRIVATE = /^\/(admin|espace|connexion|verifier)(\.html)?$/;

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(PRECACHE)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;

  // Images : cache d'abord
  if (url.pathname.startsWith("/assets/img/")) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    })));
    return;
  }

  // Pages, CSS, JS : réseau d'abord, secours hors ligne
  e.respondWith(fetch(req).then(res => {
    if (res.ok && !PRIVATE.test(url.pathname)) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || (req.mode === "navigate" ? caches.match("/") : undefined))));
});
