// Lista della spesa attiva: esperienza in corsia ad una mano, filtri negozio/reparto, editor In corsia, sostituzione e celebrazione cassa (v. 1.96)
import { state } from "./state.js";
import { ICONS, SVG_FILTER_CLEAR, SWIPE_REPLACE_SVG } from "./data.js";
import { $, bindNumericValidation, buildPriceLookup, computeListItemPricing, displayUnit, esc, eurosFromInput, fitSingleLineTitles, fitStoreChipLabels, fmtQtyUnit, isConfezionePackaging, money, moneyPerUnit, moneyPlain, now, parseQty, productDisplayParts, qtyValid, quantityStepValue, storeChipHtml, storeHasColors, uuid } from "./calculations.js";
import { activeItems, activeList, allCategoriesSorted, allStoresSorted, delOne, getAll, getOne, putOne, replaceItems, settings, snapshotItems, txDone } from "./storage.js";
import { alertDiscountPriceInvalid, bindSwipeDelete, closeModal, confirmDialog, customDropdown, modal, releaseModalKeyboard, resetGlobalInputUndoBaseline, selectAllOnFocus, setAppScrollTop, setPage, showToast, showUndoToast, singleFilterHtml, swipeWrap, syncLockedScrollY, updateHeader, updateSingleFilterUI, wireCustomDropdown, wireSingleFilter } from "./ui.js";
import { currentSavedListId, isSavedListModified, openSavedListsWindow, saveListAs, setCurrentSavedList } from "./history.js";
import { openArchiveCurrentListModal } from "./archive.js";
import { commitProductPayload, openProductForm } from "./products.js";
import { openProductPickerModal } from "./picker.js";
import { render } from "./router.js";

const fmtEurInput = (minor) => (minor !== undefined && minor !== null && Number.isFinite(minor))
  ? (minor / 100).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false })
  : "";

function persistStoreFilter(storeKey) {
  state.selectedStore = storeKey || "all";
  state.selectedStores = state.selectedStore === "all"
    ? ["all"]
    : [state.selectedStore === "__none__" ? "none" : state.selectedStore];
  try {
    localStorage.setItem("spesaSuMisura.selectedStore", state.selectedStore === "__none__" ? "none" : state.selectedStore);
    localStorage.setItem("spesaSuMisura.selectedStores", JSON.stringify(state.selectedStores));
  } catch (_) {}
}

function persistCategoryFilter(catKey) {
  state.selectedCategory = catKey || "all";
  try {
    localStorage.setItem("spesaSuMisura.selectedCategory", state.selectedCategory);
  } catch (_) {}
}

export async function actuallyAddItem(productId, storeId, quantity, manualAmountMinor = null, manualUnitPriceMinor = null, checked = false) {
  const l = await activeList();
  const ts = now();
  const item = {
    id: uuid(),
    listId: l.id,
    productId,
    storeId: storeId || null,
    quantity: Number(quantity) || 1,
    manualAmountMinor: manualAmountMinor !== undefined ? manualAmountMinor : null,
    manualUnitPriceMinor: manualUnitPriceMinor !== undefined ? manualUnitPriceMinor : null,
    checked: !!checked,
    createdAt: ts,
    updatedAt: ts
  };
  await putOne("shoppingListItems", item);
  return item;
}

async function upsertCatalogPrice(productId, storeId, amountMinor) {
  if (!productId || !storeId) return;
  const [assocs, prices] = await Promise.all([getAll("productStores"), getAll("productPrices")]);
  const hasAssoc = assocs.some((a) => a.productId === productId && a.storeId === storeId);
  const existingPr = prices.find((p) => p.productId === productId && p.storeId === storeId);
  const tx = state.db.transaction(["productStores", "productPrices"], "readwrite");
  if (!hasAssoc) {
    tx.objectStore("productStores").put({ id: uuid(), productId, storeId, createdAt: now() });
  }
  if (amountMinor !== null && !Number.isNaN(amountMinor)) {
    tx.objectStore("productPrices").put({
      id: existingPr ? existingPr.id : uuid(),
      productId,
      storeId,
      amountMinor,
      currency: "EUR",
      updatedAt: now()
    });
  } else if (existingPr) {
    tx.objectStore("productPrices").delete(existingPr.id);
  }
  await txDone(tx);
}

function showCheckoutCelebration(storeLabel = "", summary = null) {
  const titleText = storeLabel ? `Spesa completata da ${storeLabel}!` : "Hai messo tutto nel carrello!";
  const summaryHtml = summary && summary.count > 0
    ? `<div class="celebrate-summary tnum">${summary.count} ${summary.count === 1 ? "articolo" : "articoli"} \u00B7 Totale ${esc(money(summary.totalMinor || 0))}</div>`
    : "";
  const body = `<div class="celebrate-box">
    <img src="${esc(state.CART_CELEBRATION_IMG)}" alt="Carrello completo" class="celebrate-img" onerror="this.onerror=null;this.src='./icon-512.png'">
    <h3 class="celebrate-title">${esc(titleText)}</h3>
    ${summaryHtml}
    <p class="celebrate-sub">Ottimo lavoro, puoi andare in cassa! Archivia subito lo scontrino per tenere aggiornate le statistiche e lo storico prezzi.</p>
  </div>`;
  modal(
    "Spesa completata!",
    body,
    [
      { label: "Chiudi", class: "btn-plain", action: () => closeModal(false) },
      {
        label: "Archivia spesa",
        class: "btn-primary",
        action: async () => {
          await openArchiveCurrentListModal({ returnPage: "list" });
          closeModal(false, { immediate: true, skipScrollRestore: true });
        }
      }
    ],
    { center: true, blueHeader: true, closeButton: true, backdropClose: false }
  );
}

function updateFooterUI(items, priceLookup) {
  const footer = $("#listFooter");
  if (!footer) return;
  footer.classList.toggle("hidden", state.page !== "list");
  let expectedMinor = 0;
  let purchasedMinor = 0;
  let checkedCount = 0;
  let missingCount = 0;
  for (const it of items) {
    const pr = computeListItemPricing(it, priceLookup);
    if (pr.priceMissing) missingCount++;
    expectedMinor += pr.lineTotalMinor;
    if (it.checked) {
      checkedCount++;
      purchasedMinor += pr.lineTotalMinor;
    }
  }
  const counterEl = $("#listCounter");
  const purchasedEl = $("#purchasedTotal");
  const totalEl = $("#totalValue");
  const missingEl = $("#missingPrices");
  const progBg = $("#listProgressBg");
  const progBar = $("#listProgressBar");
  const pct = items.length > 0 ? Math.round((checkedCount / items.length) * 100) : 0;
  if (counterEl) counterEl.textContent = `${checkedCount}/${items.length}`;
  if (purchasedEl) purchasedEl.textContent = moneyPlain(purchasedMinor);
  if (totalEl) totalEl.textContent = money(expectedMinor);
  if (progBg) progBg.style.width = `${pct}%`;
  if (progBar) progBar.style.width = `${pct}%`;
  if (missingEl) {
    missingEl.textContent = missingCount > 0 ? `${missingCount} N/D` : "";
    missingEl.classList.toggle("hidden", missingCount === 0);
  }
}

