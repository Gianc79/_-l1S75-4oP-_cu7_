// Bootstrap principale app v. 1.92, gestione header/navigazione, splash, blocco verticale e uscita app
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { state } from "./state.js";
import { APP_VERSION, CART_CELEBRATION_DATA_URI, DB_VERSION } from "./data.js";
import { $, esc, fitSingleLineTitles } from "./calculations.js";
import { activeList, getOne, openDB, putOne } from "./storage.js";
import { bindToastSwipe, confirmDialog, goBack, handleAppBack, initGlobalInputUndo, isInstalledPwa, setPage, updateScrollTopButton, updateStickyHeaderOffset } from "./ui.js";
import { openAddItem } from "./shoppingList.js";
import { importBackup, openUtilityMenu } from "./history.js";
import { mountStaticOfficeIcons } from "./components/OfficeIcons.tsx";
import { render } from "./router.js";

export { render };

export async function init() {
  mountStaticOfficeIcons();
  const splashStartedAt = performance.now();
  const splashEl = $("#appSplashOverlay");
  const hideSplash = () => {
    if (!splashEl || splashEl.dataset.closing === "1") return;
    splashEl.dataset.closing = "1";
    splashEl.classList.add("is-hiding");
    setTimeout(() => { splashEl.classList.add("hidden"); }, 280);
  };
  splashEl?.addEventListener("click", hideSplash, { once: true });

  const preloadCartImg = new Image();
  preloadCartImg.onerror = () => {
    if (state.CART_CELEBRATION_IMG === "./CarrelloSpesa.webp") {
      state.CART_CELEBRATION_IMG = "./public/CarrelloSpesa.webp";
      preloadCartImg.src = state.CART_CELEBRATION_IMG;
    } else if (CART_CELEBRATION_DATA_URI) {
      state.CART_CELEBRATION_IMG = CART_CELEBRATION_DATA_URI;
    }
  };
  preloadCartImg.src = state.CART_CELEBRATION_IMG;

  try {
    state.db = await openDB();
    await activeList();
    if (!await getOne("settings", "main")) await putOne("settings", { id: "main", defaultStoreId: null, currency: "EUR" });
    await putOne("meta", { key: "schemaVersion", value: DB_VERSION });
  } catch (e) {
    $("#appMain").innerHTML = `<div class="empty"><strong>Impossibile aprire l'archivio locale.</strong><br>${esc(e.message)}<br>Prova ad aprire l'app con un browser aggiornato.</div>`;
    return;
  }

  // Ripristina filtri negozio e reparto lista salvati
  try {
    const savedStore = localStorage.getItem("spesaSuMisura.selectedStore");
    if (savedStore) {
      state.selectedStore = savedStore === "none" ? "__none__" : savedStore;
    } else {
      state.selectedStore = "all";
    }
    state.selectedStores = state.selectedStore === "all"
      ? ["all"]
      : [state.selectedStore === "__none__" ? "none" : state.selectedStore];
    const savedCat = localStorage.getItem("spesaSuMisura.selectedCategory");
    state.selectedCategory = savedCat || "all";
  } catch (_) {
    state.selectedStore = "all";
    state.selectedStores = ["all"];
    state.selectedCategory = "all";
  }

  // Atterraggio diretto su Lista all'apertura
  state.page = "list";
  state.pageStack = [];

  // Bottom nav (4 tab: list, catalog, archive, stats)
  document.querySelectorAll(".nav-btn").forEach((b) => b.addEventListener("click", () => {
    setPage(b.dataset.page, { clearStack: true });
  }));

  // Header back button (sottopagine)
  $("#headerBackBtn")?.addEventListener("click", () => goBack());

  // Footer lista -> Aggiungi articolo
  $("#footerAddItemBtn")?.addEventListener("click", () => openAddItem());

  // Gestione uscita dall'app
  let exitFallbackTimer = null;
  let exitOverlayHiddenWhileBg = false;
  const hideExitOverlay = () => {
    const ov = $("#appExitOverlay");
    if (ov) {
      ov.classList.remove("active");
      ov.setAttribute("aria-hidden", "true");
    }
    exitOverlayHiddenWhileBg = false;
  };
  const attemptExitApp = () => {
    if (Capacitor.isNativePlatform()) {
      App.exitApp();
      return;
    }
    const inPwa = isInstalledPwa();
    clearTimeout(exitFallbackTimer);
    let closedOrHidden = false;
    const cancelFallback = () => {
      closedOrHidden = true;
      clearTimeout(exitFallbackTimer);
      window.removeEventListener("pagehide", cancelFallback);
      document.removeEventListener("visibilitychange", onExitVis);
    };
    const onExitVis = () => { if (document.hidden) cancelFallback(); };
    window.addEventListener("pagehide", cancelFallback, { once: true });
    document.addEventListener("visibilitychange", onExitVis);
    try { navigator.app?.exitApp?.(); } catch (_) {}
    try { window.Capacitor?.Plugins?.App?.exitApp?.(); } catch (_) {}
    try { window.close(); } catch (_) {}
    if (!inPwa) {
      try { window.open("", "_self")?.close?.(); } catch (_) {}
    }
    exitFallbackTimer = setTimeout(() => {
      window.removeEventListener("pagehide", cancelFallback);
      document.removeEventListener("visibilitychange", onExitVis);
      if (closedOrHidden || window.closed || document.hidden) return;
      const ov = $("#appExitOverlay");
      if (ov) {
        const desc = ov.querySelector(".orientation-lock-desc");
        if (desc) {
          desc.textContent = inPwa
            ? "Il sistema operativo del telefono non permette la chiusura automatica delle app web. Scorri dal basso o usa il tasto Home per tornare alla schermata del telefono."
            : "Hai chiuso SpesaSuMisura. Ora puoi chiudere questa scheda del browser.";
        }
        ov.classList.add("active");
        ov.setAttribute("aria-hidden", "false");
      }
    }, 350);
  };
  const confirmExitApp = async (opts = {}) => {
    await confirmDialog("Uscire dall'app?", "Vuoi chiudere SpesaSuMisura?", "Esci", {
      overlay: !!opts?.overlay,
      cancelFirst: true,
      center: true,
      blueHeader: true,
      onConfirm: attemptExitApp
    });
  };
  document.addEventListener("visibilitychange", () => {
    const ov = $("#appExitOverlay");
    if (!ov || !ov.classList.contains("active")) return;
    if (document.hidden) exitOverlayHiddenWhileBg = true;
    else if (exitOverlayHiddenWhileBg) hideExitOverlay();
  });
  $("#reopenAppBtn")?.addEventListener("click", hideExitOverlay);

  // Menu utilità in alto a destra (⋮) e pulsante dedicato Esci dall'app
  $("#utilityMenuBtn")?.addEventListener("click", () => openUtilityMenu());
  $("#headerExitBtn")?.addEventListener("click", () => confirmExitApp({ overlay: true }));

  // Input file nascosto per Ripristina backup
  const globalInput = document.createElement("input");
  globalInput.type = "file";
  globalInput.accept = "application/json,.json";
  globalInput.className = "hidden";
  globalInput.id = "globalBackupFile";
  document.body.appendChild(globalInput);
  globalInput.addEventListener("change", (e) => {
    if (e.target.files[0]) importBackup(e.target.files[0]);
    e.target.value = "";
  });

  bindToastSwipe();
  initGlobalInputUndo();

  // Auto-scroll dropdown alla voce selezionata
  function scrollDropdownToSelected(menu) {
    const go = () => {
      const sel = menu.querySelector(".selected");
      if (!sel) return;
      const sw = menu.querySelector(".dd-search-wrap");
      menu.scrollTop = Math.max(0, sel.getBoundingClientRect().top - menu.getBoundingClientRect().top + menu.scrollTop - (sw ? sw.offsetHeight : 0) - 4);
    };
    go();
    setTimeout(go, 60);
  }
  new MutationObserver((list) => {
    for (const m of list) {
      const el = m.target;
      if (el.classList && el.classList.contains("custom-dropdown-menu") && !el.hidden) scrollDropdownToSelected(el);
    }
  }).observe(document.body, { attributes: true, attributeFilter: ["hidden"], subtree: true });

  // Evita selezioni testo accidentali su righe draggabili/swippabili
  document.addEventListener("selectstart", (e) => {
    const el = e.target && e.target.nodeType === 1 ? e.target : e.target?.parentElement;
    if (el?.closest?.(".list-row, .shop-row, .route-row, .picker-row")) e.preventDefault();
  });

  // Chiusura dropdown/popover su click esterno
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".custom-dropdown")) {
      document.querySelectorAll(".custom-dropdown-menu").forEach((m) => { m.hidden = true; m.classList.remove("drop-up"); });
      document.querySelectorAll(".custom-dropdown-trigger").forEach((t) => t.setAttribute("aria-expanded", "false"));
    }
    if (!e.target.closest(".store-filter-wrap")) {
      document.querySelectorAll(".store-filter-menu").forEach((m) => { m.hidden = true; });
      document.querySelectorAll(".store-filter-trigger").forEach((t) => t.setAttribute("aria-expanded", "false"));
    }
  });

  // Pulsante Torna in cima (reattivo al primo tocco ma con risalita fluida e graduale)
  {
    const topBtn = $("#productsTopBtn");
    let lastTopTap = 0;
    let scrollTopAnimId = 0;
    let cancelAnimListeners = null;
    const stopScrollTopAnim = () => {
      if (scrollTopAnimId) {
        cancelAnimationFrame(scrollTopAnimId);
        scrollTopAnimId = 0;
      }
      if (cancelAnimListeners) {
        cancelAnimListeners();
        cancelAnimListeners = null;
      }
    };
    const scrollToTopSmooth = () => {
      stopScrollTopAnim();
      const modalEl = $("#modalRoot .modal-backdrop:not(.modal-closing) .modal");
      const target = modalEl ? (modalEl.querySelector(".modal-scroll-body") || modalEl) : null;
      const isWindow = !target;
      const getY = () => isWindow
        ? (window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0)
        : target.scrollTop;
      const setY = (y) => {
        if (isWindow) window.scrollTo(0, y);
        else target.scrollTop = y;
      };
      const startY = getY();
      if (startY <= 0) return;

      // Interrompe eventuale scroll inerziale alla posizione corrente senza saltare di colpo in cima
      if (!isWindow) {
        const prevOverflow = target.style.overflowY;
        target.style.overflowY = "hidden";
        target.scrollTop = startY;
        void target.offsetHeight;
        target.style.overflowY = prevOverflow;
      } else {
        window.scrollTo({ top: startY, behavior: "auto" });
      }

      const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      if (reducedMotion) {
        setY(0);
        return;
      }

      const duration = Math.min(650, Math.max(280, Math.round(startY * 0.36)));
      const startTime = performance.now();
      const onUserInteract = () => stopScrollTopAnim();
      window.addEventListener("wheel", onUserInteract, { passive: true, once: true });
      const touchBindTimer = setTimeout(() => {
        if (scrollTopAnimId) window.addEventListener("touchstart", onUserInteract, { passive: true, once: true });
      }, 80);
      cancelAnimListeners = () => {
        clearTimeout(touchBindTimer);
        window.removeEventListener("wheel", onUserInteract);
        window.removeEventListener("touchstart", onUserInteract);
      };

      const step = (nowTs) => {
        const progress = Math.min(1, (nowTs - startTime) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        setY(Math.round(startY * (1 - eased)));
        if (progress < 1) {
          scrollTopAnimId = requestAnimationFrame(step);
        } else {
          setY(0);
          stopScrollTopAnim();
        }
      };
      scrollTopAnimId = requestAnimationFrame(step);
    };
    const goTopNow = (e) => {
      if (e.type === "pointerdown" && e.pointerType === "mouse" && e.button !== 0) return;
      if (e && e.cancelable) e.preventDefault();
      e?.stopPropagation?.();
      const nowTs = Date.now();
      if (nowTs - lastTopTap < 350) return;
      lastTopTap = nowTs;
      clearTimeout(state.topBtnTimer);
      topBtn.classList.remove("visible");
      scrollToTopSmooth();
    };
    topBtn?.addEventListener("touchstart", goTopNow, { passive: false });
    topBtn?.addEventListener("pointerdown", goTopNow);
    topBtn?.addEventListener("click", goTopNow);
  }

  window.addEventListener("scroll", updateScrollTopButton, { passive: true });
  updateStickyHeaderOffset();
  let resizeFitRaf = 0;
  window.addEventListener("resize", () => {
    updateStickyHeaderOffset();
    if (!resizeFitRaf) {
      resizeFitRaf = requestAnimationFrame(() => {
        resizeFitRaf = 0;
        fitSingleLineTitles(document);
      });
    }
  });
  document.fonts?.ready?.then(() => fitSingleLineTitles(document)).catch(() => {});
  handleAppBack();

  const bt = $("#brandTitle");
  if (bt) bt.innerHTML = `<span class="brand-name">SpesaSuMisura</span> <span class="brand-ver">v. ${APP_VERSION}</span>`;

  try {
    await render();
  } catch (e) {
    console.error("Errore durante il rendering iniziale:", e);
    const mainEl = $("#appMain");
    if (mainEl) {
      mainEl.innerHTML = `<div class="empty"><strong>Impossibile avviare l'interfaccia.</strong><br>${esc(e?.message || String(e))}</div>`;
    }
  } finally {
    const remaining = Math.max(0, 750 - (performance.now() - splashStartedAt));
    setTimeout(hideSplash, remaining);
  }
}

