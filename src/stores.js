// Gestione negozi, configurazione colori, negozio predefinito e percorso reparti (v. 1.92)
import { state } from "./state.js";
import { HEX_CHROMATIC_ROWS, HEX_GRAY_ROWS, ICONS, SVG_X, TRASH_OFFICE } from "./data.js";
import { $, autoTextColor, esc, filterBySearch, norm, normHex6, now, storeChipHtml, storeHasColors, uuid } from "./calculations.js";
import { allCategoriesSorted, allStoresSorted, getAll, getOne, putOne, setDefaultStore, settings, txDone } from "./storage.js";
import { attachSearchAutocomplete, attachSearchClear, bindSwipeDelete, bulkSelectBarHtml, closeModal, confirmDialog, customDropdown, forceUppercaseInput, getAppScrollTop, goBack, modal, releaseModalKeyboard, resetGlobalInputUndoBaseline, selectAllOnFocus, setAppScrollTop, setPage, showToast, showUndoToast, swipeWrap, syncBulkSelectBarUI, updateHeader, wireCustomDropdown } from "./ui.js";
import { openNewCategoryWindow } from "./categories.js";
import { countArchivedReceiptsForStore, deleteStaleTombstonesInTx, findOrphanStoreMatch, prepareFrozenReceiptsForStoreDelete, promptArchiveRelink, unifyOrphanStoreIdsInTx } from "./archive.js";
import { renderCatalog } from "./catalog.js";
import { render } from "./router.js";

export async function renderStores() {
  if (state.page === "catalog" && state.catalogTab === "stores") {
    await renderCatalog();
  } else {
    state.catalogTab = "stores";
    setPage("catalog", { clearStack: true });
  }
}

export async function renderStoresSection(host, preloaded = null) {
  const [ss, routes, stg] = await Promise.all([
    preloaded ? Promise.resolve(preloaded.storesList) : allStoresSorted(),
    getAll("storeCategoryRoutes"),
    settings()
  ]);

  const cnt = (id) => routes.filter((r) => r.storeId === id).length;

  host.innerHTML = `
    <div class="catalog-sticky-bar">
      <div class="section-toolbar">
        <button type="button" class="btn btn-primary btn-grow" id="newStoreBtn">${ICONS.plusCircle}<span>Nuovo negozio</span></button>
        <button type="button" class="icon-btn-subtle${ss.length ? "" : " dim"}" id="delAllStoresBtn" ${ss.length ? "" : "disabled"} aria-label="Seleziona negozi da eliminare" title="Elimina negozi">${TRASH_OFFICE}</button>
      </div>
      <div class="search-wrap">
        <input type="search" class="search-input" id="storesSearch" maxlength="20" placeholder="Cerca negozio\u2026" aria-label="Cerca negozio" autocomplete="off" autocapitalize="characters">
      </div>
      <div id="storesBulkBarHost" class="hidden">${bulkSelectBarHtml({ idPrefix: "storesBulk", deleteLabel: "Elimina" })}</div>
    </div>
    <div class="list-stack" id="storesListContainer"></div>
  `;

  const container = $("#storesListContainer");
  const searchInp = $("#storesSearch");
  const delAllBtn = $("#delAllStoresBtn");
  const bulkHost = $("#storesBulkBarHost");
  forceUppercaseInput(searchInp);

  const filteredStores = () => filterBySearch(ss, state.storesSearchQuery, (s) => s.name);

  let selectMode = false;
  const selectedIds = new Set();

  const syncBulkUI = (filtered) => {
    if (delAllBtn) delAllBtn.classList.toggle("is-bulk-active", selectMode);
    if (!selectMode) return;
    syncBulkSelectBarUI({
      idPrefix: "storesBulk",
      selectedCount: selectedIds.size,
      totalCount: filtered.length,
      deleteLabel: "Elimina"
    });
  };

  const exitSelectMode = () => {
    if (!selectMode) return false;
    selectMode = false;
    selectedIds.clear();
    if (state.activeBulkSelectCancel === exitSelectMode) state.activeBulkSelectCancel = null;
    bulkHost?.classList.add("hidden");
    paint();
    return true;
  };

  const enterSelectMode = () => {
    if (!filteredStores().length) return;
    selectMode = true;
    selectedIds.clear();
    state.activeBulkSelectCancel = exitSelectMode;
    bulkHost?.classList.remove("hidden");
    paint();
  };

  const paint = () => {
    if (searchInp.value.length > 20) searchInp.value = searchInp.value.slice(0, 20);
    state.storesSearchQuery = searchInp.value;
    const filtered = filteredStores();
    if (selectMode) {
      const visIds = new Set(filtered.map((s) => s.id));
      for (const id of [...selectedIds]) {
        if (!visIds.has(id)) selectedIds.delete(id);
      }
    }
    if (delAllBtn) {
      delAllBtn.disabled = !filtered.length && !selectMode;
      delAllBtn.classList.toggle("dim", !filtered.length && !selectMode);
      delAllBtn.classList.toggle("is-bulk-active", selectMode);
    }
    container.innerHTML = filtered.length ? filtered.map((x) => {
      const n = cnt(x.id);
      const isDef = x.id === stg.defaultStoreId;
      const metaTxt = `${n} ${n === 1 ? "reparto" : "reparti"}`;
      if (selectMode) {
        const isSel = selectedIds.has(x.id);
        return `
          <div class="list-row store-card-row${isDef ? " is-default" : ""} is-bulk-select-mode${isSel ? " is-bulk-selected" : ""}" data-delete-store="${x.id}">
            <span class="bulk-check-hit"><input type="checkbox" class="cb-3d" tabindex="-1"${isSel ? " checked" : ""}></span>
            <button type="button" class="row-button" data-open-store="${x.id}">
              <div class="row-main-line">${storeChipHtml(x, { defaultBold: true })}</div>
              <div class="row-meta-line tnum">
                <span>${esc(metaTxt)}</span>
                ${isDef ? `<span class="store-default-label">PREDEFINITO</span>` : ""}
              </div>
            </button>
          </div>
        `;
      }
      return swipeWrap(`
        <div class="list-row store-card-row${isDef ? " is-default" : ""}" data-delete-store="${x.id}">
          <button type="button" class="row-button" data-open-store="${x.id}">
            <div class="row-main-line">${storeChipHtml(x, { defaultBold: true })}</div>
            <div class="row-meta-line tnum">
              <span>${esc(metaTxt)}</span>
              ${isDef ? `<span class="store-default-label">PREDEFINITO</span>` : ""}
            </div>
          </button>
          <button type="button" class="store-star-btn${isDef ? " is-active" : ""}" data-set-default="${x.id}" aria-label="${isDef ? "Negozio predefinito attivo" : `Imposta ${esc(x.name)} come predefinito`}" title="${isDef ? "Predefinito" : "Imposta come predefinito"}">
            ${isDef ? ICONS.starFilled : ICONS.star}
          </button>
        </div>
      `, "swipe-compact");
    }).join("") : `
      <div class="empty">
        ${ss.length ? "Nessun negozio trovato." : '<strong>Il catalogo dei Negozi \xE8 ancora vuoto.</strong><br>Clicca su "Nuovo negozio" per iniziare ad aggiungerli.'}
      </div>
    `;

    if (selectMode) {
      container.querySelectorAll("[data-delete-store]").forEach((row) => {
        row.addEventListener("click", () => {
          const sid = row.dataset.deleteStore;
          if (selectedIds.has(sid)) selectedIds.delete(sid);
          else selectedIds.add(sid);
          const isSel = selectedIds.has(sid);
          row.classList.toggle("is-bulk-selected", isSel);
          const cb = row.querySelector(".bulk-check-hit input");
          if (cb) cb.checked = isSel;
          syncBulkUI(filtered);
        });
      });
      syncBulkUI(filtered);
      return;
    }

    container.querySelectorAll("[data-open-store]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.manageStoreId = btn.dataset.openStore;
        setPage("storeDetail");
      });
    });

    container.querySelectorAll("[data-set-default]").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const id = btn.dataset.setDefault;
        const cur = await settings();
        await setDefaultStore(cur.defaultStoreId === id ? null : id);
        await renderStoresSection(host);
      });
    });

    bindSwipeDelete(container, "[data-delete-store]", async (row) => {
      const storeId = row.dataset.deleteStore;
      const [stObj, archivedCount] = await Promise.all([
        getOne("stores", storeId),
        countArchivedReceiptsForStore(storeId)
      ]);
      if (!stObj) return false;
      const archNote = archivedCount > 0
        ? `<br>Presente in <strong>${archivedCount} ${archivedCount === 1 ? "spesa archiviata" : "spese archiviate"}</strong>, che rester${archivedCount === 1 ? "\xE0" : "anno"} conservat${archivedCount === 1 ? "a" : "e"}.`
        : "";
      const yes = await confirmDialog(
        "Elimina negozio",
        `Il negozio \u201C${esc(stObj.name)}\u201D verr\xE0 rimosso definitivamente.<br>Reparti ed articoli resteranno disponibili nel catalogo.${archNote}`,
        "Elimina",
        { cancelFirst: true }
      );
      if (!yes) return false;
      const undo = await performDeleteStores([stObj]);
      await renderCatalog();
      showUndoToast("Negozio eliminato", async () => {
        await undo();
        await render();
      });
    });
  };

  $("#storesBulkAllCb")?.addEventListener("change", (e) => {
    const filtered = filteredStores();
    const checked = Boolean(e.target.checked);
    selectedIds.clear();
    if (checked) {
      for (const s of filtered) selectedIds.add(s.id);
    }
    container.querySelectorAll("[data-delete-store]").forEach((row) => {
      const isSel = selectedIds.has(row.dataset.deleteStore);
      row.classList.toggle("is-bulk-selected", isSel);
      const cb = row.querySelector(".bulk-check-hit input");
      if (cb) cb.checked = isSel;
    });
    syncBulkUI(filtered);
  });
  $("#storesBulkCloseBtn")?.addEventListener("click", () => exitSelectMode());
  $("#storesBulkCancelBtn")?.addEventListener("click", () => exitSelectMode());
  $("#storesBulkConfirmBtn")?.addEventListener("click", async () => {
    const visible = filteredStores();
    const targets = visible.filter((x) => selectedIds.has(x.id));
    if (!targets.length) return;
    const isFiltered = !!String(state.storesSearchQuery || "").trim();
    const isAllCatalog = !isFiltered && targets.length === ss.length;
    const dlgTitle = targets.length === 1
      ? "Elimina negozio"
      : (isAllCatalog ? "Elimina tutti i negozi" : `Elimina ${targets.length} negozi`);
    const dlgMsg = targets.length === 1
      ? `Il negozio \u201C${esc(targets[0].name)}\u201D verr\xE0 rimosso definitivamente.<br>Reparti, articoli e spese archiviate resteranno conservati.`
      : "I negozi selezionati verranno rimossi definitivamente.<br>Reparti, articoli e spese archiviate resteranno conservati.";
    const yes = await confirmDialog(
      dlgTitle,
      dlgMsg,
      isAllCatalog ? "Elimina tutti" : "Elimina",
      { cancelFirst: true }
    );
    if (!yes) return;
    const prevQuery = state.storesSearchQuery;
    const clearSearch = targets.length >= visible.length;
    selectMode = false;
    selectedIds.clear();
    if (state.activeBulkSelectCancel === exitSelectMode) state.activeBulkSelectCancel = null;
    const undo = await performDeleteStores(targets);
    if (clearSearch) state.storesSearchQuery = "";
    await renderCatalog();
    showUndoToast(targets.length === 1 ? "Negozio eliminato" : "Negozi eliminati", async () => {
      await undo();
      state.storesSearchQuery = prevQuery;
      await render();
    });
  });

  searchInp.value = String(state.storesSearchQuery || "").toLocaleUpperCase("it").slice(0, 20);
  let storesAc = { hide() {} };
  searchInp.addEventListener("input", paint);
  attachSearchClear(searchInp, () => { storesAc.hide(); paint(); });
  storesAc = attachSearchAutocomplete(searchInp, {
    maxLength: 20,
    isUppercase: true,
    getCandidates: () => ss.map((s) => s.name),
    onApply: () => paint()
  });
  paint();

  $("#newStoreBtn")?.addEventListener("click", () => {
    if (selectMode) exitSelectMode();
    openStoreForm();
  });

  delAllBtn?.addEventListener("click", () => {
    if (selectMode) exitSelectMode();
    else enterSelectMode();
  });
}

