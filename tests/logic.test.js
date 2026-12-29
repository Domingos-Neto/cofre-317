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

/* ---------- v1.1.0: ritmo de economia ---------- */

test("ritmo: período atual diário, semanal (segunda) e mensal", () => {
  // 2026-12-27 é domingo; semana começa segunda 21/12
  assert.deepEqual(L.periodRange("2026-12-27", "diario"),
    { start: "2026-12-27", end: "2026-12-27", nextStart: "2026-12-28" });
  assert.deepEqual(L.periodRange("2026-12-27", "semanal"),
    { start: "2026-12-21", end: "2026-12-27", nextStart: "2026-12-28" });
  assert.deepEqual(L.periodRange("2026-12-27", "mensal"),
    { start: "2026-12-01", end: "2026-12-31", nextStart: "2027-01-01" });
  assert.equal(L.normalizeRhythm("anual"), "diario"); // inválido volta ao padrão
  assert.equal(L.addPeriodsISO("2027-01-31", "mensal", 1), "2027-02-28"); // clamp
});

test("ritmo: meta do período e próximo depósito previsto", () => {
  let ch = L.defaultChallenge("2026-12-01");
  ch = L.applyDeposit(ch, 0, { date: "2026-12-23", place: "Conta", note: "" }); // quarta
  const daily = L.periodStatus(ch, "2026-12-27", "diario");
  assert.equal(daily.done, false);
  assert.equal(daily.nextDate, "2026-12-27");
  const weekly = L.periodStatus(ch, "2026-12-27", "semanal");
  assert.equal(weekly.done, true);
  assert.equal(weekly.count, 1);
  assert.equal(weekly.totalCents, 10);
  assert.equal(weekly.nextDate, "2026-12-28"); // segunda seguinte
  const monthly = L.periodStatus(ch, "2026-12-27", "mensal");
  assert.equal(monthly.done, true);
  assert.equal(monthly.nextDate, "2027-01-01");
});

test("ritmo: sequência contada em dias, semanas e meses", () => {
  let ch = L.defaultChallenge("2026-10-01");
  ch = L.applyDeposit(ch, 0, { date: "2026-10-15", place: "Conta", note: "" });
  ch = L.applyDeposit(ch, 1, { date: "2026-11-10", place: "Conta", note: "" });
  ch = L.applyDeposit(ch, 2, { date: "2026-12-23", place: "Conta", note: "" });
  assert.equal(L.streakPeriods(ch, "2026-12-27", "mensal"), 3);
  assert.equal(L.streakPeriods(ch, "2027-01-15", "mensal"), 3); // mês anterior ainda conta
  assert.equal(L.streakPeriods(ch, "2027-02-15", "mensal"), 0);
  assert.equal(L.streakPeriods(ch, "2026-12-27", "semanal"), 1);
  assert.equal(L.streakPeriods(ch, "2026-12-27", "diario"), 0);
});

test("ritmo: projeção 1 quadradinho por período e sugestão no mensal", () => {
  const ch = L.defaultChallenge("2026-12-27");
  const daily = L.rhythmProjection(ch, "2026-12-27", "diario");
  assert.equal(daily.pendingCount, 317);
  assert.equal(daily.projectedDate, L.addDaysISO("2026-12-27", 316));
  assert.equal(daily.suggestMultiplePerPeriod, false);
  const weekly = L.rhythmProjection(ch, "2026-12-27", "semanal");
  assert.equal(weekly.projectedDate, L.addDaysISO("2026-12-21", 316 * 7));
  const monthly = L.rhythmProjection(ch, "2026-12-27", "mensal");
  assert.equal(monthly.projectedDate, "2053-04-01"); // 317 meses a partir de dez/2026
  assert.equal(monthly.suggestMultiplePerPeriod, true);
  assert.ok(monthly.yearsApprox > 26);
  // já guardou no período: próximo quadradinho só no período seguinte
  const ch2 = L.applyDeposit(ch, 0, { date: "2026-12-27", place: "Conta", note: "" });
  assert.equal(L.rhythmProjection(ch2, "2026-12-27", "diario").projectedDate,
    L.addDaysISO("2026-12-27", 316));
});

