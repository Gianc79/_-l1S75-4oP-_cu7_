// Dashboard Home: punto di ingresso principale con Spesa attiva, Primi passi, Azioni rapide e Riepilogo del mese
import { ICONS } from "./data.js";
import { $, buildPriceLookup, computeListItemPricing, esc, money, moneyPlain, storeChipHtml } from "./calculations.js";
import { activeItems, allStoresSorted, getAll } from "./storage.js";
import { openArchiveTab, openCatalogTab, setPage, updateHeader } from "./ui.js";
import { currentSavedListId, isSavedListModified, openSavedListsWindow } from "./history.js";
import { computeReceiptTotals, openArchiveCurrentListModal, receiptIsoDate } from "./archive.js";
import { openProductForm } from "./products.js";

const IT_MONTHS = [
  "Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno",
  "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"
];

export async function renderHome() {
  updateHeader();

  const [storesList, cats, products, items, prices, savedLists, curSavedId, receipts] = await Promise.all([
    allStoresSorted(),
    getAll("categories"),
    getAll("products"),
    activeItems(),
    getAll("productPrices"),
    getAll("savedLists"),
    currentSavedListId(),
    getAll("archivedReceipts")
  ]);

  const pMap = Object.fromEntries(products.map((p) => [p.id, p]));
  const sMap = Object.fromEntries(storesList.map((s) => [s.id, s]));
  const priceLookup = buildPriceLookup(prices);

  const validItems = items.filter((i) => !!pMap[i.productId]);
  const totalCount = validItems.length;
  const checkedCount = validItems.filter((i) => i.checked).length;
  let expectedMinor = 0;
  let purchasedMinor = 0;
  let missingCount = 0;
  const storeCounts = new Map();

  for (const it of validItems) {
    const pricing = computeListItemPricing(it, priceLookup);
    if (pricing.priceMissing) missingCount++;
    expectedMinor += pricing.lineTotalMinor;
    if (it.checked) purchasedMinor += pricing.lineTotalMinor;
    const sk = it.storeId && sMap[it.storeId] ? it.storeId : "__none__";
    storeCounts.set(sk, (storeCounts.get(sk) || 0) + 1);
  }

  const curSavedList = curSavedId ? savedLists.find((l) => l.id === curSavedId) : null;
  const isMod = curSavedList ? isSavedListModified(curSavedList, validItems, pMap, sMap) : false;
  const activeListTitle = curSavedList
    ? `${esc(curSavedList.name)}${isMod ? ' <span class="home-mod-dot" title="Modificata rispetto alla lista salvata"></span>' : ""}`
    : (totalCount > 0 ? "Lista corrente" : "Nessuna spesa attiva");

  const pct = totalCount > 0 ? Math.round((checkedCount / totalCount) * 100) : 0;
  const storeChipsHtml = [...storeCounts.entries()].map(([sid, cnt]) => {
    if (sid === "__none__") return `<span class="home-store-item it">Senza negozio (${cnt})</span>`;
    const st = sMap[sid];
    return `<span class="home-store-item">${storeChipHtml(st, { defaultBold: true })} <span class="muted">(${cnt})</span></span>`;
  }).join('<span class="meta-sep">\u00B7</span>');

  // Riepilogo mese corrente
  const nowDt = new Date();
  const curYm = `${nowDt.getFullYear()}-${String(nowDt.getMonth() + 1).padStart(2, "0")}`;
  const monthLabel = `${IT_MONTHS[nowDt.getMonth()]} ${nowDt.getFullYear()}`;
  const monthReceipts = receipts.filter((r) => receiptIsoDate(r).startsWith(curYm));
  let monthSpentMinor = 0;
  let monthSavingsMinor = 0;
  for (const r of monthReceipts) {
    const tot = computeReceiptTotals(r);
    monthSpentMinor += tot.finalTotalMinor;
    if (tot.totalSavingsMinor > 0) monthSavingsMinor += tot.totalSavingsMinor;
  }

  // Onboarding guidato se negozi o articoli vuoti
  const needsOnboarding = storesList.length === 0 || products.length === 0;
  const step1Done = storesList.length > 0;
  const step2Done = products.length > 0;
  const step3Done = totalCount > 0;

  const onboardingHtml = needsOnboarding ? `
    <section class="card onboarding-card">
      <div class="section-head">
        <h2 class="section-title">Primi passi</h2>
        <span class="section-meta tnum">${[step1Done, step2Done, step3Done].filter(Boolean).length}/3 completati</span>
      </div>
      <div class="onboarding-steps">
        <button type="button" class="onboarding-step${step1Done ? " is-done" : ""}" id="stepStoresBtn">
          <span class="step-check">${step1Done ? ICONS.check : "1"}</span>
          <span class="step-body">
            <strong>Configura i tuoi negozi</strong>
            <span class="muted small">Crea i punti vendita e ordina i reparti del percorso</span>
          </span>
          <span class="step-arrow">${ICONS.chevronRight}</span>
        </button>
        <button type="button" class="onboarding-step${step2Done ? " is-done" : ""}" id="stepProductsBtn">
          <span class="step-check">${step2Done ? ICONS.check : "2"}</span>
          <span class="step-body">
            <strong>Inserisci i primi articoli</strong>
            <span class="muted small">Anagrafica completa, imballo e prezzi per negozio</span>
          </span>
          <span class="step-arrow">${ICONS.chevronRight}</span>
        </button>
        <button type="button" class="onboarding-step${step3Done ? " is-done" : ""}" id="stepListBtn">
          <span class="step-check">${step3Done ? ICONS.check : "3"}</span>
          <span class="step-body">
            <strong>Prepara la lista della spesa</strong>
            <span class="muted small">Aggiungi gli articoli e spuntali tra le corsie</span>
          </span>
          <span class="step-arrow">${ICONS.chevronRight}</span>
        </button>
      </div>
    </section>
  ` : "";

  const activeCardHtml = `
    <section class="card home-hero-card">
      <div class="home-hero-top">
        <div>
          <div class="home-eyebrow">Spesa attiva</div>
          <h1 class="home-hero-title">${activeListTitle}</h1>
        </div>
        ${totalCount > 0 ? `<div class="home-progress-num tnum">${checkedCount}/${totalCount}</div>` : ""}
      </div>
      ${totalCount > 0 ? `
        <div class="home-progress-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
          <div class="home-progress-fill" style="width:${pct}%"></div>
        </div>
        <div class="home-hero-totals">
          <div class="home-total-block">
            <span class="home-total-lbl">Nel carrello</span>
            <strong class="home-total-val is-green tnum">${money(purchasedMinor)}</strong>
          </div>
          <div class="home-total-divider"></div>
          <div class="home-total-block">
            <span class="home-total-lbl">Previsto totale</span>
            <strong class="home-total-val tnum">${money(expectedMinor)}</strong>
          </div>
        </div>
        ${missingCount > 0 ? `<div class="home-missing-note">${missingCount} ${missingCount === 1 ? "articolo senza prezzo" : "articoli senza prezzo"} (N/D)</div>` : ""}
        ${storeChipsHtml ? `<div class="home-stores-line">${storeChipsHtml}</div>` : ""}
        <div class="home-hero-actions">
          <button type="button" class="btn btn-primary" id="homeGoListBtn">${checkedCount > 0 ? "Riprendi spesa" : "Apri lista"}</button>
          <button type="button" class="btn btn-secondary" id="homeArchiveBtn">Archivia</button>
        </div>
      ` : `
        <p class="home-empty-desc">La tua lista è vuota. Inizia aggiungendo articoli dal catalogo oppure carica una lista salvata.</p>
        <div class="home-hero-actions">
          <button type="button" class="btn btn-primary" id="homeGoListBtn">Crea lista spesa</button>
          ${savedLists.length ? `<button type="button" class="btn btn-secondary" id="homeLoadSavedBtn">Carica salvata</button>` : ""}
        </div>
      `}
    </section>
  `;

  const quickActionsHtml = `
    <section class="home-quick-grid" aria-label="Azioni rapide">
      <button type="button" class="quick-tile" id="qaNewProd">
        <span class="quick-tile-ico is-blue">${ICONS.plusCircle}</span>
        <span class="quick-tile-label">Nuovo articolo</span>
        <span class="quick-tile-sub tnum">${products.length} in catalogo</span>
      </button>
      <button type="button" class="quick-tile" id="qaSavedLists">
        <span class="quick-tile-ico is-green">${ICONS.folder}</span>
        <span class="quick-tile-label">Liste salvate</span>
        <span class="quick-tile-sub tnum">${savedLists.length} disponibili</span>
      </button>
      <button type="button" class="quick-tile" id="qaStores">
        <span class="quick-tile-ico is-amber">${ICONS.store}</span>
        <span class="quick-tile-label">Negozi e percorsi</span>
        <span class="quick-tile-sub tnum">${storesList.length} ${storesList.length === 1 ? "negozio" : "negozi"} \u00B7 ${cats.length} reparti</span>
      </button>
      <button type="button" class="quick-tile" id="qaArchive">
        <span class="quick-tile-ico is-slate">${ICONS.receipt}</span>
        <span class="quick-tile-label">Archivio spese</span>
        <span class="quick-tile-sub tnum">${receipts.length} ${receipts.length === 1 ? "scontrino" : "scontrini"}</span>
      </button>
    </section>
  `;

  const monthCardHtml = `
    <section class="card home-month-card" id="homeMonthCard" role="button" tabindex="0" aria-label="Apri statistiche del mese">
      <div class="section-head">
        <div>
          <div class="home-eyebrow">Riepilogo del mese</div>
          <h2 class="section-title">${esc(monthLabel)}</h2>
        </div>
        <span class="home-month-link">Statistiche ${ICONS.chevronRight}</span>
      </div>
      ${monthReceipts.length > 0 ? `
        <div class="home-month-kpis">
          <div class="kpi-mini">
            <span class="kpi-mini-lbl">Speso</span>
            <strong class="kpi-mini-val tnum">${money(monthSpentMinor)}</strong>
          </div>
          <div class="kpi-mini">
            <span class="kpi-mini-lbl">Spese</span>
            <strong class="kpi-mini-val tnum">${monthReceipts.length}</strong>
          </div>
          <div class="kpi-mini">
            <span class="kpi-mini-lbl">Risparmio</span>
            <strong class="kpi-mini-val is-green tnum">${moneyPlain(monthSavingsMinor)} \u20AC</strong>
          </div>
        </div>
      ` : `
        <p class="muted small" style="margin:6px 0 0">Nessuna spesa archiviata in questo mese. Archivia le tue spese concluse per visualizzare totali, confronti e storico prezzi.</p>
      `}
    </section>
  `;

  $("#appMain").innerHTML = `<div class="home-layout">${activeCardHtml}${onboardingHtml}${quickActionsHtml}${monthCardHtml}</div>`;

  $("#homeGoListBtn")?.addEventListener("click", () => setPage("list", { clearStack: true }));
  $("#homeArchiveBtn")?.addEventListener("click", () => openArchiveCurrentListModal({ returnPage: "home" }));
  $("#homeLoadSavedBtn")?.addEventListener("click", () => openSavedListsWindow("load"));

  $("#stepStoresBtn")?.addEventListener("click", () => openCatalogTab("stores"));
  $("#stepProductsBtn")?.addEventListener("click", () => openCatalogTab("products"));
  $("#stepListBtn")?.addEventListener("click", () => setPage("list", { clearStack: true }));

  $("#qaNewProd")?.addEventListener("click", () => openProductForm(null, "home"));
  $("#qaSavedLists")?.addEventListener("click", () => openSavedListsWindow(totalCount > 0 ? "load" : "load"));
  $("#qaStores")?.addEventListener("click", () => openCatalogTab("stores"));
  $("#qaArchive")?.addEventListener("click", () => openArchiveTab("receipts"));

  const monthCard = $("#homeMonthCard");
  if (monthCard) {
    monthCard.addEventListener("click", () => openArchiveTab("stats"));
    monthCard.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openArchiveTab("stats");
      }
    });
  }
}