async function performDeleteStores(targets) {
  const [routes, ps, pp, its, st0, allProds, allCats, receipts] = await Promise.all([
    getAll("storeCategoryRoutes"),
    getAll("productStores"),
    getAll("productPrices"),
    getAll("shoppingListItems"),
    getOne("settings", "main"),
    getAll("products"),
    getAll("categories"),
    getAll("archivedReceipts")
  ]);
  const pMap = Object.fromEntries(allProds.map((x) => [x.id, x]));
  const cMap = Object.fromEntries(allCats.map((x) => [x.id, x]));
  const sMap = Object.fromEntries(targets.map((x) => [x.id, x]));
  const storeIdsSet = new Set(targets.map((x) => x.id));
  const frozenReceipts = prepareFrozenReceiptsForStoreDelete(storeIdsSet, pMap, cMap, sMap, routes, receipts);

  const deletedStores = targets.map((x) => ({ ...x }));
  const deletedRoutes = routes.filter((r) => storeIdsSet.has(r.storeId)).map((r) => ({ ...r }));
  const deletedProductStores = ps.filter((x) => storeIdsSet.has(x.storeId)).map((x) => ({ ...x }));
  const deletedProductPrices = pp.filter((x) => storeIdsSet.has(x.storeId)).map((x) => ({ ...x }));
  const affectedItems = its.filter((x) => x.storeId && storeIdsSet.has(x.storeId)).map((x) => ({ ...x }));
  const frozenIds = new Set(frozenReceipts.map((r) => r.id));
  const prevReceipts = receipts.filter((r) => frozenIds.has(r.id)).map((r) => JSON.parse(JSON.stringify(r)));
  const prevSettings = (st0 && st0.defaultStoreId && storeIdsSet.has(st0.defaultStoreId)) ? { ...st0 } : null;
  const tombstoneIds = [];

  const tx = state.db.transaction(
    ["stores", "storeCategoryRoutes", "productStores", "productPrices", "shoppingListItems", "settings", "archivedReceipts", "tombstones"],
    "readwrite"
  );
  for (const r of deletedRoutes) tx.objectStore("storeCategoryRoutes").delete(r.id);
  for (const x of deletedProductStores) tx.objectStore("productStores").delete(x.id);
  for (const x of deletedProductPrices) tx.objectStore("productPrices").delete(x.id);
  for (const x of affectedItems) {
    tx.objectStore("shoppingListItems").put({ ...x, storeId: null, updatedAt: now() });
  }
  for (const fr of frozenReceipts) tx.objectStore("archivedReceipts").put(fr);
  if (prevSettings) {
    tx.objectStore("settings").put({ ...prevSettings, defaultStoreId: null });
  }
  for (const x of targets) {
    tx.objectStore("stores").delete(x.id);
    const tid = uuid();
    tombstoneIds.push(tid);
    tx.objectStore("tombstones").put({ id: tid, entityType: "store", entityId: x.id, deletedAt: now(), revision: Date.now() });
  }
  await txDone(tx);

  const changedSelection = storeIdsSet.has(state.selectedStore);
  const prevSelectedStore = state.selectedStore;
  const prevSelectedStores = Array.isArray(state.selectedStores) ? [...state.selectedStores] : ["all"];
  if (changedSelection) {
    state.selectedStore = "all";
    state.selectedStores = ["all"];
    try {
      localStorage.setItem("spesaSuMisura.selectedStore", "all");
      localStorage.setItem("spesaSuMisura.selectedStores", JSON.stringify(["all"]));
    } catch (_) {}
  }

  return async () => {
    const undoTx = state.db.transaction(
      ["stores", "storeCategoryRoutes", "productStores", "productPrices", "shoppingListItems", "settings", "archivedReceipts", "tombstones"],
      "readwrite"
    );
    for (const s of deletedStores) undoTx.objectStore("stores").put(s);
    for (const r of deletedRoutes) undoTx.objectStore("storeCategoryRoutes").put(r);
    for (const x of deletedProductStores) undoTx.objectStore("productStores").put(x);
    for (const x of deletedProductPrices) undoTx.objectStore("productPrices").put(x);
    for (const x of affectedItems) undoTx.objectStore("shoppingListItems").put(x);
    for (const r of prevReceipts) undoTx.objectStore("archivedReceipts").put(r);
    if (prevSettings) undoTx.objectStore("settings").put(prevSettings);
    for (const tid of tombstoneIds) undoTx.objectStore("tombstones").delete(tid);
    await txDone(undoTx);
    if (changedSelection) {
      state.selectedStore = prevSelectedStore;
      state.selectedStores = prevSelectedStores;
      try {
        localStorage.setItem("spesaSuMisura.selectedStore", prevSelectedStore);
        localStorage.setItem("spesaSuMisura.selectedStores", JSON.stringify(prevSelectedStores));
      } catch (_) {}
    }
  };
}

