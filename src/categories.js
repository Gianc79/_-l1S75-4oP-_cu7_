// Gestione reparti (categorie) e dettaglio a piena pagina con picker unificato (v. 1.96)
import { state } from "./state.js";
import { ICONS, TRASH_OFFICE } from "./data.js";
import { $, buildPriceLookup, computeListItemPricing, displayUnit, esc, filterBySearch, fitSingleLineTitles, moneyPerUnit, norm, now, productAutocompleteCandidates, productDisplayParts, productSearchText, uuid } from "./calculations.js";
import { activeItems, allCategoriesSorted, allProductsSorted, categoryMap, getAll, getOne, putOne, settings, txDone } from "./storage.js";
import { attachSearchAutocomplete, attachSearchClear, bindSwipeDelete, bulkSelectBarHtml, closeModal, confirmDialog, forceUppercaseInput, goBack, modal, releaseModalKeyboard, resetGlobalInputUndoBaseline, selectAllOnFocus, setPage, showToast, showUndoToast, swipeWrap, syncBulkSelectBarUI, updateHeader } from "./ui.js";
import { openProductForm } from "./products.js";
import { openProductPickerModal } from "./picker.js";
import { countArchivedReceiptsForCategory, deleteStaleTombstonesInTx, findOrphanCategoryMatch, prepareFrozenReceiptsForCategoryDelete, promptArchiveRelink, unifyOrphanCategoryIdsInTx } from "./archive.js";
import { renderCatalog } from "./catalog.js";
import { render } from "./router.js";

export async function renderCategories() {
  if (state.page === "catalog" && state.catalogTab === "categories") {
    await renderCatalog();
  } else {
    state.catalogTab = "categories";
    setPage("catalog", { clearStack: true });
  }
}