test("ritmo: depósitos por período para bater a data alvo", () => {
  const ch = L.defaultChallenge("2026-12-27"); // alvo padrão +317 dias
  const daily = L.depositsPerPeriodNeeded(ch, "2026-12-27", "diario");
  assert.equal(daily.perPeriod, 1);
  const monthly = L.depositsPerPeriodNeeded(ch, "2026-12-27", "mensal");
  assert.ok(monthly.periodsAvailable >= 11 && monthly.periodsAvailable <= 12);
  assert.ok(monthly.perPeriod >= 27);
  const overdue = L.depositsPerPeriodNeeded(
    { ...ch, targetDate: "2026-12-01" }, "2026-12-27", "mensal");
  assert.equal(overdue.overdue, true);
  assert.equal(L.depositsPerPeriodNeeded({ ...ch, targetDate: null }, "2026-12-27", "diario"), null);
});

test("ritmo: trocar o ritmo não altera depósitos nem histórico", () => {
  let state = L.initialState("2026-12-27");
  state.challenges[0] = L.applyDeposit(state.challenges[0], 3,
    { date: "2026-12-26", place: "Caixinha", note: "teste" });
  const before = JSON.stringify(state.challenges);
  for (const rhythm of ["semanal", "mensal", "diario"]) {
    state.settings.rhythm = rhythm;
    const restored = L.parseBackup(L.serializeBackup(state)).state;
    assert.equal(restored.settings.rhythm, rhythm);
    assert.equal(JSON.stringify(restored.challenges), before);
  }
});

/* ---------- v1.1.0: contas cadastradas ---------- */

test("contas: cadastrar, principal única, editar e tornar principal", () => {
  let result = L.addAccount([], { name: "Caixinha do Nubank", bank: "Nubank", type: "Caixinha", lastDigits: "1234" }, "conta-1");
  assert.equal(result.ok, true);
  assert.equal(result.account.primary, true); // primeira vira principal
  let accounts = result.accounts;
  result = L.addAccount(accounts, { name: "Poupança CEF", type: "Poupança", primary: true }, "conta-2");
  accounts = result.accounts;
  assert.equal(accounts.filter((a) => a.primary).length, 1);
  assert.equal(L.primaryAccount(accounts).id, "conta-2");
  accounts = L.setPrimaryAccount(accounts, "conta-1");
  assert.equal(L.primaryAccount(accounts).id, "conta-1");
  result = L.updateAccount(accounts, "conta-2",
    { name: "Poupança da Caixa", bank: "Caixa", type: "Poupança", lastDigits: "9876", note: "reserva" });
  assert.equal(result.ok, true);
  const edited = result.accounts.find((a) => a.id === "conta-2");
  assert.equal(edited.name, "Poupança da Caixa");
  assert.equal(edited.lastDigits, "9876");
  assert.equal(L.primaryAccount(result.accounts).id, "conta-1"); // principal preservada
});

test("contas: últimos dígitos inválidos e apelido vazio são rejeitados", () => {
  for (const bad of ["12345", "12345678", "12a4", "1234-5", "senha"]) {
    const r = L.addAccount([], { name: "Conta", lastDigits: bad }, "x");
    assert.equal(r.ok, false, bad);
    assert.match(r.error, /4 números/);
  }
  assert.equal(L.addAccount([], { name: "  " }, "x").ok, false);
  assert.equal(L.addAccount([], { name: "Ok", lastDigits: "" }, "x").ok, true);
  assert.equal(L.addAccount([], { name: "Ok", lastDigits: "42" }, "x").ok, true);
});

