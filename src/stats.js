// Cruscotto Statistiche e Query storico prezzi (schermata Stats)
import { state } from "./state.js";
import { ICONS } from "./data.js";
import { $, displayUnit, esc, filterBySearch, money, moneyPerUnit, norm, searchNorm, storeChipHtml, storeHasColors } from "./calculations.js";
import { getAll } from "./storage.js";
import { attachSearchAutocomplete, attachSearchClear, singleFilterHtml, updateHeader, wireSingleFilter } from "./ui.js";
import { computeReceiptTotals, fmtIsoDate, openReceiptDetailWindow, receiptIsoDate, resolveReceiptItem, resolveReceiptStore } from "./archive.js";

function periodBounds(period) {
  const nowDt = new Date();
  const y = nowDt.getFullYear();
  const m = nowDt.getMonth();
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (period === "month") {
    return { from: fmt(new Date(y, m, 1)), label: "Questo mese" };
  }
  if (period === "quarter") {
    return { from: fmt(new Date(y, m - 2, 1)), label: "Ultimi 3 mesi" };
  }
  if (period === "year") {
    return { from: `${y}-01-01`, label: `Anno ${y}` };
  }
  return { from: "", label: "Tutto lo storico" };
}

export async function renderStats() {
  updateHeader();
  $("#appMain").innerHTML = `<div class="hub-page" id="statsPageHost"></div>`;
  await renderStatsSection($("#statsPageHost"));
}

