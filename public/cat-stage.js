/* ==========================================================================
   Feed Mochi — Official Rive State Machine Interactive Stage
   - Matches canvas aspect ratio directly to Rive artboard bounds (zero strips)
   - Full native hover, click & drag inside canvas + 1-tap dish buttons
   - Live high-res canvas snapshot export for Blessing Postcard
   ========================================================================== */

(() => {
  "use strict";

  const RIV_SRC = "./assets/22570-42227-feed-moncu.riv?v=1";
  const LOCAL_RIV_SCRIPT = "./assets/feed-moncu.local.js";
  const LOCAL_WASM_URL = "./vendor/rive-lite.wasm?v=2.58.0";
  const LOCAL_WASM_FALLBACK_URL = "./vendor/rive-lite-fallback.wasm?v=2.58.0";
  const CDN_WASM_URL =
    "https://cdn.jsdelivr.net/npm/@rive-app/canvas-lite@2.58.0/rive.wasm";
  const CDN_WASM_FALLBACK_URL =
    "https://cdn.jsdelivr.net/npm/@rive-app/canvas-lite@2.58.0/rive_fallback.wasm";
  const STATE_MACHINE_NAME = "State Machine 1";
  const IS_FILE_PROTOCOL = window.location.protocol === "file:";

  // Configure self-hosted WASM on HTTP/HTTPS (or CORS-enabled CDN WASM when double-clicked via file://)
  // and kick off WASM compilation immediately.
  if (window.rive && window.rive.RuntimeLoader) {
    const loader = window.rive.RuntimeLoader;
    if (typeof loader.setWasmUrl === "function") {
      loader.setWasmUrl(IS_FILE_PROTOCOL ? CDN_WASM_URL : LOCAL_WASM_URL);
    }
    if (typeof loader.setWasmFallbackUrl === "function") {
      loader.setWasmFallbackUrl(
        IS_FILE_PROTOCOL ? CDN_WASM_FALLBACK_URL : LOCAL_WASM_FALLBACK_URL
      );
    }
    if (typeof loader.awaitInstance === "function") {
      loader.awaitInstance().catch(() => {});
    }
  }

  function decodeBase64ToArrayBuffer(b64) {
    const bin = window.atob(b64);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes.buffer;
  }

  function loadLocalFileRivBuffer() {
    if (typeof window.__MOCHI_RIV_BASE64__ === "string" && window.__MOCHI_RIV_BASE64__.length > 0) {
      return Promise.resolve(decodeBase64ToArrayBuffer(window.__MOCHI_RIV_BASE64__));
    }
    return new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = LOCAL_RIV_SCRIPT;
      script.onload = () => {
        if (typeof window.__MOCHI_RIV_BASE64__ === "string" && window.__MOCHI_RIV_BASE64__.length > 0) {
          try {
            resolve(decodeBase64ToArrayBuffer(window.__MOCHI_RIV_BASE64__));
            return;
          } catch {
            // Fall through
          }
        }
        resolve(null);
      };
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
    });
  }

  const DISH_INPUTS = {
    fish: {
      connect: "fish-connected",
      hover: "fish-hovered",
      press: "fish-pressed",
      stateHint: "eating-fish",
      label: "Fish",
    },
    wetfood: {
      connect: "wetfood-connected",
      hover: "wetfood-hovered",
      press: "wetfood-pressed",
      stateHint: "eating-wetfood",
      label: "Wet Tin",
    },
    dryfood: {
      connect: "dryfood-connected",
      hover: "dryfood-hovered",
      press: "dryfood-pressed",
      stateHint: "eating-dryfood",
      label: "Kibble",
    },
    chicken: {
      connect: "chicken-connected",
      hover: "chicken-hovered",
      press: "chicken-pressed",
      stateHint: "eating-chicken",
      label: "Chicken",
    },
    meat: {
      connect: "meat-connected",
      hover: "meat-hovered",
      press: "meat-pressed",
      stateHint: "eating-meat",
      label: "Steak",
    },
  };

  class RiveCatStage {
    constructor(containerEl, hooks = {}) {
      this.container = containerEl;
      this.hooks = hooks; // { onReady, onCanvasFeed, onError }
      this.riveInstance = null;
      this.inputsByKey = new Map();
      this.isReady = false;
      this.neutralPortraitCanvas = null;
      this.lastButtonFeedTs = 0;
      this.lastCanvasFeedTs = 0;
      this.activeDishHover = null;

      this.mountCanvas();
      this.initRive();
    }

    mountCanvas() {
      this.container.innerHTML = "";
      this.canvas = document.createElement("canvas");
      this.canvas.id = "rive-cat-canvas";
      this.canvas.className = "rive-cat-canvas";
      this.canvas.setAttribute(
        "aria-label",
        "Feed Mochi interactive pastel table — hover, click, or drag dishes to Mochi"
      );

      this.loadingEl = document.createElement("div");
      this.loadingEl.className = "rive-loading-note";
      this.loadingEl.textContent = "Loading Mochi…";

      this.container.appendChild(this.canvas);
      this.container.appendChild(this.loadingEl);
    }

    async initRive() {
      if (typeof window.rive === "undefined" || !window.rive.Rive) {
        this.loadingEl.textContent = "Unable to load animation.";
        if (typeof this.hooks.onError === "function") {
          this.hooks.onError(new Error("Rive runtime missing"));
        }
        return;
      }

      // Use Fit.Cover + exact artboard aspect sync so zero letterbox bars appear
      const fitMode =
        window.rive.Fit && window.rive.Fit.Cover ? window.rive.Fit.Cover : "cover";
      const alignMode =
        window.rive.Alignment && window.rive.Alignment.Center
          ? window.rive.Alignment.Center
          : "center";

      const layout = window.rive.Layout
        ? new window.rive.Layout({ fit: fitMode, alignment: alignMode })
        : undefined;

      let preloadedBuffer = null;
      if (IS_FILE_PROTOCOL) {
        preloadedBuffer = await loadLocalFileRivBuffer();
      } else if (window.__MOCHI_RIV_PROMISE__) {
        try {
          preloadedBuffer = await window.__MOCHI_RIV_PROMISE__;
        } catch {
          preloadedBuffer = null;
        }
      }

      const riveOptions = {
        canvas: this.canvas,
        autoplay: true,
        stateMachines: STATE_MACHINE_NAME,
        layout,
        shouldDisableRiveListeners: false,
        onLoad: () => {
          this.isReady = true;
          this.loadingEl.hidden = true;
          this.syncArtboardAspect();
          this.resize();
          this.cacheInputs();
          this.bindResize();
          // Capture one crisp, front-facing neutral portrait right after first render
          // so the Postcard never catches mid-idle eye-glances or eye-rolls!
          requestAnimationFrame(() => {
            requestAnimationFrame(() => this.captureNeutralPortrait());
          });
          if (typeof this.hooks.onReady === "function") {
            this.hooks.onReady(Array.from(this.inputsByKey.keys()));
          }
        },
        onLoadError: (err) => {
          this.loadingEl.textContent = IS_FILE_PROTOCOL
            ? "Local preview needs internet or a local HTTP server."
            : "Failed to load animation.";
          if (typeof this.hooks.onError === "function") {
            this.hooks.onError(err);
          }
        },
        onStateChange: (event) => {
          this.handleStateChange(event);
        },
      };

      if (preloadedBuffer && preloadedBuffer.byteLength > 0) {
        riveOptions.buffer = preloadedBuffer;
      } else {
        riveOptions.src = RIV_SRC;
      }

      this.riveInstance = new window.rive.Rive(riveOptions);
    }

    syncArtboardAspect() {
      try {
        const b = this.riveInstance && this.riveInstance.bounds;
        if (b) {
          const bw = Math.abs(b.maxX - b.minX);
          const bh = Math.abs(b.maxY - b.minY);
          if (bw > 10 && bh > 10) {
            this.container.style.aspectRatio = `${bw} / ${bh}`;
          }
        }
      } catch {
        // Keep CSS fallback ratio
      }
    }

    resize() {
      if (!this.riveInstance) return;
      try {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.riveInstance.resizeDrawingSurfaceToCanvas(dpr);
      } catch {
        // Ignore transient resize errors
      }
    }

    bindResize() {
      if (typeof ResizeObserver !== "undefined") {
        this.ro = new ResizeObserver(() => {
          requestAnimationFrame(() => this.resize());
        });
        this.ro.observe(this.container);
      } else {
        window.addEventListener("resize", () => this.resize());
      }
    }

    cacheInputs() {
      this.inputsByKey.clear();
      if (!this.riveInstance) return;
      const list = this.riveInstance.stateMachineInputs(STATE_MACHINE_NAME) || [];
      for (const input of list) {
        const key = String(input.name || "").trim().toLowerCase();
        this.inputsByKey.set(key, input);
      }
    }

    getInput(normalizedKey) {
      return this.inputsByKey.get(normalizedKey) || null;
    }

    fireTrigger(normalizedKey) {
      const inp = this.getInput(normalizedKey);
      if (inp && typeof inp.fire === "function") {
        inp.fire();
        return true;
      }
      return false;
    }

    setBool(normalizedKey, val) {
      const inp = this.getInput(normalizedKey);
      if (inp && typeof inp.value !== "undefined") {
        inp.value = Boolean(val);
        return true;
      }
      return false;
    }

    feed(dishKey) {
      if (!this.isReady) return false;
      const spec = DISH_INPUTS[dishKey] || DISH_INPUTS.fish;
      this.lastButtonFeedTs = performance.now();

      this.setBool(spec.press, true);
      this.fireTrigger(spec.connect);
      setTimeout(() => {
        this.setBool(spec.press, false);
      }, 240);
      return true;
    }

    hoverDish(dishKey, isHovering) {
      if (!this.isReady) return;
      const spec = DISH_INPUTS[dishKey];
      if (!spec) return;

      if (isHovering) {
        if (this.activeDishHover && this.activeDishHover !== dishKey) {
          const prev = DISH_INPUTS[this.activeDishHover];
          if (prev) this.setBool(prev.hover, false);
        }
        this.activeDishHover = dishKey;
        this.setBool(spec.hover, true);
      } else {
        if (this.activeDishHover === dishKey) this.activeDishHover = null;
        this.setBool(spec.hover, false);
      }
    }

    handleStateChange(event) {
      const states = Array.isArray(event && event.data) ? event.data : [];
      if (states.length === 0) return;

      const now = performance.now();
      for (const rawName of states) {
        const lower = String(rawName || "").toLowerCase();
        for (const [dishKey, spec] of Object.entries(DISH_INPUTS)) {
          if (lower.includes(spec.stateHint)) {
            const fromExternalBtn = now - this.lastButtonFeedTs < 650;
            const debounced = now - this.lastCanvasFeedTs < 550;
            if (!fromExternalBtn && !debounced) {
              this.lastCanvasFeedTs = now;
              if (typeof this.hooks.onCanvasFeed === "function") {
                this.hooks.onCanvasFeed(dishKey);
              }
            }
            return;
          }
        }
      }
    }

    captureNeutralPortrait() {
      if (!this.isReady || !this.canvas || this.canvas.width === 0) return;
      try {
        const snap = document.createElement("canvas");
        snap.width = this.canvas.width;
        snap.height = this.canvas.height;
        const sctx = snap.getContext("2d");
        if (sctx) {
          sctx.drawImage(this.canvas, 0, 0);
          this.neutralPortraitCanvas = snap;
        }
      } catch {
        // Fallback to live canvas if needed
      }
    }

    getSnapshotCanvas() {
      if (this.neutralPortraitCanvas && this.neutralPortraitCanvas.width > 0) {
        return this.neutralPortraitCanvas;
      }
      return this.isReady && this.canvas && this.canvas.width > 0
        ? this.canvas
        : null;
    }

    getCenterPoint(containerRect) {
      const r = this.canvas.getBoundingClientRect();
      return {
        x: r.left - containerRect.left + r.width * 0.5,
        y: r.top - containerRect.top + r.height * 0.42,
      };
    }
  }

  window.RiveCatStage = RiveCatStage;
  window.MONCU_DISHES = DISH_INPUTS;
})();