test("contas: total por conta e exclusão preservando o histórico", () => {
  let accounts = L.addAccount([], { name: "Caixinha", type: "Caixinha" }, "conta-1").accounts;
  accounts = L.addAccount(accounts, { name: "CDB", type: "CDB" }, "conta-2").accounts;
  let ch = L.defaultChallenge("2026-12-01");
  ch = L.applyDeposit(ch, 0, { date: "2026-12-02", place: "Caixinha", note: "", accountId: "conta-1", accountName: "Caixinha" });
  ch = L.applyDeposit(ch, 1, { date: "2026-12-03", place: "CDB", note: "", accountId: "conta-2", accountName: "CDB" });
  ch = L.applyDeposit(ch, 2, { date: "2026-12-04", place: "Conta", note: "" }); // sem conta
  let totals = L.accountTotals([ch], accounts);
  assert.deepEqual(totals.byAccount["conta-1"], { count: 1, totalCents: 10 });
  assert.deepEqual(totals.byAccount["conta-2"], { count: 1, totalCents: 50 });
  assert.deepEqual(totals.unlinked, { count: 1, totalCents: 90 });

  const removed = L.removeAccount(accounts, [ch], "conta-1");
  assert.equal(removed.accounts.length, 1);
  const history = L.depositList(removed.challenges[0]);
  assert.equal(history.length, 3); // nenhum depósito apagado
  const orphan = history.find((d) => d.index === 0);
  assert.equal(orphan.accountId, null);
  assert.equal(orphan.accountName, "Caixinha"); // registro histórico mantido
  totals = L.accountTotals(removed.challenges, removed.accounts);
  assert.deepEqual(totals.unlinked, { count: 2, totalCents: 100 });
});

/* ---------- v1.1.0: backup novo e antigo ---------- */

test("backup novo inclui ritmo e contas; antigo importa com padrões", () => {
  let state = L.initialState("2026-12-27");
  state.settings.rhythm = "semanal";
  state.accounts = L.addAccount([], { name: "Caixinha", type: "Caixinha", lastDigits: "1234" }, "conta-1").accounts;
  state.challenges[0] = L.applyDeposit(state.challenges[0], 0,
    { date: "2026-12-27", place: "Caixinha", note: "", accountId: "conta-1", accountName: "Caixinha" });
  const restored = L.parseBackup(L.serializeBackup(state)).state;
  assert.equal(restored.settings.rhythm, "semanal");
  assert.equal(restored.accounts.length, 1);
  assert.equal(restored.accounts[0].primary, true);
  assert.equal(L.depositList(restored.challenges[0])[0].accountId, "conta-1");

  // backup da v1.0.0: sem accounts, sem rhythm, depósito só com place
  const oldBackup = JSON.stringify({
    app: "cofre-317", version: 1, exportedAt: "2026-12-26T12:00:00",
    state: {
      challenges: [{
        id: "desafio-317", name: "Desafio Cofre 317", color: "#0b5d3b",
        firstCents: 10, stepCents: 40, count: 317,
        startDate: "2026-12-26", targetDate: "2027-11-08", archived: false,
        createdAt: "2026-12-26",
        deposits: { "0": { date: "2026-12-26", place: "Caixinha", note: "começo" } }
      }],
      activeId: "desafio-317",
      settings: { theme: "claro", density: "confortavel", quickMode: false,
        lastPlace: "Caixinha", reminderEnabled: false, reminderTime: "19:00",
        lastRemindedDate: null, seenAchievements: {} }
    }
  });
  const migrated = L.parseBackup(oldBackup).state;
  assert.equal(migrated.settings.rhythm, "diario");
  assert.deepEqual(migrated.accounts, []);
  const dep = L.depositList(migrated.challenges[0])[0];
  assert.equal(dep.place, "Caixinha"); // texto livre antigo continua
  assert.equal(dep.accountId, null);
  assert.equal(dep.accountName, "");
  assert.equal(L.challengeStats(migrated.challenges[0]).savedCents, 10);
});

test("backup com conta inválida ou vínculo quebrado é saneado", () => {
  const state = L.initialState("2026-12-27");
  const raw = JSON.parse(L.serializeBackup(state));
  raw.state.accounts = [
    { id: "ok", name: "Boa", type: "CDB", lastDigits: "1234", primary: true },
    { id: "ruim", name: "Ruim", type: "CDB", lastDigits: "12345678", primary: true },
    { id: "ok", name: "Duplicada", type: "Outro" }
  ];
  raw.state.challenges[0].deposits = {
    "0": { date: "2026-12-27", place: "CDB", note: "", accountId: "fantasma", accountName: "Conta antiga" }
  };
  const restored = L.parseBackup(JSON.stringify(raw)).state;
  assert.equal(restored.accounts.length, 1);
  assert.equal(restored.accounts[0].id, "ok");
  const dep = L.depositList(restored.challenges[0])[0];
  assert.equal(dep.accountId, null); // vínculo quebrado cai
  assert.equal(dep.accountName, "Conta antiga"); // registro fica
});