export async function renderList() {
  updateHeader();

  const [storesList, routes, cats, products, prices, itemsRaw, savedLists, curSavedId] = await Promise.all([
    allStoresSorted(),
    getAll("storeCategoryRoutes"),
    allCategoriesSorted(),
    getAll("products"),
    getAll("productPrices"),
    activeItems(),
    getAll("savedLists"),
    currentSavedListId()
  ]);

  const sMap = Object.fromEntries(storesList.map((s) => [s.id, s]));
  const cMap = Object.fromEntries(cats.map((c) => [c.id, c]));
  const pMap = Object.fromEntries(products.map((p) => [p.id, p]));
  const priceLookup = buildPriceLookup(prices);

  const allValidItems = itemsRaw.filter((i) => !!pMap[i.productId]);
  const curSavedList = curSavedId ? savedLists.find((l) => l.id === curSavedId) : null;
  const isMod = curSavedList ? isSavedListModified(curSavedList, allValidItems, pMap, sMap) : false;

  // Store e reparti presenti nella lista corrente
  const storeCounts = new Map();
  let hasNoStore = false;
  const catCounts = new Map();
  let hasNoCat = false;
  for (const it of allValidItems) {
    if (it.storeId && sMap[it.storeId]) {
      storeCounts.set(it.storeId, (storeCounts.get(it.storeId) || 0) + 1);
    } else {
      hasNoStore = true;
      storeCounts.set("__none__", (storeCounts.get("__none__") || 0) + 1);
    }
    const p = pMap[it.productId];
    if (p?.categoryId && cMap[p.categoryId]) {
      catCounts.set(p.categoryId, (catCounts.get(p.categoryId) || 0) + 1);
    } else {
      hasNoCat = true;
      catCounts.set("__none__", (catCounts.get("__none__") || 0) + 1);
    }
  }
  const listStores = storesList.filter((s) => storeCounts.has(s.id));
  const listCats = cats.filter((c) => catCounts.has(c.id));

  // Convalida filtri negozio e reparto attivi
  if (state.selectedStore !== "all") {
    if (state.selectedStore === "__none__" && !hasNoStore) persistStoreFilter("all");
    else if (state.selectedStore !== "__none__" && !storeCounts.has(state.selectedStore)) persistStoreFilter("all");
  }
  if (state.selectedCategory && state.selectedCategory !== "all") {
    if (state.selectedCategory === "__none__" && !hasNoCat) persistCategoryFilter("all");
    else if (state.selectedCategory !== "__none__" && !catCounts.has(state.selectedCategory)) persistCategoryFilter("all");
  } else {
    state.selectedCategory = "all";
  }

  const routePosMap = new Map();
  for (const r of routes) routePosMap.set(`${r.storeId}|${r.categoryId}`, r.position);
  const routePosition = (sid, catId) => {
    if (!sid || !catId) return 99999;
    return routePosMap.get(`${sid}|${catId}`) ?? 99999;
  };

  const listTitleHtml = curSavedList
    ? esc(curSavedList.name)
    : "Lista della spesa";
  const subtitleStatsText = allValidItems.length
    ? `${allValidItems.length} ${allValidItems.length === 1 ? "articolo" : "articoli"}${listStores.length ? ` \u00B7 ${listStores.length} ${listStores.length === 1 ? "negozio" : "negozi"}` : ""}`
    : "";
  const subtitleHtml = (subtitleStatsText || isMod)
    ? `<div class="list-subtitle-row muted small tnum">${subtitleStatsText ? `<span>${subtitleStatsText}</span>` : ""}${isMod ? '<button type="button" class="list-mod-badge list-save-badge-btn" id="quickSaveListBtn">salva</button>' : ""}</div>`
    : "";

  const listStoreOpts = (hasNoStore ? [{ id: "__none__", label: "Senza negozio", html: '<span class="it">Senza negozio</span>' }] : [])
    .concat(listStores.map((st) => ({ id: st.id, label: st.name, html: storeHasColors(st) ? storeChipHtml(st) : "" })));
  const listCatOpts = (hasNoCat ? [{ id: "__none__", label: "Senza reparto", html: '<span class="it">Senza reparto</span>' }] : [])
    .concat(listCats.map((c) => ({ id: c.id, label: c.name })));

  const hasActiveListFilter = state.selectedStore !== "all" || state.selectedCategory !== "all";
  const listFiltersHtml = allValidItems.length > 0 ? `
    <div class="filters-box-stacked list-filters-box">
      <div class="filters-stack-col">
        ${singleFilterHtml({ id: "listStoreFilter", allLabel: "Tutti i negozi", options: listStoreOpts, selectedValue: state.selectedStore, searchUppercase: true })}
        ${singleFilterHtml({ id: "listCatFilter", allLabel: "Tutti i reparti", options: listCatOpts, selectedValue: state.selectedCategory, searchUppercase: true })}
      </div>
      <button type="button" class="icon-btn-subtle filters-reset-btn${hasActiveListFilter ? "" : " dim"}" id="resetListFiltersBtn" ${hasActiveListFilter ? "" : "disabled"} aria-label="Azzera filtri" title="Azzera filtri">${SVG_FILTER_CLEAR}</button>
    </div>
  ` : "";

  $("#appMain").innerHTML = `
    <div class="list-page">
      <div class="list-top-bar">
        <div class="list-title-block">
          <h1 class="list-page-title">${listTitleHtml}</h1>
          ${subtitleHtml}
        </div>
        <div class="list-top-actions">
          <button type="button" class="icon-btn-subtle" id="listMenuBtn" aria-label="Opzioni lista" title="Altre opzioni">${ICONS.dots}</button>
        </div>
      </div>
      ${listFiltersHtml}
      <div class="list-groups" id="shoppingListGroups"></div>
    </div>
  `;

  const groupsEl = $("#shoppingListGroups");
  const resetBtn = $("#resetListFiltersBtn");

  const paintList = () => {
    let visibleItems = state.selectedStore === "all"
      ? allValidItems
      : allValidItems.filter((it) => {
        const sk = it.storeId && sMap[it.storeId] ? it.storeId : "__none__";
        return sk === state.selectedStore;
      });
    if (state.selectedCategory !== "all") {
      visibleItems = visibleItems.filter((it) => {
        const p = pMap[it.productId];
        const ck = p?.categoryId && cMap[p.categoryId] ? p.categoryId : "__none__";
        return ck === state.selectedCategory;
      });
    }

    const activeFilter = state.selectedStore !== "all" || state.selectedCategory !== "all";
    if (resetBtn) {
      resetBtn.disabled = !activeFilter;
      resetBtn.classList.toggle("dim", !activeFilter);
    }

    updateFooterUI(visibleItems, priceLookup);

    const groupKeys = [];
    if (state.selectedStore === "all") {
      for (const st of listStores) {
        if (visibleItems.some((it) => it.storeId === st.id)) groupKeys.push(st.id);
      }
      if (hasNoStore && visibleItems.some((it) => !it.storeId || !sMap[it.storeId])) groupKeys.push("__none__");
    } else if (visibleItems.length) {
      groupKeys.push(state.selectedStore);
    }

    const groupsHtml = visibleItems.length ? groupKeys.map((gk) => {
      const storeObj = gk === "__none__" ? null : sMap[gk];
      const gItems = visibleItems.filter((it) => {
        const sk = it.storeId && sMap[it.storeId] ? it.storeId : "__none__";
        return sk === gk;
      }).sort((a, b) => {
        const pa = pMap[a.productId], pb = pMap[b.productId];
        if (gk !== "__none__") {
          const d = routePosition(gk, pa.categoryId) - routePosition(gk, pb.categoryId);
          if (d) return d;
        }
        const ca = cMap[pa.categoryId]?.name || "";
        const cb = cMap[pb.categoryId]?.name || "";
        return ca.localeCompare(cb, "it", { sensitivity: "base" }) ||
          (pa.name || "").localeCompare(pb.name || "", "it", { sensitivity: "base" });
      });

      let gTotalMinor = 0;
      for (const it of gItems) {
        gTotalMinor += computeListItemPricing(it, priceLookup).lineTotalMinor;
      }

      const rowsHtml = gItems.map((it) => {
        const p = pMap[it.productId];
        const dp = productDisplayParts(p);
        const du = displayUnit(p);
        const cat = p.categoryId ? cMap[p.categoryId] : null;
        const pricing = computeListItemPricing(it, priceLookup);
        const qtyStr = `${fmtQtyUnit(it.quantity, p.unit)} ${du}`;

        let unitPriceHtml = "";
        if (pricing.priceMissing) {
          unitPriceHtml = `<span class="is-nd-txt">N/D \u20AC/${esc(du)}</span>`;
        } else if (pricing.effectiveUnitPriceMinor === 0) {
          unitPriceHtml = '<span class="promo-price-badge">Gratis</span>';
        } else if (pricing.isPromo) {
          unitPriceHtml = `<span class="promo-price-badge tnum">${esc(moneyPerUnit(pricing.effectiveUnitPriceMinor, du))}</span>`;
        } else {
          unitPriceHtml = `<span class="tnum">${esc(moneyPerUnit(pricing.effectiveUnitPriceMinor, du))}</span>`;
        }

        const totalHtml = pricing.priceMissing
          ? '<span class="is-nd-txt">N/D</span>'
          : `<span class="tnum${pricing.isPromo ? " is-promo-txt" : ""}">${money(pricing.lineTotalMinor)}</span>`;

        return swipeWrap(`
          <div class="shop-row${it.checked ? " is-checked" : ""}" data-list-item="${it.id}">
            <label class="shop-check-hit" aria-label="Segna ${esc(dp.title)} nel carrello">
              <input type="checkbox" class="shop-check-input" data-toggle-check="${it.id}"${it.checked ? " checked" : ""}>
              <span class="shop-check-box">${ICONS.check}</span>
            </label>
            <button type="button" class="shop-row-body prod-card-btn" data-edit-item="${it.id}">
              <div class="prod-card-body-row prod-card-head-row">
                <div class="row-main-line prod-row-title-1line">${dp.titleHtml}</div>
                <div class="shop-row-qty tnum">${esc(qtyStr)}</div>
              </div>
              <div class="prod-card-body-row">
                <div class="prod-row-brand brand-bold-blue">${dp.brand ? esc(dp.brand) : "&nbsp;"}</div>
                <div class="shop-row-unitprice">${unitPriceHtml}</div>
              </div>
              <div class="prod-card-body-row">
                <div class="prod-row-cat${cat ? "" : " it"}">${cat ? esc(cat.name) : "Senza reparto"}</div>
                <div class="shop-row-total">${totalHtml}</div>
              </div>
            </button>
          </div>
        `, "swipe-compact", { leftAction: { label: "Sostituisci", icon: SWIPE_REPLACE_SVG } });
      }).join("");

      return `
        <section class="store-group">
          <div class="store-group-head">
            <div class="store-group-name">
              ${storeObj ? storeChipHtml(storeObj, { defaultBold: true }) : '<span class="it">Senza negozio</span>'}
            </div>
            <div class="store-group-summary tnum">${gItems.length} ${gItems.length === 1 ? "articolo" : "articoli"} \u00B7 <strong>${money(gTotalMinor)}</strong></div>
          </div>
          <div class="store-group-rows">${rowsHtml}</div>
        </section>
      `;
    }).join("") : (allValidItems.length ? `
      <div class="empty list-empty">
        <strong>Nessun articolo corrisponde ai filtri attivi.</strong><br>
        Usa il pulsante di azzeramento filtri qui sopra per rivedere tutta la lista.
      </div>
    ` : `
      <div class="empty list-empty">
        <strong>La lista della spesa \xE8 vuota.</strong><br>
        Tocca <strong>+</strong> qui sotto per inserire articoli dal catalogo oppure carica una lista salvata.
        ${savedLists.length ? `<div style="margin-top:14px"><button type="button" class="btn btn-secondary" id="emptyLoadSavedBtn">${ICONS.folder}<span>Carica lista salvata</span></button></div>` : ""}
      </div>
    `);

    groupsEl.innerHTML = groupsHtml;
    $("#emptyLoadSavedBtn")?.addEventListener("click", () => openSavedListsWindow("load"));

    const itemById = new Map(visibleItems.map((it) => [it.id, it]));

    // Checkboxes in corsia (toggle istantaneo senza full re-render)
    groupsEl.querySelectorAll("[data-toggle-check]").forEach((cb) => {
      cb.addEventListener("change", async () => {
        const id = cb.dataset.toggleCheck;
        const it = itemById.get(id);
        if (!it) return;
        const wasAllChecked = visibleItems.length > 0 && visibleItems.every((x) => x.checked);
        it.checked = cb.checked;
        it.updatedAt = now();
        await putOne("shoppingListItems", it);

        const row = cb.closest(".shop-row");
        row?.classList.toggle("is-checked", it.checked);

        updateFooterUI(visibleItems, priceLookup);

        const nowAllChecked = visibleItems.length > 0 && visibleItems.every((x) => x.checked);
        if (!wasAllChecked && nowAllChecked) {
          const storeLabel = state.selectedStore !== "all" && state.selectedStore !== "__none__"
            ? (sMap[state.selectedStore]?.name || "")
            : "";
          let totMinor = 0;
          for (const vi of visibleItems) totMinor += computeListItemPricing(vi, priceLookup).lineTotalMinor;
          showCheckoutCelebration(storeLabel, { count: visibleItems.length, totalMinor: totMinor });
        }
      });
    });

    // Tap sulla riga -> Sheet "In corsia"
    groupsEl.querySelectorAll("[data-edit-item]").forEach((btn) => {
      btn.addEventListener("click", () => openItemEditor(btn.dataset.editItem));
    });

    // Swipe destra = rimuovi con Annulla; Swipe sinistra = sostituisci articolo
    bindSwipeDelete(
      groupsEl,
      "[data-list-item]",
      async (row) => {
        const id = row.dataset.listItem;
        const removed = itemById.get(id);
        if (!removed) return false;
        await delOne("shoppingListItems", id);
        await renderList();
        showUndoToast("Articolo rimosso dalla lista", async () => {
          await putOne("shoppingListItems", removed);
          if (state.page === "list") await renderList();
        });
      },
      {
        onSwipeLeft: (row) => {
          const id = row.dataset.listItem;
          if (id) openReplaceItemPicker(id);
        }
      }
    );

    fitSingleLineTitles($("#appMain"));
    fitStoreChipLabels(groupsEl);
  };

  // Event wiring
  $("#listMenuBtn")?.addEventListener("click", () => openListMenu());
  $("#quickSaveListBtn")?.addEventListener("click", async () => {
    if (!curSavedList) return;
    if (!allValidItems.length) { showToast("La lista \xE8 vuota."); return; }
    const prevSavedList = {
      ...curSavedList,
      items: Array.isArray(curSavedList.items) ? curSavedList.items.map((x) => ({ ...x })) : []
    };
    await saveListAs(curSavedList.name, curSavedList);
    await renderList();
    showUndoToast("Lista salvata", async () => {
      await putOne("savedLists", prevSavedList);
      await setCurrentSavedList(prevSavedList.id);
      if (state.page === "list") await renderList();
    });
  });

  if (allValidItems.length > 0) {
    wireSingleFilter("listStoreFilter", {
      searchUppercase: true,
      onSelect: (val) => {
        persistStoreFilter(val || "all");
        updateSingleFilterUI("listStoreFilter", { allLabel: "Tutti i negozi", options: listStoreOpts, selectedValue: state.selectedStore });
        paintList();
      }
    });
    wireSingleFilter("listCatFilter", {
      searchUppercase: true,
      onSelect: (val) => {
        persistCategoryFilter(val || "all");
        updateSingleFilterUI("listCatFilter", { allLabel: "Tutti i reparti", options: listCatOpts, selectedValue: state.selectedCategory });
        paintList();
      }
    });
    resetBtn?.addEventListener("click", () => {
      persistStoreFilter("all");
      persistCategoryFilter("all");
      updateSingleFilterUI("listStoreFilter", { allLabel: "Tutti i negozi", options: listStoreOpts, selectedValue: "all" });
      updateSingleFilterUI("listCatFilter", { allLabel: "Tutti i reparti", options: listCatOpts, selectedValue: "all" });
      paintList();
    });
  }

  paintList();

  if (state.restoreListScroll) {
    state.restoreListScroll = false;
    requestAnimationFrame(() => setAppScrollTop(state.listScrollY || 0, "auto"));
  }
}

