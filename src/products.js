// Gestione articoli (catalogo) e scheda anagrafica completa a piena pagina (v. 1.95)
import { state } from "./state.js";
import { ICONS, PROD_BRAND_MAX, PROD_CONFEZIONE_UNITS, PROD_NAME_MAX, PROD_SFUSO_UNITS, SVG_FILTER_CLEAR, TRASH_OFFICE } from "./data.js";
import { $, bindNumericValidation, buildArchivedPromoByStore, buildPriceLookup, composeProductDescription, computeListItemPricing, displayUnit, esc, eurosFromInput, extractProductFields, filterBySearch, fitSingleLineTitles, fitStoreChipLabels, fmtQtyUnit, formatCompactTabCount, formatPackQtyValue, formatProductNetParts, formatTitleWithNetHtml, isConfezionePackaging, isLengthPackUnit, isPiecePackUnit, isVolumePackUnit, money, moneyPerUnit, norm, now, packQtyPlaceholderFor, packQtyValid, parsePackPieces, parseQty, productAutocompleteCandidates, productDisplayParts, productInStore, productSearchText, qtyValid, quantityStepValue, resolveArchivedPromoMinor, salesUnitForPackaging, storeChipHtml, storeHasColors, storesDescFor, uuid } from "./calculations.js";
import { activeItems, allCategoriesSorted, allProductsSorted, allStoresSorted, getAll, getOne, putOne, settings, txDone } from "./storage.js";
import { alertDiscountPriceInvalid, attachSearchAutocomplete, attachSearchClear, bindSwipeDelete, bulkSelectBarHtml, closeModal, confirmDialog, customDropdown, forceUppercaseInput, goBack, modal, releaseModalKeyboard, resetGlobalInputUndoBaseline, selectAllOnFocus, setDropdownValue, setPage, showToast, showUndoToast, singleFilterHtml, swipeWrap, syncBulkSelectBarUI, updateHeader, updateSingleFilterUI, wireCustomDropdown, wireSingleFilter } from "./ui.js";
import { createCategoryRecord } from "./categories.js";
import { countArchivedReceiptsForProduct, deleteStaleTombstonesInTx, findOrphanProductMatch, prepareFrozenReceiptsForProductDelete, promptArchiveRelink, unifyOrphanProductIdsInTx } from "./archive.js";
import { actuallyAddItem, openNewListItemEditor } from "./shoppingList.js";
import { renderCatalog } from "./catalog.js";
import { render } from "./router.js";

export async function renderProducts() {
  if (state.page === "catalog" && state.catalogTab === "products") {
    await renderCatalog();
  } else {
    state.catalogTab = "products";
    setPage("catalog", { clearStack: true });
  }
}

