// Componenti interfaccia comuni: header, navigazione, sheet/modali, toast, filtri, dropdown, swipe, tastiera mobile e undo input
import { Capacitor } from "@capacitor/core";
import { Keyboard } from "@capacitor/keyboard";
import { state } from "./state.js";
import { APP_VERSION, ICONS, SVG_CHK, SVG_TIP_BULB, SVG_X, SWIPE_TRASH_SVG } from "./data.js";
import { $, applyDropdownSearch, esc, filterBySearch, fitStoreChipLabels, money, searchNorm, searchRank } from "./calculations.js";
import { render } from "./router.js";

const SUB_PAGES = new Set(["storeDetail", "productForm", "categoryDetail", "receiptDetail", "archiveWizard"]);

export function isSubPage(page = state.page) {
  return SUB_PAGES.has(page);
}

export function tipBtn(targetId, label = "Suggerimento") {
  return `<button type="button" class="tip-btn" data-tip-target="${esc(targetId)}" aria-label="${esc(label)}" title="${esc(label)}">${SVG_TIP_BULB}</button>`;
}

export function infoPop(t) {
  return `<div class="info-pop" id="infoPop" hidden>${t}</div>`;
}

export function selectAllOnFocus(inp) {
  if (!inp || inp.dataset.selectAllBound) return;
  inp.dataset.selectAllBound = "1";
  inp.setAttribute("translate", "no");
  inp.setAttribute("spellcheck", "false");
  let justFocused = false;
  const doSel = () => {
    if (document.activeElement !== inp || !inp.value.length) return;
    if (inp.selectionStart === 0 && inp.selectionEnd === inp.value.length) return;
    try { inp.select(); } catch (_) {}
    try { inp.setSelectionRange(0, inp.value.length); } catch (_) {}
  };
  inp.addEventListener("focus", () => {
    justFocused = true;
    doSel();
    requestAnimationFrame(() => {
      if (document.activeElement === inp && inp.value.length && inp.selectionStart === inp.selectionEnd) doSel();
    });
  });
  inp.addEventListener("contextmenu", (e) => e.preventDefault());
  inp.addEventListener("mouseup", (e) => {
    if (justFocused) {
      justFocused = false;
      e.preventDefault();
    }
  });
  inp.addEventListener("blur", () => { justFocused = false; });
}

export function forceUppercaseInput(inp) {
  if (!inp || inp.dataset.upperBound) return;
  inp.dataset.upperBound = "1";
  inp.setAttribute("autocapitalize", "characters");
  inp.classList.add("force-upper");
  let composing = false;
  const toUpper = () => {
    const start = inp.selectionStart, end = inp.selectionEnd;
    const upper = inp.value.toLocaleUpperCase("it");
    if (inp.value !== upper) {
      inp.value = upper;
      try {
        if (start !== null && end !== null) inp.setSelectionRange(start, end);
      } catch (_) {}
    }
  };
  inp.addEventListener("compositionstart", () => { composing = true; });
  inp.addEventListener("compositionend", () => { composing = false; toUpper(); });
  inp.addEventListener("input", () => { if (!composing) toUpper(); });
}

export function swipeWrap(rowHtml, extraClass = "", opts = {}) {
  const deleteLabel = opts.deleteLabel || "Elimina";
  const leftBg = opts.leftAction
    ? `<div class="swipe-bg-replace" aria-hidden="true"><span>${esc(opts.leftAction.label || "Sostituisci")}</span><span class="swipe-bg-icon">${opts.leftAction.icon || ""}</span></div>`
    : "";
  return `<div class="swipe-wrap${extraClass ? " " + extraClass : ""}"><div class="swipe-bg" aria-hidden="true"><span class="swipe-bg-icon">${SWIPE_TRASH_SVG}</span><span>${esc(deleteLabel)}</span></div>${leftBg}${rowHtml}</div>`;
}

export function bindSwipeDelete(root, rowSelector, onDelete, opts = {}) {
  if (!root) return;
  const onSwipeLeft = typeof opts.onSwipeLeft === "function" ? opts.onSwipeLeft : null;
  const skipSelector = opts.allowDragHandleSwipe
    ? 'input[type="checkbox"], .row-edit-inline, .store-star-btn'
    : 'input[type="checkbox"], [data-drag-handle], .row-edit-inline, .store-star-btn';
  root.querySelectorAll(rowSelector).forEach((row) => {
    const wrap = row.closest(".swipe-wrap");
    if (!wrap) return;
    row.classList.add("swipe-item");
    const bg = wrap.querySelector(".swipe-bg");
    const bgIcon = wrap.querySelector(".swipe-bg-icon");
    const bgLeft = onSwipeLeft ? wrap.querySelector(".swipe-bg-replace") : null;
    const bgLeftIcon = bgLeft ? bgLeft.querySelector(".swipe-bg-icon") : null;
    row.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (e.target.closest(skipSelector)) return;
      if (row.dataset.swipeDeleting === "1" || row.dataset.dragging === "1") return;
      const pid = e.pointerId;
      const startX = e.clientX, startY = e.clientY;
      let velX = startX, velT = performance.now();
      let swipeState = "pending", offset = 0;
      const onTouchMoveGuard = (te) => {
        if ((swipeState === "swiping" || swipeState === "swiping-left") && te.cancelable) {
          te.preventDefault();
        }
      };
      const onMove = (ev) => {
        if (ev.pointerId !== pid) return;
        if (row.dataset.dragging === "1" || row.classList.contains("dragging")) {
          swipeState = "cancel";
          cleanup();
          return;
        }
        const dx = ev.clientX - startX, dy = ev.clientY - startY;
        if (swipeState === "pending") {
          if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
            swipeState = "cancel";
            cleanup();
            return;
          }
          if (!onSwipeLeft && dx < -10) {
            swipeState = "cancel";
            cleanup();
            return;
          }
          if (dx > 8 && dx > Math.abs(dy) * 1.15) {
            swipeState = "swiping";
            row.dataset.swiping = "1";
            row.dispatchEvent(new CustomEvent("swipestart", { bubbles: true }));
            wrap.classList.add("swiping");
            row.style.transition = "none";
            try { row.setPointerCapture?.(pid); } catch (_) {}
          } else if (onSwipeLeft && dx < -8 && Math.abs(dx) > Math.abs(dy) * 1.15) {
            swipeState = "swiping-left";
            row.dataset.swiping = "1";
            row.dispatchEvent(new CustomEvent("swipestart", { bubbles: true }));
            wrap.classList.add("swiping", "swiping-left");
            row.style.transition = "none";
            try { row.setPointerCapture?.(pid); } catch (_) {}
          } else {
            return;
          }
        }
        if (swipeState === "swiping") {
          if (ev.cancelable) ev.preventDefault();
          offset = Math.max(0, dx);
          const nowT = performance.now();
          if (nowT - velT > 45) { velX = ev.clientX; velT = nowT; }
          const w = wrap.offsetWidth || 300;
          const threshold = Math.min(120, Math.max(76, w * 0.32));
          const armed = offset >= threshold;
          row.style.transform = `translate3d(${offset}px, 0, 0)`;
          if (bg) bg.style.opacity = String(Math.min(1, offset / 22));
          if (bgLeft) bgLeft.style.opacity = "0";
          if (bgIcon) bgIcon.style.transform = `scale(${armed ? 1.15 : (0.75 + 0.3 * Math.min(1, offset / threshold)).toFixed(2)})`;
          wrap.classList.toggle("swipe-armed", armed);
        } else if (swipeState === "swiping-left") {
          if (ev.cancelable) ev.preventDefault();
          offset = Math.min(0, dx);
          const absOff = Math.abs(offset);
          const nowT = performance.now();
          if (nowT - velT > 45) { velX = ev.clientX; velT = nowT; }
          const w = wrap.offsetWidth || 300;
          const threshold = Math.min(120, Math.max(76, w * 0.32));
          const armed = absOff >= threshold;
          row.style.transform = `translate3d(${offset}px, 0, 0)`;
          if (bgLeft) bgLeft.style.opacity = String(Math.min(1, absOff / 22));
          if (bg) bg.style.opacity = "0";
          if (bgLeftIcon) bgLeftIcon.style.transform = `scale(${armed ? 1.15 : (0.75 + 0.3 * Math.min(1, absOff / threshold)).toFixed(2)})`;
          wrap.classList.toggle("swipe-armed-left", armed);
        }
      };
      const onUp = (ev) => {
        if (ev.pointerId !== pid) return;
        cleanup();
        if (swipeState !== "swiping" && swipeState !== "swiping-left") return;
        const suppress = (ce) => { ce.preventDefault(); ce.stopPropagation(); };
        row.addEventListener("click", suppress, true);
        setTimeout(() => row.removeEventListener("click", suppress, true), 350);
        delete row.dataset.swiping;
        const dt = Math.max(16, performance.now() - velT);
        const vx = (ev.clientX - velX) / dt;
        const w = wrap.offsetWidth || 300;
        const threshold = Math.min(120, Math.max(76, w * 0.32));
        if (swipeState === "swiping-left") {
          const absOff = Math.abs(offset);
          const shouldTrigger = ev.type === "pointerup" && (absOff >= threshold || (absOff >= 50 && vx < -0.38));
          row.style.transition = "transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)";
          row.style.transform = "translate3d(0, 0, 0)";
          if (bgLeft) { bgLeft.style.transition = "opacity 0.18s ease"; bgLeft.style.opacity = "0"; }
          setTimeout(() => {
            wrap.classList.remove("swiping", "swiping-left", "swipe-armed-left");
            row.style.transition = "";
            row.style.transform = "";
            if (bgLeft) bgLeft.style.transition = "";
            if (bgLeftIcon) bgLeftIcon.style.transform = "";
          }, 210);
          if (shouldTrigger) onSwipeLeft(row);
          return;
        }
        const shouldDelete = ev.type === "pointerup" && (offset >= threshold || (offset >= 50 && vx > 0.38));
        if (shouldDelete) {
          row.dataset.swipeDeleting = "1";
          row.style.transition = "transform 0.18s cubic-bezier(0.22, 0.8, 0.36, 1), opacity 0.18s ease";
          row.style.transform = `translate3d(${Math.max(w + 28, 360)}px, 0, 0)`;
          row.style.opacity = "0.15";
          setTimeout(() => {
            wrap.style.height = wrap.offsetHeight + "px";
            wrap.style.transition = "height 0.15s ease, margin-bottom 0.15s ease, opacity 0.13s ease";
            void wrap.offsetHeight;
            wrap.style.height = "0px";
            wrap.style.marginBottom = "0px";
            wrap.style.opacity = "0";
            setTimeout(async () => {
              const res = await onDelete(row);
              if (res === false) {
                delete row.dataset.swipeDeleting;
                wrap.classList.remove("swiping", "swipe-armed");
                wrap.style.transition = "";
                wrap.style.height = "";
                wrap.style.marginBottom = "";
                wrap.style.opacity = "";
                if (bg) { bg.style.transition = ""; bg.style.opacity = "0"; }
                if (bgIcon) bgIcon.style.transform = "";
                row.style.transition = "transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.18s ease";
                row.style.transform = "translate3d(0, 0, 0)";
                row.style.opacity = "";
                setTimeout(() => { row.style.transition = ""; row.style.transform = ""; }, 210);
              }
            }, 155);
          }, 175);
        } else {
          row.style.transition = "transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)";
          row.style.transform = "translate3d(0, 0, 0)";
          if (bg) { bg.style.transition = "opacity 0.2s ease"; bg.style.opacity = "0"; }
          setTimeout(() => {
            wrap.classList.remove("swiping", "swipe-armed");
            row.style.transition = "";
            row.style.transform = "";
            if (bg) bg.style.transition = "";
            if (bgIcon) bgIcon.style.transform = "";
          }, 230);
        }
      };
      const cleanup = () => {
        try { if (row.hasPointerCapture?.(pid)) row.releasePointerCapture(pid); } catch (_) {}
        row.removeEventListener("touchmove", onTouchMoveGuard);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
      };
      row.addEventListener("touchmove", onTouchMoveGuard, { passive: false });
      window.addEventListener("pointermove", onMove, { passive: false });
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    });
  });
}