export function openStoreForm() {
  const ssPromise = allStoresSorted();
  const setStatus = (msg, type = "") => {
    const el = $("#storeNameStatus");
    if (!el) return;
    el.textContent = msg;
    el.className = "field-status" + (type === "error" ? " is-error" : "");
  };

  const check = async () => {
    const ss = await ssPromise;
    const name = ($("#storeName")?.value || "").trim().toLocaleUpperCase("it");
    if (!name) {
      setStatus("");
      showToast("Inserisci il nome del negozio.");
      return "";
    }
    if (name.length > 20) {
      setStatus("Massimo 20 caratteri.", "error");
      return "";
    }
    if (ss.some((x) => x.nameNormalized === norm(name))) {
      setStatus("Negozio gi\xE0 presente.", "error");
      return "";
    }
    setStatus("");
    return name;
  };

  const create = async (name) => {
    const [existingStores, receipts] = await Promise.all([getAll("stores"), getAll("archivedReceipts")]);
    const none = !existingStores.length;
    const orphanMatch = findOrphanStoreMatch(name, existingStores, receipts);
    let relinked = false;
    let storeId = uuid();
    if (orphanMatch) {
      relinked = await promptArchiveRelink({
        entityLabel: "Il negozio",
        entityName: name,
        receiptCount: orphanMatch.receiptCount
      });
      if (relinked) storeId = orphanMatch.primaryId;
    }
    const store = { id: storeId, name, nameNormalized: norm(name), createdAt: now(), updatedAt: now() };
    if (relinked && (orphanMatch.bgColor || orphanMatch.textColor)) {
      store.bgColor = orphanMatch.bgColor || null;
      store.textColor = orphanMatch.textColor || null;
    }
    if (relinked) {
      const [allTombstones, curStg] = await Promise.all([getAll("tombstones"), none ? settings() : Promise.resolve(null)]);
      const tx = state.db.transaction(
        none ? ["stores", "archivedReceipts", "tombstones", "settings"] : ["stores", "archivedReceipts", "tombstones"],
        "readwrite"
      );
      tx.objectStore("stores").put(store);
      deleteStaleTombstonesInTx(tx, "store", [storeId], allTombstones);
      unifyOrphanStoreIdsInTx(tx, storeId, orphanMatch.orphanIds, receipts);
      if (none && curStg) tx.objectStore("settings").put({ ...curStg, defaultStoreId: store.id });
      await txDone(tx);
    } else {
      await putOne("stores", store);
      if (none) {
        const cur = await settings();
        await putOne("settings", { ...cur, defaultStoreId: store.id });
      }
    }
    return { store, relinked };
  };

  const submitStore = async () => {
    const name = await check();
    if (!name) return;
    const { store, relinked } = await create(name);
    state.manageStoreId = store.id;
    await setPage("storeDetail");
    closeModal(false, { immediate: true, skipScrollRestore: true });
    showToast(relinked ? "Negozio aggiunto e ricollegato allo storico" : "Negozio aggiunto");
  };

  modal(
    "Nuovo negozio",
    `<div class="field" style="margin-bottom:0">
      <div class="label-row">
        <label for="storeName">Nome <span class="label-hint">(max 20 caratteri)</span></label>
        <span class="field-status" id="storeNameStatus" aria-live="polite"></span>
      </div>
      <input id="storeName" type="text" maxlength="20" enterkeyhint="done" autocomplete="off" autocapitalize="characters">
    </div>`,
    [
      { label: "Annulla", class: "btn-plain", action: () => closeModal(false) },
      { id: "storeCreateBtn", label: "Configura percorso", class: "btn-primary", disabled: true, action: submitStore }
    ],
    { alignTop: true, blueHeader: true, closeButton: true, backdropClose: false }
  );

  const inp = $("#storeName");
  const createBtn = $("#storeCreateBtn");
  const syncCreateBtn = () => { if (createBtn) createBtn.disabled = !(inp?.value || "").trim(); };
  forceUppercaseInput(inp);
  if (inp) inp.dataset.undoInitial = "";
  inp?.addEventListener("input", () => { setStatus(""); syncCreateBtn(); });
  syncCreateBtn();
  inp?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      e.preventDefault();
      submitStore();
    }
  });
  setTimeout(() => inp?.focus(), 60);
}

// Drag & Drop riordinamento reparti compatibile con scroll di pagina (full-page storeDetail)
export function bindCategoryDrag(list, onReorder) {
  list.querySelectorAll("[data-route]").forEach((row) => {
    let timer = null, drag = null, placeholder = null, pointerId = null, activeTouchBlock = false, startedOnHandle = false;
    let startX = 0, startY = 0, currentY = 0, autoFrame = null, dragLeft = 0, grabY = 0;

    const stopAuto = () => {
      if (autoFrame !== null) { cancelAnimationFrame(autoFrame); autoFrame = null; }
    };
    const blockTouchScroll = (ev) => {
      if (drag && ev.cancelable) ev.preventDefault();
    };
    const setTouchBlock = (enable) => {
      if (enable && !activeTouchBlock) {
        window.addEventListener("touchmove", blockTouchScroll, { passive: false });
        activeTouchBlock = true;
      } else if (!enable && activeTouchBlock) {
        window.removeEventListener("touchmove", blockTouchScroll, { passive: false });
        activeTouchBlock = false;
      }
    };
    const currentOrder = () => [...list.querySelectorAll("[data-route]")].map((x) => x.dataset.route);
    const clearStyles = (el) => {
      if (!el) return;
      el.classList.remove("dragging", "is-dragging-wrap");
      for (const prop of ["position", "left", "top", "width", "height", "zIndex", "pointerEvents", "margin", "transform", "transition"]) {
        el.style[prop] = "";
      }
    };
    const syncLiveBadges = (dragItem) => {
      let pos = 1;
      for (const child of list.children) {
        if (child === dragItem) continue;
        const b = child === placeholder ? drag?.querySelector(".route-pos-badge") : child.querySelector(".route-pos-badge");
        if (b) b.textContent = String(pos);
        pos++;
      }
    };
    const updatePlaceholder = (clientY) => {
      if (!drag || !placeholder) return;
      const dragItem = drag.closest(".swipe-wrap") || drag;
      const rows = [...list.children].filter((x) => x !== dragItem && x !== placeholder && (x.matches("[data-route]") || x.querySelector("[data-route]")));
      const target = rows.find((x) => {
        const b = x.getBoundingClientRect();
        return clientY < b.top + b.height / 2;
      });
      const changed = target ? placeholder.nextSibling !== target : placeholder.nextSibling !== null;
      if (!changed) return;
      if (target) list.insertBefore(placeholder, target);
      else list.appendChild(placeholder);
      syncLiveBadges(dragItem);
    };
    const detachWindowListeners = () => {
      window.removeEventListener("pointermove", onWinMove, { passive: false });
      window.removeEventListener("pointerup", onWinUp, { passive: false });
      window.removeEventListener("pointercancel", onWinCancel);
    };
    const autoScroll = () => {
      if (!drag) { autoFrame = null; return; }
      const topEdge = 96;
      const bottomEdge = window.innerHeight - 80;
      let d = 0;
      if (currentY < topEdge) d = -Math.min(14, Math.max(3, (topEdge - currentY) / 3));
      else if (currentY > bottomEdge) d = Math.min(14, Math.max(3, (currentY - bottomEdge) / 3));
      if (d) {
        const sc = $("#appMain");
        if (sc) sc.scrollTop += d;
        else window.scrollBy(0, d);
        updatePlaceholder(currentY);
      }
      autoFrame = requestAnimationFrame(autoScroll);
    };
    const beginDrag = () => {
      if (!row.isConnected || row.dataset.swiping === "1" || row.dataset.swipeDeleting === "1" || drag) return;
      drag = row;
      row.dataset.dragging = "1";
      row.style.touchAction = "none";
      try { navigator.vibrate?.(16); } catch (_) {}
      const dragItem = row.closest(".swipe-wrap") || row;
      const r = dragItem.getBoundingClientRect();
      dragLeft = r.left;
      grabY = currentY - r.top;
      placeholder = document.createElement("div");
      placeholder.className = "route-row placeholder";
      placeholder.style.height = r.height + "px";
      placeholder.style.marginBottom = getComputedStyle(dragItem).marginBottom;
      dragItem.parentNode.insertBefore(placeholder, dragItem.nextSibling);
      try { row.setPointerCapture(pointerId); } catch (_) {}
      dragItem.style.width = r.width + "px";
      dragItem.style.height = r.height + "px";
      dragItem.style.margin = "0";
      dragItem.style.position = "fixed";
      dragItem.style.left = r.left + "px";
      dragItem.style.top = r.top + "px";
      dragItem.style.zIndex = "100";
      dragItem.style.pointerEvents = "none";
      dragItem.classList.add("is-dragging-wrap");
      row.classList.add("dragging");
      setTouchBlock(true);
      autoFrame = requestAnimationFrame(autoScroll);
    };
    const onWinMove = (e) => {
      if (e.pointerId !== pointerId) return;
      currentY = e.clientY;
      if (!drag) {
        const dx = e.clientX - startX, dy = e.clientY - startY;
        const absX = Math.abs(dx), absY = Math.abs(dy);
        if (dx > 4 && dx >= absY) {
          clearTimeout(timer); timer = null; detachWindowListeners();
          return;
        }
        if ((startedOnHandle && absY > 5 && absY > absX * 1.3) || (e.pointerType === "mouse" && absY > 8 && absY > absX * 1.6)) {
          clearTimeout(timer); timer = null; beginDrag();
        } else if (absX > 6 || absY > 10) {
          clearTimeout(timer); timer = null; detachWindowListeners();
        }
        return;
      }
      if (e.cancelable) e.preventDefault();
      const dragItem = drag.closest(".swipe-wrap") || drag;
      dragItem.style.left = dragLeft + "px";
      dragItem.style.top = e.clientY - grabY + "px";
      updatePlaceholder(e.clientY);
    };
    const finish = (e) => {
      clearTimeout(timer); timer = null;
      detachWindowListeners();
      setTouchBlock(false);
      if (!drag) return;
      try { row.releasePointerCapture(pointerId); } catch (_) {}
      const dragItem = drag.closest(".swipe-wrap") || drag;
      if (placeholder?.parentNode) {
        placeholder.parentNode.insertBefore(dragItem, placeholder);
        placeholder.remove();
      }
      clearStyles(dragItem);
      const finishedRow = drag;
      const suppressClick = (ce) => { ce.preventDefault(); ce.stopPropagation(); };
      finishedRow.addEventListener("click", suppressClick, true);
      setTimeout(() => finishedRow.removeEventListener("click", suppressClick, true), 350);
      drag.classList.remove("dragging");
      delete drag.dataset.dragging;
      drag.style.touchAction = "";
      placeholder?.remove();
      placeholder = null;
      const next = currentOrder();
      drag = null;
      stopAuto();
      Promise.resolve(onReorder(next)).catch((err) => {
        console.error(err);
        showToast("Impossibile salvare il percorso");
      });
      if (e?.cancelable) e.preventDefault();
    };
    const onWinUp = (e) => { if (e.pointerId === pointerId) finish(e); };
    const onWinCancel = (e) => { if (e.pointerId === pointerId) finish(e); };

    row.addEventListener("contextmenu", (e) => e.preventDefault());
    row.addEventListener("swipestart", () => { clearTimeout(timer); timer = null; detachWindowListeners(); });
    row.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (row.dataset.swiping === "1" || row.dataset.swipeDeleting === "1") return;
      startedOnHandle = !!e.target.closest("[data-drag-handle]");
      startX = e.clientX;
      startY = currentY = e.clientY;
      pointerId = e.pointerId;
      clearTimeout(timer);
      window.addEventListener("pointermove", onWinMove, { passive: false });
      window.addEventListener("pointerup", onWinUp, { passive: false });
      window.addEventListener("pointercancel", onWinCancel);
      timer = setTimeout(() => { timer = null; beginDrag(); }, startedOnHandle ? 180 : 400);
    });
  });
}

