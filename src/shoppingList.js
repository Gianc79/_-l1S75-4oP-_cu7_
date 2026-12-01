// Lista della spesa attiva: esperienza in corsia ad una mano, filtri negozio, editor bottom sheet, sostituzione e celebrazione cassa (v. 1.91)
import { state } from "./state.js";
import { ICONS, SWIPE_REPLACE_SVG } from "./data.js";
import { $, buildPriceLookup, computeListItemPricing, displayUnit, esc, eurosFromInput, fitStoreChipLabels, fmtQtyUnit, money, moneyPerUnit, moneyPlain, now, parseQty, productDisplayParts, qtyValid, quantityStepValue, storeChipHtml, storeHasColors, uuid } from "./calculations.js";
import { activeItems, activeList, allCategoriesSorted, allStoresSorted, delOne, getAll, getOne, putOne, replaceItems, settings, snapshotItems, txDone } from "./storage.js";
import { bindSwipeDelete, closeModal, confirmDialog, customDropdown, modal, selectAllOnFocus, setPage, showToast, showUndoToast, swipeWrap, updateHeader, wireCustomDropdown } from "./ui.js";
import { currentSavedListId, isSavedListModified, openSavedListsWindow, setCurrentSavedList } from "./history.js";
import { openArchiveCurrentListModal } from "./archive.js";
import { commitProductPayload, openProductForm } from "./products.js";
import { openProductPickerModal } from "./picker.js";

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

