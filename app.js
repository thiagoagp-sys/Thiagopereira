/* ============================================================
   Evolução — Acompanhamento de treinos (PWA)
   Armazenamento 100% local (localStorage). Sem servidor, sem contas.
   ============================================================ */

(function () {
  "use strict";

  /* ---------------- Storage helpers ---------------- */
  const STORAGE_KEYS = {
    workouts: "ft_workouts",
    exercises: "ft_exercises",
    measurements: "ft_measurements",
    settings: "ft_settings",
    equipment: "ft_equipment",
    templates: "ft_templates",
    sync: "ft_sync",
  };

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      console.error("Erro ao ler", key, e);
      return fallback;
    }
  }
  function saveJSON(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function todayISO() {
    const d = new Date();
    const off = d.getTimezoneOffset();
    const local = new Date(d.getTime() - off * 60000);
    return local.toISOString().slice(0, 10);
  }
  function fmtDateShort(iso) {
    const [y, m, d] = iso.split("-");
    return `${d}/${m}`;
  }
  function fmtDateFull(iso) {
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
  }

  /* ---------------- Default exercise library ---------------- */
  const DEFAULT_EXERCISES = [
    { name: "Supino reto (barra)", group: "Peito", equipment: ["Barra reta", "Banco"] },
    { name: "Supino inclinado (halteres)", group: "Peito", equipment: ["Halteres", "Banco"] },
    { name: "Crucifixo", group: "Peito", equipment: ["Halteres", "Banco"] },
    { name: "Crossover", group: "Peito", equipment: ["Cabo cross-over"] },
    { name: "Flexão de braço", group: "Peito", equipment: [] },
    { name: "Puxada frente (pulley)", group: "Costas", equipment: ["Puxador alto (pulley)"] },
    { name: "Remada baixa", group: "Costas", equipment: ["Remada baixa (máquina)"] },
    { name: "Remada curvada", group: "Costas", equipment: ["Barra reta"] },
    { name: "Barra fixa", group: "Costas", equipment: ["Barra fixa"] },
    { name: "Levantamento terra", group: "Costas", equipment: ["Barra reta", "Anilhas"] },
    { name: "Agachamento livre", group: "Pernas", equipment: ["Barra reta", "Anilhas"] },
    { name: "Agachamento livre (peso corporal)", group: "Pernas", equipment: [] },
    { name: "Leg press", group: "Pernas", equipment: ["Leg press"] },
    { name: "Cadeira extensora", group: "Pernas", equipment: ["Cadeira extensora"] },
    { name: "Mesa flexora", group: "Pernas", equipment: ["Mesa flexora"] },
    { name: "Afundo / Passada", group: "Pernas", equipment: [] },
    { name: "Panturrilha em pé", group: "Pernas", equipment: ["Halteres"] },
    { name: "Desenvolvimento (ombro)", group: "Ombros", equipment: ["Halteres"] },
    { name: "Elevação lateral", group: "Ombros", equipment: ["Halteres"] },
    { name: "Elevação frontal", group: "Ombros", equipment: ["Halteres"] },
    { name: "Encolhimento (trapézio)", group: "Ombros", equipment: ["Halteres"] },
    { name: "Rosca direta", group: "Bíceps", equipment: ["Barra reta"] },
    { name: "Rosca alternada", group: "Bíceps", equipment: ["Halteres"] },
    { name: "Rosca martelo", group: "Bíceps", equipment: ["Halteres"] },
    { name: "Tríceps pulley", group: "Tríceps", equipment: ["Puxador alto (pulley)"] },
    { name: "Tríceps testa", group: "Tríceps", equipment: ["Barra reta"] },
    { name: "Mergulho (paralelas)", group: "Tríceps", equipment: ["Paralelas"] },
    { name: "Abdominal supra", group: "Abdômen", equipment: [] },
    { name: "Prancha", group: "Abdômen", equipment: [] },
    { name: "Elevação de pernas", group: "Abdômen", equipment: [] },
  ];

  const DEFAULT_EQUIPMENT = [
    "Peso corporal", "Barra reta", "Halteres", "Anilhas", "Banco",
    "Leg press", "Cadeira extensora", "Mesa flexora", "Puxador alto (pulley)",
    "Remada baixa (máquina)", "Barra fixa", "Paralelas", "Elástico/Faixa",
    "Kettlebell", "Cabo cross-over", "Colchonete",
  ];

  function ensureExerciseLibrary() {
    let list = loadJSON(STORAGE_KEYS.exercises, null);
    if (!list || !list.length) {
      list = DEFAULT_EXERCISES.map((e) => ({ id: uid(), name: e.name, group: e.group, equipment: e.equipment || [], custom: false }));
      saveJSON(STORAGE_KEYS.exercises, list);
    }
    // migrate older saved libraries that may not have an `equipment` field yet
    let migrated = false;
    list.forEach((ex) => { if (!Array.isArray(ex.equipment)) { ex.equipment = []; migrated = true; } });
    if (migrated) saveJSON(STORAGE_KEYS.exercises, list);
    return list;
  }

  function ensureEquipment() {
    let list = loadJSON(STORAGE_KEYS.equipment, null);
    if (!list || !list.length) {
      list = DEFAULT_EQUIPMENT.map((name) => ({ id: uid(), name, available: true }));
      saveJSON(STORAGE_KEYS.equipment, list);
    }
    return list;
  }

  /* ---------------- App state ---------------- */
  const state = {
    exercises: ensureExerciseLibrary(),
    workouts: loadJSON(STORAGE_KEYS.workouts, []),
    measurements: loadJSON(STORAGE_KEYS.measurements, []),
    settings: loadJSON(STORAGE_KEYS.settings, { unit: "kg" }),
    equipment: ensureEquipment(),
    templates: loadJSON(STORAGE_KEYS.templates, []),
    sync: loadJSON(STORAGE_KEYS.sync, null), // null = sincronização não configurada; senão {firebaseConfig, code, lastAppliedAt}
    currentView: "dashboard",
    newWorkout: { type: "strength", exercises: [] }, // transient, being built
    editingExercise: null, // {exerciseId, name} while sets modal open
    historyFilter: "all",
    expandedHistoryId: null,
    builder: { muscleGroups: new Set(), selected: [] }, // transient, workout builder state
  };

  function persistWorkouts() { saveJSON(STORAGE_KEYS.workouts, state.workouts); scheduleSyncPush(); }
  function persistExercises() { saveJSON(STORAGE_KEYS.exercises, state.exercises); scheduleSyncPush(); }
  function persistMeasurements() { saveJSON(STORAGE_KEYS.measurements, state.measurements); scheduleSyncPush(); }
  function persistSettings() { saveJSON(STORAGE_KEYS.settings, state.settings); scheduleSyncPush(); }
  function persistEquipment() { saveJSON(STORAGE_KEYS.equipment, state.equipment); scheduleSyncPush(); }
  function persistTemplates() { saveJSON(STORAGE_KEYS.templates, state.templates); scheduleSyncPush(); }

  /* ---------------- Toast ---------------- */
  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2000);
  }

  /* ---------------- Navigation ---------------- */
  const VIEW_TITLES = {
    dashboard: "Evolução",
    "new-workout": "Novo treino",
    history: "Histórico",
    progress: "Progresso",
    measurements: "Medidas",
    exercises: "Exercícios",
    settings: "Configurações",
    builder: "Montar treino",
    equipment: "Meus equipamentos",
  };

  function goto(viewName, opts) {
    opts = opts || {};
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    const target = document.getElementById("view-" + viewName);
    if (target) target.classList.add("active");
    document.getElementById("topbarTitle").textContent = VIEW_TITLES[viewName] || "Evolução";
    state.currentView = viewName;

    document.querySelectorAll(".nav-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.view === viewName);
    });

    if (viewName === "new-workout") {
      state.newWorkout = { type: opts.type || "strength", exercises: opts.prefillExercises || [] };
      document.getElementById("workoutDate").value = todayISO();
      document.getElementById("workoutDuration").value = "";
      document.getElementById("workoutNotes").value = "";
      document.getElementById("cardioDistance").value = "";
      document.getElementById("cardioHr").value = "";
      document.getElementById("cardioCalories").value = "";
      setWorkoutTypeUI(state.newWorkout.type);
      renderExerciseList();
      if (opts.prefillExercises && opts.prefillExercises.length) toast("Treino montado carregado — ajuste as cargas e salve!");
    }
    if (viewName === "dashboard") renderDashboard();
    if (viewName === "history") renderHistory();
    if (viewName === "progress") renderProgress();
    if (viewName === "measurements") renderMeasurements();
    if (viewName === "exercises") renderExerciseLibrary();
    if (viewName === "builder") { if (!opts.keepBuilderState) resetBuilder(); renderBuilder(); }
    if (viewName === "equipment") renderEquipmentList();
    window.scrollTo(0, 0);
  }

  document.querySelectorAll(".nav-btn[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => goto(btn.dataset.view));
  });
  document.querySelectorAll("[data-goto]").forEach((btn) => {
    btn.addEventListener("click", () => goto(btn.dataset.goto, { type: btn.dataset.type }));
  });
  document.getElementById("settingsBtn").addEventListener("click", () => goto("settings"));

  /* ================================================================
     DASHBOARD
     ================================================================ */
  function computeStreak() {
    const daysWithWorkout = new Set(state.workouts.map((w) => w.date));
    let streak = 0;
    let cursor = new Date();
    // allow streak to include today even if not yet logged, start check from today backward
    for (;;) {
      const off = cursor.getTimezoneOffset();
      const local = new Date(cursor.getTime() - off * 60000);
      const iso = local.toISOString().slice(0, 10);
      if (daysWithWorkout.has(iso)) {
        streak++;
        cursor.setDate(cursor.getDate() - 1);
      } else if (iso === todayISO()) {
        // today has no workout yet — don't break the streak, just skip
        cursor.setDate(cursor.getDate() - 1);
      } else {
        break;
      }
    }
    return streak;
  }

  function renderDashboard() {
    renderReminderBanner();
    document.getElementById("streakValue").textContent = computeStreak() + (computeStreak() === 1 ? " dia" : " dias");
    document.getElementById("statTotalWorkouts").textContent = state.workouts.length;

    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 86400000);
    const weekCount = state.workouts.filter((w) => new Date(w.date + "T00:00:00") >= weekAgo).length;
    document.getElementById("statWeekWorkouts").textContent = weekCount;

    const lastMeasurement = [...state.measurements].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    document.getElementById("statCurrentWeight").textContent = lastMeasurement && lastMeasurement.weight
      ? `${lastMeasurement.weight}${state.settings.unit}`
      : "—";

    const recent = [...state.workouts].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 5);
    const container = document.getElementById("recentWorkoutsList");
    container.innerHTML = "";
    if (!recent.length) {
      container.innerHTML = `<div class="empty-state"><div class="empty-emoji">💪</div><p>Nenhum treino ainda. Bora começar?</p></div>`;
    } else {
      recent.forEach((w) => container.appendChild(buildWorkoutListItem(w, false)));
    }

    renderTemplatesList();
  }

  function renderTemplatesList() {
    const container = document.getElementById("templatesList");
    if (!container) return;
    container.innerHTML = "";
    if (!state.templates.length) {
      container.innerHTML = `<div class="empty-state" style="padding:20px 8px"><p style="margin:0">Nenhum treino montado ainda. Toque em "+ criar" para montar um com base nos seus equipamentos.</p></div>`;
      return;
    }
    state.templates.forEach((t) => {
      const item = document.createElement("div");
      item.className = "list-item";
      item.innerHTML = `
        <div class="list-item-main">
          <div class="list-item-title">${escapeHtml(t.name)}</div>
          <div class="list-item-sub">${t.exercises.length} exercício${t.exercises.length > 1 ? "s" : ""}${t.muscleGroups && t.muscleGroups.length ? " • " + t.muscleGroups.join(", ") : ""}</div>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          <button class="secondary-btn" style="margin:0;padding:8px 12px" data-start="${t.id}">▶ Iniciar</button>
          <button class="list-item-delete" data-del="${t.id}">✕</button>
        </div>
      `;
      item.querySelector("[data-start]").addEventListener("click", (e) => {
        e.stopPropagation();
        startWorkoutFromTemplate(t);
      });
      item.querySelector("[data-del]").addEventListener("click", (e) => {
        e.stopPropagation();
        if (confirm(`Excluir o treino "${t.name}"?`)) {
          state.templates = state.templates.filter((x) => x.id !== t.id);
          persistTemplates();
          renderTemplatesList();
        }
      });
      container.appendChild(item);
    });
  }

  function startWorkoutFromTemplate(template) {
    const prefill = template.exercises.map((e) => ({
      exerciseId: e.exerciseId,
      name: e.name,
      sets: Array.from({ length: e.targetSets || 3 }, () => ({ reps: e.targetReps || 10, weight: 0 })),
    }));
    goto("new-workout", { type: "strength", prefillExercises: prefill });
  }

  /* ================================================================
     NEW WORKOUT
     ================================================================ */
  function setWorkoutTypeUI(type) {
    document.querySelectorAll("#workoutTypeSeg .seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.value === type);
    });
    document.getElementById("strengthBlock").style.display = type === "strength" ? "block" : "none";
    document.getElementById("cardioBlock").style.display = type === "cardio" ? "block" : "none";
    state.newWorkout.type = type;
  }
  document.getElementById("workoutTypeSeg").addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    setWorkoutTypeUI(btn.dataset.value);
  });

  function renderExerciseList() {
    const container = document.getElementById("exerciseList");
    container.innerHTML = "";
    if (!state.newWorkout.exercises.length) {
      container.innerHTML = `<div class="empty-state" style="padding:24px 8px"><p style="margin:0">Nenhum exercício adicionado.</p></div>`;
      return;
    }
    state.newWorkout.exercises.forEach((ex, idx) => {
      const item = document.createElement("div");
      item.className = "list-item";
      const bestSet = ex.sets.reduce((best, s) => (s.weight > (best ? best.weight : -1) ? s : best), null);
      const sub = ex.sets.length
        ? `${ex.sets.length} série${ex.sets.length > 1 ? "s" : ""} • melhor: ${bestSet ? bestSet.weight + state.settings.unit + " x " + bestSet.reps : "—"}`
        : "sem séries";
      item.innerHTML = `
        <div class="list-item-main">
          <div class="list-item-title">${escapeHtml(ex.name)}</div>
          <div class="list-item-sub">${sub}</div>
        </div>
        <button class="list-item-delete" data-idx="${idx}">✕</button>
      `;
      item.addEventListener("click", (e) => {
        if (e.target.closest(".list-item-delete")) return;
        openSetsModal(idx);
      });
      item.querySelector(".list-item-delete").addEventListener("click", () => {
        state.newWorkout.exercises.splice(idx, 1);
        renderExerciseList();
      });
      container.appendChild(item);
    });
  }

  document.getElementById("addExerciseBtn").addEventListener("click", () => openExerciseModal());

  /* ---- Exercise picker modal ---- */
  const exerciseModal = document.getElementById("exerciseModal");
  function openExerciseModal() {
    document.getElementById("exerciseModalSearch").value = "";
    renderExerciseModalList("");
    exerciseModal.classList.add("open");
  }
  document.getElementById("closeExerciseModal").addEventListener("click", () => exerciseModal.classList.remove("open"));
  document.getElementById("exerciseModalSearch").addEventListener("input", (e) => renderExerciseModalList(e.target.value));

  function renderExerciseModalList(query) {
    const q = query.trim().toLowerCase();
    const filtered = state.exercises.filter((ex) => ex.name.toLowerCase().includes(q));
    const groups = groupBy(filtered, (ex) => ex.group || "Outro");
    const container = document.getElementById("exerciseModalList");
    container.innerHTML = "";
    Object.keys(groups).sort().forEach((groupName) => {
      const head = document.createElement("div");
      head.className = "muted";
      head.style.margin = "10px 0 6px";
      head.textContent = groupName;
      container.appendChild(head);
      groups[groupName].forEach((ex) => {
        const item = document.createElement("div");
        item.className = "list-item";
        item.innerHTML = `<div class="list-item-main"><div class="list-item-title">${escapeHtml(ex.name)}</div></div>`;
        item.addEventListener("click", () => {
          exerciseModal.classList.remove("open");
          const newIdx = state.newWorkout.exercises.length;
          state.newWorkout.exercises.push({ exerciseId: ex.id, name: ex.name, sets: [{ reps: 10, weight: 0 }] });
          renderExerciseList();
          openSetsModal(newIdx);
        });
        container.appendChild(item);
      });
    });
    if (!filtered.length) {
      container.innerHTML = `<div class="empty-state"><p>Nenhum exercício encontrado.</p></div>`;
    }
  }

  /* ---- Sets editor modal ---- */
  const setsModal = document.getElementById("setsModal");
  function openSetsModal(exerciseIdx) {
    state.editingExercise = exerciseIdx;
    const ex = state.newWorkout.exercises[exerciseIdx];
    document.getElementById("setsModalTitle").textContent = ex.name;
    renderSetsList();
    setsModal.classList.add("open");
  }
  document.getElementById("closeSetsModal").addEventListener("click", () => setsModal.classList.remove("open"));
  document.getElementById("doneSetsBtn").addEventListener("click", () => {
    setsModal.classList.remove("open");
    renderExerciseList();
  });
  document.getElementById("addSetBtn").addEventListener("click", () => {
    const ex = state.newWorkout.exercises[state.editingExercise];
    const last = ex.sets[ex.sets.length - 1];
    ex.sets.push({ reps: last ? last.reps : 10, weight: last ? last.weight : 0 });
    renderSetsList();
  });

  function renderSetsList() {
    const ex = state.newWorkout.exercises[state.editingExercise];
    const container = document.getElementById("setsList");
    container.innerHTML = "";
    ex.sets.forEach((s, i) => {
      const row = document.createElement("div");
      row.className = "set-row";
      row.innerHTML = `
        <div class="set-idx">${i + 1}</div>
        <input type="number" inputmode="numeric" placeholder="reps" value="${s.reps}">
        <input type="number" inputmode="decimal" placeholder="${state.settings.unit}" value="${s.weight}">
        <button class="set-del">✕</button>
      `;
      const inputs = row.querySelectorAll("input");
      inputs[0].addEventListener("input", (e) => { s.reps = Number(e.target.value) || 0; });
      inputs[1].addEventListener("input", (e) => { s.weight = Number(e.target.value) || 0; });
      row.querySelector(".set-del").addEventListener("click", () => {
        ex.sets.splice(i, 1);
        renderSetsList();
      });
      container.appendChild(row);
    });
  }

  /* ---- Save workout ---- */
  document.getElementById("saveWorkoutBtn").addEventListener("click", () => {
    const date = document.getElementById("workoutDate").value || todayISO();
    const duration = Number(document.getElementById("workoutDuration").value) || 0;
    const notes = document.getElementById("workoutNotes").value.trim();
    const type = state.newWorkout.type;

    if (type === "strength") {
      if (!state.newWorkout.exercises.length) {
        toast("Adicione ao menos um exercício");
        return;
      }
      const workout = {
        id: uid(),
        type: "strength",
        date, duration, notes,
        exercises: state.newWorkout.exercises.map((ex) => ({
          exerciseId: ex.exerciseId, name: ex.name, sets: ex.sets.slice(),
        })),
      };
      state.workouts.push(workout);
    } else {
      const workout = {
        id: uid(),
        type: "cardio",
        date, duration, notes,
        activity: document.getElementById("cardioActivity").value,
        distance: Number(document.getElementById("cardioDistance").value) || 0,
        hr: Number(document.getElementById("cardioHr").value) || 0,
        calories: Number(document.getElementById("cardioCalories").value) || 0,
      };
      state.workouts.push(workout);
    }
    persistWorkouts();
    toast("Treino salvo! 🎉");
    goto("dashboard");
  });

  /* ================================================================
     HISTORY
     ================================================================ */
  document.getElementById("historyFilterSeg").addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    document.querySelectorAll("#historyFilterSeg .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    state.historyFilter = btn.dataset.value;
    renderHistory();
  });

  function buildWorkoutListItem(w, expandable) {
    const item = document.createElement("div");
    item.className = "list-item";
    let title, sub, badge;
    if (w.type === "strength") {
      badge = "Musculação";
      title = w.exercises.length ? w.exercises.map((e) => e.name).slice(0, 2).join(", ") + (w.exercises.length > 2 ? "…" : "") : "Treino de força";
      const totalSets = w.exercises.reduce((n, e) => n + e.sets.length, 0);
      sub = `${w.exercises.length} exerc. • ${totalSets} séries${w.duration ? " • " + w.duration + " min" : ""}`;
    } else {
      badge = "Cardio";
      title = w.activity || "Cardio";
      const parts = [];
      if (w.distance) parts.push(w.distance + " km");
      if (w.duration) parts.push(w.duration + " min");
      if (w.calories) parts.push(w.calories + " kcal");
      sub = parts.join(" • ") || "—";
    }
    item.innerHTML = `
      <div class="list-item-main">
        <div class="list-item-title">${escapeHtml(title)}</div>
        <div class="list-item-sub">${escapeHtml(sub)}</div>
      </div>
      <div style="display:flex;align-items:center;gap:8px">
        <span class="list-item-badge ${w.type === "cardio" ? "cardio" : ""}">${badge}</span>
        <span class="list-item-trail">${fmtDateShort(w.date)}</span>
      </div>
    `;
    if (expandable) {
      item.addEventListener("click", () => {
        state.expandedHistoryId = state.expandedHistoryId === w.id ? null : w.id;
        renderHistory();
      });
    }
    return item;
  }

  function buildWorkoutDetail(w) {
    const box = document.createElement("div");
    box.className = "chart-card";
    box.style.marginTop = "-4px";
    let html = "";
    if (w.type === "strength") {
      w.exercises.forEach((ex) => {
        html += `<div style="margin-bottom:10px"><div style="font-weight:700;font-size:13.5px;margin-bottom:4px">${escapeHtml(ex.name)}</div>`;
        html += ex.sets.map((s, i) => `<div class="muted">Série ${i + 1}: ${s.reps} reps × ${s.weight}${state.settings.unit}</div>`).join("");
        html += `</div>`;
      });
    } else {
      html += `<div class="muted">Atividade: ${escapeHtml(w.activity || "-")}</div>`;
      if (w.distance) html += `<div class="muted">Distância: ${w.distance} km</div>`;
      if (w.hr) html += `<div class="muted">FC média: ${w.hr} bpm</div>`;
      if (w.calories) html += `<div class="muted">Calorias: ${w.calories} kcal</div>`;
    }
    if (w.notes) html += `<div class="muted" style="margin-top:8px;font-style:italic">"${escapeHtml(w.notes)}"</div>`;
    html += `<button class="secondary-btn" style="margin-top:12px;color:var(--danger)" data-del="${w.id}">Excluir treino</button>`;
    box.innerHTML = html;
    box.querySelector("[data-del]").addEventListener("click", () => {
      if (confirm("Excluir este treino?")) {
        state.workouts = state.workouts.filter((x) => x.id !== w.id);
        persistWorkouts();
        state.expandedHistoryId = null;
        renderHistory();
        toast("Treino excluído");
      }
    });
    return box;
  }

  function renderHistory() {
    let list = [...state.workouts].sort((a, b) => (a.date < b.date ? 1 : -1));
    if (state.historyFilter !== "all") list = list.filter((w) => w.type === state.historyFilter);
    const container = document.getElementById("historyList");
    const emptyEl = document.getElementById("historyEmpty");
    container.innerHTML = "";
    emptyEl.style.display = list.length ? "none" : "block";
    list.forEach((w) => {
      container.appendChild(buildWorkoutListItem(w, true));
      if (state.expandedHistoryId === w.id) container.appendChild(buildWorkoutDetail(w));
    });
  }

  /* ================================================================
     PROGRESS / CHARTS (SVG nativo, sem dependências externas)
     ================================================================ */
  function svgLineChart(points, opts) {
    opts = opts || {};
    const w = 320, h = 160, padL = 34, padR = 12, padT = 14, padB = 24;
    if (!points.length) return `<div class="chart-empty">Sem dados suficientes ainda.</div>`;
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    let minY = Math.min(...ys), maxY = Math.max(...ys);
    if (minY === maxY) {
      // valor único (ou tudo igual): ancora no zero em vez de criar uma escala artificial negativa
      minY = 0;
      maxY = maxY > 0 ? maxY * 1.2 : 1;
    }
    const yRange = maxY - minY || 1;
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const xRange = maxX - minX || 1;

    const scaleX = (x) => padL + ((x - minX) / xRange) * (w - padL - padR);
    const scaleY = (y) => h - padB - ((y - minY) / yRange) * (h - padT - padB);

    const path = points.map((p, i) => `${i === 0 ? "M" : "L"}${scaleX(p.x).toFixed(1)},${scaleY(p.y).toFixed(1)}`).join(" ");
    const areaPath = `${path} L${scaleX(xs[xs.length - 1]).toFixed(1)},${h - padB} L${scaleX(xs[0]).toFixed(1)},${h - padB} Z`;

    const gridLines = [0, 0.5, 1].map((t) => {
      const y = padT + t * (h - padT - padB);
      const val = maxY - t * yRange;
      return `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="#262b36" stroke-width="1"/>
              <text x="${padL - 6}" y="${y + 4}" font-size="9" fill="#656d7c" text-anchor="end">${Math.round(val * 10) / 10}</text>`;
    }).join("");

    const dots = points.map((p) => `<circle cx="${scaleX(p.x).toFixed(1)}" cy="${scaleY(p.y).toFixed(1)}" r="3" fill="#5ee6a8"/>`).join("");

    const firstLabel = opts.xLabel ? opts.xLabel(points[0].x) : "";
    const lastLabel = opts.xLabel ? opts.xLabel(points[points.length - 1].x) : "";

    return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto">
      ${gridLines}
      <path d="${areaPath}" fill="url(#grad)" opacity="0.15"/>
      <defs><linearGradient id="grad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#5ee6a8"/><stop offset="100%" stop-color="#5ee6a8" stop-opacity="0"/>
      </linearGradient></defs>
      <path d="${path}" fill="none" stroke="#5ee6a8" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
      ${dots}
      <text x="${padL}" y="${h - 6}" font-size="9" fill="#656d7c">${firstLabel}</text>
      <text x="${w - padR}" y="${h - 6}" font-size="9" fill="#656d7c" text-anchor="end">${lastLabel}</text>
    </svg>`;
  }

  function svgBarChart(bars, opts) {
    opts = opts || {};
    const w = 320, h = 160, padL = 28, padR = 8, padT = 14, padB = 24;
    if (!bars.length) return `<div class="chart-empty">Sem dados suficientes ainda.</div>`;
    const maxV = Math.max(...bars.map((b) => b.value), 1);
    const bw = (w - padL - padR) / bars.length;
    const barsSvg = bars.map((b, i) => {
      const bh = (b.value / maxV) * (h - padT - padB);
      const x = padL + i * bw + bw * 0.18;
      const y = h - padB - bh;
      const bwFinal = bw * 0.64;
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bwFinal.toFixed(1)}" height="${bh.toFixed(1)}" rx="4" fill="${b.highlight ? '#5ee6a8' : '#3a4353'}"/>
              <text x="${(x + bwFinal / 2).toFixed(1)}" y="${h - 8}" font-size="8.5" fill="#656d7c" text-anchor="middle">${b.label}</text>
              ${b.value > 0 ? `<text x="${(x + bwFinal / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" font-size="9" fill="#9aa1ae" text-anchor="middle">${b.value}</text>` : ""}`;
    }).join("");
    return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto">${barsSvg}</svg>`;
  }

  function isoWeekKey(dateStr) {
    const d = new Date(dateStr + "T00:00:00");
    const target = new Date(d.valueOf());
    const dayNr = (d.getDay() + 6) % 7;
    target.setDate(target.getDate() - dayNr + 3);
    const firstThursday = new Date(target.getFullYear(), 0, 4);
    const weekNumber = 1 + Math.round(((target - firstThursday) / 86400000 - 3 + ((firstThursday.getDay() + 6) % 7)) / 7);
    return `${target.getFullYear()}-W${weekNumber}`;
  }

  function renderProgress() {
    // 1) Frequência semanal (últimas 8 semanas)
    const now = new Date();
    const weekBuckets = [];
    for (let i = 7; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 7 * 86400000);
      weekBuckets.push({ key: isoWeekKey(d.toISOString().slice(0, 10)), label: "S" + (8 - i) });
    }
    const counts = {};
    state.workouts.forEach((w) => {
      const k = isoWeekKey(w.date);
      counts[k] = (counts[k] || 0) + 1;
    });
    const bars = weekBuckets.map((b, i) => ({ label: b.label, value: counts[b.key] || 0, highlight: i === weekBuckets.length - 1 }));
    document.getElementById("volumeChart").innerHTML = svgBarChart(bars);

    // 2) Peso corporal
    const sortedMeas = [...state.measurements].filter((m) => m.weight).sort((a, b) => (a.date < b.date ? -1 : 1));
    const weightPoints = sortedMeas.map((m) => ({ x: new Date(m.date).getTime(), y: m.weight }));
    document.getElementById("weightChart").innerHTML = svgLineChart(weightPoints, { xLabel: (x) => fmtDateShort(new Date(x).toISOString().slice(0, 10)) });

    // 3) Progressão de carga por exercício
    const exerciseSelect = document.getElementById("progressExerciseSelect");
    const usedExerciseNames = new Set();
    state.workouts.forEach((w) => { if (w.type === "strength") w.exercises.forEach((e) => usedExerciseNames.add(e.name)); });
    const names = [...usedExerciseNames].sort();
    const prevSelection = exerciseSelect.value;
    exerciseSelect.innerHTML = names.map((n) => `<option value="${escapeHtmlAttr(n)}">${escapeHtml(n)}</option>`).join("");
    if (!names.length) {
      exerciseSelect.innerHTML = `<option>Nenhum exercício registrado</option>`;
      document.getElementById("exerciseChart").innerHTML = svgLineChart([]);
    } else {
      exerciseSelect.value = names.includes(prevSelection) ? prevSelection : names[0];
      renderExerciseProgressChart(exerciseSelect.value);
    }
  }

  function renderExerciseProgressChart(exerciseName) {
    const points = [];
    [...state.workouts].filter((w) => w.type === "strength").sort((a, b) => (a.date < b.date ? -1 : 1)).forEach((w) => {
      w.exercises.forEach((e) => {
        if (e.name === exerciseName && e.sets.length) {
          const maxWeight = Math.max(...e.sets.map((s) => s.weight));
          points.push({ x: new Date(w.date).getTime(), y: maxWeight });
        }
      });
    });
    document.getElementById("exerciseChart").innerHTML = svgLineChart(points, { xLabel: (x) => fmtDateShort(new Date(x).toISOString().slice(0, 10)) });
  }
  document.getElementById("progressExerciseSelect").addEventListener("change", (e) => renderExerciseProgressChart(e.target.value));

  /* ================================================================
     MEASUREMENTS
     ================================================================ */
  document.getElementById("measDate").value = todayISO();
  let pendingPhotoDataUrl = null;

  document.getElementById("measPhoto").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const maxDim = 600;
        let { width, height } = img;
        if (width > height && width > maxDim) { height *= maxDim / width; width = maxDim; }
        else if (height > maxDim) { width *= maxDim / height; height = maxDim; }
        canvas.width = width; canvas.height = height;
        canvas.getContext("2d").drawImage(img, 0, 0, width, height);
        pendingPhotoDataUrl = canvas.toDataURL("image/jpeg", 0.72);
        document.getElementById("measPhotoPreview").innerHTML = `<img src="${pendingPhotoDataUrl}">`;
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });

  document.getElementById("saveMeasurementBtn").addEventListener("click", () => {
    const date = document.getElementById("measDate").value || todayISO();
    const weight = Number(document.getElementById("measWeight").value) || 0;
    const waist = Number(document.getElementById("measWaist").value) || 0;
    const hip = Number(document.getElementById("measHip").value) || 0;
    const chest = Number(document.getElementById("measChest").value) || 0;
    const arm = Number(document.getElementById("measArm").value) || 0;
    const thigh = Number(document.getElementById("measThigh").value) || 0;
    if (!weight && !waist && !hip && !chest && !arm && !thigh) {
      toast("Preencha ao menos um valor");
      return;
    }
    state.measurements.push({ id: uid(), date, weight, waist, hip, chest, arm, thigh, photo: pendingPhotoDataUrl || null });
    persistMeasurements();
    pendingPhotoDataUrl = null;
    document.getElementById("measPhotoPreview").innerHTML = "";
    document.getElementById("measPhoto").value = "";
    ["measWeight", "measWaist", "measHip", "measChest", "measArm", "measThigh"].forEach((id) => (document.getElementById(id).value = ""));
    toast("Medição salva!");
    renderMeasurements();
  });

  function renderMeasurements() {
    const list = [...state.measurements].sort((a, b) => (a.date < b.date ? 1 : -1));
    const container = document.getElementById("measurementList");
    container.innerHTML = "";
    if (!list.length) {
      container.innerHTML = `<div class="empty-state"><div class="empty-emoji">📏</div><p>Nenhuma medição registrada.</p></div>`;
      return;
    }
    list.forEach((m) => {
      const item = document.createElement("div");
      item.className = "list-item";
      const parts = [];
      if (m.weight) parts.push(m.weight + state.settings.unit);
      if (m.waist) parts.push("cintura " + m.waist + "cm");
      if (m.chest) parts.push("peito " + m.chest + "cm");
      item.innerHTML = `
        <div class="list-item-main">
          <div class="list-item-title">${fmtDateFull(m.date)}</div>
          <div class="list-item-sub">${parts.join(" • ") || "—"}</div>
        </div>
        <button class="list-item-delete" data-id="${m.id}">✕</button>
      `;
      item.querySelector(".list-item-delete").addEventListener("click", (e) => {
        e.stopPropagation();
        if (confirm("Excluir esta medição?")) {
          state.measurements = state.measurements.filter((x) => x.id !== m.id);
          persistMeasurements();
          renderMeasurements();
        }
      });
      container.appendChild(item);
    });
  }

  /* ================================================================
     EXERCISE LIBRARY VIEW
     ================================================================ */
  document.getElementById("exerciseSearch").addEventListener("input", (e) => renderExerciseLibrary(e.target.value));
  document.getElementById("addNewExerciseBtn").addEventListener("click", () => {
    const name = prompt("Nome do novo exercício:");
    if (!name || !name.trim()) return;
    const group = prompt("Grupo muscular (ex: Peito, Costas, Pernas...):", "Outro") || "Outro";
    const equipStr = prompt("Equipamento necessário, separado por vírgula (deixe em branco se for peso corporal):", "") || "";
    const equipment = equipStr.split(",").map((s) => s.trim()).filter(Boolean);
    state.exercises.push({ id: uid(), name: name.trim(), group: group.trim(), equipment, custom: true });
    persistExercises();
    renderExerciseLibrary();
    toast("Exercício adicionado");
  });

  function renderExerciseLibrary(query) {
    query = query || "";
    const q = query.trim().toLowerCase();
    const filtered = state.exercises.filter((ex) => ex.name.toLowerCase().includes(q));
    const groups = groupBy(filtered, (ex) => ex.group || "Outro");
    const container = document.getElementById("exerciseLibraryList");
    container.innerHTML = "";
    Object.keys(groups).sort().forEach((groupName) => {
      const head = document.createElement("div");
      head.className = "muted";
      head.style.margin = "10px 0 6px";
      head.textContent = groupName;
      container.appendChild(head);
      groups[groupName].forEach((ex) => {
        const item = document.createElement("div");
        item.className = "list-item";
        item.innerHTML = `
          <div class="list-item-main"><div class="list-item-title">${escapeHtml(ex.name)}</div></div>
          ${ex.custom ? `<button class="list-item-delete" data-id="${ex.id}">✕</button>` : ""}
        `;
        if (ex.custom) {
          item.querySelector(".list-item-delete").addEventListener("click", () => {
            if (confirm("Remover este exercício da biblioteca?")) {
              state.exercises = state.exercises.filter((x) => x.id !== ex.id);
              persistExercises();
              renderExerciseLibrary(query);
            }
          });
        }
        container.appendChild(item);
      });
    });
  }

  /* ================================================================
     WORKOUT BUILDER — montar treino a partir de equipamentos + necessidade
     ================================================================ */
  const MUSCLE_GROUPS_ORDER = ["Peito", "Costas", "Pernas", "Ombros", "Bíceps", "Tríceps", "Abdômen"];

  function resetBuilder() {
    state.builder = { muscleGroups: new Set(), selected: [] };
  }

  function availableEquipmentNames() {
    return new Set(state.equipment.filter((e) => e.available).map((e) => e.name));
  }

  function exerciseMatchesEquipment(ex, onlyAvailable) {
    if (!ex.equipment || !ex.equipment.length) return true; // sem equipamento = peso corporal, sempre serve
    if (!onlyAvailable) return true;
    const avail = availableEquipmentNames();
    return ex.equipment.every((eq) => avail.has(eq));
  }

  function computeSuggestedExercises() {
    const onlyAvailable = document.getElementById("builderOnlyAvailable").checked;
    const groups = state.builder.muscleGroups;
    return state.exercises.filter((ex) => {
      const groupOk = groups.size === 0 || groups.has(ex.group);
      return groupOk && exerciseMatchesEquipment(ex, onlyAvailable);
    });
  }

  function renderBuilderMuscleChips() {
    const container = document.getElementById("builderMuscleChips");
    container.innerHTML = "";
    MUSCLE_GROUPS_ORDER.forEach((group) => {
      const chip = document.createElement("button");
      chip.className = "chip" + (state.builder.muscleGroups.has(group) ? " active" : "");
      chip.textContent = group;
      chip.addEventListener("click", () => {
        if (state.builder.muscleGroups.has(group)) state.builder.muscleGroups.delete(group);
        else state.builder.muscleGroups.add(group);
        renderBuilder();
      });
      container.appendChild(chip);
    });
  }

  function isExerciseSelected(exerciseId) {
    return state.builder.selected.some((s) => s.exerciseId === exerciseId);
  }

  function renderBuilderSuggestedList() {
    const suggestions = computeSuggestedExercises();
    document.getElementById("builderSuggestionCount").textContent = `${suggestions.length} encontrado${suggestions.length === 1 ? "" : "s"}`;
    const container = document.getElementById("builderSuggestedList");
    container.innerHTML = "";
    if (!suggestions.length) {
      container.innerHTML = `<div class="empty-state" style="padding:20px 8px"><p style="margin:0">Nenhum exercício bate com esse filtro. Tente marcar mais equipamentos disponíveis ou outro grupo muscular.</p></div>`;
      return;
    }
    const groups = groupBy(suggestions, (ex) => ex.group || "Outro");
    Object.keys(groups).sort().forEach((groupName) => {
      const head = document.createElement("div");
      head.className = "muted";
      head.style.margin = "10px 0 6px";
      head.textContent = groupName;
      container.appendChild(head);
      groups[groupName].forEach((ex) => {
        const selected = isExerciseSelected(ex.id);
        const item = document.createElement("div");
        item.className = "list-item selectable" + (selected ? " selected" : "");
        item.innerHTML = `
          <div class="list-item-main">
            <div class="list-item-title">${escapeHtml(ex.name)}</div>
            <div class="list-item-sub">${ex.equipment && ex.equipment.length ? escapeHtml(ex.equipment.join(", ")) : "peso corporal"}</div>
          </div>
          <div class="list-item-check">${selected ? "✓" : ""}</div>
        `;
        item.addEventListener("click", () => {
          if (isExerciseSelected(ex.id)) {
            state.builder.selected = state.builder.selected.filter((s) => s.exerciseId !== ex.id);
          } else {
            state.builder.selected.push({ exerciseId: ex.id, name: ex.name, targetSets: 3, targetReps: 10 });
          }
          renderBuilder();
        });
        container.appendChild(item);
      });
    });
  }

  function renderBuilderSelectedList() {
    const container = document.getElementById("builderSelectedList");
    container.innerHTML = "";
    document.getElementById("builderSelectedCount").textContent = `${state.builder.selected.length} exercício${state.builder.selected.length === 1 ? "" : "s"}`;
    if (!state.builder.selected.length) {
      container.innerHTML = `<div class="empty-state" style="padding:16px 8px"><p style="margin:0">Toque nos exercícios sugeridos acima para adicioná-los aqui.</p></div>`;
      return;
    }
    state.builder.selected.forEach((sel, idx) => {
      const item = document.createElement("div");
      item.className = "list-item";
      item.innerHTML = `
        <div class="list-item-main">
          <div class="list-item-title">${escapeHtml(sel.name)}</div>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          <input type="number" class="mini-input" value="${sel.targetSets}" title="séries alvo">
          <span class="muted" style="font-size:12px">×</span>
          <input type="number" class="mini-input" value="${sel.targetReps}" title="reps alvo">
          <button class="list-item-delete" data-idx="${idx}">✕</button>
        </div>
      `;
      const inputs = item.querySelectorAll("input");
      inputs[0].addEventListener("input", (e) => { sel.targetSets = Number(e.target.value) || 1; });
      inputs[1].addEventListener("input", (e) => { sel.targetReps = Number(e.target.value) || 1; });
      item.querySelector(".list-item-delete").addEventListener("click", () => {
        state.builder.selected.splice(idx, 1);
        renderBuilder();
      });
      container.appendChild(item);
    });
  }

  function renderBuilder() {
    renderBuilderMuscleChips();
    renderBuilderSuggestedList();
    renderBuilderSelectedList();
  }

  document.getElementById("builderOnlyAvailable").addEventListener("change", () => renderBuilderSuggestedList());

  document.getElementById("builderStartNowBtn").addEventListener("click", () => {
    if (!state.builder.selected.length) { toast("Selecione ao menos um exercício"); return; }
    startWorkoutFromTemplate({ exercises: state.builder.selected });
  });

  document.getElementById("builderSaveTemplateBtn").addEventListener("click", () => {
    if (!state.builder.selected.length) { toast("Selecione ao menos um exercício"); return; }
    document.getElementById("templateNameInput").value = "";
    document.getElementById("templateNameModal").classList.add("open");
  });
  document.getElementById("closeTemplateNameModal").addEventListener("click", () => {
    document.getElementById("templateNameModal").classList.remove("open");
  });
  document.getElementById("confirmTemplateNameBtn").addEventListener("click", () => {
    const name = document.getElementById("templateNameInput").value.trim();
    if (!name) { toast("Dê um nome para o treino"); return; }
    state.templates.push({
      id: uid(),
      name,
      muscleGroups: [...state.builder.muscleGroups],
      exercises: state.builder.selected.map((s) => ({ exerciseId: s.exerciseId, name: s.name, targetSets: s.targetSets, targetReps: s.targetReps })),
    });
    persistTemplates();
    document.getElementById("templateNameModal").classList.remove("open");
    toast("Treino modelo salvo! 🎉");
    goto("dashboard");
  });

  /* ================================================================
     EQUIPMENT VIEW
     ================================================================ */
  document.getElementById("equipmentSearch").addEventListener("input", (e) => renderEquipmentList(e.target.value));
  document.getElementById("addNewEquipmentBtn").addEventListener("click", () => {
    const name = prompt("Nome do novo equipamento:");
    if (!name || !name.trim()) return;
    state.equipment.push({ id: uid(), name: name.trim(), available: true });
    persistEquipment();
    renderEquipmentList();
    toast("Equipamento adicionado");
  });

  function renderEquipmentList(query) {
    query = query || "";
    const q = query.trim().toLowerCase();
    const filtered = state.equipment.filter((eq) => eq.name.toLowerCase().includes(q));
    const container = document.getElementById("equipmentList");
    container.innerHTML = "";
    if (!filtered.length) {
      container.innerHTML = `<div class="empty-state"><p>Nenhum equipamento encontrado.</p></div>`;
      return;
    }
    filtered.forEach((eq) => {
      const row = document.createElement("label");
      row.className = "toggle-row";
      row.innerHTML = `
        <input type="checkbox" ${eq.available ? "checked" : ""}>
        <span style="flex:1">${escapeHtml(eq.name)}</span>
        <button class="list-item-delete" data-id="${eq.id}" title="remover">✕</button>
      `;
      row.querySelector("input").addEventListener("change", (e) => {
        eq.available = e.target.checked;
        persistEquipment();
      });
      row.querySelector(".list-item-delete").addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (confirm(`Remover "${eq.name}" da lista?`)) {
          state.equipment = state.equipment.filter((x) => x.id !== eq.id);
          persistEquipment();
          renderEquipmentList(query);
        }
      });
      container.appendChild(row);
    });
  }

  /* ================================================================
     SETTINGS
     ================================================================ */
  document.getElementById("unitSeg").addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    document.querySelectorAll("#unitSeg .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    state.settings.unit = btn.dataset.value;
    persistSettings();
    toast("Unidade atualizada");
  });
  (function initUnitUI() {
    document.querySelectorAll("#unitSeg .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.value === state.settings.unit));
  })();

  document.getElementById("exportBtn").addEventListener("click", () => {
    const backup = {
      version: 2,
      exportedAt: new Date().toISOString(),
      workouts: state.workouts,
      exercises: state.exercises,
      measurements: state.measurements,
      settings: state.settings,
      equipment: state.equipment,
      templates: state.templates,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `evolucao-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById("importFile").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        if (!confirm("Importar substituirá os dados atuais deste dispositivo. Continuar?")) return;
        state.workouts = data.workouts || [];
        state.exercises = data.exercises && data.exercises.length ? data.exercises : ensureExerciseLibrary();
        state.measurements = data.measurements || [];
        state.settings = data.settings || { unit: "kg" };
        state.equipment = data.equipment && data.equipment.length ? data.equipment : ensureEquipment();
        state.templates = data.templates || [];
        persistWorkouts(); persistExercises(); persistMeasurements(); persistSettings(); persistEquipment(); persistTemplates();
        if (state.sync) scheduleSyncPush();
        toast("Backup importado com sucesso!");
        goto("dashboard");
      } catch (err) {
        alert("Arquivo inválido.");
      }
    };
    reader.readAsText(file);
  });

  /* ================================================================
     UTIL
     ================================================================ */
  function groupBy(arr, keyFn) {
    return arr.reduce((acc, item) => {
      const k = keyFn(item);
      (acc[k] = acc[k] || []).push(item);
      return acc;
    }, {});
  }
  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function escapeHtmlAttr(str) { return escapeHtml(str); }

  /* ---- extra nav link to exercises + settings (long-press icon or via settings) ---- */
  // simple entry point: tapping quick-action "Medidas" already routed; expose exercises via settings link
  const exercisesLinkBtn = document.createElement("button");
  // add "Biblioteca de exercícios" access from settings view
  (function addExerciseLibraryLinkToSettings() {
    const settingsView = document.getElementById("view-settings");
    const section = document.createElement("section");
    section.className = "section-block";
    section.innerHTML = `<div class="section-head"><h2>Exercícios e equipamentos</h2></div>
      <button class="secondary-btn" id="openExerciseLibraryBtn">📚 Biblioteca de exercícios</button>
      <button class="secondary-btn" id="openEquipmentBtn">🧰 Meus equipamentos</button>`;
    settingsView.insertBefore(section, settingsView.firstChild);
    document.getElementById("openExerciseLibraryBtn").addEventListener("click", () => goto("exercises"));
    document.getElementById("openEquipmentBtn").addEventListener("click", () => goto("equipment"));
  })();

  /* ================================================================
     SINCRONIZAÇÃO ENTRE DISPOSITIVOS (Firebase Realtime Database)
     Totalmente opcional — sem configuração, o app funciona 100% local,
     sem nenhuma dependência externa carregada.
     ================================================================ */
  let fbDbRef = null;
  let syncPushTimer = null;
  let lastPushedAt = 0;
  let firebaseScriptsLoaded = false;

  function loadFirebaseScripts(cb) {
    if (firebaseScriptsLoaded && window.firebase) { cb(); return; }
    const s1 = document.createElement("script");
    s1.src = "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js";
    s1.onload = () => {
      const s2 = document.createElement("script");
      s2.src = "https://www.gstatic.com/firebasejs/10.12.2/firebase-database-compat.js";
      s2.onload = () => { firebaseScriptsLoaded = true; cb(); };
      s2.onerror = () => toast("Não consegui carregar a sincronização (sem internet?)");
      document.head.appendChild(s2);
    };
    s1.onerror = () => toast("Não consegui carregar a sincronização (sem internet?)");
    document.head.appendChild(s1);
  }

  function parseFirebaseConfig(text) {
    const keys = ["apiKey", "authDomain", "databaseURL", "projectId", "storageBucket", "messagingSenderId", "appId"];
    const config = {};
    keys.forEach((k) => {
      const m = text.match(new RegExp(k + "\\s*:\\s*[\"']([^\"']+)[\"']"));
      if (m) config[k] = m[1];
    });
    return Object.keys(config).length ? config : null;
  }

  function updateSyncStatusUI() {
    const textEl = document.getElementById("syncStatusText");
    const boxEl = document.getElementById("syncStatusBox");
    const setupForm = document.getElementById("syncSetupForm");
    const disconnectBtn = document.getElementById("syncDisconnectBtn");
    if (!textEl) return;
    if (state.sync && state.sync.code) {
      textEl.textContent = `Conectado — código "${state.sync.code}"`;
      boxEl.firstElementChild.textContent = "🟢";
      setupForm.style.display = "none";
      disconnectBtn.style.display = "block";
    } else {
      textEl.textContent = "Sincronização não configurada";
      boxEl.firstElementChild.textContent = "⚪";
      setupForm.style.display = "block";
      disconnectBtn.style.display = "none";
    }
  }

  function connectSync(firebaseConfig, code, opts) {
    opts = opts || {};
    loadFirebaseScripts(() => {
      try {
        if (!window.firebase.apps || !window.firebase.apps.length) {
          window.firebase.initializeApp(firebaseConfig);
        }
        fbDbRef = window.firebase.database().ref("syncs/" + code);
        state.sync = { firebaseConfig, code, lastAppliedAt: (state.sync && state.sync.lastAppliedAt) || 0 };
        persistSyncConfigOnly();
        updateSyncStatusUI();
        attachSyncListener();
        if (!opts.skipInitialPull) {
          fbDbRef.once("value").then((snap) => {
            const remote = snap.val();
            if (remote) {
              applyRemoteState(remote);
              toast("Dados sincronizados a partir da nuvem ☁️");
            } else {
              pushToRemote(true);
              toast("Conectado! Este aparelho virou a fonte inicial de dados.");
            }
          });
        }
      } catch (err) {
        console.error(err);
        toast("Configuração do Firebase inválida — confira o que foi colado");
      }
    });
  }

  function persistSyncConfigOnly() {
    // salva só a config/código de sync, sem disparar novo push (evita loop)
    localStorage.setItem(STORAGE_KEYS.sync, JSON.stringify(state.sync));
  }

  function attachSyncListener() {
    if (!fbDbRef) return;
    fbDbRef.on("value", (snap) => {
      const remote = snap.val();
      if (!remote || !remote.updatedAt) return;
      if (remote.updatedAt === lastPushedAt) return; // eco do nosso próprio push
      if (remote.updatedAt <= (state.sync.lastAppliedAt || 0)) return;
      applyRemoteState(remote);
      toast("Dados atualizados de outro aparelho ☁️");
    });
  }

  function applyRemoteState(remote) {
    state.workouts = remote.workouts || [];
    state.exercises = remote.exercises && remote.exercises.length ? remote.exercises : ensureExerciseLibrary();
    state.measurements = remote.measurements || [];
    state.equipment = remote.equipment && remote.equipment.length ? remote.equipment : ensureEquipment();
    state.templates = remote.templates || [];
    state.settings = remote.settings || { unit: "kg" };
    saveJSON(STORAGE_KEYS.workouts, state.workouts);
    saveJSON(STORAGE_KEYS.exercises, state.exercises);
    saveJSON(STORAGE_KEYS.measurements, state.measurements);
    saveJSON(STORAGE_KEYS.equipment, state.equipment);
    saveJSON(STORAGE_KEYS.templates, state.templates);
    saveJSON(STORAGE_KEYS.settings, state.settings);
    state.sync.lastAppliedAt = remote.updatedAt;
    persistSyncConfigOnly();
    // re-renderiza a tela atual para refletir os dados novos — exceto em telas com
    // um treino/montagem em andamento, pra não perder o que a pessoa está digitando
    if (state.currentView !== "new-workout" && state.currentView !== "builder") {
      goto(state.currentView, { keepBuilderState: true });
    }
  }

  function pushToRemote(isInitialSeed) {
    if (!fbDbRef) return;
    const payload = {
      workouts: state.workouts,
      exercises: state.exercises,
      measurements: state.measurements,
      equipment: state.equipment,
      templates: state.templates,
      settings: state.settings,
      updatedAt: Date.now(),
    };
    lastPushedAt = payload.updatedAt;
    fbDbRef.set(payload).then(() => {
      state.sync.lastAppliedAt = payload.updatedAt;
      persistSyncConfigOnly();
    }).catch(() => {
      if (!isInitialSeed) toast("Sem conexão agora — vai sincronizar quando reconectar");
    });
  }

  function scheduleSyncPush() {
    if (!state.sync || !state.sync.code) return;
    if (!fbDbRef) return; // ainda conectando
    clearTimeout(syncPushTimer);
    syncPushTimer = setTimeout(() => pushToRemote(false), 700);
  }

  function disconnectSync() {
    if (fbDbRef) fbDbRef.off();
    fbDbRef = null;
    state.sync = null;
    localStorage.removeItem(STORAGE_KEYS.sync);
    updateSyncStatusUI();
    toast("Sincronização desconectada");
  }

  document.getElementById("generateSyncCodeBtn").addEventListener("click", () => {
    const code = "treino-" + Math.random().toString(36).slice(2, 8);
    document.getElementById("syncCodeInput").value = code;
  });
  document.getElementById("syncConnectBtn").addEventListener("click", () => {
    const configText = document.getElementById("syncConfigInput").value.trim();
    const code = document.getElementById("syncCodeInput").value.trim();
    if (!configText || !code) { toast("Cole a configuração e informe um código"); return; }
    const config = parseFirebaseConfig(configText);
    if (!config || !config.databaseURL) { toast("Não encontrei os campos esperados na configuração colada"); return; }
    connectSync(config, code);
  });
  document.getElementById("syncDisconnectBtn").addEventListener("click", () => {
    if (confirm("Desconectar a sincronização? Os dados continuam salvos neste aparelho.")) disconnectSync();
  });

  // reconecta automaticamente ao abrir o app, se já configurado antes
  if (state.sync && state.sync.firebaseConfig && state.sync.code) {
    connectSync(state.sync.firebaseConfig, state.sync.code, { skipInitialPull: false });
  }
  updateSyncStatusUI();

  /* ================================================================
     RELATÓRIO DE EVOLUÇÃO
     ================================================================ */
  function buildEvolutionReportHtml() {
    const sortedMeas = [...state.measurements].sort((a, b) => (a.date < b.date ? -1 : 1));
    const firstMeas = sortedMeas[0], lastMeas = sortedMeas[sortedMeas.length - 1];
    const strengthWorkouts = state.workouts.filter((w) => w.type === "strength");
    const cardioWorkouts = state.workouts.filter((w) => w.type === "cardio");
    const now = new Date();
    const last30 = new Date(now.getTime() - 30 * 86400000);
    const workoutsLast30 = state.workouts.filter((w) => new Date(w.date + "T00:00:00") >= last30).length;

    function measRow(label, key, unit) {
      if (!firstMeas || !lastMeas || !firstMeas[key] || !lastMeas[key]) return "";
      const delta = Math.round((lastMeas[key] - firstMeas[key]) * 10) / 10;
      const sign = delta > 0 ? "+" : "";
      const color = delta === 0 ? "#9aa1ae" : (key === "weight" ? (delta < 0 ? "#5ee6a8" : "#ff8a65") : "#9aa1ae");
      return `<tr><td>${label}</td><td>${firstMeas[key]}${unit}</td><td>${lastMeas[key]}${unit}</td><td style="color:${color};font-weight:700">${sign}${delta}${unit}</td></tr>`;
    }

    // progressão de carga: top exercícios por frequência, comparando primeira x última carga máxima
    const exerciseSeries = {};
    strengthWorkouts.slice().sort((a, b) => (a.date < b.date ? -1 : 1)).forEach((w) => {
      w.exercises.forEach((ex) => {
        if (!ex.sets.length) return;
        const maxW = Math.max(...ex.sets.map((s) => s.weight));
        if (!exerciseSeries[ex.name]) exerciseSeries[ex.name] = [];
        exerciseSeries[ex.name].push({ date: w.date, weight: maxW });
      });
    });
    const exerciseRows = Object.keys(exerciseSeries)
      .sort((a, b) => exerciseSeries[b].length - exerciseSeries[a].length)
      .slice(0, 6)
      .map((name) => {
        const series = exerciseSeries[name];
        const first = series[0].weight, last = series[series.length - 1].weight;
        const delta = Math.round((last - first) * 10) / 10;
        const sign = delta > 0 ? "+" : "";
        const color = delta > 0 ? "#5ee6a8" : delta < 0 ? "#ff8a65" : "#9aa1ae";
        return `<tr><td>${escapeHtml(name)}</td><td>${series.length}x</td><td>${first}${state.settings.unit}</td><td>${last}${state.settings.unit}</td><td style="color:${color};font-weight:700">${sign}${delta}${state.settings.unit}</td></tr>`;
      }).join("");

    const measSection = firstMeas
      ? `<table class="report-table">
          <thead><tr><th>Medida</th><th>Início (${fmtDateFull(firstMeas.date)})</th><th>Atual (${fmtDateFull(lastMeas.date)})</th><th>Variação</th></tr></thead>
          <tbody>
            ${measRow("Peso", "weight", state.settings.unit)}
            ${measRow("Cintura", "waist", "cm")}
            ${measRow("Quadril", "hip", "cm")}
            ${measRow("Peito", "chest", "cm")}
            ${measRow("Braço", "arm", "cm")}
            ${measRow("Coxa", "thigh", "cm")}
          </tbody>
        </table>`
      : `<p class="muted">Nenhuma medição registrada ainda.</p>`;

    const exerciseSection = exerciseRows
      ? `<table class="report-table">
          <thead><tr><th>Exercício</th><th>Registros</th><th>Carga inicial</th><th>Carga atual</th><th>Evolução</th></tr></thead>
          <tbody>${exerciseRows}</tbody>
        </table>`
      : `<p class="muted">Nenhum treino de musculação registrado ainda.</p>`;

    return `
      <div class="report-block">
        <h3>Resumo geral</h3>
        <p class="muted">${state.workouts.length} treinos no total (${strengthWorkouts.length} musculação, ${cardioWorkouts.length} cardio) • ${workoutsLast30} nos últimos 30 dias • sequência atual: ${computeStreak()} dias</p>
        <h3>Medidas corporais</h3>
        ${measSection}
        <h3>Progressão de carga (top exercícios)</h3>
        ${exerciseSection}
      </div>
    `;
  }

  document.getElementById("generateReportBtn").addEventListener("click", () => {
    const html = buildEvolutionReportHtml();
    document.getElementById("reportOutput").innerHTML = html;
    document.getElementById("reportActions").style.display = "flex";
  });

  function buildStandaloneReportDocument() {
    return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">
      <title>Relatório de Evolução — ${fmtDateFull(todayISO())}</title>
      <style>
        body{background:#0f1115;color:#eef0f4;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:24px;max-width:640px;margin:0 auto}
        h1{font-size:22px} h3{font-size:15px;margin-top:24px;color:#5ee6a8}
        table.report-table{width:100%;border-collapse:collapse;margin-top:10px;font-size:13px}
        table.report-table th,table.report-table td{padding:8px 6px;border-bottom:1px solid #262b36;text-align:left}
        .muted{color:#9aa1ae;font-size:13.5px}
      </style></head><body>
      <h1>📄 Relatório de Evolução — ${fmtDateFull(todayISO())}</h1>
      ${buildEvolutionReportHtml()}
      </body></html>`;
  }

  document.getElementById("downloadReportBtn").addEventListener("click", () => {
    const blob = new Blob([buildStandaloneReportDocument()], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `relatorio-evolucao-${todayISO()}.html`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById("shareReportBtn").addEventListener("click", async () => {
    const text = document.getElementById("reportOutput").innerText;
    if (navigator.share) {
      try { await navigator.share({ title: "Meu relatório de evolução", text }); } catch (e) {}
    } else {
      toast("Compartilhamento não suportado neste navegador — use 'Baixar relatório'");
    }
  });

  /* ================================================================
     LEMBRETES (banner no app + arquivo .ics para Calendário/Lembretes)
     ================================================================ */
  function renderReminderBanner() {
    const banner = document.getElementById("reminderBanner");
    if (!state.workouts.length) { banner.style.display = "none"; return; }
    const lastWorkout = [...state.workouts].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    const daysSince = Math.floor((new Date(todayISO()) - new Date(lastWorkout.date)) / 86400000);
    if (daysSince >= 3) {
      banner.style.display = "flex";
      banner.innerHTML = `<span style="font-size:20px">⏰</span><span>Você não treina há ${daysSince} dias. Bora hoje?</span>`;
    } else {
      banner.style.display = "none";
    }
  }

  const reminderSelectedDays = new Set(["1", "3", "5"]); // seg/qua/sex por padrão
  function renderReminderChips() {
    document.querySelectorAll("#reminderDaysChips .chip").forEach((chip) => {
      chip.classList.toggle("active", reminderSelectedDays.has(chip.dataset.day));
      chip.addEventListener("click", () => {
        if (reminderSelectedDays.has(chip.dataset.day)) reminderSelectedDays.delete(chip.dataset.day);
        else reminderSelectedDays.add(chip.dataset.day);
        chip.classList.toggle("active");
      });
    });
  }
  renderReminderChips();

  function buildIcsReminder(days, time) {
    const [hh, mm] = time.split(":").map(Number);
    const dayNames = { 0: "SU", 1: "MO", 2: "TU", 3: "WE", 4: "TH", 5: "FR", 6: "SA" };
    const byDay = [...days].map((d) => dayNames[d]).join(",");
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0);
    const pad = (n) => String(n).padStart(2, "0");
    const dt = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
    return `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Evolucao//Treino//PT
BEGIN:VEVENT
UID:evolucao-treino-${uid()}@evolucao.app
DTSTAMP:${dt(now)}
DTSTART:${dt(start)}
DURATION:PT30M
RRULE:FREQ=WEEKLY;BYDAY=${byDay}
SUMMARY:🏋️ Hora do treino!
DESCRIPTION:Lembrete gerado pelo app Evolução — não deixe sua sequência quebrar.
BEGIN:VALARM
ACTION:DISPLAY
DESCRIPTION:Hora do treino!
TRIGGER:-PT0M
END:VALARM
END:VEVENT
END:VCALENDAR`;
  }

  document.getElementById("downloadReminderBtn").addEventListener("click", () => {
    if (!reminderSelectedDays.size) { toast("Selecione ao menos um dia"); return; }
    const time = document.getElementById("reminderTimeInput").value || "18:00";
    const ics = buildIcsReminder(reminderSelectedDays, time);
    const blob = new Blob([ics], { type: "text/calendar" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "lembrete-treino.ics";
    a.click();
    URL.revokeObjectURL(url);
    toast("Abra o arquivo baixado para adicionar ao Calendário/Lembretes");
  });

  /* ================================================================
     SERVICE WORKER (offline / instalável)
     ================================================================ */
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch((err) => console.warn("SW falhou:", err));
    });
  }

  /* ---------------- Init ---------------- */
  goto("dashboard");
})();