/* ---------- v1.2.0: marcar/desmarcar vários de uma vez ---------- */

test("lote: resumo separa pendentes e pintados com somas (seleção mista)", () => {
  let ch = L.defaultChallenge("2026-12-27");
  ch = L.applyDeposit(ch, 1, { date: "2026-12-27", place: "Conta", note: "" }); // R$ 0,50
  ch = L.applyDeposit(ch, 2, { date: "2026-12-27", place: "Conta", note: "" }); // R$ 0,90
  const summary = L.selectionSummary(ch, [0, 1, 2, 3, 3, 999, -1]);
  assert.deepEqual(summary.pending, [0, 3]);
  assert.deepEqual(summary.done, [1, 2]);
  assert.equal(summary.pendingCents, 10 + 130);
  assert.equal(summary.doneCents, 50 + 90);
  assert.equal(summary.totalCount, 4); // duplicado e inválidos fora
  assert.equal(summary.totalCents, 280);
});

test("lote: guardar vários de uma vez com conta, sem sobrescrever pintados", () => {
  let ch = L.defaultChallenge("2026-12-27");
  ch = L.applyDeposit(ch, 1, { date: "2026-12-20", place: "CDB", note: "antigo" });
  const result = L.applyDepositsBatch(ch, [0, 1, 2, 10], {
    date: "2026-12-27", place: "Caixinha", note: "lote",
    accountId: "conta-1", accountName: "Caixinha"
  });
  assert.deepEqual(result.applied, [0, 2, 10]);
  assert.deepEqual(result.skipped, [1]);
  assert.equal(result.totalCents, 10 + 90 + 410);
  const stats = L.challengeStats(result.challenge);
  assert.equal(stats.doneCount, 4);
  assert.equal(stats.savedCents, 50 + 510);
  const history = L.depositList(result.challenge);
  assert.equal(history.length, 4);
  const antigo = history.find((d) => d.index === 1);
  assert.equal(antigo.date, "2026-12-20"); // pintado não foi sobrescrito
  assert.equal(antigo.note, "antigo");
  for (const idx of [0, 2, 10]) {
    const dep = history.find((d) => d.index === idx);
    assert.equal(dep.accountId, "conta-1");
    assert.equal(dep.accountName, "Caixinha");
    assert.equal(dep.note, "lote");
  }
  // total por conta recalcula certo depois do lote
  const accounts = L.addAccount([], { name: "Caixinha", type: "Caixinha" }, "conta-1").accounts;
  const totals = L.accountTotals([result.challenge], accounts);
  assert.deepEqual(totals.byAccount["conta-1"], { count: 3, totalCents: 510 });
  assert.deepEqual(totals.unlinked, { count: 1, totalCents: 50 });
  // original intacto
  assert.equal(L.challengeStats(ch).doneCount, 1);
});

test("lote: desmarcar vários e desfazer restaura exatamente", () => {
  let ch = L.defaultChallenge("2026-12-27");
  ch = L.applyDeposit(ch, 0, { date: "2026-12-25", place: "Caixinha", note: "a", accountId: "c1", accountName: "Caixinha" });
  ch = L.applyDeposit(ch, 5, { date: "2026-12-26", place: "CDB", note: "b" });
  ch = L.applyDeposit(ch, 9, { date: "2026-12-27", place: "Conta", note: "" });
  const result = L.removeDepositsBatch(ch, [0, 5, 7]); // 7 está pendente: ignorado
  assert.deepEqual(result.skipped, [7]);
  assert.equal(result.removed.length, 2);
  assert.equal(result.totalCents, 10 + 210);
  let stats = L.challengeStats(result.challenge);
  assert.equal(stats.doneCount, 1);
  assert.equal(stats.savedCents, 370);
  assert.equal(L.depositList(result.challenge).length, 1);
  // desfazer: volta tudo, com conta e observação originais
  const restored = L.restoreDeposits(result.challenge, result.removed);
  stats = L.challengeStats(restored);
  assert.equal(stats.doneCount, 3);
  assert.equal(stats.savedCents, 10 + 210 + 370);
  const dep0 = L.depositList(restored).find((d) => d.index === 0);
  assert.equal(dep0.accountId, "c1");
  assert.equal(dep0.note, "a");
  assert.equal(dep0.date, "2026-12-25");
});