export async function renderCategoriesSection(host, preloaded = null) {
  const [cats, products] = preloaded
    ? [preloaded.cats, preloaded.products]
    : await Promise.all([allCategoriesSorted(), getAll("products")]);
  const counts = {};
  for (const pr of products) if (pr.categoryId) counts[pr.categoryId] = (counts[pr.categoryId] || 0) + 1;

  host.innerHTML = `
    <div class="catalog-sticky-bar">
      <div class="section-toolbar">
        <button type="button" class="btn btn-primary btn-grow" id="newCategoryBtn">${ICONS.plusCircle}<span>Nuovo reparto</span></button>
        <button type="button" class="icon-btn-subtle${cats.length ? "" : " dim"}" id="delAllCatsBtn" ${cats.length ? "" : "disabled"} aria-label="Seleziona reparti da eliminare" title="Elimina reparti">${TRASH_OFFICE}</button>
      </div>
      <div class="search-wrap">
        <input type="search" class="search-input" id="catsSearch" maxlength="25" placeholder="Cerca reparto\u2026" aria-label="Cerca reparto" autocomplete="off" autocapitalize="characters">
      </div>
      <div id="catsBulkBarHost" class="hidden">${bulkSelectBarHtml({ idPrefix: "catsBulk", deleteLabel: "Elimina" })}</div>
    </div>
    <div class="list-stack" id="categoriesList"></div>
  `;

  const list = $("#categoriesList"), inp = $("#catsSearch"), d = $("#delAllCatsBtn");
  const bulkHost = $("#catsBulkBarHost");
  forceUppercaseInput(inp);
  const filteredCats = () => filterBySearch(cats, state.catsSearchQuery, (c) => c.name);

  let selectMode = false;
  const selectedIds = new Set();

  const syncBulkUI = (filtered) => {
    if (d) d.classList.toggle("is-bulk-active", selectMode);
    if (!selectMode) return;
    syncBulkSelectBarUI({
      idPrefix: "catsBulk",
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
    if (!filteredCats().length) return;
    selectMode = true;
    selectedIds.clear();
    state.activeBulkSelectCancel = exitSelectMode;
    bulkHost?.classList.remove("hidden");
    paint();
  };

  const paint = () => {
    if (inp.value.length > 25) inp.value = inp.value.slice(0, 25);
    state.catsSearchQuery = inp.value;
    const filtered = filteredCats();
    if (selectMode) {
      const visIds = new Set(filtered.map((c) => c.id));
      for (const id of [...selectedIds]) {
        if (!visIds.has(id)) selectedIds.delete(id);
      }
    }
    if (d) {
      d.disabled = !filtered.length && !selectMode;
      d.classList.toggle("dim", !filtered.length && !selectMode);
      d.classList.toggle("is-bulk-active", selectMode);
    }
    list.innerHTML = filtered.length ? filtered.map((c) => {
      const n = counts[c.id] || 0;
      if (selectMode) {
        const isSel = selectedIds.has(c.id);
        return `
          <div class="list-row cat-card-row is-bulk-select-mode${isSel ? " is-bulk-selected" : ""}" data-cat-delete="${c.id}">
            <span class="bulk-check-hit"><input type="checkbox" class="cb-3d" tabindex="-1"${isSel ? " checked" : ""}></span>
            <button type="button" class="row-button" data-cat-open="${c.id}">
              <div class="row-main-line">${esc(c.name)}</div>
              <div class="row-meta-line tnum">${n === 1 ? "1 articolo" : `${n} articoli`}</div>
            </button>
          </div>
        `;
      }
      return swipeWrap(`
        <div class="list-row cat-card-row" data-cat-delete="${c.id}">
          <button type="button" class="row-button" data-cat-open="${c.id}">
            <div class="row-main-line">${esc(c.name)}</div>
            <div class="row-meta-line tnum">${n === 1 ? "1 articolo" : `${n} articoli`}</div>
          </button>
          <span class="row-chevron">${ICONS.chevronRight}</span>
        </div>
      `, "swipe-compact");
    }).join("") : `<div class="empty">${cats.length ? "Nessun reparto trovato." : '<strong>Il catalogo dei Reparti \xE8 ancora vuoto.</strong><br>Clicca su "Nuovo reparto" per iniziare ad aggiungerli.'}</div>`;

    if (selectMode) {
      list.querySelectorAll("[data-cat-delete]").forEach((row) => {
        row.addEventListener("click", () => {
          const cid = row.dataset.catDelete;
          if (selectedIds.has(cid)) selectedIds.delete(cid);
          else selectedIds.add(cid);
          const isSel = selectedIds.has(cid);
          row.classList.toggle("is-bulk-selected", isSel);
          const cb = row.querySelector(".bulk-check-hit input");
          if (cb) cb.checked = isSel;
          syncBulkUI(filtered);
        });
      });
      syncBulkUI(filtered);
      return;
    }

    list.querySelectorAll("[data-cat-open]").forEach((b) => {
      b.addEventListener("click", () => {
        state.detailCategoryId = b.dataset.catOpen;
        state.catDetailQuery = "";
        setPage("categoryDetail");
      });
    });

    bindSwipeDelete(list, "[data-cat-delete]", async (row) => {
      const id = row.dataset.catDelete, c = await getOne("categories", id);
      if (!c) return false;
      const [allProds, archivedCount] = await Promise.all([getAll("products"), countArchivedReceiptsForCategory(id)]);
      const prods = allProds.filter((x) => x.categoryId === id);
      const msgLines = [`Il reparto \u201C${esc(c.name)}\u201D verr\xE0 rimosso definitivamente.`];
      if (prods.length) msgLines.push("Gli articoli abbinati resteranno nel catalogo come \u201CSenza reparto\u201D.");
      if (archivedCount > 0) msgLines.push(`Presente in <strong>${archivedCount} ${archivedCount === 1 ? "spesa archiviata" : "spese archiviate"}</strong>.`);
      const yes = await confirmDialog("Elimina reparto", msgLines.join("<br>"), "Elimina", { cancelFirst: true });
      if (!yes) return false;
      const undo = await performDeleteCategories([c], cats);
      await renderCatalog();
      showUndoToast("Reparto eliminato", async () => {
        await undo();
        await render();
      });
    });
  };

  $("#catsBulkAllCb")?.addEventListener("change", (e) => {
    const filtered = filteredCats();
    const checked = Boolean(e.target.checked);
    selectedIds.clear();
    if (checked) {
      for (const c of filtered) selectedIds.add(c.id);
    }
    list.querySelectorAll("[data-cat-delete]").forEach((row) => {
      const isSel = selectedIds.has(row.dataset.catDelete);
      row.classList.toggle("is-bulk-selected", isSel);
      const cb = row.querySelector(".bulk-check-hit input");
      if (cb) cb.checked = isSel;
    });
    syncBulkUI(filtered);
  });
  $("#catsBulkCloseBtn")?.addEventListener("click", () => exitSelectMode());
  $("#catsBulkCancelBtn")?.addEventListener("click", () => exitSelectMode());
  $("#catsBulkConfirmBtn")?.addEventListener("click", async () => {
    const visible = filteredCats();
    const targets = visible.filter((c) => selectedIds.has(c.id));
    if (!targets.length) return;
    const isFiltered = !!String(state.catsSearchQuery || "").trim();
    const dlgTitle = targets.length === 1
      ? "Elimina reparto"
      : (!isFiltered && targets.length === cats.length ? "Elimina tutti i reparti" : `Elimina ${targets.length} reparti`);
    const dlgMsg = targets.length === 1
      ? `Il reparto \u201C${esc(targets[0].name)}\u201D verr\xE0 rimosso definitivamente. Gli articoli abbinati resteranno nel catalogo come \u201CSenza reparto\u201D.`
      : "I reparti selezionati verranno rimossi. Gli articoli resteranno nel catalogo come \u201CSenza reparto\u201D.";
    const yes = await confirmDialog(dlgTitle, dlgMsg, "Elimina", { cancelFirst: true });
    if (!yes) return;
    const prevQuery = state.catsSearchQuery;
    const clearSearch = targets.length >= visible.length;
    selectMode = false;
    selectedIds.clear();
    if (state.activeBulkSelectCancel === exitSelectMode) state.activeBulkSelectCancel = null;
    const undo = await performDeleteCategories(targets, cats);
    if (clearSearch) state.catsSearchQuery = "";
    await renderCatalog();
    showUndoToast(targets.length === 1 ? "Reparto eliminato" : "Reparti eliminati", async () => {
      await undo();
      state.catsSearchQuery = prevQuery;
      await render();
    });
  });

  inp.value = String(state.catsSearchQuery || "").toLocaleUpperCase("it").slice(0, 25);
  let catsAc = { hide() {} };
  inp.addEventListener("input", paint);
  attachSearchClear(inp, () => { catsAc.hide(); paint(); });
  catsAc = attachSearchAutocomplete(inp, {
    maxLength: 25,
    isUppercase: true,
    getCandidates: () => cats.map((c) => c.name),
    onApply: () => paint()
  });
  paint();

  $("#newCategoryBtn")?.addEventListener("click", () => {
    if (selectMode) exitSelectMode();
    openNewCategoryWindow(() => renderCatalog());
  });
  d?.addEventListener("click", () => {
    if (selectMode) exitSelectMode();
    else enterSelectMode();
  });
}

async function performDeleteCategories(targets, allCatsList) {
  const [prods, routes, receipts] = await Promise.all([
    getAll("products"),
    getAll("storeCategoryRoutes"),
    getAll("archivedReceipts")
  ]);
  const pMap = Object.fromEntries(prods.map((x) => [x.id, x]));
  const cMap = Object.fromEntries(allCatsList.map((x) => [x.id, x]));
  const catIds = new Set(targets.map((c) => c.id));
  const frozenReceipts = prepareFrozenReceiptsForCategoryDelete(catIds, pMap, cMap, receipts);

  const deletedCats = targets.map((c) => ({ ...c }));
  const affectedProds = prods.filter((x) => x.categoryId && catIds.has(x.categoryId)).map((x) => ({ ...x }));
  const deletedRoutes = routes.filter((r) => catIds.has(r.categoryId)).map((r) => ({ ...r }));
  const frozenIds = new Set(frozenReceipts.map((r) => r.id));
  const prevReceipts = receipts.filter((r) => frozenIds.has(r.id)).map((r) => JSON.parse(JSON.stringify(r)));
  const tombstoneIds = [];

  const tx = state.db.transaction(["categories", "products", "storeCategoryRoutes", "archivedReceipts", "tombstones"], "readwrite");
  for (const c of targets) {
    tx.objectStore("categories").delete(c.id);
    const tid = uuid();
    tombstoneIds.push(tid);
    tx.objectStore("tombstones").put({ id: tid, entityType: "category", entityId: c.id, deletedAt: now(), revision: Date.now() });
  }
  for (const x of affectedProds) tx.objectStore("products").put({ ...x, categoryId: null, updatedAt: now() });
  for (const r of deletedRoutes) tx.objectStore("storeCategoryRoutes").delete(r.id);
  for (const fr of frozenReceipts) tx.objectStore("archivedReceipts").put(fr);
  await txDone(tx);

  return async () => {
    const undoTx = state.db.transaction(["categories", "products", "storeCategoryRoutes", "archivedReceipts", "tombstones"], "readwrite");
    for (const c of deletedCats) undoTx.objectStore("categories").put(c);
    for (const x of affectedProds) undoTx.objectStore("products").put(x);
    for (const r of deletedRoutes) undoTx.objectStore("storeCategoryRoutes").put(r);
    for (const r of prevReceipts) undoTx.objectStore("archivedReceipts").put(r);
    for (const tid of tombstoneIds) undoTx.objectStore("tombstones").delete(tid);
    await txDone(undoTx);
  };
}

export async function createCategoryRecord(name) {
  const [existingCats, receipts] = await Promise.all([getAll("categories"), getAll("archivedReceipts")]);
  const orphanMatch = findOrphanCategoryMatch(name, existingCats, receipts);
  let relinked = false;
  let catId = uuid();
  if (orphanMatch) {
    relinked = await promptArchiveRelink({
      entityLabel: "Il reparto",
      entityName: name,
      receiptCount: orphanMatch.receiptCount
    });
    if (relinked) catId = orphanMatch.primaryId;
  }
  const c = { id: catId, name, nameNormalized: norm(name), createdAt: now(), updatedAt: now() };
  if (relinked) {
    const [allProds, allTombstones] = await Promise.all([getAll("products"), getAll("tombstones")]);
    const prodIdSet = new Set(orphanMatch.productIds);
    const tx = state.db.transaction(["categories", "products", "archivedReceipts", "tombstones"], "readwrite");
    tx.objectStore("categories").put(c);
    deleteStaleTombstonesInTx(tx, "category", [catId], allTombstones);
    unifyOrphanCategoryIdsInTx(tx, catId, orphanMatch.orphanIds, receipts);
    for (const pr of allProds) {
      if (prodIdSet.has(pr.id) && !pr.categoryId) {
        tx.objectStore("products").put({ ...pr, categoryId: catId, updatedAt: now() });
      }
    }
    await txDone(tx);
  } else {
    await putOne("categories", c);
  }
  return { category: c, relinked, receiptCount: relinked ? orphanMatch.receiptCount : 0 };
}

export function openNewCategoryWindow(onCreated) {
  const input = () => $("#categoryName");
  const setStatus = (msg, type = "") => {
    const el = $("#catNameStatus");
    if (!el) return;
    el.textContent = msg;
    el.className = "field-status" + (type === "success" ? " is-success" : type === "info" ? " is-info" : type === "error" ? " is-error" : "");
  };
  const add = async () => {
    const inpEl = input();
    const name = (inpEl?.value || "").trim().toLocaleUpperCase("it");
    if (!name) {
      setStatus("Inserisci il nome.", "error");
      inpEl?.focus();
      return;
    }
    if (name.length > 25) {
      setStatus("Massimo 25 caratteri.", "error");
      inpEl?.focus();
      return;
    }
    if ((await getAll("categories")).some((x) => x.nameNormalized === norm(name))) {
      setStatus("Reparto gi\xE0 presente.", "error");
      inpEl?.focus();
      return;
    }
    const { category, relinked } = await createCategoryRecord(name);
    await onCreated?.(category);
    if (inpEl && inpEl.isConnected) {
      inpEl.value = "";
      resetGlobalInputUndoBaseline(inpEl, "");
      setStatus(relinked ? "Reparto ricollegato." : "Reparto creato.", "success");
      const createBtnEl = $("#catCreateBtn");
      if (createBtnEl) createBtnEl.disabled = true;
      inpEl.focus();
    }
  };

  modal(
    "Nuovo reparto",
    `<div class="field" style="margin-bottom:0">
      <div class="label-row">
        <label for="categoryName">Nome reparto <span class="label-hint">(max 25)</span></label>
        <span class="field-status" id="catNameStatus" aria-live="polite"></span>
      </div>
      <input id="categoryName" type="text" maxlength="25" enterkeyhint="done" placeholder="Es. FRUTTA" autocomplete="off" autocapitalize="characters">
    </div>`,
    [
      { label: "Chiudi", class: "btn-plain", action: () => closeModal(false) },
      { id: "catCreateBtn", label: "Crea reparto", class: "btn-primary", disabled: true, action: add }
    ],
    { alignTop: true, blueHeader: true, closeButton: true, backdropClose: false }
  );

  const inp = input();
  const createBtn = $("#catCreateBtn");
  const syncCreateBtn = () => { if (createBtn) createBtn.disabled = !(inp?.value || "").trim(); };
  forceUppercaseInput(inp);
  if (inp) inp.dataset.undoInitial = "";
  inp?.addEventListener("input", () => { setStatus(""); syncCreateBtn(); });
  syncCreateBtn();
  inp?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) { e.preventDefault(); add(); }
  });
  setTimeout(() => inp?.focus(), 60);
}