export function resetToastSwipeStyle(root) {
  if (!root) return;
  root.style.transition = "";
  root.style.opacity = "";
  root.style.setProperty("--toast-swipe-x", "0px");
  delete root.dataset.swiping;
}

export function bindToastSwipe() {
  const root = $("#toastRoot");
  if (!root || root.dataset.swipeBound) return;
  root.dataset.swipeBound = "1";
  root.addEventListener("touchmove", (e) => {
    if (root.dataset.swiping === "1" && e.cancelable) e.preventDefault();
  }, { passive: false });
  root.addEventListener("pointerdown", (e) => {
    if (root.classList.contains("hidden")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const pid = e.pointerId;
    const startX = e.clientX, startY = e.clientY;
    let velX = startX, velT = performance.now();
    let swipeState = "pending", offset = 0;
    const onMove = (ev) => {
      if (ev.pointerId !== pid) return;
      const dx = ev.clientX - startX, dy = ev.clientY - startY;
      if (swipeState === "pending") {
        if ((Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx) * 1.4) || dx < -12) {
          swipeState = "cancel";
          cleanup();
          return;
        }
        if (dx > 3 && dx >= Math.abs(dy) * 0.75) {
          swipeState = "swiping";
          root.dataset.swiping = "1";
          clearTimeout(state.toastTimer);
          root.style.transition = "none";
          try { root.setPointerCapture?.(pid); } catch (_) {}
        } else return;
      }
      if (swipeState === "swiping") {
        if (ev.cancelable) ev.preventDefault();
        offset = Math.max(0, dx);
        const nowT = performance.now();
        if (nowT - velT > 16) { velX = ev.clientX; velT = nowT; }
        const w = root.offsetWidth || 260;
        root.style.setProperty("--toast-swipe-x", `${offset}px`);
        root.style.opacity = String(Math.max(0.15, 1 - offset / (w * 0.95)));
      }
    };
    const onUp = (ev) => {
      if (ev.pointerId !== pid) return;
      cleanup();
      try { if (root.hasPointerCapture?.(pid)) root.releasePointerCapture(pid); } catch (_) {}
      if (swipeState !== "swiping") return;
      const suppress = (ce) => { ce.preventDefault(); ce.stopPropagation(); };
      root.addEventListener("click", suppress, true);
      setTimeout(() => root.removeEventListener("click", suppress, true), 300);
      const dt = Math.max(12, performance.now() - velT);
      const vx = (ev.clientX - velX) / dt;
      const w = root.offsetWidth || 260;
      const threshold = Math.min(54, Math.max(24, w * 0.14));
      const shouldDismiss = offset >= threshold || (ev.type === "pointerup" && offset >= 10 && vx > 0.12);
      if (shouldDismiss) {
        clearTimeout(state.undoTimer);
        clearTimeout(state.toastTimer);
        clearTimeout(state.toastDismissTimer);
        const offX = Math.max(w + 120, Math.ceil(window.innerWidth * 0.65 + w * 0.5));
        root.style.transition = "transform 0.13s ease-out, opacity 0.13s ease-out";
        root.style.setProperty("--toast-swipe-x", `${offX}px`);
        root.style.opacity = "0";
        state.toastDismissTimer = setTimeout(() => {
          root.className = "toast hidden";
          root.innerHTML = "";
          resetToastSwipeStyle(root);
        }, 135);
      } else {
        delete root.dataset.swiping;
        root.style.transition = "transform 0.16s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.16s ease";
        root.style.setProperty("--toast-swipe-x", "0px");
        root.style.opacity = "";
        state.toastTimer = setTimeout(() => {
          root.className = "toast hidden";
          root.innerHTML = "";
          resetToastSwipeStyle(root);
        }, root.classList.contains("with-undo") ? 3200 : 2200);
        setTimeout(() => { if (!root.classList.contains("hidden")) root.style.transition = ""; }, 170);
      }
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  });
}

export function showToast(message, ms = 2500) {
  const root = $("#toastRoot");
  clearTimeout(state.undoTimer);
  clearTimeout(state.toastTimer);
  clearTimeout(state.toastDismissTimer);
  resetToastSwipeStyle(root);
  root.textContent = message;
  root.className = "toast";
  state.toastTimer = setTimeout(() => {
    root.className = "toast hidden";
    resetToastSwipeStyle(root);
  }, ms);
}

export function showUndoToast(msg, onUndo) {
  const root = $("#toastRoot");
  clearTimeout(state.undoTimer);
  clearTimeout(state.toastTimer);
  clearTimeout(state.toastDismissTimer);
  resetToastSwipeStyle(root);
  root.innerHTML = `<span class="toast-msg">${esc(msg)}</span><button type="button" class="toast-undo-btn" id="undoToastBtn">Annulla</button>`;
  root.className = "toast with-undo";
  const b = $("#undoToastBtn");
  let handled = false;
  const triggerUndo = () => {
    if (handled) return;
    handled = true;
    clearTimeout(state.undoTimer);
    clearTimeout(state.toastTimer);
    clearTimeout(state.toastDismissTimer);
    root.className = "toast hidden";
    root.innerHTML = "";
    resetToastSwipeStyle(root);
    onUndo();
  };
  b.addEventListener("click", (e) => {
    if (root.dataset.swiping === "1") return;
    e.preventDefault();
    e.stopPropagation();
    triggerUndo();
  });
  state.toastTimer = setTimeout(() => {
    if (handled) return;
    root.className = "toast hidden";
    root.innerHTML = "";
    resetToastSwipeStyle(root);
  }, 4200);
}

export function installGhostClickShield(x, y, ms = 450) {
  if (state.ghostClickShieldCleanup) state.ghostClickShieldCleanup();
  const startedAt = performance.now();
  const remove = () => {
    clearTimeout(timer);
    document.removeEventListener("click", onMouseOrClick, true);
    document.removeEventListener("mousedown", onMouseOrClick, true);
    document.removeEventListener("mouseup", onMouseOrClick, true);
    document.removeEventListener("touchstart", onNewTouch, true);
    document.removeEventListener("pointerdown", onNewPointer, true);
    if (state.ghostClickShieldCleanup === remove) state.ghostClickShieldCleanup = null;
  };
  const onNewTouch = () => { if (performance.now() - startedAt > 20) remove(); };
  const onNewPointer = (ev) => { if (ev.pointerType !== "mouse" && performance.now() - startedAt > 20) remove(); };
  const onMouseOrClick = (ev) => {
    const cx = typeof ev.clientX === "number" ? ev.clientX : x;
    const cy = typeof ev.clientY === "number" ? ev.clientY : y;
    if (Math.hypot(cx - x, cy - y) < 64 || (cx === 0 && cy === 0)) {
      if (ev.cancelable) ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation();
      if (ev.type === "click") remove();
    }
  };
  const timer = setTimeout(remove, ms);
  document.addEventListener("click", onMouseOrClick, true);
  document.addEventListener("mousedown", onMouseOrClick, true);
  document.addEventListener("mouseup", onMouseOrClick, true);
  document.addEventListener("touchstart", onNewTouch, true);
  document.addEventListener("pointerdown", onNewPointer, true);
  state.ghostClickShieldCleanup = remove;
}

export function bindFastTap(el, handler) {
  if (!el || el.dataset.fastTapBound) return;
  el.dataset.fastTapBound = "1";
  let down = null;
  let lastRun = 0;
  let lastTouchTriggerTs = 0;
  const run = (e) => {
    const nowTs = Date.now();
    if (nowTs - lastRun < 260) return;
    lastRun = nowTs;
    handler(e);
  };
  const clearWin = () => {
    window.removeEventListener("pointerup", onWinUp, true);
    window.removeEventListener("pointercancel", onWinCancel, true);
  };
  const onWinUp = (e) => {
    if (!down || e.pointerId !== down.id) return;
    const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    clearWin();
    if (dist > 24) return;
    lastTouchTriggerTs = Date.now();
    installGhostClickShield(e.clientX, e.clientY, 450);
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    run(e);
  };
  const onWinCancel = (e) => {
    if (!down || e.pointerId !== down.id) return;
    down = null;
    clearWin();
  };
  el.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse") return;
    down = { x: e.clientX, y: e.clientY, id: e.pointerId };
    window.addEventListener("pointerup", onWinUp, true);
    window.addEventListener("pointercancel", onWinCancel, true);
  });
  el.addEventListener("touchend", (e) => {
    if (Date.now() - lastTouchTriggerTs < 120 && e.cancelable) e.preventDefault();
  }, { passive: false });
  el.addEventListener("click", (e) => {
    if (Date.now() - lastTouchTriggerTs < 450) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    run(e);
  });
}

let lockedScrollY = 0;
let isBgScrollLocked = false;

export function getAppScrollTop() {
  const mainEl = $("#appMain");
  return mainEl ? mainEl.scrollTop : (window.scrollY || document.documentElement.scrollTop || 0);
}

export function setAppScrollTop(top = 0, behavior = "auto") {
  const y = Math.max(0, Number(top) || 0);
  const mainEl = $("#appMain");
  if (mainEl) {
    if (typeof mainEl.scrollTo === "function") mainEl.scrollTo({ top: y, behavior });
    else mainEl.scrollTop = y;
  } else {
    window.scrollTo({ top: y, behavior });
  }
}