test("lote: selecionar visíveis respeita status, faixa e busca", () => {
  let ch = L.defaultChallenge("2026-12-27");
  ch = L.applyDeposit(ch, 0, { date: "2026-12-27", place: "Conta", note: "" });
  ch = L.applyDeposit(ch, 1, { date: "2026-12-27", place: "Conta", note: "" });
  assert.equal(L.visibleSquares(ch, { status: "todos", band: "todas", search: "" }).length, 317);
  assert.equal(L.visibleSquares(ch, { status: "pendentes", band: "todas", search: "" }).length, 315);
  assert.deepEqual(L.visibleSquares(ch, { status: "concluidos", band: "todas", search: "" }), [0, 1]);
  const bands = L.valueBands(ch);
  const band0 = L.visibleSquares(ch, { status: "todos", band: "0", search: "" });
  assert.ok(band0.length > 0);
  for (const idx of band0) {
    assert.equal(L.bandIndexFor(bands, L.challengeValues(ch)[idx]), 0);
  }
  assert.deepEqual(
    L.visibleSquares(ch, { status: "todos", band: "todas", search: "126,50" }), [316]);
  // lote grande: 150 quadradinhos de uma vez
  const many = Array.from({ length: 150 }, (_, i) => i + 2);
  const result = L.applyDepositsBatch(ch, many, { date: "2026-12-27", place: "Conta", note: "" });
  assert.equal(result.applied.length, 150);
  assert.equal(L.challengeStats(result.challenge).doneCount, 152);
  const cleared = L.removeDepositsBatch(result.challenge, many);
  assert.equal(L.challengeStats(cleared.challenge).doneCount, 2);
});

/* ---------- v1.2.0: cores do desafio ---------- */

