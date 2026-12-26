/* Cofre 317 — lógica pura (sem DOM, sem rede).
   Valores monetários SEMPRE em centavos inteiros.
   Funciona no navegador (window.CofreLogic) e no Node (module.exports)
   para os testes em tests/. */
(function (global) {
  "use strict";

  var PLACES = ["Caixinha", "CDB", "Poupança", "Conta", "Dinheiro vivo", "Outro"];
  var STRATEGIES = ["livre", "menores", "maiores", "equilibrada", "aleatoria"];
  var MAX_SUGGESTION = 6;

  /* ---------- formatação / leitura de valores ---------- */

  function formatBRL(cents) {
    var v = Math.round(Number(cents) || 0);
    var neg = v < 0;
    v = Math.abs(v);
    var reais = Math.floor(v / 100);
    var cent = v % 100;
    var reaisStr = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return (neg ? "-R$ " : "R$ ") + reaisStr + "," + (cent < 10 ? "0" : "") + cent;
  }

  /* Aceita "1.234,56", "1234,56", "1234.56", "50", "R$ 50,00".
     Retorna centavos inteiros ou null se inválido. */
  function parseMoneyToCents(text) {
    if (typeof text === "number") {
      return isFinite(text) && text >= 0 ? Math.round(text * 100) : null;
    }
    var s = String(text == null ? "" : text).trim().replace(/R\$\s*/i, "").replace(/\s/g, "");
    if (!s || !/^[\d.,]+$/.test(s)) return null;
    var normalized;
    if (s.indexOf(",") !== -1) {
      normalized = s.replace(/\./g, "").replace(",", ".");
    } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
      normalized = s.replace(/\./g, ""); /* "1.234" = mil duzentos e trinta e quatro */
    } else {
      normalized = s;
    }
    var value = parseFloat(normalized);
    if (!isFinite(value) || value < 0) return null;
    return Math.round(value * 100);
  }

  function formatDateBR(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "—";
    var p = iso.slice(0, 10).split("-");
    return p[2] + "/" + p[1] + "/" + p[0];
  }

  function toISODate(date) {
    var y = date.getFullYear();
    var m = String(date.getMonth() + 1).padStart(2, "0");
    var d = String(date.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
  }

  function parseISODate(iso) {
    var p = String(iso).slice(0, 10).split("-").map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }

  function daysBetween(fromISO, toISO) {
    var a = parseISODate(fromISO), b = parseISODate(toISO);
    return Math.round((b - a) / 86400000);
  }

  function addDaysISO(iso, days) {
    var d = parseISODate(iso);
    d.setDate(d.getDate() + days);
    return toISODate(d);
  }

  /* ---------- desafio ---------- */

  /* Valores dos quadradinhos: primeiro, primeiro+aumento, ... */
  function generateValues(firstCents, stepCents, count) {
    var values = [];
    for (var i = 0; i < count; i++) values.push(firstCents + stepCents * i);
    return values;
  }

  function challengePreview(firstCents, stepCents, count) {
    var last = count > 0 ? firstCents + stepCents * (count - 1) : 0;
    var total = count * (firstCents + last) / 2;
    return {
      count: count,
      firstCents: firstCents,
      lastCents: last,
      totalCents: Math.round(total),
      averageCents: count > 0 ? Math.round(total / count) : 0
    };
  }

  function defaultChallenge(todayISO) {
    return {
      id: "desafio-317",
      name: "Desafio Cofre 317",
      color: "#0b5d3b",
      firstCents: 10,        /* R$ 0,10 */
      stepCents: 40,         /* + R$ 0,40 */
      count: 317,
      startDate: todayISO,
      targetDate: addDaysISO(todayISO, 317),
      archived: false,
      createdAt: todayISO,
      deposits: {}           /* { "<índice>": {date, place, note} } */
    };
  }

  function challengeValues(challenge) {
    return generateValues(challenge.firstCents, challenge.stepCents, challenge.count);
  }

  function depositList(challenge) {
    var values = challengeValues(challenge);
    return Object.keys(challenge.deposits || {}).map(function (key) {
      var idx = Number(key);
      var dep = challenge.deposits[key] || {};
      return {
        index: idx,
        valueCents: values[idx],
        date: dep.date || "",
        place: dep.place || "Outro",
        note: dep.note || ""
      };
    }).sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1; /* recente primeiro */
      return b.index - a.index;
    });
  }

  function challengeStats(challenge) {
    var preview = challengePreview(challenge.firstCents, challenge.stepCents, challenge.count);
    var done = 0, saved = 0;
    var values = challengeValues(challenge);
    Object.keys(challenge.deposits || {}).forEach(function (key) {
      var idx = Number(key);
      if (idx >= 0 && idx < challenge.count) { done++; saved += values[idx]; }
    });
    return {
      totalCents: preview.totalCents,
      lastCents: preview.lastCents,
      averageCents: preview.averageCents,
      doneCount: done,
      pendingCount: challenge.count - done,
      savedCents: saved,
      remainingCents: preview.totalCents - saved,
      percent: preview.totalCents > 0 ? (saved / preview.totalCents) * 100 : 0,
      percentCount: challenge.count > 0 ? (done / challenge.count) * 100 : 0,
      complete: done >= challenge.count && challenge.count > 0
    };
  }

  /* Retorna cópia do desafio com o depósito aplicado (não altera o original). */
  function applyDeposit(challenge, index, deposit) {
    var copy = JSON.parse(JSON.stringify(challenge));
    copy.deposits = copy.deposits || {};
    copy.deposits[String(index)] = {
      date: deposit.date,
      place: PLACES.indexOf(deposit.place) !== -1 ? deposit.place : "Outro",
      note: String(deposit.note || "").slice(0, 200)
    };
    return copy;
  }

  function removeDeposit(challenge, index) {
    var copy = JSON.parse(JSON.stringify(challenge));
    if (copy.deposits) delete copy.deposits[String(index)];
    return copy;
  }

  function pendingSquares(challenge) {
    var values = challengeValues(challenge);
    var out = [];
    for (var i = 0; i < challenge.count; i++) {
      if (!challenge.deposits || !challenge.deposits[String(i)]) {
        out.push({ index: i, valueCents: values[i] });
      }
    }
    return out;
  }

  /* Faixas de valor para legenda/filtro: 5 faixas de mesma largura. */
  function valueBands(challenge) {
    var values = challengeValues(challenge);
    var min = Math.min.apply(null, values);
    var max = Math.max.apply(null, values);
    var width = Math.max(1, Math.ceil((max - min + 1) / 5));
    var bands = [];
    for (var i = 0; i < 5; i++) {
      var from = min + i * width;
      var to = i === 4 ? max : Math.min(max, from + width - 1);
      bands.push({ index: i, fromCents: from, toCents: to });
      if (to >= max) break;
    }
    return bands;
  }

  function bandIndexFor(bands, valueCents) {
    for (var i = 0; i < bands.length; i++) {
      if (valueCents >= bands[i].fromCents && valueCents <= bands[i].toCents) return i;
    }
    return bands.length - 1;
  }

  function matchesValueSearch(valueCents, query) {
    var q = String(query || "").trim().replace(/R\$\s*/i, "");
    if (!q) return true;
    var cents = parseMoneyToCents(q);
    if (cents !== null && cents === valueCents) return true;
    /* busca parcial no texto formatado: "12,5" acha R$ 12,50 */
    var formatted = formatBRL(valueCents).replace("R$ ", "");
    return formatted.indexOf(q.replace(".", ",")) !== -1;
  }

  /* ---------- ritmo, sequência, projeção ---------- */

  /* Quanto guardar por dia/semana/mês para bater a data alvo. */
  function paceNeeded(remainingCents, targetDateISO, todayISO) {
    if (!targetDateISO) return null;
    var days = daysBetween(todayISO, targetDateISO);
    if (remainingCents <= 0) return { days: days, perDayCents: 0, perWeekCents: 0, perMonthCents: 0, overdue: false };
    if (days <= 0) {
      return { days: days, perDayCents: remainingCents, perWeekCents: remainingCents, perMonthCents: remainingCents, overdue: true };
    }
    return {
      days: days,
      perDayCents: Math.ceil(remainingCents / days),
      perWeekCents: Math.ceil(remainingCents / (days / 7)),
      perMonthCents: Math.ceil(remainingCents / (days / 30.44)),
      overdue: false
    };
  }

  /* Dias seguidos com depósito, contando hoje ou ontem como ponto de partida. */
  function streakDays(challenge, todayISO) {
    var dates = {};
    Object.keys(challenge.deposits || {}).forEach(function (k) {
      var d = challenge.deposits[k] && challenge.deposits[k].date;
      if (d) dates[d] = true;
    });
    var cursor = todayISO;
    if (!dates[cursor]) {
      cursor = addDaysISO(todayISO, -1);
      if (!dates[cursor]) return 0;
    }
    var streak = 0;
    while (dates[cursor]) {
      streak++;
      cursor = addDaysISO(cursor, -1);
    }
    return streak;
  }

  /* Projeção pelo ritmo dos últimos 30 dias. Sem base suficiente,
     retorna {sufficient:false} — nunca inventa projeção. */
  function projection(challenge, todayISO) {
    var stats = challengeStats(challenge);
    if (stats.complete) return { sufficient: true, complete: true };
    var from = addDaysISO(todayISO, -29);
    var recent = depositList(challenge).filter(function (d) {
      return d.date >= from && d.date <= todayISO;
    });
    var distinctDays = {};
    recent.forEach(function (d) { distinctDays[d.date] = true; });
    if (recent.length < 3 || Object.keys(distinctDays).length < 2) {
      return { sufficient: false, recentCount: recent.length };
    }
    var sum30 = recent.reduce(function (acc, d) { return acc + d.valueCents; }, 0);
    var perDay = sum30 / 30;
    if (perDay <= 0) return { sufficient: false, recentCount: recent.length };
    var daysLeft = Math.ceil(stats.remainingCents / perDay);
    return {
      sufficient: true,
      complete: false,
      sum30Cents: sum30,
      perDayCents: Math.round(perDay),
      daysLeft: daysLeft,
      projectedDate: addDaysISO(todayISO, daysLeft)
    };
  }

  function monthlyTotals(challenge) {
    var byMonth = {};
    depositList(challenge).forEach(function (d) {
      var key = String(d.date || "").slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(key)) return;
      byMonth[key] = (byMonth[key] || 0) + d.valueCents;
    });
    return Object.keys(byMonth).sort().map(function (key) {
      return { month: key, totalCents: byMonth[key] };
    });
  }

  /* Série acumulada por data de depósito (ordenada crescente). */
  function cumulativeSeries(challenge) {
    var list = depositList(challenge).slice().reverse();
    var acc = 0;
    return list.map(function (d) {
      acc += d.valueCents;
      return { date: d.date, totalCents: acc };
    });
  }

  /* ---------- conquistas ---------- */

  var ACHIEVEMENTS = [
    { id: "primeiro", label: "Primeiro depósito", test: function (s) { return s.doneCount >= 1; } },
    { id: "dez", label: "10 quadradinhos", test: function (s) { return s.doneCount >= 10; } },
    { id: "p25", label: "25% do desafio", test: function (s) { return s.percent >= 25; } },
    { id: "p50", label: "Metade do caminho (50%)", test: function (s) { return s.percent >= 50; } },
    { id: "p75", label: "75% do desafio", test: function (s) { return s.percent >= 75; } },
    { id: "p100", label: "Desafio completo (100%)", test: function (s) { return s.complete; } }
  ];

  function unlockedAchievements(stats) {
    return ACHIEVEMENTS.filter(function (a) { return a.test(stats); })
      .map(function (a) { return { id: a.id, label: a.label }; });
  }

  /* ---------- sugestão inteligente ---------- */

  function candidateScore(items, strategy) {
    var values = items.map(function (i) { return i.valueCents; });
    var sum = values.reduce(function (a, b) { return a + b; }, 0);
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    return { sum: sum, count: items.length, sorted: sorted, values: values };
  }

  /* >0 se "a" é melhor que "b" na estratégia. Soma maior sempre vence. */
  function compareCandidates(a, b, strategy) {
    if (a.sum !== b.sum) return a.sum - b.sum;
    if (strategy === "menores") {
      if (a.count !== b.count) return a.count - b.count; /* mais quadradinhos pequenos */
      for (var i = 0; i < Math.min(a.count, b.count); i++) {
        if (a.sorted[i] !== b.sorted[i]) return b.sorted[i] - a.sorted[i];
      }
      return 0;
    }
    if (strategy === "maiores") {
      if (a.count !== b.count) return b.count - a.count; /* menos, porém maiores */
      var ad = a.sorted.slice().reverse(), bd = b.sorted.slice().reverse();
      for (var j = 0; j < Math.min(a.count, b.count); j++) {
        if (ad[j] !== bd[j]) return ad[j] - bd[j];
      }
      return 0;
    }
    if (strategy === "equilibrada") {
      var dev = function (s) {
        if (!s.count) return 0;
        var avg = s.sum / s.count;
        return s.values.reduce(function (acc, v) { return acc + Math.abs(v - avg); }, 0);
      };
      var diff = dev(b) - dev(a); /* menor desvio = mais equilibrado */
      if (diff !== 0) return diff;
      return b.count - a.count;
    }
    if (strategy === "aleatoria") return 0; /* empate: fica o primeiro (ordem sorteada) */
    /* livre: menos quadradinhos para a mesma soma */
    return b.count - a.count;
  }

  /* Sugere 1..6 quadradinhos pendentes somando o máximo possível
     sem ultrapassar availableCents. Soma exata é o teto natural.
     pending: [{index, valueCents}]. rng opcional (estratégia aleatória). */
  function suggestSquares(pending, availableCents, strategy, rng) {
    strategy = STRATEGIES.indexOf(strategy) !== -1 ? strategy : "livre";
    var available = Math.floor(Number(availableCents) || 0);
    var usable = (pending || []).filter(function (p) { return p.valueCents <= available; });
    if (available <= 0 || usable.length === 0) {
      var smallest = (pending || []).reduce(function (min, p) {
        return min === null || p.valueCents < min ? p.valueCents : min;
      }, null);
      return { items: [], totalCents: 0, leftoverCents: Math.max(0, available), smallestPendingCents: smallest, exact: false };
    }

    var random = typeof rng === "function" ? rng : Math.random;
    var ordered = usable.slice();
    if (strategy === "aleatoria") {
      for (var s = ordered.length - 1; s > 0; s--) {
        var r = Math.floor(random() * (s + 1));
        var tmp = ordered[s]; ordered[s] = ordered[r]; ordered[r] = tmp;
      }
    } else if (strategy === "menores") {
      ordered.sort(function (a, b) { return a.valueCents - b.valueCents; });
    } else {
      ordered.sort(function (a, b) { return b.valueCents - a.valueCents; });
    }

    /* DP de soma de subconjuntos com no máximo 6 itens:
       dp[k] = Map(soma -> seleção). Como os valores formam progressão
       aritmética, o número de somas distintas é pequeno. Nunca passa
       do disponível porque somas acima dele são descartadas. */
    var dp = [];
    for (var k0 = 0; k0 <= MAX_SUGGESTION; k0++) dp.push(new Map());
    dp[0].set(0, []);
    ordered.forEach(function (item) {
      for (var k = MAX_SUGGESTION; k >= 1; k--) {
        dp[k - 1].forEach(function (selection, sum) {
          var newSum = sum + item.valueCents;
          if (newSum > available) return;
          var existing = dp[k].get(newSum);
          if (!existing) {
            dp[k].set(newSum, selection.concat([item]));
          } else if (strategy === "menores" || strategy === "maiores" || strategy === "equilibrada") {
            /* mesma soma e mesma quantidade: só o desempate da estratégia importa */
            var candidate = selection.concat([item]);
            var better = false;
            if (strategy === "equilibrada") {
              var avg = newSum / k;
              var devC = 0, devE = 0;
              for (var q = 0; q < k; q++) {
                devC += Math.abs(candidate[q].valueCents - avg);
                devE += Math.abs(existing[q].valueCents - avg);
              }
              better = devC < devE;
            } else {
              /* seleção já está na ordem da estratégia (menores: crescente;
                 maiores: decrescente), então basta comparar posição a posição */
              for (var q2 = 0; q2 < k; q2++) {
                if (candidate[q2].valueCents !== existing[q2].valueCents) {
                  better = strategy === "menores"
                    ? candidate[q2].valueCents < existing[q2].valueCents
                    : candidate[q2].valueCents > existing[q2].valueCents;
                  break;
                }
              }
            }
            if (better) dp[k].set(newSum, candidate);
          }
        });
      }
    });

    var best = null, bestScore = null;
    for (var k2 = 1; k2 <= MAX_SUGGESTION; k2++) {
      dp[k2].forEach(function (selection) {
        var score = candidateScore(selection, strategy);
        if (!best || compareCandidates(score, bestScore, strategy) > 0) {
          best = selection;
          bestScore = score;
        }
      });
    }

    var items = (best || []).slice().sort(function (a, b) { return a.valueCents - b.valueCents; });
    var total = items.reduce(function (acc, i) { return acc + i.valueCents; }, 0);
    return {
      items: items,
      totalCents: total,
      leftoverCents: available - total,
      exact: total === available,
      smallestPendingCents: null
    };
  }

  /* ---------- backup ---------- */

  function serializeBackup(state, exportedAtISO) {
    return JSON.stringify({
      app: "cofre-317",
      version: 1,
      exportedAt: exportedAtISO || null,
      state: state
    }, null, 2);
  }

  function isValidChallenge(c) {
    return !!c && typeof c === "object" &&
      typeof c.id === "string" && c.id.length > 0 &&
      typeof c.name === "string" && c.name.length > 0 &&
      Number.isInteger(c.firstCents) && c.firstCents > 0 &&
      Number.isInteger(c.stepCents) && c.stepCents >= 0 &&
      Number.isInteger(c.count) && c.count >= 1 && c.count <= 5000 &&
      c.deposits && typeof c.deposits === "object" && !Array.isArray(c.deposits);
  }

  function sanitizeChallenge(c) {
    var deposits = {};
    Object.keys(c.deposits).forEach(function (key) {
      var idx = Number(key);
      var dep = c.deposits[key];
      if (!Number.isInteger(idx) || idx < 0 || idx >= c.count) return;
      if (!dep || typeof dep !== "object" || !/^\d{4}-\d{2}-\d{2}$/.test(String(dep.date || ""))) return;
      deposits[String(idx)] = {
        date: dep.date,
        place: PLACES.indexOf(dep.place) !== -1 ? dep.place : "Outro",
        note: String(dep.note || "").slice(0, 200)
      };
    });
    return {
      id: c.id,
      name: String(c.name).slice(0, 80),
      color: /^#[0-9a-fA-F]{6}$/.test(String(c.color || "")) ? c.color : "#0b5d3b",
      firstCents: c.firstCents,
      stepCents: c.stepCents,
      count: c.count,
      startDate: /^\d{4}-\d{2}-\d{2}$/.test(String(c.startDate || "")) ? c.startDate : null,
      targetDate: /^\d{4}-\d{2}-\d{2}$/.test(String(c.targetDate || "")) ? c.targetDate : null,
      archived: !!c.archived,
      createdAt: c.createdAt || null,
      deposits: deposits
    };
  }

  /* Valida e devolve {state} limpo, ou lança Error com mensagem pt-BR. */
  function parseBackup(jsonText) {
    var data;
    try { data = JSON.parse(jsonText); } catch (e) {
      throw new Error("O arquivo não é um backup válido do Cofre 317 (JSON ilegível).");
    }
    if (!data || data.app !== "cofre-317" || !data.state || !Array.isArray(data.state.challenges)) {
      throw new Error("O arquivo não é um backup do Cofre 317.");
    }
    if (data.state.challenges.length === 0 || !data.state.challenges.every(isValidChallenge)) {
      throw new Error("O backup está incompleto ou danificado. Nenhum dado foi alterado.");
    }
    var challenges = data.state.challenges.map(sanitizeChallenge);
    var activeId = challenges.some(function (c) { return c.id === data.state.activeId; })
      ? data.state.activeId : challenges[0].id;
    var settings = (data.state.settings && typeof data.state.settings === "object")
      ? data.state.settings : {};
    return {
      state: {
        challenges: challenges,
        activeId: activeId,
        settings: {
          theme: ["claro", "escuro", "automatico"].indexOf(settings.theme) !== -1 ? settings.theme : "automatico",
          density: settings.density === "compacta" ? "compacta" : "confortavel",
          quickMode: !!settings.quickMode,
          lastPlace: PLACES.indexOf(settings.lastPlace) !== -1 ? settings.lastPlace : "Caixinha",
          reminderEnabled: !!settings.reminderEnabled,
          reminderTime: /^\d{2}:\d{2}$/.test(String(settings.reminderTime || "")) ? settings.reminderTime : "19:00",
          lastRemindedDate: settings.lastRemindedDate || null,
          seenAchievements: (settings.seenAchievements && typeof settings.seenAchievements === "object")
            ? settings.seenAchievements : {}
        }
      }
    };
  }

  function initialState(todayISO) {
    var challenge = defaultChallenge(todayISO);
    return {
      challenges: [challenge],
      activeId: challenge.id,
      settings: {
        theme: "automatico",
        density: "confortavel",
        quickMode: false,
        lastPlace: "Caixinha",
        reminderEnabled: false,
        reminderTime: "19:00",
        lastRemindedDate: null,
        seenAchievements: {}
      }
    };
  }

  var api = {
    PLACES: PLACES,
    STRATEGIES: STRATEGIES,
    MAX_SUGGESTION: MAX_SUGGESTION,
    ACHIEVEMENTS: ACHIEVEMENTS,
    formatBRL: formatBRL,
    parseMoneyToCents: parseMoneyToCents,
    formatDateBR: formatDateBR,
    toISODate: toISODate,
    parseISODate: parseISODate,
    daysBetween: daysBetween,
    addDaysISO: addDaysISO,
    generateValues: generateValues,
    challengePreview: challengePreview,
    defaultChallenge: defaultChallenge,
    challengeValues: challengeValues,
    depositList: depositList,
    challengeStats: challengeStats,
    applyDeposit: applyDeposit,
    removeDeposit: removeDeposit,
    pendingSquares: pendingSquares,
    valueBands: valueBands,
    bandIndexFor: bandIndexFor,
    matchesValueSearch: matchesValueSearch,
    paceNeeded: paceNeeded,
    streakDays: streakDays,
    projection: projection,
    monthlyTotals: monthlyTotals,
    cumulativeSeries: cumulativeSeries,
    unlockedAchievements: unlockedAchievements,
    suggestSquares: suggestSquares,
    serializeBackup: serializeBackup,
    parseBackup: parseBackup,
    initialState: initialState
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.CofreLogic = api;
})(typeof window !== "undefined" ? window : globalThis);
