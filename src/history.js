// Storico liste salvate, menu utilità (backup/ripristino/guida/info) e import/export dati (v. 1.96)
import { Capacitor, registerPlugin } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { state } from "./state.js";
import { APP_NAME, APP_VERSION, GUIDE_HTML, ICONS, PENCIL_SVG, TRASH_OFFICE, stores } from "./data.js";
import { $, canonicalSavedItem, esc, norm, now, uuid } from "./calculations.js";
import { activeItems, activeList, allData, delOne, getAll, getOne, putOne, replaceItems, settings, snapshotItems, txDone } from "./storage.js";
import { bindSwipeDelete, bulkSelectBarHtml, closeModal, confirmDialog, modal, releaseModalKeyboard, selectAllOnFocus, setAppScrollTop, setPage, showToast, showUndoToast, swipeWrap, syncBulkSelectBarUI } from "./ui.js";
import { renderList } from "./shoppingList.js";
import { render } from "./router.js";

export const BackupSaver = registerPlugin("BackupSaver");

export async function currentSavedListId() {
  const cur = await settings();
  const id = cur.currentSavedListId;
  return id && await getOne("savedLists", id) ? id : null;
}

export async function setCurrentSavedList(id) {
  const cur = await settings();
  await putOne("settings", { ...cur, currentSavedListId: id });
}

export async function listItemsForSave() {
  return (await activeItems()).map((i) => ({
    productId: i.productId,
    storeId: i.storeId || null,
    quantity: i.quantity,
    manualAmountMinor: i.manualAmountMinor ?? null,
    manualUnitPriceMinor: i.manualUnitPriceMinor ?? null
  }));
}

export function isSavedListModified(savedList, items, pMap, sMap) {
  if (!savedList) return false;
  const cur = items.map((i) => canonicalSavedItem(i, pMap, sMap)).filter(Boolean).sort();
  const ref = (savedList.items || []).map((i) => canonicalSavedItem(i, pMap, sMap)).filter(Boolean).sort();
  return cur.length !== ref.length || cur.some((v, idx) => v !== ref[idx]);
}

export async function saveListAs(name, existing) {
  const items = await listItemsForSave();
  const rec = existing
    ? { ...existing, name, nameNormalized: norm(name), items, updatedAt: now() }
    : { id: uuid(), name, nameNormalized: norm(name), items, createdAt: now(), updatedAt: now() };
  await putOne("savedLists", rec);
  await setCurrentSavedList(rec.id);
  return rec;
}

export async function loadSavedList(sl, opts = {}) {
  const clearPromos = !!opts.clearPromos;
  const [prev, prevCur, prodsArr, storesArr, l] = await Promise.all([
    snapshotItems(),
    currentSavedListId(),
    getAll("products"),
    getAll("stores"),
    activeList()
  ]);
  const prods = new Set(prodsArr.map((x) => x.id));
  const sts = new Set(storesArr.map((x) => x.id));
  const items = sl.items.filter((i) => prods.has(i.productId)).map((i) => {
    const manualUnitPriceMinor = clearPromos ? null : (i.manualUnitPriceMinor ?? null);
    const manualAmountMinor = clearPromos
      ? null
      : (manualUnitPriceMinor !== null ? Math.round(manualUnitPriceMinor * i.quantity) : (i.manualAmountMinor ?? null));
    return {
      id: uuid(),
      listId: l.id,
      productId: i.productId,
      storeId: i.storeId && sts.has(i.storeId) ? i.storeId : null,
      quantity: i.quantity,
      manualAmountMinor,
      manualUnitPriceMinor,
      checked: false,
      createdAt: now(),
      updatedAt: now()
    };
  });
  await replaceItems(items);
  await setCurrentSavedList(sl.id);
  if (state.page !== "list") setPage("list", { clearStack: true });
  else await renderList();
  showUndoToast("Lista caricata", async () => {
    await replaceItems(prev);
    await setCurrentSavedList(prevCur);
    await render();
  });
}