export async function renderStatsSection(host) {
  const [receiptsRaw, products, cats, storesList] = await Promise.all([
    getAll("archivedReceipts"),
    getAll("products"),
    getAll("categories"),
    getAll("stores")
  ]);

  if (!receiptsRaw.length) {
    host.innerHTML = `<div class="empty"><strong>Nessuna spesa archiviata.</strong><br>Archivia la tua prima spesa per consultare statistiche per negozio, reparto e storico prezzi degli articoli.</div>`;
    return;
  }

  const pMap = Object.fromEntries(products.map((p) => [p.id, p]));
  const cMap = Object.fromEntries(cats.map((c) => [c.id, c]));
  const sMap = Object.fromEntries(storesList.map((s) => [s.id, s]));

  const sf = state.statsFilters;
  const period = ["month", "quarter", "year", "all"].includes(sf.period) ? sf.period : "month";
  sf.period = period;

  const receiptStoreKey = (r) => {
    const rs = resolveReceiptStore(r, sMap);
    if (rs.isNone) return "__none__";
    return rs.isLive ? `live:${rs.storeId}` : `snap:${norm(rs.name)}`;
  };

  // Opzioni filtro negozio presenti in archivio
  const storeEntriesMap = new Map();
  for (const r of receiptsRaw) {
    const rs = resolveReceiptStore(r, sMap);
    const k = receiptStoreKey(r);
    if (!storeEntriesMap.has(k)) {
      storeEntriesMap.set(k, { key: k, ...rs });
    }
  }
  const storeEntries = [...storeEntriesMap.values()].sort((a, b) => {
    if (a.isNone && !b.isNone) return 1;
    if (!a.isNone && b.isNone) return -1;
    return a.name.localeCompare(b.name, "it", { sensitivity: "base" });
  });
  if (sf.storeKey !== "all" && !storeEntriesMap.has(sf.storeKey)) sf.storeKey = "all";

  const storeFilterOptions = storeEntries.map((info) => ({
    id: info.key,
    label: info.name,
    html: info.isNone ? '<span class="it">Senza negozio</span>' : (storeHasColors(info) ? storeChipHtml(info) : "")
  }));

  const { from } = periodBounds(period);
  const filteredReceipts = receiptsRaw.filter((r) => {
    if (from && receiptIsoDate(r) < from) return false;
    if (sf.storeKey !== "all" && receiptStoreKey(r) !== sf.storeKey) return false;
    return true;
  });

  // KPI & Aggregazioni
  let totalSpentMinor = 0;
  let totalSavingsMinor = 0;
  let totalListBaselineMinor = 0;
  let totalItemsCount = 0;
  const byStore = new Map();
  const byCategory = new Map();

  for (const r of filteredReceipts) {
    const tot = computeReceiptTotals(r);
    totalSpentMinor += tot.finalTotalMinor;
    if (tot.totalSavingsMinor > 0) totalSavingsMinor += tot.totalSavingsMinor;
    totalListBaselineMinor += tot.listTotalMinor;
    totalItemsCount += tot.itemsCount;

    const rs = resolveReceiptStore(r, sMap);
    const sk = receiptStoreKey(r);
    if (!byStore.has(sk)) {
      byStore.set(sk, { key: sk, store: rs, spentMinor: 0, count: 0 });
    }
    const stAcc = byStore.get(sk);
    stAcc.spentMinor += tot.finalTotalMinor;
    stAcc.count += 1;

    for (const rawIt of (r.items || [])) {
      const res = resolveReceiptItem(rawIt, pMap, cMap);
      const ck = res.resolvedCategoryId || `__snap:${norm(res.resolvedCategoryName)}`;
      if (!byCategory.has(ck)) {
        byCategory.set(ck, { name: res.resolvedCategoryName, isNone: res.categoryIsNone, spentMinor: 0, qtyCount: 0 });
      }
      const catAcc = byCategory.get(ck);
      catAcc.spentMinor += Number(rawIt.lineTotalMinor) || 0;
      catAcc.qtyCount += 1;
    }
  }

  const avgReceiptMinor = filteredReceipts.length ? Math.round(totalSpentMinor / filteredReceipts.length) : 0;
  const savingsPct = totalListBaselineMinor > 0 ? Math.round((totalSavingsMinor / totalListBaselineMinor) * 1000) / 10 : 0;

  const storeBreakdown = [...byStore.values()].sort((a, b) => b.spentMinor - a.spentMinor);
  const maxStoreSpent = storeBreakdown[0]?.spentMinor || 1;
  const catBreakdown = [...byCategory.values()].sort((a, b) => b.spentMinor - a.spentMinor);
  const totalCatSpent = catBreakdown.reduce((sum, c) => sum + c.spentMinor, 0) || 1;

  // Indice articoli acquistati su tutto lo storico per la Query Storico Prezzi
  const archivedProductMap = new Map();
  const sortedAllReceipts = [...receiptsRaw].sort((a, b) => receiptIsoDate(b).localeCompare(receiptIsoDate(a)));
  for (const r of sortedAllReceipts) {
    const rs = resolveReceiptStore(r, sMap);
    const rDate = receiptIsoDate(r);
    for (const rawIt of (r.items || [])) {
      const res = resolveReceiptItem(rawIt, pMap, cMap);
      const pk = rawIt.productId || `snap:${norm(res.resolvedTitle)}|${norm(res.resolvedBrand)}`;
      if (!archivedProductMap.has(pk)) {
        archivedProductMap.set(pk, {
          key: pk,
          itemName: res.resolvedItemName || res.resolvedTitle,
          title: res.resolvedTitle,
          titleHtml: res.resolvedTitleHtml,
          brand: res.resolvedBrand,
          categoryName: res.resolvedCategoryName,
          unit: displayUnit(rawIt.unitSnapshot || "pz", rawIt.packagingSnapshot || "confezione"),
          entries: []
        });
      }
      archivedProductMap.get(pk).entries.push({
        receiptId: r.id,
        date: rDate,
        receiptNote: r.note || "",
        store: rs,
        quantity: rawIt.quantity,
        unitSnapshot: rawIt.unitSnapshot,
        packagingSnapshot: rawIt.packagingSnapshot,
        listUnitPriceMinor: rawIt.listUnitPriceMinor,
        effectiveUnitPriceMinor: rawIt.effectiveUnitPriceMinor,
        isPromo: !!rawIt.isPromo,
        priceMissing: !!rawIt.priceMissing
      });
    }
  }
  const archivedProductsList = [...archivedProductMap.values()]
    .sort((a, b) => b.entries.length - a.entries.length || a.title.localeCompare(b.title, "it", { sensitivity: "base" }));

  if (sf.queryProductId && !archivedProductMap.has(sf.queryProductId)) {
    sf.queryProductId = "";
  }

  host.innerHTML = `
    <div class="stats-layout">
      <div class="stats-filters-bar">
        <div class="chip-scroll" role="tablist" aria-label="Periodo statistiche">
          <button type="button" class="filter-chip${period === "month" ? " active" : ""}" data-stats-period="month">Questo mese</button>
          <button type="button" class="filter-chip${period === "quarter" ? " active" : ""}" data-stats-period="quarter">3 mesi</button>
          <button type="button" class="filter-chip${period === "year" ? " active" : ""}" data-stats-period="year">Quest'anno</button>
          <button type="button" class="filter-chip${period === "all" ? " active" : ""}" data-stats-period="all">Tutto</button>
        </div>
        <div class="stats-store-filter">
          ${singleFilterHtml({ id: "statsStoreFilter", allLabel: "Tutti i negozi", options: storeFilterOptions, selectedValue: sf.storeKey, searchUppercase: true })}
        </div>
      </div>

      ${filteredReceipts.length ? `
        <div class="stats-kpi-grid">
          <div class="card kpi-card">
            <span class="kpi-label">Totale speso</span>
            <strong class="kpi-value tnum">${money(totalSpentMinor)}</strong>
            <span class="kpi-sub tnum">Media ${money(avgReceiptMinor)}/spesa</span>
          </div>
          <div class="card kpi-card">
            <span class="kpi-label">Spese</span>
            <strong class="kpi-value tnum">${filteredReceipts.length}</strong>
            <span class="kpi-sub tnum">${totalItemsCount} articoli</span>
          </div>
          <div class="card kpi-card">
            <span class="kpi-label">Risparmio</span>
            <strong class="kpi-value is-green tnum">${money(totalSavingsMinor)}</strong>
            <span class="kpi-sub tnum">${savingsPct > 0 ? `-${savingsPct.toLocaleString("it-IT")}% sul listino` : "Promo e buoni"}</span>
          </div>
        </div>

        <section class="card stats-section">
          <div class="section-head">
            <h2 class="section-title">Spesa per negozio</h2>
            <span class="section-meta tnum">${storeBreakdown.length} ${storeBreakdown.length === 1 ? "negozio" : "negozi"}</span>
          </div>
          <div class="bar-list">
            ${storeBreakdown.map((row) => {
              const wPct = Math.max(4, Math.round((row.spentMinor / maxStoreSpent) * 100));
              const sharePct = totalSpentMinor > 0 ? Math.round((row.spentMinor / totalSpentMinor) * 100) : 0;
              const barColor = row.store.bgColor || "#174f86";
              return `<div class="bar-row">
                <div class="bar-row-head">
                  <span class="bar-row-name">${row.store.isNone ? '<span class="it">Senza negozio</span>' : storeChipHtml(row.store, { defaultBold: true })}</span>
                  <span class="bar-row-val tnum"><strong>${money(row.spentMinor)}</strong> <span class="muted small">(${sharePct}% \u00B7 ${row.count})</span></span>
                </div>
                <div class="bar-track"><div class="bar-fill" style="width:${wPct}%;background-color:${esc(barColor)}"></div></div>
              </div>`;
            }).join("")}
          </div>
        </section>

        <section class="card stats-section">
          <div class="section-head">
            <h2 class="section-title">Spesa per reparto</h2>
            <span class="section-meta tnum">Top ${Math.min(8, catBreakdown.length)} di ${catBreakdown.length}</span>
          </div>
          <div class="bar-list">
            ${catBreakdown.slice(0, 8).map((row) => {
              const sharePct = Math.round((row.spentMinor / totalCatSpent) * 100);
              const wPct = Math.max(4, Math.round((row.spentMinor / (catBreakdown[0]?.spentMinor || 1)) * 100));
              return `<div class="bar-row">
                <div class="bar-row-head">
                  <span class="bar-row-name${row.isNone ? " it" : ""}">${esc(row.name)}</span>
                  <span class="bar-row-val tnum"><strong>${money(row.spentMinor)}</strong> <span class="muted small">(${sharePct}%)</span></span>
                </div>
                <div class="bar-track"><div class="bar-fill is-emerald" style="width:${wPct}%"></div></div>
              </div>`;
            }).join("")}
          </div>
        </section>
      ` : `
        <div class="empty">Nessuna spesa archiviata nel periodo selezionato. Prova ad ampliare il periodo o cambiare negozio.</div>
      `}

      <section class="card stats-section">
        <div class="section-head">
          <h2 class="section-title">Query storico prezzi articolo</h2>
          <span class="section-meta tnum">${archivedProductsList.length} tracciati</span>
        </div>
        <p class="muted small" style="margin:0 0 10px">Cerca un articolo acquistato in passato per confrontarne l'andamento prezzi tra i negozi.</p>
        <div class="search-wrap" style="margin-bottom:10px">
          <input type="search" id="statsProdQuerySearch" class="search-input" placeholder="Cerca articolo o marca nello storico\u2026" autocomplete="off" value="${esc(sf.queryProductSearch || "")}">
        </div>
        <div id="statsProdQueryResults"></div>
        <div id="statsProdHistoryDetail"></div>
      </section>
    </div>
  `;

  host.querySelectorAll("[data-stats-period]").forEach((btn) => {
    btn.addEventListener("click", () => {
      sf.period = btn.dataset.statsPeriod;
      renderStatsSection(host);
    });
  });

  wireSingleFilter("statsStoreFilter", {
    searchUppercase: true,
    onSelect: (val) => {
      sf.storeKey = val || "all";
      renderStatsSection(host);
    }
  });

  const qInp = $("#statsProdQuerySearch");
  const qResEl = $("#statsProdQueryResults");
  const qDetEl = $("#statsProdHistoryDetail");

  const renderSelectedProductHistory = () => {
    const selected = sf.queryProductId ? archivedProductMap.get(sf.queryProductId) : null;
    if (!selected) {
      qDetEl.innerHTML = "";
      return;
    }
    const priced = selected.entries.filter((e) => !e.priceMissing && e.effectiveUnitPriceMinor !== null);
    let minEntry = null, maxEntry = null, avgMinor = 0;
    if (priced.length) {
      let sum = 0;
      for (const e of priced) {
        sum += e.effectiveUnitPriceMinor;
        if (!minEntry || e.effectiveUnitPriceMinor < minEntry.effectiveUnitPriceMinor) minEntry = e;
        if (!maxEntry || e.effectiveUnitPriceMinor > maxEntry.effectiveUnitPriceMinor) maxEntry = e;
      }
      avgMinor = Math.round(sum / priced.length);
    }
    qDetEl.innerHTML = `
      <div class="price-history-card">
        <div class="price-history-head">
          <div>
            <div class="price-history-title">${selected.titleHtml}</div>
            <div class="muted small">${[selected.brand, selected.categoryName].filter(Boolean).map(esc).join(" \u00B7 ")}</div>
          </div>
          <button type="button" class="btn-link" id="clearStatsProdBtn">Cambia</button>
        </div>
        ${priced.length ? `
          <div class="price-history-kpis">
            <div class="ph-kpi"><span class="ph-lbl">Minimo</span><strong class="is-green tnum">${moneyPerUnit(minEntry.effectiveUnitPriceMinor, selected.unit)}</strong><span class="ph-sub">${esc(minEntry.store.name)}</span></div>
            <div class="ph-kpi"><span class="ph-lbl">Medio</span><strong class="tnum">${moneyPerUnit(avgMinor, selected.unit)}</strong><span class="ph-sub">${priced.length} ${priced.length === 1 ? "acquisto" : "acquisti"}</span></div>
            <div class="ph-kpi"><span class="ph-lbl">Massimo</span><strong class="tnum">${moneyPerUnit(maxEntry.effectiveUnitPriceMinor, selected.unit)}</strong><span class="ph-sub">${esc(maxEntry.store.name)}</span></div>
          </div>
        ` : `<div class="muted small">Nessun prezzo unitario registrato per questo articolo.</div>`}
        <div class="price-history-list">
          ${selected.entries.map((e) => {
            const pText = e.priceMissing
              ? '<span class="muted">N/D</span>'
              : `<strong class="tnum${e.isPromo ? " is-promo-txt" : ""}">${moneyPerUnit(e.effectiveUnitPriceMinor, selected.unit)}</strong>${e.isPromo && e.listUnitPriceMinor ? ` <span class="old-price-strike tnum">${moneyPerUnit(e.listUnitPriceMinor, selected.unit)}</span>` : ""}`;
            return `<button type="button" class="ph-entry" data-open-rec="${esc(e.receiptId)}">
              <div class="ph-entry-left">
                <span class="ph-date tnum">${fmtIsoDate(e.date)}</span>
                <span class="ph-store">${e.store.isNone ? '<span class="it">Senza negozio</span>' : storeChipHtml(e.store, { defaultBold: true })}</span>
              </div>
              <div class="ph-entry-right">${pText} ${ICONS.chevronRight}</div>
            </button>`;
          }).join("")}
        </div>
      </div>
    `;
    $("#clearStatsProdBtn")?.addEventListener("click", () => {
      sf.queryProductId = "";
      renderQueryList();
      renderSelectedProductHistory();
    });
    qDetEl.querySelectorAll("[data-open-rec]").forEach((btn) => {
      btn.addEventListener("click", () => openReceiptDetailWindow(btn.dataset.openRec));
    });
  };

  const renderQueryList = () => {
    if (sf.queryProductId) {
      qResEl.innerHTML = "";
      return;
    }
    const q = searchNorm(qInp.value || "");
    const list = q
      ? filterBySearch(archivedProductsList, q, (x) => `${x.title} ${x.brand}`)
      : archivedProductsList.slice(0, 6);
    if (!list.length) {
      qResEl.innerHTML = `<div class="muted small" style="padding:8px 0">Nessun articolo trovato nello storico.</div>`;
      return;
    }
    qResEl.innerHTML = `<div class="ph-suggest-list">${list.slice(0, 12).map((item) => `
      <button type="button" class="ph-suggest-row" data-pick-hist-prod="${esc(item.key)}">
        <div class="ph-suggest-main">
          <div class="ph-suggest-title">${item.titleHtml}</div>
          <div class="muted small">${[item.brand, `${item.entries.length} ${item.entries.length === 1 ? "acquisto" : "acquisti"}`].filter(Boolean).map(esc).join(" \u00B7 ")}</div>
        </div>
        <span class="step-arrow">${ICONS.chevronRight}</span>
      </button>
    `).join("")}</div>`;

    qResEl.querySelectorAll("[data-pick-hist-prod]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sf.queryProductId = btn.dataset.pickHistProd;
        renderQueryList();
        renderSelectedProductHistory();
      });
    });
  };

  const getStatsSearchCandidates = () => {
    const seen = new Map();
    const add = (val) => {
      const t = String(val || "").trim();
      if (!t) return;
      const k = searchNorm(t);
      if (k && !seen.has(k)) seen.set(k, t);
    };
    for (const item of archivedProductsList) {
      add(item.itemName || item.title);
      if (item.brand) add(item.brand.toLocaleUpperCase("it"));
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b, "it", { sensitivity: "base" }));
  };

  let statsAc = { hide() {} };
  attachSearchClear(qInp, () => {
    sf.queryProductSearch = "";
    sf.queryProductId = "";
    statsAc.hide();
    renderQueryList();
    renderSelectedProductHistory();
  });
  qInp.addEventListener("input", () => {
    sf.queryProductSearch = qInp.value;
    if (sf.queryProductId) sf.queryProductId = "";
    renderQueryList();
    renderSelectedProductHistory();
  });
  statsAc = attachSearchAutocomplete(qInp, {
    getCandidates: getStatsSearchCandidates,
    onApply: (val) => {
      sf.queryProductSearch = val;
      if (sf.queryProductId) sf.queryProductId = "";
      renderQueryList();
      renderSelectedProductHistory();
    }
  });

  renderQueryList();
  renderSelectedProductHistory();
}
