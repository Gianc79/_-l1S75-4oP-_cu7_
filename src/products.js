// Gestione catalogo articoli e modulo creazione/modifica prodotto
import { state } from "./state.js";
import { PROD_BRAND_MAX, PROD_CONFEZIONE_UNITS, PROD_LENGTH_UNITS, PROD_NAME_MAX, PROD_SFUSO_UNITS, PROD_VOLUME_UNITS, PROD_WEIGHT_UNITS, SVG_CIRCLED_PLUS, SVG_CIRCLE_X, SVG_FILTER_CLEAR, TRASH_OFFICE, infoBtn } from "./data.js";
import { $, composeProductDescription, displayUnit, esc, eurosFromInput, extractProductFields, filterBySearch, fitStoreChipLabels, fmtQtyUnit, formatPackQtyValue, formatProductNetParts, formatTitleWithNetHtml, isLengthPackUnit, isPiecePackUnit, isVolumePackUnit, isWeightPackUnit, norm, now, packQtyPlaceholderFor, packQtyValid, parsePackPieces, parseQty, productDisplayParts, productSearchText, qtyValid, quantityStepValue, salesUnitForPackaging, storeChipHtml, storeHasColors, storesDescFor, uuid } from "./calculations.js";
import { activeItems, allCategoriesSorted, allProductsSorted, allStoresSorted, categoryMap, getAll, getOne, putOne, settings, storeIdsForProduct, txDone } from "./storage.js";
import { attachSearchClear, bindSwipeDelete, closeModal, confirmDialog, customDropdown, forceUppercaseInput, infoPop, modal, releaseModalKeyboard, selectAllOnFocus, setDropdownValue, showToast, singleFilterHtml, swipeWrap, tipBtn, updateSingleFilterUI, wireCustomDropdown, wireSingleFilter } from "./ui.js";
import { actuallyAddItem, openAddItem, openNewListItemEditor, renderList } from "./shoppingList.js";
import { createCategoryRecord, openCategoryForm, openCategoryProductPicker, renderCategories } from "./categories.js";
import { countArchivedReceiptsForProduct, deleteStaleTombstonesInTx, findOrphanProductMatch, prepareFrozenReceiptsForProductDelete, promptArchiveRelink, unifyOrphanProductIdsInTx } from "./archive.js";
import { render } from "./router.js";

export async function renderProducts() {
  const [products, cats, catList, stores2, assoc] = await Promise.all([
    allProductsSorted(),
    categoryMap(),
    allCategoriesSorted(),
    allStoresSorted(),
    getAll("productStores")
  ]);
  const prodStoreMap = new Map();
  for (const a of assoc) {
    let s = prodStoreMap.get(a.productId);
    if (!s) {
      s = new Set();
      prodStoreMap.set(a.productId, s);
    }
    s.add(a.storeId);
  }
  const hasInStore = (p, sid) => {
    if (!sid) return true;
    const s = prodStoreMap.get(p.id);
    if (sid === "__none__") return !s || s.size === 0;
    return !!s && s.has(sid);
  };
  const pv = state.productsView;
  if (typeof pv.store !== "string" || (pv.store !== "all" && pv.store !== "__none__" && !stores2.some((x) => x.id === pv.store))) pv.store = "all";
  if (typeof pv.cat !== "string" || (pv.cat !== "all" && pv.cat !== "__none__" && !catList.some((c) => c.id === pv.cat))) pv.cat = "all";
  const matchesStore = (p, sid) => sid === "all" || hasInStore(p, sid);
  const matchesCat = (p, cid) => cid === "all" || (cid === "__none__" ? !p.categoryId : p.categoryId === cid);
  const computeOpts = () => {
    const storeVal = pv.store, catVal = pv.cat;
    const storeOpts = [{ id: "__none__", label: "Senza supermercato", html: '<span style="font-style:italic">Senza supermercato</span>' }].concat(stores2.map((x) => ({ id: x.id, label: x.name, html: storeHasColors(x) ? storeChipHtml(x) : "" }))).map((o) => ({
      ...o,
      disabled: o.id !== storeVal && !products.some((p) => hasInStore(p, o.id) && matchesCat(p, catVal))
    }));
    const catOpts = [{ id: "__none__", label: "Senza reparto", html: '<span style="font-style:italic">Senza reparto</span>' }].concat(catList.map((c) => ({ id: c.id, label: c.name }))).map((o) => ({
      ...o,
      disabled: o.id !== catVal && !products.some((p) => matchesStore(p, storeVal) && (o.id === "__none__" ? !p.categoryId : p.categoryId === o.id))
    }));
    return { storeOpts, catOpts, showAllStores: storeVal === "all", showAllCats: catVal === "all", allStoresDisabled: storeOpts.every((o) => o.disabled), allCatsDisabled: catOpts.every((o) => o.disabled) };
  };
  let curOpts = computeOpts();
  $("#appMain").innerHTML = `<div class="toolbar"><div class="title-row"><h1>Articoli</h1><span class="title-count-badge" id="productsCount">${products.length}</span>${infoBtn}</div><button type="button" class="header-icon trash-mini" id="delAllProductsBtn" aria-label="Elimina tutti gli articoli" title="Elimina tutti gli articoli">${TRASH_OFFICE}</button></div>${infoPop("Crea e gestisci il database dei tuoi articoli.<br>Per eliminare un singolo articolo, scorri il relativo riquadro verso destra.")}<div class="sticky-action-wrap"><button class="btn btn-primary btn-block" id="newProductBtn">${SVG_CIRCLED_PLUS}<span>Crea un nuovo articolo</span></button></div><div class="prod-filters-box prod-filters-split"><div class="prod-filters-head"><button type="button" class="filter-clear" id="resetProdFilters" aria-label="Azzera tutti i filtri" title="Azzera tutti i filtri">${SVG_FILTER_CLEAR}</button></div><div class="prod-filters-grid">${singleFilterHtml({ id: "prodFilterStore", allLabel: "Tutti i supermercati", options: curOpts.storeOpts, selectedValue: pv.store, allDisabled: curOpts.allStoresDisabled, searchMaxLength: 20, searchUppercase: true })}${singleFilterHtml({ id: "prodFilterCat", allLabel: "Tutti i reparti", options: curOpts.catOpts, selectedValue: pv.cat, allDisabled: curOpts.allCatsDisabled, searchMaxLength: 25, searchUppercase: true })}</div></div><div class="products-search-sticky"><div class="search-wrap"><input type="search" class="search-input" id="productsSearch" maxlength="25" placeholder="Cerca articolo o marca..." aria-label="Cerca articolo o marca" autocomplete="off"></div></div><div id="productsList"></div>`;
  const d = $("#delAllProductsBtn");
  const scopeOf = () => products.filter((x) => matchesStore(x, pv.store) && matchesCat(x, pv.cat));
  const filteredOf = () => filterBySearch(scopeOf(), pv.q, productSearchText);
  const paint = () => {
    curOpts = computeOpts();
    pv.q = $("#productsSearch").value;
    const filtered = filteredOf();
    const isAnyFilter = !curOpts.showAllCats || !curOpts.showAllStores || !!pv.q.trim();
    d.disabled = !filtered.length;
    d.classList.toggle("dim", !filtered.length);
    const delLbl = isAnyFilter ? "Elimina gli articoli filtrati" : "Elimina tutti gli articoli";
    d.title = delLbl;
    d.setAttribute("aria-label", delLbl);
    updateSingleFilterUI("prodFilterStore", { allLabel: "Tutti i supermercati", options: curOpts.storeOpts, selectedValue: pv.store, allDisabled: curOpts.allStoresDisabled });
    updateSingleFilterUI("prodFilterCat", { allLabel: "Tutti i reparti", options: curOpts.catOpts, selectedValue: pv.cat, allDisabled: curOpts.allCatsDisabled });
    {
      const rf = $("#resetProdFilters");
      const storeFiltered = !curOpts.allStoresDisabled && !curOpts.showAllStores;
      const catFiltered = !curOpts.allCatsDisabled && !curOpts.showAllCats;
      const act = !!(storeFiltered || catFiltered || (pv.q && pv.q.trim()));
      rf.disabled = !act;
      rf.classList.toggle("dim", !act);
    }
    $("#productsCount").textContent = String(filtered.length);
    $("#productsList").innerHTML = filtered.length ? filtered.map((p) => {
      const dp = productDisplayParts(p);
      const brandRow = dp.brand ? `<span class="row-brand">${esc(dp.brand)}</span>` : '<span class="row-brand is-empty" aria-hidden="true">&nbsp;</span>';
      const catLabel = cats[p.categoryId]?.name || "Senza reparto";
      const catHtml = p.categoryId && cats[p.categoryId] ? esc(catLabel) : `<span class="it">${esc(catLabel)}</span>`;
      return swipeWrap(`<div class="list-row compact prod-card-row" data-delete-product="${p.id}"><button type="button" class="row-button" style="text-align:left" data-product="${p.id}"><span class="item-top-row"><span class="row-name">${dp.titleHtml}</span><span class="row-qty">${esc(displayUnit(p))}</span></span>${brandRow}<span class="product-meta">${catHtml}</span></button></div>`, "swipe-compact");
    }).join("") : '<div class="empty">Nessun articolo. Puoi crearne uno con il pulsante qui sopra.</div>';
    $("#productsList").querySelectorAll("[data-product]").forEach((b) => b.addEventListener("click", () => openProductForm(b.dataset.product, "products")));
    bindSwipeDelete($("#productsList"), "[data-delete-product]", async (row) => {
      const pid = row.dataset.deleteProduct;
      const [p, archivedCount] = await Promise.all([getOne("products", pid), countArchivedReceiptsForProduct(pid)]);
      if (!p) return false;
      const dpDel = productDisplayParts(p);
      const delLabel = [dpDel.title, dpDel.brand].filter(Boolean).join(" ") || p.name;
      const archNote = archivedCount > 0
        ? `<br>Presente in <strong>${archivedCount} ${archivedCount === 1 ? "spesa archiviata" : "spese archiviate"}</strong>, che verr${archivedCount === 1 ? "\xE0" : "anno"} comunque conservat${archivedCount === 1 ? "a" : "e"}.`
        : "";
      const yes = await confirmDialog("Elimina articolo", `L\u2019articolo \u201C${esc(delLabel)}\u201D verr\xE0 rimosso definitivamente dal database.${archNote}<br>Procedere comunque?`, "Elimina", { closeButton: false, backdropClose: false });
      if (!yes) return false;
      const [associations, prices, items, allCats, receipts] = await Promise.all([
        getAll("productStores"),
        getAll("productPrices"),
        getAll("shoppingListItems"),
        getAll("categories"),
        getAll("archivedReceipts")
      ]);
      const cMap = Object.fromEntries(allCats.map((c) => [c.id, c]));
      const frozenReceipts = prepareFrozenReceiptsForProductDelete(new Set([pid]), { [pid]: p }, cMap, receipts);
      const snapPs = associations.filter((x) => x.productId === pid);
      const snapPp = prices.filter((x) => x.productId === pid);
      const snapIts = items.filter((x) => x.productId === pid);
      const tombId = uuid();
      const tx = state.db.transaction(["products", "productStores", "productPrices", "shoppingListItems", "archivedReceipts", "tombstones"], "readwrite");
      tx.objectStore("products").delete(pid);
      for (const x of snapPs) tx.objectStore("productStores").delete(x.id);
      for (const x of snapPp) tx.objectStore("productPrices").delete(x.id);
      for (const x of snapIts) tx.objectStore("shoppingListItems").delete(x.id);
      for (const fr of frozenReceipts) tx.objectStore("archivedReceipts").put(fr);
      tx.objectStore("tombstones").put({ id: tombId, entityType: "product", entityId: pid, deletedAt: now(), revision: Date.now() });
      await txDone(tx);
      await renderProducts();
      showToast("Articolo eliminato");
    });
  };
  const productsSearchEl = $("#productsSearch");
  productsSearchEl.value = (pv.q || "").slice(0, 25);
  productsSearchEl.addEventListener("input", () => {
    if (productsSearchEl.value.length > 25) productsSearchEl.value = productsSearchEl.value.slice(0, 25);
    paint();
  });
  attachSearchClear(productsSearchEl, paint);
  wireSingleFilter("prodFilterStore", {
    searchMaxLength: 20,
    searchUppercase: true,
    onSelect: (val) => {
      pv.store = val || "all";
      paint();
    }
  });
  wireSingleFilter("prodFilterCat", {
    searchMaxLength: 25,
    searchUppercase: true,
    onSelect: (val) => {
      pv.cat = val || "all";
      paint();
    }
  });
  $("#resetProdFilters").onclick = () => {
    pv.store = "all";
    pv.cat = "all";
    pv.q = "";
    const sInp = $("#productsSearch");
    if (sInp) sInp.value = "";
    paint();
  };
  d.onclick = async () => {
    const targets = filteredOf();
    if (!targets.length) return;
    const qTrim = String(pv.q || "").trim();
    const isFiltered = !curOpts.showAllCats || !curOpts.showAllStores || !!qTrim;
    let dlgTitle = isFiltered ? (targets.length === 1 ? "Elimina articolo" : "Elimina articoli") : "Elimina articoli";
    let msg = "Tutti gli articoli del database verranno rimossi definitivamente.<br>Procedere comunque?";
    if (isFiltered) {
      if (targets.length === 1) {
        const dpOne = productDisplayParts(targets[0]);
        const oneLbl = [dpOne.title, dpOne.brand].filter(Boolean).join(" ") || targets[0].name;
        msg = `L\u2019articolo \u201C${esc(oneLbl)}\u201D verr\xE0 rimosso definitivamente dal database.<br>Procedere comunque?`;
      } else {
        const parts = [];
        if (!curOpts.showAllCats) {
          const cid = pv.cat;
          const cn = cid === "__none__" ? "Senza reparto" : (catList.find((c) => c.id === cid) || {}).name;
          parts.push(cid === "__none__" ? "senza reparto" : `del reparto \u201C${esc(cn)}\u201D`);
        }
        if (!curOpts.showAllStores) {
          const sid = pv.store;
          const sn = (stores2.find((x) => x.id === sid) || {}).name;
          parts.push(sid === "__none__" ? "senza supermercato" : `del supermercato \u201C${esc(sn)}\u201D`);
        }
        if (qTrim) {
          parts.push(`corrispondenti alla ricerca \u201C${esc(qTrim)}\u201D`);
        }
        msg = `I ${targets.length} articoli ${parts.join(" ")} verranno rimossi definitivamente.<br>Procedere comunque?`;
      }
    }
    if (!await confirmDialog(dlgTitle, msg, "Elimina", { backdropClose: false })) return;
    const ids = new Set(targets.map((x) => x.id));
    const [ps, pp, its, allCats, receipts] = await Promise.all([
      getAll("productStores"),
      getAll("productPrices"),
      getAll("shoppingListItems"),
      getAll("categories"),
      getAll("archivedReceipts")
    ]);
    const pMap = Object.fromEntries(targets.map((x) => [x.id, x]));
    const cMap = Object.fromEntries(allCats.map((c) => [c.id, c]));
    const frozenReceipts = prepareFrozenReceiptsForProductDelete(ids, pMap, cMap, receipts);
    const tx = state.db.transaction(["products", "productStores", "productPrices", "shoppingListItems", "archivedReceipts", "tombstones"], "readwrite");
    for (const x of targets) {
      tx.objectStore("products").delete(x.id);
      tx.objectStore("tombstones").put({ id: uuid(), entityType: "product", entityId: x.id, deletedAt: now(), revision: Date.now() });
    }
    ps.forEach((x) => {
      if (ids.has(x.productId)) tx.objectStore("productStores").delete(x.id);
    });
    pp.forEach((x) => {
      if (ids.has(x.productId)) tx.objectStore("productPrices").delete(x.id);
    });
    its.forEach((x) => {
      if (ids.has(x.productId)) tx.objectStore("shoppingListItems").delete(x.id);
    });
    for (const fr of frozenReceipts) tx.objectStore("archivedReceipts").put(fr);
    await txDone(tx);
    pv.q = "";
    await renderProducts();
    showToast(targets.length === 1 ? "Articolo eliminato" : "Articoli eliminati");
  };
  paint();
  $("#newProductBtn").addEventListener("click", () => openProductForm(null, "products"));
}