export async function openSavedListsWindow(mode = "load", opts = {}) {
  const listTs = (l) => {
    const t = Date.parse(l?.updatedAt || l?.createdAt || "");
    return Number.isFinite(t) ? t : 0;
  };
  const [rawLists, curId, prodsArr] = await Promise.all([
    getAll("savedLists"),
    currentSavedListId(),
    getAll("products")
  ]);
  const lists = rawLists.sort((a, b) => (listTs(b) - listTs(a)) || a.name.localeCompare(b.name, "it", { sensitivity: "base" }));
  const prods = new Set(prodsArr.map((x) => x.id));
  const save = mode === "save";
  const cnt = (l) => (l.items || []).filter((i) => prods.has(i.productId)).length;
  const onCloseMother = typeof opts?.onClose === "function" ? opts.onClose : undefined;

  const renderSavedRowInner = (l, inDeleteSelect = false) => {
    const n = cnt(l);
    const inUse = l.id === curId;
    const dt = new Date(l.updatedAt || l.createdAt).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" });
    return `
      <div class="row-button saved-info">
        <div class="row-main-line">
          <span>${esc(l.name)}</span>
          ${inUse ? '<span class="inuse-tag">In uso</span>' : ""}
        </div>
        <div class="row-meta-line tnum">${n} ${n === 1 ? "articolo" : "articoli"} \u00B7 ${dt}</div>
      </div>
      ${inDeleteSelect ? "" : `<button type="button" class="row-edit-inline" data-saved-ren="${l.id}" aria-label="Rinomina ${esc(l.name)}" title="Rinomina">${PENCIL_SVG}</button>`}
    `;
  };

  const buildSavedRowsHtml = (inDeleteSelect = false, delSet = null) => {
    if (!lists.length) return '<div class="empty-inline">Nessuna lista salvata.</div>';
    return lists.map((l) => {
      const inUse = l.id === curId;
      if (inDeleteSelect) {
        const isSel = Boolean(delSet?.has(l.id));
        return `
          <div class="list-row saved-row${inUse ? " is-inuse" : ""} is-bulk-select-mode${isSel ? " is-bulk-selected" : ""}" data-saved-row="${l.id}">
            <span class="bulk-check-hit"><input type="checkbox" class="cb-3d" tabindex="-1"${isSel ? " checked" : ""}></span>
            ${renderSavedRowInner(l, true)}
          </div>
        `;
      }
      return swipeWrap(`
        <div class="list-row saved-row${inUse ? " is-inuse" : ""}" data-saved-row="${l.id}">
          ${renderSavedRowInner(l, false)}
        </div>
      `, "swipe-compact");
    }).join("");
  };

  const body = `<div class="saved-lists-sheet">
    ${save ? `
      <div class="field" style="margin-bottom:14px">
        <label for="savedListName">Nome della lista <span class="label-hint">(max 20)</span></label>
        <input id="savedListName" type="text" maxlength="20" enterkeyhint="done" placeholder="Es. Spesa settimanale" autocomplete="off">
      </div>
    ` : ""}
    <div class="section-head" style="margin-bottom:8px">
      <h3 class="section-title">Elenco liste <span class="muted tnum">(${lists.length})</span></h3>
      <button type="button" class="icon-btn-subtle${lists.length ? "" : " dim"}" id="delAllSavedBtn" ${lists.length ? "" : "disabled"} aria-label="Seleziona liste salvate da eliminare" title="Elimina liste">${TRASH_OFFICE}</button>
    </div>
    <div id="savedBulkBarHost" class="hidden">${bulkSelectBarHtml({ idPrefix: "savedBulk", deleteLabel: "Elimina" })}</div>
    <div class="list-stack" id="savedListsContainer">${buildSavedRowsHtml(false)}</div>
  </div>`;

  const stickyFooterHtml = (!save && lists.length)
    ? `<div class="saved-load-footer-opt">
        <label class="check-line check-line-fit saved-load-promo-check">
          <input type="checkbox" class="cb-3d" id="clearPromosOnLoad">
          <span>Rimuovi eventuali prezzi SCONTATI</span>
        </label>
      </div>`
    : "";

  let selId = null;

  const doSave = async () => {
    const name = ($("#savedListName")?.value || "").trim();
    if (!name) { showToast("Inserisci il nome della lista."); return; }
    if (!(await listItemsForSave()).length) { showToast("La lista \xE8 vuota."); return; }
    const ex = lists.find((l) => norm(l.name) === norm(name));
    if (ex) {
      const yes = await confirmDialog("Sovrascrivi lista", `La lista \u201C${esc(ex.name)}\u201D esiste gi\xE0. Vuoi sovrascriverla con la lista attuale?`, "Sovrascrivi", { overlay: true, cancelFirst: true, confirmClass: "btn-primary", blueHeader: true });
      if (!yes) return;
      await saveListAs(ex.name, ex);
    } else {
      await saveListAs(name, null);
    }
    await render();
    showToast("Lista salvata");
    closeModal(true);
  };

  const doLoad = async () => {
    const l = lists.find((x) => x.id === selId);
    if (!l) return;
    const clearPromos = !!$("#clearPromosOnLoad")?.checked;
    await loadSavedList(l, { clearPromos });
    closeModal(false);
  };

  modal(
    save ? "Salva lista con nome" : "Elenco liste salvate",
    body,
    save
      ? [
        { label: "Annulla", class: "btn-plain", action: () => closeModal(true) },
        { id: "savedSaveConfirmBtn", label: "Salva", class: "btn-primary", disabled: true, action: doSave }
      ]
      : [
        { label: "Chiudi", class: "btn-plain", action: () => closeModal(true) },
        { label: "Carica", class: "btn-primary", id: "savedLoadConfirmBtn", disabled: true, action: doLoad }
      ],
    {
      alignTop: true,
      blueHeader: true,
      stickyFooter: true,
      stickyFooterHtml,
      closeButton: true,
      backdropClose: false,
      keepModalOnClose: !!onCloseMother,
      onClose: onCloseMother
    }
  );

  const root = $("#modalRoot");
  const savedNameInp = $("#savedListName");
  const saveBtn = $("#savedSaveConfirmBtn");
  const loadBtn = $("#savedLoadConfirmBtn");
  const delAllSavedBtn = $("#delAllSavedBtn");
  const savedBulkHost = $("#savedBulkBarHost");
  const clearPromosCb = $("#clearPromosOnLoad");
  const savedBarEl = $("#savedBulkBar");
  if (savedBarEl) savedBarEl.classList.add("bulk-select-bar-in-card");

  let deleteSelectMode = false;
  const deleteSelectedIds = new Set();

  const syncSelectionUI = () => {
    if (deleteSelectMode) {
      if (saveBtn) saveBtn.disabled = true;
      if (loadBtn) loadBtn.disabled = true;
      if (savedNameInp) savedNameInp.disabled = true;
      if (clearPromosCb) clearPromosCb.disabled = true;
      return;
    }
    if (savedNameInp) savedNameInp.disabled = false;
    if (clearPromosCb) clearPromosCb.disabled = false;
    root.querySelectorAll("[data-saved-row]").forEach((x) => {
      x.classList.toggle("is-saved-selected", x.dataset.savedRow === selId);
    });
    if (saveBtn) saveBtn.disabled = !(savedNameInp?.value || "").trim();
    if (loadBtn) loadBtn.disabled = !selId;
  };

  if (savedNameInp) {
    savedNameInp.addEventListener("input", () => {
      const nVal = norm(savedNameInp.value);
      const match = nVal ? lists.find((x) => norm(x.name) === nVal) : null;
      selId = match ? match.id : null;
      syncSelectionUI();
    });
    savedNameInp.addEventListener("blur", () => { savedNameInp.value = savedNameInp.value.trim(); });
    savedNameInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.keyCode === 13) {
        e.preventDefault();
        savedNameInp.value = savedNameInp.value.trim();
        savedNameInp.blur();
        releaseModalKeyboard();
      }
    });
  }

  let activeRenameOverlay = null;
  let activeRenameId = null;

  const cancelInlineRename = () => {
    if (activeRenameOverlay) {
      activeRenameOverlay.remove();
      activeRenameOverlay = null;
    }
    activeRenameId = null;
  };

  const openInlineRename = (_row, l) => {
    if (activeRenameId === l.id) return;
    cancelInlineRename();
    const modalEl = root.querySelector(".modal");
    if (!modalEl) return;
    activeRenameId = l.id;

    const overlay = document.createElement("div");
    overlay.className = "saved-rename-overlay";
    overlay.innerHTML = `
      <div class="saved-rename-box" role="dialog" aria-label="Rinomina lista salvata">
        <input type="text" class="saved-rename-input" data-no-global-undo="1" maxlength="20" enterkeyhint="done" value="${esc(l.name)}" autocomplete="off" aria-label="Nuovo nome lista">
        <div class="saved-rename-icons">
          <button type="button" class="saved-rename-ico-btn is-cancel" data-ren-cancel aria-label="Annulla" title="Annulla">\u00D7</button>
          <button type="button" class="saved-rename-ico-btn is-confirm" data-ren-save disabled aria-label="Conferma" title="Conferma">${ICONS.check}</button>
        </div>
      </div>
    `;
    modalEl.appendChild(overlay);
    activeRenameOverlay = overlay;

    const renInp = overlay.querySelector(".saved-rename-input");
    const saveRenBtn = overlay.querySelector("[data-ren-save]");
    const cancelRenBtn = overlay.querySelector("[data-ren-cancel]");
    selectAllOnFocus(renInp);

    const syncRenSaveBtn = () => {
      if (!saveRenBtn) return;
      const v = (renInp?.value || "").trim();
      saveRenBtn.disabled = !v || v === l.name;
    };
    renInp?.addEventListener("input", syncRenSaveBtn);
    syncRenSaveBtn();

    const commitRename = async () => {
      const name = (renInp?.value || "").trim();
      if (!name) { showToast("Inserisci il nome della lista."); renInp?.focus(); return; }
      if (lists.some((x) => x.id !== l.id && norm(x.name) === norm(name))) {
        showToast("Esiste gi\xE0 una lista con questo nome.");
        renInp?.focus();
        return;
      }
      if (name === l.name) {
        cancelInlineRename();
        releaseModalKeyboard();
        return;
      }
      const updated = { ...l, name, nameNormalized: norm(name), updatedAt: now() };
      cancelInlineRename();
      releaseModalKeyboard();
      await putOne("savedLists", updated);
      await render();
      await openSavedListsWindow(mode, opts);
      showToast("Nome aggiornato");
    };

    overlay.addEventListener("pointerdown", (ev) => {
      if (ev.target === overlay) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    });
    overlay.addEventListener("click", (ev) => {
      if (ev.target === overlay) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    });
    cancelRenBtn?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      cancelInlineRename();
      releaseModalKeyboard();
    });
    saveRenBtn?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      commitRename();
    });
    renInp?.addEventListener("click", (ev) => ev.stopPropagation());
    renInp?.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.keyCode === 13) {
        ev.preventDefault();
        ev.stopPropagation();
        commitRename();
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        cancelInlineRename();
        releaseModalKeyboard();
      }
    });
    setTimeout(() => {
      renInp?.focus();
      try { renInp?.select(); } catch (_) {}
    }, 30);
  };

  const bindRenameButton = (b) => {
    if (!b) return;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const l = lists.find((x) => x.id === b.dataset.savedRen);
      const row = b.closest("[data-saved-row]");
      if (!l || !row) return;
      openInlineRename(row, l);
    });
  };

  const syncSavedBulkUI = () => {
    if (delAllSavedBtn) delAllSavedBtn.classList.toggle("is-bulk-active", deleteSelectMode);
    if (!deleteSelectMode) return;
    syncBulkSelectBarUI({
      idPrefix: "savedBulk",
      selectedCount: deleteSelectedIds.size,
      totalCount: lists.length,
      deleteLabel: "Elimina"
    });
  };

  const bindSavedListRows = () => {
    const listContainer = $("#savedListsContainer");
    if (!listContainer) return;

    if (deleteSelectMode) {
      listContainer.querySelectorAll("[data-saved-row]").forEach((r) => {
        r.addEventListener("click", () => {
          const lid = r.dataset.savedRow;
          if (deleteSelectedIds.has(lid)) deleteSelectedIds.delete(lid);
          else deleteSelectedIds.add(lid);
          const isSel = deleteSelectedIds.has(lid);
          r.classList.toggle("is-bulk-selected", isSel);
          const cb = r.querySelector(".bulk-check-hit input");
          if (cb) cb.checked = isSel;
          syncSavedBulkUI();
        });
      });
      syncSavedBulkUI();
      return;
    }

    listContainer.querySelectorAll("[data-saved-row]").forEach((r) => r.addEventListener("click", (e) => {
      if (activeRenameOverlay || e.target.closest("[data-saved-ren]")) return;
      const l = lists.find((x) => x.id === r.dataset.savedRow);
      if (!l) return;
      if (selId === l.id) {
        selId = null;
        if (save && savedNameInp) savedNameInp.value = "";
      } else {
        selId = l.id;
        if (save && savedNameInp) savedNameInp.value = l.name;
      }
      syncSelectionUI();
    }));

    listContainer.querySelectorAll("[data-saved-ren]").forEach(bindRenameButton);

    bindSwipeDelete(listContainer, "[data-saved-row]", async (row) => {
      if (activeRenameOverlay || deleteSelectMode) return false;
      const l = lists.find((x) => x.id === row.dataset.savedRow);
      if (!l) return false;
      const yes = await confirmDialog("Elimina lista", `La lista \u201C${esc(l.name)}\u201D verr\xE0 rimossa definitivamente.`, "Elimina", { overlay: true, cancelFirst: true, blueHeader: true });
      if (!yes) return false;
      const deletedList = JSON.parse(JSON.stringify(l));
      const wasInUse = l.id === curId;
      const prevItems = wasInUse ? await snapshotItems() : null;
      await delOne("savedLists", l.id);
      if (wasInUse) {
        await replaceItems([]);
        await setCurrentSavedList(null);
      }
      await render();
      await openSavedListsWindow(mode, opts);
      showUndoToast("Lista eliminata", async () => {
        await putOne("savedLists", deletedList);
        if (wasInUse) {
          await replaceItems(prevItems || []);
          await setCurrentSavedList(deletedList.id);
        }
        await render();
        if ($("#savedListsContainer")) await openSavedListsWindow(mode, opts);
      });
    });
  };

  const repaintSavedRows = () => {
    const listContainer = $("#savedListsContainer");
    if (!listContainer) return;
    listContainer.innerHTML = buildSavedRowsHtml(deleteSelectMode, deleteSelectedIds);
    bindSavedListRows();
    syncSelectionUI();
  };

  const exitDeleteSelectMode = () => {
    if (!deleteSelectMode) return false;
    if (!$("#savedListsContainer")) {
      deleteSelectMode = false;
      deleteSelectedIds.clear();
      return false;
    }
    deleteSelectMode = false;
    deleteSelectedIds.clear();
    if (state.activeBulkSelectCancel === exitDeleteSelectMode) state.activeBulkSelectCancel = null;
    savedBulkHost?.classList.add("hidden");
    if (delAllSavedBtn) delAllSavedBtn.classList.remove("is-bulk-active");
    repaintSavedRows();
    return true;
  };

  const enterDeleteSelectMode = () => {
    if (!lists.length) return;
    cancelInlineRename();
    releaseModalKeyboard();
    deleteSelectMode = true;
    deleteSelectedIds.clear();
    state.activeBulkSelectCancel = exitDeleteSelectMode;
    savedBulkHost?.classList.remove("hidden");
    repaintSavedRows();
  };

  bindSavedListRows();

  $("#savedBulkAllCb")?.addEventListener("change", (e) => {
    const checked = Boolean(e.target.checked);
    deleteSelectedIds.clear();
    if (checked) {
      for (const l of lists) deleteSelectedIds.add(l.id);
    }
    $("#savedListsContainer")?.querySelectorAll("[data-saved-row]").forEach((row) => {
      const isSel = deleteSelectedIds.has(row.dataset.savedRow);
      row.classList.toggle("is-bulk-selected", isSel);
      const cb = row.querySelector(".bulk-check-hit input");
      if (cb) cb.checked = isSel;
    });
    syncSavedBulkUI();
  });
  $("#savedBulkCloseBtn")?.addEventListener("click", () => exitDeleteSelectMode());
  $("#savedBulkCancelBtn")?.addEventListener("click", () => exitDeleteSelectMode());
  $("#savedBulkConfirmBtn")?.addEventListener("click", async () => {
    const targets = lists.filter((l) => deleteSelectedIds.has(l.id));
    if (!targets.length) return;
    const isAll = targets.length === lists.length;
    const dlgTitle = targets.length === 1
      ? "Elimina lista"
      : (isAll ? "Elimina tutte le liste" : `Elimina ${targets.length} liste`);
    const dlgMsg = targets.length === 1
      ? `La lista \u201C${esc(targets[0].name)}\u201D verr\xE0 rimossa definitivamente.`
      : (isAll
        ? "Tutte le liste salvate verranno rimosse definitivamente."
        : "Le liste selezionate verranno rimosse definitivamente.");
    const yes = await confirmDialog(dlgTitle, dlgMsg, isAll ? "Elimina tutte" : "Elimina", { overlay: true, cancelFirst: true, blueHeader: true });
    if (!yes) return;
    const deletedLists = targets.map((l) => JSON.parse(JSON.stringify(l)));
    const curIdDeleted = Boolean(curId && targets.some((l) => l.id === curId));
    const prevCurId = curIdDeleted ? curId : null;
    const prevItems = curIdDeleted ? await snapshotItems() : null;
    deleteSelectMode = false;
    deleteSelectedIds.clear();
    if (state.activeBulkSelectCancel === exitDeleteSelectMode) state.activeBulkSelectCancel = null;
    const tx = state.db.transaction("savedLists", "readwrite");
    const os = tx.objectStore("savedLists");
    for (const l of targets) os.delete(l.id);
    await txDone(tx);
    if (curIdDeleted) {
      await replaceItems([]);
      await setCurrentSavedList(null);
    }
    await render();
    await openSavedListsWindow(mode, opts);
    showUndoToast(deletedLists.length === 1 ? "Lista eliminata" : "Liste eliminate", async () => {
      const undoTx = state.db.transaction("savedLists", "readwrite");
      const undoOs = undoTx.objectStore("savedLists");
      for (const l of deletedLists) undoOs.put(l);
      await txDone(undoTx);
      if (prevCurId) {
        await replaceItems(prevItems || []);
        await setCurrentSavedList(prevCurId);
      }
      await render();
      if ($("#savedListsContainer")) await openSavedListsWindow(mode, opts);
    });
  });

  delAllSavedBtn?.addEventListener("click", () => {
    if (!lists.length) return;
    if (deleteSelectMode) exitDeleteSelectMode();
    else enterDeleteSelectMode();
  });
}

