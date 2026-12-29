"use strict";
/* Testes do service worker (atualização v1.3.1–v1.3.3). Rode: node --test tests/
   Simula um aparelho preso na versão antiga: caches velhos presentes,
   rede servindo a versão nova. Garante skipWaiting, claim, limpeza dos
   caches antigos, network-first em JS/HTML e reserva offline. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ORIGIN = "https://domingos-neto.github.io";
const BASE = ORIGIN + "/cofre-317/";

function makeWorld({ online = true } = {}) {
  const listeners = {};
  const stores = new Map(); // cacheName -> Map(url -> body)
  // Aparelho preso na v1.2.0: cache antigo com app.js velho.
  stores.set("cofre-317-shell-v3", new Map([[BASE + "app.js", "APP_ANTIGO"]]));
  stores.set("cofre-317-shell-v4", new Map([[BASE + "app.js", "APP_ANTIGO"]]));
  const calls = { skipWaiting: 0, claim: 0, fetches: [] };

  function response(body) {
    return {
      ok: true, status: 200, body,
      clone() { return response(body); },
      async text() { return body; }
    };
  }
  const cacheApi = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        async addAll(requests) {
          for (const req of requests) {
            const res = await world.fetch(req);
            store.set(new URL(req.url || req, BASE).href, res.body);
          }
        },
        async put(key, res) {
          store.set(new URL(typeof key === "string" ? key : key.url, BASE).href, res.body);
        },
        async match(key) {
          const body = store.get(new URL(typeof key === "string" ? key : key.url, BASE).href);
          return body === undefined ? undefined : response(body);
        }
      };
    },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); },
    async match(key, opts) {
      let url = new URL(typeof key === "string" ? key : key.url, BASE).href;
      if (opts && opts.ignoreSearch) url = url.split("?")[0];
      for (const store of stores.values()) {
        for (const [k, body] of store) {
          if ((opts && opts.ignoreSearch ? k.split("?")[0] : k) === url) return response(body);
        }
      }
      return undefined;
    }
  };

  const world = {
    stores, calls,
    async fetch(input, init) {
      const url = new URL(typeof input === "string" ? input : input.url, BASE).href;
      calls.fetches.push({ url, cache: (init && init.cache) || (input && input.cache) });
      if (!online) throw new Error("offline");
      return response("NOVO:" + url.split("/").pop());
    },
    fire(type, event) { return listeners[type](event); },
    listeners
  };

  const self = {
    location: { origin: ORIGIN },
    addEventListener(type, fn) { listeners[type] = fn; },
    skipWaiting() { calls.skipWaiting++; return Promise.resolve(); },
    clients: { claim() { calls.claim++; return Promise.resolve(); } }
  };
  class FakeRequest {
    constructor(url, init) { this.url = new URL(url, BASE).href; this.cache = init && init.cache; }
  }
  const sandbox = { self, caches: cacheApi, fetch: world.fetch, Request: FakeRequest, URL, console };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8"), sandbox);
  return world;
}

function lifecycleEvent() {
  let promise;
  return { waitUntil(p) { promise = p; }, done: () => promise };
}
function fetchEvent(url, mode) {
  let promise;
  return {
    request: { url, method: "GET", mode: mode || "cors" },
    respondWith(p) { promise = p; },
    result: () => promise
  };
}

test("install: guarda shell novo ignorando cache HTTP e skipWaiting imediato", async () => {
  const w = makeWorld();
  const ev = lifecycleEvent();
  w.fire("install", ev);
  await ev.done();
  assert.equal(w.calls.skipWaiting, 1);
  const shell = w.stores.get("cofre-317-shell-v10");
  assert.ok(shell, "cache v5 criado");
  assert.equal(shell.get(BASE + "app.js"), "NOVO:app.js");
  assert.ok(w.calls.fetches.every((f) => f.cache === "reload"), "shell buscado com cache:reload");
});

test("activate: apaga caches antigos (v3/v4) e assume as páginas (claim)", async () => {
  const w = makeWorld();
  const inst = lifecycleEvent(); w.fire("install", inst); await inst.done();
  const act = lifecycleEvent(); w.fire("activate", act); await act.done();
  assert.deepEqual([...w.stores.keys()], ["cofre-317-shell-v10"]);
  assert.equal(w.calls.claim, 1);
});

test("fetch JS: network-first entrega versão nova mesmo com cache antigo", async () => {
  const w = makeWorld();
  const ev = fetchEvent(BASE + "app.js");
  w.fire("fetch", ev);
  const res = await ev.result();
  assert.equal(res.body, "NOVO:app.js");
  assert.ok(w.calls.fetches.some((f) => f.cache === "no-store"), "ignora cache HTTP com no-store");
});

test("fetch navegação offline: cai para o index.html em cache", async () => {
  const w = makeWorld({ online: false });
  w.stores.get("cofre-317-shell-v4").set(BASE + "index.html", "INDEX_CACHE");
  const ev = fetchEvent(BASE, "navigate");
  w.fire("fetch", ev);
  const res = await ev.result();
  assert.equal(res.body, "INDEX_CACHE");
});

test("fetch outro domínio (licenças): não intercepta", () => {
  const w = makeWorld();
  let intercepted = false;
  w.fire("fetch", {
    request: { url: "https://prevtech-license-server.onrender.com/v1/x", method: "GET", mode: "cors" },
    respondWith() { intercepted = true; }
  });
  assert.equal(intercepted, false);
});
