/* ==========================================================================
   Feed Mochi — Harmonized Pastel Interactive App
   Rive State Machine + Cloudflare Pages/D1 Sync + Pastel Postcard + Monetag Hook
   ========================================================================== */

(() => {
  "use strict";

  // --------------------------------------------------------------------------
  // Monetag OnClick (Popunder) Smart Delayed Hook (Disabled by default)
  // Flip `enabled: true` and paste your Monetag Zone ID & tag URL to activate.
  // --------------------------------------------------------------------------
  const AD_CONFIG = {
    enabled: false,
    popunderZoneId: "YOUR_MONETAG_ZONE_ID",
    popunderScriptSrc: "https://alwingulla.com/88/tag.min.js",
    cooldownHours: 24,
    armAfterInteractions: 4,
    _injected: false,
    _interactions: 0,
    onTrigger(/* reason */) {
      if (this._injected) return;
      if (!this.popunderZoneId || this.popunderZoneId === "YOUR_MONETAG_ZONE_ID") return;
      const ua = (navigator.userAgent || "").toLowerCase();
      if (/twitterbot|facebookexternalhit|facebot|telegrambot|discordbot|whatsapp|slackbot/.test(ua)) {
        return;
      }
      this._injected = true;
      const s = document.createElement("script");
      s.src = this.popunderScriptSrc;
      s.dataset.zone = this.popunderZoneId;
      s.async = true;
      s.setAttribute("data-cfasync", "false");
      document.head.appendChild(s);
    },
  };

  const STORAGE_KEYS = {
    sessionId: "moncu_sid_v1",
    personalFeeds: "moncu_personal_v1",
    mealBucket: "moncu_meal_v2",
    feederName: "moncu_name_v1",
    feederNote: "moncu_note_v1",
    soundOn: "moncu_sound_v1",
    demoState: "moncu_demo_v1",
    viewerOverride: "moncu_country_override_v1",
    lastAdTs: "moncu_ad_ts_v1",
  };

  // Max 200 feeds per 60s meal window; after 200, Moncu rests 60s then resets cleanly to 0/200
  const FEED_LIMIT_PER_MIN = 200;
  const FEED_WINDOW_MS = 60 * 1000;
  const REST_DURATION_MS = 60 * 1000;

  const FLOATING_WORDS = [
    { text: "Love!", color: "#E55A8E", border: "#F8B8D0" },
    { text: "Yum!", color: "#7263D8", border: "#CFC6FA" },
    { text: "Purr~", color: "#E55A8E", border: "#F8B8D0" },
    { text: "Nom!", color: "#D97B29", border: "#FAD7A8" },
    { text: "Meow!", color: "#7263D8", border: "#CFC6FA" },
    { text: "Sweet!", color: "#289C76", border: "#B2ECD6" },
    { text: "Happy!", color: "#E55A8E", border: "#F8B8D0" },
  ];

  const HEART_COLORS = ["#F06D9E", "#FF8FB8", "#9B8FF4", "#FFB84D"];
  const HEART_SVG = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 20.6C12 20.6 3.5 15.1 3.5 9.1C3.5 6.1 5.8 3.9 8.6 3.9C10.3 3.9 11.4 4.8 12 5.9C12.6 4.8 13.7 3.9 15.4 3.9C18.2 3.9 20.5 6.1 20.5 9.1C20.5 15.1 12 20.6 12 20.6Z"/></svg>`;
  const SPARKLE_SVG = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2L14.6 9.4L22 12L14.6 14.6L12 22L9.4 14.6L2 12L9.4 9.4L12 2Z"/></svg>`;

  const DISH_KEYS = ["fish", "wetfood", "dryfood", "chicken", "meat"];

  const DISH_LABELS = {
    fish: "whole fish",
    wetfood: "wet tin",
    dryfood: "kibble",
    chicken: "roast chicken",
    meat: "steak",
  };

  const COUNTRY_PRESETS = [
    { code: "US", name: "United States", feeds: 14820, online: 24 },
    { code: "GB", name: "United Kingdom", feeds: 9340, online: 14 },
    { code: "CA", name: "Canada", feeds: 6710, online: 9 },
    { code: "DE", name: "Germany", feeds: 5890, online: 9 },
    { code: "AU", name: "Australia", feeds: 4920, online: 7 },
    { code: "JP", name: "Japan", feeds: 4360, online: 7 },
    { code: "FR", name: "France", feeds: 3840, online: 6 },
    { code: "NL", name: "Netherlands", feeds: 2910, online: 4 },
    { code: "BR", name: "Brazil", feeds: 2680, online: 5 },
    { code: "SE", name: "Sweden", feeds: 2150, online: 3 },
    { code: "ES", name: "Spain", feeds: 1940, online: 3 },
    { code: "KR", name: "South Korea", feeds: 1720, online: 3 },
    { code: "IT", name: "Italy", feeds: 1580, online: 3 },
    { code: "PL", name: "Poland", feeds: 1410, online: 2 },
    { code: "SG", name: "Singapore", feeds: 1260, online: 2 },
    { code: "MX", name: "Mexico", feeds: 1120, online: 2 },
    { code: "TW", name: "Taiwan", feeds: 980, online: 2 },
    { code: "IE", name: "Ireland", feeds: 840, online: 2 },
    { code: "NZ", name: "New Zealand", feeds: 760, online: 1 },
    { code: "NO", name: "Norway", feeds: 690, online: 1 },
  ];

  const regionDisplay =
    typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function"
      ? new Intl.DisplayNames(["en"], { type: "region" })
      : null;

  const presetNameMap = new Map(COUNTRY_PRESETS.map((c) => [c.code, c.name]));

  function getCountryFlag(code) {
    if (!code || !/^[A-Z]{2}$/.test(code)) return "🌍";
    const base = 127397;
    return String.fromCodePoint(code.charCodeAt(0) + base, code.charCodeAt(1) + base);
  }

  function renderFlagBadgeHtml(code) {
    const safeCode = /^[A-Z]{2}$/.test(String(code || "").toUpperCase())
      ? String(code).toUpperCase()
      : "US";
    const lower = safeCode.toLowerCase();
    return `<span class="flag-badge"><img src="https://flagcdn.com/w40/${lower}.png" alt="${safeCode}" loading="lazy" onerror="this.parentNode.innerHTML='<span class=\\'flag-badge-fallback\\'>${safeCode}</span>'" /></span>`;
  }

  function getCountryName(code) {
    if (!code) return "Worldwide";
    const upper = code.toUpperCase();
    if (presetNameMap.has(upper)) return presetNameMap.get(upper);
    try {
      const resolved = regionDisplay?.of(upper);
      if (resolved && resolved !== upper) return resolved;
    } catch {
      // Fallback below
    }
    return upper;
  }

  function formatNumber(n) {
    return Math.max(0, Math.floor(Number(n) || 0)).toLocaleString("en-US");
  }

  function getOrCreateSessionId() {
    let sid = localStorage.getItem(STORAGE_KEYS.sessionId);
    if (!sid || !/^[a-zA-Z0-9_-]{8,64}$/.test(sid)) {
      const rand =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID().replace(/-/g, "")
          : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
      sid = `cat_${rand.slice(0, 24)}`;
      localStorage.setItem(STORAGE_KEYS.sessionId, sid);
    }
    return sid;
  }

  class TableAudio {
    constructor() {
      this.ctx = null;
      this.enabled = localStorage.getItem(STORAGE_KEYS.soundOn) !== "0";
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    }

    setEnabled(val) {
      this.enabled = Boolean(val);
      localStorage.setItem(STORAGE_KEYS.soundOn, this.enabled ? "1" : "0");
    }

    playServe(milestone = false) {
      if (!this.enabled) return;
      this.ensureContext();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      const master = this.ctx.createGain();
      master.gain.setValueAtTime(0.075, now);
      master.connect(this.ctx.destination);

      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      const pitch = 420 + Math.random() * 80;
      osc.frequency.setValueAtTime(pitch, now);
      osc.frequency.exponentialRampToValueAtTime(pitch * 1.38, now + 0.055);
      g.gain.setValueAtTime(0.65, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      osc.connect(g).connect(master);
      osc.start(now);
      osc.stop(now + 0.09);

      if (milestone) {
        [587.33, 739.99, 880].forEach((freq, idx) => {
          const chime = this.ctx.createOscillator();
          const cg = this.ctx.createGain();
          chime.type = "triangle";
          const t0 = now + idx * 0.055;
          chime.frequency.setValueAtTime(freq, t0);
          cg.gain.setValueAtTime(0.35, t0);
          cg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
          chime.connect(cg).connect(master);
          chime.start(t0);
          chime.stop(t0 + 0.26);
        });
      }
    }
  }

  const state = {
    mode: "checking",
    sessionId: getOrCreateSessionId(),
    viewerCountry: localStorage.getItem(STORAGE_KEYS.viewerOverride) || "US",
    selectedDish: "fish",
    randomDishCursor: 0,
    sortBy: "feeds",
    searchQuery: "",
    personalFeeds: Number(localStorage.getItem(STORAGE_KEYS.personalFeeds)) || 0,
    feederName: localStorage.getItem(STORAGE_KEYS.feederName) || "",
    feederNote: (localStorage.getItem(STORAGE_KEYS.feederNote) || "").replace(/\bMoncu\b/g, "Mochi"),
    pendingCount: 0,
    pendingTreat: "fish",
    totalFeeds: 0,
    totalOnline: 0,
    countries: [],
    bumpedCountries: new Map(),
    syncing: false,
  };

  const audio = new TableAudio();

  const el = {
    headerOnline: document.getElementById("header-online-count"),
    viewerFlag: document.getElementById("viewer-flag"),
    viewerCountryName: document.getElementById("viewer-country-name"),
    countryOverride: document.getElementById("country-override"),
    soundToggle: document.getElementById("sound-toggle"),

    globalFeedsTotal: document.getElementById("global-feeds-total"),
    personalFeeds: document.getElementById("personal-feeds"),

    catMat: document.getElementById("cat-mat"),
    catFigure: document.getElementById("cat-figure"),
    fxLayer: document.getElementById("fx-layer"),
    stageDock: document.querySelector(".stage-dock"),
    restToast: document.getElementById("rest-toast"),
    restText: document.getElementById("rest-text"),
    restPostcardBtn: document.getElementById("rest-postcard-btn"),

    dishBtns: Array.from(document.querySelectorAll(".dish-btn")),
    feedButton: document.getElementById("feed-button"),
    feedButtonLabel: document.getElementById("feed-button-label"),
    openStampBtn: document.getElementById("open-stamp-btn"),
    stampReadyDot: document.getElementById("stamp-ready-dot"),

    ledgerTabs: Array.from(document.querySelectorAll(".ledger-tab")),
    countrySearch: document.getElementById("country-search"),
    ledgerList: document.getElementById("ledger-list"),

    stampModal: document.getElementById("stamp-modal"),
    closeStampBtn: document.getElementById("close-stamp-btn"),
    certificateCanvas: document.getElementById("certificate-canvas"),
    uploadPhotoBtn: document.getElementById("upload-photo-btn"),
    resetPhotoBtn: document.getElementById("reset-photo-btn"),
    postcardPhotoInput: document.getElementById("postcard-photo-input"),
    feederNameInput: document.getElementById("feeder-name-input"),
    feederNoteInput: document.getElementById("feeder-note-input"),
    blessingPresets: Array.from(document.querySelectorAll(".preset-pill")),
    downloadStampBtn: document.getElementById("download-stamp-btn"),
    sharePopoverWrap: document.getElementById("share-popover-wrap"),
    shareTriggerBtn: document.getElementById("share-trigger-btn"),
    socialShareBtns: Array.from(document.querySelectorAll(".share-menu-item")),
    copyShareLabel: document.getElementById("copy-share-label"),
    inappSaveBox: document.getElementById("inapp-save-box"),
    inappSaveImg: document.getElementById("inapp-save-img"),
  };

  const catStage = window.RiveCatStage
    ? new window.RiveCatStage(el.catFigure, {
        onCanvasFeed(dishKey) {
          creditDishServed(dishKey, false);
        },
      })
    : null;

  function populateCountrySelector() {
    el.countryOverride.innerHTML = "";
    const sorted = [...COUNTRY_PRESETS].sort((a, b) => a.name.localeCompare(b.name));
    for (const item of sorted) {
      const opt = document.createElement("option");
      opt.value = item.code;
      opt.textContent = `${getCountryFlag(item.code)} ${item.name}`;
      if (item.code === state.viewerCountry) opt.selected = true;
      el.countryOverride.appendChild(opt);
    }
  }

  function initPreviewData() {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.demoState) || "null");
    } catch {
      saved = null;
    }

    if (saved && Array.isArray(saved.countries) && saved.countries.length > 0) {
      state.countries = saved.countries.map((c) => ({
        code: c.code,
        feeds: Number(c.feeds) || 0,
        online: Math.max(1, Number(c.online) || 1),
      }));
    } else {
      state.countries = COUNTRY_PRESETS.map((c) => ({
        code: c.code,
        feeds: c.feeds + Math.floor(Math.random() * 140),
        online: c.online + Math.floor(Math.random() * 18 - 9),
      }));
    }

    ensureCountryInList(state.viewerCountry);
    recalculateTotals();
  }

  function persistPreviewData() {
    if (state.mode !== "preview") return;
    try {
      localStorage.setItem(
        STORAGE_KEYS.demoState,
        JSON.stringify({ countries: state.countries })
      );
    } catch {}
  }

  function ensureCountryInList(code) {
    let entry = state.countries.find((c) => c.code === code);
    if (!entry) {
      entry = { code, feeds: 0, online: 1 };
      state.countries.push(entry);
    } else if (entry.online < 1) {
      entry.online = 1;
    }
    return entry;
  }

  function recalculateTotals() {
    let feeds = 0;
    let online = 0;
    for (const c of state.countries) {
      feeds += c.feeds;
      online += c.online;
    }
    state.totalFeeds = feeds;
    state.totalOnline = Math.max(1, online);
  }

  function runPreviewPulse() {
    if (state.mode !== "preview" || document.hidden) return;
    const picks = Math.random() < 0.5 ? 2 : 3;
    for (let i = 0; i < picks; i += 1) {
      const idx = Math.min(
        state.countries.length - 1,
        Math.floor(Math.pow(Math.random(), 1.8) * state.countries.length)
      );
      const target = state.countries[idx];
      if (!target) continue;
      target.feeds += 1 + Math.floor(Math.random() * 5);
      const deltaOnline = Math.floor(Math.random() * 5) - 2;
      target.online = Math.max(
        target.code === state.viewerCountry ? 1 : 2,
        target.online + deltaOnline
      );
      markCountryBumped(target.code);
    }
    recalculateTotals();
    persistPreviewData();
    renderAll();
  }

  function applyServerSnapshot(data) {
    if (!data || !Array.isArray(data.countries)) return;
    state.mode = "live";
    if (data.viewerCountry) state.viewerCountry = data.viewerCountry;
    el.countryOverride.disabled = true;

    const prevMap = new Map(state.countries.map((c) => [c.code, c.feeds]));
    state.countries = data.countries.map((c) => {
      const feeds = Number(c.feeds) || 0;
      const prev = prevMap.get(c.code);
      if (typeof prev === "number" && feeds > prev) markCountryBumped(c.code);
      return {
        code: c.code,
        feeds: c.code === state.viewerCountry ? feeds + state.pendingCount : feeds,
        online: Math.max(0, Number(c.online) || 0),
      };
    });

    ensureCountryInList(state.viewerCountry);
    recalculateTotals();
    renderAll();
  }

  async function fetchServerState() {
    if (window.location.protocol === "file:") {
      switchToPreviewMode();
      return;
    }
    try {
      const res = await fetch(
        `/api/state?sid=${encodeURIComponent(state.sessionId)}`,
        { method: "GET", cache: "no-store" }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data && data.mode === "live") {
        applyServerSnapshot(data);
        return;
      }
      throw new Error("Unexpected response");
    } catch {
      if (state.mode !== "live") switchToPreviewMode();
    }
  }

  async function flushPendingFeeds(useBeacon = false) {
    if (state.pendingCount <= 0) return;
    if (state.mode !== "live") {
      state.pendingCount = 0;
      persistPreviewData();
      return;
    }
    if (state.syncing && !useBeacon) return;

    const batchCount = Math.min(state.pendingCount, 120);
    const payload = {
      sessionId: state.sessionId,
      count: batchCount,
      treat: state.pendingTreat,
    };

    if (useBeacon && navigator.sendBeacon) {
      const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
      if (navigator.sendBeacon("/api/feed", blob)) {
        state.pendingCount = Math.max(0, state.pendingCount - batchCount);
      }
      return;
    }

    state.syncing = true;
    state.pendingCount = Math.max(0, state.pendingCount - batchCount);
    try {
      const res = await fetch("/api/feed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      applyServerSnapshot(data);
    } catch {
      state.pendingCount += batchCount;
    } finally {
      state.syncing = false;
    }
  }

  function switchToPreviewMode() {
    if (state.mode === "preview") return;
    state.mode = "preview";
    el.countryOverride.disabled = false;
    initPreviewData();
    renderAll();
  }

  function markCountryBumped(code) {
    state.bumpedCountries.set(code, Date.now() + 700);
  }

  // --------------------------------------------------------------------------
  // Clean 200 Feeds / Minute Bucket + Full 60s Rest Reset
  // Guarantees 1-to-1 accuracy with "You" count (200 real feeds before resting!)
  // --------------------------------------------------------------------------
  function loadMealBucket() {
    try {
      // Remove legacy v1 sliding-window timestamps if present
      localStorage.removeItem("moncu_feed_times_v1");
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.mealBucket) || "null");
      if (raw && typeof raw.count === "number") {
        return {
          windowStart: Number(raw.windowStart) || Date.now(),
          count: Math.max(0, Math.floor(raw.count)),
          restUntil: Number(raw.restUntil) || 0,
        };
      }
    } catch {}
    return { windowStart: Date.now(), count: 0, restUntil: 0 };
  }

  let mealBucket = loadMealBucket();
  let restCountdownTimer = null;

  function saveMealBucket() {
    try {
      localStorage.setItem(STORAGE_KEYS.mealBucket, JSON.stringify(mealBucket));
    } catch {}
  }

  function normalizeMealBucket(now = Date.now()) {
    // If a rest period has finished, wake Moncu up completely refreshed (0/200)!
    if (mealBucket.restUntil > 0 && now >= mealBucket.restUntil) {
      mealBucket = { windowStart: now, count: 0, restUntil: 0 };
      saveMealBucket();
      return;
    }
    // If not resting and 60s passed since the first feed of this meal, start a fresh minute
    if (mealBucket.restUntil === 0 && mealBucket.count > 0 && now - mealBucket.windowStart >= FEED_WINDOW_MS) {
      mealBucket = { windowStart: now, count: 0, restUntil: 0 };
      saveMealBucket();
    }
  }

  function getRestRemainingSeconds(now = Date.now()) {
    normalizeMealBucket(now);
    if (mealBucket.restUntil > now) {
      return Math.max(1, Math.ceil((mealBucket.restUntil - now) / 1000));
    }
    return 0;
  }

  function updateRestUi() {
    const secs = getRestRemainingSeconds();
    const isResting = secs > 0;

    if (el.stageDock) {
      el.stageDock.classList.toggle("is-resting", isResting);
    }
    if (el.restToast) {
      el.restToast.hidden = !isResting;
    }

    if (isResting) {
      if (el.restText) {
        el.restText.textContent = `I’m too full, let me rest a bit~ (${secs}s)`;
      }
      if (el.feedButtonLabel) {
        el.feedButtonLabel.textContent = `Resting · ${secs}s`;
      }
      if (!restCountdownTimer) {
        restCountdownTimer = setInterval(updateRestUi, 500);
      }
    } else {
      if (el.feedButtonLabel) {
        el.feedButtonLabel.textContent = "Random Dish";
      }
      if (restCountdownTimer) {
        clearInterval(restCountdownTimer);
        restCountdownTimer = null;
      }
    }
    return isResting;
  }

  function highlightDishButton(dishKey) {
    state.selectedDish = dishKey;
    el.dishBtns.forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.dish === dishKey);
    });
  }

  function creditDishServed(dishKey, triggerRive = true) {
    if (updateRestUi()) {
      if (el.restToast) {
        el.restToast.style.animation = "none";
        void el.restToast.offsetWidth;
        el.restToast.style.animation = "";
      }
      return false;
    }

    const now = Date.now();
    normalizeMealBucket(now);
    if (mealBucket.count === 0) {
      mealBucket.windowStart = now;
    }
    mealBucket.count += 1;
    if (mealBucket.count >= FEED_LIMIT_PER_MIN) {
      mealBucket.restUntil = now + REST_DURATION_MS;
    }
    saveMealBucket();

    const safeDish = DISH_LABELS[dishKey] ? dishKey : "fish";
    highlightDishButton(safeDish);

    state.personalFeeds += 1;
    state.pendingCount += 1;
    state.pendingTreat = safeDish;
    localStorage.setItem(STORAGE_KEYS.personalFeeds, String(state.personalFeeds));

    const entry = ensureCountryInList(state.viewerCountry);
    entry.feeds += 1;
    markCountryBumped(state.viewerCountry);
    recalculateTotals();

    if (triggerRive && catStage) {
      catStage.feed(safeDish);
    }

    audio.playServe(state.personalFeeds % 10 === 0);
    spawnFeedBurst();
    recordEngagementForAds(`feed_${safeDish}`);
    renderAll();

    updateRestUi();
    return true;
  }

  function serveRandomDish() {
    if (updateRestUi()) return;
    const nextDish = DISH_KEYS[state.randomDishCursor % DISH_KEYS.length];
    state.randomDishCursor += 1;
    creditDishServed(nextDish, true);
  }

  function spawnFeedBurst() {
    const matRect = el.catMat.getBoundingClientRect();
    const center = catStage
      ? catStage.getCenterPoint(matRect)
      : { x: matRect.width * 0.5, y: matRect.height * 0.42 };

    // 1. Crisp "+1" counter float
    const plus = document.createElement("span");
    plus.className = "float-plus";
    plus.textContent = "+1";
    plus.style.left = `${center.x + (Math.random() * 64 - 32)}px`;
    plus.style.top = `${center.y - 18}px`;
    el.fxLayer.appendChild(plus);
    setTimeout(() => plus.remove(), 820);

    // 2. Always spawn 1–2 playful pastel hearts / sparkles around Moncu
    const heartCount = Math.random() < 0.45 ? 2 : 1;
    for (let i = 0; i < heartCount; i += 1) {
      const isSparkle = i === 1 && Math.random() < 0.45;
      const iconEl = document.createElement("span");
      iconEl.className = "float-heart";
      iconEl.innerHTML = isSparkle ? SPARKLE_SVG : HEART_SVG;
      const side = i === 0 ? (Math.random() < 0.5 ? -1 : 1) : -1;
      const size = isSparkle ? 18 + Math.random() * 6 : 20 + Math.random() * 10;
      const color = HEART_COLORS[Math.floor(Math.random() * HEART_COLORS.length)];
      iconEl.style.left = `${center.x + side * (34 + Math.random() * 52)}px`;
      iconEl.style.top = `${center.y - 24 + (Math.random() * 34 - 17)}px`;
      iconEl.style.setProperty("--fx-size", `${size.toFixed(0)}px`);
      iconEl.style.setProperty("--fx-color", color);
      iconEl.style.setProperty("--fx-dx", `${(side * (16 + Math.random() * 28)).toFixed(0)}px`);
      iconEl.style.setProperty("--fx-rot", `${(Math.random() * 24 - 12).toFixed(1)}deg`);
      el.fxLayer.appendChild(iconEl);
      setTimeout(() => iconEl.remove(), 940);
    }

    // 3. Frequently pop a cute short English sticker word ("Love!", "Yum!", "Purr~", etc.)
    if (Math.random() < 0.68) {
      const pick = FLOATING_WORDS[Math.floor(Math.random() * FLOATING_WORDS.length)];
      const wordEl = document.createElement("span");
      wordEl.className = "float-word";
      wordEl.textContent = pick.text;
      const driftX = (Math.random() * 76 - 38).toFixed(0);
      wordEl.style.left = `${center.x + (Math.random() * 110 - 55)}px`;
      wordEl.style.top = `${center.y - 44 + (Math.random() * 20 - 10)}px`;
      wordEl.style.setProperty("--fx-color", pick.color);
      wordEl.style.setProperty("--fx-border", pick.border);
      wordEl.style.setProperty("--fx-dx", `${driftX}px`);
      wordEl.style.setProperty("--fx-rot", `${(Math.random() * 16 - 8).toFixed(1)}deg`);
      el.fxLayer.appendChild(wordEl);
      setTimeout(() => wordEl.remove(), 960);
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getSortedCountries(mode = state.sortBy) {
    const list = [...state.countries];
    list.sort((a, b) => {
      if (mode === "online") {
        if (b.online !== a.online) return b.online - a.online;
        return b.feeds - a.feeds;
      }
      if (b.feeds !== a.feeds) return b.feeds - a.feeds;
      return b.online - a.online;
    });
    return list;
  }

  function renderAll() {
    el.headerOnline.textContent = formatNumber(state.totalOnline);
    el.viewerFlag.innerHTML = renderFlagBadgeHtml(state.viewerCountry);
    el.viewerCountryName.textContent = state.viewerCountry;
    if (el.countryOverride.value !== state.viewerCountry) {
      el.countryOverride.value = state.viewerCountry;
    }

    el.globalFeedsTotal.textContent = formatNumber(state.totalFeeds);
    el.personalFeeds.textContent = formatNumber(state.personalFeeds);
    el.stampReadyDot.hidden = state.personalFeeds < 3;

    renderLedgerRows();
  }

  function renderLedgerRows() {
    const sorted = getSortedCountries(state.sortBy);
    const query = state.searchQuery.trim().toLowerCase();
    const maxVal =
      state.sortBy === "online"
        ? Math.max(1, sorted[0]?.online || 1)
        : Math.max(1, sorted[0]?.feeds || 1);

    const now = Date.now();
    const frag = document.createDocumentFragment();
    let visibleCount = 0;

    sorted.forEach((item, index) => {
      const name = getCountryName(item.code);
      if (
        query &&
        !name.toLowerCase().includes(query) &&
        !item.code.toLowerCase().includes(query)
      ) {
        return;
      }

      visibleCount += 1;
      const li = document.createElement("li");
      const isViewer = item.code === state.viewerCountry;
      const isBumped = (state.bumpedCountries.get(item.code) || 0) > now;
      li.className = `ledger-row${isViewer ? " is-viewer" : ""}${isBumped ? " is-bumped" : ""}`;

      const rankNum = index + 1;
      const pct = Math.max(
        3,
        Math.round(
          ((state.sortBy === "online" ? item.online : item.feeds) / maxVal) * 100
        )
      );

      li.innerHTML = `
        <span class="row-rank${rankNum <= 3 ? " is-top" : ""}">${rankNum}</span>
        <div class="row-nation">
          ${renderFlagBadgeHtml(item.code)}
          <span class="row-name">${escapeHtml(name)}</span>
          ${isViewer ? `<span class="you-tag">You</span>` : ""}
        </div>
        <span class="row-online">
          ${item.online > 0 ? `<span class="mini-dot" aria-hidden="true"></span>` : ""}
          ${formatNumber(item.online)}
        </span>
        <span class="row-feeds">${formatNumber(item.feeds)}</span>
        <div class="row-bar-track" aria-hidden="true">
          <div class="row-bar-fill" style="width:${pct}%"></div>
        </div>
      `;
      frag.appendChild(li);
    });

    el.ledgerList.innerHTML = "";
    if (visibleCount === 0) {
      const empty = document.createElement("li");
      empty.className = "ledger-empty";
      empty.textContent = "No match";
      el.ledgerList.appendChild(empty);
    } else {
      el.ledgerList.appendChild(frag);
    }
  }

  // --------------------------------------------------------------------------
  // Minimalist Commercial Stationery Postcard (1200x675)
  // Inspired by Paperless Post / Rifle Paper Co. / Apple Gift Cards:
  // Single clear focal hierarchy — lush left art + airy right blessing + tiny paw stamp
  // --------------------------------------------------------------------------
  function drawPawStamp(ctx, x, y) {
    ctx.save();
    ctx.translate(x + 38, y + 44);
    ctx.rotate(0.06);

    // Delicate pastel postage stamp body
    const w = 74;
    const h = 84;
    ctx.fillStyle = "#FFF4F8";
    roundRect(ctx, -w / 2, -h / 2, w, h, 8);
    ctx.fill();

    // Dashed perforation border
    ctx.strokeStyle = "#F5B2CC";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    roundRect(ctx, -w / 2 + 4, -h / 2 + 4, w - 8, h - 8, 5);
    ctx.stroke();
    ctx.setLineDash([]);

    // Cute centered pink cat paw print inside stamp
    ctx.fillStyle = "#F06D9E";
    ctx.beginPath();
    ctx.ellipse(0, 8, 12, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    const toes = [
      [-13, -6, 4.4],
      [-5, -13, 4.8],
      [5, -13, 4.8],
      [13, -6, 4.4],
    ];
    for (const [tx, ty, tr] of toes) {
      ctx.beginPath();
      ctx.arc(tx, ty, tr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Gentle wavy postal cancel marks extending softly left of the stamp
    ctx.strokeStyle = "rgba(155, 140, 212, 0.42)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i += 1) {
      const wy = -12 + i * 12;
      ctx.beginPath();
      ctx.moveTo(-w / 2 - 46, wy);
      ctx.quadraticCurveTo(-w / 2 - 32, wy - 5, -w / 2 - 20, wy);
      ctx.quadraticCurveTo(-w / 2 - 10, wy + 5, -w / 2 + 2, wy);
      ctx.stroke();
    }

    ctx.restore();
  }

  // Local-only custom postcard photo (stays 100% in browser memory, zero server upload!)
  let customPhotoImg = null;
  let customPhotoObjectUrl = null;

  function drawCoverSource(ctx, src, x, y, w, h) {
    const sw = src.naturalWidth || src.width;
    const sh = src.naturalHeight || src.height;
    if (!sw || !sh) return;
    const srcRatio = sw / sh;
    const dstRatio = w / h;
    let sx = 0,
      sy = 0,
      cw = sw,
      ch = sh;
    if (srcRatio > dstRatio) {
      cw = sh * dstRatio;
      sx = (sw - cw) / 2;
    } else {
      ch = sw / dstRatio;
      sy = (sh - ch) / 2;
    }
    ctx.drawImage(src, sx, sy, cw, ch, x, y, w, h);
  }

  function drawCertificateCanvas() {
    const canvas = el.certificateCanvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = 1200;
    const H = 675;
    const rawName = (state.feederName || "").trim();
    const rawNote = (state.feederNote || "").trim();

    // 1. Soft pastel outer trim
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#D6F0FF");
    bg.addColorStop(0.55, "#F3EEFF");
    bg.addColorStop(1, "#FFF1E5");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Unified clean white physical stationery card
    ctx.fillStyle = "#FFFFFF";
    roundRect(ctx, 22, 22, W - 44, H - 44, 30);
    ctx.fill();

    // 2. Left Half: User's Local Photo OR Frozen Front-Facing Moncu Portrait
    const artX = 44;
    const artY = 44;
    const artW = 532;
    const artH = H - 88;

    ctx.save();
    roundRect(ctx, artX, artY, artW, artH, 22);
    ctx.fillStyle = "#B8E5FC";
    ctx.fill();
    ctx.clip();

    if (customPhotoImg && customPhotoImg.complete && customPhotoImg.naturalWidth > 0) {
      drawCoverSource(ctx, customPhotoImg, artX, artY, artW, artH);
    } else {
      const neutralCanvas = catStage ? catStage.getSnapshotCanvas() : null;
      if (neutralCanvas) {
        drawCoverSource(ctx, neutralCanvas, artX, artY, artW, artH);
      }
    }
    ctx.restore();

    // Delicate physical postcard vertical fold rule
    ctx.save();
    ctx.strokeStyle = "rgba(182, 169, 232, 0.36)";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.moveTo(604, 58);
    ctx.lineTo(604, H - 58);
    ctx.stroke();
    ctx.restore();

    // 3. Top of Right Panel:
    //    Left side (Red Box 2): Clean personal fed count pill balancing the paw stamp
    const fedNum = Math.max(0, state.personalFeeds);
    const fedLabel = `♥  Fed ${formatNumber(fedNum)} ${fedNum === 1 ? "dish" : "dishes"}`;
    ctx.save();
    ctx.font = '600 20px "Fredoka", sans-serif';
    const pillTextW = ctx.measureText(fedLabel).width;
    const pillW = Math.ceil(pillTextW + 38);
    const pillH = 42;
    const pillX = 636;
    const pillY = 76;

    ctx.fillStyle = "#F5F1FF";
    roundRect(ctx, pillX, pillY, pillW, pillH, 21);
    ctx.fill();
    ctx.strokeStyle = "#E4DCFA";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#F06D9E";
    ctx.fillText("♥", pillX + 18, pillY + 28);
    ctx.fillStyle = "#5B4D7A";
    ctx.fillText(
      `Fed ${formatNumber(fedNum)} ${fedNum === 1 ? "dish" : "dishes"}`,
      pillX + 42,
      pillY + 28
    );
    ctx.restore();

    //    Right side: Charming Miniature Scalloped Paw Postage Stamp
    drawPawStamp(ctx, W - 134, 54);

    // 4. Right Half Center: Clean Pink Title + Big Hero Blessing Message (No Divider Bar)
    const rightLeft = 636;
    const rightRight = W - 58;
    const rightW = rightRight - rightLeft;
    const cx = rightLeft + rightW / 2;

    const cleanNote = rawNote
      ? rawNote.replace(/^[“"]+|[”"]+$/g, "")
      : "Thinking of you today! Hope your week is warm, cozy, and full of treats.";

    const titleText = rawName || "A Warm Wish for You";
    let titleFontSize = 30;
    ctx.font = `700 ${titleFontSize}px "Fredoka", "Nunito", sans-serif`;
    while (titleFontSize > 24 && ctx.measureText(titleText).width > rightW - 28) {
      titleFontSize -= 2;
      ctx.font = `700 ${titleFontSize}px "Fredoka", "Nunito", sans-serif`;
    }

    const noteFontSize =
      cleanNote.length <= 36 ? 46 : cleanNote.length <= 68 ? 39 : 35;
    const lineHeight = Math.round(noteFontSize * 1.38);

    ctx.font = `600 ${noteFontSize}px "Fredoka", "Nunito", sans-serif`;
    const lines = wrapCanvasText(ctx, cleanNote, rightW - 28).slice(0, 4);

    const titleCapH = Math.round(titleFontSize * 0.78);
    const gapTitleToBody = 32;
    const bodyCapH = Math.round(noteFontSize * 0.78);
    const bodyVisualH = Math.max(0, lines.length - 1) * lineHeight + bodyCapH;
    const totalVisualH = titleCapH + gapTitleToBody + bodyVisualH;

    // Vertically center cleanly between top pill/stamp (y≈142) and bottom signature (y≈592)
    const zoneCenterY = 368;
    const blockTop = Math.round(zoneCenterY - totalVisualH / 2);
    const titleBaselineY = blockTop + titleCapH;
    const firstLineY = titleBaselineY + gapTitleToBody + bodyCapH;

    ctx.textAlign = "center";

    // Refined pink title above the hero blessing
    ctx.fillStyle = "#F06D9E";
    ctx.font = `700 ${titleFontSize}px "Fredoka", "Nunito", sans-serif`;
    ctx.fillText(titleText, cx, titleBaselineY);

    // Big hero blessing message body
    ctx.fillStyle = "#3D315B";
    ctx.font = `600 ${noteFontSize}px "Fredoka", "Nunito", sans-serif`;
    lines.forEach((line, idx) => {
      ctx.fillText(line, cx, firstLineY + idx * lineHeight);
    });

    // 5. Whisper-Quiet Bottom-Right Signature
    ctx.textAlign = "right";
    ctx.fillStyle = "#A092C4";
    ctx.font = '600 22px "Fredoka", sans-serif';
    ctx.fillText("— Mochi", rightRight - 28, H - 62);

    ctx.fillStyle = "#F06D9E";
    ctx.font = '700 22px "Fredoka", sans-serif';
    ctx.fillText("♥", rightRight - 4, H - 62);
  }

  function wrapCanvasText(ctx, text, maxWidth) {
    const words = String(text || "").split(/\s+/);
    const lines = [];
    let current = "";
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = w;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function openStampModal() {
    el.feederNameInput.value = state.feederName;
    if (el.feederNoteInput) el.feederNoteInput.value = state.feederNote;
    if (el.inappSaveBox) el.inappSaveBox.hidden = true;
    el.stampModal.hidden = false;
    drawCertificateCanvas();
    recordEngagementForAds("open_stamp_modal", true);
  }

  function closeStampModal() {
    el.stampModal.hidden = true;
  }

  function getSharePayload() {
    const byFeeds = getSortedCountries("feeds");
    const idx = byFeeds.findIndex((c) => c.code === state.viewerCountry);
    const rank = idx >= 0 ? idx + 1 : 1;
    const flag = getCountryFlag(state.viewerCountry);
    const country = getCountryName(state.viewerCountry);
    const treats = Math.max(1, state.personalFeeds);
    const note = (state.feederNote || "").trim();

    const text = note
      ? `${note} — I just fed Mochi ${formatNumber(treats)} dishes for ${flag} ${country} (#${rank} worldwide)! Come feed him too:`
      : `I just fed Mochi ${formatNumber(treats)} dishes for ${flag} ${country} (#${rank} worldwide)! See which dish he actually likes:`;

    const url =
      window.location.protocol.startsWith("http") &&
      !window.location.hostname.includes("localhost") &&
      !window.location.hostname.startsWith("127.")
        ? window.location.origin
        : "https://yymakes.online";

    return { text, url };
  }

  async function handleSocialShare(platform) {
    const { text, url } = getSharePayload();
    recordEngagementForAds(`share_${platform}`, true);

    if (platform === "facebook") {
      const p = new URLSearchParams({ u: url, quote: text });
      window.open(
        `https://www.facebook.com/sharer/sharer.php?${p.toString()}`,
        "_blank",
        "noopener,noreferrer"
      );
      return;
    }

    if (platform === "x") {
      const p = new URLSearchParams({ text, url });
      window.open(
        `https://x.com/intent/tweet?${p.toString()}`,
        "_blank",
        "noopener,noreferrer"
      );
      return;
    }

    if (platform === "whatsapp") {
      const p = new URLSearchParams({ text: `${text} ${url}` });
      window.open(
        `https://api.whatsapp.com/send?${p.toString()}`,
        "_blank",
        "noopener,noreferrer"
      );
      return;
    }

    if (platform === "telegram") {
      const p = new URLSearchParams({ url, text });
      window.open(
        `https://t.me/share/url?${p.toString()}`,
        "_blank",
        "noopener,noreferrer"
      );
      return;
    }

    if (platform === "copy") {
      // On mobile, offer native OS share sheet (iMessage, Instagram, Messenger, Discord) if available
      if (navigator.share) {
        try {
          await navigator.share({ title: "Feed Mochi", text, url });
          return;
        } catch {
          // Fall through to copy
        }
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
          await navigator.clipboard.writeText(`${text} ${url}`);
          if (el.copyShareLabel) {
            el.copyShareLabel.textContent = "Copied!";
            setTimeout(() => {
              el.copyShareLabel.textContent = "Copy Link";
            }, 2200);
          }
        } catch {}
      }
    }
  }

  function recordEngagementForAds(reason, highIntent = false) {
    AD_CONFIG._interactions += 1;
    const threshold = highIntent
      ? Math.max(2, AD_CONFIG.armAfterInteractions - 1)
      : AD_CONFIG.armAfterInteractions;
    if (AD_CONFIG._interactions >= threshold) {
      maybeTriggerMonetizationHook(reason);
    }
  }

  function maybeTriggerMonetizationHook(reason) {
    if (!AD_CONFIG.enabled) return;
    const now = Date.now();
    const last = Number(localStorage.getItem(STORAGE_KEYS.lastAdTs)) || 0;
    if (now - last < AD_CONFIG.cooldownHours * 3600 * 1000) return;
    localStorage.setItem(STORAGE_KEYS.lastAdTs, String(now));
    AD_CONFIG.onTrigger(reason);
  }

  function disableMobileZoom() {
    // Prevent iOS Safari pinch-to-zoom gestures
    const blockEvent = (e) => {
      if (e.cancelable) e.preventDefault();
    };
    document.addEventListener("gesturestart", blockEvent, { passive: false });
    document.addEventListener("gesturechange", blockEvent, { passive: false });
    document.addEventListener("gestureend", blockEvent, { passive: false });

    // Prevent double-click zoom outside text inputs
    document.addEventListener(
      "dblclick",
      (e) => {
        const target = e.target;
        if (target instanceof Element && target.closest("input, textarea")) return;
        if (e.cancelable) e.preventDefault();
      },
      { passive: false }
    );

    // Block multi-finger pinch zoom and rapid double-tap zoom without dropping button taps
    let lastTouchEndTs = 0;
    let touchStartX = 0;
    let touchStartY = 0;
    let touchMoved = false;

    document.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches && e.touches.length > 1) {
          if (e.cancelable) e.preventDefault();
          touchMoved = true;
          return;
        }
        const t = e.touches && e.touches[0];
        if (t) {
          touchStartX = t.clientX;
          touchStartY = t.clientY;
          touchMoved = false;
        }
      },
      { passive: false }
    );

    document.addEventListener(
      "touchmove",
      (e) => {
        if (e.touches && e.touches.length > 1) {
          if (e.cancelable) e.preventDefault();
          touchMoved = true;
          return;
        }
        if (!touchMoved && e.touches && e.touches[0]) {
          const dx = Math.abs(e.touches[0].clientX - touchStartX);
          const dy = Math.abs(e.touches[0].clientY - touchStartY);
          if (dx > 8 || dy > 8) touchMoved = true;
        }
      },
      { passive: false }
    );

    document.addEventListener(
      "touchend",
      (e) => {
        const now = Date.now();
        const target = e.target;
        const isEditable =
          target instanceof Element &&
          Boolean(target.closest("input, textarea, select"));
        const isCanvas =
          target instanceof Element &&
          Boolean(target.closest("canvas"));

        if (
          !touchMoved &&
          !isEditable &&
          !isCanvas &&
          e.changedTouches &&
          e.changedTouches.length === 1 &&
          now - lastTouchEndTs <= 350 &&
          e.cancelable
        ) {
          e.preventDefault();
          const clickable =
            target instanceof Element ? target.closest("button, a[href]") : null;
          if (clickable && !clickable.disabled) {
            clickable.click();
          }
        }
        lastTouchEndTs = now;
      },
      { passive: false }
    );
  }

  function bindEvents() {
    disableMobileZoom();
    el.dishBtns.forEach((btn) => {
      const dishKey = btn.dataset.dish;
      if (!DISH_LABELS[dishKey]) return;

      btn.addEventListener("pointerenter", () => {
        if (catStage) catStage.hoverDish(dishKey, true);
      });
      btn.addEventListener("pointerleave", () => {
        if (catStage) catStage.hoverDish(dishKey, false);
      });
      btn.addEventListener("click", () => {
        btn.blur();
        creditDishServed(dishKey, true);
      });
    });

    el.feedButton.addEventListener("click", () => {
      el.feedButton.blur();
      serveRandomDish();
    });

    // Keyboard: Escape closes modal; Spacebar is strictly disabled for feeding!
    window.addEventListener("keydown", (e) => {
      if (e.code === "Escape" && !el.stampModal.hidden) {
        closeStampModal();
        return;
      }
      if (e.code === "Space") {
        const tag = document.activeElement?.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA") {
          e.preventDefault();
        }
      }
    });

    el.soundToggle.setAttribute("aria-pressed", String(audio.enabled));
    el.soundToggle.addEventListener("click", () => {
      audio.setEnabled(!audio.enabled);
      el.soundToggle.setAttribute("aria-pressed", String(audio.enabled));
      if (audio.enabled) audio.playServe(false);
    });

    el.countryOverride.addEventListener("change", (e) => {
      if (state.mode === "live") return;
      state.viewerCountry = e.target.value;
      localStorage.setItem(STORAGE_KEYS.viewerOverride, state.viewerCountry);
      ensureCountryInList(state.viewerCountry);
      recalculateTotals();
      renderAll();
    });

    el.ledgerTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        state.sortBy = tab.dataset.sort === "online" ? "online" : "feeds";
        el.ledgerTabs.forEach((t) => {
          const active = t === tab;
          t.classList.toggle("is-active", active);
          t.setAttribute("aria-selected", String(active));
        });
        recordEngagementForAds("switch_ledger_tab", true);
        renderLedgerRows();
      });
    });

    el.countrySearch.addEventListener("input", (e) => {
      state.searchQuery = e.target.value || "";
      renderLedgerRows();
    });

    el.openStampBtn.addEventListener("click", openStampModal);
    if (el.restPostcardBtn) {
      el.restPostcardBtn.addEventListener("click", openStampModal);
    }
    el.closeStampBtn.addEventListener("click", closeStampModal);
    el.stampModal.addEventListener("click", (e) => {
      if (e.target === el.stampModal) closeStampModal();
    });

    function syncStampInputsAndRedraw() {
      state.feederName = el.feederNameInput.value.trim();
      state.feederNote = el.feederNoteInput ? el.feederNoteInput.value.trim() : "";
      localStorage.setItem(STORAGE_KEYS.feederName, state.feederName);
      localStorage.setItem(STORAGE_KEYS.feederNote, state.feederNote);
      drawCertificateCanvas();
    }

    el.feederNameInput.addEventListener("input", syncStampInputsAndRedraw);
    if (el.feederNoteInput) {
      el.feederNoteInput.addEventListener("input", syncStampInputsAndRedraw);
    }

    // Local-only custom photo picker (zero server upload — rendered purely in client browser!)
    if (el.uploadPhotoBtn && el.postcardPhotoInput) {
      el.uploadPhotoBtn.addEventListener("click", () => {
        el.postcardPhotoInput.click();
      });

      el.postcardPhotoInput.addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        if (customPhotoObjectUrl) {
          URL.revokeObjectURL(customPhotoObjectUrl);
        }
        customPhotoObjectUrl = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          customPhotoImg = img;
          if (el.resetPhotoBtn) el.resetPhotoBtn.hidden = false;
          drawCertificateCanvas();
        };
        img.src = customPhotoObjectUrl;
        el.postcardPhotoInput.value = "";
      });
    }

    if (el.resetPhotoBtn) {
      el.resetPhotoBtn.addEventListener("click", () => {
        if (customPhotoObjectUrl) {
          URL.revokeObjectURL(customPhotoObjectUrl);
          customPhotoObjectUrl = null;
        }
        customPhotoImg = null;
        el.resetPhotoBtn.hidden = true;
        drawCertificateCanvas();
      });
    }

    const presetTitleSet = new Set(
      el.blessingPresets
        .map((p) => (p.dataset.title || "").trim())
        .filter(Boolean)
    );

    el.blessingPresets.forEach((pill) => {
      pill.addEventListener("click", () => {
        const title = (pill.dataset.title || "").trim();
        const note = pill.dataset.note || "";
        el.blessingPresets.forEach((p) => p.classList.toggle("is-active", p === pill));
        if (el.feederNameInput && title) {
          const currentTitle = el.feederNameInput.value.trim();
          if (!currentTitle || presetTitleSet.has(currentTitle)) {
            el.feederNameInput.value = title;
          }
        }
        if (el.feederNoteInput) el.feederNoteInput.value = note;
        pill.blur();
        syncStampInputsAndRedraw();
      });
    });

    el.downloadStampBtn.addEventListener("click", () => {
      syncStampInputsAndRedraw();
      const dataUrl = el.certificateCanvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.download = `feed-mochi-postcard-${state.viewerCountry.toLowerCase()}.png`;
      link.href = dataUrl;
      link.click();

      if (el.inappSaveImg && el.inappSaveBox) {
        el.inappSaveImg.src = dataUrl;
        el.inappSaveBox.hidden = false;
      }

      maybeTriggerMonetizationHook("download_certificate");
    });

    if (el.shareTriggerBtn && el.sharePopoverWrap) {
      el.shareTriggerBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const isOpen = el.sharePopoverWrap.classList.toggle("is-open");
        el.shareTriggerBtn.setAttribute("aria-expanded", String(isOpen));
      });
      document.addEventListener("click", (e) => {
        if (!el.sharePopoverWrap.contains(e.target)) {
          el.sharePopoverWrap.classList.remove("is-open");
          el.shareTriggerBtn.setAttribute("aria-expanded", "false");
        }
      });
    }

    el.socialShareBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const platform = btn.dataset.share;
        if (el.sharePopoverWrap) {
          el.sharePopoverWrap.classList.remove("is-open");
        }
        if (platform) handleSocialShare(platform);
      });
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushPendingFeeds(true);
    });
    window.addEventListener("pagehide", () => flushPendingFeeds(true));
  }

  function init() {
    populateCountrySelector();
    bindEvents();
    updateRestUi();
    fetchServerState();

    setInterval(() => {
      if (state.pendingCount > 0) flushPendingFeeds(false);
    }, 3500);

    setInterval(() => {
      if (state.mode === "live" && !document.hidden) fetchServerState();
    }, 10000);

    setInterval(runPreviewPulse, 2600);
  }

  init();
})();