// Menu utilità unico in alto a destra (⋮): Backup, Ripristino, Guida, Info
export function openUtilityMenu() {
  const body = `<div class="action-sheet-list">
    <button type="button" class="action-sheet-item" id="umExport">
      <span class="action-sheet-ico is-green">${ICONS.upload}</span>
      <span class="action-sheet-txt"><strong>Esporta backup</strong><span class="muted small">Salva una copia completa dei dati in formato JSON</span></span>
    </button>
    <button type="button" class="action-sheet-item" id="umImport">
      <span class="action-sheet-ico is-blue">${ICONS.download}</span>
      <span class="action-sheet-txt"><strong>Ripristina backup</strong><span class="muted small">Importa un file di backup precedentemente salvato</span></span>
    </button>
    <button type="button" class="action-sheet-item" id="umGuide">
      <span class="action-sheet-ico is-amber">${ICONS.book}</span>
      <span class="action-sheet-txt"><strong>Guida rapida</strong><span class="muted small">Come configurare e usare ${APP_NAME}</span></span>
    </button>
    <button type="button" class="action-sheet-item" id="umInfo">
      <span class="action-sheet-ico is-slate">${ICONS.info}</span>
      <span class="action-sheet-txt"><strong>Informazioni</strong><span class="muted small">Versione ${APP_VERSION} · Archiviazione locale</span></span>
    </button>
  </div>`;

  modal(`${APP_NAME} v. ${APP_VERSION}`, body, [], { alignTop: true, blueHeader: true, closeButton: true, backdropClose: false });

  $("#umExport")?.addEventListener("click", () => {
    closeModal(false);
    exportBackup();
  });
  $("#umImport")?.addEventListener("click", () => {
    closeModal(false);
    $("#globalBackupFile")?.click();
  });
  $("#umGuide")?.addEventListener("click", () => {
    modal("Guida rapida", GUIDE_HTML, [{ label: "Chiudi", class: "btn-primary", action: () => closeModal(true) }], {
      alignTop: true,
      blueHeader: true,
      stickyFooter: true,
      closeButton: true,
      backdropClose: false,
      keepModalOnClose: true,
      onClose: () => openUtilityMenu()
    });
  });
  $("#umInfo")?.addEventListener("click", () => {
    modal(
      "Informazioni",
      `<div class="about-box">
        <div class="about-brand">${APP_NAME}</div>
        <div class="about-tagline">La tua spesa, come la vuoi tu.</div>
        <div class="about-ver">Versione ${APP_VERSION}</div>
        <p class="muted small">Tutti i dati (negozi, reparti, catalogo articoli, liste e archivio spese) sono salvati esclusivamente in locale su questo dispositivo. Effettua periodicamente un backup JSON per metterli al sicuro.</p>
      </div>`,
      [{ label: "Chiudi", class: "btn-primary", action: () => closeModal(true) }],
      { center: true, blueHeader: true, closeButton: true, backdropClose: false, keepModalOnClose: true, onClose: () => openUtilityMenu() }
    );
  });
}