export function setupPortraitLock() {
  try {
    if (screen.orientation && typeof screen.orientation.lock === "function") {
      screen.orientation.lock("portrait").catch(() => {});
    }
  } catch (_) {}
  const overlay = $("#orientationLockOverlay");
  if (!overlay) return;
  const checkOrientation = () => {
    const isCoarse = window.matchMedia?.("(pointer: coarse)")?.matches || navigator.maxTouchPoints > 0;
    const smallDevice = Math.min(window.screen?.width || window.innerWidth, window.screen?.height || window.innerHeight) <= 650;
    const oType = window.screen?.orientation?.type || "";
    const physicalLandscape = oType
      ? oType.startsWith("landscape")
      : (typeof window.orientation === "number"
        ? Math.abs(window.orientation) === 90
        : (window.innerWidth > window.innerHeight && !document.activeElement?.matches("input,textarea,select")));
    const shouldLock = isCoarse && smallDevice && physicalLandscape && window.innerWidth > window.innerHeight;
    if (shouldLock && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    overlay.classList.toggle("active", shouldLock);
    overlay.setAttribute("aria-hidden", String(!shouldLock));
    document.body.classList.toggle("orientation-locked", shouldLock);
  };
  checkOrientation();
  window.addEventListener("resize", checkOrientation);
  window.addEventListener("orientationchange", checkOrientation);
  screen.orientation?.addEventListener?.("change", checkOrientation);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      try { screen.orientation?.lock?.("portrait")?.catch?.(() => {}); } catch (_) {}
      checkOrientation();
    }
  });
}

export function initApp() {
  setupPortraitLock();
  return init();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => { initApp(); }, { once: true });
} else {
  initApp();
}
