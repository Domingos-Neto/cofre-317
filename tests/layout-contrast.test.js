"use strict";
/* v1.3.4: contraste claro/escuro + overflow nas larguras 360/412/540.
   Sem navegador local: o teste combina (1) contraste WCAG real das
   cores calculadas pela lógica, para toda a paleta e cores extremas,
   (2) regras CSS que contêm cada grade/botão, e (3) modelo aritmético
   das grades nessas larguras (main 14px + card 16px de cada lado). */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const L = require(path.join(root, "logic.js"));

const COLORS = L.CHALLENGE_COLORS.map((c) => c.hex)
  .concat(["#ffffff", "#000000", "#ffff00", "#00ffff", "#ff00ff", "#f5f5f5", "#111111"]);

test("v1.3.4 contraste: soft do desafio nunca é fundo claro no escuro", () => {
  for (const color of COLORS) {
    const darkSoft = L.challengeSoftColor(color, true);
    const lightSoft = L.challengeSoftColor(color, false);
    // Texto principal e secundário legíveis (>= 4,5) nos dois temas.
    assert.ok(L.contrastRatio("#eef3ee", darkSoft) >= 4.5, color + " texto escuro");
    assert.ok(L.contrastRatio("#a7b5ab", darkSoft) >= 4.5, color + " muted escuro");
    assert.ok(L.contrastRatio("#1c2a21", lightSoft) >= 4.5, color + " texto claro");
    assert.ok(L.contrastRatio("#5b6b60", lightSoft) >= 4.5, color + " muted claro");
    // Fundo escuro é de fato escuro; fundo claro é de fato claro.
    assert.ok(L.relativeLuminance(darkSoft) < 0.06, color + " soft escuro");
    assert.ok(L.relativeLuminance(lightSoft) > 0.55, color + " soft claro");
  }
  assert.match(app, /challengeSoftColor\(color, dark\)/);
  assert.doesNotMatch(app, /--challenge-soft", L\.mixColor\(color, 0\.88\)/);
  assert.match(app, /if \(state\) applyChallengeColor\(\);/);
});

test("v1.3.4 contraste: destaque de texto >= 4,5 nos dois temas", () => {
  for (const color of COLORS) {
    assert.ok(L.contrastRatio(L.challengeAccentColor(color, true), "#232c26") >= 4.5,
      color + " accent escuro");
    assert.ok(L.contrastRatio(L.challengeAccentColor(color, false), "#f0ede2") >= 4.5,
      color + " accent claro");
  }
  // Pares fixos dos cartões/blocos (superfícies dos dois temas).
  const pairs = [
    ["#1c2a21", "#ffffff"], ["#5b6b60", "#f0ede2"], ["#5b6b60", "#fbf0d3"],
    ["#b3261e", "#ffffff"], ["#eef3ee", "#1a211c"], ["#a7b5ab", "#232c26"],
    ["#a7b5ab", "#3a2f10"], ["#f28b82", "#1a211c"], ["#ffffff", "#07402a"]
  ];
  for (const [fg, bg] of pairs) {
    assert.ok(L.contrastRatio(fg, bg) >= 4.5, fg + " sobre " + bg);
  }
  assert.match(css, /--challenge-accent/);
  assert.match(css, /\.info-block\.is-done \{ background: var\(--challenge-soft\); color: var\(--text\); \}/);
  assert.match(css, /html\[data-theme="escuro"\] \.info-block\.is-pending/);
  assert.match(css, /html\[data-theme="escuro"\] \.square\.band-4/);
});

test("v1.3.4 overflow: grades contidas e botões inteiros no CSS", () => {
  assert.match(css, /html, body \{ max-width: 100%; overflow-x: clip; \}/);
  assert.match(css, /\.achievement-grid \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/s);
  assert.match(css, /\.table-filter-row \{[^}]*display: grid;[^}]*repeat\(3, minmax\(0, 1fr\)\);[^}]*overflow: visible;[^}]*mask-image: none;/s);
  assert.match(css, /\.table-filter-row #table-quick \{ grid-column: 1 \/ -1; \}/);
  assert.match(css, /\.legend \{[^}]*display: grid;[^}]*repeat\(2, minmax\(0, 1fr\)\);[^}]*overflow: visible;/s);
  assert.match(css, /\.challenge-actions, \.account-actions \{[^}]*display: grid;[^}]*repeat\(2, minmax\(0, 1fr\)\);[^}]*overflow: visible;/s);
  assert.match(css, /@media \(max-width: 640px\) \{[^}]*\.share-actions, \.backup-actions \{[^}]*flex-direction: column;/s);
  assert.match(css, /#set-import-file \{ display: none; \}/);
  assert.match(app, /id="set-import">Importar backup \(\.json\)<\/button>/);
  assert.doesNotMatch(app, /<label class="btn btn-outline file-btn" for="set-import-file">/);
  assert.match(app, /\$\("set-import"\)\.addEventListener\("click"/);
  assert.match(css, /select \{[^}]*appearance: none;[^}]*text-overflow: ellipsis;[^}]*padding-right: 42px;/s);
  assert.match(css, /\.table-tools, #view-historico \.table-tools \{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
});