export async function exportBackup(options = {}) {
  const opts = options && typeof options === "object" && !(options instanceof Event) ? options : {};
  const defaultName = opts.suggestedName || `spesasumisura-backup-${(new Date()).toISOString().slice(0, 10)}.json`;
  const isNative = Capacitor.isNativePlatform();
  const buildBackup = async () => {
    const data = await allData();
    const payload = {
      format: "personal-shopping-assistant",
      formatVersion: 1,
      appVersion: APP_VERSION,
      archiveId: (await getOne("meta", "archiveId"))?.value || uuid(),
      exportedAt: now(),
      data
    };
    const jsonText = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonText], { type: "application/json" });
    return { jsonText, blob };
  };

  if (isNative) {
    try {
      const { jsonText } = await buildBackup();
      if (Capacitor.isPluginAvailable("BackupSaver")) {
        const tempCachePath = "__pending_backup.json";
        await Filesystem.writeFile({
          path: tempCachePath,
          data: jsonText,
          directory: Directory.Cache,
          encoding: Encoding.UTF8
        });
        try {
          const res = await BackupSaver.saveFile({
            fileName: defaultName,
            mimeType: "application/json",
            sourcePath: tempCachePath
          });
          if (res?.cancelled) return false;
          if (res?.saved) {
            showToast("Salvataggio eseguito");
            return true;
          }
          return false;
        } finally {
          Filesystem.deleteFile({ path: tempCachePath, directory: Directory.Cache }).catch(() => {});
        }
      }
      const saved = await Filesystem.writeFile({
        path: defaultName,
        data: jsonText,
        directory: Directory.Cache,
        encoding: Encoding.UTF8
      });
      const fileUri = saved?.uri || (await Filesystem.getUri({ path: defaultName, directory: Directory.Cache })).uri;
      try {
        await Share.share({
          title: defaultName,
          files: [fileUri],
          dialogTitle: "Salva backup"
        });
        showToast("Salvataggio eseguito");
        return true;
      } catch (shareErr) {
        const msg = String(shareErr?.message || "").toLowerCase();
        if (msg.includes("cancel")) return false;
      }
      await Filesystem.writeFile({
        path: defaultName,
        data: jsonText,
        directory: Directory.Documents,
        encoding: Encoding.UTF8,
        recursive: true
      });
      showToast("Backup salvato in Documenti");
      return true;
    } catch (e) {
      showToast("Impossibile salvare il backup: " + (e?.message || "errore sconosciuto"));
      return false;
    }
  }

  if (typeof window.showSaveFilePicker === "function") {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: defaultName,
        types: [{ description: "Backup SpesaSuMisura (JSON)", accept: { "application/json": [".json"] } }]
      });
      const { blob } = await buildBackup();
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      showToast("Salvataggio eseguito");
      return true;
    } catch (e) {
      if (e?.name === "AbortError") return false;
    }
  }

  try {
    const { blob } = await buildBackup();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = defaultName;
    a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 6e4);
    showToast("Salvataggio eseguito");
    return true;
  } catch (e) {
    showToast("Impossibile scaricare il backup: " + (e?.message || "errore sconosciuto"));
    return false;
  }
}