function lockBackgroundScroll() {
  if (isBgScrollLocked) return;
  lockedScrollY = getAppScrollTop();
  isBgScrollLocked = true;
  document.documentElement.classList.add("modal-open");
  document.body.classList.add("modal-open");
}

export function syncLockedScrollY(y) {
  lockedScrollY = Math.max(0, Number(y) || 0);
}

function unlockBackgroundScroll(skipScrollRestore = false) {
  if ($("#modalBackdrop:not(.modal-closing), #confirmOverlayBackdrop")) return;
  if (!isBgScrollLocked) return;
  isBgScrollLocked = false;
  const y = lockedScrollY;
  document.documentElement.classList.remove("modal-open");
  document.body.classList.remove("modal-open");
  setAppScrollTop(skipScrollRestore ? 0 : y, "auto");
}

function bindBackdropScrollGuard(backdropEl) {
  if (!backdropEl || backdropEl.dataset.scrollGuardBound) return;
  backdropEl.dataset.scrollGuardBound = "1";
  backdropEl.addEventListener("touchmove", (e) => {
    const scrollable = e.target?.closest?.(".modal-scroll-body, .modal-body, .rec-transfer-list, .custom-dropdown-menu, .store-filter-menu, .chip-scroll, .arch-search-suggest, .stats-adv-chips-scroll, .stats-adv-opt-list");
    if (!scrollable) {
      if (e.cancelable) e.preventDefault();
      return;
    }
    const isHoriz = scrollable.classList.contains("chip-scroll");
    const canScroll = isHoriz
      ? (scrollable.scrollWidth > scrollable.clientWidth + 1)
      : (scrollable.scrollHeight > scrollable.clientHeight + 1);
    if (!canScroll && e.cancelable) {
      e.preventDefault();
    }
  }, { passive: false });
}

let modalSeq = 0;

export function closeModal(runOnClose = true, closeOpts = {}) {
  if (state.activeConfirmOverlayDismiss) {
    const dismissOverlay = state.activeConfirmOverlayDismiss;
    state.activeConfirmOverlayDismiss = null;
    dismissOverlay();
    if (runOnClose) return;
  }
  const onClose = state.currentModal;
  const keepModal = state.currentModalKeep;
  state.currentModal = null;
  state.currentModalKeep = false;
  if (runOnClose && keepModal && typeof onClose === "function") {
    const seqBefore = modalSeq;
    Promise.resolve()
      .then(() => onClose())
      .then(() => {
        if (modalSeq === seqBefore && $("#modalBackdrop:not(.modal-closing)")) {
          closeModal(false);
        }
      })
      .catch((err) => {
        console.error(err);
        if (modalSeq === seqBefore && $("#modalBackdrop:not(.modal-closing)")) {
          closeModal(false);
        }
      });
    return;
  }
  if (state.activeModalViewportCleanup) {
    state.activeModalViewportCleanup();
    state.activeModalViewportCleanup = null;
  }
  state.activeBulkSelectCancel = null;
  clearTimeout(state.activeModalCloseTimer);
  state.activeModalCloseTimer = null;
  const bd = $("#modalBackdrop");
  const immediate = !!closeOpts?.immediate;
  const skipScrollRestore = !!closeOpts?.skipScrollRestore;
  const finishClose = () => {
    clearTimeout(state.activeModalCloseTimer);
    state.activeModalCloseTimer = null;
    if (bd && bd.isConnected && bd.classList.contains("modal-closing")) {
      bd.remove();
    }
    unlockBackgroundScroll(skipScrollRestore);
    updateScrollTopButton();
  };
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  if (bd && !bd.classList.contains("modal-closing") && !reducedMotion && !immediate) {
    bd.classList.remove("modal-opening");
    bd.classList.add("modal-closing");
    unlockBackgroundScroll(skipScrollRestore);
    updateScrollTopButton();
    state.activeModalCloseTimer = setTimeout(finishClose, 180);
  } else {
    if (bd && bd.isConnected) bd.remove();
    unlockBackgroundScroll(skipScrollRestore);
    updateScrollTopButton();
  }
  if (runOnClose && typeof onClose === "function") {
    setTimeout(() => {
      try { Promise.resolve(onClose()).catch((err) => console.error(err)); } catch (err) { console.error(err); }
    }, 0);
  }
}

export function releaseModalKeyboard() {
  if (document.activeElement instanceof HTMLElement && document.activeElement.matches("input,textarea,select")) {
    document.activeElement.blur();
  }
}

export function modal(title, body, buttons = [], opts = {}) {
  modalSeq++;
  clearTimeout(state.activeModalCloseTimer);
  state.activeModalCloseTimer = null;
  if (state.activeModalViewportCleanup) {
    state.activeModalViewportCleanup();
    state.activeModalViewportCleanup = null;
  }
  state.currentModal = opts.onClose || null;
  state.currentModalKeep = !!opts.keepModalOnClose;
  const closeButton = opts.closeButton ? `<button class="modal-close" id="modalCloseBtn" type="button" aria-label="Chiudi" title="Chiudi">\u00D7</button>` : "";
  const headerClass = opts.blueHeader !== false ? "modal-header is-blue" : "modal-header";
  const headerHtml = title || opts.closeButton ? `<div class="${headerClass}">${title ? `<h2>${esc(title)}</h2>` : ""}${closeButton}</div>` : "";
  const existingBackdrop = $("#modalBackdrop");
  const isSwitch = !!(existingBackdrop && !existingBackdrop.classList.contains("modal-closing"));
  if (existingBackdrop && existingBackdrop.classList.contains("modal-closing")) {
    existingBackdrop.remove();
  }
  const modalClasses = ["modal", (isSwitch || opts.instant) ? "modal-switch" : "modal-enter"];
  if (opts.sheet) modalClasses.push("modal-sheet");
  if (opts.stickyFooter) modalClasses.push("modal-has-sticky-footer");
  if (opts.wide) modalClasses.push("modal-wide");
  if (opts.allowOverflow) modalClasses.push("modal-overflow-visible");
  const actionsHtml = buttons.length
    ? `<div class="modal-actions">${buttons.map((b, i) => `<button type="button" class="btn ${b.class || "btn-secondary"}"${b.id ? ` id="${esc(b.id)}"` : ""}${b.disabled ? " disabled" : ""} data-modal-action="${i}">${b.labelHtml || esc(b.label)}</button>`).join("")}</div>`
    : "";
  const bodyHtml = opts.stickyFooter ? `<div class="modal-scroll-body">${body}</div>` : `<div class="modal-body">${body}</div>`;
  const footerHtml = opts.stickyFooter ? `<div class="modal-sticky-footer">${opts.stickyFooterHtml || ""}${actionsHtml}</div>` : actionsHtml;
  const sectionHtml = `<section class="${modalClasses.join(" ")}" role="dialog" aria-modal="true" aria-label="${esc(title || "Finestra")}" tabindex="-1">${headerHtml}${bodyHtml}${footerHtml}</section>`;
  const backdropClass = `modal-backdrop${opts.sheet ? " is-sheet" : ""}${opts.center ? " modal-center" : ""}${opts.alignTop ? " modal-top" : ""}`;
  let backdrop = $("#modalBackdrop");
  if (backdrop) {
    backdrop.className = backdropClass;
    backdrop.innerHTML = sectionHtml;
  } else {
    $("#modalRoot").innerHTML = `<div class="${backdropClass}${opts.instant ? "" : " modal-opening"}" id="modalBackdrop">${sectionHtml}</div>`;
    backdrop = $("#modalBackdrop");
    if (!opts.instant) {
      backdrop.addEventListener("animationend", () => backdrop.classList.remove("modal-opening"), { once: true });
    }
  }
  const modalEl = backdrop.querySelector(".modal");
  if (modalEl) {
    modalEl.addEventListener("animationend", () => {
      modalEl.classList.remove("modal-enter", "modal-switch");
    }, { once: true });
  }
  const closeBtnEl = $("#modalCloseBtn");
  if (closeBtnEl) {
    bindFastTap(closeBtnEl, () => {
      closeModal(true);
    });
  }
  $("#modalRoot").querySelectorAll("[data-modal-action]").forEach((el) => bindFastTap(el, async () => {
    if (el.disabled) return;
    const b = buttons[Number(el.dataset.modalAction)];
    if (b.action) await b.action();
    else closeModal();
  }));

  const syncVv = () => {
    const vv = window.visualViewport;
    const h = Math.round(vv ? vv.height : window.innerHeight);
    document.documentElement.style.setProperty("--vv-h", `${h}px`);
  };
  syncVv();
  window.addEventListener("resize", syncVv);
  window.visualViewport?.addEventListener("resize", syncVv);
  state.activeModalViewportCleanup = () => {
    window.removeEventListener("resize", syncVv);
    window.visualViewport?.removeEventListener("resize", syncVv);
  };

  backdrop.onclick = (e) => {
    if (!e.target.closest(".custom-dropdown")) {
      backdrop.querySelectorAll(".custom-dropdown-menu").forEach((m) => { m.hidden = true; });
      backdrop.querySelectorAll(".custom-dropdown-trigger").forEach((t) => t.setAttribute("aria-expanded", "false"));
    }
    if (!e.target.closest(".store-filter-wrap")) {
      backdrop.querySelectorAll(".store-filter-menu").forEach((m) => { m.hidden = true; });
      backdrop.querySelectorAll(".store-filter-trigger").forEach((t) => t.setAttribute("aria-expanded", "false"));
    }
  };

  const scrollTarget = modalEl.querySelector(".modal-scroll-body") || modalEl;
  scrollTarget.addEventListener("scroll", updateScrollTopButton, { passive: true });
  bindBackdropScrollGuard(backdrop);
  lockBackgroundScroll();
  updateScrollTopButton();
}