test("cores: paleta ampla, normalização e contraste do texto", () => {
  assert.ok(L.CHALLENGE_COLORS.length >= 10);
  const hexes = L.CHALLENGE_COLORS.map((c) => c.hex);
  assert.equal(new Set(hexes).size, hexes.length, "cores distintas");
  for (const c of L.CHALLENGE_COLORS) {
    assert.match(c.hex, /^#[0-9a-f]{6}$/);
    assert.ok(c.name.length > 0);
  }
  assert.equal(L.normalizeColor("#ABC"), "#aabbcc");
  assert.equal(L.normalizeColor("#C2185B"), "#c2185b");
  assert.equal(L.normalizeColor("vermelho"), "#0b5d3b"); // inválida: padrão
  assert.equal(L.normalizeColor(""), "#0b5d3b");
  assert.equal(L.normalizeColor(null), "#0b5d3b");
  assert.equal(L.contrastTextColor("#0b5d3b"), "#ffffff"); // verde escuro: texto branco
  assert.equal(L.contrastTextColor("#145da0"), "#ffffff");
  assert.equal(L.contrastTextColor("#f2cd63"), "#17211a"); // amarelo claro: texto escuro
  assert.equal(L.contrastTextColor("#ffffff"), "#17211a");
  assert.equal(L.contrastTextColor("#000000"), "#ffffff");
  // clarear/escurecer mantém formato e direção
  assert.equal(L.mixColor("#0b5d3b", 1), "#ffffff");
  assert.equal(L.mixColor("#0b5d3b", -1), "#000000");
  assert.ok(L.relativeLuminance(L.mixColor("#0b5d3b", 0.4)) > L.relativeLuminance("#0b5d3b"));
  assert.ok(L.relativeLuminance(L.mixColor("#0b5d3b", -0.4)) < L.relativeLuminance("#0b5d3b"));
});

test("cores: backup guarda a cor; backup antigo assume o verde padrão", () => {
  const state = L.initialState("2026-12-27");
  state.challenges[0].color = "#c2185b";
  state.challenges.push({
    id: "desafio-x", name: "Viagem", color: "#145da0", firstCents: 500,
    stepCents: 500, count: 50, startDate: "2026-12-27", targetDate: null,
    archived: false, createdAt: "2026-12-27", deposits: {}
  });
  const restored = L.parseBackup(L.serializeBackup(state)).state;
  assert.equal(restored.challenges[0].color, "#c2185b");
  assert.equal(restored.challenges[1].color, "#145da0");

  // backup antigo sem campo color e com cor inválida
  const raw = JSON.parse(L.serializeBackup(L.initialState("2026-12-26")));
  delete raw.state.challenges[0].color;
  assert.equal(L.parseBackup(JSON.stringify(raw)).state.challenges[0].color, "#0b5d3b");
  raw.state.challenges[0].color = "azul";
  assert.equal(L.parseBackup(JSON.stringify(raw)).state.challenges[0].color, "#0b5d3b");
  raw.state.challenges[0].color = "#ABC";
  assert.equal(L.parseBackup(JSON.stringify(raw)).state.challenges[0].color, "#aabbcc");
});

test("v1.3.0: data curta, máscara de dinheiro e faixa de licença 30/7", () => {
  assert.equal(L.formatDateShortBR("2026-12-28"), "28/12");
  assert.equal(L.formatDateShortBR(""), "—");
  assert.equal(L.maskMoneyInput(""), "");
  assert.equal(L.maskMoneyInput("5"), "0,05");
  assert.equal(L.maskMoneyInput("5000"), "50,00");
  assert.equal(L.maskMoneyInput("R$ 1.234,56"), "1.234,56");
  assert.equal(L.parseMoneyToCents(L.maskMoneyInput("123456")), 123456);
  const today = "2026-12-28";
  assert.equal(L.licenseStatus("2027-06-28", today).key, "ok");
  assert.match(L.licenseStatus("2027-06-28", today).label, /Licença válida até 28\/06\/2027/);
  assert.equal(L.licenseStatus("2027-01-27", today).key, "vencendo"); // 30 dias
  assert.equal(L.licenseStatus("2027-01-28", today).key, "ok"); // 31 dias
  assert.equal(L.licenseStatus("2027-01-04", today).key, "critica"); // 7 dias
  assert.equal(L.licenseStatus("2026-12-28", today).key, "critica"); // hoje
  assert.match(L.licenseStatus("2026-12-28", today).label, /vence hoje/);
  assert.equal(L.licenseStatus("2026-12-27", today).key, "expirada");
  assert.equal(L.licenseStatus(null, today).key, "desconhecida");
  // prazo dinâmico: código curto não vira "36 meses"
  const short = L.licenseTermLabel({ expiresAt: "2027-01-28", maxDevices: 2 });
  assert.match(short, /válido até 28\/01\/2027/);
  assert.doesNotMatch(short, /36 meses/);
  assert.match(L.licenseTermLabel(null), /prazo do seu código/);
  assert.match(L.fortalezaTodayISO(new Date("2026-12-29T02:30:00Z")), /^2026-12-2[89]$/);
});

test("v1.3.0: projeção explica mínimo; backup export/import local e antigo", () => {
  const ch = L.defaultChallenge("2026-12-01");
  const one = L.applyDeposit(ch, 0, { date: "2026-12-28", place: "Caixinha", note: "" });
  const proj = L.projection(one, "2026-12-28");
  assert.equal(proj.sufficient, false);
  assert.equal(proj.minDeposits, 3);
  assert.equal(proj.minDays, 2);
  assert.equal(proj.recentCount, 1);
  assert.equal(proj.totalDeposits, 1);

  // roundtrip completo export -> import
  let state = L.initialState("2026-12-01");
  state.challenges[0] = one;
  const added = L.addAccount([], { name: "Caixinha TESTE", bank: "Banco", type: "Caixinha", lastDigits: "1234", primary: true }, "conta-1");
  state.accounts = added.accounts;
  const json = L.serializeBackup(state, "2026-12-28T00:00:00.000Z");
  const restored = L.parseBackup(json).state;
  assert.deepEqual(L.backupSummary(restored), { challenges: 1, deposits: 1, accounts: 1 });
  assert.equal(restored.challenges[0].deposits["0"].date, "2026-12-28");
  assert.equal(restored.accounts[0].name, "Caixinha TESTE");

  // backup antigo (sem contas/cor/ritmo) continua importando
  const old = JSON.stringify({ app: "cofre-317", version: 1, state: {
    activeId: "desafio-317",
    challenges: [{ id: "desafio-317", name: "Desafio Cofre 317", firstCents: 10, stepCents: 40,
      count: 317, deposits: { "0": { date: "2026-12-20", place: "Caixinha", note: "" } } }],
    settings: {}
  }});
  const oldRestored = L.parseBackup(old).state;
  assert.equal(oldRestored.accounts.length, 0);
  assert.equal(oldRestored.challenges[0].color, L.DEFAULT_CHALLENGE_COLOR);
  assert.equal(L.backupSummary(oldRestored).deposits, 1);
  assert.throws(() => L.parseBackup("{quebrado"), /backup válido/);
  assert.throws(() => L.parseBackup('{"app":"outro"}'), /não é um backup/);
});


test("v1.3.3: data da licença consistente em Fortaleza (faixa = Ajustes)", () => {
  // 02:30 UTC = 23:30 do dia anterior em Fortaleza: cortar em UTC daria 29/12.
  const expiresAt = "2029-12-29T02:30:00.000Z";
  assert.equal(L.licenseDateISO(expiresAt), "2029-12-28");
  assert.equal(L.licenseDateISO(new Date(expiresAt)), "2029-12-28");
  assert.equal(L.licenseDateISO("2029-12-28"), "2029-12-28"); // data pura preservada
  const status = L.licenseStatus(expiresAt, "2026-12-28");
  assert.equal(status.expiresISO, "2029-12-28");
  assert.match(status.label, /28\/12\/2029/);
  assert.match(L.licenseTermLabel({ expiresAt, maxDevices: 2 }), /28\/12\/2029/);
  assert.equal(L.licenseDateISO("lixo"), "");
  assert.equal(L.licenseDateISO(null), "");
});

test("v1.3.3: conquistas — primeiro depósito conquistada e contador", () => {
  const ch = L.defaultChallenge("2026-12-28");
  assert.equal(L.unlockedAchievements(L.challengeStats(ch)).length, 0);
  const one = L.applyDeposit(ch, 0, { date: "2026-12-28", place: "Caixinha", note: "" });
  const unlocked = L.unlockedAchievements(L.challengeStats(one));
  assert.deepEqual(unlocked.map((a) => a.id), ["primeiro"]);
  assert.equal(unlocked[0].label, "Primeiro depósito");
});

test("v1.3.3: projeção com 6 depósitos hoje explica que falta outro dia", () => {
  let ch = L.defaultChallenge("2026-12-28");
  for (let i = 0; i < 6; i++) {
    ch = L.applyDeposit(ch, i, { date: "2026-12-28", place: "Caixinha", note: "" });
  }
  const proj = L.projection(ch, "2026-12-28");
  assert.equal(proj.sufficient, false);
  assert.equal(proj.recentCount, 6);
  assert.equal(proj.distinctDays, 1);
  assert.equal(proj.missingDeposits, 0);
  assert.equal(proj.missingDays, 1);
  assert.deepEqual(proj.recentDates, ["2026-12-28"]);
});

test("v1.3.5: rótulos curtos — conta apelido+final, desafio e legenda", () => {
  assert.equal(L.accountShortLabel({ name: "TESTE", bank: "Banco fictício", lastDigits: "0000" }),
    "TESTE · final 0000");
  assert.equal(L.accountShortLabel({ name: "Caixinha da viagem", lastDigits: "" }),
    "Caixinha da viagem");
  assert.equal(L.shortLabel("Cofre 317", 26), "Cofre 317");
  assert.equal(L.shortLabel("Um desafio com nome bem comprido demais", 26).length, 26);
  assert.match(L.shortLabel("Um desafio com nome bem comprido demais", 26), /…$/);
  assert.equal(L.bandLegendLabel({ fromCents: 10, toCents: 2540 }), "R$ 0,10–25,40");
});
