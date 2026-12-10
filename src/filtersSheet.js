// Finestra condivisa Filtri a cascata (Statistiche e Archivio Spese)
import { ICONS } from "./data.js";
import {
  $,
  esc,
  filterBySearch,
  moneyGrouped,
  searchNorm,
  storeChipHtml,
  storeHasColors
} from "./calculations.js";
import { closeModal, modal, releaseModalKeyboard } from "./ui.js";

export function openCascadeFiltersSheet({
  title = "Filtri",
  resolvedReceipts = [],
  storeEntries = [],
  catEntries = [],
  receiptNameEntries = [],
  brandEntries = [],
  productEntries = [],
  adjustmentEntries = [],
  filterState,
  df,
  periodLabel = "Tutto lo storico",
  evaluateReceipt,
  includeAdjustments = true,
  detailModeForRows = false,
  onApply
}) {
  const draftNames = new Set(filterState.receiptNames || []);
  const draftStores = new Set(filterState.storeKeys || []);
  const draftCats = new Set(filterState.categoryKeys || []);
  const draftBrands = new Set(filterState.brandKeys || []);
  const draftProducts = new Set(filterState.productKeys || []);
  const draftAdjustments = new Set(includeAdjustments ? (filterState.adjustmentKeys || []) : []);

  // Sequenza fissa a 5 step: Spese > Negozi > Reparti > Marca > Articoli (con Voci di cassa integrate in Articoli)
  const filterConfigs = [
    {
      id: "statsAdvNames",
      key: "names",
      title: "Spese",
      fullTitle: "Nome spesa",
      badgeLabel: "Spesa",
      badgeCls: "is-name",
      icon: ICONS.receipt,
      allLabel: "Tutte le spese",
      draftSet: draftNames,
      options: receiptNameEntries.map((nm) => ({
        key: nm.key,
        label: nm.label,
        searchText: nm.label,
        subLabel: "",
        adjType: "",
        isNone: !!nm.isNone,
        dotColor: "",
        chipHtml: ""
      }))
    },
    {
      id: "statsAdvStores",
      key: "stores",
      title: "Negozi",
      badgeLabel: "Negozio",
      badgeCls: "is-store",
      icon: ICONS.store,
      allLabel: "Tutti i negozi",
      draftSet: draftStores,
      options: storeEntries.map((st) => ({
        key: st.key,
        label: st.name,
        searchText: st.name,
        subLabel: "",
        adjType: "",
        isNone: !!st.isNone,
        dotColor: (!st.isNone && storeHasColors(st)) ? st.bgColor : "",
        chipHtml: (!st.isNone && storeHasColors(st)) ? storeChipHtml(st, { defaultBold: true }) : ""
      }))
    },
    {
      id: "statsAdvCats",
      key: "cats",
      title: "Reparti",
      badgeLabel: "Reparto",
      badgeCls: "is-cat",
      icon: ICONS.tag,
      allLabel: "Tutti i reparti",
      draftSet: draftCats,
      options: catEntries.map((ct) => ({
        key: ct.key,
        label: ct.name,
        searchText: ct.name,
        subLabel: "",
        adjType: "",
        isNone: !!ct.isNone,
        dotColor: "",
        chipHtml: ""
      }))
    },
    {
      id: "statsAdvBrands",
      key: "brands",
      title: "Marca",
      badgeLabel: "Marca",
      badgeCls: "is-brand",
      icon: ICONS.brand,
      allLabel: "Tutte le marche",
      draftSet: draftBrands,
      options: brandEntries.map((br) => ({
        key: br.key,
        label: br.name,
        searchText: br.name,
        subLabel: "",
        adjType: "",
        isNone: !!br.isNone,
        dotColor: "",
        chipHtml: ""
      }))
    },
    {
      id: "statsAdvProducts",
      key: "products",
      title: "Articoli",
      badgeLabel: "Articolo",
      badgeCls: "is-prod",
      icon: ICONS.box,
      allLabel: "Tutti gli articoli",
      draftSet: draftProducts,
      options: productEntries.map((pr) => ({
        key: pr.key,
        label: pr.title,
        searchText: `${pr.title} ${pr.brand}`.trim(),
        subLabel: pr.brand || "",
        adjType: "",
        isNone: false,
        dotColor: "",
        chipHtml: ""
      }))
    }
  ];

  // Dimensione Voci di cassa integrata nel tab Articoli (posizionata in alto in riquadro dedicato)
  const adjustmentConfig = includeAdjustments
    ? {
        id: "statsAdvAdjustments",
        key: "adjustments",
        title: "Cassa",
        fullTitle: "Voci di cassa",
        badgeLabel: "Cassa",
        badgeCls: "is-adj",
        icon: ICONS.cash,
        draftSet: draftAdjustments,
        options: adjustmentEntries.map((adj) => ({
          key: adj.key,
          label: adj.label,
          searchText: `${adj.label} ${adj.type === "deduct" ? "detrazione sconto buono cassa" : "aggiunta cassa"}`.trim(),
          subLabel: adj.type === "deduct" ? "Detrazione di cassa" : "Aggiunta di cassa",
          adjType: adj.type === "deduct" ? "deduct" : "add",
          isNone: false,
          dotColor: "",
          chipHtml: ""
        }))
      }
    : null;

  const allDimensions = adjustmentConfig ? [...filterConfigs, adjustmentConfig] : filterConfigs;
  const dimByKey = Object.fromEntries(allDimensions.map((d) => [d.key, d]));

  // Step iniziale intelligente: parte da Spese; se un solo tab ha filtri attivi, apre direttamente quello
  const tabSelCount = (cfg) => cfg.draftSet.size + (cfg.key === "products" && adjustmentConfig ? draftAdjustments.size : 0);
  const activeTabs = filterConfigs.filter((c) => tabSelCount(c) > 0);
  let activeTabKey = activeTabs.length === 1 ? activeTabs[0].key : "names";
  let quickQuery = "";

  const computeLiveSummary = () => {
    let cnt = 0;
    let rowsCount = 0;
    let spentMinor = 0;
    const hasItemDraft = draftCats.size > 0 || draftBrands.size > 0 || draftProducts.size > 0;
    const hasAdjDraft = !!(adjustmentConfig && draftAdjustments.size > 0);
    const isDetailDraft = detailModeForRows && (hasItemDraft || hasAdjDraft);

    for (const rec of resolvedReceipts) {
      const ev = evaluateReceipt(rec, {
        nameSet: draftNames,
        storeSet: draftStores,
        catSet: draftCats,
        brandSet: draftBrands,
        productSet: draftProducts,
        adjSet: adjustmentConfig ? draftAdjustments : null,
        checkDate: true,
        dateObj: df
      });
      if (ev) {
        cnt++;
        spentMinor += ev.spentMinor;
        if (isDetailDraft) {
          rowsCount += (hasItemDraft ? (ev.scopedItems?.length || 0) : 0) +
            (hasAdjDraft ? (ev.scopedAdjustments?.length || 0) : 0);
        }
      }
    }
    return { cnt, rowsCount, spentMinor, isDetailDraft, hasItemDraft, hasAdjDraft };
  };

  // Calcolo a cascata: ogni livello è filtrato dal periodo e dai soli livelli a monte.
  // "products" e "adjustments" condividono lo stesso 5° livello (Articoli), così la selezione dell'uno non nasconde l'altro.
  const cascadeOrderIndex = { names: 0, stores: 1, cats: 2, brands: 3, products: 4, adjustments: 4 };

  const computeCascadeCounts = (dimKey) => {
    const map = new Map();
    const levelIdx = cascadeOrderIndex[dimKey] ?? 0;
    const opts = {
      nameSet: levelIdx > 0 ? draftNames : null,
      storeSet: levelIdx > 1 ? draftStores : null,
      catSet: levelIdx > 2 ? draftCats : null,
      brandSet: levelIdx > 3 ? draftBrands : null,
      productSet: null,
      adjSet: null,
      checkDate: true,
      dateObj: df
    };

    for (const rec of resolvedReceipts) {
      const ev = evaluateReceipt(rec, opts);
      if (!ev) continue;
      if (dimKey === "names") {
        map.set(rec.nameKey, (map.get(rec.nameKey) || 0) + 1);
      } else if (dimKey === "stores") {
        map.set(rec.storeKey, (map.get(rec.storeKey) || 0) + 1);
      } else if (dimKey === "cats") {
        const seen = new Set();
        for (const it of ev.scopedItems) {
          if (!seen.has(it.catKey)) {
            seen.add(it.catKey);
            map.set(it.catKey, (map.get(it.catKey) || 0) + 1);
          }
        }
      } else if (dimKey === "brands") {
        const seen = new Set();
        for (const it of ev.scopedItems) {
          if (!seen.has(it.brandKey)) {
            seen.add(it.brandKey);
            map.set(it.brandKey, (map.get(it.brandKey) || 0) + 1);
          }
        }
      } else if (dimKey === "products") {
        const seen = new Set();
        for (const it of ev.scopedItems) {
          if (!seen.has(it.prodKey)) {
            seen.add(it.prodKey);
            map.set(it.prodKey, (map.get(it.prodKey) || 0) + 1);
          }
        }
      } else if (dimKey === "adjustments") {
        const seen = new Set();
        for (const adj of (rec.adjustments || [])) {
          if (!seen.has(adj.adjKey)) {
            seen.add(adj.adjKey);
            map.set(adj.adjKey, (map.get(adj.adjKey) || 0) + 1);
          }
        }
      }
    }
    return map;
  };

  // Pulizia automatica a valle: rimuove selezioni nei livelli successivi divenute incompatibili
  const pruneDownstream = (fromDimKey) => {
    const fromLevelIdx = cascadeOrderIndex[fromDimKey] ?? 0;
    for (let i = fromLevelIdx + 1; i < filterConfigs.length; i++) {
      const cfg = filterConfigs[i];
      if (cfg.draftSet.size > 0) {
        const counts = computeCascadeCounts(cfg.key);
        for (const k of [...cfg.draftSet]) {
          if (!(counts.get(k) > 0)) cfg.draftSet.delete(k);
        }
      }
    }
    if (adjustmentConfig && fromLevelIdx < 4 && draftAdjustments.size > 0) {
      const adjCounts = computeCascadeCounts("adjustments");
      for (const k of [...draftAdjustments]) {
        if (!(adjCounts.get(k) > 0)) draftAdjustments.delete(k);
      }
    }
  };

  const buildOptMainHtml = (opt) => {
    if (opt.chipHtml) return `<span class="stats-adv-store-chip">${opt.chipHtml}</span>`;
    if (opt.adjType) {
      const toneCls = opt.adjType === "deduct" ? "is-deduct" : "is-add";
      return `
        <span class="stats-adv-opt-stack">
          <span class="stats-adv-opt-txt">${esc(opt.label)}</span>
          <span class="stats-adv-opt-sub ${toneCls}">${esc(opt.subLabel)}</span>
        </span>
      `;
    }
    if (opt.subLabel) {
      return `
        <span class="stats-adv-opt-stack">
          <span class="stats-adv-opt-txt">${esc(opt.label)}</span>
          <span class="stats-adv-opt-sub">${esc(opt.subLabel)}</span>
        </span>
      `;
    }
    return `<span class="stats-adv-opt-txt">${esc(opt.label)}</span>`;
  };

  const buildOptRowHtml = (dimKey, opt, extraCls = "") => `
    <label class="stats-adv-opt-row${extraCls}" data-adv-opt-row="${dimKey}" data-adv-opt-key="${esc(opt.key)}">
      <input type="checkbox" class="cb-3d" data-adv-cb="${dimKey}" value="${esc(opt.key)}">
      <span class="stats-adv-opt-main${opt.isNone ? " it" : ""}">
        ${buildOptMainHtml(opt)}
      </span>
      <span class="stats-adv-opt-cnt tnum" data-adv-cnt="${dimKey}:${esc(opt.key)}">0</span>
    </label>
  `;

  const buildCassaSectionHtml = () => {
    if (!adjustmentConfig || !adjustmentConfig.options.length) return "";
    return `
      <div class="stats-adv-cassa-group" id="statsAdvCassaGroup" hidden>
        <div class="stats-adv-cassa-head">
          <span class="stats-adv-cassa-title">${ICONS.cash}<span>Voci di cassa</span></span>
          <span class="stats-adv-cassa-cnt tnum" id="statsAdvCassaCnt">0</span>
        </div>
        <div class="stats-adv-cassa-list" id="statsAdvCassaList">
          ${adjustmentConfig.options.map((opt) => buildOptRowHtml("adjustments", opt, " is-cassa")).join("")}
        </div>
      </div>
      <div class="stats-adv-subhead" id="statsAdvProdSubhead" hidden>Articoli</div>
    `;
  };

  const buildPanelHtml = (cfg) => `
    <div class="stats-adv-panel${cfg.key === activeTabKey ? " is-active" : ""}" data-adv-panel="${cfg.key}" ${cfg.key === activeTabKey ? "" : "hidden"}>
      <div class="stats-adv-panel-bar">
        <span class="stats-adv-panel-status tnum" id="${cfg.id}Status"></span>
        <button type="button" class="stats-adv-panel-clear" data-adv-clear-dim="${cfg.key}" disabled>Tutti attivi</button>
      </div>
      <div class="stats-adv-opt-list" id="${cfg.id}List" role="listbox" aria-multiselectable="true" aria-label="${esc(cfg.fullTitle || cfg.title)}">
        ${cfg.key === "products" ? buildCassaSectionHtml() : ""}
        ${cfg.options.map((opt) => buildOptRowHtml(cfg.key, opt)).join("")}
        <div class="filter-empty-msg muted small" data-adv-empty="${cfg.key}" hidden>Nessuna voce disponibile con i filtri superiori.</div>
      </div>
    </div>
  `;

  const body = `
    <div class="stats-adv-sheet" id="statsAdvSheet">
      <div class="stats-adv-hero" id="statsAdvHero">
        <div class="stats-adv-hero-top">
          <div class="stats-adv-hero-meta">
            <span class="stats-adv-hero-period">${ICONS.calendar}<span>${esc(periodLabel)}</span></span>
            <span class="stats-adv-hero-count tnum" id="statsAdvHeroCount"></span>
          </div>
          <div class="stats-adv-hero-total">
            <span class="stats-adv-hero-total-lbl">Totale stimato</span>
            <strong class="stats-adv-hero-total-val tnum" id="statsAdvHeroTotal"></strong>
          </div>
        </div>
        <div class="stats-adv-sel-row" id="statsAdvSelRow" hidden></div>
      </div>

      <div class="stats-adv-quick-search">
        <span class="stats-adv-search-ico" aria-hidden="true">${ICONS.search}</span>
        <input type="search" id="statsAdvQuickSearch" class="stats-adv-search-inp" data-no-global-undo="1" maxlength="30" enterkeyhint="search" placeholder="Cerca per qualsiasi gruppo..." autocomplete="off">
        <button type="button" class="stats-adv-search-clr" id="statsAdvQuickSearchClr" hidden aria-label="Cancella ricerca">\u00D7</button>
      </div>

      <div class="stats-adv-stepper" id="statsAdvStepper" role="tablist" aria-label="Filtri a cascata">
        ${filterConfigs.map((cfg) => `
          <button type="button" role="tab" class="stats-adv-step${cfg.key === activeTabKey ? " active" : ""}" aria-selected="${cfg.key === activeTabKey ? "true" : "false"}" data-adv-tab="${cfg.key}">
            <span class="stats-adv-step-ico-wrap">
              <span class="stats-adv-tab-ico" aria-hidden="true">${cfg.icon}</span>
              <span class="stats-adv-tab-cnt tnum" id="${cfg.id}TabCnt" hidden></span>
            </span>
            <span class="stats-adv-tab-lbl">${esc(cfg.title)}</span>
          </button>
        `).join("")}
      </div>

      <div class="stats-adv-panels" id="statsAdvPanels">
        ${filterConfigs.map(buildPanelHtml).join("")}
      </div>

      <div class="stats-adv-panel stats-adv-quick-panel" id="statsAdvQuickPanel" hidden>
        <div class="stats-adv-panel-bar">
          <span class="stats-adv-panel-status tnum" id="statsAdvQuickStatus"></span>
        </div>
        <div class="stats-adv-opt-list" id="statsAdvQuickList" role="listbox" aria-multiselectable="true" aria-label="Risultati ricerca rapida"></div>
      </div>
    </div>
  `;

  let syncAllUI = () => {};

  modal(title, body, [
    {
      id: "statsAdvResetBtn",
      label: "Azzera",
      class: "btn-plain",
      action: () => {
        draftNames.clear();
        draftStores.clear();
        draftCats.clear();
        draftBrands.clear();
        draftProducts.clear();
        draftAdjustments.clear();
        quickQuery = "";
        const qEl = $("#statsAdvQuickSearch");
        if (qEl) qEl.value = "";
        syncAllUI();
      }
    },
    {
      id: "statsAdvApplyBtn",
      label: "Applica",
      class: "btn-primary",
      action: () => {
        filterState.receiptNames = [...draftNames];
        filterState.storeKeys = [...draftStores];
        filterState.categoryKeys = [...draftCats];
        filterState.brandKeys = [...draftBrands];
        filterState.productKeys = [...draftProducts];
        if (adjustmentConfig) {
          filterState.adjustmentKeys = [...draftAdjustments];
        }
        closeModal(false);
        onApply();
      }
    }
  ], { alignTop: true, blueHeader: true, stickyFooter: true, closeButton: true, backdropClose: false });

  const sheetEl = $("#statsAdvSheet");
  const applyBtn = $("#statsAdvApplyBtn");
  const resetBtn = $("#statsAdvResetBtn");
  const heroEl = $("#statsAdvHero");
  const heroCountEl = $("#statsAdvHeroCount");
  const heroTotalEl = $("#statsAdvHeroTotal");
  const selRowEl = $("#statsAdvSelRow");
  const stepperEl = $("#statsAdvStepper");
  const panelsEl = $("#statsAdvPanels");
  const quickInp = $("#statsAdvQuickSearch");
  const quickClr = $("#statsAdvQuickSearchClr");
  const quickPanelEl = $("#statsAdvQuickPanel");
  const quickStatusEl = $("#statsAdvQuickStatus");
  const quickListEl = $("#statsAdvQuickList");
  if (!sheetEl) return;

  const renderActiveChips = () => {
    if (!selRowEl) return;
    const chips = [];
    for (const dim of allDimensions) {
      for (const opt of dim.options) {
        if (!dim.draftSet.has(opt.key)) continue;
        const dot = opt.dotColor ? `<span class="stats-chip-dot" style="background:${esc(opt.dotColor)}"></span>` : "";
        chips.push(`
          <button type="button" class="stats-adv-sel-chip ${dim.badgeCls}" data-adv-rm-dim="${dim.key}" data-adv-rm-key="${esc(opt.key)}" aria-label="Rimuovi filtro ${esc(opt.label)}">
            ${dot}<span class="stats-adv-sel-chip-txt${opt.isNone ? " it" : ""}">${esc(opt.label)}</span>
            <span class="stats-adv-sel-chip-x" aria-hidden="true">\u00D7</span>
          </button>
        `);
      }
    }
    selRowEl.hidden = chips.length === 0;
    selRowEl.innerHTML = chips.join("");
    selRowEl.querySelectorAll("[data-adv-rm-dim]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const dimKey = btn.dataset.advRmDim;
        const dim = dimByKey[dimKey];
        if (!dim) return;
        dim.draftSet.delete(btn.dataset.advRmKey);
        pruneDownstream(dimKey);
        syncAllUI();
      });
    });
  };

  const renderQuickResults = (countsByKey) => {
    const q = searchNorm(quickQuery || "");
    const hasQ = q.length > 0;
    if (quickClr) quickClr.hidden = !(quickQuery || "");
    if (stepperEl) stepperEl.hidden = hasQ;
    if (panelsEl) panelsEl.hidden = hasQ;
    if (quickPanelEl) quickPanelEl.hidden = !hasQ;
    if (!hasQ || !quickListEl) return;

    const matches = [];
    for (const dim of allDimensions) {
      const countsMap = countsByKey[dim.key] || new Map();
      const eligible = dim.options.filter((opt) => (countsMap.get(opt.key) || 0) > 0 || dim.draftSet.has(opt.key));
      const matched = filterBySearch(eligible, q, (o) => o.searchText || o.label);
      for (const opt of matched) {
        matches.push({
          dim,
          opt,
          cnt: countsMap.get(opt.key) || 0,
          isSel: dim.draftSet.has(opt.key)
        });
      }
    }

    const totalFound = matches.length;
    const MAX_QUICK = 60;
    const shown = matches.slice(0, MAX_QUICK);

    if (quickStatusEl) {
      quickStatusEl.textContent = totalFound === 0
        ? "Nessun risultato"
        : (totalFound === 1 ? "1 risultato trovato" : `${totalFound} risultati trovati`);
    }

    if (!shown.length) {
      quickListEl.innerHTML = `<div class="filter-empty-msg muted small">Nessuna voce corrisponde alla ricerca nei filtri attivi.</div>`;
      return;
    }

    quickListEl.innerHTML = shown.map((m) => `
      <label class="stats-adv-opt-row${m.dim.key === "adjustments" ? " is-cassa" : ""}${m.isSel ? " is-checked" : ""}${!m.isSel && m.cnt === 0 ? " is-zero-match" : ""}">
        <input type="checkbox" class="cb-3d" data-adv-quick-dim="${m.dim.key}" value="${esc(m.opt.key)}"${m.isSel ? " checked" : ""}>
        <span class="stats-adv-opt-main${m.opt.isNone ? " it" : ""}">
          ${buildOptMainHtml(m.opt)}
        </span>
        <span class="stats-adv-dim-badge ${m.dim.badgeCls}">${esc(m.dim.badgeLabel)}</span>
        <span class="stats-adv-opt-cnt tnum${m.cnt === 0 ? " is-zero" : ""}">${m.cnt}</span>
      </label>
    `).join("") + (totalFound > MAX_QUICK
      ? `<div class="filter-empty-msg muted small">Mostrati i primi ${MAX_QUICK} risultati: aggiungi qualche carattere per affinare.</div>`
      : "");

    quickListEl.querySelectorAll("[data-adv-quick-dim]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const dimKey = cb.dataset.advQuickDim;
        const dim = dimByKey[dimKey];
        if (!dim) return;
        if (cb.checked) dim.draftSet.add(cb.value);
        else dim.draftSet.delete(cb.value);
        pruneDownstream(dimKey);
        syncAllUI();
      });
    });
  };

  syncAllUI = () => {
    const totalSelected = allDimensions.reduce((acc, d) => acc + d.draftSet.size, 0);
    const { cnt, rowsCount, spentMinor, isDetailDraft, hasItemDraft, hasAdjDraft } = computeLiveSummary();
    const displayCount = isDetailDraft ? rowsCount : cnt;

    if (heroEl) heroEl.classList.toggle("is-empty", displayCount === 0);
    if (heroCountEl) {
      if (!isDetailDraft) {
        heroCountEl.textContent = cnt === 0
          ? "Nessuno scontrino corrispondente"
          : (cnt === 1 ? "1 scontrino trovato" : `${cnt} scontrini trovati`);
      } else if (hasAdjDraft && !hasItemDraft) {
        heroCountEl.textContent = rowsCount === 0
          ? "Nessuna voce di cassa corrispondente"
          : (rowsCount === 1 ? "1 voce di cassa trovata" : `${rowsCount} voci di cassa trovate`);
      } else if (hasAdjDraft && hasItemDraft) {
        heroCountEl.textContent = rowsCount === 0
          ? "Nessuna voce corrispondente"
          : (rowsCount === 1 ? "1 voce trovata" : `${rowsCount} voci trovate`);
      } else {
        heroCountEl.textContent = rowsCount === 0
          ? "Nessun articolo corrispondente"
          : (rowsCount === 1 ? "1 articolo trovato" : `${rowsCount} articoli trovati`);
      }
    }
    if (heroTotalEl) {
      if (spentMinor < 0) {
        heroTotalEl.textContent = `\u2212${moneyGrouped(Math.abs(spentMinor))}`;
        heroTotalEl.classList.add("savings-green");
      } else {
        heroTotalEl.textContent = moneyGrouped(spentMinor);
        heroTotalEl.classList.remove("savings-green");
      }
    }

    if (resetBtn) {
      resetBtn.disabled = totalSelected === 0 && !(quickQuery || "").length;
    }
    if (applyBtn) {
      applyBtn.innerHTML = `<span class="df-apply-inner"><span>Applica</span><span class="df-apply-badge tnum">${displayCount}</span></span>`;
    }

    renderActiveChips();

    const countsByKey = {};
    for (const dim of allDimensions) {
      countsByKey[dim.key] = computeCascadeCounts(dim.key);
    }

    const syncRows = (containerEl, dimKey, draftSet, countsMap) => {
      let availCount = 0;
      let visibleCount = 0;
      if (!containerEl) return { availCount, visibleCount };
      containerEl.querySelectorAll(`[data-adv-opt-row="${dimKey}"]`).forEach((row) => {
        const optKey = row.dataset.advOptKey;
        const isSel = draftSet.has(optKey);
        const optCnt = countsMap.get(optKey) || 0;
        if (optCnt > 0) availCount++;
        const isVisible = optCnt > 0 || isSel;
        row.hidden = !isVisible;
        if (isVisible) visibleCount++;
        const cb = row.querySelector(`[data-adv-cb="${dimKey}"]`);
        if (cb) cb.checked = isSel;
        row.classList.toggle("is-checked", isSel);
        row.classList.toggle("is-zero-match", isSel && optCnt === 0);
        const cntEl = row.querySelector(".stats-adv-opt-cnt");
        if (cntEl) {
          cntEl.textContent = String(optCnt);
          cntEl.classList.toggle("is-zero", optCnt === 0);
        }
      });
      return { availCount, visibleCount };
    };

    filterConfigs.forEach((cfg) => {
      const isProductsTab = cfg.key === "products";
      const n = cfg.draftSet.size + (isProductsTab && adjustmentConfig ? draftAdjustments.size : 0);
      const countsMap = countsByKey[cfg.key] || new Map();

      const stepBtn = sheetEl.querySelector(`[data-adv-tab="${cfg.key}"]`);
      if (stepBtn) stepBtn.classList.toggle("has-sel", n > 0);

      const tabCntEl = $(`#${cfg.id}TabCnt`);
      if (tabCntEl) {
        tabCntEl.hidden = n === 0;
        tabCntEl.textContent = String(n);
      }

      const listEl = $(`#${cfg.id}List`);
      const { availCount: prodAvail, visibleCount: prodVisible } = syncRows(listEl, cfg.key, cfg.draftSet, countsMap);

      let adjAvail = 0;
      let adjVisible = 0;
      if (isProductsTab && adjustmentConfig) {
        const cassaGroupEl = $("#statsAdvCassaGroup");
        const cassaListEl = $("#statsAdvCassaList");
        const cassaCntEl = $("#statsAdvCassaCnt");
        const prodSubheadEl = $("#statsAdvProdSubhead");
        const resAdj = syncRows(cassaListEl, "adjustments", draftAdjustments, countsByKey.adjustments || new Map());
        adjAvail = resAdj.availCount;
        adjVisible = resAdj.visibleCount;
        if (cassaGroupEl) cassaGroupEl.hidden = adjVisible === 0;
        if (cassaCntEl) cassaCntEl.textContent = String(adjVisible);
        if (prodSubheadEl) prodSubheadEl.hidden = !(adjVisible > 0 && prodVisible > 0);
      }

      const totalAvail = prodAvail + adjAvail;
      const totalVisible = prodVisible + adjVisible;
      const totalOptions = cfg.options.length + (isProductsTab && adjustmentConfig ? adjustmentConfig.options.length : 0);

      const emptyEl = listEl?.querySelector(`[data-adv-empty="${cfg.key}"]`);
      if (emptyEl) emptyEl.hidden = totalVisible > 0;

      const statusEl = $(`#${cfg.id}Status`);
      if (statusEl) {
        if (n === 0) {
          statusEl.textContent = totalAvail < totalOptions
            ? `${totalAvail} di ${totalOptions} disponibili`
            : `${cfg.allLabel} (${totalAvail})`;
        } else if (n === 1) {
          statusEl.textContent = totalAvail < totalOptions
            ? `1 selezionata \u00B7 ${totalAvail} disp.`
            : "1 voce selezionata";
        } else {
          statusEl.textContent = totalAvail < totalOptions
            ? `${n} selezionate \u00B7 ${totalAvail} disp.`
            : `${n} voci selezionate`;
        }
      }

      const clearDimBtn = sheetEl.querySelector(`[data-adv-clear-dim="${cfg.key}"]`);
      if (clearDimBtn) {
        clearDimBtn.disabled = n === 0;
        clearDimBtn.textContent = n > 0 ? "Deseleziona" : "Tutti attivi";
      }
    });

    renderQuickResults(countsByKey);
  };

  // Cambio step nella barra griglia a cascata (5 tab)
  sheetEl.querySelectorAll("[data-adv-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextKey = btn.dataset.advTab;
      if (!nextKey || nextKey === activeTabKey) return;
      activeTabKey = nextKey;
      sheetEl.querySelectorAll("[data-adv-tab]").forEach((b) => {
        const isAct = b.dataset.advTab === activeTabKey;
        b.classList.toggle("active", isAct);
        b.setAttribute("aria-selected", isAct ? "true" : "false");
      });
      sheetEl.querySelectorAll("[data-adv-panel]").forEach((panel) => {
        const isAct = panel.dataset.advPanel === activeTabKey;
        panel.classList.toggle("is-active", isAct);
        panel.hidden = !isAct;
      });
    });
  });

  // Eventi ricerca rapida unica trasversale
  if (quickInp) {
    quickInp.addEventListener("input", () => {
      if (quickInp.value.length > 30) quickInp.value = quickInp.value.slice(0, 30);
      quickQuery = quickInp.value;
      syncAllUI();
    });
    quickInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.keyCode === 13) {
        e.preventDefault();
        quickInp.blur();
        releaseModalKeyboard();
      }
    });
  }
  if (quickClr && quickInp) {
    quickClr.addEventListener("click", (e) => {
      e.preventDefault();
      quickInp.value = "";
      quickQuery = "";
      syncAllUI();
      quickInp.focus();
    });
  }

  // Eventi deselezione per ciascun tab (nel tab Articoli azzera sia Articoli che Voci di cassa)
  filterConfigs.forEach((cfg) => {
    const clearDimBtn = sheetEl.querySelector(`[data-adv-clear-dim="${cfg.key}"]`);
    clearDimBtn?.addEventListener("click", () => {
      const hasAny = cfg.draftSet.size > 0 || (cfg.key === "products" && draftAdjustments.size > 0);
      if (!hasAny) return;
      cfg.draftSet.clear();
      if (cfg.key === "products") draftAdjustments.clear();
      pruneDownstream(cfg.key);
      syncAllUI();
    });
  });

  // Eventi checkbox per tutte le dimensioni (incluse Voci di cassa nel tab Articoli)
  allDimensions.forEach((dim) => {
    sheetEl.querySelectorAll(`[data-adv-cb="${dim.key}"]`).forEach((cb) => {
      cb.addEventListener("change", () => {
        if (cb.checked) dim.draftSet.add(cb.value);
        else dim.draftSet.delete(cb.value);
        pruneDownstream(dim.key);
        syncAllUI();
      });
    });
  });

  syncAllUI();
}