export async function confirmDialog(title, message, confirmText = "Elimina", opts = {}) {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  clearTimeout(state.activeModalCloseTimer);
  state.activeModalCloseTimer = null;
  document.querySelectorAll("#modalBackdrop.modal-closing").forEach((el) => el.remove());
  return new Promise((resolve) => {
    let settled = false;
    const settleFalse = () => {
      if (!settled) { settled = true; resolve(false); }
    };
    const onDismiss = async () => {
      settleFalse();
      if (typeof opts.onClose === "function") await opts.onClose();
    };
    const cancelLabel = opts.cancelLabel || "Annulla";
    if (opts.overlay || $("#modalBackdrop:not(.modal-closing)")) {
      const root = $("#modalRoot");
      const closeButton = opts.closeButton ? `<button class="modal-close" type="button" aria-label="Chiudi">\u00D7</button>` : "";
      const headerClass = opts.blueHeader !== false ? "modal-header is-blue" : "modal-header";
      const btns = opts.singleButton
        ? [{ label: confirmText, class: opts.confirmClass || "btn-primary", kind: "confirm" }]
        : (opts.cancelFirst
          ? [{ label: cancelLabel, class: "btn-plain", kind: "cancel" }, { label: confirmText, class: opts.confirmClass || "btn-danger", kind: "confirm" }]
          : [{ label: confirmText, class: opts.confirmClass || "btn-danger", kind: "confirm" }, { label: cancelLabel, class: "btn-plain", kind: "cancel" }]);
      const overlay = document.createElement("div");
      overlay.className = "modal-backdrop modal-overlay modal-center modal-opening";
      overlay.id = "confirmOverlayBackdrop";
      overlay.innerHTML = `<section class="modal modal-dialog modal-enter" role="dialog" aria-modal="true" aria-label="${esc(title || "Conferma")}" tabindex="-1">${title ? `<div class="${headerClass}"><h2>${esc(title)}</h2>${closeButton}</div>` : ""}<div class="modal-body">${opts.rawBody ? message : `<p class="dialog-msg">${message}</p>`}</div><div class="modal-actions">${btns.map((b) => `<button type="button" class="btn ${b.class}" data-overlay-kind="${b.kind}">${esc(b.label)}</button>`).join("")}</div></section>`;
      const cleanup = () => {
        if (state.activeConfirmOverlayDismiss === dismiss) state.activeConfirmOverlayDismiss = null;
        overlay.remove();
        unlockBackgroundScroll();
      };
      const dismiss = () => {
        cleanup();
        onDismiss();
      };
      state.activeConfirmOverlayDismiss = dismiss;
      bindFastTap(overlay.querySelector(".modal-close"), dismiss);
      bindFastTap(overlay.querySelector('[data-overlay-kind="cancel"]'), dismiss);
      bindFastTap(overlay.querySelector('[data-overlay-kind="confirm"]'), () => {
        cleanup();
        if (typeof opts.onConfirm === "function") opts.onConfirm();
        if (!settled) { settled = true; resolve(true); }
      });
      bindBackdropScrollGuard(overlay);
      root.appendChild(overlay);
      if (typeof opts.onMount === "function") opts.onMount(overlay);
      lockBackgroundScroll();
      return;
    }
    const confirmBtn = {
      label: confirmText,
      class: opts.confirmClass || "btn-danger",
      action: () => {
        if (opts.keepOnConfirm) {
          state.currentModal = null;
          state.currentModalKeep = false;
        } else {
          closeModal(false);
        }
        if (typeof opts.onConfirm === "function") opts.onConfirm();
        if (!settled) { settled = true; resolve(true); }
      }
    };
    const cancelBtn = {
      label: cancelLabel,
      class: "btn-plain",
      action: () => {
        settleFalse();
        closeModal();
      }
    };
    const btns = opts.singleButton ? [confirmBtn] : (opts.cancelFirst ? [cancelBtn, confirmBtn] : [confirmBtn, cancelBtn]);
    modal(title, opts.rawBody ? message : `<p class="dialog-msg">${message}</p>`, btns, {
      closeButton: !!opts.closeButton,
      blueHeader: opts.blueHeader !== false,
      backdropClose: false,
      keepModalOnClose: !!opts.keepModalOnClose,
      center: true,
      onClose: onDismiss
    });
  });
}

let discountPriceAlertOpen = false;

export async function alertDiscountPriceInvalid(listPriceMinor) {
  if (discountPriceAlertOpen || $("#confirmOverlayBackdrop")) return;
  discountPriceAlertOpen = true;
  try {
    const listTxt = money(listPriceMinor);
    await confirmDialog(
      "Prezzo scontato non valido",
      `Il <strong>Prezzo Scontato</strong> deve essere inferiore al <strong>Prezzo di Listino</strong> (${esc(listTxt)}).<br><br>Se il prezzo dell\u2019articolo \u00E8 aumentato, aggiorna direttamente il campo <strong>Prezzo di Listino</strong>.`,
      "Ho capito",
      { overlay: true, singleButton: true, blueHeader: true, confirmClass: "btn-primary" }
    );
  } finally {
    discountPriceAlertOpen = false;
  }
}

export function attachSearchClear(inp, cb, opts = {}) {
  if (!inp) return;
  const focusOnClear = opts.focusOnClear !== false;
  const box = document.createElement("div");
  box.className = "search-box";
  inp.replaceWith(box);
  box.appendChild(inp);
  const b = document.createElement("button");
  b.type = "button";
  b.className = "search-clear";
  b.setAttribute("aria-label", "Cancella testo");
  b.tabIndex = -1;
  b.textContent = "\u00D7";
  box.appendChild(b);
  const upd = () => { b.hidden = !inp.value; };
  upd();
  inp.addEventListener("input", upd);
  let lastClearTs = 0;
  const doClear = () => {
    const nowTs = Date.now();
    if (nowTs - lastClearTs < 220) return;
    lastClearTs = nowTs;
    if (!inp.value) { upd(); return; }
    inp.value = "";
    upd();
    cb();
    if (focusOnClear) {
      if (document.activeElement !== inp) {
        try { inp.focus({ preventScroll: true }); } catch (_) { try { inp.focus(); } catch (__) {} }
      }
    } else if (document.activeElement === inp) {
      inp.blur();
      releaseModalKeyboard();
    }
  };
  b.addEventListener("touchstart", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  b.addEventListener("mousedown", (e) => { e.preventDefault(); });
  b.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    doClear();
  });
  b.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    doClear();
  });
}

function highlightAutocompleteMatch(val, rawQuery) {
  const lowerVal = val.toLocaleLowerCase("it");
  const lowerRaw = rawQuery.toLocaleLowerCase("it");
  let pos = lowerVal.indexOf(lowerRaw);
  let matchLen = rawQuery.length;
  if (pos < 0) {
    const qNorm = searchNorm(rawQuery);
    if (qNorm) {
      let normStr = "";
      const idxMap = [];
      for (let i = 0; i < val.length; i++) {
        const ch = val[i].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("it");
        for (let j = 0; j < ch.length; j++) {
          normStr += ch[j];
          idxMap.push(i);
        }
      }
      const nPos = normStr.indexOf(qNorm);
      if (nPos >= 0) {
        pos = idxMap[nPos];
        const endOrigIdx = idxMap[Math.min(idxMap.length - 1, nPos + qNorm.length - 1)];
        matchLen = endOrigIdx - pos + 1;
      }
    }
  }
  if (pos >= 0 && matchLen > 0) {
    return `${esc(val.slice(0, pos))}<strong>${esc(val.slice(pos, pos + matchLen))}</strong>${esc(val.slice(pos + matchLen))}`;
  }
  return esc(val);
}

export function bindSuggestDropdownSelection(suggestEl, onSelect, opts = {}) {
  if (!suggestEl || typeof onSelect !== "function") return;
  const onPressChange = typeof opts.onPressChange === "function" ? opts.onPressChange : null;
  let down = null;
  let lastSelectTs = 0;

  const setPressed = (v) => {
    if (onPressChange) onPressChange(v);
  };
  const clearWin = () => {
    window.removeEventListener("pointerup", onWinUp, true);
    window.removeEventListener("pointercancel", onWinCancel, true);
  };
  const triggerSelect = (val, clientX, clientY) => {
    const nowTs = Date.now();
    if (nowTs - lastSelectTs < 260) return;
    lastSelectTs = nowTs;
    if (typeof clientX === "number" && typeof clientY === "number") {
      installGhostClickShield(clientX, clientY, 550);
    }
    onSelect(val);
  };
  const onWinUp = (e) => {
    if (!down || e.pointerId !== down.id) return;
    const { x, y, val } = down;
    const dist = Math.hypot(e.clientX - x, e.clientY - y);
    down = null;
    setPressed(false);
    clearWin();
    if (dist > 14) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    triggerSelect(val, e.clientX, e.clientY);
  };
  const onWinCancel = (e) => {
    if (!down || e.pointerId !== down.id) return;
    down = null;
    setPressed(false);
    clearWin();
  };

  suggestEl.addEventListener("pointerdown", (e) => {
    const item = e.target.closest(".arch-suggest-item");
    if (!item) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    down = { id: e.pointerId, x: e.clientX, y: e.clientY, val: item.dataset.suggestVal };
    setPressed(true);
    window.addEventListener("pointerup", onWinUp, true);
    window.addEventListener("pointercancel", onWinCancel, true);
  });

  suggestEl.addEventListener("mousedown", (e) => {
    if (!e.target.closest(".arch-suggest-item")) return;
    e.preventDefault();
    e.stopPropagation();
  });

  suggestEl.addEventListener("touchend", (e) => {
    if (Date.now() - lastSelectTs < 150) {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
    }
  }, { passive: false });

  suggestEl.addEventListener("click", (e) => {
    const item = e.target.closest(".arch-suggest-item");
    if (!item) return;
    e.preventDefault();
    e.stopPropagation();
    if (Date.now() - lastSelectTs < 550) return;
    triggerSelect(item.dataset.suggestVal, e.clientX, e.clientY);
  });
}

export function attachSearchAutocomplete(inp, _opts = {}) {
  const noop = { hide() {}, refresh() {} };
  if (!inp) return noop;
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      e.preventDefault();
      inp.blur();
      releaseModalKeyboard();
    }
  });
  return noop;
}

export function setDropdownValue(id, val) {
  const f = $("#" + id), l = $("#" + id + "Label");
  if (!f) return;
  const opts = [...document.querySelectorAll(`[data-dropdown-id="${id}"]`)], o = opts.find((x) => x.dataset.value === val) || opts[0];
  if (!o) return;
  f.value = o.dataset.value;
  if (l) {
    if (o.dataset.labelHtml) l.innerHTML = o.dataset.labelHtml;
    else l.textContent = o.dataset.label;
    l.classList.toggle("it", o.dataset.value === "__none__");
  }
  opts.forEach((x) => {
    x.classList.toggle("selected", x === o);
    x.setAttribute("aria-selected", String(x === o));
  });
}

export function setPage(p, opts = {}) {
  state.activeBulkSelectCancel = null;
  if (state.page === "list" && p !== "list") {
    state.listScrollY = isBgScrollLocked ? lockedScrollY : getAppScrollTop();
  }
  if (state.page === "archive" && isSubPage(p)) {
    state.archiveScrollY = isBgScrollLocked ? lockedScrollY : getAppScrollTop();
  } else if (!isSubPage(p) && p !== "archive") {
    state.archiveScrollY = 0;
    state.restoreArchiveScroll = false;
  }
  const returningToList = p === "list" && state.page !== "list";
  const returningToArchive = p === "archive" && isSubPage(state.page) && state.archiveScrollY > 0;
  if (p === "archive" && !isSubPage(state.page)) {
    state.archiveScrollY = 0;
    state.restoreArchiveScroll = false;
  }
  const remember = opts.remember !== false;
  if (p !== state.page && remember) {
    state.pageStack.push({
      page: state.page,
      catalogTab: state.catalogTab,
      archiveTab: state.archiveTab,
      manageStoreId: state.manageStoreId,
      detailCategoryId: state.detailCategoryId,
      detailReceiptId: state.detailReceiptId
    });
    if (state.pageStack.length > 20) state.pageStack.shift();
  }
  if (!isSubPage(p) && opts.clearStack) state.pageStack = [];
  state.page = p;
  state.pendingScrollTop = !returningToList && !returningToArchive;
  if (returningToList) state.restoreListScroll = true;
  if (returningToArchive) state.restoreArchiveScroll = true;
  return render();
}

