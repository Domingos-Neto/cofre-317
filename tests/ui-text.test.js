"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");

test("v1.3.2: ritmo em blocos rotulados, sem os parágrafos longos antigos", () => {
  assert.match(app, /APP_VERSION = "1\.3\.2"/);
  for (const label of [
    "Seu ritmo de economia",
    "Para terminar em 1 ano",
    "Pelo ritmo escolhido",
    "Previsão pelo ritmo real",
    "Ritmo necessário",
    "Valor médio",
    "Término estimado",
    "Base necessária"
  ]) assert.ok(app.includes(label), label);
  assert.doesNotMatch(app, /Ainda falta guardar <strong>/);
  assert.doesNotMatch(app, /sequência de meses com depósito/);
  assert.match(app, /seguidos com depósito/);
});

test("v1.3.2: conquistas em grade 2 colunas com estado claro", () => {
  assert.match(app, /achievement-grid/);
  assert.match(app, /Conquistada/);
  assert.match(app, /Bloqueada/);
  assert.match(css, /\.achievement-grid \{[^}]*grid-template-columns: repeat\(2,/s);
  assert.match(css, /\.metric-grid \.stat \{[^}]*min-height: 76px/s);
});

test("v1.3.2: cache novo mantendo atualização automática", () => {
  assert.match(sw, /cofre-317-shell-v6/);
  assert.match(sw, /skipWaiting/);
  assert.match(sw, /clients\.claim/);
});