// Menu compatto opzioni lista (Salva, Carica, Nuova sessione/rimuovi spunte, Svuota)
export async function openListMenu(opts = {}) {
  const [items, savedLists, products, storesList, cats] = await Promise.all([
    activeItems(),
    getAll("savedLists"),
    getAll("products"),
    allStoresSorted(),
    allCategoriesSorted()
  ]);
  const pMap = Object.fromEntries(products.map((p) => [p.id, p]));
  const sMap = Object.fromEntries(storesList.map((s) => [s.id, s]));
  const cMap = Object.fromEntries(cats.map((c) => [c.id, c]));
  const hasFilters = state.selectedStore !== "all" || (state.selectedCategory && state.selectedCategory !== "all");
  const filteredItems = items.filter((it) => {
    if (state.selectedStore !== "all") {
      const sk = it.storeId && sMap[it.storeId] ? it.storeId : "__none__";
      if (sk !== state.selectedStore) return false;
    }
    if (state.selectedCategory && state.selectedCategory !== "all") {
      const p = pMap[it.productId];
      const ck = p?.categoryId && cMap[p.categoryId] ? p.categoryId : "__none__";
      if (ck !== state.selectedCategory) return false;
    }
    return true;
  });
  const hasItems = items.length > 0;
  const hasFiltered = filteredItems.length > 0;
  const hasChecked = items.some((i) => i.checked);

  const body = `<div class="action-sheet-groups">
    <div class="action-sheet-group">
      <button type="button" class="action-sheet-item" id="lmSave"${hasItems ? "" : " disabled"}>
        <span class="action-sheet-ico is-blue">${ICONS.saveEdit}</span>
        <span class="action-sheet-txt"><strong>Salva lista con nome</strong><span class="muted small">Salva questa spesa come modello riutilizzabile</span></span>
      </button>
      <button type="button" class="action-sheet-item" id="lmLoad"${savedLists.length ? "" : " disabled"}>
        <span class="action-sheet-ico is-green">${ICONS.folder}</span>
        <span class="action-sheet-txt"><strong>Elenco liste salvate</strong><span class="muted small">${savedLists.length} ${savedLists.length === 1 ? "lista disponibile" : "liste disponibili"}</span></span>
      </button>
    </div>
    <div class="action-sheet-group">
      <button type="button" class="action-sheet-item" id="lmUncheck"${hasChecked ? "" : " disabled"}>
        <span class="action-sheet-ico is-slate">${ICONS.undo}</span>
        <span class="action-sheet-txt"><strong>Rimuovi tutte le spunte</strong><span class="muted small">Riporta tutti gli articoli fuori dal carrello</span></span>
      </button>
      <button type="button" class="action-sheet-item is-danger" id="lmClear"${hasFiltered ? "" : " disabled"}>
        <span class="action-sheet-ico is-danger">${ICONS.trash}</span>
        <span class="action-sheet-txt"><strong>${hasFilters ? "Rimuovi articoli filtrati" : "Svuota lista corrente"}</strong><span class="muted small">${hasFilters ? `Rimuove i ${filteredItems.length} articoli visibili dai filtri attivi` : "Rimuove tutti gli articoli dalla lista attiva"}</span></span>
      </button>
    </div>
    <div class="action-sheet-group">
      <button type="button" class="action-sheet-item" id="lmArchive"${hasItems ? "" : " disabled"}>
        <span class="action-sheet-ico is-amber">${ICONS.receipt}</span>
        <span class="action-sheet-txt"><strong>Archivia spesa corrente</strong><span class="muted small">Congela prezzi e crea gli scontrini in archivio</span></span>
      </button>
    </div>
  </div>`;

  modal("Opzioni lista", body, [], { alignTop: true, blueHeader: true, closeButton: true, backdropClose: false, instant: !!opts?.instant });

  // Uniforma l'altezza di tutte le opzioni della finestra (es. pari a "Salva lista con nome")
  const menuItems = [...document.querySelectorAll("#modalRoot .action-sheet-groups .action-sheet-item")];
  if (menuItems.length) {
    let maxH = 0;
    for (const el of menuItems) maxH = Math.max(maxH, el.offsetHeight || 0);
    if (maxH > 0) for (const el of menuItems) el.style.minHeight = `${maxH}px`;
  }

  $("#lmSave")?.addEventListener("click", () => {
    openSavedListsWindow("save", { onClose: () => openListMenu() });
  });
  $("#lmLoad")?.addEventListener("click", () => {
    openSavedListsWindow("load", { onClose: () => openListMenu() });
  });
  $("#lmArchive")?.addEventListener("click", async () => {
    await openArchiveCurrentListModal({
      returnPage: "list",
      onCancel: async () => {
        await openListMenu({ instant: true });
        syncLockedScrollY(state.listScrollY || 0);
        state.page = "list";
        state.pageStack = [];
        await render();
      }
    });
    closeModal(false, { immediate: true, skipScrollRestore: true });
  });
  $("#lmUncheck")?.addEventListener("click", async () => {
    closeModal(false);
    const prev = await snapshotItems();
    const tx = state.db.transaction("shoppingListItems", "readwrite");
    const os = tx.objectStore("shoppingListItems");
    for (const it of items) {
      if (it.checked) os.put({ ...it, checked: false, updatedAt: now() });
    }
    await txDone(tx);
    await setPage("list", { remember: false, clearStack: true });
    showUndoToast("Spunte rimosse", async () => {
      await replaceItems(prev);
      await renderList();
    });
  });
  $("#lmClear")?.addEventListener("click", async () => {
    const title = hasFilters ? `Rimuovi ${filteredItems.length} articoli filtrati` : "Svuota lista";
    const msg = hasFilters
      ? "Rimuovere dalla lista solo gli articoli filtrati attualmente visibili?"
      : "Rimuovere tutti gli articoli dalla lista attiva?";
    const yes = await confirmDialog(title, msg, hasFilters ? "Rimuovi" : "Svuota", { overlay: true, cancelFirst: true, blueHeader: true });
    if (!yes) return;
    closeModal(false);
    const prev = await snapshotItems();
    const prevCur = await currentSavedListId();
    if (hasFilters) {
      const rmIds = new Set(filteredItems.map((x) => x.id));
      const remaining = prev.filter((x) => !rmIds.has(x.id));
      await replaceItems(remaining);
      if (!remaining.length) await setCurrentSavedList(null);
    } else {
      await replaceItems([]);
      await setCurrentSavedList(null);
    }
    await setPage("list", { remember: false, clearStack: true });
    showUndoToast(hasFilters ? "Articoli filtrati rimossi" : "Lista svuotata", async () => {
      await replaceItems(prev);
      await setCurrentSavedList(prevCur);
      await renderList();
    });
  });
}