export function goBack(fallbackPage = "list") {
  const fixedOverlay = document.querySelector(".saved-rename-overlay.is-fixed-overlay");
  if (fixedOverlay) {
    fixedOverlay.remove();
    releaseModalKeyboard();
    return;
  }
  if (state.activeConfirmOverlayDismiss) {
    closeModal();
    return;
  }
  if (typeof state.activeBulkSelectCancel === "function") {
    const cancelBulk = state.activeBulkSelectCancel;
    state.activeBulkSelectCancel = null;
    if (cancelBulk() !== false) return;
  }
  if ($("#modalRoot .modal-backdrop:not(.modal-closing) .modal")) {
    closeModal();
    return;
  }
  if (state.page === "productForm" && typeof state.productReturnFn === "function") {
    const fn = state.productReturnFn;
    state.productReturnFn = null;
    fn({ saved: false });
    return;
  }
  if (state.page === "archiveWizard" && typeof state.archiveWizardCancelFn === "function") {
    const fn = state.archiveWizardCancelFn;
    state.archiveWizardCancelFn = null;
    fn();
    return;
  }
  if (state.page === "receiptDetail" && typeof state.detailReceiptLeaveGuard === "function") {
    const fn = state.detailReceiptLeaveGuard;
    fn(fallbackPage);
    return;
  }
  if (state.pageStack.length) {
    const prev = state.pageStack.pop();
    if (typeof prev === "string") {
      setPage(prev, { remember: false });
      return;
    }
    if (prev.catalogTab) state.catalogTab = prev.catalogTab;
    if (prev.archiveTab) state.archiveTab = prev.archiveTab;
    if (prev.manageStoreId !== undefined) state.manageStoreId = prev.manageStoreId;
    if (prev.detailCategoryId !== undefined) state.detailCategoryId = prev.detailCategoryId;
    if (prev.detailReceiptId !== undefined) state.detailReceiptId = prev.detailReceiptId;
    setPage(prev.page || fallbackPage, { remember: false });
  } else {
    setPage(fallbackPage, { remember: false });
  }
}

export function openCatalogTab(tab = "stores") {
  state.catalogTab = tab;
  setPage("catalog", { clearStack: true });
}

export function openArchiveTab(tab = "receipts") {
  if (tab === "stats") {
    setPage("stats", { clearStack: true });
    return;
  }
  state.archiveTab = "receipts";
  setPage("archive", { clearStack: true });
}

export function updateHeader(title = null, subtitle = null) {
  const backBtn = $("#headerBackBtn");
  const brandEl = $("#brandTitle");
  const tagEl = $("#headerTagline");
  const sub = isSubPage(state.page);
  if (backBtn) backBtn.classList.toggle("hidden", !sub);
  if (sub && title) {
    if (brandEl) brandEl.textContent = title;
    if (tagEl) {
      tagEl.textContent = subtitle || "";
      tagEl.classList.toggle("hidden", !subtitle);
    }
  } else {
    if (brandEl) brandEl.innerHTML = `<span class="brand-name">SpesaSuMisura</span> <span class="brand-ver">v. ${APP_VERSION}</span>`;
    if (tagEl) {
      tagEl.textContent = "La tua spesa, come la vuoi tu.";
      tagEl.classList.remove("hidden");
    }
  }
  updateStickyHeaderOffset();
}

export function updateNav() {
  const bottomNav = $("#bottomNav");
  const sub = isSubPage(state.page);
  if (bottomNav) bottomNav.classList.toggle("hidden", sub);
  document.body.classList.toggle("is-subpage", sub);
  document.querySelectorAll(".nav-btn").forEach((b) => {
    const target = b.dataset.page;
    const active = target === state.page
      || (target === "catalog" && (state.page === "storeDetail" || state.page === "categoryDetail" || state.page === "productForm"))
      || (target === "archive" && (state.page === "receiptDetail" || state.page === "archiveWizard"));
    b.classList.toggle("active", active);
  });
}

export function updateScrollTopButton(ev) {
  const btn = $("#productsTopBtn");
  if (!btn) return;
  const modalEl = $("#modalRoot .modal-backdrop:not(.modal-closing) .modal");
  let eligible;
  btn.style.top = "";
  btn.style.bottom = "";
  if (modalEl) {
    const scrollTarget = modalEl.querySelector(".modal-scroll-body") || modalEl;
    btn.style.zIndex = "55";
    eligible = scrollTarget.scrollTop > 260;
  } else {
    btn.style.zIndex = "24";
    eligible = getAppScrollTop() > 280;
  }
  clearTimeout(state.topBtnTimer);
  if (!eligible) {
    btn.classList.remove("visible");
    return;
  }
  if (ev && ev.type === "scroll") {
    btn.classList.add("visible");
    state.topBtnTimer = setTimeout(() => btn.classList.remove("visible"), 1800);
  } else if (btn.classList.contains("visible")) {
    state.topBtnTimer = setTimeout(() => btn.classList.remove("visible"), 1800);
  }
}

export function updateFloatingAddButton() {
  const btn = $("#footerAddItemBtn");
  if (!btn) return;
  btn.classList.toggle("hidden", state.page !== "list");
}

export function isInstalledPwa() {
  return Boolean(
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    window.matchMedia?.("(display-mode: fullscreen)")?.matches ||
    window.matchMedia?.("(display-mode: minimal-ui)")?.matches ||
    window.navigator?.standalone === true
  );
}

export function handleAppBack() {
  if (isInstalledPwa()) return;
  try { history.pushState({ spesaSuMisuraBackGuard: true }, ""); } catch (_) {}
  window.addEventListener("popstate", () => {
    if (state.activeConfirmOverlayDismiss) closeModal();
    else if (typeof state.activeBulkSelectCancel === "function") {
      const cancelBulk = state.activeBulkSelectCancel;
      state.activeBulkSelectCancel = null;
      if (cancelBulk() === false) {
        if ($("#modalRoot .modal-backdrop:not(.modal-closing) .modal")) closeModal();
        else if (state.pageStack.length) goBack();
        else return;
      }
    }
    else if ($("#modalRoot .modal-backdrop:not(.modal-closing) .modal")) closeModal();
    else if (state.pageStack.length) goBack();
    else return;
    try { history.pushState({ spesaSuMisuraBackGuard: true }, ""); } catch (_) {}
  });
}

export function bulkSelectBarHtml({ idPrefix, deleteLabel = "Elimina" }) {
  return `
    <div class="bulk-select-bar" id="${esc(idPrefix)}Bar">
      <div class="bulk-select-bar-top">
        <label class="rec-select-all-lbl">
          <input type="checkbox" class="cb-3d" id="${esc(idPrefix)}AllCb">
          <span>Seleziona tutti</span>
        </label>
        <div class="bulk-select-top-right">
          <span class="bulk-select-count tnum" id="${esc(idPrefix)}Count">0 selezionati</span>
          <button type="button" class="rec-select-close-btn" id="${esc(idPrefix)}CloseBtn" aria-label="Annulla selezione" title="Annulla">\u00D7</button>
        </div>
      </div>
      <div class="bulk-select-actions">
        <button type="button" class="btn btn-plain btn-small bulk-sel-btn" id="${esc(idPrefix)}CancelBtn">Annulla</button>
        <button type="button" class="btn btn-danger-outline btn-small bulk-sel-btn" id="${esc(idPrefix)}ConfirmBtn" disabled>${ICONS.trash}<span id="${esc(idPrefix)}ConfirmLbl">${esc(deleteLabel)}</span></button>
      </div>
    </div>
  `;
}

export function syncBulkSelectBarUI({ idPrefix, selectedCount, totalCount, deleteLabel = "Elimina" }) {
  const allCb = $(`#${idPrefix}AllCb`);
  const countEl = $(`#${idPrefix}Count`);
  const confirmBtn = $(`#${idPrefix}ConfirmBtn`);
  const confirmLbl = $(`#${idPrefix}ConfirmLbl`);
  if (allCb) {
    allCb.disabled = totalCount === 0;
    allCb.checked = totalCount > 0 && selectedCount === totalCount;
    allCb.indeterminate = selectedCount > 0 && selectedCount < totalCount;
  }
  if (countEl) {
    countEl.textContent = selectedCount === 1 ? "1 selezionato" : `${selectedCount} selezionati`;
  }
  if (confirmBtn) confirmBtn.disabled = selectedCount === 0;
  if (confirmLbl) {
    confirmLbl.textContent = selectedCount > 0 ? `${deleteLabel} (${selectedCount})` : deleteLabel;
  }
}

export function goPage(p, opts = {}) {
  setPage(p, opts);
}

export function updateStickyHeaderOffset() {
  const hdr = document.querySelector(".app-header");
  if (hdr) document.documentElement.style.setProperty("--header-h", hdr.offsetHeight + "px");
}

const dropdownScrollCleanup = new WeakMap();

export function scrollDropdownToSelected(menu) {
  if (!menu || menu.hidden) return;
  const prevCleanup = dropdownScrollCleanup.get(menu);
  if (prevCleanup) prevCleanup();

  let rafId = 0;
  let timerId = 0;
  const cancel = () => {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (timerId) { clearTimeout(timerId); timerId = 0; }
    menu.removeEventListener("pointerdown", cancel);
    menu.removeEventListener("touchstart", cancel);
    menu.removeEventListener("wheel", cancel);
    if (dropdownScrollCleanup.get(menu) === cancel) dropdownScrollCleanup.delete(menu);
  };
  dropdownScrollCleanup.set(menu, cancel);
  menu.addEventListener("pointerdown", cancel, { passive: true, once: true });
  menu.addEventListener("touchstart", cancel, { passive: true, once: true });
  menu.addEventListener("wheel", cancel, { passive: true, once: true });

  const go = () => {
    if (!menu || menu.hidden) return;
    const sel = menu.querySelector(".custom-dropdown-option.selected:not([hidden])")
      || menu.querySelector(".selected:not([hidden])");
    if (!sel) return;
    const sw = menu.querySelector(".dd-search-wrap");
    const stickyH = (sw && !sw.hidden) ? sw.offsetHeight : 0;
    const menuRect = menu.getBoundingClientRect();
    const selRect = sel.getBoundingClientRect();
    const selTop = selRect.top - menuRect.top + menu.scrollTop - menu.clientTop;
    const availH = Math.max(0, menu.clientHeight - stickyH);
    const offset = availH > selRect.height ? Math.round((availH - selRect.height) / 2) : 4;
    menu.scrollTop = Math.max(0, Math.round(selTop - stickyH - offset));
  };

  go();
  rafId = requestAnimationFrame(() => {
    rafId = 0;
    go();
  });
  timerId = setTimeout(() => {
    timerId = 0;
    go();
    cancel();
  }, 60);
}

