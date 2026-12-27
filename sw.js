"use strict";
/* Cofre 317: service worker.
   Cacheia SOMENTE o app shell (página, estilos, scripts, manifesto e ícones)
   para funcionar offline após a primeira visita. Nunca cacheia o servidor
   de licenças nem qualquer outro domínio. Os dados do usuário ficam no
   IndexedDB e não são tocados por atualizações.
   Ao publicar uma versão nova, aumente o número da versão do cache. */

const CACHE_NAME = "cofre-317-shell-v2";
const SHELL = [
  "./",
  "index.html",
  "styles.css",
  "logic.js",
  "app.js",
  "manifest.webmanifest",
  "icon.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL))
    /* sem skipWaiting automático: a página avisa e a pessoa atualiza */
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  // Licenças e qualquer outro domínio: rede direto, sem cache.
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  // Navegação: rede primeiro (pega versão nova), cache como reserva offline.
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("index.html", copy));
          return response;
        })
        .catch(() => caches.match("index.html"))
    );
    return;
  }
  // Arquivos do shell: cache primeiro, rede como reserva.
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});
