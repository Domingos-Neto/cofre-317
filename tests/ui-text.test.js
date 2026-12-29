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
  assert.match(app, /APP_VERSION = "1\.3\.6"/);
  for (const label of [
    "Seu ritmo de economia",
    "Para terminar em 1 ano",
    "Pelo ritmo escolhido",
    "Previsão pelo ritmo real",
    "Ritmo necessário",
    "Valor médio",
    "Término estimado",
    "Dias com depósito"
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
  assert.match(css, /\.metric-grid \.stat \{[^}]*min-height: 0/s);
});

test("v1.3.2: cache novo mantendo atualização automática", () => {
  assert.match(sw, /cofre-317-shell-v11/);
  assert.match(sw, /skipWaiting/);
  assert.match(sw, /clients\.claim/);
});


test("v1.3.3: licença mesma fonte, projeção clara e rolagens internas", () => {
  assert.match(app, /licenseStatus\(license\.expiresAt, L\.fortalezaTodayISO\(\)\)/);
  assert.match(app, /status\.expiresISO/);
  assert.match(app, /licenseDateISO\(offlineUntil\)/);
  assert.doesNotMatch(app, /toISODate\(expires\)|toISODate\(offlineUntil\)/);
  assert.match(app, /todos no mesmo dia/);
  assert.match(app, /Dias com depósito/);
  assert.match(app, /table-filter-row/);
  assert.match(app, /Importar backup \(\.json\)/);
  assert.match(css, /\.achievement-grid \{[^}]*grid-auto-rows: 1fr/s);
  assert.match(css, /\.metric-grid \.stat \{ min-height: 0;/);
  assert.match(css, /\.legend \{[^}]*flex-wrap: nowrap;[^}]*overflow-x: auto/s);
  assert.match(css, /\.table-filter-row, \.scroll-chips \{[^}]*mask-image:/s);
  assert.match(css, /\.backup-actions \.file-btn \{[^}]*white-space: normal/s);
  assert.match(css, /\.modal-body \{[^}]*scroll-padding-bottom: 96px/s);
});

test("v1.3.3 prints: botões e selects sem texto cortado", () => {
  assert.match(css, /\.actions \.btn, \.actions \.file-btn \{[^}]*white-space: normal;[^}]*overflow: visible/s);
  assert.match(css, /\.btn, \.file-btn \{[^}]*text-overflow: clip/s);
  assert.match(css, /select \{[^}]*text-overflow: ellipsis;[^}]*padding-right: 38px/s);
  assert.match(css, /#view-historico \.table-tools \{ grid-template-columns: 1fr 1fr; \}/);
  assert.match(app, /Compartilhar progresso/);
  assert.match(app, /Todos os lugares/);
  assert.match(app, /Todas as contas/);
});

test("v1.3.5: selects do Histórico curtos e legenda/ritmo compactos", () => {
  assert.match(app, /hist-tools/);
  assert.match(app, />Todos<\/option>/);
  assert.match(app, /Todos os lugares/);
  assert.match(app, /accountShortLabel\(a\)/);
  assert.match(app, /shortLabel\(c\.name, 26\)/);
  assert.match(app, /bandLegendLabel\(b\)/);
  assert.match(css, /#view-historico \.hist-tools \{[^}]*\.82fr\) minmax\(0, 1\.18fr\)/s);
  assert.match(css, /#view-historico \.hist-tools > div:last-child \{ grid-column: 1 \/ -1; \}/);
  assert.match(css, /\.legend \{[^}]*font-size: \.74rem/s);
  assert.match(css, /\.rhythm-card \.info-block \{ height: auto; margin-top: 8px; padding: 10px 12px; \}/);
  assert.match(css, /\.rhythm-card \.metric-grid \.stat \{[^}]*height: auto; min-height: 0;/s);
});