function bindDropdownOptionSelection(menu, optionSelector, onPick) {
  let down = null;
  let lastPickTs = 0;

  const commit = (opt) => {
    if (!opt || opt.disabled) return;
    lastPickTs = Date.now();
    onPick(opt);
  };

  menu.addEventListener("mousedown", (e) => {
    const opt = e.target.closest(optionSelector);
    if (!opt || opt.disabled) return;
    e.preventDefault();
  });

  menu.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse") return;
    const opt = e.target.closest(optionSelector);
    if (!opt || opt.disabled) return;
    down = { id: e.pointerId, x: e.clientX, y: e.clientY, opt };
  }, { passive: true });

  menu.addEventListener("pointermove", (e) => {
    if (!down || e.pointerId !== down.id) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) down = null;
  }, { passive: true });

  menu.addEventListener("pointercancel", (e) => {
    if (down && e.pointerId === down.id) down = null;
  }, { passive: true });

  menu.addEventListener("pointerup", (e) => {
    if (e.pointerType === "mouse") return;
    if (!down || e.pointerId !== down.id) return;
    const { x, y, opt } = down;
    down = null;
    if (Math.hypot(e.clientX - x, e.clientY - y) > 12) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    installGhostClickShield(e.clientX, e.clientY, 380);
    commit(opt);
  });

  menu.addEventListener("click", (e) => {
    e.stopPropagation();
    const opt = e.target.closest(optionSelector);
    if (!opt || opt.disabled) return;
    if (Date.now() - lastPickTs < 400) return;
    commit(opt);
  });
}

export function singleFilterHtml({ id, allLabel, options, selectedValue, allDisabled = false, keepOpen = false, searchQuery = "", searchMaxLength = null, searchUppercase = false }) {
  const selectedId = selectedValue || "all";
  const allOptions = [{ id: "all", label: allLabel, html: "", disabled: false }].concat(options || []);
  const current = allOptions.find((o) => o.id === selectedId) || allOptions[0];
  const active = !allDisabled && selectedId !== "all";
  const q = searchNorm(searchQuery || "");
  let visibleCount = 0;
  const orderedOpts = q ? filterBySearch(allOptions, q, (o) => o.label).concat(allOptions.filter((o) => searchRank(o.label, q) < 0)) : allOptions;
  const optsHtml = orderedOpts.map((opt) => {
    const selected = opt.id === selectedId;
    const isHidden = !!q && searchRank(opt.label, q) < 0;
    if (!isHidden) visibleCount++;
    return `<button type="button" class="custom-dropdown-option${selected ? " selected" : ""}${opt.disabled ? " is-disabled" : ""}" role="option" aria-selected="${selected ? "true" : "false"}" ${opt.disabled ? 'disabled aria-disabled="true"' : ""} data-filter-opt="${esc(id)}" data-value="${esc(opt.id)}" data-filter-label="${esc(opt.label)}"${isHidden ? " hidden" : ""}>${opt.html || esc(opt.label)}</button>`;
  }).join("");
  const emptyHidden = !q || visibleCount > 0;
  const searchMaxAttr = Number.isInteger(searchMaxLength) && searchMaxLength > 0 ? ` maxlength="${searchMaxLength}"` : "";
  const searchUpperAttr = searchUppercase ? ' autocapitalize="characters"' : "";
  const searchCls = searchUppercase ? "dd-search force-upper" : "dd-search";
  return `<div class="store-filter-wrap" data-single-filter="${esc(id)}"><button type="button" class="store-filter-trigger${active ? " has-filter" : ""}" id="${esc(id)}Trigger" aria-haspopup="listbox" aria-expanded="${keepOpen ? "true" : "false"}"><span class="filter-summary-txt" id="${esc(id)}Summary">${current.html || esc(current.label)}</span><span class="dd-chevron">${ICONS.chevronDown}</span></button><div class="store-filter-menu" id="${esc(id)}Menu" role="listbox" ${keepOpen ? "" : "hidden"}><div class="dd-search-wrap"><input type="text" class="${searchCls}" placeholder="Cerca\u2026" autocomplete="off"${searchMaxAttr}${searchUpperAttr} value="${esc(searchQuery || "")}"><button type="button" class="dd-clear" ${searchQuery ? "" : "hidden"} aria-label="Cancella testo">\u00D7</button></div>${optsHtml}<div class="filter-empty-msg muted small"${emptyHidden ? " hidden" : ""}>Nessun risultato.</div></div></div>`;
}

export function updateSingleFilterUI(id, { allLabel, options, selectedValue, allDisabled = false }) {
  const trigger = $(`#${id}Trigger`), summary = $(`#${id}Summary`), menu = $(`#${id}Menu`);
  if (!trigger || !menu) return;
  const selectedId = selectedValue || "all";
  const allOptions = [{ id: "all", label: allLabel, html: "", disabled: false }].concat(options || []);
  const current = allOptions.find((o) => o.id === selectedId) || allOptions[0];
  const active = !allDisabled && selectedId !== "all";
  trigger.classList.toggle("has-filter", active);
  if (summary) summary.innerHTML = current.html || esc(current.label);
  const optMap = new Map(allOptions.map((o) => [o.id, o]));
  menu.querySelectorAll(`[data-filter-opt="${id}"]`).forEach((btn) => {
    const opt = optMap.get(btn.dataset.value);
    const dis = !opt || !!opt.disabled;
    const sel = !dis && btn.dataset.value === selectedId;
    btn.disabled = dis;
    btn.setAttribute("aria-disabled", dis ? "true" : "false");
    btn.classList.toggle("is-disabled", dis);
    btn.classList.toggle("selected", sel);
    btn.setAttribute("aria-selected", String(sel));
  });
}

export function wireSingleFilter(id, { onSelect, searchMaxLength = null, searchUppercase = false }) {
  const trigger = $(`#${id}Trigger`), menu = $(`#${id}Menu`);
  if (!trigger || !menu) return;
  const ds = menu.querySelector(".dd-search"), dcl = menu.querySelector(".dd-clear");
  const emptyMsg = menu.querySelector(".filter-empty-msg");
  const maxLen = Number.isInteger(searchMaxLength) && searchMaxLength > 0 ? searchMaxLength : 0;
  if (ds && maxLen) ds.maxLength = maxLen;
  if (ds && searchUppercase) forceUppercaseInput(ds);
  let searchDirty = !!(ds && ds.value);
  const applySearch = () => {
    if (!ds) return;
    if (maxLen && ds.value.length > maxLen) ds.value = ds.value.slice(0, maxLen);
    if (dcl) dcl.hidden = !ds.value;
    const q = searchNorm(ds.value);
    searchDirty = !!q;
    const rows = [...menu.querySelectorAll("[data-filter-label]")];
    const vis = applyDropdownSearch(menu, rows, ds.value, (row) => row.dataset.filterLabel, { insertBefore: emptyMsg });
    if (emptyMsg) emptyMsg.hidden = !q || vis > 0;
  };
  if (dcl) {
    let lastClr = 0;
    const clearFilterSearch = (e) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      const t = Date.now();
      if (t - lastClr < 220) return;
      lastClr = t;
      ds.value = "";
      applySearch();
    };
    dcl.addEventListener("touchstart", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    dcl.addEventListener("mousedown", (e) => e.preventDefault());
    dcl.addEventListener("pointerdown", clearFilterSearch);
    dcl.addEventListener("click", clearFilterSearch);
  }
  ds?.addEventListener("input", applySearch);
  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = menu.hidden;
    document.querySelectorAll(".custom-dropdown-menu, .store-filter-menu").forEach((m) => { if (m !== menu) m.hidden = true; });
    document.querySelectorAll(".custom-dropdown-trigger, .store-filter-trigger").forEach((t) => { if (t !== trigger) t.setAttribute("aria-expanded", "false"); });
    if (willOpen) {
      if (document.activeElement instanceof HTMLElement && document.activeElement.matches("input, textarea") && !menu.contains(document.activeElement)) {
        document.activeElement.blur();
      }
      if (ds && (ds.value || searchDirty)) { ds.value = ""; applySearch(); }
      const r = trigger.getBoundingClientRect();
      const below = window.innerHeight - r.bottom - 16;
      menu.style.maxHeight = Math.max(180, Math.min(360, Math.floor(below))) + "px";
    }
    menu.hidden = !willOpen;
    trigger.setAttribute("aria-expanded", String(willOpen));
    if (willOpen) scrollDropdownToSelected(menu);
  });
  bindDropdownOptionSelection(menu, `[data-filter-opt="${id}"]`, (btn) => {
    if (document.activeElement && menu.contains(document.activeElement) && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    onSelect(btn.dataset.value);
  });
}

export function customDropdown(id, selectedId, options, includeNone = true, inline = false, searchable = false, searchOpts = {}) {
  const choices = (includeNone ? [{ id: "", name: "Nessuno", menuName: "Nessuno", labelHtml: "", menuHtml: "", disabled: false, divider: false }] : [])
    .concat(options.map((x) => ({
      id: x.id,
      name: x.name,
      menuName: x.menuName || x.name,
      labelHtml: x.labelHtml || "",
      menuHtml: x.menuHtml || "",
      disabled: !!x.disabled,
      divider: !!x.divider
    })));
  const selectable = choices.filter((x) => !x.divider);
  const current = selectable.find((x) => x.id === (selectedId || "")) || selectable[0] || { id: "", name: "Nessuno", menuName: "Nessuno", labelHtml: "", menuHtml: "" };
  const sMax = Number.isInteger(searchOpts?.searchMaxLength) && searchOpts.searchMaxLength > 0 ? ` maxlength="${searchOpts.searchMaxLength}"` : "";
  const sUpAttr = searchOpts?.searchUppercase ? ' autocapitalize="characters"' : "";
  const sCls = searchOpts?.searchUppercase ? "dd-search force-upper" : "dd-search";
  return `<div class="custom-dropdown${inline ? " inline-dd" : ""}" data-custom-dropdown="${esc(id)}"><input type="hidden" id="${esc(id)}" value="${esc(current.id)}"><button type="button" class="custom-dropdown-trigger" id="${esc(id)}Trigger" aria-haspopup="listbox" aria-expanded="false"><span class="dd-label-txt${current.id === "__none__" ? " it" : ""}" id="${esc(id)}Label">${current.labelHtml || esc(current.name)}</span><span class="dd-chevron">${ICONS.chevronDown}</span></button><div class="custom-dropdown-menu" id="${esc(id)}Menu" role="listbox" hidden>${searchable ? `<div class="dd-search-wrap"><input type="text" class="${sCls}" placeholder="Cerca\u2026" autocomplete="off"${sMax}${sUpAttr}><button type="button" class="dd-clear" hidden aria-label="Cancella testo">\u00D7</button></div>` : ""}${choices.map((x) => x.divider ? `<div class="custom-dropdown-divider" role="presentation">${esc(x.name)}</div>` : `<button type="button" class="custom-dropdown-option ${x.id === current.id ? "selected" : ""}${x.disabled ? " is-disabled" : ""}" role="option" aria-selected="${x.id === current.id ? "true" : "false"}" ${x.disabled ? 'disabled aria-disabled="true"' : ""} data-dropdown-id="${esc(id)}" data-value="${esc(x.id)}" data-label="${esc(x.name)}"${x.labelHtml ? ` data-label-html="${esc(x.labelHtml)}"` : ""}>${x.menuHtml || x.labelHtml || esc(x.menuName || x.name)}</button>`).join("")}${searchable ? '<div class="filter-empty-msg muted small" hidden>Nessun risultato.</div>' : ""}</div></div>`;
}

