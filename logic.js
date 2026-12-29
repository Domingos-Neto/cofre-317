/* Cofre 317 — lógica pura (sem DOM, sem rede).
   Valores monetários SEMPRE em centavos inteiros.
   Funciona no navegador (window.CofreLogic) e no Node (module.exports)
   para os testes em tests/. */
(function (global) {
  "use strict";

  var PLACES = ["Caixinha", "CDB", "Poupança", "Conta", "Dinheiro vivo", "Outro"];
  var RHYTHMS = ["diario", "semanal", "mensal"];
  var ACCOUNT_TYPES = ["Conta corrente", "Poupança", "Caixinha", "CDB", "Dinheiro vivo", "Outro"];
  var STRATEGIES = ["livre", "menores", "maiores", "equilibrada", "aleatoria"];
  var MAX_SUGGESTION = 6;
  var DEFAULT_CHALLENGE_COLOR = "#0b5d3b";
  /* Paleta de cores dos desafios: distintas e legíveis nos dois temas. */
  var CHALLENGE_COLORS = [
    { name: "Verde Cofre", hex: "#0b5d3b" },
    { name: "Esmeralda", hex: "#0e7c66" },
    { name: "Azul oceano", hex: "#145da0" },
    { name: "Azul céu", hex: "#2b7bbb" },
    { name: "Roxo", hex: "#6d28a8" },
    { name: "Violeta", hex: "#8b3a9e" },
    { name: "Rosa", hex: "#c2185b" },
    { name: "Vermelho", hex: "#b3261e" },
    { name: "Laranja", hex: "#d95d0f" },
    { name: "Âmbar", hex: "#b7791f" },
    { name: "Dourado", hex: "#9a7b0a" },
    { name: "Marrom", hex: "#7a4a21" },
    { name: "Grafite", hex: "#37474f" },
    { name: "Petróleo", hex: "#0f4c5c" }
  ];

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

  /* Data curta para caber no quadradinho: "28/12". */
  function formatDateShortBR(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "—";
    var p = iso.slice(0, 10).split("-");
    return p[2] + "/" + p[1];
  }

  /* Máscara de dinheiro ao digitar: só dígitos viram centavos.
     "5" -> "0,05"; "5000" -> "50,00"; "" -> "". */
  function maskMoneyInput(text) {
    var digits = String(text == null ? "" : text).replace(/\D/g, "").replace(/^0+(?=\d)/, "");
    if (!digits) return "";
    var cents = parseInt(digits, 10);
    return formatBRL(cents).replace("R$ ", "");
  }

  /* Hoje em America/Fortaleza, independente do fuso do aparelho. */
  function fortalezaTodayISO(now) {
    try {
      var parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza",
        year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now || new Date());
      var v = {};
      parts.forEach(function (part) { v[part.type] = part.value; });
      if (v.year && v.month && v.day) return v.year + "-" + v.month + "-" + v.day;
    } catch (e) { /* cai para a data local */ }
    return toISODate(now || new Date());
  }

  /* Data civil de um instante da licença em America/Fortaleza.
     Aceita Date ou texto ISO. Data pura (AAAA-MM-DD) é preservada;
     data/hora com fuso é convertida, nunca cortada em UTC nem lida
     no fuso do aparelho. É a ÚNICA fonte para faixa, Ajustes e prazo. */
  function licenseDateISO(value) {
    if (!value) return "";
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
      return value.trim();
    }
    var date = value instanceof Date ? value : new Date(value);
    if (isNaN(date.getTime())) return "";
    return fortalezaTodayISO(date);
  }

  /* Situação da licença para a faixa do topo (mesmo padrão da Farmácia):
     discreta longe do fim, âmbar a <=30 dias, vermelha a <=7 dias. */
  function licenseStatus(expiresAt, todayISODate) {
    var iso = licenseDateISO(expiresAt);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      return { key: "desconhecida", label: "Validade da licença não informada.", days: null, expiresISO: "" };
    }
    var days = daysBetween(todayISODate, iso);
    if (days < 0) return { key: "expirada", days: days, expiresISO: iso,
      label: "Licença expirada em " + formatDateBR(iso) + ". Renove para voltar a usar." };
    if (days === 0) return { key: "critica", days: days, expiresISO: iso,
      label: "Licença vence hoje (" + formatDateBR(iso) + ") — renove para não parar." };
    if (days <= 7) return { key: "critica", days: days, expiresISO: iso,
      label: "Licença vence em " + days + (days === 1 ? " dia" : " dias") +
        " (" + formatDateBR(iso) + ") — renove para não parar." };
    if (days <= 30) return { key: "vencendo", days: days, expiresISO: iso,
      label: "Licença vence em " + days + " dias (" + formatDateBR(iso) + ") — renove para não parar." };
    return { key: "ok", days: days, expiresISO: iso, label: "Licença válida até " + formatDateBR(iso) + "." };
  }

  /* Texto dinâmico do prazo real da licença (nunca fixo): usa a validade
     devolvida pelo servidor e o limite de aparelhos, quando informados. */
  function licenseTermLabel(license) {
    var maxDevices = license && typeof license.maxDevices === "number" ? license.maxDevices : 2;
    var devices = "em até " + maxDevices + (maxDevices === 1 ? " aparelho" : " aparelhos") +
      " com o mesmo código COFR";
    var iso = license ? licenseDateISO(license.expiresAt) : "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      return "Acesso válido até " + formatDateBR(iso) + ", " + devices + ".";
    }
    return "Acesso pelo prazo do seu código, " + devices +
      ". A validade aparece aqui e na faixa do topo depois da ativação.";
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
      color: DEFAULT_CHALLENGE_COLOR,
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
        note: dep.note || "",
        accountId: dep.accountId || null,
        accountName: dep.accountName || ""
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
      note: String(deposit.note || "").slice(0, 200),
      accountId: deposit.accountId ? String(deposit.accountId).slice(0, 80) : null,
      accountName: String(deposit.accountName || "").slice(0, 80)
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

  /* Rótulos curtos para selects/legenda (v1.3.5): texto inteiro na
     tela, sem reticências agressivas cortando o essencial. */
  function shortLabel(text, maxChars) {
    var s = String(text == null ? "" : text).trim();
    var max = Math.max(4, maxChars || 24);
    if (s.length <= max) return s;
    return s.slice(0, max - 1).replace(/\s+$/, "") + "…";
  }

  /* Conta no select: apelido + final prioritários; banco fica fora
     (aparece em Ajustes), para "TESTE · final 0000" caber inteiro. */
  function accountShortLabel(account) {
    if (!account) return "";
    var label = shortLabel(account.name || "Conta", 22);
    if (account.lastDigits) label += " · final " + account.lastDigits;
    return label;
  }

  /* Legenda da Tabela compacta: "R$ 0,10–25,40" (sem repetir R$). */
  function bandLegendLabel(band) {
    if (!band) return "";
    return formatBRL(band.fromCents) + "–" +
      formatBRL(band.toCents).replace(/^R\$\s*/, "");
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
    var distinctCount = Object.keys(distinctDays).length;
    if (recent.length < 3 || distinctCount < 2) {
      return { sufficient: false, recentCount: recent.length, distinctDays: distinctCount,
        minDeposits: 3, minDays: 2,
        missingDeposits: Math.max(0, 3 - recent.length),
        missingDays: Math.max(0, 2 - distinctCount),
        recentDates: Object.keys(distinctDays).sort(),
        totalDeposits: depositList(challenge).length };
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


  /* ---------- seleção em lote na tabela ---------- */

  /* Índices válidos, únicos e em ordem crescente. */
  function normalizeIndices(challenge, indices) {
    var seen = {};
    var out = [];
    (Array.isArray(indices) ? indices : []).forEach(function (raw) {
      var idx = Number(raw);
      if (!Number.isInteger(idx) || idx < 0 || idx >= challenge.count || seen[idx]) return;
      seen[idx] = true;
      out.push(idx);
    });
    return out.sort(function (a, b) { return a - b; });
  }

  /* Resumo de uma seleção: pendentes e pintados separados, com somas. */
  function selectionSummary(challenge, indices) {
    var values = challengeValues(challenge);
    var pending = [], done = [];
    var pendingCents = 0, doneCents = 0;
    normalizeIndices(challenge, indices).forEach(function (idx) {
      if (challenge.deposits && challenge.deposits[String(idx)]) {
        done.push(idx); doneCents += values[idx];
      } else {
        pending.push(idx); pendingCents += values[idx];
      }
    });
    return {
      pending: pending, done: done,
      pendingCount: pending.length, doneCount: done.length,
      totalCount: pending.length + done.length,
      pendingCents: pendingCents, doneCents: doneCents,
      totalCents: pendingCents + doneCents
    };
  }

  /* Guarda vários quadradinhos de uma vez (só os pendentes; pintados
     são ignorados, nunca sobrescritos). Não altera o original. */
  function applyDepositsBatch(challenge, indices, deposit) {
    var summary = selectionSummary(challenge, indices);
    var updated = challenge;
    summary.pending.forEach(function (idx) {
      updated = applyDeposit(updated, idx, deposit);
    });
    if (updated === challenge) updated = JSON.parse(JSON.stringify(challenge));
    return {
      challenge: updated,
      applied: summary.pending,
      skipped: summary.done,
      totalCents: summary.pendingCents
    };
  }

  /* Desmarca vários de uma vez (só os pintados). Devolve os depósitos
     removidos para o desfazer restaurar exatamente como estavam. */
  function removeDepositsBatch(challenge, indices) {
    var summary = selectionSummary(challenge, indices);
    var removed = summary.done.map(function (idx) {
      return { index: idx, deposit: JSON.parse(JSON.stringify(challenge.deposits[String(idx)])) };
    });
    var updated = challenge;
    summary.done.forEach(function (idx) { updated = removeDeposit(updated, idx); });
    if (updated === challenge) updated = JSON.parse(JSON.stringify(challenge));
    return {
      challenge: updated,
      removed: removed,
      skipped: summary.pending,
      totalCents: summary.doneCents
    };
  }

  /* Restaura depósitos removidos em lote (desfazer). */
  function restoreDeposits(challenge, removed) {
    var copy = JSON.parse(JSON.stringify(challenge));
    copy.deposits = copy.deposits || {};
    (removed || []).forEach(function (item) {
      if (item && Number.isInteger(item.index) && item.deposit) {
        copy.deposits[String(item.index)] = JSON.parse(JSON.stringify(item.deposit));
      }
    });
    return copy;
  }

  /* Quadradinhos visíveis com os filtros da tabela (status, faixa, busca).
     É a base do "Selecionar visíveis". */
  function visibleSquares(challenge, filter) {
    filter = filter || {};
    var values = challengeValues(challenge);
    var bands = valueBands(challenge);
    var out = [];
    for (var i = 0; i < challenge.count; i++) {
      var dep = challenge.deposits && challenge.deposits[String(i)];
      if (filter.status === "pendentes" && dep) continue;
      if (filter.status === "concluidos" && !dep) continue;
      if (filter.band != null && filter.band !== "todas" &&
          bandIndexFor(bands, values[i]) !== Number(filter.band)) continue;
      if (!matchesValueSearch(values[i], filter.search || "")) continue;
      out.push(i);
    }
    return out;
  }

  /* ---------- cor do desafio ---------- */

  /* Aceita "#rgb" e "#rrggbb"; devolve "#rrggbb" minúsculo ou o padrão. */
  function normalizeColor(color, fallback) {
    var s = String(color == null ? "" : color).trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(s)) return s;
    if (/^#[0-9a-f]{3}$/.test(s)) {
      return "#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    }
    return fallback || DEFAULT_CHALLENGE_COLOR;
  }

  function hexToRgb(hex) {
    var c = normalizeColor(hex);
    return {
      r: parseInt(c.slice(1, 3), 16),
      g: parseInt(c.slice(3, 5), 16),
      b: parseInt(c.slice(5, 7), 16)
    };
  }

  function rgbToHex(r, g, b) {
    function part(v) {
      return ("0" + Math.max(0, Math.min(255, Math.round(v))).toString(16)).slice(-2);
    }
    return "#" + part(r) + part(g) + part(b);
  }

  /* Mistura a cor com branco (amount>0, clareia) ou preto (amount<0, escurece).
     amount de -1 a 1. */
  function mixColor(hex, amount) {
    var rgb = hexToRgb(hex);
    var target = amount >= 0 ? 255 : 0;
    var t = Math.min(1, Math.abs(amount));
    return rgbToHex(
      rgb.r + (target - rgb.r) * t,
      rgb.g + (target - rgb.g) * t,
      rgb.b + (target - rgb.b) * t
    );
  }

  /* Luminância relativa (WCAG) para decidir texto claro ou escuro. */
  function relativeLuminance(hex) {
    var rgb = hexToRgb(hex);
    function channel(v) {
      v = v / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
  }

  /* Texto legível sobre a cor: branco ou preto, o de maior contraste.
     Preto puro (não quase-preto) garante >= 4,5 para QUALQUER fundo:
     o pior caso dos dois é sqrt(21) ~= 4,58. */
  function contrastTextColor(hex) {
    var lum = relativeLuminance(hex);
    var contrastWhite = 1.05 / (lum + 0.05);
    var contrastDark = (lum + 0.05) / 0.05;
    return contrastWhite >= contrastDark ? "#ffffff" : "#000000";
  }

  /* Gradiente do cartão principal (hero) com contraste garantido
     (v1.3.6): o texto é escolhido e os pontos do gradiente são
     escurecidos (texto branco) ou clareados (texto preto) o mínimo
     necessário para o contraste ficar >= 5,0 em TODOS os pontos —
     margem acima dos 4,5 para o brilho decorativo e a opacidade.
     Antes o texto era calculado só sobre a cor base e uma regra
     genérica de cartão ainda o sobrescrevia no tema claro: título,
     valor e percentual ficavam escuros sobre o fundo escuro. */
  function challengeHeroColors(hex) {
    var amounts = [-0.45, -0.28, 0, 0.25];
    var best = null;
    ["#ffffff", "#000000"].forEach(function (text) {
      var direction = text === "#ffffff" ? -1 : 1;
      for (var step = 0; step <= 17; step++) {
        var shift = direction * step * 0.05;
        var stops = amounts.map(function (a) { return mixColor(hex, a + shift); });
        var min = Math.min.apply(null, stops.map(function (stop) {
          return contrastRatio(text, stop);
        }));
        if (min >= 5.0) {
          if (!best || step < best.step) best = { stops: stops, text: text, step: step };
          break;
        }
      }
    });
    return { stops: best.stops, text: best.text };
  }

  /* Razão de contraste WCAG entre duas cores (1 a 21). */
  function contrastRatio(a, b) {
    var la = relativeLuminance(a);
    var lb = relativeLuminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  /* Fundo suave do desafio sensível ao tema (v1.3.4): no claro, quase
     branco tingido; no escuro, quase preto tingido. Nunca fundo claro
     com texto claro — o cartão "Meta da semana" ilegível do reteste
     vinha daqui (soft claro sobrescrevia o tema escuro). Os fatores
     garantem contraste >= 4,5 do texto principal e do texto secundário
     para qualquer cor da paleta ou personalizada, inclusive extremos. */
  function challengeSoftColor(hex, dark) {
    return mixColor(hex, dark ? -0.80 : 0.90);
  }

  /* Cor de destaque para TEXTO sobre os cartões do tema: clareia no
     escuro / escurece no claro até atingir contraste >= 4,5 sobre o
     fundo secundário do tema, mesmo com cor personalizada extrema. */
  function challengeAccentColor(hex, dark) {
    var bg = dark ? "#232c26" : "#f0ede2";
    var amount = dark ? 0.35 : -0.10;
    var step = dark ? 0.05 : -0.05;
    var color = mixColor(hex, amount);
    while (contrastRatio(color, bg) < 4.5 && Math.abs(amount) < 0.90) {
      amount += step;
      color = mixColor(hex, amount);
    }
    return color;
  }

  /* ---------- ritmo de economia: diário / semanal / mensal ---------- */

  function normalizeRhythm(rhythm) {
    return RHYTHMS.indexOf(rhythm) !== -1 ? rhythm : "diario";
  }

  /* Início do período que contém a data. Semana começa na segunda-feira. */
  function periodStartISO(dateISO, rhythm) {
    rhythm = normalizeRhythm(rhythm);
    if (rhythm === "mensal") return String(dateISO).slice(0, 8) + "01";
    if (rhythm === "semanal") {
      var d = parseISODate(dateISO);
      var dow = (d.getDay() + 6) % 7; /* segunda = 0 */
      return addDaysISO(dateISO, -dow);
    }
    return String(dateISO).slice(0, 10);
  }

  function addMonthsISO(iso, months) {
    var d = parseISODate(iso);
    var day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + months);
    var lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, lastDay));
    return toISODate(d);
  }

  function addPeriodsISO(iso, rhythm, periods) {
    rhythm = normalizeRhythm(rhythm);
    if (rhythm === "mensal") return addMonthsISO(iso, periods);
    return addDaysISO(iso, periods * (rhythm === "semanal" ? 7 : 1));
  }

  function periodRange(dateISO, rhythm) {
    rhythm = normalizeRhythm(rhythm);
    var start = periodStartISO(dateISO, rhythm);
    var nextStart = addPeriodsISO(start, rhythm, 1);
    return { start: start, end: addDaysISO(nextStart, -1), nextStart: nextStart };
  }

  /* Depósitos do período atual + próximo depósito previsto. */
  function periodStatus(challenge, todayISO, rhythm) {
    rhythm = normalizeRhythm(rhythm);
    var range = periodRange(todayISO, rhythm);
    var inPeriod = depositList(challenge).filter(function (d) {
      return d.date >= range.start && d.date <= range.end;
    });
    var done = inPeriod.length > 0;
    return {
      rhythm: rhythm,
      start: range.start,
      end: range.end,
      count: inPeriod.length,
      totalCents: inPeriod.reduce(function (acc, d) { return acc + d.valueCents; }, 0),
      done: done,
      /* já guardou no período: próximo é no período seguinte;
         ainda não: o previsto é agora (hoje), até o fim do período */
      nextDate: done ? range.nextStart : todayISO,
      deadline: range.end
    };
  }

  /* Sequência de períodos seguidos com depósito (atual ou anterior). */
  function streakPeriods(challenge, todayISO, rhythm) {
    rhythm = normalizeRhythm(rhythm);
    var starts = {};
    Object.keys(challenge.deposits || {}).forEach(function (k) {
      var d = challenge.deposits[k] && challenge.deposits[k].date;
      if (d) starts[periodStartISO(d, rhythm)] = true;
    });
    var cursor = periodStartISO(todayISO, rhythm);
    if (!starts[cursor]) {
      cursor = addPeriodsISO(cursor, rhythm, -1);
      if (!starts[cursor]) return 0;
    }
    var streak = 0;
    while (starts[cursor]) {
      streak++;
      cursor = addPeriodsISO(cursor, rhythm, -1);
    }
    return streak;
  }

  /* Estimativa pelo ritmo escolhido: 1 quadradinho por período.
     É estimativa do plano, não previsão do comportamento real. */
  function rhythmProjection(challenge, todayISO, rhythm) {
    rhythm = normalizeRhythm(rhythm);
    var stats = challengeStats(challenge);
    if (stats.complete) return { complete: true, rhythm: rhythm, pendingCount: 0 };
    var status = periodStatus(challenge, todayISO, rhythm);
    var firstOffset = status.done ? 1 : 0;
    var lastOffset = firstOffset + stats.pendingCount - 1;
    var projectedDate = addPeriodsISO(status.start, rhythm, lastOffset);
    return {
      complete: false,
      rhythm: rhythm,
      pendingCount: stats.pendingCount,
      periodsLeft: lastOffset + 1,
      projectedDate: projectedDate,
      /* mensal 1x/mês demora anos: vale sugerir vários por mês */
      suggestMultiplePerPeriod: rhythm === "mensal" && stats.pendingCount > 12,
      yearsApprox: rhythm === "mensal" ? Math.round((stats.pendingCount / 12) * 10) / 10 : null
    };
  }

  /* Quantos depósitos por período para terminar até a data alvo. */
  function depositsPerPeriodNeeded(challenge, todayISO, rhythm) {
    rhythm = normalizeRhythm(rhythm);
    var stats = challengeStats(challenge);
    if (!challenge.targetDate || stats.complete) return null;
    if (challenge.targetDate < todayISO) {
      return { overdue: true, periodsAvailable: 0, perPeriod: stats.pendingCount };
    }
    var start = periodStartISO(todayISO, rhythm);
    var targetStart = periodStartISO(challenge.targetDate, rhythm);
    var periods = 1;
    var cursor = start;
    while (cursor < targetStart && periods < 100000) {
      cursor = addPeriodsISO(cursor, rhythm, 1);
      periods++;
    }
    return {
      overdue: false,
      periodsAvailable: periods,
      perPeriod: Math.ceil(stats.pendingCount / periods)
    };
  }

  /* ---------- contas cadastradas (só lembrete) ---------- */

  /* Valida os campos de uma conta. Últimos dígitos: opcionais, no
     máximo 4 e só números — nunca número completo, senha ou chave. */
  function validateAccountInput(input) {
    input = input || {};
    var name = String(input.name || "").trim().slice(0, 80);
    if (!name) return { ok: false, error: "Dê um apelido à conta, como “Caixinha do Nubank”." };
    var lastDigits = String(input.lastDigits || "").trim();
    if (lastDigits && !/^\d{1,4}$/.test(lastDigits)) {
      return {
        ok: false,
        error: "Nos últimos dígitos, coloque no máximo 4 números — nunca o número completo da conta, senha ou chave."
      };
    }
    return {
      ok: true,
      account: {
        name: name,
        bank: String(input.bank || "").trim().slice(0, 60),
        type: ACCOUNT_TYPES.indexOf(input.type) !== -1 ? input.type : "Outro",
        lastDigits: lastDigits,
        note: String(input.note || "").slice(0, 120),
        primary: !!input.primary
      }
    };
  }

  function sanitizeAccount(a) {
    if (!a || typeof a !== "object" || typeof a.id !== "string" || !a.id) return null;
    var checked = validateAccountInput(a);
    if (!checked.ok) return null;
    checked.account.id = String(a.id).slice(0, 80);
    return checked.account;
  }

  /* Lista limpa: ids únicos e no máximo uma conta principal. */
  function sanitizeAccounts(list) {
    var seen = {};
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (a) {
      var clean = sanitizeAccount(a);
      if (!clean || seen[clean.id]) return;
      seen[clean.id] = true;
      out.push(clean);
    });
    var primarySeen = false;
    out.forEach(function (a) {
      if (a.primary && primarySeen) a.primary = false;
      if (a.primary) primarySeen = true;
    });
    if (out.length && !primarySeen) out[0].primary = true;
    return out;
  }

  function primaryAccount(accounts) {
    var list = accounts || [];
    return list.filter(function (a) { return a.primary; })[0] || list[0] || null;
  }

  function addAccount(accounts, input, id) {
    var checked = validateAccountInput(input);
    if (!checked.ok) return { ok: false, error: checked.error, accounts: accounts || [] };
    var account = checked.account;
    account.id = String(id || ("conta-" + Date.now().toString(36))).slice(0, 80);
    var list = (accounts || []).slice();
    if (!list.length) account.primary = true;
    if (account.primary) list = list.map(function (a) {
      var copy = Object.assign({}, a); copy.primary = false; return copy;
    });
    list.push(account);
    return { ok: true, account: account, accounts: list };
  }

  function updateAccount(accounts, id, input) {
    var checked = validateAccountInput(input);
    if (!checked.ok) return { ok: false, error: checked.error, accounts: accounts || [] };
    var found = false;
    var list = (accounts || []).map(function (a) {
      if (a.id !== id) return a;
      found = true;
      var updated = checked.account;
      updated.id = a.id;
      return updated;
    });
    if (!found) return { ok: false, error: "Conta não encontrada.", accounts: accounts || [] };
    if (checked.account.primary) {
      list = list.map(function (a) {
        if (a.id === id) return a;
        var copy = Object.assign({}, a); copy.primary = false; return copy;
      });
    }
    return { ok: true, accounts: sanitizeAccounts(list) };
  }

  function setPrimaryAccount(accounts, id) {
    return (accounts || []).map(function (a) {
      var copy = Object.assign({}, a);
      copy.primary = a.id === id;
      return copy;
    });
  }

  /* Excluir conta NÃO apaga depósitos: cada depósito vinculado mantém
     o nome da conta como registro histórico (snapshot) e perde o vínculo. */
  function removeAccount(accounts, challenges, id) {
    var account = (accounts || []).filter(function (a) { return a.id === id; })[0] || null;
    var remaining = sanitizeAccounts((accounts || []).filter(function (a) { return a.id !== id; }));
    var updatedChallenges = (challenges || []).map(function (ch) {
      var copy = JSON.parse(JSON.stringify(ch));
      Object.keys(copy.deposits || {}).forEach(function (key) {
        var dep = copy.deposits[key];
        if (dep && dep.accountId === id) {
          dep.accountName = dep.accountName || (account ? account.name : "");
          dep.accountId = null;
        }
      });
      return copy;
    });
    return { accounts: remaining, challenges: updatedChallenges, removed: account };
  }

  /* Total guardado por conta (soma dos depósitos vinculados, todos os desafios). */
  function accountTotals(challenges, accounts) {
    var totals = {};
    (accounts || []).forEach(function (a) { totals[a.id] = { count: 0, totalCents: 0 }; });
    var unlinked = { count: 0, totalCents: 0 };
    (challenges || []).forEach(function (ch) {
      depositList(ch).forEach(function (d) {
        if (d.accountId && totals[d.accountId]) {
          totals[d.accountId].count++;
          totals[d.accountId].totalCents += d.valueCents;
        } else {
          unlinked.count++;
          unlinked.totalCents += d.valueCents;
        }
      });
    });
    return { byAccount: totals, unlinked: unlinked };
  }

  /* ---------- backup ---------- */

  /* Resumo para a confirmação de importação: quantos desafios, depósitos
     e contas o backup (ou o estado atual) contém. */
  function backupSummary(state) {
    var challenges = (state && state.challenges) || [];
    var deposits = 0;
    challenges.forEach(function (ch) {
      deposits += Object.keys(ch.deposits || {}).length;
    });
    return {
      challenges: challenges.length,
      deposits: deposits,
      accounts: ((state && state.accounts) || []).length
    };
  }

  function serializeBackup(state, exportedAtISO) {
    return JSON.stringify({
      app: "cofre-317",
      version: 2,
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

  function sanitizeChallenge(c, accountIds) {
    var deposits = {};
    Object.keys(c.deposits).forEach(function (key) {
      var idx = Number(key);
      var dep = c.deposits[key];
      if (!Number.isInteger(idx) || idx < 0 || idx >= c.count) return;
      if (!dep || typeof dep !== "object" || !/^\d{4}-\d{2}-\d{2}$/.test(String(dep.date || ""))) return;
      deposits[String(idx)] = {
        date: dep.date,
        place: PLACES.indexOf(dep.place) !== -1 ? dep.place : "Outro",
        note: String(dep.note || "").slice(0, 200),
        /* vínculo só se a conta existe; o nome fica como registro histórico */
        accountId: (dep.accountId && accountIds && accountIds[dep.accountId])
          ? String(dep.accountId).slice(0, 80) : null,
        accountName: String(dep.accountName || "").slice(0, 80)
      };
    });
    return {
      id: c.id,
      name: String(c.name).slice(0, 80),
      color: normalizeColor(c.color),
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
    var accounts = sanitizeAccounts(data.state.accounts);
    var accountIds = {};
    accounts.forEach(function (a) { accountIds[a.id] = true; });
    var challenges = data.state.challenges.map(function (c) {
      return sanitizeChallenge(c, accountIds);
    });
    var activeId = challenges.some(function (c) { return c.id === data.state.activeId; })
      ? data.state.activeId : challenges[0].id;
    var settings = (data.state.settings && typeof data.state.settings === "object")
      ? data.state.settings : {};
    return {
      state: {
        challenges: challenges,
        accounts: accounts,
        activeId: activeId,
        settings: {
          theme: ["claro", "escuro", "automatico"].indexOf(settings.theme) !== -1 ? settings.theme : "automatico",
          density: settings.density === "compacta" ? "compacta" : "confortavel",
          quickMode: !!settings.quickMode,
          rhythm: normalizeRhythm(settings.rhythm),
          lastPlace: PLACES.indexOf(settings.lastPlace) !== -1 ? settings.lastPlace : "Caixinha",
          reminderEnabled: !!settings.reminderEnabled,
          reminderTime: /^\d{2}:\d{2}$/.test(String(settings.reminderTime || "")) ? settings.reminderTime : "19:00",
          lastRemindedDate: settings.lastRemindedDate || null,
          lastRemindedPeriod: settings.lastRemindedPeriod || null,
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
      accounts: [],
      activeId: challenge.id,
      settings: {
        theme: "automatico",
        density: "confortavel",
        quickMode: false,
        rhythm: "diario",
        lastPlace: "Caixinha",
        reminderEnabled: false,
        reminderTime: "19:00",
        lastRemindedDate: null,
        lastRemindedPeriod: null,
        seenAchievements: {}
      }
    };
  }

  var api = {
    PLACES: PLACES,
    RHYTHMS: RHYTHMS,
    ACCOUNT_TYPES: ACCOUNT_TYPES,
    STRATEGIES: STRATEGIES,
    MAX_SUGGESTION: MAX_SUGGESTION,
    DEFAULT_CHALLENGE_COLOR: DEFAULT_CHALLENGE_COLOR,
    CHALLENGE_COLORS: CHALLENGE_COLORS,
    ACHIEVEMENTS: ACHIEVEMENTS,
    formatBRL: formatBRL,
    parseMoneyToCents: parseMoneyToCents,
    formatDateBR: formatDateBR,
    formatDateShortBR: formatDateShortBR,
    maskMoneyInput: maskMoneyInput,
    fortalezaTodayISO: fortalezaTodayISO,
    licenseDateISO: licenseDateISO,
    licenseStatus: licenseStatus,
    licenseTermLabel: licenseTermLabel,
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
    shortLabel: shortLabel,
    accountShortLabel: accountShortLabel,
    bandLegendLabel: bandLegendLabel,
    bandIndexFor: bandIndexFor,
    matchesValueSearch: matchesValueSearch,
    paceNeeded: paceNeeded,
    streakDays: streakDays,
    projection: projection,
    monthlyTotals: monthlyTotals,
    cumulativeSeries: cumulativeSeries,
    unlockedAchievements: unlockedAchievements,
    suggestSquares: suggestSquares,
    normalizeIndices: normalizeIndices,
    selectionSummary: selectionSummary,
    applyDepositsBatch: applyDepositsBatch,
    removeDepositsBatch: removeDepositsBatch,
    restoreDeposits: restoreDeposits,
    visibleSquares: visibleSquares,
    normalizeColor: normalizeColor,
    mixColor: mixColor,
    relativeLuminance: relativeLuminance,
    contrastTextColor: contrastTextColor,
    contrastRatio: contrastRatio,
    challengeSoftColor: challengeSoftColor,
    challengeAccentColor: challengeAccentColor,
    challengeHeroColors: challengeHeroColors,
    normalizeRhythm: normalizeRhythm,
    periodStartISO: periodStartISO,
    addMonthsISO: addMonthsISO,
    addPeriodsISO: addPeriodsISO,
    periodRange: periodRange,
    periodStatus: periodStatus,
    streakPeriods: streakPeriods,
    rhythmProjection: rhythmProjection,
    depositsPerPeriodNeeded: depositsPerPeriodNeeded,
    validateAccountInput: validateAccountInput,
    sanitizeAccounts: sanitizeAccounts,
    primaryAccount: primaryAccount,
    addAccount: addAccount,
    updateAccount: updateAccount,
    setPrimaryAccount: setPrimaryAccount,
    removeAccount: removeAccount,
    accountTotals: accountTotals,
    backupSummary: backupSummary,
    serializeBackup: serializeBackup,
    parseBackup: parseBackup,
    initialState: initialState
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.CofreLogic = api;
})(typeof window !== "undefined" ? window : globalThis);