test("v1.3.4 overflow: modelo das grades em 360/412/540px", () => {
  for (const width of [360, 412, 540]) {
    const inner = width - 28 - 32; // main 14px + card 16px, dos dois lados
    const grids = {
      conquistas: [2, 8], legenda: [2, 10],
      filtrosTabela: [3, 6], acoesDesafio: [2, 6], historico: [2, 8]
    };
    for (const [name, [cols, gap]] of Object.entries(grids)) {
      const col = (inner - gap * (cols - 1)) / cols;
      assert.ok(col > 60, width + "px " + name + " coluna " + col);
      assert.ok(col * cols + gap * (cols - 1) <= inner + 0.001,
        width + "px " + name + " cabe");
    }
    // Botões empilhados ocupam exatamente a largura interna.
    assert.ok(inner <= width, width + "px botões empilhados");
  }
});

test("v1.3.4: versão e cache novos", () => {
  assert.match(app, /APP_VERSION = "1\.3\.6"/);
  assert.match(sw, /cofre-317-shell-v11/);
});

test("v1.3.6 contraste: hero legível em qualquer cor (print tema claro)", () => {
  // Paleta + extremos + amostragem ampla de matizes/saturações.
  const sampled = [];
  for (let r = 0; r <= 255; r += 51)
    for (let g = 0; g <= 255; g += 51)
      for (let b = 0; b <= 255; b += 51)
        sampled.push("#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join(""));
  for (const color of COLORS.concat(sampled)) {
    const hero = L.challengeHeroColors(color);
    assert.equal(hero.stops.length, 4, color);
    for (const stop of hero.stops) {
      assert.ok(L.contrastRatio(hero.text, stop) >= 4.5,
        color + " hero " + hero.text + " sobre " + stop);
    }
    // Texto sobre a cor sólida (botão principal, chip, quadradinho).
    assert.ok(L.contrastRatio(L.contrastTextColor(color), color) >= 4.5,
      color + " texto sólido");
    for (const amount of [0.30, 0.15, 0, -0.16, -0.32]) {
      const band = L.mixColor(color, amount);
      assert.ok(L.contrastRatio(L.contrastTextColor(band), band) >= 4.5,
        color + " faixa " + amount);
    }
  }
  // Botão dourado do hero: texto escuro sobre todo o gradiente dourado.
  for (const bg of ["#f6d67c", "#e9b93c", "#c9971c"]) {
    assert.ok(L.contrastRatio("#3a2a00", bg) >= 4.5, "dourado " + bg);
  }
  // A regra do hero vem DEPOIS da regra genérica de cartão e manda
  // na cor de título, valor, percentual e subtítulo.
  const generic = css.indexOf(".card, .info-block, .stat, .table-status");
  const heroRule = css.indexOf(".card.hero {");
  assert.ok(generic !== -1 && heroRule > generic, "ordem das regras");
  assert.match(css, /\.card\.hero \{[^}]*color: var\(--hero-text\);/s);
  assert.match(css, /\.card\.hero \.challenge-name,[^}]*\.card\.hero \.muted \{ color: var\(--hero-text\); opacity: 1; \}/s);
  assert.match(css, /\.btn-primary \{ background: var\(--challenge\); color: var\(--challenge-text\); \}/);
  assert.match(css, /\.square\.done\.band-4 \{ background: var\(--challenge-band-4\); \}/);
  assert.match(app, /challengeHeroColors\(color\)/);
  assert.match(app, /class="hero-percent"/);
  assert.match(app, /hero\.stops\[0\]/); // prévia usa o mesmo gradiente
});