export async function openProductForm(productId, returnPage = "products", returnCategoryId = null, returnFn = null, keepCategoryId = null, pendingCats = [], initialOverride = null) {
  const [dbP, cats, ss, dbAssoc, dbPrices, allProducts, st] = await Promise.all([
    productId ? getOne("products", productId) : Promise.resolve(null),
    allCategoriesSorted(),
    allStoresSorted(),
    productId ? storeIdsForProduct(productId) : Promise.resolve([]),
    getAll("productPrices"),
    getAll("products"),
    settings()
  ]);
  const p = initialOverride?.product || dbP;
  const assoc = initialOverride
    ? (Array.isArray(initialOverride.selectedStores) ? initialOverride.selectedStores : [])
    : dbAssoc;
  const prices = initialOverride && p
    ? dbPrices
        .filter((x) => x.productId !== p.id)
        .concat((initialOverride.priceRecords || []).map((pr) => ({ productId: p.id, storeId: pr.storeId, amountMinor: pr.amountMinor })))
    : dbPrices;
  const rawPendingCats = [
    ...(Array.isArray(initialOverride?.pendingCategories) ? initialOverride.pendingCategories : []),
    ...(Array.isArray(pendingCats) ? pendingCats : [])
  ].filter((c) => c && c.id && c.name);
  const pendingCategoryList = [];
  for (const c of rawPendingCats) {
    if (!pendingCategoryList.some((x) => x.id === c.id || x.nameNormalized === c.nameNormalized)) {
      pendingCategoryList.push(c);
    }
  }
  const allCats = [...cats, ...pendingCategoryList].sort((a, b) => a.name.localeCompare(b.name, "it", { sensitivity: "base" }));
  const existingBrands = [...new Set(
    allProducts
      .map((x) => String(x.brand || "").trim().replace(/\s+/g, " ").toLocaleUpperCase("it"))
      .filter(Boolean)
  )].sort((a, b) => a.localeCompare(b, "it", { sensitivity: "base" }));
  state.editingProductId = productId;
  state.productReturnPage = returnPage;
  state.productReturnCategoryId = returnCategoryId;
  state.productReturnFn = returnFn;
  let filterPreselectedCat = "";
  let filterPreselectedStore = "";
  if (!productId) {
    const candidateCat = returnPage === "products" ? state.productsView.cat : (returnPage === "addItem" ? state.addItemViewState.cat : "");
    if (candidateCat && candidateCat !== "all" && candidateCat !== "__none__" && allCats.some((c) => c.id === candidateCat)) {
      filterPreselectedCat = candidateCat;
    }
    const candidateStore = returnPage === "products" ? state.productsView.store : (returnPage === "addItem" ? state.addItemViewState.store : "");
    if (candidateStore && candidateStore !== "all" && candidateStore !== "__none__" && ss.some((s) => s.id === candidateStore)) {
      filterPreselectedStore = candidateStore;
    }
  }
  const validKeepCat = keepCategoryId && allCats.some((c) => c.id === keepCategoryId) ? keepCategoryId : "";
  const selectedCategory = validKeepCat || p?.categoryId || returnCategoryId || filterPreselectedCat || "";
  const initFields = extractProductFields(p);
  const initialPackaging = initFields.packaging;
  const initialPackUnit = initFields.packUnit;
  const initialPackQtyStr = initialPackaging === "sfuso" ? (isPiecePackUnit(initialPackUnit) ? "1" : "1,000") : initFields.packQtyStr;
  const initialPackPiecesStr = initialPackaging === "sfuso" ? "" : (isPiecePackUnit(initialPackUnit) ? initialPackQtyStr : initFields.packPiecesStr);
  const initialSalesUnit = salesUnitForPackaging(initialPackaging, initialPackUnit);
  const netContentTipHtml = (packVal) => packVal === "sfuso"
    ? 'Riportare solo l\u2019unit\xE0 di vendita.<br>Esempi:<ul class="tip-list"><li><em>Pesce fresco:</em> "<strong>kg</strong>";</li><li><em>Uova sfuse:</em> "<strong>pz</strong>".</li></ul>'
    : 'Riportare il contenuto netto della confezione e l\u2019eventuale numero di pezzi al suo interno (pezzi/Cf).<br>Esempi:<ul class="tip-list"><li><em>Confezione da 300 g di 6 brioches:</em><br>selezionare "<strong>g</strong>", poi digitare "<strong>300</strong>" e "<strong>6</strong>" pezzi/Cf;</li><li><em>Carta da forno da 25 metri:</em><br>selezionare "<strong>m</strong>", poi digitare "<strong>25</strong>" e "<strong>1</strong>" pezzi/Cf (1 rotolo a Confezione) o lasciare vuoto.</li></ul>';
  const buildDescPreviewHtml = (itemNameVal, brandVal, packQtyVal, packUnitVal, packVal, packPiecesVal = "") => {
    const isSfuso = packVal === "sfuso";
    const { piecesPart, netPart } = formatProductNetParts(packQtyVal, packUnitVal, false, packVal, packPiecesVal);
    const line1Html = formatTitleWithNetHtml(itemNameVal, netPart, isSfuso, piecesPart);
    const line2 = String(brandVal || "").trim().replace(/\s+/g, " ").toLocaleUpperCase("it");
    return `<span class="prod-desc-line1">${line1Html || "&nbsp;"}</span><span class="prod-desc-line2">${line2 ? esc(line2) : "&nbsp;"}</span>`;
  };
  const initialDescHtml = buildDescPreviewHtml(initFields.itemName, initFields.brand, initialPackQtyStr, initialPackUnit, initialPackaging, initialPackPiecesStr);
  const initialIsPiece = isPiecePackUnit(initialPackUnit);
  const initialPiecesDisabled = initialPackaging === "sfuso" || initialIsPiece;
  const initialPiecesExpanded = !initialPiecesDisabled && Boolean(String(initialPackPiecesStr || "").trim());
  const storeIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h18l-2-5H5L3 9Z"/><path d="M5 9v10h14V9M9 19v-6h6v6"/></svg>';
  const packIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Z"/><path d="M12 12 4 7.5M12 12l8-4.5M12 12v9"/></svg>';
  const looseIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v3M5 9h14l-1.5 11h-11L5 9Z"/><circle cx="12" cy="14" r="2.2"/></svg>';
  const chevSvg = '<svg class="prod-um-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const storesDescText = storesDescFor(initialPackaging, initialPackUnit);
  const initialAddStore = st?.defaultStoreId && ss.some((s) => s.id === st.defaultStoreId)
    ? st.defaultStoreId
    : (assoc.length === 1 && ss.some((s) => s.id === assoc[0]) ? assoc[0] : "");
  const addStoreOptions = ss.map((s) => {
    const chip = storeHasColors(s) ? storeChipHtml(s) : "";
    const nameHtml = chip || `<span class="dd-opt-name">${esc(s.name)}</span>`;
    return { ...s, menuName: s.name, labelHtml: nameHtml, menuHtml: nameHtml };
  });
  const initialDisplayUnit = displayUnit(initialSalesUnit, initialPackaging);
  const addListBoxHtml = (returnPage === "editor" || returnPage === "replaceItem")
    ? ""
    : `<div class="new-prod-add-list-box" id="addNewProdListBox"><label class="check-line new-prod-add-list-opt" for="addNewProdToList"><input type="checkbox" id="addNewProdToList"><span>Aggiungi alla lista della spesa</span></label><div class="new-prod-add-fields is-inactive" id="addNewProdFields"><div class="new-prod-store-row">${customDropdown("addNewProdStore", initialAddStore, addStoreOptions, true, true)}</div><div class="new-prod-qty-row" id="addNewProdQtyRow"><label for="addNewProdQty">Quantit\xE0<br>[<span class="new-prod-qty-unit">${esc(initialDisplayUnit)}</span>]</label><div class="qty-row new-prod-qty-ctrl"><button type="button" id="addNewProdQtyMinus" aria-label="Diminuisci quantit\xE0" disabled>\u2212</button><div class="name-box"><input id="addNewProdQty" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" translate="no" spellcheck="false" value="${esc(fmtQtyUnit(1, initialSalesUnit))}" disabled readonly tabindex="-1"></div><button type="button" id="addNewProdQtyPlus" aria-label="Aumenta quantit\xE0" disabled>\uFF0B</button></div></div><div class="new-prod-discount-row manual-amount-box" id="addNewProdDiscountRow"><label for="addNewProdDiscount"><strong>Prezzo Unit.<br>SCONTATO</strong></label><div class="manual-input-wrap"><div class="name-box"><button type="button" class="manual-price-clear" id="addNewProdDiscountClear" aria-label="Cancella prezzo scontato" title="Cancella prezzo scontato" hidden>${SVG_CIRCLE_X}</button><input id="addNewProdDiscount" type="text" inputmode="decimal" enterkeyhint="done" maxlength="8" placeholder="0,00" autocomplete="off" translate="no" spellcheck="false" disabled readonly tabindex="-1"></div><span class="price-eur">\u20AC/<span class="new-prod-qty-unit">${esc(initialDisplayUnit)}</span></span></div></div><div class="new-prod-free-offer-row"><label class="check-line free-offer-opt" for="addNewProdFreeOffer"><input type="checkbox" id="addNewProdFreeOffer" disabled tabindex="-1"><span>Articolo in offerta gratuita</span></label></div></div></div>`;
  const packagingTipHtml = `<div class="info-pop tip-pop" id="prodPackagingTip" hidden><div>Alcuni esempi:</div><table class="tip-examples-table"><thead><tr><th>ARTICOLO</th><th>IMBALLO</th></tr></thead><tbody><tr><td>Patate sfuse</td><td class="tip-pack-sfuso">Sfuso (@kg)</td></tr><tr><td>Patate in rete da 2kg</td><td class="tip-pack-confezione">Confezione (2kg)</td></tr><tr><td>Uova sfuse</td><td class="tip-pack-sfuso">Sfuso (@pz)</td></tr><tr><td>Uova in cartone 6pz</td><td class="tip-pack-confezione">Confezione (6pz)</td></tr><tr><td>Cassa 6 bottiglie x 2lt</td><td class="tip-pack-confezione">Confezione (12lt)</td></tr><tr><td>Birra 3 bottiglie x 33cl</td><td class="tip-pack-confezione">Confezione (99cl)</td></tr></tbody></table></div>`;
  const body = `<div class="product-editor"><form id="productForm"><div class="product-main-card">
    ${initFields.isLegacy ? `<div class="prod-legacy-note">Articolo da versione precedente (<strong>${esc(initFields.legacyName)}</strong>): completa i campi qui sotto per uniformare la descrizione.</div>` : ""}
    <div class="field"><div class="label-row"><label for="prodCategory">Reparto</label><span class="req req-pill" id="reqCat">Obbligatorio</span></div>${customDropdown("prodCategory", selectedCategory, [{ id: "", name: "Seleziona reparto" }, { id: "__new__", name: "\uFF0B Nuovo reparto" }].concat(allCats.map((c) => ({ id: c.id, name: c.name }))), false, true, true)}</div>
    <div class="field"><div class="label-row"><div class="label-title-group"><label for="prodItemName">Nome</label>${tipBtn("prodNameTip", "Suggerimento nome articolo")}<span class="label-hint">(max ${PROD_NAME_MAX} caratteri)</span></div><span class="req req-pill" id="reqItemName">Obbligatorio</span></div><div class="info-pop tip-pop" id="prodNameTip" hidden>Inserire il nome dell\u2019articolo senza indicare la marca (es. Aceto di mele).</div><input id="prodItemName" type="text" maxlength="${PROD_NAME_MAX}" enterkeyhint="next" value="${esc(initFields.itemName)}" required autocomplete="off" placeholder="Es. Olio EVO, Detersivo Piatti"></div>
    <div class="field"><div class="label-row"><div class="label-title-group"><label for="prodBrand">Marca</label><span class="label-hint">(max ${PROD_BRAND_MAX} caratteri)</span></div></div><div class="brand-ac-wrap" id="prodBrandAcWrap"><input id="prodBrand" type="text" maxlength="${PROD_BRAND_MAX}" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="done" value="${esc(initFields.brand)}" placeholder="Digitare eventuale marca" autocomplete="off" aria-autocomplete="inline"></div></div>
    <div class="field prod-pack-field"><div class="label-row"><div class="label-title-group"><label id="prodPackagingLbl">Imballo</label>${tipBtn("prodPackagingTip", "Suggerimento imballo")}</div><span class="req req-pill" id="reqPackQty">Obbligatorio</span></div>${packagingTipHtml}<input type="hidden" id="prodPackaging" value="${esc(initialPackaging)}"><input type="hidden" id="prodPackUnit" value="${esc(initialPackUnit)}"><div class="prod-pack-multipage ${initialPackaging === "sfuso" ? "is-sfuso" : "is-confezione"}" id="prodPackagingMultipage"><div class="prod-pack-tabs" id="prodPackagingSeg" role="tablist" aria-labelledby="prodPackagingLbl"><button type="button" class="prod-pack-tab is-confezione${initialPackaging === "confezione" ? " active" : ""}" data-pack-val="confezione" role="tab" aria-selected="${initialPackaging === "confezione" ? "true" : "false"}" aria-controls="prodPackPanel">${packIcon}<span>Confezione</span></button><button type="button" class="prod-pack-tab is-sfuso${initialPackaging === "sfuso" ? " active" : ""}" data-pack-val="sfuso" role="tab" aria-selected="${initialPackaging === "sfuso" ? "true" : "false"}" aria-controls="prodPackPanel">${looseIcon}<span>Sfuso</span></button></div><div class="prod-pack-panel" id="prodPackPanel" role="tabpanel"><div class="label-row"><div class="label-title-group"><label for="prodPackQty" id="prodNetContentLbl">${initialPackaging === "sfuso" ? "Unit\xE0 di vendita" : "Contenuto netto"}</label>${tipBtn("prodNetContentTip", "Suggerimento contenuto netto")}</div></div><div class="info-pop tip-pop" id="prodNetContentTip" hidden>${netContentTipHtml(initialPackaging)}</div><div class="prod-net-row"><div class="prod-seg prod-um-seg prod-sfuso-um-seg is-loose" id="prodPackUnitSeg" role="group" aria-labelledby="prodNetContentLbl">${PROD_SFUSO_UNITS.map((u) => `<button type="button" class="prod-seg-btn prod-um-btn${initialPackUnit === u ? " active" : ""}" data-sfuso-unit="${u}" aria-pressed="${initialPackUnit === u ? "true" : "false"}"><span class="prod-um-label">${u}</span></button>`).join("")}</div><div class="prod-net-combo-row${initialPackaging === "sfuso" ? " is-loose" : ""}" id="prodNetQtyRow"><div class="name-box prod-qty-box prod-combo-qty-box"><input id="prodPackQty" type="text" inputmode="${initialIsPiece ? "numeric" : "decimal"}" enterkeyhint="done" maxlength="7" autocomplete="off" translate="no" spellcheck="false" value="${esc(initialPackQtyStr)}" placeholder="${esc(packQtyPlaceholderFor(initialPackUnit))}" aria-label="Quantit\xE0 contenuto netto" ${initialPackaging === "sfuso" ? 'disabled readonly tabindex="-1" aria-disabled="true"' : ""}></div><div class="prod-um-dd prod-um-combo-dd" id="prodUnitComboDd"><button type="button" class="prod-seg-btn prod-um-btn prod-um-combo-btn active" id="prodUnitComboTrigger" aria-haspopup="listbox" aria-expanded="false" aria-label="Unit\xE0 di misura"><span class="prod-um-label" id="prodUnitComboLabel">${esc(initialPackUnit)}</span>${chevSvg}</button><div class="prod-um-menu prod-um-combo-menu" id="prodUnitComboMenu" role="listbox" aria-label="Seleziona unit\xE0 di misura" hidden><div class="prod-um-group"><span class="prod-um-group-lbl">Peso</span><div class="prod-um-group-opts">${PROD_WEIGHT_UNITS.map((u) => `<button type="button" class="prod-um-opt${initialPackUnit === u ? " selected" : ""}" data-um-val="${u}" role="option" aria-selected="${initialPackUnit === u ? "true" : "false"}">${u}</button>`).join("")}</div></div><div class="prod-um-group"><span class="prod-um-group-lbl">Volume</span><div class="prod-um-group-opts">${PROD_VOLUME_UNITS.map((u) => `<button type="button" class="prod-um-opt${initialPackUnit === u ? " selected" : ""}" data-um-val="${u}" role="option" aria-selected="${initialPackUnit === u ? "true" : "false"}">${u}</button>`).join("")}</div></div><div class="prod-um-group"><span class="prod-um-group-lbl">Lunghezza</span><div class="prod-um-group-opts">${PROD_LENGTH_UNITS.map((u) => `<button type="button" class="prod-um-opt${initialPackUnit === u ? " selected" : ""}" data-um-val="${u}" role="option" aria-selected="${initialPackUnit === u ? "true" : "false"}">${u}</button>`).join("")}</div></div><div class="prod-um-group"><span class="prod-um-group-lbl">Numero</span><div class="prod-um-group-opts"><button type="button" class="prod-um-opt${initialPackUnit === "pz" ? " selected" : ""}" data-um-val="pz" role="option" aria-selected="${initialPackUnit === "pz" ? "true" : "false"}">pz</button></div></div></div></div></div><div class="prod-pieces-expand-wrap${initialPiecesDisabled ? " is-hidden-unit" : ""}${initialPiecesExpanded ? " is-expanded" : ""}" id="prodNetPiecesWrap"><button type="button" class="prod-pieces-toggle-btn" id="prodPiecesToggleBtn" aria-expanded="${initialPiecesExpanded ? "true" : "false"}" aria-controls="prodNetPiecesRow"><span class="prod-pieces-toggle-ico" aria-hidden="true">\uFF0B</span><span>Aggiungi pezzi/Cf</span><span class="prod-pieces-toggle-opt">(facoltativo)</span></button><div class="prod-net-qty-row prod-net-pieces-row${initialPiecesDisabled ? " is-disabled" : ""}" id="prodNetPiecesRow"><div class="prod-pieces-lbl-group"><button type="button" class="prod-pieces-collapse-btn" id="prodPiecesCollapseBtn" aria-label="Rimuovi e chiudi pezzi per confezione" title="Chiudi Pezzi/Cf">\xD7</button><label class="prod-net-qty-lbl" for="prodPackPieces">Pezzi/Cf</label></div><div class="qty-row prod-pieces-ctrl"><div class="name-box prod-pieces-box"><input id="prodPackPieces" type="text" inputmode="numeric" enterkeyhint="done" maxlength="4" placeholder="Es. 6" autocomplete="off" translate="no" spellcheck="false" value="${esc(initialPackPiecesStr)}" ${initialPiecesDisabled ? 'disabled readonly tabindex="-1" aria-disabled="true"' : ""}></div><button type="button" id="prodPackPiecesMinus" aria-label="Diminuisci numero pezzi per confezione"${initialPiecesDisabled ? " disabled" : ""}>\u2212</button><button type="button" id="prodPackPiecesPlus" aria-label="Aumenta numero pezzi per confezione"${initialPiecesDisabled ? " disabled" : ""}>\uFF0B</button></div></div></div></div></div></div></div>
    <div class="field prod-desc-field" id="prodDescCard"><div class="label-row"><label>Anteprima descrizione completa</label></div><div class="prod-desc-value" id="prodDescValue" aria-live="polite">${initialDescHtml}</div></div>
  </div>
  <div class="product-stores-section"><div class="product-stores-head"><span class="product-stores-icon">${storeIcon}</span><div class="product-stores-text"><span class="product-stores-title">Supermercati e prezzi</span><span class="product-stores-desc" id="prodStoresDesc">${esc(storesDescText)}</span></div></div><div id="productStoreFields">${ss.map((s) => {
    const selected = assoc.includes(s.id) || (!productId && filterPreselectedStore === s.id), pr = prices.find((x) => x.productId === productId && x.storeId === s.id);
    return `<div class="card store-price-row"><label class="check-line"><input type="checkbox" data-store-check="${s.id}" ${selected ? "checked" : ""}>${storeChipHtml(s, { defaultBold: true })}</label><div class="price-wrap ${selected ? "" : "hidden"}" id="priceField-${s.id}"><span class="price-row-label">Prezzo Unit.<br>di LISTINO</span><div class="price-input-group"><div class="name-box"><input class="price-input" id="price-${s.id}" type="text" inputmode="decimal" enterkeyhint="done" maxlength="8" placeholder="0,00" autocomplete="off" translate="no" spellcheck="false" aria-label="Prezzo di ${esc(s.name)} in euro" value="${pr ? String((pr.amountMinor / 100).toFixed(2)).replace(".", ",") : ""}"></div><span class="price-eur">\u20AC/<span class="store-price-unit">${esc(initialDisplayUnit)}</span></span></div></div></div>`;
  }).join("") || '<div class="empty">Non hai ancora creato supermercati. Puoi salvare l\u2019articolo senza associarlo a uno store.</div>'}</div>${addListBoxHtml}</div></form></div>`;
  const cancelAction = () => {
    if (returnPage === "addItem" || returnPage === "list") {
      state.currentModal = null;
      state.currentModalKeep = false;
      openAddItem();
    } else if (returnPage === "editor" || returnPage === "replaceItem") {
      state.currentModal = null;
      state.currentModalKeep = false;
      returnFn?.({ saved: false });
    } else if (returnPage === "categoryDetail") {
      state.currentModal = null;
      state.currentModalKeep = false;
      openCategoryForm(returnCategoryId, true);
    } else if (returnPage === "categoryPicker") {
      state.currentModal = null;
      state.currentModalKeep = false;
      openCategoryProductPicker(returnCategoryId);
    } else {
      closeModal();
    }
  };
  const deferCommit = returnPage === "editor";
  const buttons = productId
    ? [
        { id: "prodSaveAsNewBtn", label: "Crea nuovo", class: "btn-azure-outline prod-detail-action-btn prod-detail-new-btn", disabled: true, action: async () => {
          if ($("#prodSaveAsNewBtn")?.disabled) return;
          await saveProductForm(null, returnPage, returnCategoryId, deferCommit ? { saveAsNew: true, deferCommit: true } : { saveAsNew: true });
        } },
        { id: "prodSaveExistingBtn", label: "Salva modifiche", class: "btn-primary prod-detail-action-btn prod-detail-save-btn", action: async () => saveProductForm(productId, returnPage, returnCategoryId, deferCommit ? { deferCommit: true, existingOverride: initialOverride } : {}) }
      ]
    : [
        { label: "Annulla", class: "btn-plain", action: cancelAction },
        { label: "Aggiungi", class: "btn-primary", action: async () => saveProductForm(null, returnPage, returnCategoryId) }
      ];
  const onClose = (returnPage === "editor" || returnPage === "replaceItem") ? () => returnFn?.({ saved: false }) : (returnPage === "list" || returnPage === "addItem") ? () => openAddItem() : returnPage === "categoryDetail" ? () => openCategoryForm(returnCategoryId, true) : returnPage === "categoryPicker" ? () => openCategoryProductPicker(returnCategoryId) : returnPage === "products" && !productId ? () => renderProducts() : null;
  modal(productId ? "Dettagli articolo" : "Nuovo articolo", body, buttons, { closeButton: true, backdropClose: false, onClose, alignTop: true, headerThemed: true, stickyFooter: true, keepModalOnClose: returnPage === "list" || returnPage === "addItem" || returnPage === "editor" || returnPage === "replaceItem" || returnPage === "categoryDetail" || returnPage === "categoryPicker" });
  if (productId) {
    const hh = $("#modalRoot .modal-header");
    hh.querySelector("h2").insertAdjacentHTML("beforeend", infoBtn);
    hh.insertAdjacentHTML("afterend", '<div class="info-pop" hidden>Modifica l\u2019articolo esistente o creane uno nuovo partendo da questa base.</div>');
  }
  const formEl = $("#productForm");
  formEl._pendingCategories = pendingCategoryList;
  formEl.addEventListener("submit", (e) => e.preventDefault());
  wireCustomDropdown("prodCategory");
  wireCustomDropdown("addNewProdStore");

  const itemNameInp = $("#prodItemName");
  const brandInp = $("#prodBrand");
  const packInp = $("#prodPackaging");
  const packMultipage = $("#prodPackagingMultipage");
  const packSeg = $("#prodPackagingSeg");
  const netContentLblEl = $("#prodNetContentLbl");
  const netContentTipEl = $("#prodNetContentTip");
  const packUnitInp = $("#prodPackUnit");
  const packUnitSeg = $("#prodPackUnitSeg");
  const unitComboTrigger = $("#prodUnitComboTrigger");
  const unitComboLabel = $("#prodUnitComboLabel");
  const unitComboMenu = $("#prodUnitComboMenu");
  const packQtyInp = $("#prodPackQty");
  const packQtyBox = packQtyInp?.closest(".name-box");
  const prodNetQtyRow = $("#prodNetQtyRow");
  const prodNetPiecesWrap = $("#prodNetPiecesWrap");
  const prodPiecesToggleBtn = $("#prodPiecesToggleBtn");
  const prodPiecesCollapseBtn = $("#prodPiecesCollapseBtn");
  const prodNetPiecesRow = $("#prodNetPiecesRow");
  const packPiecesInp = $("#prodPackPieces");
  const packPiecesBox = packPiecesInp?.closest(".name-box");
  const packPiecesMinus = $("#prodPackPiecesMinus");
  const packPiecesPlus = $("#prodPackPiecesPlus");
  const descValueEl = $("#prodDescValue");
  const storesDescEl = $("#prodStoresDesc");

  const addListBox = $("#addNewProdListBox");
  const addListCb = $("#addNewProdToList");
  const addFieldsWrap = $("#addNewProdFields");
  const addStoreTrigger = $("#addNewProdStoreTrigger");
  const addStoreMenu = $("#addNewProdStoreMenu");
  const addQtyRow = $("#addNewProdQtyRow");
  const addQtyInp = $("#addNewProdQty");
  const addQtyBox = addQtyInp?.closest(".name-box");
  const addQtyMinus = $("#addNewProdQtyMinus");
  const addQtyPlus = $("#addNewProdQtyPlus");
  const addDiscRow = $("#addNewProdDiscountRow");
  const addDiscInp = $("#addNewProdDiscount");
  const addDiscBox = addDiscInp?.closest(".name-box");
  const addDiscClear = $("#addNewProdDiscountClear");
  const addFreeCb = $("#addNewProdFreeOffer");
  let savedAddQty = addQtyInp ? addQtyInp.value.trim() : fmtQtyUnit(1, initialSalesUnit);
  let savedAddDisc = "";
  let lastConfezioneUnit = initialPackaging === "confezione" ? initialPackUnit : "g";
  let lastConfezioneQty = initialPackaging === "confezione" ? initFields.packQtyStr : "";
  let lastConfezionePieces = initialPackaging === "confezione" && !isPiecePackUnit(initialPackUnit) ? initFields.packPiecesStr : "";
  let savedPackQty = packQtyInp ? packQtyInp.value.trim() : "";
  let savedPackPieces = packPiecesInp ? packPiecesInp.value.trim() : "";
  let piecesExpanded = initialPiecesExpanded;

  const currentSalesUnit = () => salesUnitForPackaging(packInp?.value || "confezione", packUnitInp?.value || "kg");

  const closeUnitMenus = () => {
    if (unitComboMenu) unitComboMenu.hidden = true;
    if (unitComboTrigger) unitComboTrigger.setAttribute("aria-expanded", "false");
  };

  let getEffectiveBrandVal = () => brandInp?.value || "";
  const saveAsNewBtn = productId ? $("#prodSaveAsNewBtn") : null;
  const baseP = dbP || p;
  const baseFields = extractProductFields(baseP);
  const basePackQtyStr = baseFields.packaging === "sfuso" ? (isPiecePackUnit(baseFields.packUnit) ? "1" : "1,000") : baseFields.packQtyStr;
  const basePackPiecesStr = baseFields.packaging === "sfuso" ? "" : (isPiecePackUnit(baseFields.packUnit) ? basePackQtyStr : baseFields.packPiecesStr);
  const baseDescHtml = buildDescPreviewHtml(baseFields.itemName, baseFields.brand, basePackQtyStr, baseFields.packUnit, baseFields.packaging, basePackPiecesStr);
  const initialSnapshot = productId ? JSON.stringify({
    cat: baseP?.categoryId || "",
    desc: baseDescHtml
  }) : "";
  const getProductFormSnapshot = () => JSON.stringify({
    cat: $("#prodCategory")?.value || "",
    desc: buildDescPreviewHtml(itemNameInp?.value, getEffectiveBrandVal(), packQtyInp?.value, packUnitInp?.value, packInp?.value || "confezione", packPiecesInp?.value)
  });
  const syncDirtyState = () => {
    if (!saveAsNewBtn) return;
    saveAsNewBtn.disabled = getProductFormSnapshot() === initialSnapshot;
  };
  const syncDescriptionPreview = () => {
    if (descValueEl) descValueEl.innerHTML = buildDescPreviewHtml(itemNameInp?.value, getEffectiveBrandVal(), packQtyInp?.value, packUnitInp?.value, packInp?.value || "confezione", packPiecesInp?.value);
    syncDirtyState();
  };

  const syncPackPiecesState = () => {
    if (!packPiecesInp) return;
    const pack = packInp?.value || "confezione";
    const u = packUnitInp?.value || "kg";
    const isSfuso = pack === "sfuso";
    const isPz = !isSfuso && isPiecePackUnit(u);
    const disabled = isSfuso || isPz;
    prodNetPiecesWrap?.classList.toggle("is-hidden-unit", disabled);
    prodNetPiecesRow?.classList.toggle("is-disabled", disabled);
    packPiecesInp.disabled = disabled;
    packPiecesInp.readOnly = disabled;
    packPiecesInp.tabIndex = disabled ? -1 : 0;
    packPiecesInp.setAttribute("aria-disabled", disabled ? "true" : "false");
    if (packPiecesMinus) packPiecesMinus.disabled = disabled;
    if (packPiecesPlus) packPiecesPlus.disabled = disabled;
    if (disabled) {
      prodNetPiecesWrap?.classList.remove("is-expanded");
      prodPiecesToggleBtn?.setAttribute("aria-expanded", "false");
      packPiecesBox?.classList.remove("editing");
      packPiecesInp.classList.remove("invalid");
      if (document.activeElement === packPiecesInp) packPiecesInp.blur();
      const val = isSfuso ? "" : (packQtyInp?.value ?? "");
      packPiecesInp.value = val;
      savedPackPieces = val;
    } else {
      packPiecesInp.value = lastConfezionePieces;
      savedPackPieces = lastConfezionePieces;
      if (String(lastConfezionePieces || "").trim()) piecesExpanded = true;
      prodNetPiecesWrap?.classList.toggle("is-expanded", piecesExpanded);
      prodPiecesToggleBtn?.setAttribute("aria-expanded", piecesExpanded ? "true" : "false");
    }
  };

  const syncSalesUnitUI = () => {
    const pack = packInp?.value || "confezione";
    const pu = packUnitInp?.value || "kg";
    const su = salesUnitForPackaging(pack, pu);
    const u = displayUnit(su, pack);
    $("#modalRoot").querySelectorAll(".store-price-unit, .new-prod-qty-unit").forEach((el) => { el.textContent = u; });
    if (storesDescEl) storesDescEl.textContent = storesDescFor(pack, pu);
    if (addQtyInp) {
      const q = parseQty(addQtyInp.value);
      if (Number.isFinite(q) && q > 0) {
        const adj = su === "pz" ? Math.max(1, Math.round(q)) : q;
        addQtyInp.value = fmtQtyUnit(adj, su);
      } else {
        addQtyInp.value = fmtQtyUnit(1, su);
      }
      savedAddQty = addQtyInp.value;
    }
  };

  const applyPackUnit = (u) => {
    const pack = packInp?.value || "confezione";
    const prevUnit = packUnitInp?.value || "kg";
    if (pack === "confezione" && !isPiecePackUnit(prevUnit) && packPiecesInp && !packPiecesInp.disabled) {
      lastConfezionePieces = packPiecesInp.value;
    }
    const allowed = pack === "sfuso" ? PROD_SFUSO_UNITS : PROD_CONFEZIONE_UNITS;
    const resolved = allowed.includes(u)
      ? u
      : (pack === "sfuso"
        ? (isVolumePackUnit(u) ? "lt" : (isLengthPackUnit(u) ? "m" : (isPiecePackUnit(u) ? "pz" : "kg")))
        : "g");
    if (pack === "confezione") lastConfezioneUnit = resolved;
    if (packUnitInp) packUnitInp.value = resolved;
    const isPiece = isPiecePackUnit(resolved);
    packUnitSeg?.querySelectorAll("[data-sfuso-unit]").forEach((btn) => {
      const act = btn.dataset.sfusoUnit === resolved;
      btn.classList.toggle("active", act);
      btn.setAttribute("aria-pressed", act ? "true" : "false");
    });
    if (unitComboLabel) unitComboLabel.textContent = resolved;
    unitComboMenu?.querySelectorAll(".prod-um-opt").forEach((opt) => {
      const sel = opt.dataset.umVal === resolved;
      opt.classList.toggle("selected", sel);
      opt.setAttribute("aria-selected", sel ? "true" : "false");
    });
    if (packQtyInp) {
      packQtyInp.placeholder = packQtyPlaceholderFor(resolved);
      packQtyInp.inputMode = isPiece ? "numeric" : "decimal";
      if (pack === "sfuso") {
        const looseVal = isPiece ? "1" : "1,000";
        packQtyInp.value = looseVal;
        savedPackQty = looseVal;
      }
    }
    packUnitSeg?.classList.remove("invalid");
    unitComboTrigger?.classList.remove("invalid");
    syncPackPiecesState();
    syncSalesUnitUI();
    syncDescriptionPreview();
  };

  const applyPackaging = (packVal, preferredUnit = null) => {
    const prevPack = packInp?.value || "confezione";
    const resolved = packVal === "sfuso" ? "sfuso" : "confezione";
    closeUnitMenus();
    if (prevPack === "confezione" && packPiecesInp && !packPiecesInp.disabled && !isPiecePackUnit(packUnitInp?.value)) {
      lastConfezionePieces = packPiecesInp.value;
    }
    if (packInp) packInp.value = resolved;
    packMultipage?.classList.toggle("is-sfuso", resolved === "sfuso");
    packMultipage?.classList.toggle("is-confezione", resolved !== "sfuso");
    packSeg?.querySelectorAll("[data-pack-val]").forEach((btn) => {
      const act = btn.dataset.packVal === resolved;
      btn.classList.toggle("active", act);
      btn.setAttribute("aria-selected", act ? "true" : "false");
    });
    packSeg?.classList.remove("invalid");
    if (netContentLblEl) netContentLblEl.textContent = resolved === "sfuso" ? "Unit\xE0 di vendita" : "Contenuto netto";
    if (netContentTipEl) netContentTipEl.innerHTML = netContentTipHtml(resolved);
    packUnitSeg?.classList.toggle("is-loose", resolved === "sfuso");
    prodNetQtyRow?.classList.toggle("is-loose", resolved === "sfuso");
    if (resolved === "sfuso") {
      if (prevPack === "confezione" && packQtyInp) lastConfezioneQty = packQtyInp.value;
      const curU = packUnitInp?.value || "kg";
      const targetUnit = preferredUnit && PROD_SFUSO_UNITS.includes(preferredUnit)
        ? preferredUnit
        : (PROD_SFUSO_UNITS.includes(curU) ? curU : (isVolumePackUnit(curU) ? "lt" : (isLengthPackUnit(curU) ? "m" : "kg")));
      const looseVal = isPiecePackUnit(targetUnit) ? "1" : "1,000";
      if (packQtyInp) {
        packQtyInp.value = looseVal;
        savedPackQty = looseVal;
        packQtyInp.disabled = true;
        packQtyInp.readOnly = true;
        packQtyInp.tabIndex = -1;
        packQtyInp.setAttribute("aria-disabled", "true");
        packQtyInp.classList.remove("invalid");
        packQtyBox?.classList.remove("editing");
        if (document.activeElement === packQtyInp) packQtyInp.blur();
      }
      $("#reqPackQty")?.classList.remove("err");
      applyPackUnit(targetUnit);
    } else {
      if (packQtyInp) {
        packQtyInp.disabled = false;
        packQtyInp.readOnly = false;
        packQtyInp.tabIndex = 0;
        packQtyInp.setAttribute("aria-disabled", "false");
        if (prevPack === "sfuso") {
          packQtyInp.value = lastConfezioneQty;
          savedPackQty = lastConfezioneQty;
        }
      }
      applyPackUnit(preferredUnit || lastConfezioneUnit || "g");
    }
  };

  if (brandInp) forceUppercaseInput(brandInp);
  let clearBrandSuggestion = () => {};
  let commitBrandSuggestion = () => false;

  itemNameInp?.addEventListener("input", () => {
    if (itemNameInp.value.length > PROD_NAME_MAX) itemNameInp.value = itemNameInp.value.slice(0, PROD_NAME_MAX);
    $("#reqItemName")?.classList.remove("err");
    itemNameInp.classList.remove("invalid");
    syncDescriptionPreview();
  });
  itemNameInp?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      e.preventDefault();
      brandInp?.focus();
    }
  });
  if (brandInp) {
    const brandAcWrap = brandInp.closest(".brand-ac-wrap");
    let ghostEl = null;
    let ghostPrefixEl = null;
    let ghostRestEl = null;
    let currentSuggestion = "";
    let prevBrandVal = brandInp.value.toLocaleUpperCase("it");
    let lastInputWasDelete = false;

    if (brandAcWrap) {
      ghostEl = document.createElement("div");
      ghostEl.className = "brand-ghost";
      ghostEl.id = "prodBrandGhost";
      ghostEl.hidden = true;
      ghostEl.setAttribute("aria-hidden", "true");
      ghostPrefixEl = document.createElement("span");
      ghostPrefixEl.className = "brand-ghost-prefix";
      ghostRestEl = document.createElement("span");
      ghostRestEl.className = "brand-ghost-rest";
      ghostEl.append(ghostPrefixEl, ghostRestEl);
      brandAcWrap.appendChild(ghostEl);
    }

    getEffectiveBrandVal = () => currentSuggestion || brandInp.value;

    const renderBrandGhost = (prefix, full) => {
      currentSuggestion = full || "";
      const rest = full ? full.slice(prefix.length) : "";
      if (ghostPrefixEl) ghostPrefixEl.textContent = rest ? prefix : "";
      if (ghostRestEl) ghostRestEl.textContent = rest;
      if (ghostEl) {
        ghostEl.hidden = !rest;
        ghostEl.scrollLeft = brandInp.scrollLeft;
      }
    };

    clearBrandSuggestion = () => {
      renderBrandGhost("", "");
    };

    commitBrandSuggestion = (closeKb = false) => {
      if (!currentSuggestion) return false;
      const val = currentSuggestion;
      clearBrandSuggestion();
      brandInp.value = val;
      prevBrandVal = val;
      brandInp.classList.remove("invalid");
      syncDescriptionPreview();
      if (closeKb) {
        brandInp.blur();
        releaseModalKeyboard();
      }
      return true;
    };

    brandInp._commitSuggestion = () => commitBrandSuggestion(false);

    const updateExcelAutocomplete = () => {
      const raw = brandInp.value.toLocaleUpperCase("it");
      const grew = raw.length > prevBrandVal.length;
      prevBrandVal = raw;
      if (!existingBrands.length || !raw || lastInputWasDelete || !grew || document.activeElement !== brandInp) {
        clearBrandSuggestion();
        return;
      }
      const atEnd = brandInp.selectionStart === brandInp.value.length && brandInp.selectionEnd === brandInp.value.length;
      if (!atEnd) {
        clearBrandSuggestion();
        return;
      }
      const match = existingBrands.find((b) => b.length > raw.length && b.startsWith(raw));
      if (match) renderBrandGhost(raw, match);
      else clearBrandSuggestion();
    };

    brandInp.addEventListener("beforeinput", (e) => {
      const it = e.inputType || "";
      lastInputWasDelete = it.startsWith("delete") || it === "historyUndo";
      if (currentSuggestion && (it === "deleteContentBackward" || it === "deleteContentForward")) {
        e.preventDefault();
        clearBrandSuggestion();
        syncDescriptionPreview();
      }
    });
    brandInp.addEventListener("input", () => {
      if (brandInp.value.length > PROD_BRAND_MAX) brandInp.value = brandInp.value.slice(0, PROD_BRAND_MAX);
      brandInp.classList.remove("invalid");
      updateExcelAutocomplete();
      lastInputWasDelete = false;
      syncDescriptionPreview();
    });
    brandInp.addEventListener("scroll", () => {
      if (ghostEl) ghostEl.scrollLeft = brandInp.scrollLeft;
    });
    brandInp.addEventListener("focus", () => {
      prevBrandVal = brandInp.value.toLocaleUpperCase("it");
    });
    brandInp.addEventListener("blur", () => {
      if (currentSuggestion) commitBrandSuggestion(false);
    });
    brandInp.addEventListener("click", () => {
      if (currentSuggestion && (brandInp.selectionStart !== brandInp.value.length || brandInp.selectionEnd !== brandInp.value.length)) {
        clearBrandSuggestion();
        syncDescriptionPreview();
      }
    });
    brandInp.addEventListener("keydown", (e) => {
      if ((e.key === "Backspace" || e.key === "Delete") && currentSuggestion) {
        e.preventDefault();
        clearBrandSuggestion();
        syncDescriptionPreview();
        return;
      }
      if ((e.key === "ArrowLeft" || e.key === "Home") && currentSuggestion) {
        clearBrandSuggestion();
        syncDescriptionPreview();
        return;
      }
      if ((e.key === "Tab" || (e.key === "ArrowRight" && brandInp.selectionStart === brandInp.value.length)) && currentSuggestion) {
        if (e.key === "ArrowRight") e.preventDefault();
        commitBrandSuggestion(false);
        return;
      }
      if (e.key === "Escape" && currentSuggestion) {
        e.preventDefault();
        clearBrandSuggestion();
        syncDescriptionPreview();
        return;
      }
      if (e.key === "Enter" || e.keyCode === 13) {
        e.preventDefault();
        if (currentSuggestion) {
          commitBrandSuggestion(true);
          return;
        }
        clearBrandSuggestion();
        brandInp.blur();
        releaseModalKeyboard();
      }
    });
  }
  packSeg?.querySelectorAll("[data-pack-val]").forEach((btn) => {
    btn.addEventListener("click", () => applyPackaging(btn.dataset.packVal));
  });

  packUnitSeg?.querySelectorAll("[data-sfuso-unit]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeUnitMenus();
      applyPackUnit(btn.dataset.sfusoUnit);
    });
  });
  unitComboTrigger?.addEventListener("click", (e) => {
    e.stopPropagation();
    const nextOpen = unitComboMenu ? unitComboMenu.hidden : false;
    if (nextOpen && document.activeElement === packQtyInp) packQtyInp.blur();
    if (unitComboMenu) unitComboMenu.hidden = !nextOpen;
    unitComboTrigger.setAttribute("aria-expanded", nextOpen ? "true" : "false");
  });
  unitComboMenu?.querySelectorAll(".prod-um-opt").forEach((opt) => {
    opt.addEventListener("click", (e) => {
      e.stopPropagation();
      applyPackUnit(opt.dataset.umVal);
      closeUnitMenus();
    });
  });
  prodPiecesToggleBtn?.addEventListener("click", () => {
    piecesExpanded = true;
    prodNetPiecesWrap?.classList.add("is-expanded");
    prodPiecesToggleBtn.setAttribute("aria-expanded", "true");
    packPiecesInp?.focus();
  });
  prodPiecesCollapseBtn?.addEventListener("click", () => {
    piecesExpanded = false;
    if (packPiecesInp) {
      packPiecesInp.value = "";
      packPiecesInp.classList.remove("invalid");
      if (document.activeElement === packPiecesInp) packPiecesInp.blur();
    }
    packPiecesBox?.classList.remove("editing");
    savedPackPieces = "";
    lastConfezionePieces = "";
    prodNetPiecesWrap?.classList.remove("is-expanded");
    prodPiecesToggleBtn?.setAttribute("aria-expanded", "false");
    syncDescriptionPreview();
  });

  const syncPieceMirrorFromQty = () => {
    if (packInp?.value === "confezione" && isPiecePackUnit(packUnitInp?.value) && packPiecesInp) {
      packPiecesInp.value = packQtyInp?.value ?? "";
      savedPackPieces = packPiecesInp.value;
    }
  };

  if (packQtyInp) {
    selectAllOnFocus(packQtyInp);
    const commitPackQty = (fromBlur = false) => {
      if (packQtyInp.disabled) return true;
      const curPackUnit = packUnitInp?.value || "kg";
      const raw = packQtyInp.value.trim();
      if (!raw) {
        savedPackQty = "";
        lastConfezioneQty = "";
        packQtyInp.value = "";
      } else {
        const q = parseQty(raw);
        if (packQtyValid(q, curPackUnit)) {
          savedPackQty = formatPackQtyValue(q);
          lastConfezioneQty = savedPackQty;
          packQtyInp.value = savedPackQty;
          $("#reqPackQty")?.classList.remove("err");
          packQtyInp.classList.remove("invalid");
        } else if (!fromBlur) {
          showToast(isPiecePackUnit(curPackUnit) ? "Inserisci una quantit\xE0 intera positiva." : "Inserisci una quantit\xE0 positiva con massimo 3 decimali.");
          return false;
        } else {
          savedPackQty = raw;
          lastConfezioneQty = raw;
        }
      }
      packQtyBox?.classList.remove("editing");
      syncPieceMirrorFromQty();
      syncDescriptionPreview();
      if (!fromBlur) {
        packQtyInp.blur();
        releaseModalKeyboard();
      }
      return true;
    };
    const cancelPackQty = () => {
      packQtyInp.value = savedPackQty;
      lastConfezioneQty = savedPackQty;
      packQtyBox?.classList.remove("editing");
      syncPieceMirrorFromQty();
      syncDescriptionPreview();
      packQtyInp.blur();
      releaseModalKeyboard();
    };
    packQtyInp.addEventListener("focus", () => {
      if (packQtyInp.disabled) {
        packQtyInp.blur();
        return;
      }
      if (packQtyBox && !packQtyBox.classList.contains("editing")) savedPackQty = packQtyInp.value;
    });
    packQtyInp.addEventListener("input", () => {
      if (packQtyInp.disabled) return;
      if (packQtyBox && !packQtyBox.classList.contains("editing")) packQtyBox.classList.add("editing");
      lastConfezioneQty = packQtyInp.value;
      $("#reqPackQty")?.classList.remove("err");
      packQtyInp.classList.remove("invalid");
      syncPieceMirrorFromQty();
      syncDescriptionPreview();
    });
    packQtyInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.keyCode === 13) {
        e.preventDefault();
        e.stopPropagation();
        commitPackQty(false);
      } else if (e.key === "Escape") {
        e.preventDefault();
        cancelPackQty();
      }
    });
    packQtyInp.addEventListener("blur", () => {
      if (packQtyBox && packQtyBox.classList.contains("editing")) commitPackQty(true);
    });
  }

  if (packPiecesInp) {
    selectAllOnFocus(packPiecesInp);
    const commitPackPieces = (fromBlur = false) => {
      if (packPiecesInp.disabled) return true;
      const raw = packPiecesInp.value.trim();
      if (!raw) {
        savedPackPieces = "";
        lastConfezionePieces = "";
        packPiecesInp.value = "";
        packPiecesInp.classList.remove("invalid");
      } else {
        const n = parsePackPieces(raw);
        if (!Number.isNaN(n)) {
          savedPackPieces = String(n);
          lastConfezionePieces = savedPackPieces;
          packPiecesInp.value = savedPackPieces;
          packPiecesInp.classList.remove("invalid");
        } else if (!fromBlur) {
          showToast("Inserisci un numero intero da 0 a 1000.");
          return false;
        } else {
          savedPackPieces = raw;
          lastConfezionePieces = raw;
        }
      }
      packPiecesBox?.classList.remove("editing");
      syncDescriptionPreview();
      if (!fromBlur) {
        packPiecesInp.blur();
        releaseModalKeyboard();
      }
      return true;
    };
    const cancelPackPieces = () => {
      packPiecesInp.value = savedPackPieces;
      lastConfezionePieces = savedPackPieces;
      packPiecesInp.classList.remove("invalid");
      packPiecesBox?.classList.remove("editing");
      syncDescriptionPreview();
      packPiecesInp.blur();
      releaseModalKeyboard();
    };
    packPiecesInp.addEventListener("focus", () => {
      if (packPiecesInp.disabled) {
        packPiecesInp.blur();
        return;
      }
      if (packPiecesBox && !packPiecesBox.classList.contains("editing")) savedPackPieces = packPiecesInp.value;
    });
    packPiecesInp.addEventListener("input", () => {
      if (packPiecesInp.disabled) return;
      if (packPiecesBox && !packPiecesBox.classList.contains("editing")) packPiecesBox.classList.add("editing");
      lastConfezionePieces = packPiecesInp.value;
      packPiecesInp.classList.remove("invalid");
      syncDescriptionPreview();
    });
    packPiecesInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.keyCode === 13) {
        e.preventDefault();
        e.stopPropagation();
        commitPackPieces(false);
      } else if (e.key === "Escape") {
        e.preventDefault();
        cancelPackPieces();
      }
    });
    packPiecesInp.addEventListener("blur", () => {
      if (packPiecesBox && packPiecesBox.classList.contains("editing")) commitPackPieces(true);
    });
    packPiecesMinus?.addEventListener("click", () => {
      if (packPiecesInp.disabled) return;
      const parsed = parsePackPieces(packPiecesInp.value);
      const cur = Number.isInteger(parsed) ? parsed : 0;
      const next = String(Math.max(0, Math.min(1000, cur - 1)));
      packPiecesInp.value = next;
      savedPackPieces = next;
      lastConfezionePieces = next;
      packPiecesInp.classList.remove("invalid");
      packPiecesBox?.classList.remove("editing");
      syncDescriptionPreview();
    });
    packPiecesPlus?.addEventListener("click", () => {
      if (packPiecesInp.disabled) return;
      const parsed = parsePackPieces(packPiecesInp.value);
      const cur = Number.isInteger(parsed) ? parsed : 0;
      const next = String(Math.max(0, Math.min(1000, cur + 1)));
      packPiecesInp.value = next;
      savedPackPieces = next;
      lastConfezionePieces = next;
      packPiecesInp.classList.remove("invalid");
      packPiecesBox?.classList.remove("editing");
      syncDescriptionPreview();
    });
  }

  formEl._applyDraft = (d) => {
    lastConfezionePieces = d.packPieces || "";
    applyPackaging(d.packaging, d.packUnit);
    if (d.packaging === "confezione" && packQtyInp) {
      packQtyInp.value = d.packQty;
      savedPackQty = d.packQty;
      lastConfezioneQty = d.packQty;
      syncPackPiecesState();
      syncDescriptionPreview();
    }
    syncDirtyState();
  };
  formEl._syncDirtyState = syncDirtyState;

  const hasPositiveAddDisc = (v) => {
    if (!v) return false;
    const c = eurosFromInput(v);
    return c !== null && !Number.isNaN(c) && c > 0;
  };
  const syncAddDiscState = (isEditing) => {
    if (!addDiscInp || !addDiscBox) return;
    const active = !!addListCb?.checked && !addFreeCb?.checked;
    const editing = active && !!isEditing;
    addDiscBox.classList.toggle("editing", editing);
    const isPos = hasPositiveAddDisc(addDiscInp.value);
    addDiscInp.classList.toggle("has-positive", active && isPos);
    addDiscBox.classList.toggle("has-positive", active && isPos);
    const showClear = active && !editing && isPos;
    addDiscBox.classList.toggle("has-clear", showClear);
    if (addDiscClear) addDiscClear.hidden = !showClear;
  };

  const syncAddQtyRow = () => {
    if (!addListCb || !addQtyRow || !addQtyInp) return;
    const active = !!addListCb.checked;
    const isFree = active && !!addFreeCb?.checked;
    const discActive = active && !isFree;
    addListBox?.classList.toggle("is-active", active);
    addFieldsWrap?.classList.toggle("is-inactive", !active);
    if (addStoreTrigger) {
      addStoreTrigger.disabled = !active;
      addStoreTrigger.tabIndex = active ? 0 : -1;
      if (!active) addStoreTrigger.setAttribute("aria-expanded", "false");
    }
    if (!active && addStoreMenu) addStoreMenu.hidden = true;
    addQtyInp.disabled = !active;
    addQtyInp.readOnly = !active;
    addQtyInp.tabIndex = active ? 0 : -1;
    addQtyInp.setAttribute("aria-disabled", active ? "false" : "true");
    if (addQtyMinus) addQtyMinus.disabled = !active;
    if (addQtyPlus) addQtyPlus.disabled = !active;
    if (addFreeCb) {
      addFreeCb.disabled = !active;
      addFreeCb.tabIndex = active ? 0 : -1;
    }
    addDiscRow?.classList.toggle("is-free-disabled", isFree);
    if (addDiscRow) addDiscRow.inert = !discActive;
    if (addDiscInp) {
      addDiscInp.disabled = !discActive;
      addDiscInp.readOnly = !discActive;
      addDiscInp.tabIndex = discActive ? 0 : -1;
      addDiscInp.setAttribute("aria-disabled", discActive ? "false" : "true");
      if (!discActive) {
        addDiscInp.setAttribute("disabled", "");
        addDiscInp.setAttribute("readonly", "");
        if (document.activeElement === addDiscInp) {
          addDiscInp.blur();
          releaseModalKeyboard();
        }
        try { window.getSelection()?.removeAllRanges?.(); } catch (_) {}
      } else {
        addDiscInp.removeAttribute("disabled");
        addDiscInp.removeAttribute("readonly");
      }
    }
    if (!active) {
      addQtyBox?.classList.remove("editing");
      if (document.activeElement === addQtyInp) addQtyInp.blur();
    }
    syncAddDiscState(false);
  };
  if (addListCb && addQtyInp) {
    syncAddQtyRow();
    if (addListBox) fitStoreChipLabels(addListBox);
    addListCb.addEventListener("change", () => {
      const curUnit = currentSalesUnit();
      if (addListCb.checked && (!addQtyInp.value.trim() || !qtyValid(parseQty(addQtyInp.value), curUnit))) {
        addQtyInp.value = fmtQtyUnit(1, curUnit);
        savedAddQty = addQtyInp.value;
      }
      syncAddQtyRow();
    });
    addFreeCb?.addEventListener("change", () => {
      syncAddQtyRow();
    });
    selectAllOnFocus(addQtyInp);
    const startAddQtyEdit = () => {
      if (!addListCb.checked || addQtyInp.disabled) {
        addQtyInp.blur();
        return;
      }
      if (!addQtyBox || addQtyBox.classList.contains("editing")) return;
      savedAddQty = addQtyInp.value;
      addQtyBox.classList.add("editing");
    };
    const commitAddQty = (fromBlur = false) => {
      const curUnit = currentSalesUnit();
      const raw = addQtyInp.value.trim();
      const q = parseQty(raw);
      if (qtyValid(q, curUnit)) {
        savedAddQty = fmtQtyUnit(q, curUnit);
        addQtyInp.value = savedAddQty;
      } else if (!fromBlur) {
        showToast(curUnit === "pz" || curUnit === "pz." ? "Inserisci una quantit\xE0 intera positiva." : "Inserisci una quantit\xE0 positiva con massimo 3 decimali.");
        return false;
      } else {
        savedAddQty = raw;
      }
      addQtyBox?.classList.remove("editing");
      if (!fromBlur) {
        addQtyInp.blur();
        releaseModalKeyboard();
      }
      return true;
    };
    const cancelAddQty = () => {
      addQtyInp.value = savedAddQty;
      addQtyBox?.classList.remove("editing");
      addQtyInp.blur();
      releaseModalKeyboard();
    };
    addQtyInp.addEventListener("focus", startAddQtyEdit);
    addQtyInp.addEventListener("click", startAddQtyEdit);
    addQtyInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.keyCode === 13) {
        e.preventDefault();
        e.stopPropagation();
        commitAddQty(false);
      } else if (e.key === "Escape") {
        e.preventDefault();
        cancelAddQty();
      }
    });
    addQtyInp.addEventListener("blur", () => {
      if (addQtyBox && addQtyBox.classList.contains("editing")) {
        commitAddQty(true);
      }
    });
    addQtyMinus?.addEventListener("click", () => {
      if (!addListCb.checked) return;
      const curUnit = currentSalesUnit();
      const q = parseQty(addQtyInp.value) || 1;
      const next = fmtQtyUnit(quantityStepValue(q, curUnit, -1), curUnit);
      addQtyInp.value = next;
      savedAddQty = next;
      addQtyBox?.classList.remove("editing");
    });
    addQtyPlus?.addEventListener("click", () => {
      if (!addListCb.checked) return;
      const curUnit = currentSalesUnit();
      const q = parseQty(addQtyInp.value) || 0;
      const next = fmtQtyUnit(quantityStepValue(q, curUnit, 1), curUnit);
      addQtyInp.value = next;
      savedAddQty = next;
      addQtyBox?.classList.remove("editing");
    });
    if (addDiscInp) {
      selectAllOnFocus(addDiscInp);
      const startAddDiscEdit = () => {
        if (!addListCb.checked || addDiscInp.disabled) {
          addDiscInp.blur();
          return;
        }
        if (!addDiscBox || addDiscBox.classList.contains("editing")) return;
        savedAddDisc = addDiscInp.value;
        syncAddDiscState(true);
      };
      const commitAddDisc = (fromBlur = false) => {
        const val = addDiscInp.value.trim();
        if (!val) {
          savedAddDisc = "";
          addDiscInp.value = "";
          syncAddDiscState(false);
          if (!fromBlur) {
            addDiscInp.blur();
            releaseModalKeyboard();
          }
          return true;
        }
        const cents = eurosFromInput(val);
        if (Number.isNaN(cents)) {
          if (!fromBlur) {
            showToast("Controlla il prezzo scontato inserito.");
            return false;
          }
          addDiscInp.value = savedAddDisc;
          syncAddDiscState(false);
          return false;
        }
        if (cents <= 0) {
          savedAddDisc = "";
          addDiscInp.value = "";
        } else {
          savedAddDisc = (cents / 100).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });
          addDiscInp.value = savedAddDisc;
        }
        syncAddDiscState(false);
        if (!fromBlur) {
          addDiscInp.blur();
          releaseModalKeyboard();
        }
        return true;
      };
      const cancelAddDisc = () => {
        addDiscInp.value = hasPositiveAddDisc(savedAddDisc) ? savedAddDisc : "";
        syncAddDiscState(false);
        addDiscInp.blur();
        releaseModalKeyboard();
      };
      const blockAddDiscIfDisabled = (e) => {
        if (!addListCb.checked || addFreeCb?.checked || addDiscInp.disabled) {
          if (e.cancelable) e.preventDefault();
          e.stopPropagation();
          addDiscInp.blur();
        }
      };
      addDiscInp.addEventListener("pointerdown", blockAddDiscIfDisabled);
      addDiscInp.addEventListener("mousedown", blockAddDiscIfDisabled);
      addDiscInp.addEventListener("touchstart", blockAddDiscIfDisabled, { passive: false });
      addDiscInp.addEventListener("focus", startAddDiscEdit);
      addDiscInp.addEventListener("click", startAddDiscEdit);
      addDiscInp.addEventListener("input", () => {
        if (!addListCb.checked || addFreeCb?.checked || addDiscInp.disabled) return;
        const isPos = hasPositiveAddDisc(addDiscInp.value);
        addDiscInp.classList.toggle("has-positive", isPos);
        addDiscBox?.classList.toggle("has-positive", isPos);
      });
      addDiscClear?.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      addDiscClear?.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!addListCb.checked || addFreeCb?.checked) return;
        savedAddDisc = "";
        addDiscInp.value = "";
        syncAddDiscState(false);
        addDiscInp.blur();
      });
      addDiscInp.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.keyCode === 13) {
          e.preventDefault();
          e.stopPropagation();
          commitAddDisc(false);
        } else if (e.key === "Escape") {
          e.preventDefault();
          cancelAddDisc();
        }
      });
      addDiscInp.addEventListener("blur", () => {
        if (addDiscBox && addDiscBox.classList.contains("editing")) commitAddDisc(true);
      });
    }
  }
  let currentSelectedCat = selectedCategory;
  $("#prodCategory").addEventListener("change", () => {
    const val = $("#prodCategory").value;
    if (val !== "__new__") currentSelectedCat = val;
    $("#reqCat")?.classList.remove("err");
    $("#prodCategoryTrigger")?.classList.remove("invalid");
    syncDirtyState();
  });
  $("#prodCategory").addEventListener("change", async (e) => {
    if (e.target.value === "__new__") {
      setDropdownValue("prodCategory", currentSelectedCat);
      const draft = {
        itemName: itemNameInp?.value ?? "",
        brand: brandInp?.value ?? "",
        packaging: packInp?.value || "confezione",
        packUnit: packUnitInp?.value || "kg",
        packQty: packInp?.value === "sfuso" ? lastConfezioneQty : (packQtyInp?.value ?? ""),
        packPieces: packInp?.value === "confezione" && !isPiecePackUnit(packUnitInp?.value) ? (packPiecesInp?.value ?? "") : lastConfezionePieces,
        categoryId: currentSelectedCat,
        addToList: !!$("#addNewProdToList")?.checked,
        addStore: $("#addNewProdStore")?.value ?? "",
        addQty: $("#addNewProdQty")?.value ?? "",
        addDiscount: $("#addNewProdDiscount")?.value ?? "",
        addFreeOffer: !!$("#addNewProdFreeOffer")?.checked,
        stores: [...$("#modalRoot").querySelectorAll("[data-store-check]")].map((cb) => ({ id: cb.dataset.storeCheck, checked: cb.checked, price: $("#price-" + cb.dataset.storeCheck)?.value ?? "" }))
      };
      const reopenProduct = async (cat) => {
        const nextPending = cat?.isPending
          ? [...pendingCategoryList.filter((x) => x.id !== cat.id && x.nameNormalized !== cat.nameNormalized), cat]
          : pendingCategoryList;
        await openProductForm(productId, returnPage, returnCategoryId, returnFn, cat?.id || draft.categoryId || null, nextPending, initialOverride);
        const ni = $("#prodItemName"), bi = $("#prodBrand");
        if (ni) {
          ni.value = draft.itemName;
          ni.dispatchEvent(new Event("input"));
        }
        if (bi) {
          bi.value = draft.brand.toLocaleUpperCase("it");
          bi.dispatchEvent(new Event("input"));
        }
        $("#productForm")?._applyDraft?.(draft);
        if (draft.addStore !== undefined && $("#addNewProdStore")) {
          setDropdownValue("addNewProdStore", draft.addStore);
        }
        const addQ = $("#addNewProdQty");
        if (addQ && draft.addQty) addQ.value = draft.addQty;
        const addD = $("#addNewProdDiscount");
        if (addD && draft.addDiscount) addD.value = draft.addDiscount;
        const addF = $("#addNewProdFreeOffer");
        if (addF) addF.checked = !!draft.addFreeOffer;
        const addCb = $("#addNewProdToList");
        if (addCb) {
          addCb.checked = !!draft.addToList;
          addCb.dispatchEvent(new Event("change"));
        }
        draft.stores.forEach((x) => {
          const cb = $(`#modalRoot [data-store-check="${x.id}"]`), field = $("#priceField-" + x.id), input = $("#price-" + x.id);
          if (cb) {
            cb.checked = x.checked;
            field?.classList.toggle("hidden", !x.checked);
          }
          if (input) input.value = x.price;
        });
        setDropdownValue("prodCategory", cat?.id || draft.categoryId || "");
        fitStoreChipLabels($("#productStoreFields"));
        if ($("#addNewProdListBox")) fitStoreChipLabels($("#addNewProdListBox"));
        $("#productForm")?._syncDirtyState?.();
      };
      await createCategoryInline(async (cat) => reopenProduct(cat), async () => reopenProduct(null), { deferSave: true, existingPending: pendingCategoryList });
    }
  });
  $("#modalRoot").querySelectorAll("[data-store-check]").forEach((cb) => cb.addEventListener("change", () => {
    $("#priceField-" + cb.dataset.storeCheck).classList.toggle("hidden", !cb.checked);
    fitStoreChipLabels(cb.closest(".store-price-row"));
    syncDirtyState();
  }));
  fitStoreChipLabels($("#productStoreFields"));
  $("#modalRoot").querySelectorAll(".price-input").forEach((inp) => {
    const box = inp.closest(".name-box");
    let savedVal = inp.value.trim();
    selectAllOnFocus(inp);
    const formatIfValid = () => {
      const val = inp.value.trim();
      if (!val) {
        inp.value = "";
        return true;
      }
      const c = eurosFromInput(val);
      if (Number.isNaN(c)) return false;
      if (c !== null) {
        const formatted = (c / 100).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });
        if (formatted.length <= 8) inp.value = formatted;
      }
      return true;
    };
    const startEdit = () => {
      if (!box || box.classList.contains("editing")) return;
      savedVal = inp.value;
      box.classList.add("editing");
    };
    const commit = (fromBlur = false) => {
      if (!formatIfValid()) {
        if (!fromBlur) showToast("Controlla il prezzo inserito.");
        else {
          inp.value = savedVal;
          box?.classList.remove("editing");
        }
        return false;
      }
      savedVal = inp.value;
      box?.classList.remove("editing");
      syncDirtyState();
      if (!fromBlur) {
        inp.blur();
        releaseModalKeyboard();
      }
      return true;
    };
    const cancel = () => {
      inp.value = savedVal;
      box?.classList.remove("editing");
      syncDirtyState();
      inp.blur();
      releaseModalKeyboard();
    };
    inp.addEventListener("focus", startEdit);
    inp.addEventListener("click", startEdit);
    inp.addEventListener("input", syncDirtyState);
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.keyCode === 13) {
        e.preventDefault();
        e.stopPropagation();
        commit(false);
      } else if (e.key === "Escape") {
        e.preventDefault();
        cancel();
      }
    });
    inp.addEventListener("blur", () => {
      if (box && box.classList.contains("editing")) commit(true);
    });
  });
  syncDirtyState();
}

