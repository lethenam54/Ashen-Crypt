(function () {
  "use strict";

  const SAVE_KEY = "ashen_crypt_v1";
  const MAX_STREAK = 3;
  const CONFIRM_TIMEOUT_MS = 3500;
  const STORY_DEFAULT_MS = 3800;

  // Ad monetization hook (disabled by default; swap enabled=true when SDK wired)
  window.AdHooks = {
    enabled: false,
    showRewarded(placement, onReward, onFail) {
      if (!this.enabled) {
        onFail && onFail("disabled");
        return;
      }
    }
  };

  let save = null;
  let activeTab = "atk";
  let els = {};
  let dynamicEls = {};
  let lastHudSig = {};

  let storyTimer = null;
  let toastTimer = null;
  let resetTabTimer = null;
  let resetTabConfirming = false;
  let resetSaveTimer = null;
  let resetSaveConfirming = false;
  let retryGuardUntil = 0;
  let runActive = false;
  let isPaused = false;
  let isStarting = false;
  let lastRunContext = null;
  let initialized = false;

  // ---------------------------------------------------------------------------
  // Save / Load & Migration
  // ---------------------------------------------------------------------------
  function defaultSave() {
    return {
      shards: 0,
      unlockedStage: 1,
      selectedStage: 1,
      clearedStages: [],
      ranks: {},
      branches: {},
      spent: {},
      streak: 0,
      runs: 0,
      totalKills: 0,
      seenPrologue: false,
      muted: false
    };
  }

  function toNonNegInt(val, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, Math.floor(n));
  }

  function migrateSave(raw) {
    const base = defaultSave();
    if (!raw || typeof raw !== "object") return base;

    const maxStage = (window.DATA && Array.isArray(window.DATA.STAGES) && window.DATA.STAGES.length) || 10;

    base.shards = toNonNegInt(raw.shards, 0);
    base.unlockedStage = Math.min(maxStage, Math.max(1, toNonNegInt(raw.unlockedStage, 1)));
    base.selectedStage = Math.min(base.unlockedStage, Math.max(1, toNonNegInt(raw.selectedStage, 1)));

    if (Array.isArray(raw.clearedStages)) {
      const seen = {};
      const cleaned = [];
      for (let i = 0; i < raw.clearedStages.length; i++) {
        const s = toNonNegInt(raw.clearedStages[i], 0);
        if (s >= 1 && s <= maxStage && !seen[s]) {
          seen[s] = true;
          cleaned.push(s);
        }
      }
      cleaned.sort((a, b) => a - b);
      base.clearedStages = cleaned;
    }

    if (raw.ranks && typeof raw.ranks === "object" && !Array.isArray(raw.ranks)) {
      const keys = Object.keys(raw.ranks);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const v = toNonNegInt(raw.ranks[k], 0);
        const def = findUpgrade(k);
        base.ranks[k] = def ? Math.min(def.max, v) : v;
      }
    }

    if (raw.branches && typeof raw.branches === "object" && !Array.isArray(raw.branches)) {
      const keys = Object.keys(raw.branches);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const b = raw.branches[k];
        if (b === "A" || b === "B") base.branches[k] = b;
      }
    }

    if (raw.spent && typeof raw.spent === "object" && !Array.isArray(raw.spent)) {
      const keys = Object.keys(raw.spent);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        base.spent[k] = toNonNegInt(raw.spent[k], 0);
      }
    }

    base.streak = Math.min(MAX_STREAK, toNonNegInt(raw.streak, 0));
    base.runs = toNonNegInt(raw.runs, 0);
    base.totalKills = toNonNegInt(raw.totalKills, 0);
    base.seenPrologue = Boolean(raw.seenPrologue);
    base.muted = Boolean(raw.muted);

    return base;
  }

  function loadSave() {
    try {
      const raw = window.localStorage.getItem(SAVE_KEY);
      if (!raw) return defaultSave();
      return migrateSave(JSON.parse(raw));
    } catch (_) {
      return defaultSave();
    }
  }

  function persistSave() {
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch (_) {
      // Ignore storage quota/privacy mode failures
    }
  }

  // ---------------------------------------------------------------------------
  // Data Helpers
  // ---------------------------------------------------------------------------
  function getStage(stageId) {
    const stages = (window.DATA && window.DATA.STAGES) || [];
    for (let i = 0; i < stages.length; i++) {
      if (stages[i].id === stageId) return stages[i];
    }
    return stages[0] || { id: 1, name: "Outer Cloister", duration: 15, rushSec: 5, bossId: null, firstClearBonus: 10 };
  }

  function findUpgrade(id) {
    const ups = (window.DATA && window.DATA.UPGRADES) || [];
    for (let i = 0; i < ups.length; i++) {
      if (ups[i].id === id) return ups[i];
    }
    return null;
  }

  function findTab(tabId) {
    const tabs = (window.DATA && window.DATA.TABS) || [];
    for (let i = 0; i < tabs.length; i++) {
      if (tabs[i].id === tabId) return tabs[i];
    }
    return null;
  }

  function hasCleared(stageId) {
    return save.clearedStages.indexOf(stageId) !== -1;
  }

  function isTabUnlocked(tabId) {
    if (tabId === "atk" || tabId === "def") return true;
    if (tabId === "arc") return hasCleared(2) || save.unlockedStage >= 3;
    if (tabId === "sum") return hasCleared(4) || save.unlockedStage >= 5;
    const t = findTab(tabId);
    return t ? save.unlockedStage >= t.unlockedAt : true;
  }

  function tabUnlockRequirement(tabId) {
    if (tabId === "arc") return 2;
    if (tabId === "sum") return 4;
    const t = findTab(tabId);
    return t ? Math.max(1, t.unlockedAt - 1) : 0;
  }

  function playSfx(name) {
    if (save && save.muted) return;
    if (window.Game && typeof window.Game.playSfx === "function") {
      try {
        window.Game.playSfx(name);
      } catch (_) {}
    }
  }

  function clamp(n, min, max) {
    return n < min ? min : n > max ? max : n;
  }

  function formatNumber(n) {
    return Math.floor(Number(n) || 0).toLocaleString("en-US");
  }

  function setTextIfChanged(el, key, value) {
    if (!el) return;
    if (lastHudSig[key] !== value) {
      lastHudSig[key] = value;
      el.textContent = value;
    }
  }

  function makeShardGem() {
    const gem = document.createElement("span");
    gem.className = "shard-gem";
    gem.setAttribute("aria-hidden", "true");
    return gem;
  }

  // ---------------------------------------------------------------------------
  // DOM Caching & Dynamic Helpers (Toast + Pause Modal + Second Stage Badge)
  // ---------------------------------------------------------------------------
  function cacheElements() {
    const byId = (id) => document.getElementById(id);
    els = {
      app: byId("app"),
      hud: byId("hud"),
      hudStage: byId("hudStage"),
      hudRush: byId("hudRush"),
      hudTimer: byId("hudTimer"),
      btnMute: byId("btnMute"),
      btnPause: byId("btnPause"),
      hudHpFill: byId("hudHpFill"),
      hudShieldFill: byId("hudShieldFill"),
      hudHpText: byId("hudHpText"),
      hudShards: byId("hudShards"),
      hudStreak: byId("hudStreak"),
      bossBar: byId("bossBar"),
      bossName: byId("bossName"),
      bossEpithet: byId("bossEpithet"),
      bossPhase: byId("bossPhase"),
      bossHpFill: byId("bossHpFill"),
      bossShieldFill: byId("bossShieldFill"),
      bossHpText: byId("bossHpText"),
      storyBanner: byId("storyBanner"),
      storyTitle: byId("storyTitle"),
      storyLine: byId("storyLine"),
      gustBadge: byId("gustBadge"),
      gustArrow: byId("gustArrow"),
      orbBuffs: byId("orbBuffs"),
      dashBtn: byId("dashBtn"),
      dashRingFill: byId("dashRingFill"),
      dashCdText: byId("dashCdText"),

      hubOverlay: byId("hubOverlay"),
      hubShards: byId("hubShards"),
      hubStreak: byId("hubStreak"),
      hubStreakText: byId("hubStreakText"),
      btnSettings: byId("btnSettings"),
      btnStagePrev: byId("btnStagePrev"),
      btnStageNext: byId("btnStageNext"),
      stageLabel: byId("stageLabel"),
      stageBadge: byId("stageBadge"),
      stageName: byId("stageName"),
      biomeTag: byId("biomeTag"),
      synergyRow: byId("synergyRow"),
      tabBar: byId("tabBar"),
      upgradeGrid: byId("upgradeGrid"),
      btnResetTab: byId("btnResetTab"),
      btnDescend: byId("btnDescend"),

      prologueModal: byId("prologueModal"),
      prologueText: byId("prologueText"),
      btnPrologueDescend: byId("btnPrologueDescend"),

      resultModal: byId("resultModal"),
      resultStage: byId("resultStage"),
      resultTitle: byId("resultTitle"),
      resTime: byId("resTime"),
      resKills: byId("resKills"),
      resRaw: byId("resRaw"),
      resKept: byId("resKept"),
      resBonusBox: byId("resBonusBox"),
      resBonus: byId("resBonus"),
      resultProgressWrap: byId("resultProgressWrap"),
      resultProgressLabel: byId("resultProgressLabel"),
      resultProgressText: byId("resultProgressText"),
      resultProgressFill: byId("resultProgressFill"),
      nearMissBox: byId("nearMissBox"),
      nearMissText: byId("nearMissText"),
      adSaveShards: byId("adSaveShards"),
      adDoubleShards: byId("adDoubleShards"),
      btnRetry: byId("btnRetry"),
      btnResultHub: byId("btnResultHub"),

      settingsModal: byId("settingsModal"),
      btnCloseSettings: byId("btnCloseSettings"),
      btnSettingsMute: byId("btnSettingsMute"),
      settingsMuteState: byId("settingsMuteState"),
      btnResetSave: byId("btnResetSave"),
      resetSaveLabel: byId("resetSaveLabel")
    };

    // Optional second badge so cleared Boss stages show BOTH "Boss" and "50% FARM"
    if (els.stageBadge && els.stageBadge.parentElement && !dynamicEls.stageFarmBadge) {
      const existing = document.getElementById("stageFarmBadge");
      if (existing) {
        dynamicEls.stageFarmBadge = existing;
      } else {
        const farmBadge = document.createElement("span");
        farmBadge.id = "stageFarmBadge";
        farmBadge.className = "stage-badge is-farm hidden";
        farmBadge.textContent = "50% FARM";
        els.stageBadge.parentElement.appendChild(farmBadge);
        dynamicEls.stageFarmBadge = farmBadge;
      }
    }

    ensureToast();
    ensurePauseModal();
  }

  function ensureToast() {
    if (dynamicEls.toast) return;
    const host = els.app || document.body;
    const toast = document.createElement("div");
    toast.id = "uiToast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    toast.className = "hidden";
    toast.style.position = "absolute";
    toast.style.left = "50%";
    toast.style.bottom = "78px";
    toast.style.transform = "translateX(-50%)";
    toast.style.zIndex = "60";
    toast.style.maxWidth = "88%";
    toast.style.padding = "7px 14px";
    toast.style.borderRadius = "999px";
    toast.style.background = "rgba(18, 13, 25, 0.96)";
    toast.style.border = "1px solid rgba(200, 155, 60, 0.55)";
    toast.style.color = "#f2e6ca";
    toast.style.fontSize = "0.78rem";
    toast.style.fontWeight = "700";
    toast.style.letterSpacing = "0.02em";
    toast.style.textAlign = "center";
    toast.style.whiteSpace = "nowrap";
    toast.style.overflow = "hidden";
    toast.style.textOverflow = "ellipsis";
    toast.style.boxShadow = "0 8px 24px rgba(0, 0, 0, 0.65)";
    toast.style.pointerEvents = "none";
    host.appendChild(toast);
    dynamicEls.toast = toast;
  }

  function showToast(msg, ms) {
    ensureToast();
    if (!dynamicEls.toast) return;
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    dynamicEls.toast.textContent = msg;
    dynamicEls.toast.classList.remove("hidden");
    toastTimer = setTimeout(() => {
      dynamicEls.toast.classList.add("hidden");
      toastTimer = null;
    }, typeof ms === "number" ? ms : 2200);
  }

  function ensurePauseModal() {
    if (dynamicEls.pauseModal) return;
    const host = els.app || document.body;
    const existing = document.getElementById("pauseModal");
    if (existing) {
      dynamicEls.pauseModal = existing;
      dynamicEls.btnResume = document.getElementById("btnResume");
      dynamicEls.btnAbort = document.getElementById("btnAbort");
      return;
    }

    const backdrop = document.createElement("div");
    backdrop.id = "pauseModal";
    backdrop.className = "modal-backdrop hidden";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.setAttribute("aria-labelledby", "pauseTitle");

    const card = document.createElement("div");
    card.className = "modal-card";

    const title = document.createElement("h2");
    title.id = "pauseTitle";
    title.className = "modal-title";
    title.textContent = "Paused";

    const actions = document.createElement("div");
    actions.className = "result-actions";

    const btnResume = document.createElement("button");
    btnResume.id = "btnResume";
    btnResume.type = "button";
    btnResume.className = "btn-retry";
    btnResume.textContent = "Resume";

    const btnAbort = document.createElement("button");
    btnAbort.id = "btnAbort";
    btnAbort.type = "button";
    btnAbort.className = "btn-hub";
    btnAbort.textContent = "Abort";

    actions.appendChild(btnResume);
    actions.appendChild(btnAbort);
    card.appendChild(title);
    card.appendChild(actions);
    backdrop.appendChild(card);
    host.appendChild(backdrop);

    dynamicEls.pauseModal = backdrop;
    dynamicEls.btnResume = btnResume;
    dynamicEls.btnAbort = btnAbort;
  }

  // ---------------------------------------------------------------------------
  // Mute / Pause / Abort / Stage Start
  // ---------------------------------------------------------------------------
  function syncMuteUi() {
    const muted = Boolean(save && save.muted);
    if (els.btnMute) {
      els.btnMute.classList.toggle("is-muted", muted);
      els.btnMute.setAttribute("aria-pressed", muted ? "true" : "false");
    }
    if (els.settingsMuteState) {
      els.settingsMuteState.textContent = muted ? "MUTED" : "ON";
      els.settingsMuteState.classList.toggle("is-off", muted);
    }
  }

  function toggleMute() {
    save.muted = !save.muted;
    persistSave();
    syncMuteUi();
    if (window.Game && typeof window.Game.setMuted === "function") {
      try {
        window.Game.setMuted(save.muted);
      } catch (_) {}
    }
    if (!save.muted) playSfx("click");
  }

  function setPaused(paused) {
    if (!runActive && paused) return;
    isPaused = Boolean(paused);
    if (els.btnPause) {
      els.btnPause.classList.toggle("is-paused", isPaused);
      els.btnPause.setAttribute("aria-pressed", isPaused ? "true" : "false");
    }
    if (dynamicEls.pauseModal) {
      dynamicEls.pauseModal.classList.toggle("hidden", !isPaused);
    }
    if (window.Game && typeof window.Game.pause === "function") {
      try {
        window.Game.pause(isPaused);
      } catch (_) {}
    }
  }

  function abortRunToHub() {
    playSfx("click");
    setPaused(false);
    runActive = false;
    hideStoryBanner();
    if (window.Game && typeof window.Game.abortToHub === "function") {
      try {
        window.Game.abortToHub();
      } catch (_) {}
    }
    openHub();
  }

  function resetHudDisplay(stageId) {
    lastHudSig = {};
    const stage = getStage(stageId);
    const stats = window.DATA && typeof window.DATA.computeStats === "function"
      ? window.DATA.computeStats(save)
      : { maxHp: 100, bonusNormalSec: 0, bonusBossSec: 0 };
    const totalDur = stage.bossId
      ? stage.duration + (stats.bonusBossSec || 0)
      : stage.duration + (stage.rushSec || 0) + (stats.bonusNormalSec || 0);

    setTextIfChanged(els.hudStage, "stage", `S${stage.id} · ${stage.name}`);
    setTextIfChanged(els.hudTimer, "timer", `${totalDur.toFixed(1)}s`);
    if (els.hudTimer) els.hudTimer.classList.remove("is-urgent", "is-purge");
    if (els.hudRush) els.hudRush.classList.add("hidden");
    if (els.gustBadge) els.gustBadge.classList.add("hidden");
    if (els.hudHpFill) els.hudHpFill.style.width = "100%";
    if (els.hudShieldFill) els.hudShieldFill.style.width = "0%";
    setTextIfChanged(els.hudHpText, "hpText", `${stats.maxHp} / ${stats.maxHp}`);
    setTextIfChanged(els.hudShards, "shards", "0");

    if (els.hudStreak) {
      const pct = (save.streak || 0) * 10;
      els.hudStreak.classList.toggle("hidden", pct <= 0);
      setTextIfChanged(els.hudStreak, "streak", `+${pct}%`);
    }

    if (els.bossBar) els.bossBar.classList.add("hidden");
    if (els.orbBuffs) els.orbBuffs.innerHTML = "";
    if (els.dashBtn) {
      els.dashBtn.classList.remove("is-cooldown");
      els.dashBtn.setAttribute("aria-disabled", "false");
    }
    if (els.dashRingFill) els.dashRingFill.style.strokeDashoffset = "0";
    if (els.dashCdText) {
      els.dashCdText.textContent = "";
      els.dashCdText.classList.add("hidden");
    }
    hideStoryBanner();
    syncMuteUi();
    if (els.btnPause) els.btnPause.classList.remove("is-paused");
    if (dynamicEls.pauseModal) dynamicEls.pauseModal.classList.add("hidden");
  }

  function startRun(stageId) {
    if (isStarting) return;
    isStarting = true;
    setTimeout(() => { isStarting = false; }, 180);

    const targetId = clamp(toNonNegInt(stageId, save.selectedStage), 1, save.unlockedStage);
    save.selectedStage = targetId;
    persistSave();

    clearResetTabConfirm();
    clearResetSaveConfirm();
    lastRunContext = null;
    isPaused = false;
    runActive = true;

    if (els.hubOverlay) els.hubOverlay.classList.add("hidden");
    if (els.resultModal) els.resultModal.classList.add("hidden");
    if (els.prologueModal) els.prologueModal.classList.add("hidden");
    if (els.settingsModal) els.settingsModal.classList.add("hidden");
    if (els.hud) els.hud.classList.remove("hidden");

    resetHudDisplay(targetId);

    if (window.Game && typeof window.Game.startStage === "function") {
      const statsSnapshot = window.DATA && typeof window.DATA.computeStats === "function"
        ? window.DATA.computeStats(save)
        : {};
      try {
        window.Game.startStage(targetId, statsSnapshot);
      } catch (err) {
        runActive = false;
        openHub();
        showToast("Failed to start stage");
        console.error(err);
      }
    } else {
      runActive = false;
      openHub();
      showToast("Game engine unavailable");
    }
  }

  function openHub() {
    runActive = false;
    isPaused = false;
    clearResetTabConfirm();
    if (els.hud) els.hud.classList.add("hidden");
    if (els.resultModal) els.resultModal.classList.add("hidden");
    if (dynamicEls.pauseModal) dynamicEls.pauseModal.classList.add("hidden");
    if (els.hubOverlay) els.hubOverlay.classList.remove("hidden");
    if (!isTabUnlocked(activeTab)) activeTab = "atk";
    renderHub();
  }

  // ---------------------------------------------------------------------------
  // Hub Rendering
  // ---------------------------------------------------------------------------
  function renderHub() {
    renderHeader();
    renderStageSelector();
    renderSynergies();
    renderTabs();
    renderUpgradeGrid();
    renderResetTabButton();
  }

  function renderHeader() {
    if (els.hubShards) els.hubShards.textContent = formatNumber(save.shards);
    const streak = clamp(save.streak || 0, 0, MAX_STREAK);
    if (els.hubStreakText) els.hubStreakText.textContent = `+${streak * 10}%`;
    if (els.hubStreak) els.hubStreak.classList.toggle("is-zero", streak === 0);
    syncMuteUi();
  }

  function renderStageSelector() {
    const stages = (window.DATA && window.DATA.STAGES) || [];
    const maxUnlocked = Math.min(stages.length || 10, Math.max(1, save.unlockedStage));
    save.selectedStage = clamp(save.selectedStage, 1, maxUnlocked);
    const stage = getStage(save.selectedStage);
    const isBoss = Boolean(stage.bossId) || stage.id === 5 || stage.id === 10;
    const cleared = hasCleared(stage.id);

    if (els.stageLabel) els.stageLabel.textContent = `Stage ${stage.id}`;
    if (els.stageName) els.stageName.textContent = stage.name;
    if (els.biomeTag && window.DATA && typeof window.DATA.getBiome === "function") {
      const biome = window.DATA.getBiome(stage.id);
      if (biome) {
        els.biomeTag.textContent = biome.name;
        els.biomeTag.classList.toggle("is-cinder", biome.id === 1);
      }
    }
    if (els.btnStagePrev) els.btnStagePrev.disabled = stage.id <= 1;
    if (els.btnStageNext) els.btnStageNext.disabled = stage.id >= maxUnlocked;

    if (els.stageBadge) {
      els.stageBadge.className = "stage-badge";
      if (isBoss) {
        els.stageBadge.classList.add("is-boss");
        els.stageBadge.textContent = "Boss";
      } else if (cleared) {
        els.stageBadge.classList.add("is-farm");
        els.stageBadge.textContent = "50% FARM";
      } else {
        els.stageBadge.classList.add("hidden");
      }
    }

    if (dynamicEls.stageFarmBadge) {
      if (isBoss && cleared) {
        dynamicEls.stageFarmBadge.classList.remove("hidden");
      } else {
        dynamicEls.stageFarmBadge.classList.add("hidden");
      }
    }
  }

  function renderSynergies() {
    if (!els.synergyRow) return;
    const allSyns = (window.DATA && window.DATA.SYNERGIES) || [];
    const activeList = window.DATA && typeof window.DATA.getActiveSynergies === "function"
      ? window.DATA.getActiveSynergies(save)
      : [];
    const activeIds = {};
    for (let i = 0; i < activeList.length; i++) {
      activeIds[activeList[i].id] = true;
    }

    els.synergyRow.innerHTML = "";
    for (let i = 0; i < allSyns.length; i++) {
      const s = allSyns[i];
      const active = Boolean(activeIds[s.id]);
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = active ? "synergy-chip is-active" : "synergy-chip";
      chip.setAttribute("aria-pressed", active ? "true" : "false");

      const reqText = s.reqs
        .map((rq) => {
          const u = findUpgrade(rq.id);
          const cur = save.ranks[rq.id] || 0;
          return `${u ? u.name : rq.id} ${cur}/${rq.min}`;
        })
        .join(" + ");
      chip.title = `${s.name}: ${s.desc} (${reqText})`;

      const dot = document.createElement("span");
      dot.className = "synergy-dot";
      dot.setAttribute("aria-hidden", "true");

      const label = document.createElement("span");
      label.textContent = s.name;

      chip.appendChild(dot);
      chip.appendChild(label);
      chip.addEventListener("click", () => {
        playSfx("click");
        const prefix = active ? "ACTIVE" : reqText;
        showToast(`${s.name} · ${prefix} — ${s.desc}`, 3000);
      });

      els.synergyRow.appendChild(chip);
    }
  }

  function renderTabs() {
    if (!els.tabBar) return;
    const btns = els.tabBar.querySelectorAll(".tab-btn");
    for (let i = 0; i < btns.length; i++) {
      const btn = btns[i];
      const tabId = btn.getAttribute("data-tab");
      const unlocked = isTabUnlocked(tabId);
      const selected = tabId === activeTab;

      btn.classList.toggle("active", selected);
      btn.classList.toggle("is-locked", !unlocked);
      btn.setAttribute("aria-selected", selected ? "true" : "false");
      btn.setAttribute("aria-disabled", unlocked ? "false" : "true");

      const lockEl = btn.querySelector(".tab-lock");
      if (lockEl) lockEl.classList.toggle("hidden", unlocked);
    }
  }

  function renderUpgradeGrid() {
    if (!els.upgradeGrid) return;
    els.upgradeGrid.innerHTML = "";

    if (!isTabUnlocked(activeTab)) {
      const reqStage = tabUnlockRequirement(activeTab);
      const tab = findTab(activeTab);
      const banner = document.createElement("div");
      banner.className = "tab-locked-banner";
      const strong = document.createElement("strong");
      strong.textContent = `${tab ? tab.name : activeTab.toUpperCase()} Locked`;
      const p = document.createElement("span");
      p.textContent = `Clear Stage ${reqStage} to unlock this upgrade tree.`;
      banner.appendChild(strong);
      banner.appendChild(p);
      els.upgradeGrid.appendChild(banner);
      return;
    }

    const ups = (window.DATA && window.DATA.UPGRADES) || [];
    for (let i = 0; i < ups.length; i++) {
      const u = ups[i];
      if (u.tab !== activeTab) continue;
      els.upgradeGrid.appendChild(buildUpgradeCard(u));
    }
  }

  function buildUpgradeCard(u) {
    const rank = save.ranks[u.id] || 0;
    const isMax = rank >= u.max;
    const chosenBranch = save.branches[u.id] || null;
    const cost = isMax ? null : window.DATA.getUpgradeCost(save, u.id);
    const awakenCost = isMax && !chosenBranch ? window.DATA.getAwakenCost(save, u.id) : null;
    const affordable = !isMax && cost !== null && save.shards >= cost;
    const awakenAffordable = awakenCost !== null && save.shards >= awakenCost;

    const card = document.createElement("div");
    card.className = "upgrade-card";
    if (chosenBranch) {
      card.classList.add("is-maxed", "is-awakened");
    } else if (isMax) {
      card.classList.add("is-maxed");
    } else if (affordable) {
      card.classList.add("is-affordable");
    }

    // Head
    const head = document.createElement("div");
    head.className = "up-head";
    const nameEl = document.createElement("span");
    nameEl.className = "up-name";
    nameEl.textContent = u.name;
    const rankEl = document.createElement("span");
    rankEl.className = "up-rank";
    rankEl.textContent = `${rank}/${u.max}`;
    head.appendChild(nameEl);
    head.appendChild(rankEl);
    card.appendChild(head);

    // Progress bar
    const bar = document.createElement("div");
    bar.className = "up-bar";
    const fill = document.createElement("div");
    fill.className = "up-bar-fill";
    fill.style.width = `${Math.round((rank / u.max) * 100)}%`;
    bar.appendChild(fill);
    card.appendChild(bar);

    // Description
    const desc = document.createElement("p");
    desc.className = "up-desc";
    desc.textContent = u.desc;
    card.appendChild(desc);

    // Milestone pill
    if (u.milestone) {
      const ms = document.createElement("div");
      const reached = rank >= u.milestone.rank;
      ms.className = reached ? "up-milestone is-reached" : "up-milestone";
      ms.textContent = u.milestone.desc;
      card.appendChild(ms);
    }

    // Footer action area
    const footer = document.createElement("div");
    footer.className = "up-footer";

    if (!isMax) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = affordable ? "up-cost-btn" : "up-cost-btn is-disabled";
      btn.disabled = !affordable;
      btn.appendChild(makeShardGem());
      const costSpan = document.createElement("span");
      costSpan.textContent = formatNumber(cost);
      btn.appendChild(costSpan);
      btn.addEventListener("click", () => buyUpgrade(u.id));
      footer.appendChild(btn);
    } else if (!chosenBranch) {
      const picker = document.createElement("div");
      picker.className = "awaken-picker";

      const costLabel = document.createElement("div");
      costLabel.className = "awaken-cost-label";
      const labelTxt = document.createElement("span");
      labelTxt.textContent = "Awaken";
      costLabel.appendChild(labelTxt);
      costLabel.appendChild(makeShardGem());
      const costNum = document.createElement("span");
      costNum.textContent = formatNumber(awakenCost);
      costLabel.appendChild(costNum);
      picker.appendChild(costLabel);

      const btns = document.createElement("div");
      btns.className = "awaken-btns";

      const btnA = document.createElement("button");
      btnA.type = "button";
      btnA.className = "awaken-btn";
      btnA.disabled = !awakenAffordable;
      btnA.title = u.branchA.desc;
      const tagA = document.createElement("span");
      tagA.className = "awaken-btn-tag";
      tagA.textContent = "A";
      const nameA = document.createElement("span");
      nameA.textContent = u.branchA.name;
      btnA.appendChild(tagA);
      btnA.appendChild(nameA);
      btnA.addEventListener("click", () => awakenUpgrade(u.id, "A"));

      const btnB = document.createElement("button");
      btnB.type = "button";
      btnB.className = "awaken-btn branch-b";
      btnB.disabled = !awakenAffordable;
      btnB.title = u.branchB.desc;
      const tagB = document.createElement("span");
      tagB.className = "awaken-btn-tag";
      tagB.textContent = "B";
      const nameB = document.createElement("span");
      nameB.textContent = u.branchB.name;
      btnB.appendChild(tagB);
      btnB.appendChild(nameB);
      btnB.addEventListener("click", () => awakenUpgrade(u.id, "B"));

      btns.appendChild(btnA);
      btns.appendChild(btnB);
      picker.appendChild(btns);
      footer.appendChild(picker);
    } else {
      const branchInfo = chosenBranch === "A" ? u.branchA : u.branchB;
      const badge = document.createElement("div");
      badge.className = chosenBranch === "B" ? "awaken-chosen is-b" : "awaken-chosen";
      badge.title = branchInfo ? branchInfo.desc : "";
      badge.textContent = `${chosenBranch}: ${branchInfo ? branchInfo.name : ""}`;
      footer.appendChild(badge);
    }

    card.appendChild(footer);
    return card;
  }

  function buyUpgrade(id) {
    const u = findUpgrade(id);
    if (!u || !isTabUnlocked(u.tab)) return;
    const rank = save.ranks[id] || 0;
    if (rank >= u.max) return;

    const cost = window.DATA.getUpgradeCost(save, id);
    if (cost === null || save.shards < cost) return;

    clearResetTabConfirm();
    save.shards -= cost;
    save.spent[id] = (save.spent[id] || 0) + cost;
    save.ranks[id] = rank + 1;
    persistSave();
    playSfx("click");
    renderHub();
  }

  function awakenUpgrade(id, branch) {
    if (branch !== "A" && branch !== "B") return;
    const u = findUpgrade(id);
    if (!u || !isTabUnlocked(u.tab)) return;
    if ((save.ranks[id] || 0) < u.max) return;
    if (save.branches[id]) return;

    const cost = window.DATA.getAwakenCost(save, id);
    if (!cost || save.shards < cost) return;

    clearResetTabConfirm();
    save.shards -= cost;
    save.spent[id] = (save.spent[id] || 0) + cost;
    save.branches[id] = branch;
    persistSave();
    playSfx("click");
    const chosen = branch === "A" ? u.branchA : u.branchB;
    showToast(`Awakened: ${chosen.name} — ${chosen.desc}`, 2600);
    renderHub();
  }

  function getTabRefundInfo(tabId) {
    const ups = (window.DATA && window.DATA.UPGRADES) || [];
    let spentSum = 0;
    let hasAny = false;
    for (let i = 0; i < ups.length; i++) {
      const u = ups[i];
      if (u.tab !== tabId) continue;
      spentSum += save.spent[u.id] || 0;
      if ((save.ranks[u.id] || 0) > 0 || save.branches[u.id]) hasAny = true;
    }
    return {
      spentSum,
      refund: Math.floor(spentSum * 0.80),
      hasAny
    };
  }

  function clearResetTabConfirm() {
    resetTabConfirming = false;
    if (resetTabTimer) {
      clearTimeout(resetTabTimer);
      resetTabTimer = null;
    }
    renderResetTabButton();
  }

  function renderResetTabButton() {
    if (!els.btnResetTab) return;
    const unlocked = isTabUnlocked(activeTab);
    const info = getTabRefundInfo(activeTab);
    els.btnResetTab.disabled = !unlocked || (!info.hasAny && info.spentSum <= 0);
    if (resetTabConfirming) {
      els.btnResetTab.textContent = `Confirm? +${formatNumber(info.refund)}`;
      els.btnResetTab.style.borderColor = "#e03c58";
      els.btnResetTab.style.background = "rgba(179, 38, 61, 0.34)";
      els.btnResetTab.style.color = "#ffd0d8";
    } else {
      els.btnResetTab.textContent = info.refund > 0
        ? `Reset Tab (+${formatNumber(info.refund)})`
        : "Reset Tab (80%)";
      els.btnResetTab.style.borderColor = "";
      els.btnResetTab.style.background = "";
      els.btnResetTab.style.color = "";
    }
  }

  function handleResetTabClick() {
    if (!isTabUnlocked(activeTab)) return;
    const info = getTabRefundInfo(activeTab);
    if (!info.hasAny && info.spentSum <= 0) return;

    playSfx("click");
    if (!resetTabConfirming) {
      resetTabConfirming = true;
      renderResetTabButton();
      resetTabTimer = setTimeout(clearResetTabConfirm, CONFIRM_TIMEOUT_MS);
      return;
    }

    const ups = (window.DATA && window.DATA.UPGRADES) || [];
    for (let i = 0; i < ups.length; i++) {
      const u = ups[i];
      if (u.tab !== activeTab) continue;
      save.ranks[u.id] = 0;
      delete save.branches[u.id];
      save.spent[u.id] = 0;
    }
    save.shards += info.refund;
    persistSave();
    clearResetTabConfirm();
    showToast(`Refunded ${formatNumber(info.refund)} Shards`);
    renderHub();
  }

  // ---------------------------------------------------------------------------
  // Near-Miss Calculation
  // ---------------------------------------------------------------------------
  function computeNearMiss() {
    const ups = (window.DATA && window.DATA.UPGRADES) || [];
    let bestShort = null;
    let bestReady = null;

    for (let i = 0; i < ups.length; i++) {
      const u = ups[i];
      if (!isTabUnlocked(u.tab)) continue;
      const rank = save.ranks[u.id] || 0;
      let cost = null;
      let label = u.name;

      if (rank < u.max) {
        cost = window.DATA.getUpgradeCost(save, u.id);
      } else if (!save.branches[u.id]) {
        cost = window.DATA.getAwakenCost(save, u.id);
        label = `${u.name} Awakening`;
      } else {
        continue;
      }

      if (cost === null || cost <= 0) continue;
      if (cost > save.shards) {
        const gap = cost - save.shards;
        if (!bestShort || gap < bestShort.gap) {
          bestShort = { gap, cost, label };
        }
      } else {
        if (!bestReady || cost < bestReady.cost) {
          bestReady = { cost, label };
        }
      }
    }

    if (bestShort && !bestReady) {
      return `Need ${formatNumber(bestShort.gap)} more Shards for ${bestShort.label}`;
    }
    if (bestReady) {
      return `Ready: ${bestReady.label} (${formatNumber(bestReady.cost)} Shards)`;
    }
    return null;
  }

  function renderNearMiss() {
    if (!els.nearMissBox || !els.nearMissText) return;
    const msg = computeNearMiss();
    if (msg) {
      els.nearMissText.textContent = msg;
      els.nearMissBox.classList.remove("hidden");
    } else {
      els.nearMissBox.classList.add("hidden");
    }
  }

  // ---------------------------------------------------------------------------
  // Ad Slots (strictly hidden unless AdHooks.enabled === true)
  // ---------------------------------------------------------------------------
  function clearAdSlots() {
    if (els.adSaveShards) {
      els.adSaveShards.innerHTML = "";
      els.adSaveShards.classList.add("hidden");
    }
    if (els.adDoubleShards) {
      els.adDoubleShards.innerHTML = "";
      els.adDoubleShards.classList.add("hidden");
    }
  }

  function renderAdSlots() {
    clearAdSlots();
    if (!window.AdHooks || window.AdHooks.enabled !== true || !lastRunContext) return;

    const ctx = lastRunContext;

    if (!ctx.won && !ctx.adSaved && ctx.saveLoss > 0 && els.adSaveShards) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ad-btn";
      btn.textContent = `Save Remaining Shards (+${formatNumber(ctx.saveLoss)})`;
      btn.addEventListener("click", () => {
        btn.disabled = true;
        window.AdHooks.showRewarded(
          "save_shards",
          () => {
            if (!lastRunContext || lastRunContext.adSaved) return;
            lastRunContext.adSaved = true;
            save.shards += lastRunContext.saveLoss;
            lastRunContext.keptShards += lastRunContext.saveLoss;
            persistSave();
            if (els.resKept) els.resKept.textContent = formatNumber(lastRunContext.keptShards);
            renderAdSlots();
            renderNearMiss();
            renderHeader();
            showToast(`Saved +${formatNumber(lastRunContext.saveLoss)} Shards!`);
          },
          () => {
            btn.disabled = false;
            showToast("Ad unavailable right now");
          }
        );
      });
      els.adSaveShards.appendChild(btn);
      els.adSaveShards.classList.remove("hidden");
    }

    if (ctx.won && !ctx.adDoubled && ctx.keptShards > 0 && els.adDoubleShards) {
      const bonus = ctx.keptShards;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ad-btn";
      btn.textContent = `Double Shards (+${formatNumber(bonus)})`;
      btn.addEventListener("click", () => {
        btn.disabled = true;
        window.AdHooks.showRewarded(
          "double_shards",
          () => {
            if (!lastRunContext || lastRunContext.adDoubled) return;
            lastRunContext.adDoubled = true;
            save.shards += bonus;
            lastRunContext.keptShards += bonus;
            persistSave();
            if (els.resKept) els.resKept.textContent = formatNumber(lastRunContext.keptShards);
            renderAdSlots();
            renderNearMiss();
            renderHeader();
            showToast(`Doubled! +${formatNumber(bonus)} Shards`);
          },
          () => {
            btn.disabled = false;
            showToast("Ad unavailable right now");
          }
        );
      });
      els.adDoubleShards.appendChild(btn);
      els.adDoubleShards.classList.remove("hidden");
    }
  }

  // ---------------------------------------------------------------------------
  // Public API: Story Banner, HUD, Run End, Init
  // ---------------------------------------------------------------------------
  function hideStoryBanner() {
    if (storyTimer) {
      clearTimeout(storyTimer);
      storyTimer = null;
    }
    if (els.storyBanner) els.storyBanner.classList.add("hidden");
  }

  function showStoryBanner(title, line, ms) {
    if (!els.storyBanner) return;
    if (storyTimer) {
      clearTimeout(storyTimer);
      storyTimer = null;
    }
    if (els.storyTitle) els.storyTitle.textContent = title || "";
    if (els.storyLine) els.storyLine.textContent = line || "";
    els.storyBanner.classList.remove("hidden");

    const duration = typeof ms === "number" ? ms : STORY_DEFAULT_MS;
    if (duration > 0) {
      storyTimer = setTimeout(hideStoryBanner, duration);
    }
  }

  function updateHud(state) {
    if (!state || typeof state !== "object") return;

    if (state.stageId !== undefined || state.stageName !== undefined) {
      const stage = state.stageId !== undefined ? getStage(state.stageId) : null;
      const label = state.stageName
        ? `S${stage ? stage.id : state.stageId} · ${state.stageName}`
        : stage
          ? `S${stage.id} · ${stage.name}`
          : els.hudStage.textContent;
      setTextIfChanged(els.hudStage, "stage", label);
    }

    const isPurge = state.phase === "purge";
    if (isPurge) {
      const rem = Math.max(0, Math.floor(Number(state.remainingEnemies) || 0));
      const purgeSig = `purge:${rem}`;
      if (els.hudTimer && lastHudSig.timer !== purgeSig) {
        lastHudSig.timer = purgeSig;
        els.hudTimer.innerHTML = `<span class="purge-pill">PURGE</span><span class="purge-left">${rem} LEFT</span>`;
      }
      if (els.hudTimer && lastHudSig.purge !== true) {
        lastHudSig.purge = true;
        els.hudTimer.classList.add("is-purge");
        els.hudTimer.classList.remove("is-urgent");
        lastHudSig.urgent = false;
      }
      if (els.hudRush && lastHudSig.rush !== false) {
        lastHudSig.rush = false;
        els.hudRush.classList.add("hidden");
      }
    } else {
      if (els.hudTimer && lastHudSig.purge !== false) {
        lastHudSig.purge = false;
        els.hudTimer.classList.remove("is-purge");
      }
      const timeVal = state.remaining !== undefined
        ? state.remaining
        : state.timeLeft !== undefined
          ? state.timeLeft
          : state.time;
      if (typeof timeVal === "number" && Number.isFinite(timeVal)) {
        const t = Math.max(0, timeVal);
        setTextIfChanged(els.hudTimer, "timer", `${t.toFixed(1)}s`);
        const isRush = Boolean(state.isRush || state.rush || state.phase === "rush");
        const urgent = isRush || t <= 5;
        if (els.hudTimer && lastHudSig.urgent !== urgent) {
          lastHudSig.urgent = urgent;
          els.hudTimer.classList.toggle("is-urgent", urgent);
        }
        if (els.hudRush && lastHudSig.rush !== isRush) {
          lastHudSig.rush = isRush;
          els.hudRush.classList.toggle("hidden", !isRush);
        }
      } else if (state.isRush !== undefined || state.rush !== undefined || state.phase === "rush") {
        const isRush = Boolean(state.isRush || state.rush || state.phase === "rush");
        if (els.hudRush && lastHudSig.rush !== isRush) {
          lastHudSig.rush = isRush;
          els.hudRush.classList.toggle("hidden", !isRush);
        }
      }
    }

    if (els.gustBadge) {
      const gd = state.gustDir;
      let deg = null;
      if (typeof gd === "number" && Number.isFinite(gd)) {
        deg = (gd * 180) / Math.PI;
      } else if (gd && typeof gd === "object" && typeof gd.x === "number" && typeof gd.y === "number") {
        deg = (Math.atan2(gd.y, gd.x) * 180) / Math.PI;
      }
      const gustActive = deg !== null;
      if (lastHudSig.gustActive !== gustActive) {
        lastHudSig.gustActive = gustActive;
        els.gustBadge.classList.toggle("hidden", !gustActive);
      }
      if (gustActive && els.gustArrow) {
        const rot = `rotate(${deg.toFixed(1)}deg)`;
        if (lastHudSig.gustRot !== rot) {
          lastHudSig.gustRot = rot;
          els.gustArrow.style.transform = rot;
        }
      }
    }

    if (typeof state.hp === "number" && typeof state.maxHp === "number" && state.maxHp > 0) {
      const hp = Math.max(0, state.hp);
      const maxHp = Math.max(1, state.maxHp);
      const shield = Math.max(0, Number(state.shield) || 0);
      const hpPct = clamp((hp / maxHp) * 100, 0, 100);
      const shieldPct = clamp((shield / maxHp) * 100, 0, 100);
      const hpWidth = `${hpPct.toFixed(1)}%`;
      const shieldWidth = `${shieldPct.toFixed(1)}%`;

      if (els.hudHpFill && lastHudSig.hpWidth !== hpWidth) {
        lastHudSig.hpWidth = hpWidth;
        els.hudHpFill.style.width = hpWidth;
      }
      if (els.hudShieldFill && lastHudSig.shieldWidth !== shieldWidth) {
        lastHudSig.shieldWidth = shieldWidth;
        els.hudShieldFill.style.width = shieldWidth;
      }
      const txt = shield > 0
        ? `${Math.ceil(hp)} (+${Math.ceil(shield)}) / ${Math.ceil(maxHp)}`
        : `${Math.ceil(hp)} / ${Math.ceil(maxHp)}`;
      setTextIfChanged(els.hudHpText, "hpText", txt);
    }

    const shards = state.runShards !== undefined ? state.runShards : state.shards;
    if (typeof shards === "number" && Number.isFinite(shards)) {
      setTextIfChanged(els.hudShards, "shards", formatNumber(shards));
    }

    const streak = state.streak !== undefined ? state.streak : save.streak;
    if (els.hudStreak) {
      const pct = clamp(Number(streak) || 0, 0, MAX_STREAK) * 10;
      if (lastHudSig.streakPct !== pct) {
        lastHudSig.streakPct = pct;
        els.hudStreak.classList.toggle("hidden", pct <= 0);
        els.hudStreak.textContent = `+${pct}%`;
      }
    }

    // Boss bar
    if (els.bossBar) {
      const boss = state.boss;
      if (boss && typeof boss === "object" && (boss.hp > 0 || boss.hpPct > 0)) {
        if (lastHudSig.bossVisible !== true) {
          lastHudSig.bossVisible = true;
          els.bossBar.classList.remove("hidden");
        }
        setTextIfChanged(els.bossName, "bossName", boss.name || "Boss");
        setTextIfChanged(els.bossEpithet, "bossEpithet", boss.epithet || "");
        setTextIfChanged(els.bossPhase, "bossPhase", boss.phase || "PHASE I");

        const hpPct = typeof boss.hpPct === "number"
          ? clamp(boss.hpPct, 0, 100)
          : boss.maxHp > 0
            ? clamp((boss.hp / boss.maxHp) * 100, 0, 100)
            : 100;
        const shieldPct = typeof boss.shieldPct === "number"
          ? clamp(boss.shieldPct, 0, 100)
          : boss.maxHp > 0 && boss.shield > 0
            ? clamp((boss.shield / boss.maxHp) * 100, 0, 100)
            : 0;

        const bWidth = `${hpPct.toFixed(1)}%`;
        const bsWidth = `${shieldPct.toFixed(1)}%`;
        if (els.bossHpFill && lastHudSig.bossHpWidth !== bWidth) {
          lastHudSig.bossHpWidth = bWidth;
          els.bossHpFill.style.width = bWidth;
        }
        if (els.bossShieldFill && lastHudSig.bossShieldWidth !== bsWidth) {
          lastHudSig.bossShieldWidth = bsWidth;
          els.bossShieldFill.style.width = bsWidth;
        }
        const bText = boss.shield > 0
          ? `${Math.ceil(hpPct)}% · Shield`
          : `${Math.ceil(hpPct)}%`;
        setTextIfChanged(els.bossHpText, "bossHpText", bText);
      } else if (lastHudSig.bossVisible !== false) {
        lastHudSig.bossVisible = false;
        els.bossBar.classList.add("hidden");
      }
    }

    // Active floor orb buffs
    const buffsRaw = state.buffs || state.orbBuffs;
    if (els.orbBuffs && buffsRaw !== undefined) {
      let pills = [];
      if (Array.isArray(buffsRaw)) {
        pills = buffsRaw.filter((b) => b && (b.timeLeft === undefined || b.timeLeft > 0));
      } else if (buffsRaw && typeof buffsRaw === "object") {
        if (buffsRaw.heal > 0) pills.push({ type: "heal", label: "HEAL", timeLeft: buffsRaw.heal });
        if (buffsRaw.magnet > 0) pills.push({ type: "magnet", label: "MAGNET", timeLeft: buffsRaw.magnet });
        if (buffsRaw.rage > 0) pills.push({ type: "rage", label: "RAGE", timeLeft: buffsRaw.rage });
      }
      const sig = pills
        .map((p) => `${p.type || ""}:${p.label || ""}:${p.timeLeft !== undefined ? Math.ceil(p.timeLeft) : ""}`)
        .join("|");
      if (lastHudSig.buffs !== sig) {
        lastHudSig.buffs = sig;
        els.orbBuffs.innerHTML = "";
        for (let i = 0; i < pills.length; i++) {
          const p = pills[i];
          const el = document.createElement("span");
          const kind = p.type === "heal" || p.type === "magnet" || p.type === "rage" ? p.type : "magnet";
          el.className = `orb-pill orb-${kind}`;
          const tText = p.timeLeft !== undefined ? ` ${p.timeLeft.toFixed(1)}s` : "";
          el.textContent = `${p.label || kind.toUpperCase()}${tText}`;
          els.orbBuffs.appendChild(el);
        }
      }
    }

    // Dash cooldown ring & readout
    if (els.dashBtn && (state.dashCd !== undefined || state.dashMaxCd !== undefined)) {
      const cd = Math.max(0, Number(state.dashCd) || 0);
      const maxCd = Math.max(0.01, Number(state.dashMaxCd) || 3.5);
      const onCd = cd > 0.01;
      if (lastHudSig.dashOnCd !== onCd) {
        lastHudSig.dashOnCd = onCd;
        els.dashBtn.classList.toggle("is-cooldown", onCd);
        els.dashBtn.setAttribute("aria-disabled", onCd ? "true" : "false");
      }
      const frac = onCd ? clamp(cd / maxCd, 0, 1) : 0;
      const offset = (163.363 * frac).toFixed(1);
      if (els.dashRingFill && lastHudSig.dashOffset !== offset) {
        lastHudSig.dashOffset = offset;
        els.dashRingFill.style.strokeDashoffset = offset;
      }
      if (els.dashCdText) {
        const cdTxt = onCd ? `${cd.toFixed(1)}s` : "";
        if (lastHudSig.dashCdText !== cdTxt) {
          lastHudSig.dashCdText = cdTxt;
          els.dashCdText.textContent = cdTxt;
          els.dashCdText.classList.toggle("hidden", !onCd);
        }
      }
    }
  }

  function onRunEnd(result) {
    if (!result || typeof result !== "object") return;
    runActive = false;
    setPaused(false);
    hideStoryBanner();

    const maxStage = (window.DATA && window.DATA.STAGES && window.DATA.STAGES.length) || 10;
    const stageId = clamp(toNonNegInt(result.stageId, save.selectedStage), 1, maxStage);
    const stage = getStage(stageId);
    const won = Boolean(result.won);
    const isBoss = Boolean(result.isBoss || stage.bossId || stage.id === 5 || stage.id === 10);
    const wasCleared = hasCleared(stageId);
    const farmMul = wasCleared ? 0.50 : 1.00;
    const rawShards = Math.max(0, Math.floor(Number(result.rawShards) || 0));
    const time = Math.max(0, Number(result.time) || 0);
    const kills = Math.max(0, Math.floor(Number(result.kills) || 0));

    let keptShards = 0;
    let clearBonus = 0;
    let saveLoss = 0;
    let unlockMsg = null;

    if (won) {
      if (!wasCleared) {
        save.clearedStages.push(stageId);
        save.clearedStages.sort((a, b) => a - b);
        clearBonus = typeof result.clearBonus === "number"
          ? Math.max(0, Math.floor(result.clearBonus))
          : (stage.firstClearBonus || 0);
        if (stageId === 2) unlockMsg = "ARC upgrade tree unlocked!";
        else if (stageId === 4) unlockMsg = "SUM upgrade tree unlocked!";
      }
      save.streak = Math.min(MAX_STREAK, (save.streak || 0) + 1);
      if (stageId < maxStage && save.unlockedStage <= stageId) {
        save.unlockedStage = stageId + 1;
      }
      keptShards = Math.round(rawShards * farmMul * (1 + save.streak * 0.10));
      save.shards += keptShards + clearBonus;
    } else {
      save.streak = 0;
      const baseFarmed = Math.round(rawShards * farmMul);
      keptShards = Math.floor(rawShards * farmMul * 0.70);
      saveLoss = Math.max(0, baseFarmed - keptShards);
      save.shards += keptShards;
    }

    save.runs = (save.runs || 0) + 1;
    save.totalKills = (save.totalKills || 0) + kills;
    save.selectedStage = stageId;
    persistSave();

    lastRunContext = {
      won,
      stageId,
      keptShards,
      saveLoss,
      adSaved: false,
      adDoubled: false
    };

    // Populate Result Modal
    if (els.resultStage) els.resultStage.textContent = `Stage ${stage.id} · ${stage.name}`;
    if (els.resultTitle) {
      els.resultTitle.textContent = won ? "VICTORY" : "DEFEAT";
      els.resultTitle.classList.toggle("is-victory", won);
      els.resultTitle.classList.toggle("is-defeat", !won);
    }
    if (els.resTime) els.resTime.textContent = `${time.toFixed(1)}s`;
    if (els.resKills) els.resKills.textContent = formatNumber(kills);
    if (els.resRaw) els.resRaw.textContent = formatNumber(rawShards);
    if (els.resKept) els.resKept.textContent = formatNumber(keptShards);

    if (els.resBonusBox && els.resBonus) {
      if (clearBonus > 0) {
        els.resBonus.textContent = `+${formatNumber(clearBonus)}`;
        els.resBonusBox.classList.remove("hidden");
      } else {
        els.resBonusBox.classList.add("hidden");
      }
    }

    // Progress bar (Boss HP% or Survival Progress)
    if (els.resultProgressWrap && els.resultProgressLabel && els.resultProgressText && els.resultProgressFill) {
      if (isBoss) {
        const hpLeft = won ? 0 : clamp(Number(result.bossHpPct) || 0, 0, 100);
        els.resultProgressLabel.textContent = won ? "Boss Defeated" : "Boss HP Remaining";
        els.resultProgressText.textContent = won ? "0%" : `${Math.ceil(hpLeft)}%`;
        els.resultProgressFill.style.width = `${won ? 100 : hpLeft}%`;
        els.resultProgressFill.classList.toggle("is-boss", !won);
      } else {
        const stats = window.DATA && typeof window.DATA.computeStats === "function"
          ? window.DATA.computeStats(save)
          : { bonusNormalSec: 0 };
        const targetTime = stage.duration + (stage.rushSec || 0) + (stats.bonusNormalSec || 0);
        const pct = won ? 100 : clamp(Math.round((time / Math.max(1, targetTime)) * 100), 0, 99);
        els.resultProgressLabel.textContent = "Survival Progress";
        els.resultProgressText.textContent = `${pct}%`;
        els.resultProgressFill.style.width = `${pct}%`;
        els.resultProgressFill.classList.remove("is-boss");
      }
    }

    renderNearMiss();
    renderAdSlots();
    renderHeader();

    if (els.hud) els.hud.classList.add("hidden");
    if (els.hubOverlay) els.hubOverlay.classList.add("hidden");
    if (els.resultModal) els.resultModal.classList.remove("hidden");
    retryGuardUntil = Date.now() + 500;

    if (unlockMsg) {
      showToast(unlockMsg, 3200);
    } else if (won && stageId === 10 && window.DATA && window.DATA.LORE && window.DATA.LORE.epilogue) {
      showToast("The First Hearth burns once more!", 3600);
    }
  }

  // ---------------------------------------------------------------------------
  // Settings (Mute + 2-tap Reset Save)
  // ---------------------------------------------------------------------------
  function clearResetSaveConfirm() {
    resetSaveConfirming = false;
    if (resetSaveTimer) {
      clearTimeout(resetSaveTimer);
      resetSaveTimer = null;
    }
    if (els.btnResetSave) els.btnResetSave.classList.remove("is-confirming");
    if (els.resetSaveLabel) els.resetSaveLabel.textContent = "Reset Save";
  }

  function handleResetSaveClick() {
    playSfx("click");
    if (!resetSaveConfirming) {
      resetSaveConfirming = true;
      if (els.btnResetSave) els.btnResetSave.classList.add("is-confirming");
      if (els.resetSaveLabel) els.resetSaveLabel.textContent = "Tap Again to Wipe";
      resetSaveTimer = setTimeout(clearResetSaveConfirm, CONFIRM_TIMEOUT_MS);
      return;
    }

    try {
      window.localStorage.removeItem(SAVE_KEY);
    } catch (_) {}
    save = defaultSave();
    save.seenPrologue = true;
    activeTab = "atk";
    clearResetSaveConfirm();
    clearResetTabConfirm();
    if (window.Game && typeof window.Game.setMuted === "function") {
      try {
        window.Game.setMuted(false);
      } catch (_) {}
    }
    if (els.settingsModal) els.settingsModal.classList.add("hidden");
    renderHub();
    showToast("Save wiped");
  }

  // ---------------------------------------------------------------------------
  // Event Binding
  // ---------------------------------------------------------------------------
  function bindEvents() {
    // Stage selector
    if (els.btnStagePrev) {
      els.btnStagePrev.addEventListener("click", () => {
        if (save.selectedStage <= 1) return;
        save.selectedStage -= 1;
        persistSave();
        playSfx("click");
        renderStageSelector();
      });
    }

    if (els.btnStageNext) {
      els.btnStageNext.addEventListener("click", () => {
        if (save.selectedStage >= save.unlockedStage) return;
        save.selectedStage += 1;
        persistSave();
        playSfx("click");
        renderStageSelector();
      });
    }

    // Tab switching
    if (els.tabBar) {
      const tabBtns = els.tabBar.querySelectorAll(".tab-btn");
      for (let i = 0; i < tabBtns.length; i++) {
        const btn = tabBtns[i];
        btn.addEventListener("click", () => {
          const tabId = btn.getAttribute("data-tab");
          if (!tabId) return;
          if (!isTabUnlocked(tabId)) {
            const reqStage = tabUnlockRequirement(tabId);
            const tab = findTab(tabId);
            showToast(`Clear Stage ${reqStage} to unlock ${tab ? tab.name : tabId.toUpperCase()}`);
            return;
          }
          if (tabId === activeTab) return;
          clearResetTabConfirm();
          activeTab = tabId;
          playSfx("click");
          renderTabs();
          renderUpgradeGrid();
          renderResetTabButton();
        });
      }
    }

    if (els.btnResetTab) {
      els.btnResetTab.addEventListener("click", handleResetTabClick);
    }

    if (els.btnDescend) {
      els.btnDescend.addEventListener("click", () => {
        playSfx("click");
        startRun(save.selectedStage);
      });
    }

    // Prologue
    if (els.btnPrologueDescend) {
      els.btnPrologueDescend.addEventListener("click", () => {
        save.seenPrologue = true;
        persistSave();
        playSfx("click");
        if (els.prologueModal) els.prologueModal.classList.add("hidden");
        startRun(save.selectedStage);
      });
    }

    // Result modal
    if (els.btnRetry) {
      els.btnRetry.addEventListener("click", () => {
        playSfx("click");
        const stageId = lastRunContext ? lastRunContext.stageId : save.selectedStage;
        startRun(stageId);
      });
    }

    if (els.btnResultHub) {
      els.btnResultHub.addEventListener("click", () => {
        playSfx("click");
        openHub();
      });
    }

    // HUD controls
    if (els.btnMute) {
      els.btnMute.addEventListener("click", toggleMute);
    }

    if (els.btnPause) {
      els.btnPause.addEventListener("click", () => {
        if (!runActive) return;
        playSfx("click");
        setPaused(!isPaused);
      });
    }

    if (dynamicEls.btnResume) {
      dynamicEls.btnResume.addEventListener("click", () => {
        playSfx("click");
        setPaused(false);
      });
    }

    if (dynamicEls.btnAbort) {
      dynamicEls.btnAbort.addEventListener("click", abortRunToHub);
    }

    if (els.storyBanner) {
      els.storyBanner.addEventListener("click", hideStoryBanner);
    }

    if (els.dashBtn) {
      els.dashBtn.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        window.Game?.triggerDash?.();
      });
    }

    // Track input mode: touch shows touch controls, keyboard switches to PC mode
    document.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType === "touch") {
        document.body.classList.add("input-touch");
        document.body.classList.remove("input-pc");
      }
    });

    // Settings modal
    if (els.btnSettings) {
      els.btnSettings.addEventListener("click", () => {
        playSfx("click");
        clearResetSaveConfirm();
        syncMuteUi();
        if (els.settingsModal) els.settingsModal.classList.remove("hidden");
      });
    }

    if (els.btnCloseSettings) {
      els.btnCloseSettings.addEventListener("click", () => {
        playSfx("click");
        clearResetSaveConfirm();
        if (els.settingsModal) els.settingsModal.classList.add("hidden");
      });
    }

    if (els.settingsModal) {
      els.settingsModal.addEventListener("click", (ev) => {
        if (ev.target === els.settingsModal) {
          clearResetSaveConfirm();
          els.settingsModal.classList.add("hidden");
        }
      });
    }

    if (els.btnSettingsMute) {
      els.btnSettingsMute.addEventListener("click", toggleMute);
    }

    if (els.btnResetSave) {
      els.btnResetSave.addEventListener("click", handleResetSaveClick);
    }

    // Keyboard shortcuts (Escape pause/close, Enter/R quick retry)
    document.addEventListener("keydown", (ev) => {
      document.body.classList.add("input-pc");
      document.body.classList.remove("input-touch");
      if (ev.key === "Escape") {
        if (els.settingsModal && !els.settingsModal.classList.contains("hidden")) {
          clearResetSaveConfirm();
          els.settingsModal.classList.add("hidden");
          return;
        }
        if (runActive) {
          setPaused(!isPaused);
        }
      } else if (
        els.resultModal &&
        !els.resultModal.classList.contains("hidden") &&
        Date.now() >= retryGuardUntil &&
        (ev.key === "r" || ev.key === "R" || ev.key === "Enter" || ev.key === " ")
      ) {
        ev.preventDefault();
        const stageId = lastRunContext ? lastRunContext.stageId : save.selectedStage;
        startRun(stageId);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------------------
  function init() {
    if (initialized) return;
    initialized = true;

    save = loadSave();
    cacheElements();
    bindEvents();
    syncMuteUi();

    if (window.Game && typeof window.Game.setMuted === "function") {
      try {
        window.Game.setMuted(save.muted);
      } catch (_) {}
    }

    if (els.prologueText && window.DATA && window.DATA.LORE && window.DATA.LORE.prologue) {
      els.prologueText.textContent = window.DATA.LORE.prologue;
    }

    renderHub();

    if (!save.seenPrologue && els.prologueModal) {
      els.prologueModal.classList.remove("hidden");
    }
  }

  window.UI = {
    init,
    showStoryBanner,
    updateHud,
    onRunEnd
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