// Modale leggera di scelta colori (Hex + RGB), aperta da pagina storeDetail (1 solo livello)
function openStoreColorModal(s, previewText, onSaved) {
  const renderHexRows = (rows) => rows.map((row) => `<div class="cp-hex-row">${row.map((hex) => `<button type="button" class="cp-hex" data-cp-hex="${hex}" style="--hex-c:${hex}" aria-label="Colore ${hex}" title="${hex}"><span class="cp-hex-fill"></span></button>`).join("")}</div>`).join("");
  const hexToRgb = (hex) => {
    const h = normHex6(hex);
    if (!h) return null;
    const n = parseInt(h.slice(1), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  };
  const rgbToHex = (r, g, b) => {
    const cl = (v) => Math.max(0, Math.min(255, Math.round(Number(v) || 0)));
    return `#${[cl(r), cl(g), cl(b)].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
  };
  let draftBg = normHex6(s.bgColor);
  let draftText = normHex6(s.textColor);
  const initBg = draftBg;
  const initText = draftText;
  let activeTab = "bg";

  const body = `<div class="color-picker-modal">
    <div class="cp-preview-card">
      <span class="cp-preview-sample" id="cpPreviewSample">${esc(previewText)}</span>
      <span class="cp-preview-meta" id="cpPreviewMeta"></span>
    </div>
    <div class="cp-tabs" role="tablist">
      <button type="button" class="cp-tab active" role="tab" aria-selected="true" data-cp-tab="bg"><span class="cp-tab-dot" id="cpTabBgDot"></span><span>Sfondo</span></button>
      <button type="button" class="cp-tab" role="tab" aria-selected="false" data-cp-tab="text"><span class="cp-tab-dot" id="cpTabTextDot">A</span><span>Testo</span></button>
    </div>
    <button type="button" class="cp-default-btn" id="cpDefaultBtn"></button>
    <div class="cp-hex-palette" id="cpPalette">
      <div class="cp-hex-chromatic">${renderHexRows(HEX_CHROMATIC_ROWS)}</div>
      <div class="cp-hex-gray">${renderHexRows(HEX_GRAY_ROWS)}</div>
    </div>
    <div class="cp-custom-box">
      <div class="cp-custom-head">Colore personalizzato (RGB / Hex)</div>
      <div class="cp-inputs-row">
        <div class="cp-in-col"><label for="cpInR">R</label><input id="cpInR" type="number" inputmode="numeric" min="0" max="255"></div>
        <div class="cp-in-col"><label for="cpInG">G</label><input id="cpInG" type="number" inputmode="numeric" min="0" max="255"></div>
        <div class="cp-in-col"><label for="cpInB">B</label><input id="cpInB" type="number" inputmode="numeric" min="0" max="255"></div>
        <div class="cp-in-col is-hex"><label for="cpInHex">Hex</label><input id="cpInHex" type="text" maxlength="7" enterkeyhint="done" autocomplete="off" autocapitalize="characters"></div>
      </div>
    </div>
  </div>`;

  modal("Colori negozio", body, [
    { label: "Annulla", class: "btn-plain", action: () => closeModal(false) },
    {
      id: "cpApplyBtn",
      label: "Applica",
      class: "btn-primary",
      disabled: true,
      action: async () => {
        s.bgColor = draftBg;
        s.textColor = draftText;
        s.updatedAt = now();
        await putOne("stores", s);
        closeModal(false);
        onSaved?.();
      }
    }
  ], { sheet: true, blueHeader: true, stickyFooter: true, closeButton: true, backdropClose: false });

  const sampleEl = $("#cpPreviewSample"), metaEl = $("#cpPreviewMeta");
  const bgDot = $("#cpTabBgDot"), textDot = $("#cpTabTextDot");
  const defBtn = $("#cpDefaultBtn");
  const applyBtn = $("#cpApplyBtn");
  const inR = $("#cpInR"), inG = $("#cpInG"), inB = $("#cpInB"), inHex = $("#cpInHex");
  const curVal = () => activeTab === "bg" ? draftBg : draftText;
  const setCurVal = (hex) => { if (activeTab === "bg") draftBg = hex; else draftText = hex; };

  const renderColorUI = (skipInputs = false) => {
    const effText = draftText || autoTextColor(draftBg);
    if (sampleEl) {
      sampleEl.style.backgroundColor = draftBg || "transparent";
      sampleEl.style.color = effText;
      sampleEl.style.boxShadow = draftBg ? "inset 0 0 0 1px rgba(0,0,0,.12)" : "none";
    }
    if (metaEl) metaEl.textContent = (!draftBg && !draftText) ? "Predefinito" : (activeTab === "bg" ? (draftBg || "Nessun riempimento") : (draftText || "Automatico"));
    if (bgDot) { bgDot.classList.toggle("is-none", !draftBg); bgDot.style.backgroundColor = draftBg || "#ffffff"; }
    if (textDot) { textDot.style.backgroundColor = draftBg || "#f2f6f4"; textDot.style.color = effText; }
    document.querySelectorAll("[data-cp-tab]").forEach((t) => {
      const isAct = t.dataset.cpTab === activeTab;
      t.classList.toggle("active", isAct);
      t.setAttribute("aria-selected", String(isAct));
    });
    const activeHex = curVal();
    if (defBtn) {
      defBtn.classList.toggle("active", activeHex === null);
      defBtn.textContent = activeTab === "bg" ? "Nessun riempimento" : "Automatico";
    }
    document.querySelectorAll(".cp-hex").forEach((sw) => {
      sw.classList.toggle("active", activeHex !== null && sw.dataset.cpHex === activeHex);
    });
    const shownHex = activeHex || (activeTab === "bg" ? "#FFFFFF" : effText);
    if (!skipInputs) {
      const rgb = hexToRgb(shownHex) || { r: 23, g: 33, b: 30 };
      if (inR) inR.value = String(rgb.r);
      if (inG) inG.value = String(rgb.g);
      if (inB) inB.value = String(rgb.b);
      if (inHex) inHex.value = shownHex;
    }
    if (applyBtn) applyBtn.disabled = draftBg === initBg && draftText === initText;
  };

  document.querySelectorAll("[data-cp-tab]").forEach((t) => t.addEventListener("click", () => { activeTab = t.dataset.cpTab; renderColorUI(); }));
  defBtn?.addEventListener("click", () => { setCurVal(null); renderColorUI(); });
  document.querySelectorAll(".cp-hex").forEach((sw) => sw.addEventListener("click", () => { setCurVal(sw.dataset.cpHex); renderColorUI(); }));

  const onRgbInput = () => {
    const r = Number(inR.value), g = Number(inG.value), b = Number(inB.value);
    if (![r, g, b].every((n) => Number.isFinite(n) && n >= 0 && n <= 255)) return;
    const hex = rgbToHex(r, g, b);
    setCurVal(hex);
    if (inHex) inHex.value = hex;
    renderColorUI(true);
  };
  [inR, inG, inB].forEach((el) => {
    selectAllOnFocus(el);
    el.addEventListener("input", onRgbInput);
  });
  if (inHex) {
    selectAllOnFocus(inHex);
    inHex.addEventListener("input", () => {
      const parsed = normHex6(inHex.value);
      if (!parsed) return;
      setCurVal(parsed);
      const rgb = hexToRgb(parsed);
      if (rgb) { inR.value = String(rgb.r); inG.value = String(rgb.g); inB.value = String(rgb.b); }
      renderColorUI(true);
    });
    inHex.addEventListener("blur", () => {
      renderColorUI();
    });
    inHex.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.keyCode === 13) {
        e.preventDefault();
        const parsed = normHex6(inHex.value);
        if (parsed) setCurVal(parsed);
        renderColorUI();
        inHex.blur();
        releaseModalKeyboard();
      }
    });
  }
  renderColorUI();
}

export async function openCopyRoute(storeId, onDone) {
  const [allSs, routes] = await Promise.all([allStoresSorted(), getAll("storeCategoryRoutes")]);
  const ss = allSs.filter((s) => s.id !== storeId).map((x) => {
    const n = routes.filter((r) => r.storeId === x.id).length;
    const baseHtml = storeHasColors(x) ? storeChipHtml(x) : esc(x.name);
    return { ...x, labelHtml: `<span>${baseHtml} <span class="muted small">(${n} ${n === 1 ? "reparto" : "reparti"})</span></span>` };
  });
  if (!ss.length) {
    showToast("Non ci sono altri negozi da cui copiare.");
    return;
  }
  modal(
    "Copia percorso reparti",
    `<div class="field"><p class="muted small" style="margin:0 0 10px">Dal negozio selezionato verranno copiati sia tutti i reparti sia il loro ordinamento.</p>${customDropdown("copyRouteStore", ss[0]?.id, ss, false, true)}</div>`,
    [
      { label: "Annulla", class: "btn-plain", action: () => closeModal(false) },
      {
        label: "Copia percorso",
        class: "btn-primary",
        action: async () => {
          const source = $("#copyRouteStore").value;
          const allRoutes = await getAll("storeCategoryRoutes");
          const chosen = allRoutes.filter((r) => r.storeId === source).sort((a, b) => a.position - b.position);
          if (allRoutes.some((r) => r.storeId === storeId)) {
            const yes = await confirmDialog("Sostituisci percorso", "La configurazione attuale verr\xE0 sostituita. Continuare?", "Continua", { overlay: true, cancelFirst: true, confirmClass: "btn-primary", blueHeader: true });
            if (!yes) return;
          }
          const prevRoutes = allRoutes.filter((r) => r.storeId === storeId).map((r) => ({ ...r }));
          const tx = state.db.transaction("storeCategoryRoutes", "readwrite"), os = tx.objectStore("storeCategoryRoutes");
          for (const r of allRoutes) if (r.storeId === storeId) os.delete(r.id);
          chosen.forEach((r, i) => os.put({ id: uuid(), storeId, categoryId: r.categoryId, position: i + 1, needsPositioning: false }));
          await txDone(tx);
          closeModal(false);
          await onDone?.();
          showUndoToast("Percorso copiato", async () => {
            const curRoutes = await getAll("storeCategoryRoutes");
            const undoTx = state.db.transaction("storeCategoryRoutes", "readwrite"), undoOs = undoTx.objectStore("storeCategoryRoutes");
            for (const r of curRoutes) if (r.storeId === storeId) undoOs.delete(r.id);
            for (const r of prevRoutes) undoOs.put(r);
            await txDone(undoTx);
            await onDone?.();
          });
        }
      }
    ],
    { alignTop: true, allowOverflow: true, blueHeader: true, closeButton: true, backdropClose: false }
  );
  wireCustomDropdown("copyRouteStore");
}

// Vista a piena pagina: Configurazione negozio e percorso reparti
export async function renderStoreDetail(storeId) {
  const s = await getOne("stores", storeId);
  if (!s) {
    goBack("catalog");
    return;
  }
  updateHeader(s.name, "Configurazione negozio");

  let cats = await allCategoriesSorted();
  let routes = (await getAll("storeCategoryRoutes")).filter((r) => r.storeId === storeId).sort((a, b) => a.position - b.position);
  let order = routes.map((r) => r.categoryId).filter((id, i, a) => cats.some((c) => c.id === id) && a.indexOf(id) === i);
  const stg = await settings();
  const isDefault = stg.defaultStoreId === storeId;

  const persist = async () => {
    cats = await allCategoriesSorted();
    order = order.filter((id, i, a) => cats.some((c) => c.id === id) && a.indexOf(id) === i);
    const existing = await getAll("storeCategoryRoutes");
    const tx = state.db.transaction("storeCategoryRoutes", "readwrite"), os = tx.objectStore("storeCategoryRoutes");
    for (const r of existing) if (r.storeId === storeId) os.delete(r.id);
    order.forEach((id, i) => os.put({ id: uuid(), storeId, categoryId: id, position: i + 1, needsPositioning: false }));
    await txDone(tx);
  };

  $("#appMain").innerHTML = `
    <div class="subpage-layout">
      <section class="card form-card blue-card">
        <div class="field">
          <div class="label-row">
            <label for="storeNameInput">Nome <span class="label-hint">(max 20)</span></label>
            <button type="button" class="btn btn-small btn-icon-label btn-rainbow" id="storeColorBtn" aria-label="Colori negozio">${ICONS.palette}<span>Colori</span></button>
          </div>
          <input id="storeNameInput" class="store-name-full-input" type="text" maxlength="20" enterkeyhint="done" value="${esc(s.name)}" autocomplete="off" autocapitalize="characters">
        </div>
        <label class="switch-row">
          <div>
            <strong>Negozio predefinito</strong>
            <div class="muted small">Attivato automaticamente per i nuovi articoli</div>
          </div>
          <input type="checkbox" class="toggle-switch" id="storeDefaultToggle"${isDefault ? " checked" : ""}>
        </label>
      </section>

      <div id="manageCategoryContent"></div>
    </div>
  `;

  const nameIn = $("#storeNameInput");
  forceUppercaseInput(nameIn);
  selectAllOnFocus(nameIn);
  nameIn.dataset.undoInitial = s.name;

  const syncNamePreview = () => {
    const hasColors = storeHasColors(s);
    if (s.bgColor) {
      nameIn.style.backgroundColor = s.bgColor;
      nameIn.style.color = s.textColor || autoTextColor(s.bgColor);
      nameIn.style.borderColor = "transparent";
      nameIn.style.fontWeight = "700";
    } else if (hasColors) {
      nameIn.style.backgroundColor = "";
      nameIn.style.color = s.textColor || "#000000";
      nameIn.style.borderColor = "";
      nameIn.style.fontWeight = "700";
    } else {
      nameIn.style.backgroundColor = "";
      nameIn.style.color = "";
      nameIn.style.borderColor = "";
      nameIn.style.fontWeight = "";
    }
  };
  syncNamePreview();

  const saveStoreName = async () => {
    const name = nameIn.value.trim().toLocaleUpperCase("it");
    nameIn.value = name;
    if (name === s.name) return;
    const err = !name
      ? "Inserisci il nome del negozio."
      : name.length > 20
        ? "Massimo 20 caratteri."
        : (await getAll("stores")).some((x) => x.id !== storeId && x.nameNormalized === norm(name))
          ? "Esiste gi\xE0 un negozio con questo nome."
          : "";
    if (err) {
      showToast(err);
      nameIn.value = s.name;
      resetGlobalInputUndoBaseline(nameIn, s.name);
      return;
    }
    s.name = name;
    s.nameNormalized = norm(name);
    s.updatedAt = now();
    await putOne("stores", s);
    resetGlobalInputUndoBaseline(nameIn, s.name);
    updateHeader(s.name, "Configurazione negozio");
    showToast("Nome aggiornato");
  };

  nameIn.addEventListener("blur", saveStoreName);
  nameIn.addEventListener("keydown", async (e) => {
    if (e.key === "Enter" || e.keyCode === 13) { e.preventDefault(); await saveStoreName(); nameIn.blur(); }
    else if (e.key === "Escape") { e.preventDefault(); nameIn.value = s.name; resetGlobalInputUndoBaseline(nameIn, s.name); nameIn.blur(); }
  });

  $("#storeColorBtn")?.addEventListener("click", (e) => {
    e.currentTarget?.blur?.();
    openStoreColorModal(s, nameIn.value.trim() || s.name, () => syncNamePreview());
  });

  $("#storeDefaultToggle")?.addEventListener("change", async (e) => {
    await setDefaultStore(e.target.checked ? storeId : null);
  });

  let routeSelectMode = false;
  const selectedRouteIds = new Set();
  const routeMoveIds = new Set();
  let routeMovePhase = "single"; // "single" | "multi" | "pickTarget"
  let routeMoveJumpOpen = false;
  let routeMoveFlashIds = new Set();
  let routeMoveFlashTimer = null;

  const isRouteMoveMode = () => routeMoveIds.size > 0;

  const clearRouteMoveState = () => {
    routeMoveIds.clear();
    routeMovePhase = "single";
    routeMoveJumpOpen = false;
    if (state.activeBulkSelectCancel === exitRouteMoveMode) state.activeBulkSelectCancel = null;
  };

  const exitRouteMoveMode = (opts = {}) => {
    if (!isRouteMoveMode()) return false;
    clearRouteMoveState();
    paintRoute(opts);
    return true;
  };

  const exitRouteSelectMode = (opts = {}) => {
    if (!routeSelectMode) return false;
    routeSelectMode = false;
    selectedRouteIds.clear();
    if (state.activeBulkSelectCancel === exitRouteSelectMode) state.activeBulkSelectCancel = null;
    paintRoute(opts);
    return true;
  };

  const triggerMovedFlash = (ids) => {
    clearTimeout(routeMoveFlashTimer);
    routeMoveFlashIds = new Set(ids || []);
    routeMoveFlashTimer = setTimeout(() => {
      routeMoveFlashIds.clear();
      document.querySelectorAll("#usedCategoryList .is-route-moved-flash").forEach((el) => el.classList.remove("is-route-moved-flash"));
    }, 1250);
  };

  const executeRouteMove = async ({ targetId = null, targetPos = null, scrollToMoved = false } = {}) => {
    const movingIds = order.filter((id) => routeMoveIds.has(id));
    if (!movingIds.length) return;
    const remaining = order.filter((id) => !routeMoveIds.has(id));
    if (!remaining.length) {
      clearRouteMoveState();
      paintRoute();
      return;
    }

    let insertIdx = 0;
    if (targetId) {
      const targetIdx = order.indexOf(targetId);
      if (targetIdx < 0) return;
      const selBefore = order.slice(0, targetIdx).filter((id) => routeMoveIds.has(id)).length;
      const targetIdxInRem = targetIdx - selBefore;
      const allBefore = selBefore === movingIds.length;
      insertIdx = allBefore ? targetIdxInRem + 1 : targetIdxInRem;
    } else if (Number.isFinite(targetPos)) {
      const clamped = Math.max(1, Math.min(order.length, Math.round(targetPos)));
      insertIdx = Math.min(remaining.length, Math.max(0, clamped - 1));
    } else {
      return;
    }

    const nextOrder = [
      ...remaining.slice(0, insertIdx),
      ...movingIds,
      ...remaining.slice(insertIdx)
    ];

    const unchanged = nextOrder.length === order.length && nextOrder.every((id, i) => id === order[i]);
    const prev = [...order];
    clearRouteMoveState();
    if (unchanged) {
      paintRoute({ anchorId: movingIds[0] });
      showToast("Posizione invariata");
      return;
    }

    order = nextOrder;
    await persist();
    triggerMovedFlash(movingIds);
    paintRoute(scrollToMoved ? { scrollToId: movingIds[0] } : { anchorId: movingIds[0] });

    const startPos = insertIdx + 1;
    const endPos = insertIdx + movingIds.length;
    const msg = movingIds.length === 1
      ? `Reparto spostato alla pos. ${startPos}`
      : `${movingIds.length} reparti spostati (pos. ${startPos}\u2013${endPos})`;
    showUndoToast(msg, async () => {
      clearRouteMoveState();
      order = prev;
      await persist();
      triggerMovedFlash(movingIds);
      paintRoute({ scrollToId: movingIds[0] });
    });
  };

  const paintRoute = (opts = {}) => {
    const selected = new Set(order);
    const used = order.map((id) => cats.find((c) => c.id === id)).filter(Boolean);
    const other = cats.filter((c) => !selected.has(c.id));
    if (routeSelectMode) {
      if (!used.length) {
        routeSelectMode = false;
        selectedRouteIds.clear();
        if (state.activeBulkSelectCancel === exitRouteSelectMode) state.activeBulkSelectCancel = null;
      } else {
        const visSet = new Set(used.map((c) => c.id));
        for (const id of [...selectedRouteIds]) {
          if (!visSet.has(id)) selectedRouteIds.delete(id);
        }
      }
    }
    if (isRouteMoveMode()) {
      if (used.length < 2) {
        clearRouteMoveState();
      } else {
        const visSet = new Set(used.map((c) => c.id));
        for (const id of [...routeMoveIds]) {
          if (!visSet.has(id)) routeMoveIds.delete(id);
        }
        if (!routeMoveIds.size) clearRouteMoveState();
      }
    }

    const content = $("#manageCategoryContent");
    if (!content) return;

    const prevScroll = getAppScrollTop();
    let prevAnchorTop = null;
    if (opts.anchorId) {
      const prevAnchorEl = content.querySelector(`#usedCategoryList [data-route="${CSS.escape(opts.anchorId)}"]`);
      if (prevAnchorEl) prevAnchorTop = prevAnchorEl.getBoundingClientRect().top;
    }

    const moveActive = !routeSelectMode && isRouteMoveMode();
    const moveCount = routeMoveIds.size;
    const allMoveSelected = moveActive && moveCount >= used.length;

    let moveRangeInfo = null;
    if (moveActive && routeMovePhase === "multi" && moveCount >= 2) {
      const selIndices = [];
      used.forEach((c, i) => { if (routeMoveIds.has(c.id)) selIndices.push(i); });
      if (selIndices.length >= 2) {
        const minIdx = selIndices[0];
        const maxIdx = selIndices[selIndices.length - 1];
        const spanLen = maxIdx - minIdx + 1;
        const missing = spanLen - selIndices.length;
        if (missing > 0) moveRangeInfo = { minIdx, maxIdx, missing };
      }
    }

    let subtitleText = "Tocca o trascina i reparti per ordinarli, o copia l'intera configurazione da altro negozio";
    if (routeSelectMode) {
      subtitleText = "Seleziona i reparti da rimuovere dal percorso";
    } else if (moveActive) {
      if (routeMovePhase === "single") subtitleText = "Tocca la posizione di destinazione o usa + Altri per una selezione multipla";
      else if (routeMovePhase === "multi") subtitleText = "Tocca i reparti da spostare insieme, poi scegli la posizione";
      else subtitleText = "Tocca il reparto di destinazione oppure usa Pos. #";
    }

    let moveBarHtml = "";
    if (moveActive) {
      const countLbl = moveCount === 1 ? "1 reparto" : `${moveCount} reparti`;
      let statusHtml = "";
      let actionsHtml = "";
      if (routeMovePhase === "single") {
        statusHtml = `<strong>1 reparto</strong> \u00B7 Tocca destinazione`;
        actionsHtml = `
          <div class="route-move-actions">
            <button type="button" class="btn btn-plain bulk-sel-btn" id="routeMoveMultiBtn">+ Altri</button>
            <button type="button" class="btn btn-plain bulk-sel-btn${routeMoveJumpOpen ? " is-active" : ""}" id="routeMoveJumpToggleBtn">Pos. #</button>
            <button type="button" class="btn btn-plain bulk-sel-btn" id="routeMoveCancelBtn">Annulla</button>
          </div>
        `;
      } else if (routeMovePhase === "multi") {
        statusHtml = `<strong>${countLbl}</strong> ${moveCount === 1 ? "selezionato" : "selezionati"}`;
        actionsHtml = `
          ${moveRangeInfo ? `<button type="button" class="btn btn-secondary bulk-sel-btn route-move-range-btn" id="routeMoveRangeBtn">Seleziona intervallo ${moveRangeInfo.minIdx + 1}\u2013${moveRangeInfo.maxIdx + 1} (+${moveRangeInfo.missing})</button>` : ""}
          <div class="route-move-actions is-two">
            <button type="button" class="btn btn-plain bulk-sel-btn${routeMoveJumpOpen ? " is-active" : ""}" id="routeMoveJumpToggleBtn"${allMoveSelected ? " disabled" : ""}>Pos. #</button>
            <button type="button" class="btn btn-primary bulk-sel-btn" id="routeMovePickTargetBtn"${allMoveSelected ? " disabled" : ""}>Scegli pos.</button>
          </div>
        `;
      } else {
        statusHtml = `<strong>Sposta ${countLbl}</strong> \u00B7 Tocca destinazione`;
        actionsHtml = `
          <div class="route-move-actions">
            <button type="button" class="btn btn-plain bulk-sel-btn" id="routeMoveBackMultiBtn">Modifica</button>
            <button type="button" class="btn btn-plain bulk-sel-btn${routeMoveJumpOpen ? " is-active" : ""}" id="routeMoveJumpToggleBtn"${allMoveSelected ? " disabled" : ""}>Pos. #</button>
            <button type="button" class="btn btn-plain bulk-sel-btn" id="routeMoveCancelBtn">Annulla</button>
          </div>
        `;
      }
      const jumpHtml = routeMoveJumpOpen ? `
        <div class="route-move-jump-row">
          <label for="routeMovePosInput">Vai a pos.</label>
          <input id="routeMovePosInput" class="route-move-jump-input tnum" type="number" inputmode="numeric" min="1" max="${used.length}" placeholder="1\u2013${used.length}" autocomplete="off">
          <button type="button" class="btn btn-primary bulk-sel-btn" id="routeMoveJumpGoBtn">Sposta</button>
        </div>
      ` : "";
      moveBarHtml = `
        <div class="route-move-bar" id="routeMoveBar" role="region" aria-label="Sposta reparti nel percorso">
          <div class="route-move-bar-top">
            <div class="route-move-status">${statusHtml}</div>
            <button type="button" class="rec-sel-close" id="routeMoveCloseBtn" aria-label="Chiudi modalit\xE0 spostamento" title="Chiudi">${SVG_X}</button>
          </div>
          ${actionsHtml}
          ${jumpHtml}
        </div>
      `;
    }

    content.innerHTML = `
      <section class="card form-card blue-card">
        <div class="section-head route-section-head">
          <h2 class="section-title">Percorso di spesa <span class="muted tnum">(${used.length})</span></h2>
          <div class="row-actions-inline">
            <button type="button" class="icon-btn-subtle" id="copyRouteBtn" aria-label="Copia percorso da altro negozio" title="Copia percorso">${ICONS.copy}</button>
            <button type="button" class="icon-btn-subtle${used.length ? "" : " dim"}${routeSelectMode ? " is-bulk-active" : ""}" id="removeAllStoreCategories" ${used.length ? "" : "disabled"} aria-label="Seleziona reparti da rimuovere dal percorso" title="Rimuovi reparti">${TRASH_OFFICE}</button>
          </div>
        </div>
        <p class="muted small route-section-sub">${subtitleText}</p>
        ${routeSelectMode ? `<div id="routeBulkBarHost">${bulkSelectBarHtml({ idPrefix: "routeBulk", deleteLabel: "Rimuovi" })}</div>` : ""}
        ${moveBarHtml}
        <div class="route-list" id="usedCategoryList">
          ${used.length ? used.map((c, idx) => {
            const isFlashed = routeMoveFlashIds.has(c.id);
            if (routeSelectMode) {
              const isSel = selectedRouteIds.has(c.id);
              return `
                <div class="route-row is-bulk-select-mode${isSel ? " is-bulk-selected" : ""}" data-route="${c.id}">
                  <span class="bulk-check-hit bulk-check-hit-route"><input type="checkbox" class="cb-3d" tabindex="-1"${isSel ? " checked" : ""}></span>
                  <span class="route-pos-badge tnum">${idx + 1}</span>
                  <span class="route-name">${esc(c.name)}</span>
                </div>
              `;
            }
            if (moveActive) {
              const isSel = routeMoveIds.has(c.id);
              if (routeMovePhase === "multi") {
                return `
                  <div class="route-row is-move-mode${isSel ? " is-move-selected" : ""}" data-route="${c.id}">
                    <span class="bulk-check-hit bulk-check-hit-route"><input type="checkbox" class="cb-3d" tabindex="-1"${isSel ? " checked" : ""}></span>
                    <span class="route-pos-badge tnum">${idx + 1}</span>
                    <span class="route-name">${esc(c.name)}</span>
                  </div>
                `;
              }
              return `
                <div class="route-row is-move-mode${isSel ? " is-move-selected" : " is-move-target"}" data-route="${c.id}">
                  <span class="route-pos-badge tnum">${idx + 1}</span>
                  <span class="route-name">${esc(c.name)}</span>
                  ${isSel ? `<span class="route-move-tag">Sposta</span>` : `<span class="route-target-hint">Qui</span>`}
                </div>
              `;
            }
            return swipeWrap(`
              <div class="route-row${used.length > 1 ? " is-tap-reorderable" : ""}${isFlashed ? " is-route-moved-flash" : ""}" data-route="${c.id}">
                <span class="route-grip" data-drag-handle aria-hidden="true">${ICONS.grip}</span>
                <span class="route-pos-badge tnum">${idx + 1}</span>
                <span class="route-name">${esc(c.name)}</span>
              </div>
            `, "swipe-route", { deleteLabel: "Rimuovi" });
          }).join("") : `<div class="empty-inline">Aggiungi i reparti qui sotto per costruire il percorso di spesa.</div>`}
        </div>
      </section>

      <section class="card form-card blue-card">
        <div class="section-head">
          <h2 class="section-title">Reparti disponibili <span class="muted tnum">(${other.length})</span></h2>
          ${other.length ? `<button type="button" class="btn-link" id="addAllStoreCategories">Aggiungi tutti</button>` : ""}
        </div>
        <div class="route-list" id="unusedCategoryList">
          ${other.length ? other.map((c) => `
            <div class="route-row route-row-unselected">
              <span class="route-name">${esc(c.name)}</span>
              <button type="button" class="circle-add" data-add-store-cat="${c.id}" aria-label="Aggiungi ${esc(c.name)}">${ICONS.plus}</button>
            </div>
          `).join("") : `<div class="empty-inline">Tutti i reparti del catalogo sono gi\xE0 nel percorso.</div>`}
        </div>
        <button type="button" class="btn btn-secondary btn-block" id="newStoreCategoryBtn" style="margin-top:12px">${ICONS.plus}<span>Crea nuovo reparto</span></button>
      </section>
    `;

    if (opts.scrollToId) {
      const targetRow = content.querySelector(`#usedCategoryList [data-route="${CSS.escape(opts.scrollToId)}"]`);
      if (targetRow) {
        requestAnimationFrame(() => targetRow.scrollIntoView({ behavior: "smooth", block: "center" }));
      }
    } else if (prevAnchorTop !== null && opts.anchorId) {
      const nextAnchorEl = content.querySelector(`#usedCategoryList [data-route="${CSS.escape(opts.anchorId)}"]`);
      if (nextAnchorEl) {
        const delta = nextAnchorEl.getBoundingClientRect().top - prevAnchorTop;
        setAppScrollTop(prevScroll + delta, "auto");
      } else {
        setAppScrollTop(prevScroll, "auto");
      }
    } else if (prevScroll > 0 && opts.preserveScroll) {
      setAppScrollTop(prevScroll, "auto");
    }

    const routeBar = $("#routeBulkBar");
    if (routeBar) routeBar.classList.add("bulk-select-bar-in-card");

    const syncRouteBulkUI = () => {
      if (!routeSelectMode) return;
      syncBulkSelectBarUI({
        idPrefix: "routeBulk",
        selectedCount: selectedRouteIds.size,
        totalCount: used.length,
        deleteLabel: "Rimuovi"
      });
    };

    $("#copyRouteBtn")?.addEventListener("click", () => {
      if (routeSelectMode) exitRouteSelectMode();
      if (isRouteMoveMode()) exitRouteMoveMode();
      openCopyRoute(storeId, async () => {
        const latest = (await getAll("storeCategoryRoutes")).filter((r) => r.storeId === storeId).sort((a, b) => a.position - b.position);
        order = latest.map((r) => r.categoryId).filter((id, i, a) => cats.some((c) => c.id === id) && a.indexOf(id) === i);
        paintRoute();
      });
    });

    $("#removeAllStoreCategories")?.addEventListener("click", () => {
      if (!used.length) return;
      if (isRouteMoveMode()) clearRouteMoveState();
      if (routeSelectMode) {
        exitRouteSelectMode();
      } else {
        routeSelectMode = true;
        selectedRouteIds.clear();
        state.activeBulkSelectCancel = exitRouteSelectMode;
        paintRoute();
      }
    });

    if (routeSelectMode) {
      syncRouteBulkUI();
      $("#routeBulkAllCb")?.addEventListener("change", (e) => {
        const checked = Boolean(e.target.checked);
        selectedRouteIds.clear();
        if (checked) {
          for (const c of used) selectedRouteIds.add(c.id);
        }
        content.querySelectorAll("#usedCategoryList [data-route]").forEach((row) => {
          const isSel = selectedRouteIds.has(row.dataset.route);
          row.classList.toggle("is-bulk-selected", isSel);
          const cb = row.querySelector(".bulk-check-hit input");
          if (cb) cb.checked = isSel;
        });
        syncRouteBulkUI();
      });
      $("#routeBulkCloseBtn")?.addEventListener("click", () => exitRouteSelectMode());
      $("#routeBulkCancelBtn")?.addEventListener("click", () => exitRouteSelectMode());
      $("#routeBulkConfirmBtn")?.addEventListener("click", async () => {
        const targets = used.filter((c) => selectedRouteIds.has(c.id));
        if (!targets.length) return;
        const isAll = targets.length === used.length;
        const dlgTitle = isAll
          ? "Svuota percorso"
          : (targets.length === 1 ? "Rimuovi reparto dal percorso" : `Rimuovi ${targets.length} reparti dal percorso`);
        const dlgMsg = isAll
          ? `Rimuovere tutti i reparti dal percorso di \u201C${esc(s.name)}\u201D?<br>I reparti resteranno nel catalogo.`
          : (targets.length === 1
            ? `Rimuovere \u201C${esc(targets[0].name)}\u201D dal percorso di \u201C${esc(s.name)}\u201D?<br>Il reparto rester\xE0 nel catalogo.`
            : `Rimuovere i <strong>${targets.length}</strong> reparti selezionati dal percorso di \u201C${esc(s.name)}\u201D?<br>I reparti resteranno nel catalogo.`);
        const yes = await confirmDialog(dlgTitle, dlgMsg, isAll ? "Rimuovi tutti" : "Rimuovi", { cancelFirst: true });
        if (!yes) return;
        const prev = [...order];
        const delSet = new Set(targets.map((c) => c.id));
        routeSelectMode = false;
        selectedRouteIds.clear();
        if (state.activeBulkSelectCancel === exitRouteSelectMode) state.activeBulkSelectCancel = null;
        order = order.filter((id) => !delSet.has(id));
        await persist();
        paintRoute();
        showUndoToast(
          isAll ? "Percorso svuotato" : (targets.length === 1 ? "Reparto rimosso dal percorso" : "Reparti rimossi dal percorso"),
          async () => {
            order = prev;
            await persist();
            paintRoute();
          }
        );
      });
      content.querySelectorAll("#usedCategoryList [data-route]").forEach((row) => {
        row.addEventListener("click", () => {
          const rid = row.dataset.route;
          if (selectedRouteIds.has(rid)) selectedRouteIds.delete(rid);
          else selectedRouteIds.add(rid);
          const isSel = selectedRouteIds.has(rid);
          row.classList.toggle("is-bulk-selected", isSel);
          const cb = row.querySelector(".bulk-check-hit input");
          if (cb) cb.checked = isSel;
          syncRouteBulkUI();
        });
      });
    } else if (moveActive) {
      $("#routeMoveCloseBtn")?.addEventListener("click", () => exitRouteMoveMode({ preserveScroll: true }));
      $("#routeMoveCancelBtn")?.addEventListener("click", () => exitRouteMoveMode({ preserveScroll: true }));
      $("#routeMoveMultiBtn")?.addEventListener("click", () => {
        routeMovePhase = "multi";
        paintRoute({ preserveScroll: true });
      });
      $("#routeMoveBackMultiBtn")?.addEventListener("click", () => {
        routeMovePhase = "multi";
        paintRoute({ preserveScroll: true });
      });
      $("#routeMovePickTargetBtn")?.addEventListener("click", () => {
        if (allMoveSelected) return;
        routeMovePhase = "pickTarget";
        routeMoveJumpOpen = false;
        paintRoute({ preserveScroll: true });
      });
      $("#routeMoveRangeBtn")?.addEventListener("click", () => {
        if (!moveRangeInfo) return;
        for (let i = moveRangeInfo.minIdx; i <= moveRangeInfo.maxIdx; i++) {
          if (used[i]) routeMoveIds.add(used[i].id);
        }
        paintRoute({ preserveScroll: true });
      });
      $("#routeMoveJumpToggleBtn")?.addEventListener("click", () => {
        if (allMoveSelected) return;
        routeMoveJumpOpen = !routeMoveJumpOpen;
        paintRoute({ preserveScroll: true });
        if (routeMoveJumpOpen) {
          const inp = $("#routeMovePosInput");
          if (inp) {
            selectAllOnFocus(inp);
            setTimeout(() => inp.focus(), 30);
          }
        }
      });

      const posInp = $("#routeMovePosInput");
      const submitJump = async () => {
        if (!posInp) return;
        const val = parseInt(String(posInp.value || "").trim(), 10);
        if (!Number.isInteger(val) || val < 1 || val > used.length) {
          showToast(`Inserisci un numero tra 1 e ${used.length}`);
          posInp.focus();
          return;
        }
        await executeRouteMove({ targetPos: val, scrollToMoved: true });
      };
      if (posInp) {
        selectAllOnFocus(posInp);
        posInp.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.keyCode === 13) { e.preventDefault(); submitJump(); }
          else if (e.key === "Escape") { e.preventDefault(); routeMoveJumpOpen = false; paintRoute({ preserveScroll: true }); }
        });
      }
      $("#routeMoveJumpGoBtn")?.addEventListener("click", () => submitJump());

      content.querySelectorAll("#usedCategoryList [data-route]").forEach((row) => {
        row.addEventListener("click", async () => {
          const rid = row.dataset.route;
          if (routeMovePhase === "multi") {
            if (routeMoveIds.has(rid)) routeMoveIds.delete(rid);
            else routeMoveIds.add(rid);
            if (!routeMoveIds.size) {
              clearRouteMoveState();
            }
            paintRoute({ anchorId: rid });
            return;
          }
          if (routeMoveIds.has(rid)) {
            if (routeMoveIds.size === 1) {
              exitRouteMoveMode({ anchorId: rid });
            } else {
              showToast("Tocca un altro reparto di destinazione");
            }
            return;
          }
          await executeRouteMove({ targetId: rid });
        });
      });
    }

    $("#addAllStoreCategories")?.addEventListener("click", async () => {
      if (isRouteMoveMode()) clearRouteMoveState();
      for (const c of other) if (!order.includes(c.id)) order.push(c.id);
      await persist();
      paintRoute();
      showToast("Tutti i reparti aggiunti");
    });

    $("#newStoreCategoryBtn")?.addEventListener("click", () => {
      if (isRouteMoveMode()) clearRouteMoveState();
      openNewCategoryWindow(async (createdCat) => {
        cats = await allCategoriesSorted();
        if (createdCat && !order.includes(createdCat.id)) {
          order.push(createdCat.id);
          await persist();
        }
        paintRoute();
      });
    });

    content.querySelectorAll("[data-add-store-cat]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (isRouteMoveMode()) clearRouteMoveState();
        const id = btn.dataset.addStoreCat;
        if (!order.includes(id)) order.push(id);
        await persist();
        paintRoute({ preserveScroll: true });
      });
    });

    const usedList = $("#usedCategoryList");
    if (usedList && !routeSelectMode && !moveActive) {
      if (used.length > 1) {
        usedList.querySelectorAll("[data-route]").forEach((row) => {
          row.addEventListener("click", () => {
            if (row.dataset.swiping === "1" || row.dataset.dragging === "1" || row.dataset.swipeDeleting === "1") return;
            const rid = row.dataset.route;
            if (!rid) return;
            routeMoveIds.clear();
            routeMoveIds.add(rid);
            routeMovePhase = "single";
            routeMoveJumpOpen = false;
            state.activeBulkSelectCancel = exitRouteMoveMode;
            paintRoute({ anchorId: rid });
          });
        });
      }
      bindSwipeDelete(usedList, "[data-route]", async (row) => {
        const id = row.dataset.route;
        const prev = [...order];
        order = order.filter((x) => x !== id);
        await persist();
        paintRoute({ preserveScroll: true });
        showUndoToast("Reparto rimosso dal percorso", async () => {
          order = prev;
          await persist();
          paintRoute({ preserveScroll: true });
        });
      }, { allowDragHandleSwipe: true });
      bindCategoryDrag(usedList, async (next) => {
        order = next.filter((id) => cats.some((c) => c.id === id));
        await persist();
        paintRoute({ preserveScroll: true });
      });
    }
  };

  paintRoute();
}

export async function openStoreDetail(storeId) {
  await renderStoreDetail(storeId);
}