export async function createCategoryInline(onCreated, onCancelled = () => openProductForm(state.editingProductId, state.productReturnPage, state.productReturnCategoryId, state.productReturnFn), opts = {}) {
  const deferSave = !!opts.deferSave;
  const existingPending = Array.isArray(opts.existingPending) ? opts.existingPending : [];
  const cancel = async () => {
    state.currentModal = null;
    state.currentModalKeep = false;
    await onCancelled();
  };
  modal("Nuovo reparto", '<div class="field"><label for="newCatName">Nome reparto <span class="label-hint">(max 25 caratteri)</span></label><input id="newCatName" type="text" maxlength="25" enterkeyhint="done" placeholder="Es. ORTOFRUTTA" autocapitalize="characters"></div>', [
    { label: "Annulla", class: "btn-plain", action: cancel },
    { label: "Salva", class: "btn-primary", action: async () => {
      const name = $("#newCatName").value.trim().toLocaleUpperCase("it");
      if (!name) {
        showToast("Inserisci il nome del reparto.");
        return;
      }
      if (name.length > 25) {
        showToast("Il nome del reparto pu\xF2 contenere al massimo 25 caratteri.");
        return;
      }
      const normName = norm(name);
      if ((await getAll("categories")).some((c2) => c2.nameNormalized === normName) || existingPending.some((c2) => c2.nameNormalized === normName)) {
        showToast("Esiste gi\xE0 un reparto con questo nome.");
        return;
      }
      if (deferSave) {
        const pendingCat = { id: `__pending_cat__:${uuid()}`, name, nameNormalized: normName, isPending: true };
        state.currentModal = null;
        state.currentModalKeep = false;
        await onCreated(pendingCat);
        return;
      }
      const { category: c, relinked } = await createCategoryRecord(name);
      state.currentModal = null;
      state.currentModalKeep = false;
      await onCreated(c);
      showToast(relinked ? "Reparto creato e ricollegato allo storico" : "Reparto creato");
    } }
  ], { closeButton: false, backdropClose: false, keepModalOnClose: true, onClose: onCancelled, alignTop: true, themed: true });
  const newCatInp = $("#newCatName");
  forceUppercaseInput(newCatInp);
  newCatInp?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      e.preventDefault();
      newCatInp.blur();
      releaseModalKeyboard();
    }
  });
}