// Vista a piena pagina: Dettagli reparto + articoli abbinati
export async function renderCategoryDetail(id) {
  const c = await getOne("categories", id);
  if (!c) {
    goBack("catalog");
    return;
  }
  updateHeader(c.name, "Dettagli reparto");

  const [allProds, prices, stg, listItems] = await Promise.all([
    allProductsSorted(),
    getAll("productPrices"),
    settings(),
    activeItems()
  ]);
  const all = allProds.filter((p) => p.categoryId === id);
  const priceLookup = buildPriceLookup(prices);
  const effectiveStoreId = stg.defaultStoreId || null;
  const listItemsByProduct = new Map();
  for (const it of listItems) {
    let arr = listItemsByProduct.get(it.productId);
    if (!arr) { arr = []; listItemsByProduct.set(it.productId, arr); }
    arr.push(it);
  }

  $("#appMain").innerHTML = `
    <div class="subpage-layout">
      <section class="card form-card blue-card">
        <div class="field" style="margin-bottom:0">
          <label for="categoryName">Nome reparto <span class="label-hint">(max 25)</span></label>
          <input id="categoryName" type="text" maxlength="25" enterkeyhint="done" value="${esc(c.name)}" placeholder="Es. FRUTTA" autocomplete="off" autocapitalize="characters">
        </div>
      </section>

      <section class="card form-card cat-members-card">
        <div class="cat-detail-sticky-head">
          <div class="cat-detail-head-row">
            <h2 class="section-title">Articoli abbinati <span class="tnum" id="catMembersCount">(${all.length})</span></h2>
            <button type="button" class="btn btn-primary circle-icon-btn" id="catAddProduct" aria-label="Abbina articolo" title="Abbina articolo">${ICONS.plus}</button>
          </div>
          <div class="search-wrap cat-detail-search-wrap">
            <input id="catMembersSearch" type="search" class="search-input" maxlength="25" placeholder="Cerca in questo reparto\u2026" autocomplete="off">
          </div>
        </div>
        <div class="list-stack" id="catMembers"></div>
      </section>
    </div>
  `;

  const input = $("#categoryName");
  forceUppercaseInput(input);
  selectAllOnFocus(input);
  input.dataset.undoInitial = c.name;
  const saveName = async () => {
    const name = input.value.trim().toLocaleUpperCase("it");
    input.value = name;
    if (name === c.name) return;
    const err = !name
      ? "Inserisci il nome del reparto."
      : name.length > 25
        ? "Massimo 25 caratteri."
        : (await getAll("categories")).some((x) => x.id !== id && x.nameNormalized === norm(name))
          ? "Esiste gi\xE0 un reparto con questo nome."
          : "";
    if (err) {
      showToast(err);
      input.value = c.name;
      resetGlobalInputUndoBaseline(input, c.name);
      return;
    }
    c.name = name;
    c.nameNormalized = norm(name);
    c.updatedAt = now();
    await putOne("categories", c);
    resetGlobalInputUndoBaseline(input, c.name);
    updateHeader(c.name, "Dettagli reparto");
    showToast("Nome aggiornato");
  };
  input.addEventListener("blur", saveName);
  input.addEventListener("keydown", async (e) => {
    if (e.key === "Enter" || e.keyCode === 13) { e.preventDefault(); await saveName(); input.blur(); releaseModalKeyboard(); }
    else if (e.key === "Escape") { e.preventDefault(); input.value = c.name; resetGlobalInputUndoBaseline(input, c.name); input.blur(); }
  });

  const list = $("#catMembers"), ms = $("#catMembersSearch");
  ms.value = (state.catDetailQuery || "").slice(0, 25);

  const paint = () => {
    state.catDetailQuery = ms.value;
    const f = filterBySearch(all, ms.value, productSearchText);
    list.innerHTML = f.length ? f.map((p) => {
      const dp = productDisplayParts(p);
      const du = displayUnit(p);
      const pr = effectiveStoreId ? priceLookup.get(`${p.id}|${effectiveStoreId}`) : null;
      const listPriceText = pr ? moneyPerUnit(pr.amountMinor, p) : "N/D";

      const prodItems = listItemsByProduct.get(p.id) || [];
      let promoUnitMinor = null;
      if (prodItems.length) {
        const matchingItems = effectiveStoreId
          ? prodItems.filter((it) => it.storeId === effectiveStoreId)
          : prodItems;
        const checkItems = matchingItems.length ? matchingItems : prodItems;
        for (const it of checkItems) {
          const pricing = computeListItemPricing(it, priceLookup);
          if (pricing.isPromo && pricing.effectiveUnitPriceMinor !== null) {
            promoUnitMinor = pricing.effectiveUnitPriceMinor;
            break;
          }
        }
      }

      return swipeWrap(`
        <div class="list-row prod-card-row" data-cat-rm="${p.id}">
          <button type="button" class="row-button prod-card-btn" data-cat-open="${p.id}">
            <div class="prod-card-body-row prod-card-head-row">
              <div class="row-main-line prod-row-title-1line">${dp.titleHtml}</div>
              <div class="prod-right-unit${dp.isSfuso ? " sfuso-unit-orange" : ""}">${esc(du)}</div>
            </div>
            <div class="prod-card-body-row">
              <div class="prod-row-brand brand-bold-blue">${dp.brand ? esc(dp.brand) : "&nbsp;"}</div>
              <div class="prod-right-price-wrap">
                ${promoUnitMinor !== null ? `<span class="promo-price-badge tnum">${esc(moneyPerUnit(promoUnitMinor, p))}</span>` : ""}
                <span class="prod-right-price tnum${pr ? "" : " is-nd"}${promoUnitMinor !== null ? " is-struck" : ""}">${esc(listPriceText)}</span>
              </div>
            </div>
          </button>
        </div>
      `, "swipe-compact", { deleteLabel: "Dissocia" });
    }).join("") : `<div class="empty-inline">${all.length ? "Nessun articolo trovato." : "Nessun articolo ancora abbinato a questo reparto."}</div>`;

    fitSingleLineTitles(list);

    list.querySelectorAll("[data-cat-open]").forEach((b) => {
      b.addEventListener("click", () => openProductForm(b.dataset.catOpen, "categoryDetail", id));
    });

    bindSwipeDelete(list, "[data-cat-rm]", async (row) => {
      const pr = all.find((x) => x.id === row.dataset.catRm);
      if (!pr) return;
      await putOne("products", { ...pr, categoryId: null, updatedAt: now() });
      await renderCategoryDetail(id);
      showUndoToast("Articolo dissociato", async () => {
        await putOne("products", pr);
        if (state.page === "categoryDetail" && state.detailCategoryId === id) await renderCategoryDetail(id);
      });
    });
  };

  let catMemAc = { hide() {} };
  attachSearchClear(ms, () => { catMemAc.hide(); paint(); });
  ms.addEventListener("input", paint);
  catMemAc = attachSearchAutocomplete(ms, {
    maxLength: 25,
    getCandidates: () => productAutocompleteCandidates(all),
    onApply: () => paint()
  });
  paint();

  const openAssignPicker = async (pickerOpts = {}) => {
    const [cmap, latestProds] = await Promise.all([categoryMap(), allProductsSorted()]);
    const currentLinked = new Set(latestProds.filter((p) => p.categoryId === id).map((p) => p.id));
    await openProductPickerModal({
      title: `Abbina a ${c.name}`,
      showStoreFilter: false,
      showCategoryFilter: true,
      excludeProductIds: currentLinked,
      createNewLabel: "Crea nuovo articolo",
      keepOpenOnSelect: true,
      instant: !!pickerOpts?.instant,
      onSelect: async (pr) => {
        if (pr.categoryId && pr.categoryId !== id && cmap[pr.categoryId]) {
          const yes = await confirmDialog(
            "Cambio reparto",
            `L'articolo \xE8 gi\xE0 in <strong>${esc(cmap[pr.categoryId].name)}</strong>. Spostarlo in <strong>${esc(c.name)}</strong>?`,
            "Sposta",
            { overlay: true, cancelFirst: true, confirmClass: "btn-primary", blueHeader: true }
          );
          if (!yes) return;
        }
        closeModal(false);
        await putOne("products", { ...pr, categoryId: id, updatedAt: now() });
        await renderCategoryDetail(id);
        showToast("Articolo abbinato al reparto");
      },
      onCreateNew: (prefillName) => {
        return openProductForm(null, "categoryDetail", id, async () => {
          await openAssignPicker({ instant: true });
          state.detailCategoryId = id;
          state.page = "categoryDetail";
          await render();
        }, id, [], null, { prefillName });
      }
    });
  };

  $("#catAddProduct")?.addEventListener("click", () => openAssignPicker());
}

export async function openCategoryForm(id) {
  if (!id) { openNewCategoryWindow(() => renderCatalog()); return; }
  state.detailCategoryId = id;
  setPage("categoryDetail");
}
