// Gestione reparti (categorie) e dettaglio a piena pagina con picker unificato (v. 1.92)
import { state } from "./state.js";
import { ICONS, TRASH_OFFICE } from "./data.js";
import { $, displayUnit, esc, filterBySearch, fitSingleLineTitles, norm, now, productDisplayParts, productSearchText, uuid } from "./calculations.js";
import { allCategoriesSorted, allProductsSorted, categoryMap, getAll, getOne, putOne, txDone } from "./storage.js";
import { attachSearchClear, bindSwipeDelete, closeModal, confirmDialog, forceUppercaseInput, goBack, modal, releaseModalKeyboard, resetGlobalInputUndoBaseline, selectAllOnFocus, setPage, showToast, showUndoToast, swipeWrap, updateHeader } from "./ui.js";
import { openProductForm } from "./products.js";
import { openProductPickerModal } from "./picker.js";
import { countArchivedReceiptsForCategory, deleteStaleTombstonesInTx, findOrphanCategoryMatch, prepareFrozenReceiptsForCategoryDelete, promptArchiveRelink, unifyOrphanCategoryIdsInTx } from "./archive.js";
import { renderCatalog } from "./catalog.js";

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
        <button type="button" class="icon-btn-subtle${cats.length ? "" : " dim"}" id="delAllCatsBtn" ${cats.length ? "" : "disabled"} aria-label="Elimina reparti filtrati" title="Elimina reparti">${TRASH_OFFICE}</button>
      </div>
      <div class="search-wrap">
        <input type="search" class="search-input" id="catsSearch" maxlength="25" placeholder="Cerca reparto\u2026" aria-label="Cerca reparto" autocomplete="off" autocapitalize="characters">
      </div>
    </div>
    <div class="list-stack" id="categoriesList"></div>
  `;

  const list = $("#categoriesList"), inp = $("#catsSearch"), d = $("#delAllCatsBtn");
  forceUppercaseInput(inp);
  const filteredCats = () => filterBySearch(cats, state.catsSearchQuery, (c) => c.name);

  const paint = () => {
    if (inp.value.length > 25) inp.value = inp.value.slice(0, 25);
    state.catsSearchQuery = inp.value;
    const filtered = filteredCats();
    if (d) {
      d.disabled = !filtered.length;
      d.classList.toggle("dim", !filtered.length);
    }
    list.innerHTML = filtered.length ? filtered.map((c) => {
      const n = counts[c.id] || 0;
      return swipeWrap(`
        <div class="list-row cat-card-row" data-cat-delete="${c.id}">
          <button type="button" class="row-button" data-cat-open="${c.id}">
            <div class="row-main-line">${esc(c.name)}</div>
            <div class="row-meta-line tnum">${n === 1 ? "1 articolo" : `${n} articoli`}</div>
          </button>
          <span class="row-chevron">${ICONS.chevronRight}</span>
        </div>
      `, "swipe-compact");
    }).join("") : `<div class="empty">${cats.length ? "Nessun reparto trovato." : "Non hai ancora creato reparti. Creane uno con il pulsante qui sopra."}</div>`;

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
      await performDeleteCategories([c], cats);
      await renderCatalog();
      showToast("Reparto eliminato");
    });
  };

  inp.value = String(state.catsSearchQuery || "").toLocaleUpperCase("it").slice(0, 25);
  inp.addEventListener("input", paint);
  attachSearchClear(inp, paint);
  paint();

  $("#newCategoryBtn")?.addEventListener("click", () => openNewCategoryWindow(() => renderCatalog()));
  d?.addEventListener("click", async () => {
    const targets = filteredCats();
    if (!targets.length) return;
    const isFiltered = !!String(state.catsSearchQuery || "").trim();
    const dlgTitle = isFiltered ? `Elimina ${targets.length} reparti filtrati` : "Elimina tutti i reparti";
    const yes = await confirmDialog(dlgTitle, "I reparti selezionati verranno rimossi. Gli articoli resteranno nel catalogo come \u201CSenza reparto\u201D.", "Elimina", { cancelFirst: true });
    if (!yes) return;
    await performDeleteCategories(targets, cats);
    state.catsSearchQuery = "";
    await renderCatalog();
    showToast(targets.length === 1 ? "Reparto eliminato" : "Reparti eliminati");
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
  const tx = state.db.transaction(["categories", "products", "storeCategoryRoutes", "archivedReceipts", "tombstones"], "readwrite");
  for (const c of targets) {
    tx.objectStore("categories").delete(c.id);
    tx.objectStore("tombstones").put({ id: uuid(), entityType: "category", entityId: c.id, deletedAt: now(), revision: Date.now() });
  }
  for (const x of prods) if (x.categoryId && catIds.has(x.categoryId)) tx.objectStore("products").put({ ...x, categoryId: null, updatedAt: now() });
  for (const r of routes) if (catIds.has(r.categoryId)) tx.objectStore("storeCategoryRoutes").delete(r.id);
  for (const fr of frozenReceipts) tx.objectStore("archivedReceipts").put(fr);
  await txDone(tx);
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
      { label: "Crea reparto", class: "btn-primary", action: add }
    ],
    { alignTop: true, blueHeader: true, closeButton: true, backdropClose: false }
  );

  const inp = input();
  forceUppercaseInput(inp);
  if (inp) inp.dataset.undoInitial = "";
  inp?.addEventListener("input", () => setStatus(""));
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

  const all = (await allProductsSorted()).filter((p) => p.categoryId === id);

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
            <button type="button" class="btn btn-primary btn-small" id="catAddProduct">${ICONS.plus}<span>Abbina</span></button>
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
      const unitSpan = `<span class="prod-unit-tag${dp.isSfuso ? " sfuso-unit-orange" : ""}">${esc(displayUnit(p))}</span>`;
      const brandSpan = dp.brand ? `<span class="brand-bold-blue">${esc(dp.brand)}</span>` : "";
      const row2 = [brandSpan, unitSpan].filter(Boolean).join(' <span class="meta-sep">\u00B7</span> ');
      return swipeWrap(`
        <div class="list-row prod-card-row" data-cat-rm="${p.id}">
          <button type="button" class="row-button" data-cat-open="${p.id}">
            <div class="row-main-line prod-row-title-1line">${dp.titleHtml}</div>
            <div class="row-meta-line prod-row-meta-2">${row2}</div>
          </button>
          <span class="row-chevron">${ICONS.chevronRight}</span>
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

  attachSearchClear(ms, paint);
  ms.addEventListener("input", paint);
  paint();

  $("#catAddProduct")?.addEventListener("click", async () => {
    const cmap = await categoryMap();
    await openProductPickerModal({
      title: `Abbina a ${c.name}`,
      showStoreFilter: false,
      showCategoryFilter: true,
      excludeProductIds: new Set(all.map((p) => p.id)),
      createNewLabel: "Crea nuovo articolo",
      onSelect: async (pr) => {
        if (pr.categoryId && pr.categoryId !== id && cmap[pr.categoryId]) {
          const yes = await confirmDialog(
            "Cambio reparto",
            `L'articolo \xE8 gi\xE0 in <strong>${esc(cmap[pr.categoryId].name)}</strong>. Spostarlo in <strong>${esc(c.name)}</strong>?`,
            "Sposta",
            { cancelFirst: true, confirmClass: "btn-primary", blueHeader: true }
          );
          if (!yes) return;
        }
        await putOne("products", { ...pr, categoryId: id, updatedAt: now() });
        await renderCategoryDetail(id);
        showToast("Articolo abbinato al reparto");
      },
      onCreateNew: (prefillName) => {
        openProductForm(null, "categoryDetail", id, null, id, [], null, { prefillName });
      }
    });
  });
}

export async function openCategoryForm(id) {
  if (!id) { openNewCategoryWindow(() => renderCatalog()); return; }
  state.detailCategoryId = id;
  setPage("categoryDetail");
}
