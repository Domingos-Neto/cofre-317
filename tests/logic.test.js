"use strict";
/* Testes da lógica pura do Cofre 317. Rode: node --test tests/ */
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../logic.js");

test("desafio padrão: 317 valores, primeiro R$0,10, último R$126,50, total R$20.066,10", () => {
  const ch = L.defaultChallenge("2026-12-26");
  const values = L.challengeValues(ch);
  assert.equal(values.length, 317);
  assert.equal(values[0], 10);
  assert.equal(values[1], 50);
  assert.equal(values[316], 12650);
  assert.equal(values.reduce((a, b) => a + b, 0), 2006610);
  const stats = L.challengeStats(ch);
  assert.equal(stats.totalCents, 2006610);
  assert.equal(L.formatBRL(stats.totalCents), "R$ 20.066,10");
  assert.equal(stats.doneCount, 0);
  assert.equal(stats.percent, 0);
});

test("desafio personalizado calcula último, média e total", () => {
  const p = L.challengePreview(100, 50, 10); // 1,00 1,50 ... 5,50
  assert.equal(p.lastCents, 550);
  assert.equal(p.totalCents, 3250);
  assert.equal(p.averageCents, 325);
  const fixed = L.challengePreview(2000, 0, 12); // valor fixo
  assert.equal(fixed.lastCents, 2000);
  assert.equal(fixed.totalCents, 24000);
});

test("marcar e desmarcar atualiza total, percentual e histórico", () => {
  let ch = L.defaultChallenge("2026-12-26");
  ch = L.applyDeposit(ch, 0, { date: "2026-12-26", place: "Caixinha", note: "" });
  ch = L.applyDeposit(ch, 316, { date: "2026-12-27", place: "CDB", note: "extra" });
  let stats = L.challengeStats(ch);
  assert.equal(stats.doneCount, 2);
  assert.equal(stats.savedCents, 10 + 12650);
  assert.equal(stats.remainingCents, 2006610 - 12660);
  assert.ok(Math.abs(stats.percent - (12660 / 2006610) * 100) < 1e-9);
  const history = L.depositList(ch);
  assert.equal(history.length, 2);
  assert.equal(history[0].index, 316); // mais recente primeiro
  assert.equal(history[0].place, "CDB");

  ch = L.removeDeposit(ch, 316);
  stats = L.challengeStats(ch);
  assert.equal(stats.doneCount, 1);
  assert.equal(stats.savedCents, 10);
  assert.equal(L.depositList(ch).length, 1);
  assert.equal(L.pendingSquares(ch).length, 316);
});

test("sugestão nunca ultrapassa o disponível (todas as estratégias)", () => {
  const ch = L.defaultChallenge("2026-12-26");
  const pending = L.pendingSquares(ch);
  const amounts = [10, 60, 100, 999, 5000, 12345, 20000, 99999, 500000];
  for (const strategy of L.STRATEGIES) {
    for (const amount of amounts) {
      const r = L.suggestSquares(pending, amount, strategy, () => 0.42);
      assert.ok(r.totalCents <= amount, `${strategy} ${amount}: ${r.totalCents}`);
      assert.ok(r.items.length >= 1 && r.items.length <= 6);
      assert.equal(r.items.reduce((a, i) => a + i.valueCents, 0), r.totalCents);
      assert.equal(r.leftoverCents, amount - r.totalCents);
      const idx = r.items.map((i) => i.index);
      assert.equal(new Set(idx).size, idx.length, "sem repetir quadradinho");
    }
  }
});

test("sugestão acha soma exata quando ela existe", () => {
  const ch = L.defaultChallenge("2026-12-26");
  const pending = L.pendingSquares(ch);
  // R$ 50,00 = soma exata de 4 quadradinhos (ex.: 11,70+12,10+12,90+13,30)
  for (const strategy of L.STRATEGIES) {
    const r = L.suggestSquares(pending, 5000, strategy, () => 0.42);
    assert.equal(r.totalCents, 5000, strategy);
    assert.equal(r.exact, true, strategy);
  }
  // valor de um quadradinho só
  const single = L.suggestSquares(pending, 12650, "livre");
  assert.equal(single.totalCents, 12650);
  assert.ok(single.items.length <= 6);
});

test("sugestão com valor menor que o menor pendente avisa", () => {
  const ch = L.defaultChallenge("2026-12-26");
  const r = L.suggestSquares(L.pendingSquares(ch), 5, "livre");
  assert.equal(r.items.length, 0);
  assert.equal(r.smallestPendingCents, 10);
});

test("estratégias menores/maiores diferem no desempate", () => {
  const pending = [
    { index: 0, valueCents: 100 }, { index: 1, valueCents: 200 },
    { index: 2, valueCents: 300 }, { index: 3, valueCents: 400 },
    { index: 4, valueCents: 500 }, { index: 5, valueCents: 600 }
  ];
  const menores = L.suggestSquares(pending, 600, "menores");
  assert.equal(menores.totalCents, 600);
  assert.deepEqual(menores.items.map((i) => i.valueCents), [100, 200, 300]);
  const maiores = L.suggestSquares(pending, 600, "maiores");
  assert.equal(maiores.totalCents, 600);
  assert.deepEqual(maiores.items.map((i) => i.valueCents), [600]);
});