export async function renderProductsSection(host, preloaded = null, isStillActive = () => true) {
  const [products, cats, storesList, assoc, prices, stg, archivedReceipts] = await Promise.all([
    preloaded ? Promise.resolve(preloaded.products) : allProductsSorted(),
    preloaded ? Promise.resolve(preloaded.cats) : allCategoriesSorted(),
    preloaded ? Promise.resolve(preloaded.storesList) : allStoresSorted(),
    preloaded?.productStores ? Promise.resolve(preloaded.productStores) : getAll("productStores"),
    getAll("productPrices"),
    settings(),
    getAll("archivedReceipts")
  ]);

  if (!isStillActive() || !host.isConnected) return;

  const cMap = Object.fromEntries(cats.map((c) => [c.id, c]));
  const priceLookup = buildPriceLookup(prices);
  const storeSetByProduct = new Map();
  for (const a of assoc) {
    let set = storeSetByProduct.get(a.productId);
    if (!set) { set = new Set(); storeSetByProduct.set(a.productId, set); }
    set.add(a.storeId);
  }

  // Mappa prezzo scontato dalla spesa archiviata più recente per coppia (prodotto, negozio)
  const sortedReceipts = [...archivedReceipts].sort((a, b) => {
    const da = String(a.purchaseDate || (a.archivedAt || "").slice(0, 10));
    const db = String(b.purchaseDate || (b.archivedAt || "").slice(0, 10));
    if (da !== db) return db.localeCompare(da);
    return String(b.archivedAt || "").localeCompare(String(a.archivedAt || ""));
  });
  const latestPromoByStoreProduct = new Map();
  for (const r of sortedReceipts) {
    if (!r.storeId) continue;
    for (const it of (r.items || [])) {
      if (!it.productId) continue;
      const key = `${it.productId}|${r.storeId}`;
      if (latestPromoByStoreProduct.has(key)) continue;
      const hasPromo = Boolean(
        it.isPromo &&
        !it.priceMissing &&
        it.effectiveUnitPriceMinor !== null &&
        it.effectiveUnitPriceMinor !== undefined &&
        Number.isFinite(Number(it.effectiveUnitPriceMinor))
      );
      latestPromoByStoreProduct.set(key, hasPromo ? Number(it.effectiveUnitPriceMinor) : null);
    }
  }

  if (state.productsView.store !== "all" && state.productsView.store !== "__none__" && !storesList.some((s) => s.id === state.productsView.store)) {
    state.productsView.store = "all";
  }
  if (state.productsView.cat !== "all" && state.productsView.cat !== "__none__" && !cats.some((c) => c.id === state.productsView.cat)) {
    state.productsView.cat = "all";
  }

  const storeOpts = [{ id: "__none__", label: "Senza negozio", html: '<span class="it">Senza negozio</span>' }]
    .concat(storesList.map((s) => ({ id: s.id, label: s.name, html: storeHasColors(s) ? storeChipHtml(s) : "" })));
  const catOpts = [{ id: "__none__", label: "Senza reparto", html: '<span class="it">Senza reparto</span>' }]
    .concat(cats.map((c) => ({ id: c.id, label: c.name })));

  host.innerHTML = `
    <div class="catalog-sticky-bar">
      <div class="section-toolbar">
        <button type="button" class="btn btn-primary btn-grow" id="newProductBtn">${ICONS.plusCircle}<span>Nuovo articolo</span></button>
        <button type="button" class="icon-btn-subtle${products.length ? "" : " dim"}" id="delAllProdsBtn" ${products.length ? "" : "disabled"} aria-label="Seleziona articoli da eliminare" title="Elimina articoli">${TRASH_OFFICE}</button>
      </div>
      <div class="search-wrap">
        <input type="search" id="prodSearch" class="search-input" maxlength="25" placeholder="Cerca articolo o marca\u2026" autocomplete="off" value="${esc(state.productsView.q || "")}">
      </div>
      <div id="prodsBulkBarHost" class="hidden">${bulkSelectBarHtml({ idPrefix: "prodsBulk", deleteLabel: "Elimina" })}</div>
    </div>
    <div class="filters-box-stacked prod-filters-box">
      <div class="filters-stack-col">
        ${singleFilterHtml({ id: "prodStoreFilter", allLabel: "Tutti i negozi", options: storeOpts, selectedValue: state.productsView.store, searchUppercase: true })}
        ${singleFilterHtml({ id: "prodCatFilter", allLabel: "Tutti i reparti", options: catOpts, selectedValue: state.productsView.cat, searchUppercase: true })}
      </div>
      <button type="button" class="icon-btn-subtle filters-reset-btn" id="resetProdFiltersBtn" aria-label="Azzera filtri" title="Azzera filtri">${SVG_FILTER_CLEAR}</button>
    </div>
    <div class="list-stack" id="productsList"></div>
  `;

  const listEl = $("#productsList");
  const searchInp = $("#prodSearch");
  const resetBtn = $("#resetProdFiltersBtn");
  const delAllBtn = $("#delAllProdsBtn");
  const bulkHost = $("#prodsBulkBarHost");

  let selectMode = false;
  const selectedIds = new Set();

  const syncBulkUI = (filtered) => {
    if (delAllBtn) delAllBtn.classList.toggle("is-bulk-active", selectMode);
    if (!selectMode) return;
    syncBulkSelectBarUI({
      idPrefix: "prodsBulk",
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
    if (!getFiltered().length) return;
    selectMode = true;
    selectedIds.clear();
    state.activeBulkSelectCancel = exitSelectMode;
    bulkHost?.classList.remove("hidden");
    paint();
  };

  // Event delegation per apertura articolo o selezione multipla
  listEl.addEventListener("click", (e) => {
    if (selectMode) {
      const row = e.target.closest("[data-prod-delete]");
      if (!row) return;
      const pid = row.dataset.prodDelete;
      if (selectedIds.has(pid)) selectedIds.delete(pid);
      else selectedIds.add(pid);
      const isSel = selectedIds.has(pid);
      row.classList.toggle("is-bulk-selected", isSel);
      const cb = row.querySelector(".bulk-check-hit input");
      if (cb) cb.checked = isSel;
      syncBulkUI(getFiltered());
      return;
    }
    const btn = e.target.closest("[data-prod-open]");
    if (!btn) return;
    const presetStore = state.productsView.store !== "all" && state.productsView.store !== "__none__" ? state.productsView.store : null;
    openProductForm(btn.dataset.prodOpen, "catalog", null, null, null, [], null, { presetStore });
  });

  const handleSwipeDeleteProd = async (row) => {
    if (selectMode) return false;
    const pid = row.dataset.prodDelete;
    const p = products.find((x) => x.id === pid);
    if (!p) return false;
    const archivedCount = await countArchivedReceiptsForProduct(pid);
    const archMsg = archivedCount > 0
      ? `<br>Presente in <strong>${archivedCount} ${archivedCount === 1 ? "spesa archiviata" : "spese archiviate"}</strong> (i dati storici resteranno congelati).`
      : "";
    const yes = await confirmDialog("Elimina articolo", `Eliminare definitivamente <strong>${esc(productDisplayParts(p).title)}</strong>?${archMsg}`, "Elimina", { cancelFirst: true });
    if (!yes) return false;
    const undo = await performDeleteProducts([p]);
    await renderCatalog();
    showUndoToast("Articolo eliminato", async () => {
      await undo();
      await render();
    });
  };

  const getBaseProducts = () => {
    let list = products;
    const stFilter = state.productsView.store;
    if (stFilter !== "all") {
      list = stFilter === "__none__"
        ? list.filter((p) => !storeSetByProduct.has(p.id))
        : list.filter((p) => storeSetByProduct.get(p.id)?.has(stFilter));
    }
    const catFilter = state.productsView.cat;
    if (catFilter !== "all") {
      if (catFilter === "__none__") list = list.filter((p) => !p.categoryId || !cMap[p.categoryId]);
      else list = list.filter((p) => p.categoryId === catFilter);
    }
    return list;
  };

  const getFiltered = () => {
    let list = getBaseProducts();
    if ((state.productsView.q || "").trim()) {
      list = filterBySearch(list, state.productsView.q, productSearchText);
    }
    return list;
  };

  const renderCardHtml = (p, effectiveStoreId) => {
    const dp = productDisplayParts(p);
    const cat = p.categoryId ? cMap[p.categoryId] : null;
    const du = displayUnit(p);
    const pr = effectiveStoreId ? priceLookup.get(`${p.id}|${effectiveStoreId}`) : null;
    const listPriceText = pr ? moneyPerUnit(pr.amountMinor, p) : "N/D";

    const rawPromo = effectiveStoreId ? latestPromoByStoreProduct.get(`${p.id}|${effectiveStoreId}`) : null;
    const promoUnitMinor = rawPromo !== undefined && rawPromo !== null ? rawPromo : null;

    const btnInner = `
      <button type="button" class="row-button prod-card-btn" data-prod-open="${p.id}">
        <div class="prod-card-body-row prod-card-head-row">
          <div class="row-main-line prod-row-title-1line">${dp.titleHtml}</div>
          <div class="prod-right-unit${dp.isSfuso ? " sfuso-unit-orange" : ""}">${esc(du)}</div>
        </div>
        <div class="prod-card-body-row">
          <div class="prod-row-brand brand-bold-blue">${dp.brand ? esc(dp.brand) : "&nbsp;"}</div>
        </div>
        <div class="prod-card-body-row">
          <div class="prod-row-cat">${cat ? esc(cat.name) : '<span class="it">Senza reparto</span>'}</div>
          <div class="prod-right-price-wrap">
            ${promoUnitMinor !== null ? `<span class="promo-price-badge tnum">${promoUnitMinor === 0 ? "Gratis" : esc(moneyPerUnit(promoUnitMinor, p))}</span>` : ""}
            <span class="prod-right-price tnum${pr ? "" : " is-nd"}${promoUnitMinor !== null ? " is-struck" : ""}">${esc(listPriceText)}</span>
          </div>
        </div>
      </button>
    `;

    if (selectMode) {
      const isSel = selectedIds.has(p.id);
      return `
        <div class="list-row prod-card-row is-bulk-select-mode${isSel ? " is-bulk-selected" : ""}" data-prod-delete="${p.id}">
          <span class="bulk-check-hit"><input type="checkbox" class="cb-3d" tabindex="-1"${isSel ? " checked" : ""}></span>
          ${btnInner}
        </div>
      `;
    }

    return swipeWrap(`
      <div class="list-row prod-card-row" data-prod-delete="${p.id}">
        ${btnInner}
      </div>
    `, "swipe-compact");
  };

  let paintGen = 0;
  let chunkRaf = 0;

  const paint = () => {
    const gen = ++paintGen;
    if (chunkRaf) { cancelAnimationFrame(chunkRaf); chunkRaf = 0; }

    const hasFilter = state.productsView.store !== "all" || state.productsView.cat !== "all" || !!(state.productsView.q || "").trim();
    if (resetBtn) {
      resetBtn.disabled = !hasFilter;
      resetBtn.classList.toggle("dim", !hasFilter);
    }
    const filtered = getFiltered();
    if (selectMode) {
      const visIds = new Set(filtered.map((p) => p.id));
      for (const id of [...selectedIds]) {
        if (!visIds.has(id)) selectedIds.delete(id);
      }
    }
    const prodTabCountEl = document.querySelector('[data-cat-tab="products"] .seg-count');
    if (prodTabCountEl) {
      const prodCountFmt = formatCompactTabCount(filtered.length);
      prodTabCountEl.textContent = prodCountFmt.text;
      prodTabCountEl.classList.toggle("is-compact", prodCountFmt.isCompact);
    }
    if (delAllBtn) {
      delAllBtn.disabled = !filtered.length && !selectMode;
      delAllBtn.classList.toggle("dim", !filtered.length && !selectMode);
      delAllBtn.classList.toggle("is-bulk-active", selectMode);
    }
    syncBulkUI(filtered);
    if (!filtered.length) {
      listEl.innerHTML = `<div class="empty">${products.length ? "Nessun articolo corrisponde ai filtri." : '<strong>Il catalogo degli Articoli \xE8 ancora vuoto.</strong><br>Clicca su "Nuovo articolo" per iniziare ad aggiungerli.'}</div>`;
      return;
    }

    const filterStoreId = state.productsView.store;
    const effectiveStoreId = filterStoreId === "__none__"
      ? null
      : (filterStoreId !== "all" ? filterStoreId : (stg.defaultStoreId || null));

    const FIRST_BATCH = 48;
    const CHUNK_SIZE = 72;

    if (filtered.length <= FIRST_BATCH) {
      listEl.innerHTML = filtered.map((p) => renderCardHtml(p, effectiveStoreId)).join("");
      fitSingleLineTitles(listEl);
      if (!selectMode) bindSwipeDelete(listEl, "[data-prod-delete]", handleSwipeDeleteProd);
      return;
    }

    listEl.innerHTML = filtered.slice(0, FIRST_BATCH).map((p) => renderCardHtml(p, effectiveStoreId)).join("");
    fitSingleLineTitles(listEl);
    if (!selectMode) bindSwipeDelete(listEl, "[data-prod-delete]", handleSwipeDeleteProd);

    let offset = FIRST_BATCH;
    const appendChunk = () => {
      chunkRaf = 0;
      if (gen !== paintGen || !isStillActive() || !listEl.isConnected) return;
      const slice = filtered.slice(offset, offset + CHUNK_SIZE);
      if (!slice.length) return;
      const temp = document.createElement("div");
      temp.innerHTML = slice.map((p) => renderCardHtml(p, effectiveStoreId)).join("");
      const addedNodes = [...temp.children];
      const frag = document.createDocumentFragment();
      for (const n of addedNodes) frag.appendChild(n);
      listEl.appendChild(frag);
      for (const n of addedNodes) {
        fitSingleLineTitles(n);
        if (!selectMode) bindSwipeDelete(n, "[data-prod-delete]", handleSwipeDeleteProd);
      }
      offset += CHUNK_SIZE;
      if (offset < filtered.length) {
        chunkRaf = requestAnimationFrame(appendChunk);
      }
    };
    chunkRaf = requestAnimationFrame(appendChunk);
  };

  let prodAc = { hide() {} };

  wireSingleFilter("prodStoreFilter", {
    searchUppercase: true,
    onSelect: (val) => {
      state.productsView.store = val || "all";
      updateSingleFilterUI("prodStoreFilter", { allLabel: "Tutti i negozi", options: storeOpts, selectedValue: state.productsView.store });
      prodAc.hide();
      paint();
    }
  });
  wireSingleFilter("prodCatFilter", {
    searchUppercase: true,
    onSelect: (val) => {
      state.productsView.cat = val || "all";
      updateSingleFilterUI("prodCatFilter", { allLabel: "Tutti i reparti", options: catOpts, selectedValue: state.productsView.cat });
      prodAc.hide();
      paint();
    }
  });

  attachSearchClear(searchInp, () => { state.productsView.q = ""; prodAc.hide(); paint(); });
  searchInp.addEventListener("input", () => { state.productsView.q = searchInp.value.slice(0, 25); paint(); });
  prodAc = attachSearchAutocomplete(searchInp, {
    maxLength: 25,
    getCandidates: () => productAutocompleteCandidates(getBaseProducts()),
    onApply: (val) => {
      state.productsView.q = val;
      paint();
    }
  });

  resetBtn?.addEventListener("click", () => {
    state.productsView = { q: "", cat: "all", store: "all" };
    searchInp.value = "";
    const clr = searchInp.parentElement?.querySelector(".search-clear");
    if (clr) clr.hidden = true;
    prodAc.hide();
    updateSingleFilterUI("prodStoreFilter", { allLabel: "Tutti i negozi", options: storeOpts, selectedValue: "all" });
    updateSingleFilterUI("prodCatFilter", { allLabel: "Tutti i reparti", options: catOpts, selectedValue: "all" });
    paint();
  });

  $("#prodsBulkAllCb")?.addEventListener("change", (e) => {
    const filtered = getFiltered();
    const checked = Boolean(e.target.checked);
    selectedIds.clear();
    if (checked) {
      for (const p of filtered) selectedIds.add(p.id);
    }
    listEl.querySelectorAll("[data-prod-delete]").forEach((row) => {
      const isSel = selectedIds.has(row.dataset.prodDelete);
      row.classList.toggle("is-bulk-selected", isSel);
      const cb = row.querySelector(".bulk-check-hit input");
      if (cb) cb.checked = isSel;
    });
    syncBulkUI(filtered);
  });
  $("#prodsBulkCloseBtn")?.addEventListener("click", () => exitSelectMode());
  $("#prodsBulkCancelBtn")?.addEventListener("click", () => exitSelectMode());
  $("#prodsBulkConfirmBtn")?.addEventListener("click", async () => {
    const visible = getFiltered();
    const targets = visible.filter((p) => selectedIds.has(p.id));
    if (!targets.length) return;
    const isFiltered = state.productsView.store !== "all" || state.productsView.cat !== "all" || !!(state.productsView.q || "").trim();
    const dlgTitle = targets.length === 1
      ? "Elimina articolo"
      : (!isFiltered && targets.length === products.length ? `Elimina tutti i ${targets.length} articoli` : `Elimina ${targets.length} articoli`);
    const dlgMsg = targets.length === 1
      ? `Eliminare definitivamente <strong>${esc(productDisplayParts(targets[0]).title)}</strong> dal catalogo e dalla lista attiva? Gli scontrini archiviati resteranno congelati.`
      : "Gli articoli selezionati verranno rimossi definitivamente dal catalogo e dalla lista attiva. Gli scontrini archiviati resteranno congelati.";
    const yes = await confirmDialog(dlgTitle, dlgMsg, "Elimina", { cancelFirst: true });
    if (!yes) return;
    selectMode = false;
    selectedIds.clear();
    if (state.activeBulkSelectCancel === exitSelectMode) state.activeBulkSelectCancel = null;
    const undo = await performDeleteProducts(targets);
    await renderCatalog();
    showUndoToast(targets.length === 1 ? "Articolo eliminato" : "Articoli eliminati", async () => {
      await undo();
      await render();
    });
  });

  $("#newProductBtn")?.addEventListener("click", () => {
    if (selectMode) exitSelectMode();
    const presetCat = state.productsView.cat !== "all" && state.productsView.cat !== "__none__" ? state.productsView.cat : null;
    const presetStore = state.productsView.store !== "all" && state.productsView.store !== "__none__" ? state.productsView.store : null;
    openProductForm(null, "catalog", null, null, presetCat, [], null, { presetStore });
  });

  delAllBtn?.addEventListener("click", () => {
    if (selectMode) exitSelectMode();
    else enterSelectMode();
  });

  paint();
}

async function performDeleteProducts(targets) {
  const [associations, prices, items, allCats, receipts] = await Promise.all([
    getAll("productStores"),
    getAll("productPrices"),
    getAll("shoppingListItems"),
    getAll("categories"),
    getAll("archivedReceipts")
  ]);
  const pMap = Object.fromEntries(targets.map((p) => [p.id, p]));
  const cMap = Object.fromEntries(allCats.map((c) => [c.id, c]));
  const idSet = new Set(targets.map((p) => p.id));
  const frozenReceipts = prepareFrozenReceiptsForProductDelete(idSet, pMap, cMap, receipts);

  const deletedProds = targets.map((p) => ({ ...p }));
  const deletedAssocs = associations.filter((x) => idSet.has(x.productId)).map((x) => ({ ...x }));
  const deletedPrices = prices.filter((x) => idSet.has(x.productId)).map((x) => ({ ...x }));
  const deletedItems = items.filter((x) => idSet.has(x.productId)).map((x) => ({ ...x }));
  const frozenIds = new Set(frozenReceipts.map((r) => r.id));
  const prevReceipts = receipts.filter((r) => frozenIds.has(r.id)).map((r) => JSON.parse(JSON.stringify(r)));
  const tombstoneIds = [];

  const tx = state.db.transaction(["products", "productStores", "productPrices", "shoppingListItems", "archivedReceipts", "tombstones"], "readwrite");
  for (const p of targets) {
    tx.objectStore("products").delete(p.id);
    const tid = uuid();
    tombstoneIds.push(tid);
    tx.objectStore("tombstones").put({ id: tid, entityType: "product", entityId: p.id, deletedAt: now(), revision: Date.now() });
  }
  for (const x of deletedAssocs) tx.objectStore("productStores").delete(x.id);
  for (const x of deletedPrices) tx.objectStore("productPrices").delete(x.id);
  for (const x of deletedItems) tx.objectStore("shoppingListItems").delete(x.id);
  for (const fr of frozenReceipts) tx.objectStore("archivedReceipts").put(fr);
  await txDone(tx);

  return async () => {
    const undoTx = state.db.transaction(["products", "productStores", "productPrices", "shoppingListItems", "archivedReceipts", "tombstones"], "readwrite");
    for (const p of deletedProds) undoTx.objectStore("products").put(p);
    for (const x of deletedAssocs) undoTx.objectStore("productStores").put(x);
    for (const x of deletedPrices) undoTx.objectStore("productPrices").put(x);
    for (const x of deletedItems) undoTx.objectStore("shoppingListItems").put(x);
    for (const r of prevReceipts) undoTx.objectStore("archivedReceipts").put(r);
    for (const tid of tombstoneIds) undoTx.objectStore("tombstones").delete(tid);
    await txDone(undoTx);
  };
}

// Apertura editor articolo come pagina a pieno schermo (niente modali annidate!)
export async function openProductForm(
  productId = null,
  returnPage = "catalog",
  returnCategoryId = null,
  returnFn = null,
  presetCategoryId = null,
  pendingCategories = [],
  initialOverride = null,
  extraOpts = {}
) {
  state.editingProductId = productId;
  state.productReturnPage = returnPage;
  state.productReturnCategoryId = returnCategoryId;
  state.productReturnFn = returnFn;
  state.productFormOpts = {
    productId,
    returnPage,
    returnCategoryId,
    returnFn,
    presetCategoryId,
    pendingCategories: Array.isArray(pendingCategories) ? pendingCategories : [],
    initialOverride,
    prefillName: extraOpts.prefillName || "",
    presetStore: extraOpts.presetStore || null,
    defaultAddToList: !!extraOpts.defaultAddToList,
    forceSaveAsNew: !!extraOpts.forceSaveAsNew
  };
  return setPage("productForm");
}

function buildDescPreviewHtml({ itemNameVal, brandVal, packQtyVal, packUnitVal, packagingVal, packPiecesVal, catName, listPriceMinor, promoUnitMinor }) {
  const n = String(itemNameVal || "").trim().replace(/\s+/g, " ");
  const b = String(brandVal || "").trim().replace(/\s+/g, " ").toLocaleUpperCase("it");
  const isSfuso = packagingVal === "sfuso";
  const isConfPz = packagingVal === "confezione" && isPiecePackUnit(packUnitVal);
  const effQty = isConfPz ? packPiecesVal : (isSfuso ? "1" : packQtyVal);
  const effPieces = isConfPz ? "" : packPiecesVal;
  const { piecesPart, netPart } = formatProductNetParts(effQty, packUnitVal, false, packagingVal, effPieces);
  const titleHtml = formatTitleWithNetHtml(n, netPart, isSfuso, piecesPart);
  const su = salesUnitForPackaging(packagingVal, packUnitVal);
  const du = displayUnit(su, packagingVal);
  const hasList = listPriceMinor !== null && listPriceMinor !== undefined && !Number.isNaN(listPriceMinor);
  const listPriceText = hasList ? moneyPerUnit(listPriceMinor, du) : "N/D";
  const hasPromo = promoUnitMinor !== null && promoUnitMinor !== undefined && !Number.isNaN(promoUnitMinor);

  return `
    <div class="desc-preview-label">Anteprima descrizione articolo</div>
    <div class="list-row prod-card-row desc-preview-card">
      <div class="row-button prod-card-btn">
        <div class="prod-card-body-row prod-card-head-row">
          <div class="row-main-line prod-row-title-1line">${titleHtml || '<span class="muted">Nome articolo</span>'}</div>
          <div class="prod-right-unit${isSfuso ? " sfuso-unit-orange" : ""}">${esc(du)}</div>
        </div>
        <div class="prod-card-body-row">
          <div class="prod-row-brand brand-bold-blue">${b ? esc(b) : "&nbsp;"}</div>
        </div>
        <div class="prod-card-body-row">
          <div class="prod-row-cat">${catName ? esc(catName) : '<span class="it">Senza reparto</span>'}</div>
          <div class="prod-right-price-wrap">
            ${hasPromo ? `<span class="promo-price-badge tnum">${esc(moneyPerUnit(promoUnitMinor, du))}</span>` : ""}
            <span class="prod-right-price tnum${hasList ? "" : " is-nd"}${hasPromo ? " is-struck" : ""}">${esc(listPriceText)}</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

export async function renderProductForm() {
  const opts = state.productFormOpts || { productId: state.editingProductId, returnPage: "catalog" };
  const {
    productId = null,
    returnPage = "catalog",
    returnCategoryId = null,
    returnFn = null,
    presetCategoryId = null,
    pendingCategories = [],
    initialOverride = null,
    prefillName = "",
    presetStore = null,
    defaultAddToList = false,
    forceSaveAsNew = false
  } = opts;

  const isDeferred = returnPage === "editor" && typeof returnFn === "function";
  const dbP = productId ? await getOne("products", productId) : null;
  const p = initialOverride?.product ? { ...dbP, ...initialOverride.product } : dbP;
  const isSaveAsNewMode = !!forceSaveAsNew || !!initialOverride?.saveAsNew;
  const isEditing = !!productId && !isSaveAsNewMode;
  const showEditModeSwitch = isEditing && !isDeferred;

  const formTitle = isSaveAsNewMode
    ? "Salva nuovo articolo"
    : (isEditing ? "Modifica articolo" : "Nuovo articolo");
  const formSubtitle = isSaveAsNewMode ? "da articolo esistente" : "Anagrafica e prezzi";
  updateHeader(formTitle, formSubtitle);

  const showAddToListCard = returnPage !== "replaceItem" && returnPage !== "editor";
  const [dbCats, storesList, allProducts, allAssocs, allPrices, stg, archivedReceipts] = await Promise.all([
    allCategoriesSorted(),
    allStoresSorted(),
    getAll("products"),
    getAll("productStores"),
    getAll("productPrices"),
    settings(),
    showAddToListCard && productId ? getAll("archivedReceipts") : Promise.resolve([])
  ]);

  const pendingCatList = [...pendingCategories];
  const cats = [...dbCats, ...pendingCatList].sort((a, b) => a.name.localeCompare(b.name, "it", { sensitivity: "base" }));
  const existingBrands = [...new Set(allProducts.map((x) => String(x.brand || "").trim().toLocaleUpperCase("it")).filter(Boolean))].sort((a, b) => a.localeCompare(b, "it"));

  const initFields = extractProductFields(p);
  if (!p && prefillName) initFields.itemName = prefillName.slice(0, PROD_NAME_MAX);

  const initSelectedStores = initialOverride?.selectedStores
    ? new Set(initialOverride.selectedStores)
    : (productId
      ? new Set(allAssocs.filter((a) => a.productId === productId).map((a) => a.storeId))
      : new Set(presetStore ? [presetStore] : (stg.defaultStoreId ? [stg.defaultStoreId] : [])));

  const initPricesMap = new Map();
  if (initialOverride?.priceRecords) {
    for (const r of initialOverride.priceRecords) initPricesMap.set(r.storeId, r.amountMinor);
  } else if (productId) {
    for (const r of allPrices) if (r.productId === productId) initPricesMap.set(r.storeId, r.amountMinor);
  }

  const initialPackaging = initFields.packaging;
  const initialPackUnit = initFields.packUnit;
  const initialIsConfPz = initialPackaging === "confezione" && isPiecePackUnit(initialPackUnit);
  const initialPackQtyDisplay = initialPackaging === "confezione" && !initialIsConfPz ? initFields.packQtyStr : "";
  const initialPackPiecesDisplay = initialIsConfPz ? (initFields.packQtyStr || initFields.packPiecesStr || "") : (initFields.packPiecesStr || "");
  const initialSalesUnit = salesUnitForPackaging(initialPackaging, initialPackUnit);
  const selectedCategory = presetCategoryId || p?.categoryId || "";

  const catOptions = [{ id: "__new__", name: "+ Crea nuovo reparto", menuHtml: '<strong class="text-primary">+ Crea nuovo reparto</strong>' }]
    .concat(cats.map((c) => ({ id: c.id, name: c.name })));

  const addStoreOptions = [{ id: "", name: "Senza negozio" }]
    .concat(storesList.map((s) => ({ id: s.id, name: s.name, labelHtml: storeHasColors(s) ? storeChipHtml(s) : "" })));
  const singleProductStoreId = productId && initSelectedStores.size === 1 ? [...initSelectedStores][0] : "";
  const defaultAddStoreId = (presetStore && storesList.some((s) => s.id === presetStore))
    ? presetStore
    : (singleProductStoreId && storesList.some((s) => s.id === singleProductStoreId)
      ? singleProductStoreId
      : (stg.defaultStoreId && storesList.some((s) => s.id === stg.defaultStoreId) ? stg.defaultStoreId : ""));
  const archivedPromoByStore = showAddToListCard && productId
    ? buildArchivedPromoByStore(productId, archivedReceipts)
    : new Map();
  const initAddListMinor = defaultAddStoreId && initSelectedStores.has(defaultAddStoreId)
    ? (initPricesMap.get(defaultAddStoreId) ?? null)
    : null;
  const initAddPromoMinor = defaultAddToList
    ? resolveArchivedPromoMinor(archivedPromoByStore, defaultAddStoreId, initAddListMinor)
    : null;

  const fmtPrice = (minor) => (minor !== undefined && minor !== null)
    ? (minor / 100).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false })
    : "";

  $("#appMain").innerHTML = `
    <div class="subpage-layout product-editor" id="productForm">
      <div class="desc-preview-bar" id="prodDescPreview"></div>

      ${showEditModeSwitch ? `
        <div class="prod-mode-switch-box" id="prodModeSwitchBox">
          <div class="prod-mode-radio-group" id="prodModeSeg" role="radiogroup" aria-label="Modalit\xE0 di salvataggio">
            <label class="prod-mode-opt is-selected" data-prod-mode="edit">
              <input type="radio" name="prodSaveMode" value="edit" checked>
              <span class="prod-mode-radio" aria-hidden="true"></span>
              <span class="prod-mode-opt-ico" aria-hidden="true">${ICONS.pencil}</span>
              <span class="prod-mode-opt-label">Modifica</span>
            </label>
            <label class="prod-mode-opt prod-mode-opt-new" data-prod-mode="new">
              <input type="radio" name="prodSaveMode" value="new">
              <span class="prod-mode-radio" aria-hidden="true"></span>
              <span class="prod-mode-opt-ico" aria-hidden="true">${ICONS.plusCircle}</span>
              <span class="prod-mode-opt-label">Salva nuovo</span>
            </label>
          </div>
          <div class="prod-mode-hint hidden" id="prodModeNewHint">Verr\xE0 creato un nuovo articolo lasciando invariato quello originale.</div>
        </div>
      ` : ""}

      <section class="card form-card blue-card">
        <h2 class="section-title">Anagrafica articolo</h2>
        <div class="field">
          <div class="label-row">
            <label for="prodItemName">Nome articolo <span class="req-star" id="reqItemName">*</span></label>
            <span class="label-hint">max ${PROD_NAME_MAX}</span>
          </div>
          <input id="prodItemName" type="text" enterkeyhint="done" maxlength="${PROD_NAME_MAX}" placeholder="Es. Olio EVO" value="${esc(initFields.itemName)}" autocomplete="off">
        </div>
        <div class="field">
          <div class="label-row">
            <label for="prodBrand">Marca</label>
            <span class="label-hint">max ${PROD_BRAND_MAX} · facoltativa</span>
          </div>
          <div class="brand-ac-wrap">
            <input id="prodBrand" type="text" enterkeyhint="done" maxlength="${PROD_BRAND_MAX}" value="${esc(initFields.brand)}" autocomplete="off" autocapitalize="characters">
          </div>
        </div>
        <div class="field" style="margin-bottom:0">
          <label>Reparto <span class="req-star" id="reqCat">*</span></label>
          ${customDropdown("prodCategory", selectedCategory, catOptions, true, false, true, { searchMaxLength: 25, searchUppercase: true })}
        </div>
      </section>

      <section class="card form-card blue-card">
        <h2 class="section-title">Imballo e contenuto</h2>
        <input type="hidden" id="prodPackaging" value="${esc(initialPackaging)}">
        <input type="hidden" id="prodPackUnit" value="${esc(initialPackUnit)}">

        <div class="seg-control compact-seg pack-seg-control" id="prodPackagingSeg" role="tablist">
          <button type="button" role="tab" class="seg-btn${initialPackaging === "confezione" ? " active" : ""}" data-pack-val="confezione" aria-selected="${initialPackaging === "confezione"}">Confezione</button>
          <button type="button" role="tab" class="seg-btn${initialPackaging === "sfuso" ? " active" : ""}" data-pack-val="sfuso" aria-selected="${initialPackaging === "sfuso"}">Sfuso</button>
        </div>

        <div id="packConfezioneBox" class="${initialPackaging === "sfuso" ? "hidden" : ""}" style="margin-top:12px">
          <div class="field">
            <label>Unit\xE0 di misura</label>
            <div class="unit-btn-grid" id="prodConfUnitRow">
              ${PROD_CONFEZIONE_UNITS.map((u) => `<button type="button" class="filter-chip unit-btn${initialPackUnit === u ? " active" : ""}" data-conf-unit="${u}">${u}</button>`).join("")}
            </div>
          </div>
          <div class="pack-inputs-2col">
            <div class="field" style="margin-bottom:0">
              <label for="prodPackQty">Contenuto netto <span class="req-star${initialIsConfPz ? " hidden" : ""}" id="reqPackQty">*</span></label>
              <div class="input-suffix-wrap">
                <input id="prodPackQty" type="text" enterkeyhint="done" inputmode="decimal" placeholder="${initialIsConfPz ? "" : esc(packQtyPlaceholderFor(initialPackUnit))}" value="${esc(initialPackQtyDisplay)}" autocomplete="off"${initialIsConfPz ? " disabled" : ""}>
                <span class="input-unit-suffix${initialIsConfPz ? " is-disabled" : ""}" id="prodPackQtyUnitSuffix">${esc(initialPackUnit)}</span>
              </div>
            </div>
            <div class="field" id="packPiecesField" style="margin-bottom:0">
              <label for="prodPackPieces">Nr. Pezzi/Confezione</label>
              <input id="prodPackPieces" type="text" enterkeyhint="done" inputmode="numeric" placeholder="facoltativo" value="${esc(initialPackPiecesDisplay)}" autocomplete="off">
            </div>
          </div>
        </div>

        <div id="packSfusoBox" class="${initialPackaging === "sfuso" ? "" : "hidden"}" style="margin-top:12px">
          <div class="field" style="margin-bottom:0">
            <label>Unit\xE0 di vendita sfuso</label>
            <div class="unit-btn-grid" id="prodSfusoUnitRow">
              ${PROD_SFUSO_UNITS.map((u) => `<button type="button" class="filter-chip unit-btn sfuso-unit-btn${initialPackUnit === u ? " active" : ""}" data-sfuso-unit="${u}">${u}</button>`).join("")}
            </div>
          </div>
        </div>
      </section>

      <section class="card form-card blue-card" id="productStoreFields">
        <div class="section-head" style="margin-bottom:4px">
          <h2 class="section-title">Negozi e prezzi unitari</h2>
        </div>
        <p class="muted small" id="prodStoresDesc" style="margin:0 0 12px">${esc(storesDescFor(initialPackaging, initialPackUnit))}</p>
        ${storesList.length ? `<div class="store-price-list">
          ${storesList.map((s) => {
            const checked = initSelectedStores.has(s.id);
            const prVal = initPricesMap.has(s.id) ? fmtPrice(initPricesMap.get(s.id)) : "";
            return `<div class="store-price-row store-price-row-2line${checked ? " is-active" : ""}">
              <label class="store-price-check">
                <input type="checkbox" class="cb-3d" data-store-check="${s.id}"${checked ? " checked" : ""}>
                <span class="store-price-name">${storeChipHtml(s, { defaultBold: true })}</span>
              </label>
              <div class="store-price-input-wrap${checked ? "" : " hidden"}" id="priceField-${s.id}">
                <span class="store-price-lbl">Prezzo Listino</span>
                <div class="store-price-input-group">
                  <input type="text" inputmode="decimal" enterkeyhint="done" class="price-input tnum" id="price-${s.id}" placeholder="0,00" value="${esc(prVal)}" autocomplete="off">
                  <span class="store-price-unit${initialPackaging === "sfuso" ? " sfuso-unit-orange" : ""}">\u20AC/${esc(displayUnit(initialSalesUnit, initialPackaging))}</span>
                </div>
              </div>
            </div>`;
          }).join("")}
        </div>` : `<div class="empty-inline">Nessun negozio configurato. Potrai associare i prezzi appena crei un negozio.</div>`}
      </section>

      ${showAddToListCard ? `
        <section class="card form-card blue-card" id="addNewProdListBox">
          <label class="switch-row" style="padding:0">
            <div>
              <strong>Aggiungi subito alla lista</strong>
            </div>
            <input type="checkbox" class="toggle-switch" id="addNewProdToList"${defaultAddToList ? " checked" : ""}>
          </label>
          <div id="addNewProdDetails" class="${defaultAddToList ? "" : "hidden"}" style="margin-top:12px">
            <div class="check-line-wrap add-to-list-cart-wrap">
              <label class="check-line check-line-fit add-to-list-check">
                <input type="checkbox" class="cb-3d" id="addNewProdChecked">
                <span class="add-to-list-cart-label"><span>Metti nel carrello</span>${ICONS.cart}</span>
              </label>
            </div>
            <div class="field">
              <label>Negozio per la lista</label>
              ${customDropdown("addNewProdStore", defaultAddStoreId, addStoreOptions, false, false, false)}
            </div>
            <div class="field inline-field-row">
              <label for="addNewProdQty" class="inline-field-lbl">Quantit\xE0 (<span class="new-prod-qty-unit${initialPackaging === "sfuso" ? " sfuso-unit-orange" : ""}">${esc(displayUnit(initialSalesUnit, initialPackaging))}</span>)</label>
              <div class="qty-stepper inline-qty-stepper prod-add-qty-stepper">
                <button type="button" class="step-btn" id="addNewProdQtyMinus" aria-label="Diminuisci">\u2212</button>
                <input type="text" inputmode="${(initialPackaging === "confezione" || initialSalesUnit === "pz") ? "numeric" : "decimal"}" enterkeyhint="done" class="tnum" id="addNewProdQty" value="${esc(fmtQtyUnit(1, (initialPackaging === "confezione" || initialSalesUnit === "pz") ? "pz" : initialSalesUnit))}" autocomplete="off">
                <button type="button" class="step-btn" id="addNewProdQtyPlus" aria-label="Aumenta">+</button>
              </div>
            </div>
            <div class="field" style="margin-bottom:0">
              <div class="inline-field-row prod-add-disc-row">
                <label for="addNewProdDiscount" class="inline-field-lbl">Prezzo Unit.<br>SCONTATO (\u20AC/<span class="new-prod-qty-unit${initialPackaging === "sfuso" ? " sfuso-unit-orange" : ""}">${esc(displayUnit(initialSalesUnit, initialPackaging))}</span>)</label>
                <div class="input-clear-wrap prod-add-disc-wrap">
                  <input type="text" inputmode="decimal" enterkeyhint="done" class="tnum inline-discount-input prod-add-disc-input input-discount-green has-fixed-clear" id="addNewProdDiscount" data-no-global-undo="1" placeholder="0,00" value="${esc(fmtPrice(initAddPromoMinor))}" autocomplete="off">
                  <button type="button" class="input-clear-btn is-always-visible" id="addNewProdClearDiscBtn" aria-label="Annulla prezzo scontato" title="Annulla prezzo scontato">\u00D7</button>
                </div>
              </div>
              <div class="check-line-wrap">
                <label class="check-line check-line-fit free-offer-check">
                  <input type="checkbox" class="cb-3d" id="addNewProdFreeOffer">
                  <span>Offerta gratuita (0,00 \u20AC)</span>
                </label>
              </div>
            </div>
            <div class="aisle-subtotal-bar prod-add-subtotal-bar">
              <div>
                <span class="aisle-sub-lbl">SUBTOTALE</span>
              </div>
              <strong class="aisle-sub-val tnum" id="addNewProdSubtotalVal">N/D</strong>
            </div>
          </div>
        </section>
      ` : ""}

      <div class="sticky-form-footer">
        <button type="button" class="btn btn-plain" id="prodCancelBtn">Annulla</button>
        <button type="button" class="btn ${isSaveAsNewMode ? "btn-create-new" : "btn-primary"}" id="prodSaveBtn" disabled>${isSaveAsNewMode ? "Salva nuovo" : (showEditModeSwitch ? "Salva modifiche" : "Salva")}</button>
      </div>
    </div>
  `;

  wireCustomDropdown("prodCategory", { searchMaxLength: 25, searchUppercase: true });
  if (showAddToListCard) wireCustomDropdown("addNewProdStore");

  const itemNameInp = $("#prodItemName");
  const brandInp = $("#prodBrand");
  const packInp = $("#prodPackaging");
  const packUnitInp = $("#prodPackUnit");
  const packQtyInp = $("#prodPackQty");
  const packPiecesInp = $("#prodPackPieces");
  const reqPackQtyEl = $("#reqPackQty");
  const packQtySuffixEl = $("#prodPackQtyUnitSuffix");
  const confUnitRow = $("#prodConfUnitRow");
  const confBox = $("#packConfezioneBox");
  const sfusoBox = $("#packSfusoBox");
  const descPreview = $("#prodDescPreview");
  const storesDescEl = $("#prodStoresDesc");
  const saveBtn = $("#prodSaveBtn");
  const addSubtotalValEl = $("#addNewProdSubtotalVal");
  let saveMode = "edit";

  let lastConfUnit = initialPackaging === "confezione" ? initialPackUnit : "g";
  let lastConfQty = initialPackaging === "confezione" && !initialIsConfPz ? initFields.packQtyStr : "";
  let lastConfPieces = initialPackaging === "confezione" ? initialPackPiecesDisplay : "";

  bindNumericValidation(packQtyInp, { type: "decimal", max: 9999, maxDecimals: 3 });
  bindNumericValidation(packPiecesInp, { type: "int", min: 1, max: 9999 });

  forceUppercaseInput(brandInp);
  selectAllOnFocus(itemNameInp);
  selectAllOnFocus(brandInp);
  selectAllOnFocus(packQtyInp);
  selectAllOnFocus(packPiecesInp);

  // Brand ghost autocomplete
  let currentSuggestion = "";
  const brandAcWrap = brandInp.closest(".brand-ac-wrap");
  const ghostEl = document.createElement("div");
  ghostEl.className = "brand-ghost";
  ghostEl.hidden = true;
  const ghostPre = document.createElement("span");
  ghostPre.className = "brand-ghost-prefix";
  const ghostRest = document.createElement("span");
  ghostRest.className = "brand-ghost-rest";
  ghostEl.append(ghostPre, ghostRest);
  brandAcWrap.appendChild(ghostEl);

  const clearBrandSuggestion = () => {
    currentSuggestion = "";
    ghostPre.textContent = "";
    ghostRest.textContent = "";
    ghostEl.hidden = true;
  };
  const commitBrandSuggestion = () => {
    if (!currentSuggestion) return false;
    brandInp.value = currentSuggestion;
    clearBrandSuggestion();
    syncPreview();
    return true;
  };
  brandInp._commitSuggestion = commitBrandSuggestion;

  let prevBrandVal = brandInp.value.toLocaleUpperCase("it");
  let lastWasDelete = false;
  brandInp.addEventListener("beforeinput", (e) => {
    lastWasDelete = (e.inputType || "").startsWith("delete");
    if (currentSuggestion && lastWasDelete) { e.preventDefault(); clearBrandSuggestion(); syncPreview(); }
  });
  brandInp.addEventListener("input", () => {
    const raw = brandInp.value.toLocaleUpperCase("it");
    const grew = raw.length > prevBrandVal.length;
    prevBrandVal = raw;
    if (raw && grew && !lastWasDelete && brandInp.selectionStart === raw.length) {
      const match = existingBrands.find((b) => b.length > raw.length && b.startsWith(raw));
      if (match) {
        currentSuggestion = match;
        ghostPre.textContent = raw;
        ghostRest.textContent = match.slice(raw.length);
        ghostEl.hidden = false;
      } else clearBrandSuggestion();
    } else clearBrandSuggestion();
    lastWasDelete = false;
    syncPreview();
  });
  brandInp.addEventListener("blur", () => { if (currentSuggestion) commitBrandSuggestion(); });
  brandInp.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      e.preventDefault();
      if (currentSuggestion) commitBrandSuggestion();
      brandInp.blur();
      releaseModalKeyboard();
    } else if ((e.key === "Tab" || e.key === "ArrowRight") && currentSuggestion) {
      e.preventDefault();
      commitBrandSuggestion();
    } else if (e.key === "Escape" && currentSuggestion) {
      e.preventDefault();
      clearBrandSuggestion();
    }
  });

  const normMoneySnap = (raw) => {
    const t = String(raw || "").trim();
    if (!t) return "";
    const parsed = eurosFromInput(t);
    return Number.isNaN(parsed) ? `raw:${t}` : String(parsed);
  };
  const normQtySnap = (raw) => {
    const t = String(raw || "").trim();
    if (!t) return "";
    const parsed = parseQty(t);
    return Number.isFinite(parsed) ? String(Math.round(parsed * 1e3) / 1e3) : `raw:${t}`;
  };
  const getFormStateSnapshot = () => {
    const storesSnap = [...document.querySelectorAll("[data-store-check]")].map((cb) => ({
      id: cb.dataset.storeCheck,
      on: cb.checked,
      pr: cb.checked ? normMoneySnap($("#price-" + cb.dataset.storeCheck)?.value) : ""
    }));
    const addOn = !!$("#addNewProdToList")?.checked;
    const addSnap = showAddToListCard
      ? (addOn ? {
        on: true,
        cart: !!$("#addNewProdChecked")?.checked,
        store: $("#addNewProdStore")?.value || "",
        qty: normQtySnap($("#addNewProdQty")?.value),
        free: !!$("#addNewProdFreeOffer")?.checked,
        disc: $("#addNewProdFreeOffer")?.checked ? "" : normMoneySnap($("#addNewProdDiscount")?.value)
      } : { on: false })
      : null;
    const isSf = packInp.value === "sfuso";
    const isConfPz = !isSf && isPiecePackUnit(packUnitInp.value);
    return JSON.stringify({
      name: String(itemNameInp.value || "").trim().replace(/\s+/g, " "),
      brand: String(currentSuggestion || brandInp.value || "").trim().replace(/\s+/g, " ").toLocaleUpperCase("it"),
      cat: $("#prodCategory")?.value || "",
      pack: packInp.value,
      unit: packUnitInp.value,
      qty: isSf || isConfPz ? "" : normQtySnap(packQtyInp.value),
      pcs: isSf ? "" : String(packPiecesInp.value || "").trim(),
      stores: storesSnap,
      add: addSnap
    });
  };
  const initialFormSnapshot = getFormStateSnapshot();

  const getSelectedAddStoreListMinor = () => {
    const addStoreId = $("#addNewProdStore")?.value || "";
    if (!addStoreId) return null;
    const storeCb = document.querySelector(`[data-store-check="${CSS.escape(addStoreId)}"]`);
    if (!storeCb?.checked) return null;
    const parsed = eurosFromInput($("#price-" + addStoreId)?.value || "");
    return parsed !== null && !Number.isNaN(parsed) && parsed >= 0 ? parsed : null;
  };

  const syncAddToListSubtotal = () => {
    if (!showAddToListCard || !addSubtotalValEl) return;
    const qty = parseQty($("#addNewProdQty")?.value || "");
    const validQ = Number.isFinite(qty) && qty > 0 ? qty : 0;
    const isFree = !!$("#addNewProdFreeOffer")?.checked;
    const listM = getSelectedAddStoreListMinor();
    const rawPromoM = isFree ? 0 : eurosFromInput($("#addNewProdDiscount")?.value || "");
    const promoM = isFree ? 0 : (rawPromoM !== null && !Number.isNaN(rawPromoM) && rawPromoM > 0 ? rawPromoM : null);
    $("#addNewProdDiscount")?.classList.toggle("invalid", !isFree && listM !== null && rawPromoM !== null && !Number.isNaN(rawPromoM) && rawPromoM >= listM);

    let effUnit = null;
    if (isFree) {
      effUnit = 0;
    } else if (promoM !== null) {
      effUnit = promoM;
    } else if (listM !== null) {
      effUnit = listM;
    }
    if (effUnit === null || validQ <= 0) {
      addSubtotalValEl.textContent = "N/D";
    } else {
      addSubtotalValEl.textContent = money(Math.round(effUnit * validQ));
    }
  };

  const getPreviewStoreAndPrices = () => {
    const addChecked = !!$("#addNewProdToList")?.checked;
    const addStoreId = addChecked ? ($("#addNewProdStore")?.value || "") : "";
    const checkedStoreIds = [...document.querySelectorAll("[data-store-check]:checked")].map((x) => x.dataset.storeCheck);
    let effStoreId = null;
    if (addStoreId && checkedStoreIds.includes(addStoreId)) effStoreId = addStoreId;
    else if (stg.defaultStoreId && checkedStoreIds.includes(stg.defaultStoreId)) effStoreId = stg.defaultStoreId;
    else if (checkedStoreIds.length) effStoreId = checkedStoreIds[0];

    let listPriceMinor = null;
    if (effStoreId) {
      const parsed = eurosFromInput($("#price-" + effStoreId)?.value || "");
      if (parsed !== null && !Number.isNaN(parsed)) listPriceMinor = parsed;
    }

    let promoUnitMinor = null;
    if (addChecked) {
      if ($("#addNewProdFreeOffer")?.checked) {
        promoUnitMinor = 0;
      } else {
        const dp = eurosFromInput($("#addNewProdDiscount")?.value || "");
        if (dp !== null && !Number.isNaN(dp) && dp > 0) promoUnitMinor = dp;
      }
    }
    return { listPriceMinor, promoUnitMinor };
  };

  const syncPreview = () => {
    const catId = $("#prodCategory")?.value || "";
    const catObj = catId && catId !== "__new__" ? [...cats, ...pendingCatList].find((c) => c.id === catId) : null;
    const { listPriceMinor, promoUnitMinor } = getPreviewStoreAndPrices();
    const html = buildDescPreviewHtml({
      itemNameVal: itemNameInp.value,
      brandVal: currentSuggestion || brandInp.value,
      packQtyVal: packInp.value === "sfuso" ? "1" : packQtyInp.value,
      packUnitVal: packUnitInp.value,
      packagingVal: packInp.value,
      packPiecesVal: packPiecesInp.value,
      catName: catObj?.name || "",
      listPriceMinor,
      promoUnitMinor
    });
    descPreview.innerHTML = html;
    fitSingleLineTitles(descPreview);
    syncAddToListSubtotal();
    const allowSaveUnchangedAsNew = !!forceSaveAsNew && !!initialOverride && !initialOverride.saveAsNew;
    if (saveBtn) {
      saveBtn.disabled = !allowSaveUnchangedAsNew && getFormStateSnapshot() === initialFormSnapshot;
    }
  };

  const syncConfPzState = (unitVal) => {
    const isPz = isPiecePackUnit(unitVal);
    packQtyInp.disabled = isPz;
    if (reqPackQtyEl) reqPackQtyEl.classList.toggle("hidden", isPz);
    if (packQtySuffixEl) packQtySuffixEl.classList.toggle("is-disabled", isPz);
    if (isPz) {
      packQtyInp.value = "";
      packQtyInp.placeholder = "";
      packQtyInp.classList.remove("invalid");
    } else {
      packQtyInp.value = lastConfQty;
      packQtyInp.placeholder = packQtyPlaceholderFor(unitVal);
      packQtyInp.inputMode = "decimal";
    }
  };

  const syncUnitLabels = () => {
    const pack = packInp.value;
    const pu = packUnitInp.value;
    const su = salesUnitForPackaging(pack, pu);
    const du = displayUnit(su, pack);
    const isSf = pack === "sfuso";
    const isIntAddQty = pack === "confezione" || su === "pz";
    document.querySelectorAll(".store-price-unit").forEach((el) => {
      el.textContent = `\u20AC/${du}`;
      el.classList.toggle("sfuso-unit-orange", isSf);
    });
    document.querySelectorAll(".new-prod-qty-unit").forEach((el) => {
      el.textContent = du;
      el.classList.toggle("sfuso-unit-orange", isSf);
    });
    if (packQtySuffixEl) packQtySuffixEl.textContent = pu;
    if (storesDescEl) storesDescEl.textContent = storesDescFor(pack, pu);
    const addQ = $("#addNewProdQty");
    if (addQ) {
      const q = parseQty(addQ.value);
      addQ.value = fmtQtyUnit(Number.isFinite(q) && q > 0 ? (isIntAddQty ? Math.max(1, Math.min(9999, Math.round(q))) : q) : 1, isIntAddQty ? "pz" : su);
      addQ._syncNumericMode?.();
    }
  };

  const syncConfUnitButtons = (unitVal) => {
    confUnitRow?.querySelectorAll("[data-conf-unit]").forEach((b) => {
      b.classList.toggle("active", b.dataset.confUnit === unitVal);
    });
  };

  const applyPackaging = (packVal) => {
    const prevPack = packInp.value;
    if (prevPack === "confezione") {
      lastConfUnit = packUnitInp.value;
      if (!isPiecePackUnit(lastConfUnit)) lastConfQty = packQtyInp.value;
      lastConfPieces = packPiecesInp.value;
    }
    const nextPack = packVal === "sfuso" ? "sfuso" : "confezione";
    packInp.value = nextPack;
    $("#prodPackagingSeg").querySelectorAll("[data-pack-val]").forEach((btn) => {
      const act = btn.dataset.packVal === nextPack;
      btn.classList.toggle("active", act);
      btn.setAttribute("aria-selected", String(act));
    });
    confBox.classList.toggle("hidden", nextPack === "sfuso");
    sfusoBox.classList.toggle("hidden", nextPack !== "sfuso");
    if (nextPack === "sfuso") {
      const curU = packUnitInp.value;
      const sfUnit = PROD_SFUSO_UNITS.includes(curU)
        ? curU
        : (isVolumePackUnit(curU) ? "lt" : (isLengthPackUnit(curU) ? "m" : "kg"));
      packUnitInp.value = sfUnit;
      $("#prodSfusoUnitRow").querySelectorAll("[data-sfuso-unit]").forEach((b) => b.classList.toggle("active", b.dataset.sfusoUnit === sfUnit));
    } else {
      packUnitInp.value = lastConfUnit || "g";
      syncConfUnitButtons(packUnitInp.value);
      packPiecesInp.value = lastConfPieces;
      syncConfPzState(packUnitInp.value);
    }
    syncUnitLabels();
    syncPreview();
  };

  $("#prodPackagingSeg").querySelectorAll("[data-pack-val]").forEach((btn) => {
    btn.addEventListener("click", () => applyPackaging(btn.dataset.packVal));
  });

  confUnitRow?.querySelectorAll("[data-conf-unit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const prevU = packUnitInp.value;
      if (!isPiecePackUnit(prevU)) lastConfQty = packQtyInp.value;
      const u = btn.dataset.confUnit;
      packUnitInp.value = u;
      lastConfUnit = u;
      syncConfUnitButtons(u);
      syncConfPzState(u);
      syncUnitLabels();
      syncPreview();
    });
  });

  $("#prodSfusoUnitRow").querySelectorAll("[data-sfuso-unit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      packUnitInp.value = btn.dataset.sfusoUnit;
      $("#prodSfusoUnitRow").querySelectorAll("[data-sfuso-unit]").forEach((b) => b.classList.toggle("active", b === btn));
      syncUnitLabels();
      syncPreview();
    });
  });

  itemNameInp.addEventListener("input", () => { itemNameInp.classList.remove("invalid"); syncPreview(); });
  itemNameInp.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      e.preventDefault();
      itemNameInp.blur();
      releaseModalKeyboard();
    }
  });
  packQtyInp.addEventListener("input", () => {
    if (!packQtyInp.disabled) lastConfQty = packQtyInp.value;
    packQtyInp.classList.remove("invalid");
    syncPreview();
  });
  packQtyInp.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      e.preventDefault();
      packQtyInp.blur();
      releaseModalKeyboard();
    }
  });
  packPiecesInp.addEventListener("input", () => {
    lastConfPieces = packPiecesInp.value;
    packPiecesInp.classList.remove("invalid");
    syncPreview();
  });
  packPiecesInp.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      e.preventDefault();
      packPiecesInp.blur();
      releaseModalKeyboard();
    }
  });

  // Inline create new category
  let lastValidCat = selectedCategory;
  $("#prodCategory").addEventListener("change", () => {
    const val = $("#prodCategory").value;
    if (val === "__new__") {
      setDropdownValue("prodCategory", lastValidCat);
      openInlineCategoryCreator(pendingCatList, (newCat) => {
        pendingCatList.push(newCat);
        const menu = $("#prodCategoryMenu");
        const emptyMsg = menu.querySelector(".filter-empty-msg");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "custom-dropdown-option";
        btn.setAttribute("role", "option");
        btn.dataset.dropdownId = "prodCategory";
        btn.dataset.value = newCat.id;
        btn.dataset.label = newCat.name;
        btn.textContent = newCat.name;
        menu.insertBefore(btn, emptyMsg || null);
        setDropdownValue("prodCategory", newCat.id);
        lastValidCat = newCat.id;
        syncPreview();
      });
    } else {
      lastValidCat = val;
      $("#prodCategoryTrigger")?.classList.remove("invalid");
      syncPreview();
    }
  });

  // Store price checkboxes & inputs
  document.querySelectorAll("[data-store-check]").forEach((cb) => {
    cb.addEventListener("change", () => {
      const sid = cb.dataset.storeCheck;
      const row = cb.closest(".store-price-row");
      const wrap = $("#priceField-" + sid);
      const prInp = $("#price-" + sid);
      row?.classList.toggle("is-active", cb.checked);
      wrap?.classList.toggle("hidden", !cb.checked);
      if (!cb.checked && prInp) {
        prInp.value = "";
        prInp.classList.remove("invalid");
        resetGlobalInputUndoBaseline(prInp, "");
      }
      syncPreview();
      if (cb.checked && prInp) {
        requestAnimationFrame(() => {
          prInp.focus();
          try { prInp.select(); } catch (_) {}
        });
      }
    });
  });
  document.querySelectorAll(".price-input").forEach((inp) => {
    bindNumericValidation(inp, { type: "decimal", max: 9999.99, maxDecimals: 2 });
    selectAllOnFocus(inp);
    inp.addEventListener("input", syncPreview);
    inp.addEventListener("blur", () => {
      const c = eurosFromInput(inp.value);
      if (c !== null && !Number.isNaN(c)) inp.value = fmtPrice(c);
      syncPreview();
    });
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.keyCode === 13) {
        e.preventDefault();
        inp.blur();
        releaseModalKeyboard();
      }
    });
  });

  // Tap fuori dalle caselle di testo -> conferma/blur immediato su mobile (senza interferire con bottoni o menu a tendina)
  $("#productForm")?.addEventListener("pointerdown", (e) => {
    const active = document.activeElement;
    if (active && active.matches("input, textarea") && !e.target.closest("input, textarea, .input-undo-x, .input-clear-btn, .search-clear, button, .custom-dropdown, .store-filter-wrap")) {
      active.blur();
    }
  });

  // Optional add-to-list wiring
  if (showAddToListCard) {
    const addCb = $("#addNewProdToList");
    const addCheckedCb = $("#addNewProdChecked");
    const addDet = $("#addNewProdDetails");
    const addStoreInp = $("#addNewProdStore");
    const addQtyInp = $("#addNewProdQty");
    const addDiscInp = $("#addNewProdDiscount");
    const addClearDiscBtn = $("#addNewProdClearDiscBtn");
    const addFreeCb = $("#addNewProdFreeOffer");

    bindNumericValidation(addQtyInp, () => {
      const su = salesUnitForPackaging(packInp.value, packUnitInp.value);
      const isInt = packInp.value === "confezione" || su === "pz";
      return isInt ? { type: "int", min: 1, max: 9999 } : { type: "decimal", max: 9999, maxDecimals: 3 };
    });
    bindNumericValidation(addDiscInp, { type: "decimal", max: 9999.99, maxDecimals: 2 });

    selectAllOnFocus(addQtyInp);
    selectAllOnFocus(addDiscInp);
    let addDiscUserTouched = false;
    const applyArchivedPromoToAddField = () => {
      if (!addDiscInp || addFreeCb?.checked) return;
      const sid = addStoreInp?.value || "";
      if (!sid) {
        addDiscInp.value = "";
        addDiscInp.classList.remove("invalid");
        return;
      }
      const nextPromo = resolveArchivedPromoMinor(archivedPromoByStore, sid, getSelectedAddStoreListMinor());
      addDiscInp.value = fmtPrice(nextPromo);
      addDiscInp.classList.remove("invalid");
    };
    addCb.addEventListener("change", () => {
      addDet.classList.toggle("hidden", !addCb.checked);
      if (addCb.checked && !addDiscUserTouched && !addFreeCb?.checked) {
        applyArchivedPromoToAddField();
      }
      syncPreview();
    });
    addCheckedCb?.addEventListener("change", syncPreview);
    addStoreInp?.addEventListener("change", () => {
      addDiscUserTouched = false;
      if (addCb.checked && !addFreeCb?.checked) {
        applyArchivedPromoToAddField();
      }
      syncPreview();
    });
    $("#addNewProdQtyMinus").addEventListener("click", () => {
      const su = salesUnitForPackaging(packInp.value, packUnitInp.value);
      const stepU = packInp.value === "confezione" || su === "pz" ? "pz" : su;
      const cur = parseQty(addQtyInp.value);
      const next = quantityStepValue(Number.isFinite(cur) && cur > 0 ? cur : 1, stepU, -1);
      addQtyInp.value = fmtQtyUnit(next, stepU);
      syncPreview();
    });
    $("#addNewProdQtyPlus").addEventListener("click", () => {
      const su = salesUnitForPackaging(packInp.value, packUnitInp.value);
      const stepU = packInp.value === "confezione" || su === "pz" ? "pz" : su;
      const cur = parseQty(addQtyInp.value);
      const next = quantityStepValue(Number.isFinite(cur) && cur > 0 ? cur : 1, stepU, 1);
      addQtyInp.value = fmtQtyUnit(next, stepU);
      syncPreview();
    });
    addQtyInp.addEventListener("input", syncPreview);
    addQtyInp.addEventListener("blur", syncPreview);
    addQtyInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.keyCode === 13) {
        e.preventDefault();
        addQtyInp.blur();
        releaseModalKeyboard();
      }
    });
    const commitDiscountInput = () => {
      const c = eurosFromInput(addDiscInp.value);
      if (c !== null && !Number.isNaN(c)) addDiscInp.value = fmtPrice(c);
      syncPreview();
    };
    addDiscInp.addEventListener("input", () => {
      addDiscUserTouched = true;
      syncPreview();
    });
    addDiscInp.addEventListener("blur", commitDiscountInput);
    addDiscInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.keyCode === 13) {
        e.preventDefault();
        commitDiscountInput();
        addDiscInp.blur();
        releaseModalKeyboard();
      }
    });
    if (addClearDiscBtn) {
      let lastClrDisc = 0;
      const doClearDisc = (e) => {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        if (addFreeCb.checked) return;
        const t = Date.now();
        if (t - lastClrDisc < 220) return;
        lastClrDisc = t;
        addDiscUserTouched = true;
        addDiscInp.value = "";
        syncPreview();
      };
      addClearDiscBtn.addEventListener("touchstart", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
      addClearDiscBtn.addEventListener("mousedown", (e) => e.preventDefault());
      addClearDiscBtn.addEventListener("pointerdown", doClearDisc);
      addClearDiscBtn.addEventListener("click", doClearDisc);
    }
    addFreeCb.addEventListener("change", () => {
      addDiscInp.disabled = addFreeCb.checked;
      if (addClearDiscBtn) addClearDiscBtn.disabled = addFreeCb.checked;
      if (addFreeCb.checked) addDiscInp.value = "";
      syncPreview();
    });
  }

  const cancelAction = async () => {
    if (typeof returnFn === "function") {
      state.productReturnFn = null;
      await returnFn({ saved: false });
      return;
    }
    goBack(returnPage === "list" ? "list" : "catalog");
  };

  if (showEditModeSwitch) {
    const modeBox = $("#prodModeSwitchBox");
    const modeHint = $("#prodModeNewHint");
    const applySaveMode = (nextMode) => {
      saveMode = nextMode === "new" ? "new" : "edit";
      const isNewMode = saveMode === "new";
      $("#prodModeSeg")?.querySelectorAll("[data-prod-mode]").forEach((opt) => {
        const act = opt.dataset.prodMode === saveMode;
        opt.classList.toggle("is-selected", act);
        const r = opt.querySelector('input[type="radio"]');
        if (r) r.checked = act;
      });
      modeBox?.classList.toggle("is-new-mode", isNewMode);
      modeHint?.classList.toggle("hidden", !isNewMode);
      updateHeader(
        isNewMode ? "Salva nuovo articolo" : "Modifica articolo",
        isNewMode ? "da articolo esistente" : "Anagrafica e prezzi"
      );
      if (saveBtn) {
        saveBtn.classList.toggle("btn-create-new", isNewMode);
        saveBtn.classList.toggle("btn-primary", !isNewMode);
        saveBtn.innerHTML = isNewMode ? `${ICONS.plusCircle}<span>Salva nuovo</span>` : "Salva modifiche";
      }
    };
    $("#prodModeSeg")?.querySelectorAll('input[name="prodSaveMode"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        if (radio.checked) applySaveMode(radio.value);
      });
    });
  }

  $("#prodCancelBtn")?.addEventListener("click", cancelAction);
  $("#prodSaveBtn")?.addEventListener("click", () => saveProductForm({ productId, returnPage, returnCategoryId, returnFn, pendingCatList, initialOverride, deferCommit: isDeferred, saveAsNew: !!forceSaveAsNew || saveMode === "new" }));

  syncPreview();
  fitStoreChipLabels($("#productStoreFields"));
}

function openInlineCategoryCreator(existingPending, onCreated) {
  const submit = async () => {
    const name = ($("#newCatName")?.value || "").trim().toLocaleUpperCase("it");
    if (!name) { showToast("Inserisci il nome del reparto."); return; }
    if (name.length > 25) { showToast("Massimo 25 caratteri."); return; }
    const n = norm(name);
    if ((await getAll("categories")).some((c) => c.nameNormalized === n) || existingPending.some((c) => c.nameNormalized === n)) {
      showToast("Reparto gi\xE0 presente.");
      return;
    }
    const pendingCat = { id: `__pending_cat__:${uuid()}`, name, nameNormalized: n, isPending: true };
    closeModal(false);
    onCreated(pendingCat);
  };
  modal(
    "Nuovo reparto",
    `<div class="field" style="margin-bottom:0"><label for="newCatName">Nome reparto <span class="label-hint">(max 25)</span></label><input id="newCatName" type="text" maxlength="25" enterkeyhint="done" placeholder="Es. FRUTTA" autocapitalize="characters"></div>`,
    [
      { label: "Chiudi", class: "btn-plain", action: () => closeModal(false) },
      { id: "inlineCatCreateBtn", label: "Crea reparto", class: "btn-primary", disabled: true, action: submit }
    ],
    { alignTop: true, blueHeader: true, closeButton: true, backdropClose: false }
  );
  const inp = $("#newCatName");
  const createBtn = $("#inlineCatCreateBtn");
  const syncCreateBtn = () => { if (createBtn) createBtn.disabled = !(inp?.value || "").trim(); };
  forceUppercaseInput(inp);
  if (inp) inp.dataset.undoInitial = "";
  inp?.addEventListener("input", syncCreateBtn);
  syncCreateBtn();
  inp?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) { e.preventDefault(); submit(); }
  });
  setTimeout(() => inp?.focus(), 60);
}

export async function commitProductPayload(payload) {
  if (!payload || !payload.product) return null;
  let resolvedCategoryId = payload.product.categoryId;
  if (payload.pendingCategory) {
    const dbCats = await getAll("categories");
    const existingCat = dbCats.find((x) => x.nameNormalized === payload.pendingCategory.nameNormalized);
    if (existingCat) resolvedCategoryId = existingCat.id;
    else {
      const { category: createdCat } = await createCategoryRecord(payload.pendingCategory.name);
      resolvedCategoryId = createdCat.id;
    }
  }
  const prod = { ...payload.product, categoryId: resolvedCategoryId, updatedAt: now() };
  const targetProductId = payload.targetProductId || null;
  const relinkMatch = payload.relinkMatch || null;
  const relinkReceipts = Array.isArray(payload.relinkReceipts) ? payload.relinkReceipts : [];
  const selected = Array.isArray(payload.selectedStores) ? payload.selectedStores : [];
  const priceRecords = Array.isArray(payload.priceRecords) ? payload.priceRecords : [];

  const [existingAssociations, existingPrices, existingListItems, existingSavedLists, allTombstones] = await Promise.all([
    getAll("productStores"),
    getAll("productPrices"),
    targetProductId ? getAll("shoppingListItems") : Promise.resolve([]),
    targetProductId ? getAll("savedLists") : Promise.resolve([]),
    relinkMatch ? getAll("tombstones") : Promise.resolve([])
  ]);

  const txStores = targetProductId
    ? ["products", "productStores", "productPrices", "shoppingListItems", "savedLists"]
    : (relinkMatch ? ["products", "productStores", "productPrices", "archivedReceipts", "tombstones"] : ["products", "productStores", "productPrices"]);

  const tx = state.db.transaction(txStores, "readwrite");
  tx.objectStore("products").put(prod);
  const ps = tx.objectStore("productStores"), pp = tx.objectStore("productPrices");
  for (const x of existingAssociations) if (x.productId === prod.id) ps.delete(x.id);
  for (const x of existingPrices) if (x.productId === prod.id) pp.delete(x.id);
  for (const sid of selected) ps.put({ id: uuid(), productId: prod.id, storeId: sid, createdAt: now() });
  for (const pr of priceRecords) pp.put({ id: uuid(), productId: prod.id, storeId: pr.storeId, amountMinor: pr.amountMinor, currency: "EUR", updatedAt: now() });

  if (relinkMatch) {
    deleteStaleTombstonesInTx(tx, "product", [prod.id], allTombstones);
    unifyOrphanProductIdsInTx(tx, prod.id, relinkMatch.orphanIds, relinkReceipts);
  }

  if (targetProductId && prod.unit === "pz") {
    const sli = tx.objectStore("shoppingListItems");
    for (const it of existingListItems) {
      if (it.productId === prod.id && !Number.isInteger(it.quantity)) {
        const nextQty = Math.max(1, Math.round(it.quantity));
        const nextManualAmt = it.manualUnitPriceMinor !== undefined && it.manualUnitPriceMinor !== null
          ? Math.round(it.manualUnitPriceMinor * nextQty)
          : it.manualAmountMinor;
        sli.put({ ...it, quantity: nextQty, manualAmountMinor: nextManualAmt, updatedAt: now() });
      }
    }
    const sls = tx.objectStore("savedLists");
    for (const sl of existingSavedLists) {
      let changed = false;
      const nextItems = (sl.items || []).map((it) => {
        if (it.productId === prod.id && !Number.isInteger(it.quantity)) {
          changed = true;
          const nextQty = Math.max(1, Math.round(it.quantity));
          const nextManualAmt = it.manualUnitPriceMinor !== undefined && it.manualUnitPriceMinor !== null
            ? Math.round(it.manualUnitPriceMinor * nextQty)
            : it.manualAmountMinor;
          return { ...it, quantity: nextQty, manualAmountMinor: nextManualAmt };
        }
        return it;
      });
      if (changed) sls.put({ ...sl, items: nextItems, updatedAt: now() });
    }
  }

  await txDone(tx);
  return prod;
}

async function saveProductForm({ productId, returnPage, returnCategoryId, returnFn, pendingCatList, initialOverride, deferCommit, saveAsNew }) {
  const updatingPendingNew = !saveAsNew && !!initialOverride?.saveAsNew;
  const effectiveSaveAsNew = !!saveAsNew || updatingPendingNew;
  const targetProductId = effectiveSaveAsNew ? null : productId;
  const isNew = !targetProductId;

  $("#prodBrand")?._commitSuggestion?.();
  const itemName = ($("#prodItemName")?.value || "").trim().replace(/\s+/g, " ");
  const brand = ($("#prodBrand")?.value || "").trim().replace(/\s+/g, " ").toLocaleUpperCase("it");
  const packaging = $("#prodPackaging")?.value || "confezione";
  const packUnit = $("#prodPackUnit")?.value || "kg";
  const isConfPz = packaging === "confezione" && isPiecePackUnit(packUnit);
  const packPiecesRaw = packaging === "confezione" ? ($("#prodPackPieces")?.value || "").trim() : "";
  const packPiecesParsed = packaging === "confezione" ? parsePackPieces(packPiecesRaw) : null;
  const packPiecesBad = packaging === "confezione" && Number.isNaN(packPiecesParsed);
  const packPiecesValidInt = Number.isInteger(packPiecesParsed) && packPiecesParsed >= 1 && packPiecesParsed <= 9999 ? packPiecesParsed : null;

  const packQtyRaw = packaging === "sfuso"
    ? (isPiecePackUnit(packUnit) ? "1" : "1,000")
    : (isConfPz ? (packPiecesValidInt ? String(packPiecesValidInt) : "") : ($("#prodPackQty")?.value || "").trim());
  const packQty = packaging === "sfuso"
    ? 1
    : (isConfPz ? (packPiecesValidInt || null) : parseQty(packQtyRaw));
  const packPieces = isConfPz ? null : packPiecesValidInt;
  const categoryId = $("#prodCategory")?.value || "";
  const addToList = !!$("#addNewProdToList")?.checked;
  const addChecked = !!$("#addNewProdChecked")?.checked;

  const itemNameMiss = !itemName || itemName.length > PROD_NAME_MAX;
  const brandBad = brand.length > PROD_BRAND_MAX;
  const catMiss = !categoryId || categoryId === "__new__";
  const packQtyBad = packaging === "confezione" && !isConfPz && (!packQtyRaw || !packQtyValid(packQty, packUnit));

  if (itemNameMiss || brandBad || catMiss || packQtyBad || packPiecesBad) {
    $("#prodItemName")?.classList.toggle("invalid", itemNameMiss);
    $("#prodBrand")?.classList.toggle("invalid", brandBad);
    $("#prodCategoryTrigger")?.classList.toggle("invalid", catMiss);
    $("#prodPackQty")?.classList.toggle("invalid", packQtyBad);
    $("#prodPackPieces")?.classList.toggle("invalid", packPiecesBad);
    if (itemNameMiss) showToast("Inserisci il nome.");
    else if (catMiss) showToast("Seleziona un reparto.");
    else if (packQtyBad) showToast("Inserisci un contenuto netto valido.");
    else if (packPiecesBad) showToast("Nr. Pezzi/Confezione non valido.");
    else showToast("Controlla i campi evidenziati.");
    return;
  }

  const name = composeProductDescription(itemName, brand, packQty, packUnit, true, packaging, packPieces);
  const unit = salesUnitForPackaging(packaging, packUnit);

  const selected = [...document.querySelectorAll("[data-store-check]:checked")].map((x) => x.dataset.storeCheck);
  const priceRecords = [];
  for (const sid of selected) {
    const v = $("#price-" + sid)?.value ?? "";
    const amount = eurosFromInput(v);
    if (Number.isNaN(amount)) { showToast("Controlla i prezzi inseriti."); return; }
    if (amount !== null) priceRecords.push({ storeId: sid, amountMinor: amount });
  }

  let addQty = 1;
  let addDiscountUnitMinor = null;
  if (addToList) {
    const rawQty = ($("#addNewProdQty")?.value || "1").trim();
    addQty = parseQty(rawQty);
    const isIntAdd = isConfezionePackaging(packaging, unit) || unit === "pz";
    if (!qtyValid(addQty, unit, packaging)) {
      showToast(isIntAdd ? "Quantit\xE0 lista: numero intero da 1 a 9999." : "Quantit\xE0 lista non valida.");
      return;
    }
    if ($("#addNewProdFreeOffer")?.checked) {
      addDiscountUnitMinor = 0;
    } else {
      const discMinor = eurosFromInput(($("#addNewProdDiscount")?.value || "").trim());
      if (Number.isNaN(discMinor)) { showToast("Controlla il prezzo scontato."); return; }
      const addStoreEl = $("#addNewProdStore");
      const targetAddStoreId = addStoreEl ? (addStoreEl.value || null) : (selected.length === 1 ? selected[0] : null);
      const listRec = targetAddStoreId ? priceRecords.find((pr) => pr.storeId === targetAddStoreId) : null;
      if (discMinor !== null && listRec && discMinor >= listRec.amountMinor) {
        $("#addNewProdDiscount")?.classList.add("invalid");
        await alertDiscountPriceInvalid(listRec.amountMinor);
        $("#addNewProdDiscount")?.focus();
        return;
      }
      addDiscountUnitMinor = discMinor !== null && discMinor > 0 ? discMinor : null;
    }
  }

  const products = await getAll("products");
  if (products.some((x) => x.id !== targetProductId && x.nameNormalized === norm(name))) {
    showToast("Esiste gi\xE0 un articolo identico nel catalogo.");
    return;
  }

  const existing = targetProductId ? await getOne("products", targetProductId) : null;
  const roundedPackQty = Number.isFinite(packQty) && packQty > 0 ? Math.round(packQty * 1e3) / 1e3 : null;

  if (existing) {
    const prevF = extractProductFields(existing);
    const prevPackQty = prevF.packaging === "sfuso" ? 1 : (Number.isFinite(Number(existing.packQty)) ? Math.round(Number(existing.packQty) * 1e3) / 1e3 : null);
    const formatChanged = prevF.packaging !== packaging || prevF.packUnit !== packUnit || existing.unit !== unit || (packaging === "confezione" && prevPackQty !== roundedPackQty);
    if (formatChanged) {
      const archivedCount = await countArchivedReceiptsForProduct(targetProductId);
      if (archivedCount > 0) {
        const proceed = await confirmDialog(
          "Modifica formato articolo",
          `Questo articolo \xE8 presente in <strong>${archivedCount} ${archivedCount === 1 ? "spesa archiviata" : "spese archiviate"}</strong>.<br><br>Per un formato diverso \xE8 consigliabile creare un nuovo articolo (es. con <strong>Salva nuovo</strong>). Vuoi modificare comunque l'articolo esistente?`,
          "Modifica comunque",
          { cancelFirst: true, confirmClass: "btn-primary", blueHeader: true }
        );
        if (!proceed) return;
      }
    }
  }

  const pendingCat = (pendingCatList || []).find((x) => x.id === categoryId) || null;
  let relinkMatch = null;
  let relinkReceipts = [];
  if (isNew) {
    relinkReceipts = await getAll("archivedReceipts");
    const candidate = findOrphanProductMatch({ itemName, brand, packaging, packUnit, packQty: roundedPackQty }, products, relinkReceipts);
    if (candidate) {
      const dpPrev = productDisplayParts({ itemName, brand, packaging, packUnit, packQty: roundedPackQty, packPieces, unit, name });
      const yesRelink = await promptArchiveRelink({
        entityLabel: "L'articolo",
        entityName: [dpPrev.title, dpPrev.brand].filter(Boolean).join(" ") || name,
        receiptCount: candidate.receiptCount
      });
      if (yesRelink) relinkMatch = candidate;
    }
  }

  const prodDraft = {
    id: targetProductId || (relinkMatch ? relinkMatch.primaryId : (updatingPendingNew && initialOverride?.product?.id ? initialOverride.product.id : uuid())),
    name,
    nameNormalized: norm(name),
    itemName,
    brand,
    packaging,
    packUnit,
    packQty: roundedPackQty,
    packPieces,
    categoryId,
    unit,
    createdAt: existing?.createdAt || initialOverride?.product?.createdAt || now(),
    updatedAt: now()
  };

  const payload = {
    targetProductId,
    saveAsNew: effectiveSaveAsNew,
    product: prodDraft,
    selectedStores: selected,
    priceRecords,
    pendingCategory: pendingCat,
    pendingCategories: pendingCatList || [],
    relinkMatch,
    relinkReceipts
  };

  if (deferCommit && typeof returnFn === "function") {
    state.productReturnFn = null;
    await returnFn({ saved: true, deferred: true, saveAsNew: effectiveSaveAsNew, product: prodDraft, pendingProductSave: payload });
    return;
  }

  const prod = await commitProductPayload(payload);
  let addedToList = false;
  if (addToList) {
    const curListItems = await activeItems();
    const existingListItem = curListItems.find((i) => i.productId === prod.id);
    const addStoreEl = $("#addNewProdStore");
    const targetStoreId = addStoreEl ? (addStoreEl.value || null) : (selected.length === 1 ? selected[0] : null);
    const manualAmountMinor = addDiscountUnitMinor !== null ? Math.round(addDiscountUnitMinor * addQty) : null;
    if (!existingListItem) {
      await actuallyAddItem(prod.id, targetStoreId, addQty, manualAmountMinor, addDiscountUnitMinor, addChecked);
      addedToList = true;
    } else {
      await putOne("shoppingListItems", {
        ...existingListItem,
        storeId: targetStoreId,
        quantity: addQty,
        manualAmountMinor,
        manualUnitPriceMinor: addDiscountUnitMinor,
        checked: addChecked,
        updatedAt: now()
      });
      addedToList = true;
    }
  }

  const msg = isNew
    ? (addedToList ? "Articolo creato e aggiunto alla lista" : "Articolo aggiunto al catalogo")
    : (addedToList ? "Articolo aggiornato e aggiunto alla lista" : "Articolo aggiornato");

  if (typeof returnFn === "function") {
    state.productReturnFn = null;
    await returnFn({ saved: true, saveAsNew: effectiveSaveAsNew, product: prod });
    showToast(msg);
    return;
  }

  if (returnPage === "categoryDetail" && returnCategoryId) {
    state.detailCategoryId = returnCategoryId;
    setPage("categoryDetail", { remember: false });
    showToast(msg);
  } else if (returnPage === "list") {
    if (isNew && !addToList) {
      setPage("list", { clearStack: true });
      await openNewListItemEditor(prod.id);
    } else {
      setPage("list", { clearStack: true });
      showToast(msg);
    }
  } else {
    state.catalogTab = "products";
    setPage("catalog", { clearStack: true });
    showToast(msg);
  }
}
