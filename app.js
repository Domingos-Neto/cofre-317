/* Cofre 317 — aplicativo (PWA estático, sem bibliotecas).
   Dados do usuário ficam só neste aparelho (IndexedDB).
   O servidor de licenças só confere o código COFR de ativação. */
(function () {
  "use strict";
  var L = window.CofreLogic;
  var APP_VERSION = "1.1.0";
  var PRODUCT = "cofre-317";

  /* ---------------- licença (mesmo contrato dos outros produtos) ---------------- */
  var LICENSE_SERVER = "https://prevtech-license-server.onrender.com";
  var DEVICE_KEY = "cofre317-device-id";
  var SESSION_KEY = "cofre317-license-session";
  var API_KEY = "cofre317-api-override";

  function storageGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function storageSet(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* sem armazenamento */ } }
  function storageRemove(key) { try { localStorage.removeItem(key); } catch (e) { /* ok */ } }

  /* Para teste local contra um servidor na própria máquina:
     abra a página com ?api=http://localhost:3333 (fica salvo no aparelho). */
  function licenseServer() {
    try {
      var fromUrl = new URLSearchParams(location.search).get("api");
      if (fromUrl && /^https?:\/\//.test(fromUrl)) {
        storageSet(API_KEY, fromUrl.replace(/\/+$/, ""));
      }
    } catch (e) { /* ok */ }
    return storageGet(API_KEY) || LICENSE_SERVER;
  }

  function getDeviceId() {
    var id = storageGet(DEVICE_KEY);
    if (id && /^[A-Za-z0-9._:-]{8,128}$/.test(id)) return id;
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      id = window.crypto.randomUUID();
    } else if (window.crypto && window.crypto.getRandomValues) {
      var bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      id = "dev-" + Array.prototype.map.call(bytes, function (b) {
        return ("0" + b.toString(16)).slice(-2);
      }).join("");
    } else {
      id = "dev-" + Date.now().toString(36) + "-" +
        Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 12);
    }
    storageSet(DEVICE_KEY, id);
    return id;
  }

  function deviceName() {
    var ua = navigator.userAgent || "";
    if (/Android/i.test(ua)) return "Celular Android";
    if (/iPhone/i.test(ua)) return "iPhone";
    if (/iPad/i.test(ua)) return "iPad";
    if (/Windows/i.test(ua)) return "Computador Windows";
    if (/Macintosh|Mac OS/i.test(ua)) return "Computador Mac";
    if (/Linux/i.test(ua)) return "Computador Linux";
    return "Aparelho do cliente";
  }

  function postLicense(path, body) {
    var controller = (typeof AbortController !== "undefined") ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 120000) : null;
    var opts = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    };
    if (controller) opts.signal = controller.signal;
    return fetch(licenseServer() + path, opts).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = JSON.parse(text); } catch (e) { /* resposta sem JSON */ }
        return { status: res.status, data: data };
      });
    }).then(function (result) {
      if (timer) clearTimeout(timer);
      return result;
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  function serverMessage(result, fallback) {
    if (result && result.data && typeof result.data.message === "string" && result.data.message) {
      return result.data.message;
    }
    if (result && result.status === 429) return "Muitas tentativas. Aguarde um minuto e tente de novo.";
    if (result && result.status >= 500) return "O servidor de licenças está indisponível agora. Tente de novo em alguns minutos.";
    return fallback;
  }

  function isDefinitiveLicenseError(result) {
    return result && (result.status === 400 || result.status === 401 || result.status === 403);
  }

  var license = null;       /* dados da licença devolvidos pelo servidor */
  var offlineUntil = null;  /* até quando pode usar sem internet */

  function saveSession(data) {
    var session = { token: data.token, offlineUntil: data.offlineUntil, license: data.license };
    storageSet(SESSION_KEY, JSON.stringify(session));
    license = session.license || null;
    offlineUntil = session.offlineUntil ? new Date(session.offlineUntil) : null;
  }
  function loadSession() {
    var raw = storageGet(SESSION_KEY);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }
  function clearSession() {
    storageRemove(SESSION_KEY);
    license = null;
    offlineUntil = null;
  }

  /* ---------------- armazenamento local (IndexedDB) ---------------- */
  var DB_NAME = "cofre-317";
  var STORE = "kv";
  var STATE_KEY = "state-v1";
  var idb = null;

  function openDb() {
    return new Promise(function (resolve) {
      if (!window.indexedDB) { resolve(null); return; }
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () { req.result.createObjectStore(STORE); };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { resolve(null); };
    });
  }

  function idbGet(key) {
    return new Promise(function (resolve) {
      if (!idb) { resolve(storageGet("cofre317-" + key)); return; }
      var req = idb.transaction(STORE, "readonly").objectStore(STORE).get(key);
      req.onsuccess = function () { resolve(req.result || null); };
      req.onerror = function () { resolve(null); };
    });
  }

  function idbSet(key, value) {
    return new Promise(function (resolve) {
      if (!idb) { storageSet("cofre317-" + key, value); resolve(); return; }
      var tx = idb.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { resolve(); };
    });
  }

  /* ---------------- estado ---------------- */
  var state = null;
  var currentView = "inicio";
  var tableFilter = { status: "todos", band: "todas", search: "" };
  var historyFilter = { month: "todos", place: "todos", account: "todas" };
  var deferredInstall = null;

  function todayISO() { return L.toISODate(new Date()); }
  function activeChallenge() {
    return state.challenges.filter(function (c) { return c.id === state.activeId; })[0] ||
      state.challenges[0];
  }
  function replaceChallenge(updated) {
    state.challenges = state.challenges.map(function (c) {
      return c.id === updated.id ? updated : c;
    });
  }
  function saveState() {
    return idbSet(STATE_KEY, JSON.stringify(state));
  }

  function $(id) { return document.getElementById(id); }
  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function pct(value) {
    return value.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
  }

  /* ---------------- ritmo de economia e contas ---------------- */
  var RHYTHM_INFO = {
    diario: { name: "Diário", period: "hoje", periodNoun: "dia", plural: "dias",
      saveLabel: "Guardar hoje", streakLabel: "sequência de dias com depósito" },
    semanal: { name: "Semanal", period: "esta semana", periodNoun: "semana", plural: "semanas",
      saveLabel: "Guardar esta semana", streakLabel: "sequência de semanas com depósito" },
    mensal: { name: "Mensal", period: "este mês", periodNoun: "mês", plural: "meses",
      saveLabel: "Guardar este mês", streakLabel: "sequência de meses com depósito" }
  };
  function rhythm() { return L.normalizeRhythm(state && state.settings.rhythm); }
  function rhythmInfo() { return RHYTHM_INFO[rhythm()]; }
  function accounts() { return state.accounts || []; }
  function accountById(id) {
    return accounts().filter(function (a) { return a.id === id; })[0] || null;
  }
  function accountLabel(account) {
    if (!account) return "";
    var label = account.name;
    if (account.bank) label += " · " + account.bank;
    if (account.lastDigits) label += " · final " + account.lastDigits;
    return label;
  }
  /* Nome da conta de um depósito: vínculo atual ou registro histórico. */
  function depositAccountName(dep) {
    var account = dep && dep.accountId ? accountById(dep.accountId) : null;
    if (account) return account.name;
    return (dep && dep.accountName) || "";
  }
  /* Opções do seletor de conta. selectedId null = sem conta;
     snapshotName preserva registro de conta excluída. */
  function accountOptions(selectedId, snapshotName) {
    var html = '<option value=""' + (!selectedId && !snapshotName ? " selected" : "") +
      ">Sem conta (só o lugar abaixo)</option>";
    if (!selectedId && snapshotName) {
      html += '<option value="__snapshot" selected>Registro anterior: ' + esc(snapshotName) + "</option>";
    }
    html += accounts().map(function (a) {
      return '<option value="' + esc(a.id) + '"' + (a.id === selectedId ? " selected" : "") + ">" +
        esc(accountLabel(a)) + (a.primary ? " (principal)" : "") + "</option>";
    }).join("");
    return html;
  }
  /* Lê o seletor de conta devolvendo {accountId, accountName}. */
  function readAccountSelection(selectEl, snapshotName) {
    var value = selectEl ? selectEl.value : "";
    if (value === "__snapshot") return { accountId: null, accountName: snapshotName || "" };
    var account = value ? accountById(value) : null;
    return account
      ? { accountId: account.id, accountName: account.name }
      : { accountId: null, accountName: "" };
  }
  function rhythmChipsHtml(idPrefix) {
    return '<div class="chip-row" role="group" aria-label="Ritmo de economia">' +
      L.RHYTHMS.map(function (r) {
        return '<button type="button" class="chip" data-rhythm="' + r + '" aria-pressed="' +
          (rhythm() === r) + '">' + RHYTHM_INFO[r].name + "</button>";
      }).join("") + "</div>";
  }
  function bindRhythmChips() {
    document.querySelectorAll("[data-rhythm]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (state.settings.rhythm === btn.dataset.rhythm) return;
        state.settings.rhythm = btn.dataset.rhythm;
        saveState();
        render();
        toast("Ritmo de economia: " + RHYTHM_INFO[btn.dataset.rhythm].name.toLowerCase() +
          ". Seus depósitos continuam os mesmos.");
      });
    });
  }

  var toastTimer = null;
  function toast(message, undoFn) {
    var el = $("toast");
    el.innerHTML = "";
    var span = document.createElement("span");
    span.textContent = message;
    el.appendChild(span);
    if (undoFn) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Desfazer";
      btn.addEventListener("click", function () {
        hideToast();
        undoFn();
      });
      el.appendChild(btn);
    }
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, undoFn ? 7000 : 3600);
  }
  function hideToast() { $("toast").hidden = true; }

  /* ---------------- modal ---------------- */
  var lastFocus = null;
  function openModal(title, bodyHtml) {
    lastFocus = document.activeElement;
    $("modal-title").textContent = title;
    $("modal-body").innerHTML = bodyHtml;
    $("modal-backdrop").hidden = false;
    var first = $("modal-body").querySelector("input, select, textarea, button");
    if (first) first.focus(); else $("modal-close").focus();
  }
  function closeModal() {
    $("modal-backdrop").hidden = true;
    $("modal-body").innerHTML = "";
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  $("modal-close").addEventListener("click", closeModal);
  $("modal-backdrop").addEventListener("click", function (e) {
    if (e.target === $("modal-backdrop")) closeModal();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !$("modal-backdrop").hidden) closeModal();
  });

  function confirmModal(title, message, confirmLabel, danger) {
    return new Promise(function (resolve) {
      openModal(title,
        "<p>" + esc(message) + "</p>" +
        '<div class="actions">' +
        '<button type="button" class="btn btn-ghost" id="confirm-no">Voltar</button>' +
        '<button type="button" class="btn ' + (danger ? "btn-danger" : "btn-primary") +
        '" id="confirm-yes">' + esc(confirmLabel) + "</button></div>");
      $("confirm-no").addEventListener("click", function () { closeModal(); resolve(false); });
      $("confirm-yes").addEventListener("click", function () { closeModal(); resolve(true); });
    });
  }

  /* ---------------- tema ---------------- */
  function applyTheme() {
    var pref = state ? state.settings.theme : "automatico";
    var dark = pref === "escuro" ||
      (pref === "automatico" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "escuro" : "claro");
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#101613" : "#0b5d3b");
  }
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);

  /* ---------------- navegação ---------------- */
  function showView(name) {
    currentView = name;
    ["inicio", "tabela", "historico", "ajustes"].forEach(function (v) {
      $("view-" + v).hidden = v !== name;
    });
    document.querySelectorAll("#bottom-nav button").forEach(function (btn) {
      btn.setAttribute("aria-selected", btn.dataset.view === name ? "true" : "false");
    });
    render();
    window.scrollTo(0, 0);
  }
  document.querySelectorAll("#bottom-nav button").forEach(function (btn) {
    btn.addEventListener("click", function () { showView(btn.dataset.view); });
  });

  function render() {
    if (!state) return;
    renderLicenseChip();
    if (currentView === "inicio") renderHome();
    else if (currentView === "tabela") renderTable();
    else if (currentView === "historico") renderHistory();
    else if (currentView === "ajustes") renderSettings();
    updateInstallButtons();
  }

  function renderLicenseChip() {
    var el = $("header-license");
    if (!license) { el.textContent = ""; return; }
    var expires = license.expiresAt ? new Date(license.expiresAt) : null;
    el.textContent = expires && !isNaN(expires)
      ? "Licença ativa até " + L.formatDateBR(L.toISODate(expires))
      : "Licença ativa";
  }

  /* ---------------- gráficos SVG próprios ---------------- */
  function cumulativeChart(challenge) {
    var series = L.cumulativeSeries(challenge);
    var stats = L.challengeStats(challenge);
    if (series.length < 2) {
      return '<p class="muted">Pinte alguns quadradinhos e o gráfico da sua evolução aparece aqui.</p>';
    }
    var w = 640, h = 220, pad = 34;
    var maxY = Math.max(stats.totalCents, series[series.length - 1].totalCents);
    var t0 = L.parseISODate(series[0].date).getTime();
    var t1 = Math.max(t0 + 86400000, L.parseISODate(series[series.length - 1].date).getTime());
    var points = series.map(function (p) {
      var x = pad + ((L.parseISODate(p.date).getTime() - t0) / (t1 - t0)) * (w - pad * 2);
      var y = h - pad - (p.totalCents / maxY) * (h - pad * 2);
      return x.toFixed(1) + "," + y.toFixed(1);
    }).join(" ");
    var last = series[series.length - 1];
    return '<svg class="chart" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="Gráfico de evolução acumulada: ' +
      esc(L.formatBRL(last.totalCents)) + ' guardados">' +
      '<line x1="' + pad + '" y1="' + (h - pad) + '" x2="' + (w - pad) + '" y2="' + (h - pad) + '" stroke="var(--border)"/>' +
      '<polyline fill="none" stroke="var(--green)" stroke-width="3" stroke-linejoin="round" points="' + points + '"/>' +
      '<text x="' + pad + '" y="18">' + esc(L.formatBRL(maxY)) + " (meta)</text>" +
      '<text x="' + pad + '" y="' + (h - 8) + '">' + esc(L.formatDateBR(series[0].date)) + "</text>" +
      '<text x="' + (w - pad) + '" y="' + (h - 8) + '" text-anchor="end">' + esc(L.formatDateBR(last.date)) + "</text>" +
      "</svg>";
  }

  function monthlyChart(challenge) {
    var months = L.monthlyTotals(challenge).slice(-12);
    if (!months.length) {
      return '<p class="muted">Nenhum depósito ainda neste desafio.</p>';
    }
    var w = 640, h = 220, pad = 34;
    var maxY = Math.max.apply(null, months.map(function (m) { return m.totalCents; }));
    var slot = (w - pad * 2) / months.length;
    var bars = months.map(function (m, i) {
      var barH = maxY > 0 ? (m.totalCents / maxY) * (h - pad * 2) : 0;
      var x = pad + i * slot + slot * 0.18;
      var y = h - pad - barH;
      var label = m.month.slice(5) + "/" + m.month.slice(2, 4);
      return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + (slot * 0.64).toFixed(1) +
        '" height="' + barH.toFixed(1) + '" rx="5" fill="var(--gold)"/>' +
        '<text x="' + (x + slot * 0.32).toFixed(1) + '" y="' + (h - 10) + '" text-anchor="middle">' + label + "</text>" +
        '<text x="' + (x + slot * 0.32).toFixed(1) + '" y="' + Math.max(12, y - 6).toFixed(1) +
        '" text-anchor="middle">' + esc(L.formatBRL(m.totalCents).replace("R$ ", "")) + "</text>";
    }).join("");
    return '<svg class="chart" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="Gráfico de depósitos por mês">' +
      '<line x1="' + pad + '" y1="' + (h - pad) + '" x2="' + (w - pad) + '" y2="' + (h - pad) + '" stroke="var(--border)"/>' +
      bars + "</svg>";
  }

  /* ---------------- tela Início ---------------- */
  function challengeOptions(selectedId) {
    return state.challenges.map(function (c) {
      var s = L.challengeStats(c);
      return '<option value="' + esc(c.id) + '"' + (c.id === selectedId ? " selected" : "") + ">" +
        esc(c.name) + (c.archived ? " (arquivado)" : "") + " — " + pct(s.percent) + "</option>";
    }).join("");
  }

  function renderHome() {
    var ch = activeChallenge();
    var stats = L.challengeStats(ch);
    var pace = L.paceNeeded(stats.remainingCents, ch.targetDate, todayISO());
    var proj = L.projection(ch, todayISO());
    var info = rhythmInfo();
    var period = L.periodStatus(ch, todayISO(), rhythm());
    var streak = L.streakPeriods(ch, todayISO(), rhythm());
    var rhythmProj = L.rhythmProjection(ch, todayISO(), rhythm());
    var perPeriodNeeded = L.depositsPerPeriodNeeded(ch, todayISO(), rhythm());
    var unlocked = L.unlockedAchievements(stats).map(function (a) { return a.id; });

    var periodHtml;
    if (stats.complete) {
      periodHtml = "<p><strong>Desafio completo!</strong> Você juntou " + esc(L.formatBRL(stats.totalCents)) + ".</p>";
    } else if (period.done) {
      periodHtml = "<p>✅ Você já guardou <strong>" + info.period + "</strong>: " +
        period.count + (period.count === 1 ? " depósito" : " depósitos") + " somando <strong>" +
        esc(L.formatBRL(period.totalCents)) + "</strong>. Próximo depósito previsto: <strong>" +
        esc(L.formatDateBR(period.nextDate)) + "</strong>.</p>";
    } else {
      periodHtml = "<p>Ainda falta guardar <strong>" + info.period + "</strong>" +
        (rhythm() === "diario" ? "" : " (até " + esc(L.formatDateBR(period.deadline)) + ")") +
        ". Um quadradinho já cumpre a meta do " + info.periodNoun + ".</p>";
    }

    var paceHtml;
    if (stats.complete) {
      paceHtml = "";
    } else if (!ch.targetDate) {
      paceHtml = '<p class="muted">Sem data alvo definida. Edite o desafio em Ajustes para ver quanto guardar por ' +
        info.periodNoun + ".</p>";
    } else if (pace.overdue) {
      paceHtml = "<p>A data alvo (" + esc(L.formatDateBR(ch.targetDate)) + ") já passou e faltam <strong>" +
        esc(L.formatBRL(stats.remainingCents)) + "</strong>. Que tal ajustar a data no desafio?</p>";
    } else {
      var perPeriodValue = rhythm() === "diario" ? pace.perDayCents
        : rhythm() === "semanal" ? pace.perWeekCents : pace.perMonthCents;
      paceHtml = "<p>Para terminar até <strong>" + esc(L.formatDateBR(ch.targetDate)) + "</strong> (" +
        pace.days + (pace.days === 1 ? " dia" : " dias") + "), no ritmo " + info.name.toLowerCase() +
        " são cerca de <strong>" + perPeriodNeeded.perPeriod +
        (perPeriodNeeded.perPeriod === 1 ? " depósito" : " depósitos") + " por " + info.periodNoun +
        "</strong>, somando em média <strong>" + esc(L.formatBRL(perPeriodValue)) + " por " +
        info.periodNoun + "</strong>.</p>" +
        '<div class="stat-grid">' +
        '<div class="stat"><b>' + esc(L.formatBRL(pace.perDayCents)) + "</b><span>por dia</span></div>" +
        '<div class="stat"><b>' + esc(L.formatBRL(pace.perWeekCents)) + "</b><span>por semana</span></div>" +
        '<div class="stat"><b>' + esc(L.formatBRL(pace.perMonthCents)) + "</b><span>por mês</span></div>" +
        '<div class="stat"><b>' + (streak > 0 ? streak + " " + (streak === 1 ? info.periodNoun : info.plural) : "—") +
        "</b><span>" + info.streakLabel + "</span></div></div>";
    }

    var rhythmProjHtml = "";
    if (!stats.complete) {
      rhythmProjHtml = "<p>Pelo ritmo escolhido (<strong>" + info.name.toLowerCase() +
        "</strong>, 1 quadradinho por " + info.periodNoun + "), faltam " + rhythmProj.pendingCount +
        " quadradinhos e a estimativa de terminar é <strong>" +
        esc(L.formatDateBR(rhythmProj.projectedDate)) + "</strong>.</p>";
      if (rhythmProj.suggestMultiplePerPeriod) {
        rhythmProjHtml += '<p class="muted">Um quadradinho por mês levaria uns ' +
          String(rhythmProj.yearsApprox).replace(".", ",") + " anos. Para encurtar, pinte mais de um " +
          "quadradinho por mês — o “Guardar este mês” monta a combinação pelo valor que você tem.</p>";
      }
    }

    var projHtml;
    if (stats.complete) {
      projHtml = "";
    } else if (proj.sufficient) {
      projHtml = "<p>Já pelo seu ritmo real dos últimos 30 dias (" + esc(L.formatBRL(proj.sum30Cents)) +
        " guardados), a previsão de terminar é <strong>" + esc(L.formatDateBR(proj.projectedDate)) +
        "</strong>, daqui a " + proj.daysLeft + (proj.daysLeft === 1 ? " dia" : " dias") + ".</p>";
    } else {
      projHtml = '<p class="muted">Ainda não há depósitos suficientes nos últimos 30 dias para prever ' +
        "pelo ritmo real. Continue guardando que essa previsão aparece aqui.</p>";
    }

    var achievementsHtml = L.ACHIEVEMENTS.map(function (a) {
      var has = unlocked.indexOf(a.id) !== -1;
      return '<span class="achievement' + (has ? "" : " locked") + '">' +
        (has ? "★ " : "☆ ") + esc(a.label) + "</span>";
    }).join(" ");

    $("view-inicio").innerHTML =
      '<div class="card challenge-picker"><div>' +
      '<label for="home-challenge">Desafio ativo</label>' +
      '<select id="home-challenge">' + challengeOptions(ch.id) + "</select></div>" +
      '<button type="button" class="btn btn-outline" id="home-new-challenge">Novo desafio</button></div>' +

      '<div class="card hero" style="background:linear-gradient(150deg,' + esc(ch.color || "#0b5d3b") + "," + esc(ch.color || "#0b5d3b") + ')">' +
      '<div class="challenge-name">' + esc(ch.name) + "</div>" +
      '<div class="hero-total">' + esc(L.formatBRL(stats.savedCents)) + "</div>" +
      '<div class="muted">de ' + esc(L.formatBRL(stats.totalCents)) + " · faltam " +
      esc(L.formatBRL(stats.remainingCents)) + "</div>" +
      '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' +
      Math.round(stats.percent) + '" aria-label="Progresso do desafio"><div style="width:' +
      Math.min(100, stats.percent).toFixed(1) + '%"></div></div>' +
      "<div><strong>" + pct(stats.percent) + "</strong> · " + stats.doneCount + " de " + ch.count +
      " quadradinhos pintados</div>" +
      '<div class="actions">' +
      '<button type="button" class="btn btn-gold" id="home-save-today">' + info.saveLabel + "</button>" +
      '<button type="button" class="btn btn-outline" id="home-go-table" style="border-color:#fff;color:#fff">Ver a tabela</button>' +
      '<button type="button" class="btn btn-outline" id="home-install" style="border-color:#fff;color:#fff" hidden>Instalar aplicativo</button>' +
      "</div></div>" +

      '<div class="card"><h2>Seu ritmo de economia</h2>' + rhythmChipsHtml() +
      periodHtml + paceHtml + rhythmProjHtml + projHtml + "</div>" +

      '<div class="card"><h2>Conquistas</h2><div class="chip-row">' + achievementsHtml + "</div>" +
      (stats.complete
        ? '<div class="actions"><button type="button" class="btn btn-primary" id="home-completion">Ver tela de conclusão</button></div>'
        : "") +
      "</div>" +

      '<div class="card"><h2>Evolução acumulada</h2>' + cumulativeChart(ch) + "</div>" +
      '<div class="card"><h2>Depósitos por mês</h2>' + monthlyChart(ch) + "</div>" +

      '<div class="card"><h2>Compartilhar e imprimir</h2>' +
      '<p class="muted">Mostre seu progresso para quem você quiser ou imprima a tabela para pintar no papel.</p>' +
      '<div class="actions">' +
      '<button type="button" class="btn btn-primary" id="home-share">Compartilhar progresso</button>' +
      '<button type="button" class="btn btn-outline" id="home-print">Imprimir tabela (A4)</button>' +
      "</div></div>";

    $("home-challenge").addEventListener("change", function (e) {
      state.activeId = e.target.value;
      saveState();
      render();
    });
    $("home-new-challenge").addEventListener("click", function () { openChallengeForm(null); });
    $("home-save-today").addEventListener("click", openSuggestion);
    bindRhythmChips();
    $("home-go-table").addEventListener("click", function () { showView("tabela"); });
    $("home-share").addEventListener("click", shareProgress);
    $("home-print").addEventListener("click", printTable);
    var completionBtn = $("home-completion");
    if (completionBtn) completionBtn.addEventListener("click", function () { showCompletion(ch); });
    var installBtn = $("home-install");
    installBtn.addEventListener("click", promptInstall);
    updateInstallButtons();
  }

  /* ---------------- tabela de quadradinhos ---------------- */
  function renderTable() {
    var ch = activeChallenge();
    var stats = L.challengeStats(ch);
    var values = L.challengeValues(ch);
    var bands = L.valueBands(ch);

    var visible = [];
    for (var i = 0; i < ch.count; i++) {
      var dep = ch.deposits[String(i)];
      if (tableFilter.status === "pendentes" && dep) continue;
      if (tableFilter.status === "concluidos" && !dep) continue;
      if (tableFilter.band !== "todas" && L.bandIndexFor(bands, values[i]) !== Number(tableFilter.band)) continue;
      if (!L.matchesValueSearch(values[i], tableFilter.search)) continue;
      visible.push(i);
    }

    var squaresHtml = visible.map(function (idx) {
      var dep = ch.deposits[String(idx)];
      var band = L.bandIndexFor(bands, values[idx]);
      var label = dep
        ? "Quadradinho " + (idx + 1) + ", " + L.formatBRL(values[idx]) + ", guardado em " + L.formatDateBR(dep.date)
        : "Quadradinho " + (idx + 1) + ", " + L.formatBRL(values[idx]) + ", pendente";
      return '<button type="button" class="square band-' + band + (dep ? " done" : "") +
        '" data-square="' + idx + '" aria-label="' + esc(label) + '">' +
        esc(L.formatBRL(values[idx]).replace("R$ ", "")) +
        "<small>" + (dep ? esc(L.formatDateBR(dep.date)) : "nº " + (idx + 1)) + "</small></button>";
    }).join("");

    var legendHtml = bands.map(function (b) {
      return "<span><i class=\"band-swatch band-" + b.index + '" style="background:' +
        ["#e3f2e9", "#cfe8d8", "#fdf6df", "#fbeecd", "#f7e3ae"][Math.min(b.index, 4)] + '"></i>' +
        esc(L.formatBRL(b.fromCents)) + " a " + esc(L.formatBRL(b.toCents)) + "</span>";
    }).join("");

    $("view-tabela").innerHTML =
      '<div class="card">' +
      "<h2>" + esc(ch.name) + "</h2>" +
      '<p class="muted">' + stats.doneCount + " de " + ch.count + " pintados · " +
      esc(L.formatBRL(stats.savedCents)) + " de " + esc(L.formatBRL(stats.totalCents)) +
      " (" + pct(stats.percent) + ")</p>" +
      '<div class="actions"><button type="button" class="btn btn-gold" id="table-save-today">' + rhythmInfo().saveLabel + "</button></div>" +

      '<div class="table-tools">' +
      '<div><label for="table-search">Buscar por valor</label>' +
      '<input id="table-search" type="text" inputmode="decimal" placeholder="Ex.: 12,50" value="' +
      esc(tableFilter.search) + '" /></div>' +
      '<div><label for="table-band">Faixa de valor</label><select id="table-band">' +
      '<option value="todas"' + (tableFilter.band === "todas" ? " selected" : "") + ">Todas as faixas</option>" +
      bands.map(function (b) {
        return '<option value="' + b.index + '"' +
          (tableFilter.band === String(b.index) ? " selected" : "") + ">" +
          esc(L.formatBRL(b.fromCents)) + " a " + esc(L.formatBRL(b.toCents)) + "</option>";
      }).join("") + "</select></div>" +
      '<div><label for="table-density">Tamanho</label><select id="table-density">' +
      '<option value="confortavel"' + (state.settings.density === "confortavel" ? " selected" : "") + ">Confortável</option>" +
      '<option value="compacta"' + (state.settings.density === "compacta" ? " selected" : "") + ">Compacto</option>" +
      "</select></div></div>" +

      '<div class="chip-row" role="group" aria-label="Filtrar quadradinhos">' +
      [["todos", "Todos"], ["pendentes", "Pendentes"], ["concluidos", "Concluídos"]].map(function (f) {
        return '<button type="button" class="chip" data-status-filter="' + f[0] + '" aria-pressed="' +
          (tableFilter.status === f[0]) + '">' + f[1] + "</button>";
      }).join("") +
      '<button type="button" class="chip" id="table-quick" aria-pressed="' + state.settings.quickMode + '">' +
      "Modo rápido " + (state.settings.quickMode ? "ligado" : "desligado") + "</button></div>" +

      '<div class="legend">' + legendHtml + "</div>" +
      '<p class="muted small" role="status">' + visible.length +
      (visible.length === 1 ? " quadradinho encontrado" : " quadradinhos encontrados") +
      (state.settings.quickMode
        ? " · Modo rápido: tocar pinta na hora (com desfazer)."
        : " · Toque em um quadradinho para guardar ou ver detalhes.") + "</p>" +

      (visible.length
        ? '<div class="squares density-' + state.settings.density + '">' + squaresHtml + "</div>"
        : '<div class="empty">Nenhum quadradinho com esses filtros.</div>') +
      "</div>";

    $("table-save-today").addEventListener("click", openSuggestion);
    $("table-search").addEventListener("input", function (e) {
      tableFilter.search = e.target.value;
      var pos = e.target.selectionStart;
      renderTable();
      var input = $("table-search");
      input.focus();
      try { input.setSelectionRange(pos, pos); } catch (err) { /* ok */ }
    });
    $("table-band").addEventListener("change", function (e) {
      tableFilter.band = e.target.value;
      renderTable();
    });
    $("table-density").addEventListener("change", function (e) {
      state.settings.density = e.target.value;
      saveState();
      renderTable();
    });
    document.querySelectorAll("[data-status-filter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        tableFilter.status = btn.dataset.statusFilter;
        renderTable();
      });
    });
    $("table-quick").addEventListener("click", function () {
      state.settings.quickMode = !state.settings.quickMode;
      saveState();
      renderTable();
      toast(state.settings.quickMode
        ? "Modo rápido ligado: tocar pinta na hora."
        : "Modo rápido desligado.");
    });
    document.querySelectorAll("[data-square]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        onSquareTap(Number(btn.dataset.square));
      });
    });
  }

  function onSquareTap(index) {
    var ch = activeChallenge();
    var dep = ch.deposits[String(index)];
    if (dep) { openDepositDetail(index); return; }
    if (state.settings.quickMode) {
      var before = JSON.parse(JSON.stringify(ch));
      var mainAccount = L.primaryAccount(accounts());
      var updated = L.applyDeposit(ch, index, {
        date: todayISO(), place: state.settings.lastPlace, note: "",
        accountId: mainAccount ? mainAccount.id : null,
        accountName: mainAccount ? mainAccount.name : ""
      });
      replaceChallenge(updated);
      saveState();
      render();
      var value = L.challengeValues(ch)[index];
      toast("Guardado: " + L.formatBRL(value) + " pintado.", function () {
        replaceChallenge(before);
        saveState();
        render();
      });
      checkAchievements(before, updated);
    } else {
      openDepositForm(index, null);
    }
  }

  function placeOptions(selected) {
    return L.PLACES.map(function (p) {
      return '<option value="' + esc(p) + '"' + (p === selected ? " selected" : "") + ">" + esc(p) + "</option>";
    }).join("");
  }

  /* Confirmar depósito em um quadradinho (ou editar um existente). */
  function openDepositForm(index, existing) {
    var ch = activeChallenge();
    var value = L.challengeValues(ch)[index];
    var mainAccount = L.primaryAccount(accounts());
    var selectedAccountId = existing ? (existing.accountId || null)
      : (mainAccount ? mainAccount.id : null);
    var snapshotName = existing && !existing.accountId ? (existing.accountName || "") : "";
    openModal(existing ? "Editar depósito" : "Guardar " + L.formatBRL(value),
      "<p>Quadradinho nº " + (index + 1) + " · <strong>" + esc(L.formatBRL(value)) + "</strong></p>" +
      '<label for="dep-date">Data</label>' +
      '<input id="dep-date" type="date" value="' + esc(existing ? existing.date : todayISO()) + '" />' +
      '<label for="dep-account">Conta onde guardou (opcional)</label>' +
      '<select id="dep-account">' + accountOptions(selectedAccountId, snapshotName) + "</select>" +
      (accounts().length ? "" :
        '<p class="muted small">Você ainda não cadastrou contas. Cadastre em Ajustes › Minhas contas ' +
        "para lembrar onde cada depósito ficou.</p>") +
      '<label for="dep-place">Onde você guardou? (tipo de lugar)</label>' +
      '<select id="dep-place">' + placeOptions(existing ? existing.place : state.settings.lastPlace) + "</select>" +
      '<label for="dep-note">Observação (opcional)</label>' +
      '<input id="dep-note" type="text" maxlength="200" placeholder="Ex.: sobrou do mercado" value="' +
      esc(existing ? existing.note : "") + '" />' +
      '<p class="field-error" id="dep-error" role="alert"></p>' +
      '<div class="actions">' +
      '<button type="button" class="btn btn-ghost" id="dep-cancel">Voltar</button>' +
      '<button type="button" class="btn btn-primary" id="dep-save">' +
      (existing ? "Salvar alterações" : "Pintar quadradinho") + "</button></div>");
    $("dep-cancel").addEventListener("click", closeModal);
    $("dep-save").addEventListener("click", function () {
      var date = $("dep-date").value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        $("dep-error").textContent = "Escolha a data do depósito.";
        return;
      }
      var before = JSON.parse(JSON.stringify(ch));
      var accountChoice = readAccountSelection($("dep-account"), snapshotName);
      var updated = L.applyDeposit(ch, index, {
        date: date, place: $("dep-place").value, note: $("dep-note").value.trim(),
        accountId: accountChoice.accountId, accountName: accountChoice.accountName
      });
      state.settings.lastPlace = $("dep-place").value;
      replaceChallenge(updated);
      saveState();
      closeModal();
      render();
      toast(existing ? "Depósito atualizado." : "Quadradinho pintado: " + L.formatBRL(value) + ".");
      if (!existing) checkAchievements(before, updated);
    });
  }

  function openDepositDetail(index) {
    var ch = activeChallenge();
    var dep = ch.deposits[String(index)];
    var value = L.challengeValues(ch)[index];
    openModal("Quadradinho nº " + (index + 1),
      '<p style="font-size:1.4rem;font-weight:800;color:var(--green)">' + esc(L.formatBRL(value)) + "</p>" +
      "<p>Guardado em <strong>" + esc(L.formatDateBR(dep.date)) + "</strong> · " + esc(dep.place) + "</p>" +
      (depositAccountName(dep)
        ? "<p>Conta: <strong>" + esc(depositAccountName(dep)) + "</strong></p>" : "") +
      (dep.note ? "<p>“" + esc(dep.note) + "”</p>" : "") +
      '<div class="actions">' +
      '<button type="button" class="btn btn-outline" id="detail-edit">Editar</button>' +
      '<button type="button" class="btn btn-danger" id="detail-remove">Desmarcar</button>' +
      "</div>");
    $("detail-edit").addEventListener("click", function () { openDepositForm(index, dep); });
    $("detail-remove").addEventListener("click", function () {
      confirmModal("Desmarcar quadradinho?",
        "O depósito de " + L.formatBRL(value) + " sai do histórico e o quadradinho volta a ficar pendente.",
        "Desmarcar", true).then(function (ok) {
        if (!ok) return;
        replaceChallenge(L.removeDeposit(activeChallenge(), index));
        saveState();
        render();
        toast("Quadradinho desmarcado.");
      });
    });
  }

  /* Conquistas novas: aviso discreto; conclusão abre a tela especial. */
  function checkAchievements(before, after) {
    var beforeIds = L.unlockedAchievements(L.challengeStats(before)).map(function (a) { return a.id; });
    var fresh = L.unlockedAchievements(L.challengeStats(after))
      .filter(function (a) { return beforeIds.indexOf(a.id) === -1; });
    if (!fresh.length) return;
    var seen = state.settings.seenAchievements[after.id] || [];
    fresh = fresh.filter(function (a) { return seen.indexOf(a.id) === -1; });
    if (!fresh.length) return;
    state.settings.seenAchievements[after.id] = seen.concat(fresh.map(function (a) { return a.id; }));
    saveState();
    if (fresh.some(function (a) { return a.id === "p100"; })) {
      showCompletion(after);
    } else {
      toast("Conquista: " + fresh[fresh.length - 1].label + " ★");
    }
  }

  function showCompletion(ch) {
    var stats = L.challengeStats(ch);
    var list = L.depositList(ch);
    var first = list.length ? list[list.length - 1].date : ch.startDate;
    var last = list.length ? list[0].date : todayISO();
    var days = Math.max(1, L.daysBetween(first, last) + 1);
    var perDay = Math.round(stats.totalCents / days);
    var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var dots = reduced ? "" : ["#0b5d3b", "#e9b93c", "#2e9e68", "#c9971c", "#0b5d3b", "#e9b93c"]
      .map(function (color, i) {
        return '<span class="confetti-dot" style="background:' + color +
          ";animation-delay:" + (i * 0.08) + 's"></span>';
      }).join("");
    openModal("Desafio completo!",
      '<div class="celebrate">' + dots +
      '<p class="big" aria-hidden="true">★</p>' +
      "<p>Você pintou todos os " + ch.count + " quadradinhos de <strong>" + esc(ch.name) + "</strong>.</p>" +
      '<p style="font-size:1.8rem;font-weight:800;color:var(--green)">' + esc(L.formatBRL(stats.totalCents)) + "</p>" +
      "<p>Em " + days + (days === 1 ? " dia" : " dias") + " · média de " +
      esc(L.formatBRL(perDay)) + " por dia.</p></div>" +
      '<div class="actions">' +
      '<button type="button" class="btn btn-gold" id="completion-share">Compartilhar</button>' +
      '<button type="button" class="btn btn-outline" id="completion-archive">Arquivar desafio</button>' +
      '<button type="button" class="btn btn-primary" id="completion-new">Começar outro</button>' +
      "</div>");
    $("completion-share").addEventListener("click", shareProgress);
    $("completion-archive").addEventListener("click", function () {
      var updated = JSON.parse(JSON.stringify(activeChallenge()));
      updated.archived = true;
      replaceChallenge(updated);
      saveState();
      closeModal();
      render();
      toast("Desafio arquivado. Ele continua em Ajustes.");
    });
    $("completion-new").addEventListener("click", function () { openChallengeForm(null); });
  }

  /* ---------------- Guardar hoje (sugestão inteligente) ---------------- */
  var STRATEGY_LABELS = {
    livre: "Livre (melhor aproveitamento)",
    menores: "Menores primeiro",
    maiores: "Maiores primeiro",
    equilibrada: "Equilibrada",
    aleatoria: "Aleatória (surpresa)"
  };

  function openSuggestion() {
    var ch = activeChallenge();
    if (L.challengeStats(ch).complete) { showCompletion(ch); return; }
    openModal(rhythmInfo().saveLabel,
      "<p>Quanto você tem disponível para guardar " + rhythmInfo().period + "? Eu sugiro quadradinhos " +
      "pendentes que somam o mais perto possível desse valor, sem passar dele.</p>" +
      '<label for="sug-amount">Valor disponível (R$)</label>' +
      '<input id="sug-amount" type="text" inputmode="decimal" placeholder="Ex.: 50,00" />' +
      '<label for="sug-strategy">Estratégia</label>' +
      '<select id="sug-strategy">' + L.STRATEGIES.map(function (s) {
        return '<option value="' + s + '">' + esc(STRATEGY_LABELS[s]) + "</option>";
      }).join("") + "</select>" +
      '<div id="sug-result" aria-live="polite"></div>' +
      '<div class="actions">' +
      '<button type="button" class="btn btn-ghost" id="sug-cancel">Voltar</button>' +
      '<button type="button" class="btn btn-outline" id="sug-calc">Sugerir</button>' +
      '<button type="button" class="btn btn-primary" id="sug-confirm" hidden>Pintar todos</button>' +
      "</div>");
    var current = null;
    function calculate() {
      var amount = L.parseMoneyToCents($("sug-amount").value);
      var box = $("sug-result");
      current = null;
      $("sug-confirm").hidden = true;
      if (amount === null || amount <= 0) {
        box.innerHTML = '<p class="field-error">Digite um valor válido, como 50,00.</p>';
        return;
      }
      var result = L.suggestSquares(L.pendingSquares(activeChallenge()), amount, $("sug-strategy").value);
      if (!result.items.length) {
        box.innerHTML = '<p class="field-error">Esse valor é menor que o menor quadradinho pendente (' +
          esc(L.formatBRL(result.smallestPendingCents)) + "). Guarde um pouquinho mais e volte aqui.</p>";
        return;
      }
      current = result;
      box.innerHTML =
        '<ul class="suggestion-list">' + result.items.map(function (item) {
          return "<li><span>Quadradinho nº " + (item.index + 1) + "</span><span>" +
            esc(L.formatBRL(item.valueCents)) + "</span></li>";
        }).join("") + "</ul>" +
        "<p>Total: <strong>" + esc(L.formatBRL(result.totalCents)) + "</strong>" +
        (result.exact ? " — soma exata, sem sobra!"
          : " · sobra " + esc(L.formatBRL(result.leftoverCents)) + " para a próxima.") + "</p>" +
        '<label for="sug-account">Conta onde guardou (opcional)</label>' +
        '<select id="sug-account">' +
        accountOptions(L.primaryAccount(accounts()) ? L.primaryAccount(accounts()).id : null, "") +
        "</select>" +
        '<label for="sug-place">Onde você guardou? (tipo de lugar)</label>' +
        '<select id="sug-place">' + placeOptions(state.settings.lastPlace) + "</select>";
      $("sug-confirm").hidden = false;
    }
    $("sug-cancel").addEventListener("click", closeModal);
    $("sug-calc").addEventListener("click", calculate);
    $("sug-amount").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); calculate(); }
    });
    $("sug-confirm").addEventListener("click", function () {
      if (!current) return;
      var before = JSON.parse(JSON.stringify(activeChallenge()));
      var updated = before;
      var place = $("sug-place") ? $("sug-place").value : state.settings.lastPlace;
      var accountChoice = readAccountSelection($("sug-account"), "");
      current.items.forEach(function (item) {
        updated = L.applyDeposit(updated, item.index, {
          date: todayISO(), place: place, note: "",
          accountId: accountChoice.accountId, accountName: accountChoice.accountName
        });
      });
      state.settings.lastPlace = place;
      replaceChallenge(updated);
      saveState();
      closeModal();
      render();
      toast(current.items.length + (current.items.length === 1 ? " quadradinho pintado: " : " quadradinhos pintados: ") +
        L.formatBRL(current.totalCents) + ".");
      checkAchievements(before, updated);
    });
    $("sug-amount").focus();
  }

  /* ---------------- histórico ---------------- */
  function renderHistory() {
    var all = [];
    state.challenges.forEach(function (ch) {
      L.depositList(ch).forEach(function (d) {
        all.push({ challenge: ch, deposit: d });
      });
    });
    all.sort(function (a, b) {
      if (a.deposit.date !== b.deposit.date) return a.deposit.date < b.deposit.date ? 1 : -1;
      return b.deposit.index - a.deposit.index;
    });
    var months = [];
    all.forEach(function (item) {
      var m = String(item.deposit.date || "").slice(0, 7);
      if (m && months.indexOf(m) === -1) months.push(m);
    });
    months.sort().reverse();

    var snapshotNames = [];
    all.forEach(function (item) {
      var d = item.deposit;
      if (!d.accountId && d.accountName && snapshotNames.indexOf(d.accountName) === -1) {
        snapshotNames.push(d.accountName);
      }
    });
    var filtered = all.filter(function (item) {
      if (historyFilter.month !== "todos" &&
          String(item.deposit.date || "").slice(0, 7) !== historyFilter.month) return false;
      if (historyFilter.place !== "todos" && item.deposit.place !== historyFilter.place) return false;
      if (historyFilter.account === "sem-conta" &&
          (item.deposit.accountId || item.deposit.accountName)) return false;
      if (historyFilter.account !== "todas" && historyFilter.account !== "sem-conta") {
        if (historyFilter.account.indexOf("nome:") === 0) {
          if (item.deposit.accountId ||
              item.deposit.accountName !== historyFilter.account.slice(5)) return false;
        } else if (item.deposit.accountId !== historyFilter.account) return false;
      }
      return true;
    });
    var periodTotal = filtered.reduce(function (acc, item) { return acc + item.deposit.valueCents; }, 0);

    $("view-historico").innerHTML =
      '<div class="card"><h2>Histórico de depósitos</h2>' +
      '<div class="table-tools">' +
      '<div><label for="hist-month">Mês</label><select id="hist-month">' +
      '<option value="todos"' + (historyFilter.month === "todos" ? " selected" : "") + ">Todos os meses</option>" +
      months.map(function (m) {
        return '<option value="' + m + '"' + (historyFilter.month === m ? " selected" : "") + ">" +
          m.slice(5) + "/" + m.slice(0, 4) + "</option>";
      }).join("") + "</select></div>" +
      '<div><label for="hist-place">Onde guardou</label><select id="hist-place">' +
      '<option value="todos"' + (historyFilter.place === "todos" ? " selected" : "") + ">Todos os lugares</option>" +
      L.PLACES.map(function (p) {
        return '<option value="' + esc(p) + '"' + (historyFilter.place === p ? " selected" : "") + ">" + esc(p) + "</option>";
      }).join("") + "</select></div>" +
      '<div><label for="hist-account">Conta</label><select id="hist-account">' +
      '<option value="todas"' + (historyFilter.account === "todas" ? " selected" : "") + ">Todas as contas</option>" +
      accounts().map(function (a) {
        return '<option value="' + esc(a.id) + '"' +
          (historyFilter.account === a.id ? " selected" : "") + ">" + esc(accountLabel(a)) + "</option>";
      }).join("") +
      snapshotNames.map(function (name) {
        var value = "nome:" + name;
        return '<option value="' + esc(value) + '"' +
          (historyFilter.account === value ? " selected" : "") + ">" + esc(name) + " (registro anterior)</option>";
      }).join("") +
      '<option value="sem-conta"' + (historyFilter.account === "sem-conta" ? " selected" : "") +
      ">Sem conta</option></select></div></div>" +
      '<p role="status"><strong>' + filtered.length + "</strong> " +
      (filtered.length === 1 ? "depósito" : "depósitos") + " · total do período: <strong>" +
      esc(L.formatBRL(periodTotal)) + "</strong></p>" +
      (filtered.length ? filtered.map(function (item, i) {
        var d = item.deposit;
        return '<button type="button" class="history-item" data-history="' + i + '">' +
          '<span class="value">' + esc(L.formatBRL(d.valueCents)) + "</span>" +
          '<span class="meta"><b>' + esc(item.challenge.name) + " · quadradinho nº " + (d.index + 1) + "</b>" +
          esc(L.formatDateBR(d.date)) + " · " + esc(d.place) +
          (depositAccountName(d) ? " · " + esc(depositAccountName(d)) : "") +
          (d.note ? " · “" + esc(d.note) + "”" : "") + "</span></button>";
      }).join("") : '<div class="empty">Nenhum depósito neste filtro ainda.<br>Toque em “' + rhythmInfo().saveLabel + '” no Início para começar.</div>') +
      "</div>";

    $("hist-month").addEventListener("change", function (e) {
      historyFilter.month = e.target.value;
      renderHistory();
    });
    $("hist-place").addEventListener("change", function (e) {
      historyFilter.place = e.target.value;
      renderHistory();
    });
    $("hist-account").addEventListener("change", function (e) {
      historyFilter.account = e.target.value;
      renderHistory();
    });
    document.querySelectorAll("[data-history]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var item = filtered[Number(btn.dataset.history)];
        state.activeId = item.challenge.id;
        saveState();
        openDepositDetail(item.deposit.index);
      });
    });
  }

  /* ---------------- desafios personalizados ---------------- */
  function openChallengeForm(existing) {
    var isNew = !existing;
    var ch = existing || {
      name: "", color: "#0b5d3b", firstCents: 100, stepCents: 100, count: 100,
      startDate: todayISO(), targetDate: L.addDaysISO(todayISO(), 365)
    };
    openModal(isNew ? "Novo desafio" : "Editar desafio",
      '<label for="ch-name">Nome do desafio</label>' +
      '<input id="ch-name" type="text" maxlength="80" placeholder="Ex.: Viagem dos sonhos" value="' + esc(ch.name) + '" />' +
      '<label for="ch-color">Cor</label>' +
      '<input id="ch-color" type="color" value="' + esc(ch.color || "#0b5d3b") + '" />' +
      (isNew
        ? '<label for="ch-first">Primeiro depósito (R$)</label>' +
          '<input id="ch-first" type="text" inputmode="decimal" value="1,00" />' +
          '<label for="ch-step">Aumento a cada quadradinho (R$)</label>' +
          '<input id="ch-step" type="text" inputmode="decimal" value="1,00" />' +
          '<label for="ch-count">Quantidade de quadradinhos</label>' +
          '<input id="ch-count" type="number" min="1" max="1000" step="1" value="100" />' +
          '<div id="ch-preview" class="card" style="box-shadow:none;margin-top:14px" aria-live="polite"></div>'
        : '<p class="muted small">Os valores dos quadradinhos não mudam depois de criado, para não bagunçar o que já foi pintado.</p>') +
      '<label for="ch-start">Data de início</label>' +
      '<input id="ch-start" type="date" value="' + esc(ch.startDate || todayISO()) + '" />' +
      '<label for="ch-target">Data alvo</label>' +
      '<input id="ch-target" type="date" value="' + esc(ch.targetDate || "") + '" />' +
      '<p class="field-error" id="ch-error" role="alert"></p>' +
      '<div class="actions">' +
      '<button type="button" class="btn btn-ghost" id="ch-cancel">Voltar</button>' +
      '<button type="button" class="btn btn-primary" id="ch-save">' +
      (isNew ? "Criar desafio" : "Salvar") + "</button></div>");

    function readNumbers() {
      return {
        first: L.parseMoneyToCents($("ch-first").value),
        step: L.parseMoneyToCents($("ch-step").value),
        count: Math.floor(Number($("ch-count").value))
      };
    }
    function updatePreview() {
      if (!isNew) return;
      var n = readNumbers();
      var box = $("ch-preview");
      if (n.first === null || n.first <= 0 || n.step === null || !(n.count >= 1 && n.count <= 1000)) {
        box.innerHTML = '<p class="muted">Preencha primeiro depósito, aumento e quantidade (1 a 1000) para ver a prévia.</p>';
        return;
      }
      var p = L.challengePreview(n.first, n.step, n.count);
      box.innerHTML = "<strong>Prévia:</strong> " + p.count + " quadradinhos, de " +
        esc(L.formatBRL(p.firstCents)) + " até " + esc(L.formatBRL(p.lastCents)) +
        " (média de " + esc(L.formatBRL(p.averageCents)) + ").<br>Total do desafio: <strong>" +
        esc(L.formatBRL(p.totalCents)) + "</strong>.";
    }
    if (isNew) {
      ["ch-first", "ch-step", "ch-count"].forEach(function (id) {
        $(id).addEventListener("input", updatePreview);
      });
      updatePreview();
    }
    $("ch-cancel").addEventListener("click", closeModal);
    $("ch-save").addEventListener("click", function () {
      var name = $("ch-name").value.trim();
      if (!name) { $("ch-error").textContent = "Dê um nome ao desafio."; return; }
      if (isNew) {
        var n = readNumbers();
        if (n.first === null || n.first <= 0 || n.step === null || !(n.count >= 1 && n.count <= 1000)) {
          $("ch-error").textContent = "Confira os valores: primeiro depósito maior que zero e quantidade entre 1 e 1000.";
          return;
        }
        var created = {
          id: "desafio-" + Date.now().toString(36),
          name: name, color: $("ch-color").value,
          firstCents: n.first, stepCents: n.step, count: n.count,
          startDate: $("ch-start").value || todayISO(),
          targetDate: $("ch-target").value || null,
          archived: false, createdAt: todayISO(), deposits: {}
        };
        state.challenges.push(created);
        state.activeId = created.id;
        saveState();
        closeModal();
        showView("inicio");
        toast("Desafio criado. Bora pintar o primeiro quadradinho!");
      } else {
        var updated = JSON.parse(JSON.stringify(existing));
        updated.name = name;
        updated.color = $("ch-color").value;
        updated.startDate = $("ch-start").value || updated.startDate;
        updated.targetDate = $("ch-target").value || null;
        replaceChallenge(updated);
        saveState();
        closeModal();
        render();
        toast("Desafio atualizado.");
      }
    });
  }

  function manageChallenge(action, id) {
    var ch = state.challenges.filter(function (c) { return c.id === id; })[0];
    if (!ch) return;
    if (action === "ativar") {
      state.activeId = id;
      saveState();
      showView("inicio");
    } else if (action === "editar") {
      openChallengeForm(ch);
    } else if (action === "arquivar" || action === "desarquivar") {
      var updated = JSON.parse(JSON.stringify(ch));
      updated.archived = action === "arquivar";
      replaceChallenge(updated);
      saveState();
      render();
      toast(updated.archived ? "Desafio arquivado." : "Desafio de volta à lista.");
    } else if (action === "reiniciar") {
      confirmModal("Reiniciar desafio?",
        "Todos os quadradinhos pintados de “" + ch.name + "” voltam a ficar pendentes e o histórico dele é apagado. Não tem desfazer.",
        "Reiniciar", true).then(function (ok) {
        if (!ok) return;
        var reset = JSON.parse(JSON.stringify(ch));
        reset.deposits = {};
        reset.startDate = todayISO();
        replaceChallenge(reset);
        if (state.settings.seenAchievements[id]) delete state.settings.seenAchievements[id];
        saveState();
        render();
        toast("Desafio reiniciado. Começo novinho!");
      });
    } else if (action === "excluir") {
      if (state.challenges.length <= 1) {
        toast("Você precisa de pelo menos um desafio. Crie outro antes de excluir este.");
        return;
      }
      confirmModal("Excluir desafio?",
        "“" + ch.name + "” e todo o histórico dele serão apagados deste aparelho. Não tem desfazer.",
        "Excluir", true).then(function (ok) {
        if (!ok) return;
        state.challenges = state.challenges.filter(function (c) { return c.id !== id; });
        if (state.activeId === id) state.activeId = state.challenges[0].id;
        saveState();
        render();
        toast("Desafio excluído.");
      });
    }
  }

  /* ---------------- compartilhar / imprimir ---------------- */
  function progressImageBlob() {
    return new Promise(function (resolve) {
      var ch = activeChallenge();
      var stats = L.challengeStats(ch);
      var values = L.challengeValues(ch);
      var canvas = document.createElement("canvas");
      canvas.width = 1080;
      canvas.height = 1350;
      var ctx = canvas.getContext("2d");
      ctx.fillStyle = "#07402a";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#e9b93c";
      ctx.font = "800 64px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Cofre 317", 540, 110);
      ctx.fillStyle = "#ffffff";
      ctx.font = "600 40px system-ui, sans-serif";
      ctx.fillText(ch.name.slice(0, 34), 540, 175);
      ctx.font = "800 92px system-ui, sans-serif";
      ctx.fillText(L.formatBRL(stats.savedCents), 540, 285);
      ctx.font = "500 38px system-ui, sans-serif";
      ctx.fillStyle = "#cfe8d8";
      ctx.fillText(pct(stats.percent) + " de " + L.formatBRL(stats.totalCents) +
        " · " + stats.doneCount + " de " + ch.count + " quadradinhos", 540, 345);
      /* grade de quadradinhos */
      var cols = 18;
      var rows = Math.ceil(ch.count / cols);
      var areaW = 940, areaH = 760;
      var cell = Math.min(areaW / cols, areaH / rows);
      var gridW = cell * cols;
      var x0 = (canvas.width - gridW) / 2;
      var y0 = 400;
      var bands = L.valueBands(ch);
      var bandColors = ["#2e9e68", "#12805a", "#0b5d3b", "#07402a", "#c9971c"];
      for (var i = 0; i < ch.count; i++) {
        var x = x0 + (i % cols) * cell;
        var y = y0 + Math.floor(i / cols) * cell;
        var done = !!ch.deposits[String(i)];
        ctx.fillStyle = done ? bandColors[Math.min(L.bandIndexFor(bands, values[i]), 4)]
          : "rgba(255,255,255,0.16)";
        var r = Math.max(3, cell * 0.18);
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x + 2, y + 2, cell - 4, cell - 4, r);
        else ctx.rect(x + 2, y + 2, cell - 4, cell - 4);
        ctx.fill();
      }
      ctx.fillStyle = "#cfe8d8";
      ctx.font = "500 34px system-ui, sans-serif";
      ctx.fillText("Um quadradinho de cada vez.", 540, 1260);
      canvas.toBlob(function (blob) { resolve(blob); }, "image/png");
    });
  }

  function shareProgress() {
    progressImageBlob().then(function (blob) {
      if (!blob) { toast("Não foi possível gerar a imagem agora."); return; }
      var ch = activeChallenge();
      var stats = L.challengeStats(ch);
      var text = "Já guardei " + L.formatBRL(stats.savedCents) + " no " + ch.name +
        " (" + pct(stats.percent) + ") com o Cofre 317. Um quadradinho de cada vez!";
      var file = null;
      try { file = new File([blob], "cofre-317-progresso.png", { type: "image/png" }); } catch (e) { file = null; }
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], text: text, title: "Cofre 317" })
          .catch(function () { /* pessoa cancelou */ });
      } else {
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = "cofre-317-progresso.png";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        toast("Imagem do progresso baixada.");
      }
    });
  }

  function printTable() {
    var ch = activeChallenge();
    var stats = L.challengeStats(ch);
    var values = L.challengeValues(ch);
    var cells = values.map(function (value, i) {
      var dep = ch.deposits[String(i)];
      return '<div class="print-cell' + (dep ? " done" : "") + '">' +
        esc(L.formatBRL(value)) + "<span>" +
        (dep ? "✓ " + esc(L.formatDateBR(dep.date)) : "nº " + (i + 1) + " · ___/___") +
        "</span></div>";
    }).join("");
    $("print-area").innerHTML =
      "<h1>Cofre 317 — " + esc(ch.name) + "</h1>" +
      "<p>" + stats.doneCount + " de " + ch.count + " quadradinhos · " +
      esc(L.formatBRL(stats.savedCents)) + " de " + esc(L.formatBRL(stats.totalCents)) +
      " (" + pct(stats.percent) + "). Marque no papel e pinte também no aplicativo.</p>" +
      '<div class="print-grid">' + cells + "</div>";
    window.print();
  }

  /* ---------------- ajustes ---------------- */
  function licenseInfoHtml() {
    if (!license) return "<p class=\"muted\">Licença não carregada.</p>";
    var expires = license.expiresAt ? new Date(license.expiresAt) : null;
    var rows = [];
    if (license.customerName) rows.push(["Cliente", license.customerName]);
    rows.push(["Situação", license.status === "active" ? "Ativa" : (license.status || "Ativa")]);
    if (expires && !isNaN(expires)) rows.push(["Válida até", L.formatDateBR(L.toISODate(expires))]);
    if (typeof license.deviceCount === "number" && typeof license.maxDevices === "number") {
      rows.push(["Aparelhos", license.deviceCount + " de " + license.maxDevices + " utilizados"]);
    }
    if (offlineUntil) rows.push(["Uso sem internet", "liberado até " + L.formatDateBR(L.toISODate(offlineUntil))]);
    return rows.map(function (r) {
      return '<div class="setting-row"><span class="muted">' + esc(r[0]) + "</span><strong>" + esc(r[1]) + "</strong></div>";
    }).join("");
  }

  function renderSettings() {
    var s = state.settings;
    var challengesHtml = state.challenges.map(function (c) {
      var stats = L.challengeStats(c);
      return '<div class="setting-row"><div class="grow"><strong>' + esc(c.name) + "</strong>" +
        (c.id === state.activeId ? ' <span class="achievement">ativo</span>' : "") +
        (c.archived ? ' <span class="achievement locked">arquivado</span>' : "") +
        '<div class="muted small">' + stats.doneCount + " de " + c.count + " · " +
        esc(L.formatBRL(stats.savedCents)) + " de " + esc(L.formatBRL(stats.totalCents)) + "</div></div></div>" +
        '<div class="chip-row" style="margin-bottom:12px">' +
        (c.id !== state.activeId
          ? '<button type="button" class="chip" data-manage="ativar" data-id="' + esc(c.id) + '">Usar este</button>' : "") +
        '<button type="button" class="chip" data-manage="editar" data-id="' + esc(c.id) + '">Editar</button>' +
        '<button type="button" class="chip" data-manage="' + (c.archived ? "desarquivar" : "arquivar") +
        '" data-id="' + esc(c.id) + '">' + (c.archived ? "Desarquivar" : "Arquivar") + "</button>" +
        '<button type="button" class="chip" data-manage="reiniciar" data-id="' + esc(c.id) + '">Reiniciar</button>' +
        '<button type="button" class="chip" data-manage="excluir" data-id="' + esc(c.id) + '">Excluir</button>' +
        "</div>";
    }).join("");

    var totals = L.accountTotals(state.challenges, accounts());
    var accountsHtml = accounts().length ? accounts().map(function (a) {
      var t = totals.byAccount[a.id] || { count: 0, totalCents: 0 };
      return '<div class="setting-row"><div class="grow"><strong>' + esc(a.name) + "</strong>" +
        (a.primary ? ' <span class="achievement">principal</span>' : "") +
        '<div class="muted small">' + esc(a.type) +
        (a.bank ? " · " + esc(a.bank) : "") +
        (a.lastDigits ? " · final " + esc(a.lastDigits) : "") +
        (a.note ? " · " + esc(a.note) : "") + "</div>" +
        '<div class="muted small">' + t.count + (t.count === 1 ? " depósito" : " depósitos") +
        " · " + esc(L.formatBRL(t.totalCents)) + " guardados nesta conta</div></div></div>" +
        '<div class="chip-row" style="margin-bottom:12px">' +
        (a.primary ? "" :
          '<button type="button" class="chip" data-account-primary="' + esc(a.id) + '">Tornar principal</button>') +
        '<button type="button" class="chip" data-account-edit="' + esc(a.id) + '">Editar</button>' +
        '<button type="button" class="chip" data-account-delete="' + esc(a.id) + '">Excluir</button>' +
        "</div>";
    }).join("") : '<p class="muted">Nenhuma conta cadastrada ainda. Cadastre onde você guarda ' +
      "(caixinha, poupança, CDB...) para lembrar em qual conta cada depósito ficou.</p>";

    $("view-ajustes").innerHTML =
      '<div class="card"><h2>Ritmo de economia</h2>' +
      '<p class="muted">Como você prefere guardar? O painel passa a acompanhar a meta ' +
      "e a sequência nesse ritmo. Trocar não apaga nem altera seus depósitos.</p>" +
      rhythmChipsHtml() + "</div>" +

      '<div class="card"><h2>Minhas contas</h2>' +
      '<p class="muted">Só um <strong>lembrete</strong> de onde o dinheiro está guardado: ' +
      "o Cofre 317 <strong>não acessa banco, não movimenta dinheiro</strong> e estes dados ficam " +
      "<strong>só neste aparelho</strong>. Nunca cadastre número completo da conta, senha ou chave Pix.</p>" +
      accountsHtml +
      '<div class="actions"><button type="button" class="btn btn-primary" id="set-new-account">Cadastrar conta</button></div></div>' +

      '<div class="card"><h2>Aparência</h2>' +
      '<div class="setting-row"><div class="grow"><strong>Tema</strong>' +
      '<div class="muted small">Claro, escuro ou seguindo o aparelho.</div></div>' +
      '<select id="set-theme" aria-label="Tema">' +
      [["automatico", "Automático"], ["claro", "Claro"], ["escuro", "Escuro"]].map(function (o) {
        return '<option value="' + o[0] + '"' + (s.theme === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
      }).join("") + "</select></div>" +
      '<div class="setting-row"><div class="grow"><strong>Modo rápido na tabela</strong>' +
      '<div class="muted small">Tocar pinta o quadradinho na hora, com botão de desfazer.</div></div>' +
      '<label class="switch"><input type="checkbox" id="set-quick"' + (s.quickMode ? " checked" : "") +
      ' aria-label="Modo rápido" /><i></i></label></div></div>' +

      '<div class="card"><h2>Lembrete</h2>' +
      '<div class="setting-row"><div class="grow"><strong>Lembrar de guardar</strong>' +
      '<div class="muted small">Aviso neste aparelho, no horário escolhido, se ainda não houver depósito ' +
      (rhythm() === "diario" ? "no dia" : rhythm() === "semanal" ? "na semana" : "no mês") + ". " +
      "É um lembrete local: ele aparece quando o aplicativo está aberto ou ao abrir depois do horário — " +
      "não é mensagem enviada por servidor.</div></div>" +
      '<label class="switch"><input type="checkbox" id="set-reminder"' + (s.reminderEnabled ? " checked" : "") +
      ' aria-label="Lembrete de guardar" /><i></i></label></div>' +
      '<div class="setting-row"><div class="grow"><strong>Horário</strong></div>' +
      '<input type="time" id="set-reminder-time" value="' + esc(s.reminderTime) + '" aria-label="Horário do lembrete" /></div>' +
      '<p class="field-status" id="reminder-status"></p></div>' +

      '<div class="card"><h2>Meus desafios</h2>' + challengesHtml +
      '<div class="actions"><button type="button" class="btn btn-primary" id="set-new-challenge">Novo desafio personalizado</button></div></div>' +

      '<div class="card"><h2>Backup dos seus dados</h2>' +
      '<p class="muted">Seus dados ficam <strong>só neste aparelho</strong> — nada é enviado para servidor. ' +
      "Exporte o backup de vez em quando e guarde o arquivo em lugar seguro: é ele que salva seu " +
      "progresso se trocar de celular. O dinheiro em si continua onde você guardou " +
      "(caixinha, CDB, poupança...); o Cofre 317 só controla os depósitos.</p>" +
      '<div class="actions">' +
      '<button type="button" class="btn btn-primary" id="set-export">Exportar backup</button>' +
      '<button type="button" class="btn btn-outline" id="set-import">Importar backup</button>' +
      '<input type="file" id="set-import-file" accept="application/json,.json" hidden />' +
      "</div></div>" +

      '<div class="card"><h2>Aplicativo</h2>' +
      '<div class="setting-row"><div class="grow"><strong>Instalar no aparelho</strong>' +
      '<div class="muted small">Vira um aplicativo na tela inicial, com ícone próprio e uso sem internet.</div></div>' +
      '<button type="button" class="btn btn-outline btn-small" id="set-install">Instalar</button></div>' +
      '<div class="setting-row"><span class="muted">Versão</span><strong>' + APP_VERSION + "</strong></div>" +
      "</div>" +

      '<div class="card"><h2>Licença</h2>' + licenseInfoHtml() +
      '<p class="muted small">Acesso por 36 meses em até 2 aparelhos (celular + computador) com o mesmo código COFR.</p>' +
      '<div class="actions"><button type="button" class="btn btn-ghost" id="set-signout">Sair neste aparelho</button></div></div>' +

      '<div class="card"><h2>Apagar tudo</h2>' +
      '<p class="muted">Apaga todos os desafios e depósitos deste aparelho. A licença continua válida. ' +
      "Exporte um backup antes, se quiser guardar o progresso.</p>" +
      '<div class="actions"><button type="button" class="btn btn-danger" id="set-wipe">Apagar todos os dados</button></div></div>';

    bindRhythmChips();
    $("set-new-account").addEventListener("click", function () { openAccountForm(null); });
    document.querySelectorAll("[data-account-primary]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.accounts = L.setPrimaryAccount(accounts(), btn.dataset.accountPrimary);
        saveState();
        render();
        toast("Conta principal atualizada. Ela já vem escolhida nos próximos depósitos.");
      });
    });
    document.querySelectorAll("[data-account-edit]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openAccountForm(accountById(btn.dataset.accountEdit));
      });
    });
    document.querySelectorAll("[data-account-delete]").forEach(function (btn) {
      btn.addEventListener("click", function () { deleteAccount(btn.dataset.accountDelete); });
    });
    $("set-theme").addEventListener("change", function (e) {
      state.settings.theme = e.target.value;
      saveState();
      applyTheme();
    });
    $("set-quick").addEventListener("change", function (e) {
      state.settings.quickMode = e.target.checked;
      saveState();
    });
    $("set-reminder").addEventListener("change", function (e) {
      toggleReminder(e.target.checked);
    });
    $("set-reminder-time").addEventListener("change", function (e) {
      state.settings.reminderTime = e.target.value || "19:00";
      saveState();
      toast("Horário do lembrete: " + state.settings.reminderTime + ".");
    });
    $("set-new-challenge").addEventListener("click", function () { openChallengeForm(null); });
    document.querySelectorAll("[data-manage]").forEach(function (btn) {
      btn.addEventListener("click", function () { manageChallenge(btn.dataset.manage, btn.dataset.id); });
    });
    $("set-export").addEventListener("click", exportBackup);
    $("set-import").addEventListener("click", function () { $("set-import-file").click(); });
    $("set-import-file").addEventListener("change", importBackup);
    $("set-install").addEventListener("click", promptInstall);
    $("set-signout").addEventListener("click", function () {
      confirmModal("Sair neste aparelho?",
        "Você precisará digitar o código COFR de novo para entrar. Seus dados continuam guardados neste aparelho.",
        "Sair", false).then(function (ok) {
        if (ok) signOut("Você saiu neste aparelho. A licença continua válida.");
      });
    });
    $("set-wipe").addEventListener("click", wipeAllData);
    updateInstallButtons();
  }

  function openAccountForm(existing) {
    var a = existing || { name: "", bank: "", type: "Caixinha", lastDigits: "", note: "", primary: false };
    openModal(existing ? "Editar conta" : "Cadastrar conta",
      '<p class="muted small">É só um lembrete de onde o dinheiro está guardado. O Cofre 317 não acessa ' +
      "banco nem movimenta dinheiro, e os dados ficam só neste aparelho.</p>" +
      '<label for="acc-name">Apelido da conta</label>' +
      '<input id="acc-name" type="text" maxlength="80" placeholder="Ex.: Caixinha do Nubank" value="' + esc(a.name) + '" />' +
      '<label for="acc-bank">Banco ou instituição (opcional)</label>' +
      '<input id="acc-bank" type="text" maxlength="60" placeholder="Ex.: Nubank" value="' + esc(a.bank) + '" />' +
      '<label for="acc-type">Tipo</label>' +
      '<select id="acc-type">' + L.ACCOUNT_TYPES.map(function (t) {
        return '<option value="' + esc(t) + '"' + (t === a.type ? " selected" : "") + ">" + esc(t) + "</option>";
      }).join("") + "</select>" +
      '<label for="acc-digits">Últimos 4 dígitos (opcional, só para reconhecer)</label>' +
      '<input id="acc-digits" type="text" inputmode="numeric" maxlength="4" placeholder="Ex.: 1234" value="' + esc(a.lastDigits) + '" />' +
      '<p class="muted small">Nunca cadastre o número completo da conta, senha ou chave Pix.</p>' +
      '<label for="acc-note">Observação curta (opcional)</label>' +
      '<input id="acc-note" type="text" maxlength="120" placeholder="Ex.: reserva da viagem" value="' + esc(a.note) + '" />' +
      '<div class="setting-row"><div class="grow"><strong>Conta principal</strong>' +
      '<div class="muted small">Já vem escolhida ao guardar um quadradinho.</div></div>' +
      '<label class="switch"><input type="checkbox" id="acc-primary"' + (a.primary ? " checked" : "") +
      ' aria-label="Conta principal" /><i></i></label></div>' +
      '<p class="field-error" id="acc-error" role="alert"></p>' +
      '<div class="actions">' +
      '<button type="button" class="btn btn-ghost" id="acc-cancel">Voltar</button>' +
      '<button type="button" class="btn btn-primary" id="acc-save">' +
      (existing ? "Salvar alterações" : "Cadastrar") + "</button></div>");
    $("acc-cancel").addEventListener("click", closeModal);
    $("acc-save").addEventListener("click", function () {
      var input = {
        name: $("acc-name").value,
        bank: $("acc-bank").value,
        type: $("acc-type").value,
        lastDigits: $("acc-digits").value,
        note: $("acc-note").value,
        primary: $("acc-primary").checked
      };
      var result = existing
        ? L.updateAccount(accounts(), existing.id, input)
        : L.addAccount(accounts(), input, "conta-" + Date.now().toString(36));
      if (!result.ok) { $("acc-error").textContent = result.error; return; }
      state.accounts = result.accounts;
      saveState();
      closeModal();
      render();
      toast(existing ? "Conta atualizada." : "Conta cadastrada. Ela já aparece ao guardar um quadradinho.");
    });
  }

  function deleteAccount(id) {
    var account = accountById(id);
    if (!account) return;
    var totals = L.accountTotals(state.challenges, accounts());
    var t = totals.byAccount[id] || { count: 0, totalCents: 0 };
    confirmModal("Excluir conta?",
      "“" + account.name + "” sai da lista de contas. Os " + t.count +
      (t.count === 1 ? " depósito vinculado" : " depósitos vinculados") +
      " NÃO são apagados: eles mantêm o nome da conta no histórico, como registro.",
      "Excluir conta", true).then(function (ok) {
      if (!ok) return;
      var result = L.removeAccount(accounts(), state.challenges, id);
      state.accounts = result.accounts;
      state.challenges = result.challenges;
      if (historyFilter.account === id) historyFilter.account = "todas";
      saveState();
      render();
      toast("Conta excluída. O histórico dos depósitos foi mantido.");
    });
  }

  function exportBackup() {
    var json = L.serializeBackup(state, new Date().toISOString());
    var blob = new Blob([json], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "cofre-317-backup-" + todayISO() + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    toast("Backup exportado. Guarde o arquivo em lugar seguro.");
  }

  function importBackup(e) {
    var file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    var readText = file.text ? file.text() : new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || "")); };
      reader.onerror = reject;
      reader.readAsText(file);
    });
    readText.then(function (text) {
      var parsed;
      try {
        parsed = L.parseBackup(text);
      } catch (err) {
        toast(err.message);
        return;
      }
      var count = parsed.state.challenges.length;
      confirmModal("Importar backup?",
        "O backup tem " + count + (count === 1 ? " desafio" : " desafios") +
        " e vai substituir todos os dados atuais deste aparelho. Não tem desfazer.",
        "Substituir dados", true).then(function (ok) {
        if (!ok) return;
        state = parsed.state;
        saveState();
        applyTheme();
        render();
        toast("Backup importado. Bom te ver de volta!");
      });
    }).catch(function () {
      toast("Não foi possível ler esse arquivo.");
    });
  }

  function wipeAllData() {
    openModal("Apagar todos os dados?",
      "<p>Isso apaga <strong>todos os desafios e depósitos</strong> deste aparelho, sem desfazer. " +
      "Para confirmar, digite <strong>APAGAR</strong> abaixo.</p>" +
      '<label for="wipe-confirm">Digite APAGAR</label>' +
      '<input id="wipe-confirm" type="text" autocomplete="off" autocapitalize="characters" />' +
      '<div class="actions">' +
      '<button type="button" class="btn btn-ghost" id="wipe-cancel">Voltar</button>' +
      '<button type="button" class="btn btn-danger" id="wipe-go" disabled>Apagar tudo</button></div>');
    $("wipe-confirm").addEventListener("input", function (e) {
      $("wipe-go").disabled = e.target.value.trim().toUpperCase() !== "APAGAR";
    });
    $("wipe-cancel").addEventListener("click", closeModal);
    $("wipe-go").addEventListener("click", function () {
      state = L.initialState(todayISO());
      saveState();
      closeModal();
      applyTheme();
      showView("inicio");
      toast("Dados apagados. Um desafio novinho te espera.");
    });
  }

  /* ---------------- lembrete local ---------------- */
  function toggleReminder(enabled) {
    var status = $("reminder-status");
    if (!enabled) {
      state.settings.reminderEnabled = false;
      saveState();
      if (status) status.textContent = "Lembrete desligado.";
      return;
    }
    if (!("Notification" in window)) {
      state.settings.reminderEnabled = false;
      saveState();
      renderSettings();
      toast("Este navegador não suporta notificações. O lembrete não foi ligado.");
      return;
    }
    /* Permissão só é pedida agora, ao ativar. */
    Notification.requestPermission().then(function (permission) {
      if (permission === "granted") {
        state.settings.reminderEnabled = true;
        saveState();
        if (status) status.textContent = "Lembrete ligado para as " + state.settings.reminderTime + ".";
        toast("Lembrete ligado.");
      } else {
        state.settings.reminderEnabled = false;
        saveState();
        renderSettings();
        toast("Sem permissão de notificação, o lembrete ficou desligado.");
      }
    });
  }

  function maybeRemind() {
    if (!state || !state.settings.reminderEnabled) return;
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    var now = new Date();
    var hhmm = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
    if (hhmm < state.settings.reminderTime) return;
    var periodKey = rhythm() + ":" + L.periodStartISO(todayISO(), rhythm());
    if (state.settings.lastRemindedPeriod === periodKey) return;
    var ch = activeChallenge();
    var depositedInPeriod = L.periodStatus(ch, todayISO(), rhythm()).done;
    state.settings.lastRemindedPeriod = periodKey;
    state.settings.lastRemindedDate = todayISO();
    saveState();
    if (depositedInPeriod || L.challengeStats(ch).complete) return;
    var stats = L.challengeStats(ch);
    var body = "Faltam " + L.formatBRL(stats.remainingCents) + " no " + ch.name +
      ". Que tal pintar um quadradinho " + rhythmInfo().period + "?";
    if (navigator.serviceWorker && navigator.serviceWorker.ready) {
      navigator.serviceWorker.ready.then(function (reg) {
        reg.showNotification("Cofre 317", { body: body, icon: "icon.svg", tag: "cofre317-lembrete" });
      }).catch(function () { new Notification("Cofre 317", { body: body }); });
    } else {
      new Notification("Cofre 317", { body: body });
    }
  }
  setInterval(maybeRemind, 60000);

  /* ---------------- instalação (PWA) ---------------- */
  function isStandalone() {
    return window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
  }
  function isIOS() {
    return /iPhone|iPad|iPod/i.test(navigator.userAgent || "") ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferredInstall = e;
    updateInstallButtons();
  });
  window.addEventListener("appinstalled", function () {
    deferredInstall = null;
    updateInstallButtons();
    toast("Cofre 317 instalado. Bom desafio!");
  });
  function updateInstallButtons() {
    var show = !isStandalone() && (!!deferredInstall || isIOS());
    ["install-btn-header", "home-install"].forEach(function (id) {
      var btn = $(id);
      if (btn) btn.hidden = !show;
    });
    var settingsBtn = $("set-install");
    if (settingsBtn) {
      settingsBtn.disabled = isStandalone();
      settingsBtn.textContent = isStandalone() ? "Já instalado" : "Instalar";
    }
  }
  function promptInstall() {
    if (deferredInstall) {
      deferredInstall.prompt();
      deferredInstall.userChoice.then(function () { deferredInstall = null; updateInstallButtons(); });
      return;
    }
    if (isIOS()) {
      openModal("Instalar no iPhone/iPad",
        "<p>No Safari, toque no botão <strong>Compartilhar</strong> (o quadrado com a seta para cima) " +
        "e depois em <strong>“Adicionar à Tela de Início”</strong>. O Cofre 317 vira um aplicativo " +
        "com ícone próprio e funciona sem internet.</p>" +
        '<div class="actions"><button type="button" class="btn btn-primary" id="ios-install-ok">Entendi</button></div>');
      $("ios-install-ok").addEventListener("click", closeModal);
      return;
    }
    openModal("Instalar aplicativo",
      "<p>Abra o menu do navegador (⋮ ou ⋯) e escolha <strong>“Instalar aplicativo”</strong> ou " +
      "<strong>“Adicionar à tela inicial”</strong>. Se a opção não aparecer, continue usando pelo " +
      "navegador mesmo — funciona igual e sem internet depois da primeira visita.</p>" +
      '<div class="actions"><button type="button" class="btn btn-primary" id="install-ok">Entendi</button></div>');
    $("install-ok").addEventListener("click", closeModal);
  }
  $("install-btn-header").addEventListener("click", promptInstall);

  /* ---------------- offline / nova versão ---------------- */
  function updateOfflineBar() { $("offline-bar").hidden = navigator.onLine !== false; }
  window.addEventListener("online", updateOfflineBar);
  window.addEventListener("offline", updateOfflineBar);

  var waitingWorker = null;
  var reloadingForUpdate = false;
  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("sw.js").then(function (reg) {
      function track(worker) {
        if (!worker) return;
        worker.addEventListener("statechange", function () {
          if (worker.state === "installed" && navigator.serviceWorker.controller) {
            waitingWorker = worker;
            $("update-bar").hidden = false;
          }
        });
      }
      if (reg.waiting && navigator.serviceWorker.controller) {
        waitingWorker = reg.waiting;
        $("update-bar").hidden = false;
      }
      reg.addEventListener("updatefound", function () { track(reg.installing); });
    }).catch(function () { /* sem service worker, o app ainda funciona online */ });
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (reloadingForUpdate) return;
      reloadingForUpdate = true;
      window.location.reload(); /* dados ficam no IndexedDB, nada se perde */
    });
  }
  $("update-btn").addEventListener("click", function () {
    if (waitingWorker) waitingWorker.postMessage({ type: "SKIP_WAITING" });
    $("update-bar").hidden = true;
  });

  /* ---------------- ativação / sessão ---------------- */
  var codeInput = $("code-input");
  codeInput.addEventListener("input", function () {
    var raw = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
    var parts = [];
    for (var i = 0; i < raw.length; i += 4) parts.push(raw.slice(i, i + 4));
    codeInput.value = parts.join("-");
    codeInput.classList.remove("err");
    $("code-error").textContent = "";
  });

  var activating = false;
  function setActivating(busy, statusMsg) {
    activating = busy;
    $("activate-btn").disabled = busy;
    codeInput.disabled = busy;
    $("activate-btn-text").textContent = busy ? "Conectando ao servidor..." : "Ativar e começar";
    var st = $("activate-status");
    if (busy && statusMsg) { st.textContent = statusMsg; st.hidden = false; }
    else { st.textContent = ""; st.hidden = true; }
  }
  function showCodeError(msg) {
    codeInput.classList.remove("err");
    void codeInput.offsetWidth;
    codeInput.classList.add("err");
    $("code-error").textContent = msg;
  }

  function enterApp() {
    $("lock-screen").hidden = true;
    $("app").hidden = false;
    render();
    maybeRemind();
  }
  function signOut(msg, errorMsg) {
    clearSession();
    $("app").hidden = true;
    $("lock-screen").hidden = false;
    codeInput.value = "";
    codeInput.classList.remove("err");
    $("code-error").textContent = errorMsg || "";
    setActivating(false);
    window.scrollTo(0, 0);
    if (msg) toast(msg);
  }

  function tryActivate(rawCode) {
    if (activating) return;
    var clean = (rawCode || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (clean.length < 16 || clean.indexOf("COFR") !== 0) {
      showCodeError("Código incompleto — o formato é COFR-XXXX-XXXX-XXXX.");
      codeInput.focus();
      return;
    }
    if (navigator.onLine === false) {
      showCodeError("Sem internet neste aparelho. A primeira ativação precisa de conexão uma vez: conecte-se e tente de novo.");
      return;
    }
    $("code-error").textContent = "";
    codeInput.classList.remove("err");
    setActivating(true, "Conectando ao servidor de licenças... A primeira conexão pode demorar até cerca de 1 minuto enquanto o servidor acorda. Não feche esta tela.");
    var parts = [];
    for (var i = 0; i < clean.length; i += 4) parts.push(clean.slice(i, i + 4));
    postLicense("/v1/licenses/activate", {
      code: parts.join("-"),
      product: PRODUCT,
      deviceId: getDeviceId(),
      deviceName: deviceName()
    }).then(function (result) {
      setActivating(false);
      var data = result.data;
      if (result.status === 200 && data && data.ok && data.token && data.license) {
        codeInput.value = "";
        saveSession(data);
        enterApp();
        toast("Licença ativada. Bem-vindo ao Cofre 317!");
      } else {
        showCodeError(serverMessage(result, "Não foi possível ativar. Confira o código e tente de novo."));
        codeInput.focus();
      }
    }, function () {
      setActivating(false);
      showCodeError(navigator.onLine === false
        ? "Sem internet neste aparelho. A primeira ativação precisa de conexão uma vez: conecte-se e tente de novo."
        : "Não foi possível conectar ao servidor de licenças. Verifique sua internet e tente de novo — a primeira ativação precisa de conexão uma vez.");
      codeInput.focus();
    });
  }
  $("activate-form").addEventListener("submit", function (e) {
    e.preventDefault();
    tryActivate(codeInput.value);
  });

  function validateInBackground(token) {
    if (navigator.onLine === false) return;
    postLicense("/v1/licenses/validate", { token: token, product: PRODUCT, deviceId: getDeviceId() })
      .then(function (result) {
        var current = loadSession();
        if (!current || current.token !== token) return; /* saiu ou trocou de sessão */
        var data = result.data;
        if (result.status === 200 && data && data.ok && data.token && data.license) {
          saveSession(data);
          renderLicenseChip();
        } else if (isDefinitiveLicenseError(result)) {
          signOut(null, serverMessage(result, "Sua licença não está mais válida neste aparelho. Ative novamente com o código."));
        }
        /* 409/429/5xx: mantém a sessão; tenta de novo na próxima abertura */
      }, function () { /* sem rede: vale o prazo offline já autorizado */ });
  }

  function restoreSession() {
    var session = loadSession();
    if (!session) return;
    if (!session.token || !session.license) { clearSession(); return; }
    var now = new Date();
    var offline = session.offlineUntil ? new Date(session.offlineUntil) : null;
    var expiresAt = session.license.expiresAt ? new Date(session.license.expiresAt) : null;
    if (offline && offline > now && (!expiresAt || expiresAt > now)) {
      license = session.license;
      offlineUntil = offline;
      enterApp();
      validateInBackground(session.token);
      return;
    }
    /* Autorização offline vencida: revalida online antes de liberar. */
    if (navigator.onLine === false) {
      showCodeError("Sua autorização para uso sem internet venceu. Conecte-se à internet uma vez para revalidar a licença e entrar.");
      return;
    }
    setActivating(true, "Conectando ao servidor de licenças para revalidar sua licença... Pode demorar até cerca de 1 minuto enquanto o servidor acorda.");
    postLicense("/v1/licenses/validate", { token: session.token, product: PRODUCT, deviceId: getDeviceId() })
      .then(function (result) {
        setActivating(false);
        var data = result.data;
        if (result.status === 200 && data && data.ok && data.token && data.license) {
          saveSession(data);
          enterApp();
          toast("Licença revalidada. Bem-vindo de volta.");
        } else if (isDefinitiveLicenseError(result)) {
          clearSession();
          showCodeError(serverMessage(result, "Sua licença não está mais válida neste aparelho. Ative novamente com o código."));
        } else {
          showCodeError(serverMessage(result, "Não foi possível revalidar agora. Tente de novo em alguns minutos."));
        }
      }, function () {
        setActivating(false);
        showCodeError("Não foi possível conectar ao servidor de licenças. Conecte-se à internet uma vez para revalidar a licença e entrar.");
      });
  }

  /* ---------------- início ---------------- */
  function init() {
    updateOfflineBar();
    registerServiceWorker();
    openDb().then(function (db) {
      idb = db;
      return idbGet(STATE_KEY);
    }).then(function (raw) {
      if (raw) {
        try {
          var parsed = JSON.parse(raw);
          /* reaproveita a validação do backup para nunca abrir com dado quebrado */
          state = L.parseBackup(L.serializeBackup(parsed)).state;
        } catch (e) {
          state = L.initialState(todayISO());
        }
      } else {
        state = L.initialState(todayISO());
        saveState();
      }
      applyTheme();
      restoreSession();
    });
  }
  init();
})();