// Aggiungi articolo alla lista (Picker unificato + creazione rapida)
export async function openAddItem(opts = {}) {
  const curItems = await activeItems();
  const inListSet = new Set(curItems.map((i) => i.productId));
  const avs = state.addItemViewState || (state.addItemViewState = { store: "all", cat: "all", query: "", scrollTop: 0 });

  await openProductPickerModal({
    title: "Aggiungi alla lista",
    initialStoreId: avs.store || "all",
    initialCategoryId: avs.cat || "all",
    initialQuery: avs.query || "",
    showStoreFilter: true,
    showCategoryFilter: true,
    inListProductIds: inListSet,
    createNewLabel: "Crea nuovo articolo e aggiungi",
    keepOpenOnSelect: true,
    instant: !!opts?.instant,
    onFilterChange: ({ store, cat, query }) => {
      avs.store = store || "all";
      avs.cat = cat || "all";
      avs.query = query || "";
    },
    onSelect: async (prod, ctx) => {
      await openNewListItemEditor(prod.id, {
        preselectedStoreId: ctx?.selectedStore || null,
        onReturn: () => openAddItem()
      });
    },
    onCreateNew: (prefillName, ctx) => {
      return openProductForm(null, "list", null, async () => {
        await openAddItem({ instant: true });
        syncLockedScrollY(state.listScrollY || 0);
        state.page = "list";
        state.pageStack = [];
        await render();
      }, ctx?.selectedCategory || null, [], null, {
        prefillName,
        presetStore: ctx?.selectedStore || (avs.store && avs.store !== "all" && avs.store !== "__none__" ? avs.store : null),
        defaultAddToList: true
      });
    }
  });
}

