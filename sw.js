"use strict";
/* Cofre 317: service worker.
   Cacheia SOMENTE o app shell (página, estilos, scripts, manifesto e ícones)
   para funcionar offline após a primeira visita. Nunca cacheia o servidor
   de licenças nem qualquer outro domínio. Os dados do usuário ficam no
   IndexedDB e não são tocados por atualizações.

   Atualização (v1.3.1, mantida até a v1.3.5): o SW novo NÃO espera as abas fecharem —
   skipWaiting na instalação + clients.claim na ativação, e a página
   recarrega uma única vez ao trocar o controlador. HTML/JS/CSS são
   network-first (revalidando), então versão nova chega ao reabrir ou
   recarregar; o cache é só a reserva offline. Ao publicar versão nova,
   aumente o número da versão do cache. */

const CACHE_NAME = "cofre-317-shell-v10";
const SHELL = [
  "./",
  "index.html",
  "styles.css",
  "logic.js",
  "app.js",
  "manifest.webmanifest",
  "icon.svg"
];
/* Arquivos que definem a versão: rede primeiro, cache como reserva. */
const NETWORK_FIRST = /\.(?:html|js|css|webmanifest)$/;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      /* cache:"reload" ignora o cache HTTP: o shell guardado é o novo,
         nunca uma cópia velha servida pelo navegador. */
      .then((cache) => cache.addAll(
        SHELL.map((path) => new Request(path, { cache: "reload" }))
      ))
      .then(() => self.skipWaiting())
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

function networkFirst(request, cacheKey) {
  /* no-store ignora o cache HTTP (Pages guarda por minutos):
     versão nova chega já na reabertura. Offline, cai para o cache
     do shell, que continua sendo atualizado a cada resposta boa. */
  return fetch(request.url, { cache: "no-store", credentials: "same-origin" })
    .then((response) => {
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey || request, copy));
      }
      return response;
    })
    .catch(() => caches.match(cacheKey || request, { ignoreSearch: true })
      .then((cached) => cached || caches.match("index.html")));
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  // Licenças e qualquer outro domínio: rede direto, sem cache.
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  // Navegação e arquivos de versão: rede primeiro (pega versão nova).
  if (event.request.mode === "navigate") {
    event.respondWith(networkFirst(event.request, "index.html"));
    return;
  }
  if (NETWORK_FIRST.test(url.pathname)) {
    event.respondWith(networkFirst(event.request));
    return;
  }
  // Ícones e demais arquivos do shell: cache primeiro, rede como reserva,
  // atualizando o cache em segundo plano.
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fromNetwork = fetch(event.request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || fromNetwork;
    })
  );
});