export async function importBackup(file) {
  try {
    const payload = JSON.parse(await file.text());
    if (payload.format !== "personal-shopping-assistant" || payload.formatVersion !== 1 || !payload.data) {
      throw new Error("Formato backup non riconosciuto.");
    }
    if (!Array.isArray(payload.data.savedLists)) payload.data.savedLists = [];
    if (!Array.isArray(payload.data.archivedReceipts)) payload.data.archivedReceipts = [];
    for (const name of stores) {
      if (!Array.isArray(payload.data[name])) throw new Error("Il backup non contiene tutti gli archivi richiesti.");
    }
    const d = payload.data;
    const tx = state.db.transaction(stores, "readwrite");
    for (const name of stores) {
      const os = tx.objectStore(name);
      os.clear();
      for (const item of d[name]) os.put(item);
    }
    await txDone(tx);
    state.selectedStore = "all";
    state.selectedStores = ["all"];
    state.selectedCategory = "all";
    state.pageStack = [];
    localStorage.setItem("spesaSuMisura.selectedStore", "all");
    localStorage.setItem("spesaSuMisura.selectedStores", JSON.stringify(state.selectedStores));
    localStorage.setItem("spesaSuMisura.selectedCategory", "all");
    state.page = "list";
    state.listScrollY = 0;
    state.restoreListScroll = false;
    setAppScrollTop(0, "auto");
    await render();
    showToast("Backup ripristinato");
  } catch (e) {
    showToast("Impossibile importare il backup: " + e.message);
  }
}