// Sostituisci articolo nella lista (pre-filtrato sul reparto dell'articolo attuale)
async function openReplaceItemPicker(itemId, returnOpts = {}) {
  const [item, curItems] = await Promise.all([getOne("shoppingListItems", itemId), activeItems()]);
  if (!item) return;
  const activeProd = returnOpts.pendingReplaceProduct || returnOpts.pendingProductSave?.product || await getOne("products", item.productId);
  const inListOthers = new Set(curItems.filter((x) => x.id !== itemId).map((x) => x.productId));
  const reopenEditorIfNeeded = async (opts = {}) => {
    if (!returnOpts.returnToEditor) return;
    await openItemEditor(item.id, opts);
  };

  await openProductPickerModal({
    title: "Sostituisci articolo",
    initialStoreId: (returnOpts.draftItem?.storeId ?? item.storeId) || "all",
    initialCategoryId: activeProd?.categoryId || "all",
    showStoreFilter: true,
    showCategoryFilter: true,
    excludeProductIds: new Set([activeProd?.id || item.productId]),
    inListProductIds: inListOthers,
    createNewLabel: "Crea nuovo sostituto",
    keepOpenOnSelect: !!returnOpts.returnToEditor,
    instant: !!returnOpts?.instant,
    onClose: returnOpts.returnToEditor
      ? () => reopenEditorIfNeeded({
        draftItem: returnOpts.draftItem,
        pendingProductSave: returnOpts.pendingProductSave,
        pendingReplaceProduct: returnOpts.pendingReplaceProduct
      })
      : undefined,
    onSelect: async (nextProd) => {
      const baseQty = Number(returnOpts.draftItem?.quantity ?? item.quantity) || 1;
      const isNextInt = isConfezionePackaging(nextProd.packaging, nextProd.unit) || nextProd.unit === "pz";
      const nextQty = isNextInt ? Math.max(1, Math.min(9999, Math.round(baseQty))) : baseQty;
      if (returnOpts.returnToEditor) {
        // Sostituzione differita: si salva solo premendo Salva o Nel carrello in "In corsia"
        const nextDraft = {
          ...(returnOpts.draftItem || {}),
          quantity: nextQty,
          manualAmountMinor: null,
          manualUnitPriceMinor: null
        };
        await openItemEditor(item.id, {
          draftItem: nextDraft,
          pendingReplaceProduct: nextProd
        });
        return;
      }
      const prevItem = { ...item };
      await putOne("shoppingListItems", {
        ...item,
        productId: nextProd.id,
        quantity: nextQty,
        manualAmountMinor: null,
        manualUnitPriceMinor: null,
        updatedAt: now()
      });
      await renderList();
      showUndoToast("Articolo sostituito", async () => {
        await putOne("shoppingListItems", prevItem);
        if (state.page === "list") await renderList();
      });
    },
    onCreateNew: (prefillName, ctx) => {
      return openProductForm(null, returnOpts.returnToEditor ? "editor" : "replaceItem", null, async (res) => {
        if (!res?.saved || !res.product) {
          await openReplaceItemPicker(item.id, { ...returnOpts, instant: true });
          syncLockedScrollY(state.listScrollY || 0);
          state.page = "list";
          state.pageStack = [];
          await render();
          return;
        }
        const baseQty = Number(returnOpts.draftItem?.quantity ?? item.quantity) || 1;
        const isNextInt = isConfezionePackaging(res.product.packaging, res.product.unit) || res.product.unit === "pz";
        const nextQty = isNextInt ? Math.max(1, Math.min(9999, Math.round(baseQty))) : baseQty;
        if (returnOpts.returnToEditor) {
          const nextDraft = {
            ...(returnOpts.draftItem || {}),
            quantity: nextQty,
            manualAmountMinor: null,
            manualUnitPriceMinor: null
          };
          await openItemEditor(item.id, {
            draftItem: nextDraft,
            pendingReplaceProduct: res.product,
            pendingProductSave: res.pendingProductSave || null,
            instant: true
          });
          syncLockedScrollY(state.listScrollY || 0);
          state.page = "list";
          state.pageStack = [];
          await render();
          return;
        }
        await putOne("shoppingListItems", {
          ...item,
          productId: res.product.id,
          quantity: nextQty,
          manualAmountMinor: null,
          manualUnitPriceMinor: null,
          updatedAt: now()
        });
        state.page = "list";
        state.pageStack = [];
        await render();
      }, ctx?.selectedCategory || activeProd?.categoryId || null, [], null, {
        prefillName,
        presetStore: (returnOpts.draftItem?.storeId ?? item.storeId) || ctx?.selectedStore || null
      });
    }
  });
}

// Editor rapido "Modifica assegnazioni" per aggiungere un nuovo articolo scelto dal picker
export async function openNewListItemEditor(productId, opts = {}) {
  const [dbProd, storesList, assocs, prices, cats, stg, archivedReceipts] = await Promise.all([
    getOne("products", productId),
    allStoresSorted(),
    getAll("productStores"),
    getAll("productPrices"),
    allCategoriesSorted(),
    settings(),
    getAll("archivedReceipts")
  ]);
  const prod = opts.pendingProductSave?.product || dbProd;
  if (!prod) return;

  const prodStores = opts.pendingProductSave?.selectedStores
    ? opts.pendingProductSave.selectedStores
    : assocs.filter((a) => a.productId === productId).map((a) => a.storeId);
  const priceLookup = buildPriceLookup(prices);
  if (opts.pendingProductSave?.priceRecords) {
    for (const s of storesList) priceLookup.delete(`${prod.id}|${s.id}`);
    for (const pr of opts.pendingProductSave.priceRecords) {
      priceLookup.set(`${prod.id}|${pr.storeId}`, { productId: prod.id, storeId: pr.storeId, amountMinor: pr.amountMinor });
    }
  }
  const catName = opts.pendingProductSave?.pendingCategory?.name
    || (prod.categoryId ? (cats.find((c) => c.id === prod.categoryId)?.name || "") : "");

  // Ultimo prezzo unitario scontato (> 0) nello storico archiviato per singolo supermercato (Opzione B)
  const sortedReceipts = [...archivedReceipts].sort((a, b) => {
    const da = String(a.purchaseDate || (a.archivedAt || "").slice(0, 10));
    const db = String(b.purchaseDate || (b.archivedAt || "").slice(0, 10));
    if (da !== db) return db.localeCompare(da);
    return String(b.archivedAt || "").localeCompare(String(a.archivedAt || ""));
  });
  const archivedPromoByStore = new Map();
  for (const r of sortedReceipts) {
    if (!r.storeId || archivedPromoByStore.has(r.storeId)) continue;
    for (const it of (r.items || [])) {
      if (it.productId !== prod.id) continue;
      const eff = Number(it.effectiveUnitPriceMinor);
      if (
        it.isPromo &&
        !it.priceMissing &&
        it.effectiveUnitPriceMinor !== null &&
        it.effectiveUnitPriceMinor !== undefined &&
        Number.isFinite(eff) &&
        eff > 0
      ) {
        archivedPromoByStore.set(r.storeId, eff);
        break;
      }
    }
  }

  let defaultStore = opts.preselectedStoreId || "";
  if (!defaultStore && state.selectedStore !== "all" && state.selectedStore !== "__none__") {
    defaultStore = state.selectedStore;
  }
  if (!defaultStore && prodStores.length === 1) defaultStore = prodStores[0];
  if (!defaultStore && stg.defaultStoreId && storesList.some((s) => s.id === stg.defaultStoreId)) {
    defaultStore = stg.defaultStoreId;
  }

  const initStoreId = defaultStore || null;
  const initListMinor = initStoreId ? (priceLookup.get(`${prod.id}|${initStoreId}`)?.amountMinor ?? null) : null;
  const rawInitPromo = initStoreId ? (archivedPromoByStore.get(initStoreId) ?? null) : null;
  const initArchivedPromoMinor = (
    rawInitPromo !== null &&
    rawInitPromo > 0 &&
    (initListMinor === null || rawInitPromo < initListMinor)
  ) ? rawInitPromo : null;

  const baseItem = {
    id: null,
    productId: prod.id,
    storeId: initStoreId,
    quantity: 1,
    manualAmountMinor: null,
    manualUnitPriceMinor: initArchivedPromoMinor,
    checked: false
  };
  const draftItem = opts.draftItem ? { ...baseItem, ...opts.draftItem, productId: prod.id } : baseItem;
  if (isConfezionePackaging(prod.packaging, prod.unit) || prod.unit === "pz") {
    draftItem.quantity = Math.max(1, Math.min(9999, Math.round(Number(draftItem.quantity) || 1)));
  }

  await openUnifiedItemSheet({
    mode: "add",
    product: prod,
    sourceProductId: productId,
    categoryName: catName,
    item: draftItem,
    savedItem: null,
    storesList,
    priceLookup,
    archivedPromoByStore,
    pendingProductSave: opts.pendingProductSave || null,
    onReturn: typeof opts.onReturn === "function" ? opts.onReturn : undefined,
    instant: !!opts.instant
  });
}

// Editor "In corsia" per modificare quantità, negozio, listino, sconto, anagrafica o sostituzione di un articolo in lista
async function openItemEditor(itemId, extra = {}) {
  const [item, storesList, prices, cats] = await Promise.all([
    getOne("shoppingListItems", itemId),
    allStoresSorted(),
    getAll("productPrices"),
    allCategoriesSorted()
  ]);
  if (!item) return;

  const dbProd = await getOne("products", item.productId);
  const prod = extra.pendingProductSave?.product || extra.pendingReplaceProduct || dbProd;
  if (!prod) return;

  const priceLookup = buildPriceLookup(prices);
  if (extra.pendingProductSave?.priceRecords) {
    // Riflette i prezzi modificati nell'anteprima differita
    for (const s of storesList) priceLookup.delete(`${prod.id}|${s.id}`);
    for (const pr of extra.pendingProductSave.priceRecords) {
      priceLookup.set(`${prod.id}|${pr.storeId}`, { productId: prod.id, storeId: pr.storeId, amountMinor: pr.amountMinor });
    }
  }

  const catName = extra.pendingProductSave?.pendingCategory?.name
    || (prod.categoryId ? (cats.find((c) => c.id === prod.categoryId)?.name || "") : "");

  const draftItem = extra.draftItem ? { ...item, ...extra.draftItem } : item;
  if (isConfezionePackaging(prod.packaging, prod.unit) || prod.unit === "pz") {
    draftItem.quantity = Math.max(1, Math.min(9999, Math.round(Number(draftItem.quantity) || 1)));
  }

  await openUnifiedItemSheet({
    mode: "edit",
    product: prod,
    sourceProductId: item.productId,
    categoryName: catName,
    item: draftItem,
    savedItem: item,
    storesList,
    priceLookup,
    pendingProductSave: extra.pendingProductSave || null,
    pendingReplaceProduct: extra.pendingReplaceProduct || null,
    instant: !!extra.instant
  });
}