export function wireCustomDropdown(id, searchOpts = {}) {
  const ds0 = $(`#${id}Menu .dd-search`);
  let resetSearch = null;
  if (ds0) {
    const mn = $(`#${id}Menu`);
    const dcl = ds0.parentElement.querySelector(".dd-clear");
    const emptyMsg = mn.querySelector(".filter-empty-msg");
    const maxLen = Number.isInteger(searchOpts?.searchMaxLength) && searchOpts.searchMaxLength > 0 ? searchOpts.searchMaxLength : 0;
    if (maxLen) ds0.maxLength = maxLen;
    if (searchOpts?.searchUppercase) forceUppercaseInput(ds0);
    let searchDirty = !!ds0.value;
    const runSearch = () => {
      if (maxLen && ds0.value.length > maxLen) ds0.value = ds0.value.slice(0, maxLen);
      dcl.hidden = !ds0.value;
      const q = searchNorm(ds0.value);
      searchDirty = !!q;
      const opts = [...mn.querySelectorAll(".custom-dropdown-option")];
      const vis = applyDropdownSearch(mn, opts, ds0.value, (o) => o.dataset.label, {
        keepFirst: (o) => o.dataset.value === "__new__",
        insertBefore: emptyMsg
      });
      if (emptyMsg) emptyMsg.hidden = !q || vis > 0;
    };
    resetSearch = () => {
      if (ds0.value || searchDirty) {
        ds0.value = "";
        runSearch();
      }
    };
    let lastClr = 0;
    const clearDd = (e) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      const t = Date.now();
      if (t - lastClr < 220) return;
      lastClr = t;
      ds0.value = "";
      runSearch();
      try { ds0.focus({ preventScroll: true }); } catch (_) {}
    };
    dcl.addEventListener("touchstart", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    dcl.addEventListener("mousedown", (e) => e.preventDefault());
    dcl.addEventListener("pointerdown", clearDd);
    dcl.addEventListener("click", clearDd);
    ds0.addEventListener("input", runSearch);
  }
  const trigger = $(`#${id}Trigger`), menu = $(`#${id}Menu`), field = $(`#${id}`);
  if (!trigger || !menu || !field) return;
  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = menu.hidden;
    document.querySelectorAll(".custom-dropdown-menu, .store-filter-menu").forEach((m) => { if (m !== menu) { m.hidden = true; m.classList.remove("drop-up"); } });
    document.querySelectorAll(".custom-dropdown-trigger, .store-filter-trigger").forEach((t) => { if (t !== trigger) t.setAttribute("aria-expanded", "false"); });
    if (willOpen) {
      if (document.activeElement instanceof HTMLElement && document.activeElement.matches("input, textarea") && !menu.contains(document.activeElement)) {
        document.activeElement.blur();
      }
      if (resetSearch) resetSearch();
      const r = trigger.getBoundingClientRect();
      const below = window.innerHeight - r.bottom - 16;
      const above = r.top - 72;
      const dropUp = below < 160 && above > below;
      menu.classList.toggle("drop-up", dropUp);
      menu.style.maxHeight = Math.max(160, Math.min(340, Math.floor((dropUp ? above : below) - 8))) + "px";
    }
    menu.hidden = !willOpen;
    trigger.setAttribute("aria-expanded", String(willOpen));
    if (willOpen) {
      fitStoreChipLabels(menu);
      scrollDropdownToSelected(menu);
    }
  });
  bindDropdownOptionSelection(menu, `[data-dropdown-id="${id}"]`, (option) => {
    if (document.activeElement && menu.contains(document.activeElement) && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    field.value = option.dataset.value;
    const label = $(`#${id}Label`);
    if (label) {
      if (option.dataset.labelHtml) label.innerHTML = option.dataset.labelHtml;
      else label.textContent = option.dataset.label;
      label.classList.toggle("it", option.dataset.value === "__none__");
    }
    fitStoreChipLabels(trigger);
    menu.querySelectorAll(".custom-dropdown-option").forEach((x) => {
      const selected = x === option;
      x.classList.toggle("selected", selected);
      x.setAttribute("aria-selected", String(selected));
    });
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    field.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

let globalInputUndoBound = false;
let globalInputUndoSync = null;
let globalInputUndoReset = null;
export function syncGlobalInputUndo() {
  if (typeof globalInputUndoSync === "function") globalInputUndoSync();
}
export function resetGlobalInputUndoBaseline(inp, newVal = "") {
  if (inp) inp.dataset.undoInitial = String(newVal ?? "");
  if (typeof globalInputUndoReset === "function") globalInputUndoReset(inp, String(newVal ?? ""));
}
export function initGlobalInputUndo() {
  if (globalInputUndoBound || typeof document === "undefined") return;
  globalInputUndoBound = true;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "input-undo-x";
  btn.setAttribute("aria-label", "Annulla modifica");
  btn.setAttribute("title", "Annulla modifica");
  btn.tabIndex = -1;
  btn.hidden = true;
  btn.innerHTML = ICONS.closeX;
  document.body.appendChild(btn);

  let activeInput = null;
  let initialValue = "";
  let rafId = 0;

  const isUndoEligible = (el) => {
    if (!el || el.tagName !== "INPUT" || el.disabled || el.readOnly) return false;
    if (el.dataset.noGlobalUndo === "1") return false;
    const type = (el.getAttribute("type") || "text").toLowerCase();
    if (type !== "text" && type !== "number") return false;
    if (el.classList.contains("search-input") || el.classList.contains("dd-search") || el.classList.contains("receipt-adj-edit-input") || el.id === "cpInR" || el.id === "cpInG" || el.id === "cpInB") return false;
    return el.offsetWidth >= 44;
  };

  const hideUndoBtn = () => {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (activeInput) activeInput.classList.remove("has-undo-x", "has-undo-x-left");
    activeInput = null;
    initialValue = "";
    btn.classList.remove("is-left");
    btn.hidden = true;
  };

  const positionUndoBtn = () => {
    rafId = 0;
    if (!activeInput || !activeInput.isConnected || document.activeElement !== activeInput) { hideUndoBtn(); return; }
    if (activeInput.value === initialValue) {
      activeInput.classList.remove("has-undo-x", "has-undo-x-left");
      btn.classList.remove("is-left");
      btn.hidden = true;
      return;
    }
    const rect = activeInput.getBoundingClientRect();
    if (rect.width < 44 || rect.height < 20 || rect.bottom < 0 || rect.top > window.innerHeight) { btn.hidden = true; return; }
    activeInput.classList.remove("has-undo-x-left");
    activeInput.classList.add("has-undo-x");
    btn.classList.remove("is-left");
    btn.style.left = `${Math.round(rect.right - 28)}px`;
    btn.style.top = `${Math.round(rect.top + (rect.height - 24) / 2)}px`;
    btn.hidden = false;
  };

  const schedulePosition = () => {
    if (!activeInput || (btn.hidden && activeInput.value === initialValue)) return;
    if (!rafId) rafId = requestAnimationFrame(positionUndoBtn);
  };

  globalInputUndoSync = () => {
    if (!activeInput || !activeInput.isConnected) { hideUndoBtn(); return; }
    if (activeInput.value !== initialValue) positionUndoBtn();
    else {
      activeInput.classList.remove("has-undo-x", "has-undo-x-left");
      btn.hidden = true;
    }
  };

  globalInputUndoReset = (inp, newVal) => {
    if (activeInput && (!inp || activeInput === inp)) {
      initialValue = newVal;
      if (activeInput.value === initialValue) {
        activeInput.classList.remove("has-undo-x", "has-undo-x-left");
        btn.hidden = true;
      } else {
        positionUndoBtn();
      }
    }
  };

  let lastUndoTs = 0;
  const triggerUndo = () => {
    const nowTs = Date.now();
    if (nowTs - lastUndoTs < 180) return;
    lastUndoTs = nowTs;
    const inp = activeInput, orig = initialValue;
    if (!inp || !inp.isConnected) { hideUndoBtn(); return; }
    inp.value = orig;
    inp.classList.remove("has-undo-x", "has-undo-x-left");
    btn.hidden = true;
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    if (document.activeElement !== inp) {
      try { inp.focus({ preventScroll: true }); } catch (_) { try { inp.focus(); } catch (__) {} }
    }
  };

  btn.addEventListener("touchstart", (e) => { if (e.cancelable) e.preventDefault(); e.stopPropagation(); }, { passive: false });
  btn.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); });
  btn.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    triggerUndo();
  });
  btn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); });

  document.addEventListener("focusin", (e) => {
    const el = e.target;
    if (activeInput && activeInput !== el) hideUndoBtn();
    if (!isUndoEligible(el)) return;
    activeInput = el;
    initialValue = el.dataset.undoInitial !== undefined ? el.dataset.undoInitial : el.value;
    if (el.value !== initialValue) positionUndoBtn();
    else btn.hidden = true;
  });
  document.addEventListener("input", (e) => { if (activeInput && e.target === activeInput) globalInputUndoSync(); });
  document.addEventListener("focusout", (e) => { if (activeInput && e.target === activeInput) hideUndoBtn(); });
  document.addEventListener("scroll", schedulePosition, { capture: true, passive: true });
  window.addEventListener("resize", schedulePosition, { passive: true });
}

let mobileKeyboardInitDone = false;