export async function actuallyAddItem(productId, storeId, quantity, manualAmountMinor = null, manualUnitPriceMinor = null) {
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
    checked: false,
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

function showCheckoutCelebration(storeLabel = "") {
  const titleText = storeLabel ? `Spesa completata da ${storeLabel}!` : "Hai messo tutto nel carrello!";
  const body = `<div class="celebrate-box">
    <img src="${esc(state.CART_CELEBRATION_IMG)}" alt="Carrello completo" class="celebrate-img">
    <h3 class="celebrate-title">${esc(titleText)}</h3>
    <p class="celebrate-sub">Vai in cassa! Quando hai finito puoi archiviare subito lo scontrino per tenere aggiornate le statistiche.</p>
  </div>`;
  modal(
    "Vai in cassa!",
    body,
    [
      { label: "Chiudi", class: "btn-plain", action: () => closeModal(false) },
      {
        label: "Archivia spesa",
        class: "btn-primary",
        action: () => {
          closeModal(false);
          openArchiveCurrentListModal({ returnPage: "list" });
        }
      }
    ],
    { center: true, closeButton: true, backdropClose: true }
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
  if (counterEl) counterEl.textContent = `${checkedCount}/${items.length}`;
  if (purchasedEl) purchasedEl.textContent = moneyPlain(purchasedMinor);
  if (totalEl) totalEl.textContent = money(expectedMinor);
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

  // Store presenti nella lista corrente
  const storeCounts = new Map();
  let hasNoStore = false;
  for (const it of allValidItems) {
    if (it.storeId && sMap[it.storeId]) {
      storeCounts.set(it.storeId, (storeCounts.get(it.storeId) || 0) + 1);
    } else {
      hasNoStore = true;
      storeCounts.set("__none__", (storeCounts.get("__none__") || 0) + 1);
    }
  }
  const listStores = storesList.filter((s) => storeCounts.has(s.id));

  // Convalida filtro negozio attivo
  if (state.selectedStore !== "all") {
    if (state.selectedStore === "__none__" && !hasNoStore) persistStoreFilter("all");
    else if (state.selectedStore !== "__none__" && !storeCounts.has(state.selectedStore)) persistStoreFilter("all");
  }

  const visibleItems = state.selectedStore === "all"
    ? allValidItems
    : allValidItems.filter((it) => {
      const sk = it.storeId && sMap[it.storeId] ? it.storeId : "__none__";
      return sk === state.selectedStore;
    });

  updateFooterUI(visibleItems, priceLookup);

  const routePosition = (sid, catId) => {
    if (!sid || !catId) return 99999;
    return routes.find((r) => r.storeId === sid && r.categoryId === catId)?.position ?? 99999;
  };

  // Raggruppa per negozio
  const groupKeys = [];
  if (state.selectedStore === "all") {
    for (const st of listStores) groupKeys.push(st.id);
    if (hasNoStore) groupKeys.push("__none__");
  } else {
    groupKeys.push(state.selectedStore);
  }

  const listTitleHtml = curSavedList
    ? `${esc(curSavedList.name)}${isMod ? ' <span class="home-mod-dot" title="Lista modificata rispetto al salvataggio"></span>' : ""}`
    : "Lista della spesa";

  const showStoreChips = allValidItems.length > 0 && (listStores.length + (hasNoStore ? 1 : 0)) > 1;
  const storeChipsHtml = showStoreChips ? `
    <div class="chip-scroll list-store-chips" role="tablist" aria-label="Filtra lista per negozio">
      <button type="button" class="filter-chip${state.selectedStore === "all" ? " active" : ""}" data-list-store="all">
        <span>Tutti</span><span class="chip-cnt tnum">${allValidItems.length}</span>
      </button>
      ${listStores.map((st) => {
        const active = state.selectedStore === st.id;
        const customStyle = active && st.bgColor
          ? ` style="background:${esc(st.bgColor)};color:${esc(st.textColor || "#ffffff")};border-color:transparent"`
          : (!active && st.bgColor ? ` style="border-color:${esc(st.bgColor)}55"` : "");
        return `<button type="button" class="filter-chip${active ? " active" : ""}" data-list-store="${st.id}"${customStyle}>
          <span>${esc(st.name)}</span><span class="chip-cnt tnum">${storeCounts.get(st.id)}</span>
        </button>`;
      }).join("")}
      ${hasNoStore ? `<button type="button" class="filter-chip${state.selectedStore === "__none__" ? " active" : ""}" data-list-store="__none__">
        <span class="it">Senza negozio</span><span class="chip-cnt tnum">${storeCounts.get("__none__")}</span>
      </button>` : ""}
    </div>
  ` : "";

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
    let gChecked = 0;
    for (const it of gItems) {
      gTotalMinor += computeListItemPricing(it, priceLookup).lineTotalMinor;
      if (it.checked) gChecked++;
    }

    // Sottogruppi per reparto nell'ordine del percorso
    const deptOrder = [];
    const byDept = new Map();
    for (const it of gItems) {
      const p = pMap[it.productId];
      const cat = p.categoryId ? cMap[p.categoryId] : null;
      const dk = cat ? cat.id : "__none__";
      if (!byDept.has(dk)) {
        deptOrder.push({ key: dk, name: cat ? cat.name : "Senza reparto", isNone: !cat });
        byDept.set(dk, []);
      }
      byDept.get(dk).push(it);
    }

    const deptsHtml = deptOrder.map((dept) => {
      const rowsHtml = byDept.get(dept.key).map((it) => {
        const p = pMap[it.productId];
        const dp = productDisplayParts(p);
        const du = displayUnit(p);
        const pricing = computeListItemPricing(it, priceLookup);
        const qtyStr = `${fmtQtyUnit(it.quantity, p.unit)} ${esc(du)}`;

        let priceMetaHtml = "";
        if (pricing.priceMissing) {
          priceMetaHtml = '<span class="is-nd-txt">prezzo N/D</span>';
        } else if (pricing.effectiveUnitPriceMinor === 0) {
          priceMetaHtml = '<span class="is-promo-txt">Gratis</span>';
        } else if (pricing.isPromo && pricing.listUnitPriceMinor !== null && pricing.listUnitPriceMinor !== pricing.effectiveUnitPriceMinor) {
          const pct = pricing.listUnitPriceMinor > 0 && pricing.effectiveUnitPriceMinor < pricing.listUnitPriceMinor
            ? Math.round(((pricing.listUnitPriceMinor - pricing.effectiveUnitPriceMinor) / pricing.listUnitPriceMinor) * 100)
            : 0;
          priceMetaHtml = `<span class="old-price-strike tnum">${esc(moneyPerUnit(pricing.listUnitPriceMinor, du))}</span> <span class="is-promo-txt tnum">${esc(moneyPerUnit(pricing.effectiveUnitPriceMinor, du))}${pct > 0 ? ` (-${pct}%)` : ""}</span>`;
        } else {
          priceMetaHtml = `<span class="tnum">${esc(moneyPerUnit(pricing.effectiveUnitPriceMinor, du))}</span>`;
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
            <button type="button" class="shop-row-body" data-edit-item="${it.id}">
              <div class="shop-row-main">
                <div class="shop-row-title">${dp.titleHtml}</div>
                ${dp.brand ? `<div class="shop-row-brand">${esc(dp.brand)}</div>` : ""}
                <div class="shop-row-meta">
                  <span class="tnum">${qtyStr}</span>
                  <span class="meta-sep">\u00B7</span>
                  ${priceMetaHtml}
                </div>
              </div>
              <div class="shop-row-total">${totalHtml}</div>
            </button>
          </div>
        `, "swipe-compact", { leftAction: { label: "Sostituisci", icon: SWIPE_REPLACE_SVG } });
      }).join("");

      return `
        <div class="dept-group">
          <div class="dept-head${dept.isNone ? " it" : ""}">${esc(dept.name)}</div>
          <div class="dept-rows">${rowsHtml}</div>
        </div>
      `;
    }).join("");

    return `
      <section class="store-group">
        <div class="store-group-head">
          <div class="store-group-name">
            ${storeObj ? storeChipHtml(storeObj, { defaultBold: true }) : '<span class="it">Senza negozio</span>'}
            <span class="store-group-count tnum">${gChecked}/${gItems.length}</span>
          </div>
          <strong class="store-group-total tnum">${money(gTotalMinor)}</strong>
        </div>
        ${deptsHtml}
      </section>
    `;
  }).join("") : `
    <div class="empty list-empty">
      <strong>La lista della spesa \xE8 vuota.</strong><br>
      Tocca <strong>+ Aggiungi</strong> qui sotto per inserire articoli dal catalogo oppure carica una lista salvata.
      ${savedLists.length ? `<div style="margin-top:14px"><button type="button" class="btn btn-secondary" id="emptyLoadSavedBtn">${ICONS.folder}<span>Carica lista salvata</span></button></div>` : ""}
    </div>
  `;

  $("#appMain").innerHTML = `
    <div class="list-page">
      <div class="list-top-bar">
        <div class="list-title-block">
          <h1 class="list-page-title">${listTitleHtml}</h1>
          ${allValidItems.length ? `<div class="muted small tnum">${allValidItems.length} ${allValidItems.length === 1 ? "articolo" : "articoli"}${listStores.length ? ` \u00B7 ${listStores.length} ${listStores.length === 1 ? "negozio" : "negozi"}` : ""}</div>` : ""}
        </div>
        <div class="list-top-actions">
          <button type="button" class="icon-btn-subtle" id="listSavedBtn" aria-label="Liste salvate" title="Liste salvate">${ICONS.folder}</button>
          <button type="button" class="icon-btn-subtle${allValidItems.length ? "" : " dim"}" id="listArchiveBtn" ${allValidItems.length ? "" : "disabled"} aria-label="Archivia spesa" title="Archivia spesa">${ICONS.receipt}</button>
          <button type="button" class="icon-btn-subtle" id="listMenuBtn" aria-label="Opzioni lista" title="Altre opzioni">${ICONS.dots}</button>
        </div>
      </div>
      ${storeChipsHtml}
      <div class="list-groups" id="shoppingListGroups">${groupsHtml}</div>
    </div>
  `;

  // Event wiring
  $("#listSavedBtn")?.addEventListener("click", () => openSavedListsWindow(allValidItems.length ? "load" : "load"));
  $("#emptyLoadSavedBtn")?.addEventListener("click", () => openSavedListsWindow("load"));
  $("#listArchiveBtn")?.addEventListener("click", () => openArchiveCurrentListModal({ returnPage: "list" }));
  $("#listMenuBtn")?.addEventListener("click", () => openListMenu());

  document.querySelectorAll("[data-list-store]").forEach((btn) => {
    btn.addEventListener("click", () => {
      persistStoreFilter(btn.dataset.listStore);
      renderList();
    });
  });

  const groupsEl = $("#shoppingListGroups");
  const itemById = new Map(visibleItems.map((it) => [it.id, it]));

  // Checkboxes in corsia (toggle istantaneo senza full re-render)
  groupsEl?.querySelectorAll("[data-toggle-check]").forEach((cb) => {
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

      // Aggiorna contatore gruppo negozio
      const storeSec = cb.closest(".store-group");
      if (storeSec) {
        const allInSec = storeSec.querySelectorAll(".shop-check-input");
        const chkInSec = storeSec.querySelectorAll(".shop-check-input:checked");
        const cntEl = storeSec.querySelector(".store-group-count");
        if (cntEl) cntEl.textContent = `${chkInSec.length}/${allInSec.length}`;
      }

      updateFooterUI(visibleItems, priceLookup);

      const nowAllChecked = visibleItems.length > 0 && visibleItems.every((x) => x.checked);
      if (!wasAllChecked && nowAllChecked) {
        const storeLabel = state.selectedStore !== "all" && state.selectedStore !== "__none__"
          ? (sMap[state.selectedStore]?.name || "")
          : "";
        showCheckoutCelebration(storeLabel);
      }
    });
  });

  // Tap sulla riga -> Bottom sheet "In corsia"
  groupsEl?.querySelectorAll("[data-edit-item]").forEach((btn) => {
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

  fitStoreChipLabels(groupsEl);

  if (state.restoreListScroll) {
    state.restoreListScroll = false;
    requestAnimationFrame(() => window.scrollTo({ top: state.listScrollY || 0, behavior: "auto" }));
  }
}

// Menu compatto opzioni lista (Salva, Carica, Nuova sessione/rimuovi spunte, Svuota)
export async function openListMenu() {
  const [items, savedLists] = await Promise.all([activeItems(), getAll("savedLists")]);
  const hasItems = items.length > 0;
  const hasChecked = items.some((i) => i.checked);

  const body = `<div class="action-sheet-list">
    <button type="button" class="action-sheet-item" id="lmSave"${hasItems ? "" : " disabled"}>
      <span class="action-sheet-ico is-blue">${ICONS.folder}</span>
      <span class="action-sheet-txt"><strong>Salva lista con nome</strong><span class="muted small">Salva questa spesa come modello riutilizzabile</span></span>
    </button>
    <button type="button" class="action-sheet-item" id="lmLoad"${savedLists.length ? "" : " disabled"}>
      <span class="action-sheet-ico is-green">${ICONS.listCheck}</span>
      <span class="action-sheet-txt"><strong>Carica lista salvata</strong><span class="muted small">${savedLists.length} ${savedLists.length === 1 ? "lista disponibile" : "liste disponibili"}</span></span>
    </button>
    <button type="button" class="action-sheet-item" id="lmArchive"${hasItems ? "" : " disabled"}>
      <span class="action-sheet-ico is-amber">${ICONS.receipt}</span>
      <span class="action-sheet-txt"><strong>Archivia spesa corrente</strong><span class="muted small">Congela prezzi e crea gli scontrini in archivio</span></span>
    </button>
    <button type="button" class="action-sheet-item" id="lmUncheck"${hasChecked ? "" : " disabled"}>
      <span class="action-sheet-ico is-slate">${ICONS.undo}</span>
      <span class="action-sheet-txt"><strong>Rimuovi tutte le spunte</strong><span class="muted small">Riporta tutti gli articoli fuori dal carrello</span></span>
    </button>
    <button type="button" class="action-sheet-item is-danger" id="lmClear"${hasItems ? "" : " disabled"}>
      <span class="action-sheet-ico is-danger">${ICONS.trash}</span>
      <span class="action-sheet-txt"><strong>Svuota lista corrente</strong><span class="muted small">Rimuove tutti gli articoli dalla lista attiva</span></span>
    </button>
  </div>`;

  modal("Opzioni lista", body, [], { sheet: true, closeButton: true, backdropClose: true });

  $("#lmSave")?.addEventListener("click", () => { closeModal(false); openSavedListsWindow("save"); });
  $("#lmLoad")?.addEventListener("click", () => { closeModal(false); openSavedListsWindow("load"); });
  $("#lmArchive")?.addEventListener("click", () => { closeModal(false); openArchiveCurrentListModal({ returnPage: "list" }); });
  $("#lmUncheck")?.addEventListener("click", async () => {
    closeModal(false);
    const prev = await snapshotItems();
    const tx = state.db.transaction("shoppingListItems", "readwrite");
    const os = tx.objectStore("shoppingListItems");
    for (const it of items) {
      if (it.checked) os.put({ ...it, checked: false, updatedAt: now() });
    }
    await txDone(tx);
    await renderList();
    showUndoToast("Spunte rimosse", async () => {
      await replaceItems(prev);
      await renderList();
    });
  });
  $("#lmClear")?.addEventListener("click", async () => {
    closeModal(false);
    const yes = await confirmDialog("Svuota lista", "Rimuovere tutti gli articoli dalla lista attiva?", "Svuota", { cancelFirst: true });
    if (!yes) return;
    const prev = await snapshotItems();
    const prevCur = await currentSavedListId();
    await replaceItems([]);
    await setCurrentSavedList(null);
    await renderList();
    showUndoToast("Lista svuotata", async () => {
      await replaceItems(prev);
      await setCurrentSavedList(prevCur);
      await renderList();
    });
  });
}

// Aggiungi articolo alla lista (Picker unificato + creazione rapida)
export async function openAddItem() {
  const curItems = await activeItems();
  const inListSet = new Set(curItems.map((i) => i.productId));
  const initStore = state.selectedStore && state.selectedStore !== "__none__" ? state.selectedStore : "all";

  await openProductPickerModal({
    title: "Aggiungi alla lista",
    initialStoreId: initStore,
    showStoreFilter: true,
    showCategoryFilter: true,
    inListProductIds: inListSet,
    createNewLabel: "Crea nuovo articolo e aggiungi",
    onSelect: async (prod, ctx) => {
      await openNewListItemEditor(prod.id, { preselectedStoreId: ctx?.selectedStore || null });
    },
    onCreateNew: (prefillName, ctx) => {
      openProductForm(null, "list", null, null, ctx?.selectedCategory || null, [], null, {
        prefillName,
        presetStore: ctx?.selectedStore || (initStore !== "all" ? initStore : null),
        defaultAddToList: true
      });
    }
  });
}

// Sostituisci articolo nella lista (pre-filtrato sul reparto dell'articolo attuale)
async function openReplaceItemPicker(itemId) {
  const [item, curItems] = await Promise.all([getOne("shoppingListItems", itemId), activeItems()]);
  if (!item) return;
  const curProd = await getOne("products", item.productId);
  const inListOthers = new Set(curItems.filter((x) => x.id !== itemId).map((x) => x.productId));

  await openProductPickerModal({
    title: "Sostituisci articolo",
    initialStoreId: item.storeId || "all",
    initialCategoryId: curProd?.categoryId || "all",
    showStoreFilter: true,
    showCategoryFilter: true,
    excludeProductIds: new Set([item.productId]),
    inListProductIds: inListOthers,
    createNewLabel: "Crea nuovo sostituto",
    onSelect: async (nextProd) => {
      const prevItem = { ...item };
      const nextQty = nextProd.unit === "pz" ? Math.max(1, Math.round(Number(item.quantity) || 1)) : (Number(item.quantity) || 1);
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
      openProductForm(null, "replaceItem", null, async (res) => {
        if (!res?.saved || !res.product) {
          setPage("list", { clearStack: true });
          return;
        }
        const nextQty = res.product.unit === "pz" ? Math.max(1, Math.round(Number(item.quantity) || 1)) : (Number(item.quantity) || 1);
        await putOne("shoppingListItems", {
          ...item,
          productId: res.product.id,
          quantity: nextQty,
          manualAmountMinor: null,
          manualUnitPriceMinor: null,
          updatedAt: now()
        });
        setPage("list", { clearStack: true });
      }, ctx?.selectedCategory || curProd?.categoryId || null, [], null, {
        prefillName,
        presetStore: item.storeId || ctx?.selectedStore || null
      });
    }
  });
}

// Editor rapido "In corsia" per aggiungere un nuovo articolo scelto dal picker
export async function openNewListItemEditor(productId, opts = {}) {
  const [prod, storesList, assocs, prices, stg] = await Promise.all([
    getOne("products", productId),
    allStoresSorted(),
    getAll("productStores"),
    getAll("productPrices"),
    settings()
  ]);
  if (!prod) return;

  const prodStores = assocs.filter((a) => a.productId === productId).map((a) => a.storeId);
  const priceLookup = buildPriceLookup(prices);

  let defaultStore = opts.preselectedStoreId || "";
  if (!defaultStore && state.selectedStore !== "all" && state.selectedStore !== "__none__") {
    defaultStore = state.selectedStore;
  }
  if (!defaultStore && prodStores.length === 1) defaultStore = prodStores[0];
  if (!defaultStore && stg.defaultStoreId && storesList.some((s) => s.id === stg.defaultStoreId)) {
    defaultStore = stg.defaultStoreId;
  }

  await openUnifiedItemSheet({
    mode: "add",
    product: prod,
    item: {
      id: null,
      productId,
      storeId: defaultStore || null,
      quantity: 1,
      manualAmountMinor: null,
      manualUnitPriceMinor: null,
      checked: false
    },
    storesList,
    priceLookup
  });
}

// Editor "In corsia" per modificare quantità, negozio, listino, sconto, anagrafica o sostituzione di un articolo in lista
async function openItemEditor(itemId, extra = {}) {
  const [item, storesList, prices] = await Promise.all([
    getOne("shoppingListItems", itemId),
    allStoresSorted(),
    getAll("productPrices")
  ]);
  if (!item) return;

  const dbProd = await getOne("products", item.productId);
  const prod = extra.pendingProductSave?.product || dbProd;
  if (!prod) return;

  const priceLookup = buildPriceLookup(prices);
  if (extra.pendingProductSave?.priceRecords) {
    // Riflette i prezzi modificati nell'anteprima differita
    for (const s of storesList) priceLookup.delete(`${prod.id}|${s.id}`);
    for (const pr of extra.pendingProductSave.priceRecords) {
      priceLookup.set(`${prod.id}|${pr.storeId}`, { productId: prod.id, storeId: pr.storeId, amountMinor: pr.amountMinor });
    }
  }

  const draftItem = extra.draftItem ? { ...item, ...extra.draftItem } : item;

  await openUnifiedItemSheet({
    mode: "edit",
    product: prod,
    item: draftItem,
    storesList,
    priceLookup,
    pendingProductSave: extra.pendingProductSave || null
  });
}

async function openUnifiedItemSheet({ mode, product, item, storesList, priceLookup, pendingProductSave = null }) {
  const isAdd = mode === "add";
  const dp = productDisplayParts(product);
  const du = displayUnit(product);

  const initStoreId = item.storeId || "";
  const getCatalogPriceFor = (sid) => {
    if (!sid) return null;
    const pr = priceLookup.get(`${product.id}|${sid}`);
    return pr ? pr.amountMinor : null;
  };

  let curStoreId = initStoreId;
  const initListMinor = getCatalogPriceFor(curStoreId);

  let initPromoMinor = null;
  if (item.manualUnitPriceMinor !== null && item.manualUnitPriceMinor !== undefined) {
    initPromoMinor = item.manualUnitPriceMinor;
  } else if (item.manualAmountMinor !== null && item.manualAmountMinor !== undefined && Number(item.quantity) > 0) {
    initPromoMinor = Math.round(item.manualAmountMinor / Number(item.quantity));
  }
  const initFree = initPromoMinor === 0;

  const storeOptions = [{ id: "", name: "Senza negozio" }].concat(
    storesList.map((s) => {
      const pr = getCatalogPriceFor(s.id);
      const chip = storeHasColors(s) ? storeChipHtml(s) : esc(s.name);
      const prTxt = pr !== null ? ` <span class="muted small tnum">${esc(moneyPerUnit(pr, du))}</span>` : "";
      return { id: s.id, name: s.name, labelHtml: chip, menuHtml: `<span class="dd-store-opt">${chip}${prTxt}</span>` };
    })
  );

  const quickToolsHtml = !isAdd ? `
    <div class="aisle-quick-tools">
      <button type="button" class="btn btn-secondary btn-small" id="aisleEditProductBtn">${ICONS.pencil}<span>Anagrafica</span></button>
      <button type="button" class="btn btn-secondary btn-small" id="aisleReplaceBtn">${ICONS.replace}<span>Sostituisci</span></button>
    </div>
  ` : "";

  const body = `
    <div class="aisle-sheet">
      <div class="aisle-prod-head">
        <div class="aisle-prod-title">${dp.titleHtml}</div>
        ${dp.brand ? `<div class="aisle-prod-brand">${esc(dp.brand)}</div>` : ""}
        ${pendingProductSave ? `<div class="aisle-pending-note">Modifiche anagrafica pronte: premi Salva per confermarle.</div>` : ""}
        ${quickToolsHtml}
      </div>

      <div class="aisle-grid-2">
        <div class="field">
          <label for="aisleQty">Quantit\xE0 (${esc(du)})</label>
          <div class="qty-stepper">
            <button type="button" class="step-btn" id="aisleQtyMinus" aria-label="Diminuisci">\u2212</button>
            <input type="text" inputmode="${product.unit === "pz" ? "numeric" : "decimal"}" class="tnum" id="aisleQty" value="${esc(fmtQtyUnit(item.quantity, product.unit))}" autocomplete="off">
            <button type="button" class="step-btn" id="aisleQtyPlus" aria-label="Aumenta">+</button>
          </div>
        </div>
        <div class="field">
          <label>Negozio</label>
          ${customDropdown("aisleStore", curStoreId, storeOptions, false, false, false)}
        </div>
      </div>

      <div class="aisle-grid-2">
        <div class="field">
          <label for="aisleListPrice">Listino (\u20AC/${esc(du)})</label>
          <input type="text" inputmode="decimal" class="tnum" id="aisleListPrice" placeholder="N/D" value="${esc(fmtEurInput(initListMinor))}" autocomplete="off"${!curStoreId ? " disabled" : ""}>
        </div>
        <div class="field">
          <label for="aislePromoPrice">Scontato (\u20AC/${esc(du)})</label>
          <div class="input-clear-wrap">
            <input type="text" inputmode="decimal" class="tnum" id="aislePromoPrice" placeholder="Facoltativo" value="${initFree ? "" : esc(fmtEurInput(initPromoMinor))}" autocomplete="off"${initFree ? " disabled" : ""}>
            <button type="button" class="input-clear-btn${!initFree && initPromoMinor !== null ? "" : " hidden"}" id="aisleClearPromoBtn" aria-label="Rimuovi sconto">\u00D7</button>
          </div>
        </div>
      </div>

      <label class="check-line" style="margin:2px 0 12px">
        <input type="checkbox" id="aisleFreeOffer"${initFree ? " checked" : ""}>
        <span>Offerta gratuita (0,00 \u20AC)</span>
      </label>

      <div class="aisle-subtotal-bar">
        <div>
          <span class="aisle-sub-lbl">Subtotale riga</span>
          <span class="aisle-sub-save is-green small tnum" id="aisleSaveHint"></span>
        </div>
        <strong class="aisle-sub-val tnum" id="aisleSubtotalVal">0,00 \u20AC</strong>
      </div>
    </div>
  `;

  const saveAction = async (markChecked = null) => {
    const qty = parseQty($("#aisleQty").value);
    if (!qtyValid(qty, product.unit)) {
      showToast(product.unit === "pz" ? "Inserisci una quantit\xE0 intera positiva." : "Inserisci una quantit\xE0 valida.");
      return;
    }
    const storeId = $("#aisleStore").value || null;
    const listPriceRaw = ($("#aisleListPrice").value || "").trim();
    const listPriceMinor = storeId ? eurosFromInput(listPriceRaw) : null;
    if (storeId && Number.isNaN(listPriceMinor)) {
      showToast("Controlla il prezzo di listino.");
      return;
    }

    let promoUnitMinor = null;
    if ($("#aisleFreeOffer").checked) {
      promoUnitMinor = 0;
    } else {
      const promoRaw = ($("#aislePromoPrice").value || "").trim();
      const parsedPromo = eurosFromInput(promoRaw);
      if (Number.isNaN(parsedPromo)) {
        showToast("Controlla il prezzo scontato.");
        return;
      }
      promoUnitMinor = parsedPromo !== null && parsedPromo >= 0 ? parsedPromo : null;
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
      await actuallyAddItem(targetProductId, storeId, qty, manualAmountMinor, manualUnitPriceMinor);
      closeModal(false);
      await renderList();
      showToast("Articolo aggiunto alla lista");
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
          showCheckoutCelebration(stObj?.name || "");
        }
      }
    }
  };

  const buttons = isAdd
    ? [
      { label: "Annulla", class: "btn-plain", action: () => closeModal(false) },
      { label: "Aggiungi alla lista", class: "btn-primary", action: () => saveAction(false) }
    ]
    : (!item.checked
      ? [
        { label: "Salva", class: "btn-secondary", action: () => saveAction(false) },
        { label: "Nel carrello", class: "btn-primary", action: () => saveAction(true) }
      ]
      : [
        { label: "Annulla", class: "btn-plain", action: () => closeModal(false) },
        { label: "Salva modifiche", class: "btn-primary", action: () => saveAction(true) }
      ]);

  modal(isAdd ? "Aggiungi alla lista" : "In corsia", body, buttons, {
    sheet: true,
    stickyFooter: true,
    closeButton: true,
    backdropClose: true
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

  selectAllOnFocus(qtyInp);
  selectAllOnFocus(listPrInp);
  selectAllOnFocus(promoPrInp);

  const recalcSubtotal = () => {
    const qty = parseQty(qtyInp.value);
    const validQ = Number.isFinite(qty) && qty > 0 ? qty : 0;
    const listM = storeInp.value ? eurosFromInput(listPrInp.value) : null;
    const promoM = freeCb.checked ? 0 : eurosFromInput(promoPrInp.value);
    clearPromoBtn?.classList.toggle("hidden", freeCb.checked || !promoPrInp.value.trim());

    const hasPromo = freeCb.checked || (promoM !== null && !Number.isNaN(promoM) && promoM >= 0);
    const hasList = listM !== null && !Number.isNaN(listM) && listM >= 0;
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
    const next = quantityStepValue(Number.isFinite(cur) && cur > 0 ? cur : 1, product.unit, -1);
    qtyInp.value = fmtQtyUnit(next, product.unit);
    recalcSubtotal();
  });
  $("#aisleQtyPlus")?.addEventListener("click", () => {
    const cur = parseQty(qtyInp.value);
    const next = quantityStepValue(Number.isFinite(cur) && cur > 0 ? cur : 1, product.unit, 1);
    qtyInp.value = fmtQtyUnit(next, product.unit);
    recalcSubtotal();
  });

  storeInp.addEventListener("change", () => {
    curStoreId = storeInp.value || "";
    if (!curStoreId) {
      listPrInp.value = "";
      listPrInp.disabled = true;
    } else {
      listPrInp.disabled = false;
      const catPr = getCatalogPriceFor(curStoreId);
      listPrInp.value = fmtEurInput(catPr);
    }
    recalcSubtotal();
  });

  freeCb.addEventListener("change", () => {
    promoPrInp.disabled = freeCb.checked;
    if (freeCb.checked) promoPrInp.value = "";
    recalcSubtotal();
  });

  clearPromoBtn?.addEventListener("click", () => {
    promoPrInp.value = "";
    recalcSubtotal();
  });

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
  });

  // Azioni rapide "Anagrafica" e "Sostituisci"
  $("#aisleEditProductBtn")?.addEventListener("click", () => {
    const draftSnapshot = {
      storeId: storeInp.value || null,
      quantity: parseQty(qtyInp.value) || item.quantity,
      manualUnitPriceMinor: freeCb.checked ? 0 : (eurosFromInput(promoPrInp.value) ?? null)
    };
    closeModal(false);
    openProductForm(
      item.productId,
      "editor",
      null,
      async (res) => {
        setPage("list", { clearStack: true });
        if (res?.saved && res.pendingProductSave) {
          await openItemEditor(item.id, { pendingProductSave: res.pendingProductSave, draftItem: draftSnapshot });
        } else {
          await openItemEditor(item.id, { pendingProductSave, draftItem: draftSnapshot });
        }
      },
      null,
      pendingProductSave?.pendingCategories || [],
      pendingProductSave || null
    );
  });

  $("#aisleReplaceBtn")?.addEventListener("click", () => {
    closeModal(false);
    openReplaceItemPicker(item.id);
  });

  recalcSubtotal();
}