async function openUnifiedItemSheet({ mode, product, sourceProductId = null, categoryName = "", item, savedItem = null, storesList, priceLookup, archivedPromoByStore = null, pendingProductSave = null, pendingReplaceProduct = null, onReturn = undefined, instant = false }) {
  const isAdd = mode === "add";
  const dp = productDisplayParts(product);
  const du = displayUnit(product);
  const isIntQty = isConfezionePackaging(product.packaging, product.unit) || product.unit === "pz";

  const initStoreId = item.storeId || "";
  const getCatalogPriceFor = (sid) => {
    if (!sid) return null;
    const pr = priceLookup.get(`${product.id}|${sid}`);
    return pr ? pr.amountMinor : null;
  };
  const getArchivedPromoFor = (sid, listMinor) => {
    if (!sid || !archivedPromoByStore) return null;
    const promoMinor = archivedPromoByStore.get(sid);
    if (promoMinor === undefined || promoMinor === null || !Number.isFinite(promoMinor) || promoMinor <= 0) {
      return null;
    }
    if (listMinor !== null && listMinor !== undefined && !Number.isNaN(listMinor) && promoMinor >= listMinor) {
      return null;
    }
    return promoMinor;
  };

  let curStoreId = initStoreId;
  const initListMinor = getCatalogPriceFor(curStoreId);

  const resolveItemPromoMinor = (src) => {
    if (!src) return null;
    if (src.manualUnitPriceMinor !== null && src.manualUnitPriceMinor !== undefined) {
      return src.manualUnitPriceMinor;
    }
    if (src.manualAmountMinor !== null && src.manualAmountMinor !== undefined && Number(src.quantity) > 0) {
      return Math.round(src.manualAmountMinor / Number(src.quantity));
    }
    return null;
  };
  const initPromoMinor = resolveItemPromoMinor(item);
  const initFree = initPromoMinor === 0;

  const baseSavedItem = savedItem || item;
  const savedStoreId = baseSavedItem.storeId || "";
  const savedQty = Number(baseSavedItem.quantity) || 1;
  const savedPromoMinor = resolveItemPromoMinor(baseSavedItem);

  const storeOptions = [{ id: "", name: "Senza negozio" }].concat(
    storesList.map((s) => {
      const pr = getCatalogPriceFor(s.id);
      const chip = storeHasColors(s) ? storeChipHtml(s) : esc(s.name);
      const prTxt = pr !== null ? ` <span class="muted small tnum">${esc(moneyPerUnit(pr, du))}</span>` : "";
      return { id: s.id, name: s.name, labelHtml: chip, menuHtml: `<span class="dd-store-opt">${chip}${prTxt}</span>` };
    })
  );

  const activeToolMode = pendingReplaceProduct
    ? "replace"
    : (pendingProductSave?.saveAsNew ? "new" : "edit");

  const quickToolsHtml = isAdd ? `
    <div class="aisle-quick-tools" role="radiogroup" aria-label="Azione articolo">
      <button type="button" role="radio" aria-checked="${activeToolMode === "edit"}" class="btn btn-secondary btn-small aisle-tool-opt${activeToolMode === "edit" ? " is-selected" : ""}" id="aisleEditProductBtn" data-aisle-tool="edit"><span class="aisle-tool-top"><span class="prod-mode-radio" aria-hidden="true"></span>${ICONS.pencil}</span><span>Modifica</span></button>
      <button type="button" role="radio" aria-checked="${activeToolMode === "new"}" class="btn btn-secondary btn-save-new-tool btn-small aisle-tool-opt aisle-tool-opt-new${activeToolMode === "new" ? " is-selected" : ""}" id="aisleSaveAsNewProductBtn" data-aisle-tool="new"><span class="aisle-tool-top"><span class="prod-mode-radio" aria-hidden="true"></span>${ICONS.plusCircle}</span><span>Salva nuovo</span></button>
    </div>
  ` : `
    <div class="aisle-quick-tools is-three" role="radiogroup" aria-label="Azione articolo">
      <button type="button" role="radio" aria-checked="${activeToolMode === "edit"}" class="btn btn-secondary btn-small aisle-tool-opt${activeToolMode === "edit" ? " is-selected" : ""}" id="aisleEditProductBtn" data-aisle-tool="edit"><span class="aisle-tool-top"><span class="prod-mode-radio" aria-hidden="true"></span>${ICONS.pencil}</span><span>Modifica</span></button>
      <button type="button" role="radio" aria-checked="${activeToolMode === "new"}" class="btn btn-secondary btn-save-new-tool btn-small aisle-tool-opt aisle-tool-opt-new${activeToolMode === "new" ? " is-selected" : ""}" id="aisleSaveAsNewProductBtn" data-aisle-tool="new"><span class="aisle-tool-top"><span class="prod-mode-radio" aria-hidden="true"></span>${ICONS.plusCircle}</span><span>Salva nuovo</span></button>
      <button type="button" role="radio" aria-checked="${activeToolMode === "replace"}" class="btn btn-secondary btn-small aisle-tool-opt${activeToolMode === "replace" ? " is-selected" : ""}" id="aisleReplaceBtn" data-aisle-tool="replace"><span class="aisle-tool-top"><span class="prod-mode-radio" aria-hidden="true"></span>${ICONS.replace}</span><span>Sostituisci</span></button>
    </div>
  `;

  const unitLabelHtml = dp.isSfuso
    ? `<span class="sfuso-unit-orange">${esc(du)}</span>`
    : esc(du);

  const hasPendingChanges = !!(pendingProductSave || pendingReplaceProduct);
  const pendingPrefix = pendingProductSave?.saveAsNew ? "Nuovo articolo pronto" : "Modifiche pronte";
  const pendingNoteText = isAdd
    ? `${pendingPrefix}: premi Metti nel carrello o Aggiungi alla lista per confermare, o &quot;x&quot; per annullare.`
    : (!item.checked
      ? `${pendingPrefix}: premi Metti nel carrello o Salva modifiche per confermare, o &quot;x&quot; per annullare.`
      : `${pendingPrefix}: premi Salva modifiche per confermare, o &quot;x&quot; per annullare.`);

  const body = `
    <div class="aisle-sheet">
      <div class="aisle-prod-head">
        <div class="aisle-prod-title">${dp.titleHtml}</div>
        ${dp.brand ? `<div class="aisle-prod-brand brand-bold-blue">${esc(dp.brand)}</div>` : ""}
        ${categoryName ? `<div class="aisle-prod-dept">${esc(categoryName)}</div>` : ""}
        ${hasPendingChanges ? `<div class="aisle-pending-note">${pendingNoteText}</div>` : ""}
        ${quickToolsHtml}
      </div>

      <div class="field inline-field-row aisle-qty-row">
        <label for="aisleQty" class="inline-field-lbl">Quantit\xE0 (${unitLabelHtml})</label>
        <div class="qty-stepper inline-qty-stepper">
          <button type="button" class="step-btn" id="aisleQtyMinus" aria-label="Diminuisci">\u2212</button>
          <input type="text" inputmode="${isIntQty ? "numeric" : "decimal"}" enterkeyhint="next" class="tnum" id="aisleQty" value="${esc(fmtQtyUnit(item.quantity, isIntQty ? "pz" : product.unit))}" autocomplete="off">
          <button type="button" class="step-btn" id="aisleQtyPlus" aria-label="Aumenta">+</button>
        </div>
      </div>

      <div class="field">
        <label>Negozio</label>
        ${customDropdown("aisleStore", curStoreId, storeOptions, false, false, false)}
      </div>

      <div class="aisle-grid-2">
        <div class="field">
          <label for="aisleListPrice">Listino (\u20AC/${unitLabelHtml})</label>
          <input type="text" inputmode="decimal" enterkeyhint="next" class="tnum" id="aisleListPrice" placeholder="N/D" value="${esc(fmtEurInput(initListMinor))}" autocomplete="off"${!curStoreId ? " disabled" : ""}>
        </div>
        <div class="field">
          <label for="aislePromoPrice">Scontato (\u20AC/${unitLabelHtml})</label>
          <div class="input-clear-wrap">
            <input type="text" inputmode="decimal" enterkeyhint="done" class="tnum has-fixed-clear input-discount-green" id="aislePromoPrice" data-no-global-undo="1" value="${initFree ? "" : esc(fmtEurInput(initPromoMinor))}" autocomplete="off"${initFree ? " disabled" : ""}>
            <button type="button" class="input-clear-btn is-always-visible" id="aisleClearPromoBtn" aria-label="Annulla prezzo scontato" title="Annulla prezzo scontato"${initFree ? " disabled" : ""}>\u00D7</button>
          </div>
        </div>
      </div>

      <div class="check-line-wrap" style="margin:2px 0 12px">
        <label class="check-line check-line-fit">
          <input type="checkbox" class="cb-3d" id="aisleFreeOffer"${initFree ? " checked" : ""}>
          <span>Offerta gratuita (0,00 \u20AC)</span>
        </label>
      </div>

      <div class="aisle-subtotal-bar">
        <div>
          <span class="aisle-sub-lbl">SUBTOTALE</span>
          <span class="aisle-sub-save is-green small tnum" id="aisleSaveHint"></span>
        </div>
        <strong class="aisle-sub-val tnum" id="aisleSubtotalVal">0,00 \u20AC</strong>
      </div>
    </div>
  `;

  const saveAction = async (markChecked = null) => {
    const qty = parseQty($("#aisleQty").value);
    if (!qtyValid(qty, product.unit, product.packaging)) {
      showToast(isIntQty ? "Inserisci un numero intero da 1 a 9999." : "Inserisci una quantit\xE0 valida (max 9999, 3 decimali).");
      return;
    }
    const storeId = $("#aisleStore").value || null;
    const listPriceRaw = ($("#aisleListPrice").value || "").trim();
    const listPriceMinor = storeId ? eurosFromInput(listPriceRaw) : null;
    if (storeId && Number.isNaN(listPriceMinor)) {
      showToast("Controlla il prezzo di listino (0\u20139999, max 2 decimali).");
      return;
    }

    let promoUnitMinor = null;
    if ($("#aisleFreeOffer").checked) {
      promoUnitMinor = 0;
    } else {
      const promoRaw = ($("#aislePromoPrice").value || "").trim();
      const parsedPromo = eurosFromInput(promoRaw);
      if (Number.isNaN(parsedPromo)) {
        showToast("Controlla il prezzo scontato (0\u20139999, max 2 decimali).");
        return;
      }
      if (parsedPromo !== null && listPriceMinor !== null && !Number.isNaN(listPriceMinor) && parsedPromo >= listPriceMinor) {
        $("#aislePromoPrice")?.classList.add("invalid");
        await alertDiscountPriceInvalid(listPriceMinor);
        $("#aislePromoPrice")?.focus();
        return;
      }
      promoUnitMinor = parsedPromo !== null && parsedPromo > 0 ? parsedPromo : null;
    }

    let targetProductId = product.id;
    if (pendingProductSave) {
      const committed = await commitProductPayload(pendingProductSave);
      if (committed?.id) targetProductId = committed.id;
    }

    // Aggiorna prezzo di listino in catalogo se cambiato (solo se negozio selezionato)
    if (storeId) {
      const prevListMinor = getCatalogPriceFor(storeId);
      if (listPriceMinor !== prevListMinor) {
        await upsertCatalogPrice(targetProductId, storeId, listPriceMinor);
      }
    }

    const manualUnitPriceMinor = promoUnitMinor;
    const manualAmountMinor = promoUnitMinor !== null ? Math.round(promoUnitMinor * qty) : null;

    if (isAdd) {
      const checkedOnAdd = markChecked === true;
      await actuallyAddItem(targetProductId, storeId, qty, manualAmountMinor, manualUnitPriceMinor, checkedOnAdd);
      await renderList();
      showToast(checkedOnAdd ? "Articolo messo nel carrello" : "Articolo aggiunto alla lista");
      closeModal(true);
    } else {
      const nextChecked = markChecked !== null ? markChecked : !!item.checked;
      const beforeItems = await activeItems();
      const wasAllChecked = beforeItems.length > 0 && beforeItems.every((x) => x.checked);
      await putOne("shoppingListItems", {
        ...item,
        productId: targetProductId,
        storeId,
        quantity: qty,
        manualAmountMinor,
        manualUnitPriceMinor,
        checked: nextChecked,
        updatedAt: now()
      });
      closeModal(false);
      await renderList();
      if (markChecked === true && !wasAllChecked) {
        const afterItems = await activeItems();
        const filteredAfter = state.selectedStore === "all"
          ? afterItems
          : afterItems.filter((x) => (x.storeId || "__none__") === state.selectedStore);
        if (filteredAfter.length > 0 && filteredAfter.every((x) => x.checked)) {
          const stObj = state.selectedStore !== "all" && state.selectedStore !== "__none__"
            ? storesList.find((s) => s.id === state.selectedStore)
            : null;
          let totMinor = 0;
          for (const fa of filteredAfter) totMinor += computeListItemPricing(fa, priceLookup).lineTotalMinor;
          showCheckoutCelebration(stObj?.name || "", { count: filteredAfter.length, totalMinor: totMinor });
        }
      }
    }
  };

  const buttons = isAdd
    ? [
      { label: "Metti nel carrello", labelHtml: "Metti nel<br>carrello", class: "btn-create-new", action: () => saveAction(true) },
      { label: "Aggiungi alla lista", labelHtml: "Aggiungi alla<br>lista", class: "btn-primary", action: () => saveAction(false) }
    ]
    : (!item.checked
      ? [
        { label: "Metti nel carrello", labelHtml: `${ICONS.cart}<span class="btn-label-stack">Metti nel<br>carrello</span>`, class: "btn-create-new", action: () => saveAction(true) },
        { id: "aisleSaveBtn", label: "Salva modifiche", labelHtml: "Salva<br>modifiche", class: "btn-primary", disabled: !hasPendingChanges, action: () => saveAction(false) }
      ]
      : [
        { label: "Annulla", class: "btn-plain", action: () => closeModal(false) },
        { id: "aisleSaveBtn", label: "Salva modifiche", class: "btn-primary", disabled: !hasPendingChanges, action: () => saveAction(true) }
      ]);

  modal(isAdd ? "Modifica assegnazioni" : "In corsia", body, buttons, {
    alignTop: true,
    blueHeader: true,
    stickyFooter: true,
    closeButton: true,
    backdropClose: false,
    keepModalOnClose: !!(isAdd && onReturn),
    onClose: isAdd ? onReturn : undefined,
    instant: !!instant
  });

  wireCustomDropdown("aisleStore");

  const qtyInp = $("#aisleQty");
  const storeInp = $("#aisleStore");
  const listPrInp = $("#aisleListPrice");
  const promoPrInp = $("#aislePromoPrice");
  const freeCb = $("#aisleFreeOffer");
  const clearPromoBtn = $("#aisleClearPromoBtn");
  const subValEl = $("#aisleSubtotalVal");
  const saveHintEl = $("#aisleSaveHint");
  const saveBtnEl = $("#aisleSaveBtn");

  bindNumericValidation(qtyInp, isIntQty ? { type: "int", min: 1, max: 9999 } : { type: "decimal", max: 9999, maxDecimals: 3 });
  bindNumericValidation(listPrInp, { type: "decimal", max: 9999.99, maxDecimals: 2 });
  bindNumericValidation(promoPrInp, { type: "decimal", max: 9999.99, maxDecimals: 2 });

  selectAllOnFocus(qtyInp);
  selectAllOnFocus(listPrInp);
  selectAllOnFocus(promoPrInp);
  if (listPrInp) listPrInp.dataset.undoInitial = fmtEurInput(initListMinor);

  const syncSaveBtnState = () => {
    if (isAdd || !saveBtnEl) return;
    if (hasPendingChanges) {
      saveBtnEl.disabled = false;
      return;
    }
    const curStore = storeInp.value || "";
    const curQty = parseQty(qtyInp.value);
    const qtyChanged = !Number.isFinite(curQty) || Math.abs(curQty - savedQty) > 1e-6;
    const storeChanged = curStore !== savedStoreId;
    const curListMinor = curStore ? eurosFromInput(listPrInp.value) : null;
    const origListMinor = curStore ? getCatalogPriceFor(curStore) : null;
    const listChanged = !!curStore && (Number.isNaN(curListMinor) || curListMinor !== origListMinor);
    const curPromoMinor = freeCb.checked ? 0 : eurosFromInput(promoPrInp.value);
    const promoChanged = Number.isNaN(curPromoMinor) || curPromoMinor !== savedPromoMinor;
    saveBtnEl.disabled = !(qtyChanged || storeChanged || listChanged || promoChanged);
  };

  const recalcSubtotal = () => {
    const qty = parseQty(qtyInp.value);
    const validQ = Number.isFinite(qty) && qty > 0 ? qty : 0;
    const listM = storeInp.value ? eurosFromInput(listPrInp.value) : null;
    const rawPromoM = freeCb.checked ? 0 : eurosFromInput(promoPrInp.value);
    const promoM = freeCb.checked ? 0 : (rawPromoM !== null && !Number.isNaN(rawPromoM) && rawPromoM > 0 ? rawPromoM : null);
    if (clearPromoBtn) clearPromoBtn.disabled = freeCb.checked;

    const hasList = listM !== null && !Number.isNaN(listM) && listM >= 0;
    const promoTooHigh = !freeCb.checked && hasList && rawPromoM !== null && !Number.isNaN(rawPromoM) && rawPromoM >= listM;
    promoPrInp?.classList.toggle("invalid", promoTooHigh);

    syncSaveBtnState();

    const hasPromo = freeCb.checked || promoM !== null;
    const effUnit = hasPromo ? (freeCb.checked ? 0 : promoM) : (hasList ? listM : null);

    if (effUnit === null || validQ <= 0) {
      subValEl.textContent = "N/D";
      saveHintEl.textContent = "";
      return;
    }
    const lineTot = Math.round(effUnit * validQ);
    subValEl.textContent = money(lineTot);
    if (hasPromo && hasList && listM > effUnit) {
      const saved = Math.round((listM - effUnit) * validQ);
      saveHintEl.textContent = `Risparmi ${money(saved)}`;
    } else {
      saveHintEl.textContent = "";
    }
  };

  $("#aisleQtyMinus")?.addEventListener("click", () => {
    const cur = parseQty(qtyInp.value);
    const stepU = isIntQty ? "pz" : product.unit;
    const next = quantityStepValue(Number.isFinite(cur) && cur > 0 ? cur : 1, stepU, -1);
    qtyInp.value = fmtQtyUnit(next, stepU);
    recalcSubtotal();
  });
  $("#aisleQtyPlus")?.addEventListener("click", () => {
    const cur = parseQty(qtyInp.value);
    const stepU = isIntQty ? "pz" : product.unit;
    const next = quantityStepValue(Number.isFinite(cur) && cur > 0 ? cur : 1, stepU, 1);
    qtyInp.value = fmtQtyUnit(next, stepU);
    recalcSubtotal();
  });

  storeInp.addEventListener("change", () => {
    curStoreId = storeInp.value || "";
    if (!curStoreId) {
      listPrInp.value = "";
      listPrInp.disabled = true;
      resetGlobalInputUndoBaseline(listPrInp, "");
      if (isAdd && !freeCb.checked) {
        promoPrInp.value = "";
        promoPrInp.classList.remove("invalid");
      }
    } else {
      listPrInp.disabled = false;
      const catPr = getCatalogPriceFor(curStoreId);
      const fmtVal = fmtEurInput(catPr);
      listPrInp.value = fmtVal;
      resetGlobalInputUndoBaseline(listPrInp, fmtVal);
      if (isAdd && !freeCb.checked) {
        const nextPromo = getArchivedPromoFor(curStoreId, catPr);
        promoPrInp.value = fmtEurInput(nextPromo);
        promoPrInp.classList.remove("invalid");
      }
    }
    recalcSubtotal();
  });

  freeCb.addEventListener("change", () => {
    promoPrInp.disabled = freeCb.checked;
    if (freeCb.checked) promoPrInp.value = "";
    recalcSubtotal();
  });

  if (clearPromoBtn) {
    let lastClrPromo = 0;
    const doClearPromo = (e) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      if (freeCb.checked) return;
      const t = Date.now();
      if (t - lastClrPromo < 220) return;
      lastClrPromo = t;
      promoPrInp.value = "";
      recalcSubtotal();
    };
    clearPromoBtn.addEventListener("touchstart", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    clearPromoBtn.addEventListener("mousedown", (e) => e.preventDefault());
    clearPromoBtn.addEventListener("pointerdown", doClearPromo);
    clearPromoBtn.addEventListener("click", doClearPromo);
  }

  qtyInp.addEventListener("input", recalcSubtotal);
  listPrInp.addEventListener("input", recalcSubtotal);
  promoPrInp.addEventListener("input", recalcSubtotal);
  listPrInp.addEventListener("blur", () => {
    const c = eurosFromInput(listPrInp.value);
    if (c !== null && !Number.isNaN(c)) listPrInp.value = fmtEurInput(c);
  });
  promoPrInp.addEventListener("blur", () => {
    const c = eurosFromInput(promoPrInp.value);
    if (c !== null && !Number.isNaN(c)) promoPrInp.value = fmtEurInput(c);
    recalcSubtotal();
  });

  // Navigazione con Invio tra i campi e chiusura tastiera sull'ultima casella
  qtyInp.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      e.preventDefault();
      if (listPrInp && !listPrInp.disabled) listPrInp.focus();
      else if (promoPrInp && !promoPrInp.disabled) promoPrInp.focus();
      else { qtyInp.blur(); releaseModalKeyboard(); }
    }
  });
  listPrInp.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      e.preventDefault();
      const c = eurosFromInput(listPrInp.value);
      if (c !== null && !Number.isNaN(c)) listPrInp.value = fmtEurInput(c);
      if (promoPrInp && !promoPrInp.disabled) promoPrInp.focus();
      else { listPrInp.blur(); releaseModalKeyboard(); }
    }
  });
  promoPrInp.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      e.preventDefault();
      const c = eurosFromInput(promoPrInp.value);
      if (c !== null && !Number.isNaN(c)) promoPrInp.value = fmtEurInput(c);
      recalcSubtotal();
      promoPrInp.blur();
      releaseModalKeyboard();
    }
  });

  const buildDraftSnapshot = () => {
    const parsedPromo = eurosFromInput(promoPrInp.value);
    return {
      storeId: storeInp.value || null,
      quantity: parseQty(qtyInp.value) || item.quantity,
      manualAmountMinor: null,
      manualUnitPriceMinor: freeCb.checked ? 0 : (parsedPromo !== null && !Number.isNaN(parsedPromo) && parsedPromo > 0 ? parsedPromo : null)
    };
  };

  // Azioni rapide "Modifica", "Salva nuovo" (anagrafica differita) e "Sostituisci" -> tornano a "Modifica assegnazioni" o "In corsia"
  const openDeferredProductEditor = async (forceSaveAsNew = false) => {
    const draftSnapshot = buildDraftSnapshot();
    const editProdId = isAdd ? (sourceProductId || product.id) : product.id;
    await openProductForm(
      editProdId,
      "editor",
      null,
      async (res) => {
        const nextPending = (res?.saved && res.pendingProductSave) ? res.pendingProductSave : pendingProductSave;
        if (isAdd) {
          await openNewListItemEditor(sourceProductId || product.id, {
            pendingProductSave: nextPending,
            draftItem: draftSnapshot,
            onReturn,
            instant: true
          });
        } else {
          await openItemEditor(item.id, {
            pendingProductSave: nextPending,
            pendingReplaceProduct,
            draftItem: draftSnapshot,
            instant: true
          });
        }
        syncLockedScrollY(state.listScrollY || 0);
        state.page = "list";
        state.pageStack = [];
        await render();
      },
      null,
      pendingProductSave?.pendingCategories || [],
      pendingProductSave || null,
      forceSaveAsNew ? { forceSaveAsNew: true } : {}
    );
    closeModal(false, { immediate: true, skipScrollRestore: true });
  };

  const setSelectedAisleTool = (mode) => {
    document.querySelectorAll(".aisle-quick-tools [data-aisle-tool]").forEach((btn) => {
      const act = btn.dataset.aisleTool === mode;
      btn.classList.toggle("is-selected", act);
      btn.setAttribute("aria-checked", String(act));
    });
  };

  $("#aisleEditProductBtn")?.addEventListener("click", () => {
    setSelectedAisleTool("edit");
    openDeferredProductEditor(false);
  });
  $("#aisleSaveAsNewProductBtn")?.addEventListener("click", () => {
    setSelectedAisleTool("new");
    openDeferredProductEditor(true);
  });

  $("#aisleReplaceBtn")?.addEventListener("click", () => {
    setSelectedAisleTool("replace");
    const draftSnapshot = buildDraftSnapshot();
    openReplaceItemPicker(item.id, {
      returnToEditor: true,
      draftItem: draftSnapshot,
      pendingProductSave,
      pendingReplaceProduct
    });
  });

  recalcSubtotal();
}