export async function commitProductPayload(payload) {
  if (!payload || !payload.product) return null;
  let resolvedCategoryId = payload.product.categoryId;
  if (payload.pendingCategory) {
    const dbCats = await getAll("categories");
    const existingCat = dbCats.find((x) => x.nameNormalized === payload.pendingCategory.nameNormalized);
    if (existingCat) {
      resolvedCategoryId = existingCat.id;
    } else {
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

export async function saveProductForm(productId, returnPage, returnCategoryId = null, opts = {}) {
  const deferCommit = !!opts.deferCommit;
  const existingOverride = opts.existingOverride || null;
  const updatingPendingNew = !opts.saveAsNew && !!existingOverride?.saveAsNew;
  const saveAsNew = !!opts.saveAsNew || updatingPendingNew;
  const targetProductId = saveAsNew ? null : productId;
  const isNew = !targetProductId;
  $("#prodBrand")?._commitSuggestion?.();
  const itemName = ($("#prodItemName")?.value || "").trim().replace(/\s+/g, " ");
  const brand = ($("#prodBrand")?.value || "").trim().replace(/\s+/g, " ").toLocaleUpperCase("it");
  const packaging = $("#prodPackaging")?.value || "confezione";
  const packUnit = $("#prodPackUnit")?.value || "kg";
  const packQtyRaw = packaging === "sfuso" ? (isPiecePackUnit(packUnit) ? "1" : "1,000") : ($("#prodPackQty")?.value || "").trim();
  const packQty = packaging === "sfuso" ? 1 : parseQty(packQtyRaw);
  const packPiecesRaw = packaging === "confezione" && !isPiecePackUnit(packUnit) ? ($("#prodPackPieces")?.value || "").trim() : "";
  const packPiecesParsed = packaging === "confezione" && !isPiecePackUnit(packUnit) ? parsePackPieces(packPiecesRaw) : null;
  const packPiecesBad = packaging === "confezione" && !isPiecePackUnit(packUnit) && Number.isNaN(packPiecesParsed);
  const packPieces = Number.isInteger(packPiecesParsed) && packPiecesParsed >= 1 && packPiecesParsed <= 1000 ? packPiecesParsed : null;
  const categoryId = $("#prodCategory")?.value || "";
  const addToList = !!$("#addNewProdToList")?.checked;

  const itemNameMiss = !itemName;
  const itemNameOver = itemName.length > PROD_NAME_MAX;
  const brandOver = brand.length > PROD_BRAND_MAX;
  const packMiss = packaging !== "confezione" && packaging !== "sfuso";
  const allowedUnits = packaging === "sfuso" ? PROD_SFUSO_UNITS : PROD_CONFEZIONE_UNITS;
  const packUnitMiss = !allowedUnits.includes(packUnit);
  const packQtyEmpty = packaging !== "sfuso" && !packQtyRaw;
  const packQtyBad = packaging !== "sfuso" && !packQtyEmpty && !packQtyValid(packQty, packUnit);
  const catMiss = !categoryId || categoryId === "__new__";

  if (catMiss || itemNameMiss || itemNameOver || brandOver || packMiss || packUnitMiss || packQtyEmpty || packQtyBad || packPiecesBad) {
    $("#reqCat")?.classList.toggle("err", catMiss);
    $("#prodCategoryTrigger")?.classList.toggle("invalid", catMiss);
    $("#reqItemName")?.classList.toggle("err", itemNameMiss || itemNameOver);
    $("#prodItemName")?.classList.toggle("invalid", itemNameMiss || itemNameOver);
    $("#prodBrand")?.classList.toggle("invalid", brandOver);
    $("#prodPackagingSeg")?.classList.toggle("invalid", packMiss);
    $("#prodPackUnitSeg")?.classList.toggle("invalid", packUnitMiss);
    $("#prodUnitComboTrigger")?.classList.toggle("invalid", packUnitMiss);
    $("#reqPackQty")?.classList.toggle("err", packMiss || packUnitMiss || packQtyEmpty || packQtyBad);
    $("#prodPackQty")?.classList.toggle("invalid", packQtyEmpty || packQtyBad);
    $("#prodPackPieces")?.classList.toggle("invalid", packPiecesBad);
    if (packPiecesBad) {
      $("#prodNetPiecesWrap")?.classList.add("is-expanded");
      $("#prodPiecesToggleBtn")?.setAttribute("aria-expanded", "true");
    }
    const scrollEl = $("#modalRoot .modal-scroll-body") || $("#modalRoot .modal");
    const unitErrEl = packaging === "sfuso" ? $("#prodPackUnitSeg") : $("#prodUnitComboTrigger");
    const firstErrEl = catMiss ? $("#prodCategoryTrigger") : (itemNameMiss || itemNameOver) ? $("#prodItemName") : brandOver ? $("#prodBrand") : packMiss ? $("#prodPackagingSeg") : packUnitMiss ? unitErrEl : (packQtyEmpty || packQtyBad) ? $("#prodPackQty") : $("#prodPackPieces");
    if (firstErrEl && scrollEl) {
      firstErrEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    if (!catMiss && (itemNameMiss || itemNameOver)) $("#prodItemName")?.focus({ preventScroll: true });
    else if (!catMiss && !itemNameMiss && !itemNameOver && brandOver) $("#prodBrand")?.focus({ preventScroll: true });
    else if (!catMiss && !itemNameMiss && !itemNameOver && !brandOver && (packQtyEmpty || packQtyBad)) $("#prodPackQty")?.focus({ preventScroll: true });
    else if (!catMiss && !itemNameMiss && !itemNameOver && !brandOver && !packQtyEmpty && !packQtyBad && packPiecesBad) $("#prodPackPieces")?.focus({ preventScroll: true });
    if (itemNameOver) {
      showToast(`Il nome pu\xF2 contenere al massimo ${PROD_NAME_MAX} caratteri.`);
    } else if (brandOver) {
      showToast(`La marca pu\xF2 contenere al massimo ${PROD_BRAND_MAX} caratteri.`);
    } else if (packQtyBad) {
      showToast(isPiecePackUnit(packUnit) ? "Inserisci una quantit\xE0 intera positiva." : "Inserisci una quantit\xE0 positiva con massimo 3 decimali.");
    } else if (packPiecesBad) {
      showToast("Inserisci un numero intero da 0 a 1000.");
    } else {
      showToast("Compila tutti i campi obbligatori.");
    }
    return;
  }

  const name = composeProductDescription(itemName, brand, packQty, packUnit, true, packaging, packPieces);
  if (!name) {
    showToast("Compila tutti i campi obbligatori.");
    return;
  }

  const unit = salesUnitForPackaging(packaging, packUnit);
  let addQty = 1;
  let addDiscountUnitMinor = null;
  if (addToList) {
    const qtyEl = $("#addNewProdQty");
    const rawQty = qtyEl ? qtyEl.value.trim() : "1";
    addQty = rawQty === "" ? 1 : parseQty(rawQty);
    if (!qtyValid(addQty, unit)) {
      showToast(unit === "pz" || unit === "pz." ? "Inserisci una quantit\xE0 intera positiva." : "Inserisci una quantit\xE0 positiva con massimo 3 decimali.");
      qtyEl?.focus();
      return;
    }
    const addFreeOffer = !!$("#addNewProdFreeOffer")?.checked;
    if (addFreeOffer) {
      addDiscountUnitMinor = 0;
    } else {
      const discEl = $("#addNewProdDiscount");
      const rawDisc = discEl ? discEl.value.trim() : "";
      const discMinor = eurosFromInput(rawDisc);
      if (Number.isNaN(discMinor)) {
        showToast("Controlla il prezzo scontato inserito.");
        discEl?.focus();
        return;
      }
      addDiscountUnitMinor = discMinor !== null && discMinor > 0 ? discMinor : null;
    }
  }
  const products = await getAll("products");
  if (products.some((x) => x.id !== targetProductId && x.nameNormalized === norm(name))) {
    showToast("Articolo gi\xE0 presente.");
    return;
  }
  const selected = [...$("#modalRoot").querySelectorAll("[data-store-check]:checked")].map((x) => x.dataset.storeCheck), priceRecords = [];
  for (const sid of selected) {
    const v = $("#price-" + sid)?.value ?? "", amount = eurosFromInput(v);
    if (Number.isNaN(amount)) {
      showToast("Controlla il prezzo inserito.");
      return;
    }
    if (amount !== null) priceRecords.push({ storeId: sid, amountMinor: amount });
  }
  const existing = targetProductId ? await getOne("products", targetProductId) : null;
  const roundedPackQty = Math.round(packQty * 1e3) / 1e3;
  if (existing) {
    const prevF = extractProductFields(existing);
    const prevPackQty = prevF.packaging === "sfuso"
      ? 1
      : (Number.isFinite(Number(existing.packQty)) && Number(existing.packQty) > 0 ? Math.round(Number(existing.packQty) * 1e3) / 1e3 : null);
    const formatChanged = prevF.packaging !== packaging
      || prevF.packUnit !== packUnit
      || existing.unit !== unit
      || (packaging === "confezione" && prevPackQty !== roundedPackQty);
    if (formatChanged) {
      const archivedCount = await countArchivedReceiptsForProduct(targetProductId);
      if (archivedCount > 0) {
        const speseTxt = archivedCount === 1 ? "1 spesa archiviata" : `${archivedCount} spese archiviate`;
        const proceed = await confirmDialog(
          "Modifica formato articolo",
          `Questo articolo \xE8 presente in <strong>${speseTxt}</strong>.<br><br>Modificando <strong>imballo, unit\xE0 o contenuto netto</strong> sull\u2019articolo esistente, i dati storici di formato e prezzo negli scontrini archiviati resteranno congelati, ma i futuri confronti statistici potrebbero risultare disomogenei.<br><br>Per un formato diverso \xE8 consigliabile usare <strong>\u00ABCrea nuovo\u00BB</strong>. Vuoi modificare comunque l\u2019articolo esistente?`,
          "Modifica comunque",
          { overlay: true, cancelFirst: true, confirmClass: "btn-primary", cancelLabel: "Annulla", themed: true, backdropClose: false }
        );
        if (!proceed) return;
      }
    }
  }
  const pendingCats = $("#productForm")?._pendingCategories || [];
  const pendingCat = pendingCats.find((x) => x.id === categoryId) || null;
  let relinkMatch = null;
  let relinkReceipts = [];
  if (isNew) {
    relinkReceipts = await getAll("archivedReceipts");
    const candidate = findOrphanProductMatch({ itemName, brand, packaging, packUnit, packQty: roundedPackQty }, products, relinkReceipts);
    if (candidate) {
      const dpPreview = productDisplayParts({ itemName, brand, packaging, packUnit, packQty: roundedPackQty, packPieces, unit, name });
      const relinkLabel = [dpPreview.title, dpPreview.brand].filter(Boolean).join(" ") || name;
      const yesRelink = await promptArchiveRelink({
        entityLabel: "L\u2019articolo",
        entityName: relinkLabel,
        receiptCount: candidate.receiptCount
      });
      if (yesRelink) relinkMatch = candidate;
    }
  }
  const prodDraft = {
    id: targetProductId || (relinkMatch ? relinkMatch.primaryId : (updatingPendingNew && existingOverride?.product?.id ? existingOverride.product.id : uuid())),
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
    createdAt: existing?.createdAt || existingOverride?.product?.createdAt || now(),
    updatedAt: now()
  };
  const payload = {
    targetProductId,
    saveAsNew,
    product: prodDraft,
    selectedStores: selected,
    priceRecords,
    pendingCategory: pendingCat,
    pendingCategories: pendingCats,
    relinkMatch,
    relinkReceipts
  };
  if (deferCommit) {
    state.currentModal = null;
    state.currentModalKeep = false;
    await state.productReturnFn?.({ saved: true, deferred: true, saveAsNew: !!saveAsNew, updatingPendingNew: !!updatingPendingNew, product: prodDraft, pendingProductSave: payload });
    return;
  }
  const prod = await commitProductPayload(payload);
  let addedToList = false;
  let alreadyInList = false;
  if (addToList) {
    const curListItems = await activeItems();
    if (curListItems.some((i) => i.productId === prod.id)) {
      alreadyInList = true;
    } else {
      const addStoreEl = $("#addNewProdStore");
      let targetStoreId = null;
      if (addStoreEl) {
        targetStoreId = addStoreEl.value || null;
      } else {
        const st = await settings();
        if (st.defaultStoreId && selected.includes(st.defaultStoreId)) targetStoreId = st.defaultStoreId;
        else if (selected.length === 1) targetStoreId = selected[0];
        else targetStoreId = st.defaultStoreId || null;
      }
      const manualAmountMinor = addDiscountUnitMinor !== null ? Math.round(addDiscountUnitMinor * addQty) : null;
      await actuallyAddItem(prod.id, targetStoreId, addQty, manualAmountMinor, addDiscountUnitMinor);
      addedToList = true;
    }
  }
  const addedMsg = relinkMatch
    ? (addedToList ? "Articolo ricollegato allo storico e inserito nella lista" : "Articolo aggiunto e ricollegato allo storico")
    : (addedToList ? "Articolo aggiunto e inserito nella lista" : "Articolo aggiunto");
  const savedMsg = addedToList ? "Articolo salvato e inserito nella lista" : (alreadyInList ? "Articolo salvato (gi\xE0 nella lista)" : "Articolo salvato");
  const resultMsg = isNew ? addedMsg : savedMsg;
  if (returnPage === "addItem") {
    state.currentModal = null;
    state.currentModalKeep = false;
    await openAddItem();
    showToast(resultMsg);
  } else if (returnPage === "editor" || returnPage === "replaceItem") {
    state.currentModal = null;
    state.currentModalKeep = false;
    const retResult = await state.productReturnFn?.({ saved: true, saveAsNew: !!saveAsNew, product: prod });
    if (retResult !== false) showToast(resultMsg);
  } else if (returnPage === "categoryDetail") {
    state.currentModal = null;
    state.currentModalKeep = false;
    await openCategoryForm(returnCategoryId, true);
    showToast(resultMsg);
  } else if (returnPage === "categoryPicker") {
    state.currentModal = null;
    state.currentModalKeep = false;
    await openCategoryProductPicker(returnCategoryId);
    showToast(resultMsg);
  } else {
    closeModal(false);
    if (returnPage === "list" && isNew) {
      if (addToList) {
        await renderList();
        showToast(addedMsg);
      } else {
        await openNewListItemEditor(prod.id);
      }
    } else if (returnPage === "list") {
      await openAddItem();
      showToast(addedToList ? "Articolo aggiornato e inserito nella lista" : (alreadyInList ? "Articolo aggiornato (gi\xE0 nella lista)" : "Articolo aggiornato"));
    } else if (returnPage === "categories") {
      await renderCategories();
      showToast(resultMsg);
    } else if (isNew && !saveAsNew && returnPage === "products") {
      await openProductForm(null, "products", null, null, categoryId);
      showToast(addedMsg);
    } else {
      state.page = "products";
      await render();
      showToast(resultMsg);
    }
  }
}

export async function deleteProduct(productId, returnCategoryId = null) {
  const [p, associations, prices, items, allCats, receipts] = await Promise.all([
    getOne("products", productId),
    getAll("productStores"),
    getAll("productPrices"),
    getAll("shoppingListItems"),
    getAll("categories"),
    getAll("archivedReceipts")
  ]);
  const cMap = Object.fromEntries(allCats.map((c) => [c.id, c]));
  const frozenReceipts = p ? prepareFrozenReceiptsForProductDelete(new Set([productId]), { [productId]: p }, cMap, receipts) : [];
  const tx = state.db.transaction(["products", "productStores", "productPrices", "shoppingListItems", "archivedReceipts", "tombstones"], "readwrite");
  tx.objectStore("products").delete(productId);
  for (const x of associations) if (x.productId === productId) tx.objectStore("productStores").delete(x.id);
  for (const x of prices) if (x.productId === productId) tx.objectStore("productPrices").delete(x.id);
  for (const x of items) if (x.productId === productId) tx.objectStore("shoppingListItems").delete(x.id);
  for (const fr of frozenReceipts) tx.objectStore("archivedReceipts").put(fr);
  tx.objectStore("tombstones").put({ id: uuid(), entityType: "product", entityId: productId, deletedAt: now(), revision: Date.now() });
  await txDone(tx);
  if (returnCategoryId) {
    await openCategoryForm(returnCategoryId);
  } else {
    state.page = "products";
    await render();
  }
  showToast("Articolo eliminato");
}