test("backup: exportar e importar mantém os dados (round-trip)", () => {
  let state = L.initialState("2026-12-26");
  state.challenges[0] = L.applyDeposit(state.challenges[0], 5,
    { date: "2026-12-26", place: "Poupança", note: "começo" });
  state.settings.theme = "escuro";
  const json = L.serializeBackup(state, "2026-12-26T12:00:00");
  const restored = L.parseBackup(json).state;
  assert.deepEqual(restored.challenges, state.challenges);
  assert.equal(restored.activeId, state.activeId);
  assert.equal(restored.settings.theme, "escuro");
  assert.equal(L.challengeStats(restored.challenges[0]).savedCents, 210);
});

test("backup inválido é rejeitado sem aceitar lixo", () => {
  assert.throws(() => L.parseBackup("não é json"), /backup válido/);
  assert.throws(() => L.parseBackup('{"app":"outro","state":{}}'), /não é um backup/);
  assert.throws(() => L.parseBackup('{"app":"cofre-317","state":{"challenges":[]}}'), /incompleto/);
});

test("persistência: estado serializado e relido mantém depósitos", () => {
  // Simula fechar e reabrir: o app guarda este JSON no IndexedDB.
  let state = L.initialState("2026-12-26");
  state.challenges[0] = L.applyDeposit(state.challenges[0], 10,
    { date: "2026-12-26", place: "Conta", note: "" });
  const saved = JSON.stringify(state);
  const reopened = JSON.parse(saved);
  assert.equal(L.challengeStats(reopened.challenges[0]).savedCents, 410);
  assert.equal(reopened.challenges[0].deposits["10"].place, "Conta");
});

test("formatação e leitura de valores pt-BR", () => {
  assert.equal(L.formatBRL(123456), "R$ 1.234,56");
  assert.equal(L.formatBRL(10), "R$ 0,10");
  assert.equal(L.parseMoneyToCents("1.234,56"), 123456);
  assert.equal(L.parseMoneyToCents("1234.56"), 123456);
  assert.equal(L.parseMoneyToCents("50"), 5000);
  assert.equal(L.parseMoneyToCents("R$ 12,50"), 1250);
  assert.equal(L.parseMoneyToCents("abc"), null);
  assert.equal(L.formatDateBR("2026-12-26"), "26/12/2026");
});

test("busca por valor aceita vírgula ou ponto", () => {
  assert.equal(L.matchesValueSearch(1250, "12,50"), true);
  assert.equal(L.matchesValueSearch(1250, "12.50"), true);
  assert.equal(L.matchesValueSearch(1250, "13,00"), false);
});

test("ritmo para a data alvo e sequência de dias", () => {
  const pace = L.paceNeeded(30000, "2027-01-25", "2026-12-26"); // 30 dias
  assert.equal(pace.days, 30);
  assert.equal(pace.perDayCents, 1000);
  assert.equal(pace.overdue, false);
  assert.equal(L.paceNeeded(1000, "2026-12-01", "2026-12-26").overdue, true);

  let ch = L.defaultChallenge("2026-12-20");
  ch = L.applyDeposit(ch, 0, { date: "2026-12-24", place: "Conta", note: "" });
  ch = L.applyDeposit(ch, 1, { date: "2026-12-25", place: "Conta", note: "" });
  ch = L.applyDeposit(ch, 2, { date: "2026-12-26", place: "Conta", note: "" });
  assert.equal(L.streakDays(ch, "2026-12-26"), 3);
  assert.equal(L.streakDays(ch, "2026-12-27"), 3); // ontem ainda conta
  assert.equal(L.streakDays(ch, "2026-12-29"), 0);
});

test("projeção exige base mínima e não inventa número", () => {
  let ch = L.defaultChallenge("2026-12-01");
  assert.equal(L.projection(ch, "2026-12-26").sufficient, false);
  ch = L.applyDeposit(ch, 100, { date: "2026-12-26", place: "Conta", note: "" });
  assert.equal(L.projection(ch, "2026-12-26").sufficient, false);
  ch = L.applyDeposit(ch, 101, { date: "2026-12-25", place: "Conta", note: "" });
  ch = L.applyDeposit(ch, 102, { date: "2026-12-24", place: "Conta", note: "" });
  const proj = L.projection(ch, "2026-12-26");
  assert.equal(proj.sufficient, true);
  assert.ok(proj.projectedDate > "2026-12-26");
});

test("conquistas e totais por mês", () => {
  let ch = L.defaultChallenge("2026-12-01");
  ch = L.applyDeposit(ch, 0, { date: "2026-12-02", place: "Conta", note: "" });
  assert.deepEqual(L.unlockedAchievements(L.challengeStats(ch)).map((a) => a.id), ["primeiro"]);
  ch = L.applyDeposit(ch, 1, { date: "2027-01-03", place: "Conta", note: "" });
  assert.deepEqual(L.monthlyTotals(ch), [
    { month: "2026-12", totalCents: 10 },
    { month: "2027-01", totalCents: 50 }
  ]);
  assert.deepEqual(L.cumulativeSeries(ch).map((p) => p.totalCents), [10, 60]);
});