export function initMobileKeyboardHandling() {
  if (mobileKeyboardInitDone || typeof window === "undefined") return;
  mobileKeyboardInitDone = true;

  const mainEl = $("#appMain");
  if (!mainEl) return;

  const PROVISIONAL_KB_PADDING = 320;
  const KB_FIELD_MARGIN = 24;
  const KB_SCROLL_DURATION = 400;

  let currentKbHeight = 0;
  let nativeKeyboardActive = false;
  let paddedContainer = null;
  let focusRafId = 0;
  let showRafId = 0;
  let hidePaddingTimer = 0;
  let blurCheckTimer = 0;
  let scrollAnimId = 0;
  let scrollAnimCleanup = null;
  let scrollAnimContainer = null;
  let scrollAnimDestTop = -1;
  const savedScrollTopRef = { current: null };

  const isKeyboardInput = (el) => {
    if (!(el instanceof HTMLElement)) return false;
    if (el.tagName === "TEXTAREA") return !el.disabled && !el.readOnly;
    if (el.tagName !== "INPUT") return false;
    if (el.disabled || el.readOnly) return false;
    const type = (el.getAttribute("type") || "text").toLowerCase();
    return !["checkbox", "radio", "button", "submit", "reset", "file", "hidden", "range", "color"].includes(type);
  };

  const getScrollContainerFor = (el) => {
    const modalScroll = el?.closest?.(".modal-scroll-body");
    if (modalScroll) return modalScroll;
    return mainEl;
  };

  const isTouchEnvironment = () => (
    Capacitor.isNativePlatform()
    || Boolean(window.matchMedia?.("(pointer: coarse)")?.matches)
    || navigator.maxTouchPoints > 0
  );

  const stopScrollAnim = () => {
    if (scrollAnimId) {
      cancelAnimationFrame(scrollAnimId);
      scrollAnimId = 0;
    }
    if (scrollAnimCleanup) {
      scrollAnimCleanup();
      scrollAnimCleanup = null;
    }
    scrollAnimContainer = null;
    scrollAnimDestTop = -1;
  };

  const animateContainerScrollTop = (container, targetTop, duration = KB_SCROLL_DURATION) => {
    if (!container || !container.isConnected) return;
    const maxTop = Math.max(0, container.scrollHeight - container.clientHeight);
    const destTop = Math.max(0, Math.min(maxTop, Math.round(targetTop)));
    if (scrollAnimId && scrollAnimContainer === container && Math.abs(scrollAnimDestTop - destTop) <= 2) {
      return;
    }
    stopScrollAnim();
    const startTop = container.scrollTop;
    const delta = destTop - startTop;
    if (Math.abs(delta) < 1) {
      container.scrollTop = destTop;
      return;
    }
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reducedMotion || duration <= 0) {
      container.scrollTop = destTop;
      return;
    }
    scrollAnimContainer = container;
    scrollAnimDestTop = destTop;
    const startTime = performance.now();
    const onUserInteract = () => stopScrollAnim();
    container.addEventListener("wheel", onUserInteract, { passive: true, once: true });
    container.addEventListener("touchstart", onUserInteract, { passive: true, once: true });
    scrollAnimCleanup = () => {
      container.removeEventListener("wheel", onUserInteract);
      container.removeEventListener("touchstart", onUserInteract);
    };
    const step = (nowTs) => {
      const progress = Math.min(1, (nowTs - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      container.scrollTop = Math.round(startTop + delta * eased);
      if (progress < 1) {
        scrollAnimId = requestAnimationFrame(step);
      } else {
        container.scrollTop = destTop;
        stopScrollAnim();
      }
    };
    scrollAnimId = requestAnimationFrame(step);
  };

  const applyContainerPadding = (container, px) => {
    const nextPx = Math.max(0, Math.round(Number(px) || 0));
    if (paddedContainer && paddedContainer !== container) {
      paddedContainer.style.paddingBottom = "";
      paddedContainer = null;
    }
    if (nextPx > 0 && container) {
      paddedContainer = container;
      container.style.paddingBottom = `${nextPx}px`;
    } else if (paddedContainer) {
      paddedContainer.style.paddingBottom = "";
      paddedContainer = null;
    }
  };

  const cancelPendingKeyboardHide = () => {
    if (hidePaddingTimer) {
      clearTimeout(hidePaddingTimer);
      hidePaddingTimer = 0;
    }
    if (blurCheckTimer) {
      clearTimeout(blurCheckTimer);
      blurCheckTimer = 0;
    }
  };

  const scrollActiveFieldAboveKeyboard = (kbHeight) => {
    const target = document.activeElement;
    if (!isKeyboardInput(target) || !target.isConnected) return;
    const container = getScrollContainerFor(target);
    if (!container) return;
    const rect = target.getBoundingClientRect();
    const threshold = window.innerHeight - kbHeight - KB_FIELD_MARGIN;
    const overflow = rect.bottom - threshold;
    if (overflow > 0) {
      animateContainerScrollTop(container, container.scrollTop + overflow, KB_SCROLL_DURATION);
    }
  };

  const handleKeyboardShow = (rawHeight) => {
    const kbHeight = Math.max(0, Math.round(Number(rawHeight) || 0));
    if (kbHeight <= 0) return;
    cancelPendingKeyboardHide();
    if (focusRafId) {
      cancelAnimationFrame(focusRafId);
      focusRafId = 0;
    }
    currentKbHeight = kbHeight;
    const target = document.activeElement;
    const container = isKeyboardInput(target) ? getScrollContainerFor(target) : (paddedContainer || mainEl);
    applyContainerPadding(container, kbHeight + KB_FIELD_MARGIN);
    if (showRafId) cancelAnimationFrame(showRafId);
    showRafId = requestAnimationFrame(() => {
      showRafId = 0;
      scrollActiveFieldAboveKeyboard(kbHeight);
    });
  };

  const scheduleKeyboardHide = () => {
    if (hidePaddingTimer) return;
    if (currentKbHeight === 0 && !paddedContainer && savedScrollTopRef.current === null) return;

    if (focusRafId) { cancelAnimationFrame(focusRafId); focusRafId = 0; }
    if (showRafId) { cancelAnimationFrame(showRafId); showRafId = 0; }

    const saved = savedScrollTopRef.current;
    const hasOpenDropdown = Boolean(document.querySelector(".custom-dropdown-menu:not([hidden]), .store-filter-menu:not([hidden])"));
    if (!hasOpenDropdown && saved && saved.page === state.page && saved.container?.isConnected) {
      animateContainerScrollTop(saved.container, saved.top, 300);
    }

    hidePaddingTimer = setTimeout(() => {
      hidePaddingTimer = 0;
      if (isKeyboardInput(document.activeElement)) return;
      savedScrollTopRef.current = null;
      currentKbHeight = 0;
      applyContainerPadding(null, 0);
    }, 320);
  };

  // Listener nativo @capacitor/keyboard (keyboardWillShow / keyboardDidShow / keyboardWillHide / keyboardDidHide)
  if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Keyboard")) {
    try {
      nativeKeyboardActive = true;
      Keyboard.addListener("keyboardWillShow", (info) => {
        handleKeyboardShow(info?.keyboardHeight || 0);
      }).catch(() => { nativeKeyboardActive = false; });
      Keyboard.addListener("keyboardDidShow", (info) => {
        handleKeyboardShow(info?.keyboardHeight || 0);
      }).catch(() => {});
      Keyboard.addListener("keyboardWillHide", () => {
        scheduleKeyboardHide();
      }).catch(() => { nativeKeyboardActive = false; });
      Keyboard.addListener("keyboardDidHide", () => {
        scheduleKeyboardHide();
      }).catch(() => {});
    } catch (_) {
      nativeKeyboardActive = false;
    }
  }

  // Fallback su visualViewport per browser mobile e PWA
  const vv = window.visualViewport;
  if (vv) {
    let baseHeight = Math.max(window.innerHeight || 0, vv.height || 0);
    const syncFromVisualViewport = () => {
      if (nativeKeyboardActive) return;
      const hasFocusedField = isKeyboardInput(document.activeElement);
      if (!hasFocusedField && vv.height >= window.innerHeight - 20) {
        baseHeight = Math.max(window.innerHeight || 0, vv.height || 0);
      }
      const shellEl = $("#appShell");
      const refHeight = Math.max(
        shellEl ? shellEl.getBoundingClientRect().height : 0,
        window.innerHeight || 0,
        baseHeight
      );
      const diff = Math.round(refHeight - vv.height - (vv.offsetTop || 0));
      if (diff >= 100) {
        handleKeyboardShow(diff);
      } else if (currentKbHeight > 0 || paddedContainer || savedScrollTopRef.current !== null) {
        scheduleKeyboardHide();
      }
      if (window.scrollY !== 0 || document.documentElement.scrollTop !== 0) {
        window.scrollTo(0, 0);
      }
    };
    vv.addEventListener("resize", syncFromVisualViewport, { passive: true });
    vv.addEventListener("scroll", syncFromVisualViewport, { passive: true });
    window.addEventListener("orientationchange", () => {
      setTimeout(() => {
        baseHeight = Math.max(window.innerHeight || 0, vv.height || 0);
        syncFromVisualViewport();
      }, 250);
    }, { passive: true });
  }

  // Al focus di <input> o <textarea>: padding provvisorio 320px immediato se altezza tastiera ignota, poi scroll dolce
  document.addEventListener("focusin", (e) => {
    const target = e.target;
    if (!isKeyboardInput(target)) return;
    cancelPendingKeyboardHide();
    if (focusRafId) { cancelAnimationFrame(focusRafId); focusRafId = 0; }
    const container = getScrollContainerFor(target);
    if (savedScrollTopRef.current === null && container) {
      savedScrollTopRef.current = { container, top: container.scrollTop, page: state.page };
    }
    if (currentKbHeight <= 0) {
      applyContainerPadding(container, PROVISIONAL_KB_PADDING);
      if (isTouchEnvironment()) {
        focusRafId = requestAnimationFrame(() => {
          focusRafId = 0;
          scrollActiveFieldAboveKeyboard(currentKbHeight > 0 ? currentKbHeight : PROVISIONAL_KB_PADDING);
        });
      }
    } else {
      applyContainerPadding(container, currentKbHeight + KB_FIELD_MARGIN);
      focusRafId = requestAnimationFrame(() => {
        focusRafId = 0;
        scrollActiveFieldAboveKeyboard(currentKbHeight);
      });
    }
  });

  // Al blur, se nessun altro input riceve il focus, avvia il ritorno dolce prima di azzerare paddingBottom
  document.addEventListener("focusout", (e) => {
    if (!isKeyboardInput(e.target)) return;
    if (focusRafId) { cancelAnimationFrame(focusRafId); focusRafId = 0; }
    clearTimeout(blurCheckTimer);
    blurCheckTimer = setTimeout(() => {
      blurCheckTimer = 0;
      if (isKeyboardInput(document.activeElement)) return;
      scheduleKeyboardHide();
    }, 120);
  });
}
