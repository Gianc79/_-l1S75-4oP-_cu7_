// Cruscotto Statistiche v. 1.99 — Andamento, Ripartizione Supermercati/Reparti e Storico Prezzi
import { state } from "./state.js";
import { ICONS, SVG_FILTER_CLEAR } from "./data.js";
import {
  $,
  displayUnit,
  esc,
  filterBySearch,
  fitSingleLineTitles,
  money,
  moneyGrouped,
  moneyPerUnit,
  norm,
  searchNorm,
  storeChipHtml,
  storeHasColors
} from "./calculations.js";
import { getAll } from "./storage.js";
import {
  attachSearchAutocomplete,
  attachSearchClear,
  closeModal,
  modal,
  updateHeader
} from "./ui.js";
import {
  computeReceiptTotals,
  fmtIsoDate,
  fmtShortIsoDate,
  openDateFilterSheet,
  openReceiptDetailWindow,
  receiptIsoDate,
  resolveReceiptItem,
  resolveReceiptStore,
  todayIsoDate
} from "./archive.js";

const MONTH_DAYS = 365 / 12;

const IT_MONTHS_SHORT = [
  "Gen", "Feb", "Mar", "Apr", "Mag", "Giu",
  "Lug", "Ago", "Set", "Ott", "Nov", "Dic"
];

const IT_MONTHS_FULL = [
  "Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno",
  "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"
];

const DEPT_PALETTE = [
  "#174f86",
  "#157357",
  "#d97706",
  "#0284c7",
  "#7c3aed",
  "#be123c",
  "#0f766e",
  "#4f46e5"
];

function parseIsoParts(iso) {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d };
}

function isoToUtcDay(iso) {
  const p = parseIsoParts(iso);
  if (!p) return NaN;
  return Date.UTC(p.y, p.m - 1, p.d) / 86400000;
}

function diffDaysInclusive(startIso, endIso) {
  const a = isoToUtcDay(startIso);
  const b = isoToUtcDay(endIso);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 1;
  return Math.max(1, Math.round(b - a) + 1);
}

function shiftIsoDays(iso, deltaDays) {
  const p = parseIsoParts(iso) || parseIsoParts(todayIsoDate());
  const dt = new Date(p.y, p.m - 1, p.d + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

function lastDayOfMonthIso(ym) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ""));
  if (!m) return todayIsoDate();
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const lastD = new Date(y, mo, 0).getDate();
  return `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(lastD).padStart(2, "0")}`;
}

function fmtYmLabel(ym, full = false) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ""));
  if (!m) return String(ym || "");
  const y = m[1];
  const idx = Number(m[2]) - 1;
  if (full) return `${IT_MONTHS_FULL[idx] || m[2]} ${y}`;
  return `${IT_MONTHS_SHORT[idx] || m[2]} ${y.slice(-2)}`;
}

function enumerateMonths(startYm, endYm) {
  const a = /^(\d{4})-(\d{2})$/.exec(startYm || "");
  const b = /^(\d{4})-(\d{2})$/.exec(endYm || "");
  if (!a || !b) return [];
  let y = Number(a[1]);
  let m = Number(a[2]);
  const endY = Number(b[1]);
  const endM = Number(b[2]);
  const out = [];
  let guard = 0;
  while ((y < endY || (y === endY && m <= endM)) && guard < 120) {
    out.push(`${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
    guard++;
  }
  return out;
}

function fmtPct(val, decimals = 1) {
  if (!Number.isFinite(val)) return "0%";
  const rounded = Math.round(val * Math.pow(10, decimals)) / Math.pow(10, decimals);
  return `${rounded.toLocaleString("it-IT", { minimumFractionDigits: decimals > 0 && rounded % 1 !== 0 ? decimals : 0, maximumFractionDigits: decimals })}%`;
}

function fmtCompactEuro(minor) {
  const eur = (minor || 0) / 100;
  if (Math.abs(eur) >= 1000) {
    return `${(eur / 1000).toLocaleString("it-IT", { maximumFractionDigits: 1 })}k €`;
  }
  if (Math.abs(eur) >= 100 || eur === Math.round(eur)) {
    return `${Math.round(eur).toLocaleString("it-IT")} €`;
  }
  return `${eur.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

function isDateFilterActive(df) {
  if (!df) return false;
  if (df.mode === "month") return /^\d{4}-\d{2}$/.test(df.month);
  if (df.mode === "day") return /^\d{4}-\d{2}-\d{2}$/.test(df.day);
  if (df.mode === "range") return /^\d{4}-\d{2}-\d{2}$/.test(df.from) || /^\d{4}-\d{2}-\d{2}$/.test(df.to);
  return false;
}

function getDateFilterLabel(df) {
  if (!df || !isDateFilterActive(df)) return "Tutto lo storico";
  if (df.mode === "month" && /^\d{4}-\d{2}$/.test(df.month)) {
    const [y, m] = df.month.split("-");
    return `${IT_MONTHS_SHORT[Number(m) - 1] || m} ${y}`;
  }
  if (df.mode === "day" && /^\d{4}-\d{2}-\d{2}$/.test(df.day)) return fmtIsoDate(df.day);
  if (df.mode === "range") {
    const todayIso = todayIsoDate();
    if (df.from && df.to) {
      if (df.to === todayIso) {
        if (df.from === shiftIsoDays(todayIso, -29)) return "Ultimi 30 gg";
        if (df.from === shiftIsoDays(todayIso, -89)) return "Ultimi 90 gg";
        if (df.from === `${todayIso.slice(0, 4)}-01-01`) return `Anno ${todayIso.slice(0, 4)}`;
      }
      return `${fmtShortIsoDate(df.from)}\u2013${fmtShortIsoDate(df.to)}`;
    }
    if (df.from) return `Dal ${fmtShortIsoDate(df.from)}`;
    if (df.to) return `Al ${fmtShortIsoDate(df.to)}`;
  }
  return "Tutto lo storico";
}

function matchesDateFilter(iso, df) {
  if (!isDateFilterActive(df)) return true;
  if (!iso) return false;
  if (df.mode === "month") return iso.startsWith(df.month);
  if (df.mode === "day") return iso === df.day;
  if (df.mode === "range") {
    const hasFrom = /^\d{4}-\d{2}-\d{2}$/.test(df.from);
    const hasTo = /^\d{4}-\d{2}-\d{2}$/.test(df.to);
    if (hasFrom && hasTo) {
      const [lo, hi] = df.from <= df.to ? [df.from, df.to] : [df.to, df.from];
      return iso >= lo && iso <= hi;
    }
    if (hasFrom) return iso >= df.from;
    if (hasTo) return iso <= df.to;
  }
  return true;
}

function computeSpanBounds(scopedReceipts, df, todayIso) {
  let minIso = "";
  let maxIso = "";
  for (const r of scopedReceipts) {
    if (!r.iso) continue;
    if (!minIso || r.iso < minIso) minIso = r.iso;
    if (!maxIso || r.iso > maxIso) maxIso = r.iso;
  }
  if (!minIso) return { startIso: todayIso, endIso: todayIso, days: 1, includesToday: true };

  if (!isDateFilterActive(df)) {
    const endIso = maxIso > todayIso ? maxIso : todayIso;
    return { startIso: minIso, endIso, days: diffDaysInclusive(minIso, endIso), includesToday: true };
  }
  if (df.mode === "day" && /^\d{4}-\d{2}-\d{2}$/.test(df.day)) {
    return { startIso: df.day, endIso: df.day, days: 1, includesToday: df.day === todayIso };
  }
  if (df.mode === "month" && /^\d{4}-\d{2}$/.test(df.month)) {
    const mStart = `${df.month}-01`;
    const mEnd = lastDayOfMonthIso(df.month);
    const includesToday = todayIso >= mStart && todayIso <= mEnd;
    const endIso = includesToday ? todayIso : mEnd;
    return { startIso: mStart, endIso, days: diffDaysInclusive(mStart, endIso), includesToday };
  }
  if (df.mode === "range") {
    const hasFrom = /^\d{4}-\d{2}-\d{2}$/.test(df.from);
    const hasTo = /^\d{4}-\d{2}-\d{2}$/.test(df.to);
    let lo = hasFrom ? df.from : minIso;
    let hi = hasTo ? df.to : (maxIso > todayIso ? maxIso : todayIso);
    if (hasFrom && hasTo && lo > hi) [lo, hi] = [hi, lo];
    const includesToday = todayIso >= lo && todayIso <= hi;
    const effectiveEnd = (hi > todayIso && lo <= todayIso) ? todayIso : hi;
    return { startIso: lo, endIso: effectiveEnd, days: diffDaysInclusive(lo, effectiveEnd), includesToday };
  }
  const endIso = maxIso > todayIso ? maxIso : todayIso;
  return { startIso: minIso, endIso, days: diffDaysInclusive(minIso, endIso), includesToday: true };
}

function buildMonthlyBarChartSvg(months, avgMonthlyMinor, selectedYm) {
  const count = months.length;
  const padL = 44;
  const padR = 14;
  const padT = 22;
  const padB = 34;
  const slotW = count <= 4 ? 64 : (count <= 6 ? 50 : 44);
  const innerW = Math.max(240, count * slotW);
  const svgW = padL + innerW + padR;
  const svgH = 196;
  const plotH = svgH - padT - padB;

  const maxData = months.reduce((mx, m) => Math.max(mx, m.spentMinor), 0);
  const peak = Math.max(maxData, avgMonthlyMinor || 0, 100);
  const yMax = Math.ceil((peak * 1.12) / 100) * 100;

  const yFor = (minor) => padT + plotH - (Math.max(0, minor) / yMax) * plotH;
  const yTicks = [0, 0.5, 1].map((f) => ({
    val: Math.round(yMax * f),
    y: yFor(yMax * f)
  }));

  const gridHtml = yTicks.map((t) => `
    <line x1="${padL}" y1="${t.y.toFixed(1)}" x2="${svgW - padR}" y2="${t.y.toFixed(1)}" class="stats-svg-grid"/>
    <text x="${padL - 6}" y="${(t.y + 3.5).toFixed(1)}" text-anchor="end" class="stats-svg-axis tnum">${esc(fmtCompactEuro(t.val))}</text>
  `).join("");

  const avgY = avgMonthlyMinor > 0 ? yFor(avgMonthlyMinor) : null;
  const avgLineHtml = avgY !== null ? `
    <line x1="${padL}" y1="${avgY.toFixed(1)}" x2="${svgW - padR}" y2="${avgY.toFixed(1)}" class="stats-svg-avg-line"/>
    <rect x="${svgW - padR - 42}" y="${(avgY - 15).toFixed(1)}" width="42" height="14" rx="4" class="stats-svg-avg-pill"/>
    <text x="${svgW - padR - 21}" y="${(avgY - 5).toFixed(1)}" text-anchor="middle" class="stats-svg-avg-lbl">Media</text>
  ` : "";

  const barW = Math.min(28, Math.max(18, slotW - 18));
  const barsHtml = months.map((m, idx) => {
    const cx = padL + idx * slotW + slotW / 2;
    const x = cx - barW / 2;
    const rawH = (m.spentMinor / yMax) * plotH;
    const h = m.spentMinor > 0 ? Math.max(4, rawH) : 2;
    const y = padT + plotH - h;
    const isSel = m.ym === selectedYm;
    const isZero = m.spentMinor === 0;
    const shortM = IT_MONTHS_SHORT[Number(m.ym.slice(5, 7)) - 1] || m.ym.slice(5, 7);
    const yr = m.ym.slice(2, 4);
    const showYear = idx === 0 || m.ym.slice(5, 7) === "01" || idx === count - 1;
    const valLbl = m.spentMinor > 0 ? fmtCompactEuro(m.spentMinor) : "";
    return `
      <g class="stats-bar-group${isSel ? " is-selected" : ""}${isZero ? " is-zero" : ""}" data-select-month="${esc(m.ym)}" role="button" tabindex="0" aria-label="${esc(fmtYmLabel(m.ym, true))}: ${esc(money(m.spentMinor))}">
        <rect x="${(cx - slotW / 2).toFixed(1)}" y="${padT}" width="${slotW}" height="${plotH + padB}" fill="transparent"/>
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW}" height="${h.toFixed(1)}" rx="5" class="stats-svg-bar"/>
        ${(isSel || count <= 7) && valLbl ? `<text x="${cx.toFixed(1)}" y="${Math.max(12, y - 5).toFixed(1)}" text-anchor="middle" class="stats-svg-bar-val tnum">${esc(valLbl)}</text>` : ""}
        <text x="${cx.toFixed(1)}" y="${(padT + plotH + 15).toFixed(1)}" text-anchor="middle" class="stats-svg-xlabel">${esc(shortM)}</text>
        ${showYear ? `<text x="${cx.toFixed(1)}" y="${(padT + plotH + 27).toFixed(1)}" text-anchor="middle" class="stats-svg-xyear tnum">'${esc(yr)}</text>` : ""}
      </g>
    `;
  }).join("");

  return `
    <div class="stats-chart-scroll" id="statsMonthlyChartScroll">
      <svg class="stats-chart-svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}" role="img" aria-label="Grafico consuntivo mensile">
        ${gridHtml}
        ${barsHtml}
        ${avgLineHtml}
      </svg>
    </div>
  `;
}

function buildPriceLineChartSvg(pricedAsc, avgMinor, unit, selectedIdx) {
  const count = pricedAsc.length;
  const padL = 48;
  const padR = 18;
  const padT = 18;
  const padB = 34;
  const slotW = count <= 1 ? 180 : (count <= 5 ? 62 : 52);
  const innerW = Math.max(230, (Math.max(1, count - 1)) * slotW);
  const svgW = padL + innerW + padR;
  const svgH = 186;
  const plotH = svgH - padT - padB;

  let minP = Infinity;
  let maxP = -Infinity;
  for (const e of pricedAsc) {
    if (e.effectiveUnitPriceMinor < minP) minP = e.effectiveUnitPriceMinor;
    if (e.effectiveUnitPriceMinor > maxP) maxP = e.effectiveUnitPriceMinor;
  }
  if (!Number.isFinite(minP)) { minP = 0; maxP = 100; }
  const spread = maxP - minP;
  const padVal = spread > 0 ? Math.max(10, Math.round(spread * 0.22)) : Math.max(20, Math.round(maxP * 0.2) || 50);
  const yMin = Math.max(0, minP - padVal);
  const yMax = maxP + padVal;
  const yRange = Math.max(1, yMax - yMin);

  const xFor = (idx) => (count === 1 ? padL + innerW / 2 : padL + (idx / (count - 1)) * innerW);
  const yFor = (minor) => padT + plotH - ((minor - yMin) / yRange) * plotH;

  const yTicks = [0, 0.5, 1].map((f) => {
    const val = Math.round(yMin + yRange * f);
    return { val, y: yFor(val) };
  });

  const gridHtml = yTicks.map((t) => `
    <line x1="${padL}" y1="${t.y.toFixed(1)}" x2="${svgW - padR}" y2="${t.y.toFixed(1)}" class="stats-svg-grid"/>
    <text x="${padL - 6}" y="${(t.y + 3.5).toFixed(1)}" text-anchor="end" class="stats-svg-axis tnum">${esc(((t.val || 0) / 100).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }))} €</text>
  `).join("");

  const pts = pricedAsc.map((e, i) => ({
    x: xFor(i),
    y: yFor(e.effectiveUnitPriceMinor),
    e,
    i
  }));

  const linePath = pts.length > 1
    ? pts.map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")
    : "";
  const areaPath = pts.length > 1
    ? `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${pts[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`
    : "";

  const avgY = yFor(avgMinor);
  const avgHtml = count > 1 ? `
    <line x1="${padL}" y1="${avgY.toFixed(1)}" x2="${svgW - padR}" y2="${avgY.toFixed(1)}" class="stats-svg-avg-line"/>
  ` : "";

  const labelStep = count <= 6 ? 1 : (count <= 12 ? 2 : 3);
  const dotsHtml = pts.map((p) => {
    const isSel = p.i === selectedIdx;
    const fill = p.e.store.bgColor || "#174f86";
    const showX = p.i === 0 || p.i === count - 1 || p.i % labelStep === 0 || isSel;
    const dtShort = p.e.date ? `${p.e.date.slice(8, 10)}/${p.e.date.slice(5, 7)}` : "";
    return `
      <g class="stats-pt-group${isSel ? " is-selected" : ""}" data-select-price-pt="${p.i}" role="button" tabindex="0" aria-label="${esc(fmtIsoDate(p.e.date))} ${esc(p.e.store.name)} ${esc(moneyPerUnit(p.e.effectiveUnitPriceMinor, unit))}">
        <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="16" fill="transparent"/>
        ${isSel ? `<line x1="${p.x.toFixed(1)}" y1="${padT}" x2="${p.x.toFixed(1)}" y2="${(padT + plotH).toFixed(1)}" class="stats-svg-guide"/>` : ""}
        ${p.e.isPromo ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${isSel ? 9.5 : 7.5}" fill="none" stroke="#157357" stroke-width="2"/>` : ""}
        <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${isSel ? 6 : 4.5}" fill="${esc(fill)}" stroke="#ffffff" stroke-width="2"/>
        ${showX ? `<text x="${p.x.toFixed(1)}" y="${(padT + plotH + 17).toFixed(1)}" text-anchor="middle" class="stats-svg-xlabel tnum">${esc(dtShort)}</text>` : ""}
      </g>
    `;
  }).join("");

  return `
    <div class="stats-chart-scroll" id="statsPriceChartScroll">
      <svg class="stats-chart-svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}" role="img" aria-label="Grafico andamento prezzi articolo">
        <defs>
          <linearGradient id="statsPriceAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#174f86" stop-opacity="0.16"/>
            <stop offset="100%" stop-color="#174f86" stop-opacity="0.01"/>
          </linearGradient>
        </defs>
        ${gridHtml}
        ${avgHtml}
        ${areaPath ? `<path d="${areaPath}" fill="url(#statsPriceAreaGrad)"/>` : ""}
        ${linePath ? `<path d="${linePath}" fill="none" stroke="#174f86" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
        ${dotsHtml}
      </svg>
    </div>
  `;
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
    host.innerHTML = `<div class="empty"><strong>Nessuna spesa archiviata.</strong><br>Archivia la tua prima spesa per consultare statistiche, medie e andamento prezzi.</div>`;
    return;
  }

  const pMap = Object.fromEntries(products.map((p) => [p.id, p]));
  const cMap = Object.fromEntries(cats.map((c) => [c.id, c]));
  const sMap = Object.fromEntries(storesList.map((s) => [s.id, s]));

  // Normalizzazione stato filtri Stats v. 1.99
  const sf = state.statsFilters;
  if (!["overview", "breakdown", "prices"].includes(sf.tab)) sf.tab = "overview";
  if (!sf.dateFilter || typeof sf.dateFilter !== "object") {
    sf.dateFilter = { mode: "all", month: "", from: "", to: "", day: "" };
  }
  if (!Array.isArray(sf.storeKeys)) sf.storeKeys = [];
  if (!Array.isArray(sf.categoryKeys)) sf.categoryKeys = [];
  if (typeof sf.receiptName !== "string") sf.receiptName = "";
  if (!["chart", "list"].includes(sf.monthlyView)) sf.monthlyView = "chart";
  if (!["spent", "count", "items"].includes(sf.storeSortMetric)) sf.storeSortMetric = "spent";

  const df = sf.dateFilter;
  const todayIso = todayIsoDate();

  // Pre-risoluzione di tutti gli scontrini archiviati
  const storeEntriesMap = new Map();
  const catEntriesMap = new Map();
  const receiptNameFreq = new Map();

  const resolvedReceipts = receiptsRaw.map((r) => {
    const iso = receiptIsoDate(r);
    const rs = resolveReceiptStore(r, sMap);
    const storeKey = rs.isNone ? "__none__" : (rs.isLive ? `live:${rs.storeId}` : `snap:${norm(rs.name)}`);
    if (!storeEntriesMap.has(storeKey)) {
      storeEntriesMap.set(storeKey, { key: storeKey, ...rs });
    }
    const tot = computeReceiptTotals(r);
    const recName = String(r.note || r.sourceListName || "").trim();
    if (recName) {
      const nk = searchNorm(recName);
      if (!receiptNameFreq.has(nk)) receiptNameFreq.set(nk, { label: recName, count: 0 });
      receiptNameFreq.get(nk).count += 1;
    }

    const items = (r.items || []).map((rawIt) => {
      const res = resolveReceiptItem(rawIt, pMap, cMap);
      const catKey = res.resolvedCategoryId || `__snap:${norm(res.resolvedCategoryName)}`;
      if (!catEntriesMap.has(catKey)) {
        catEntriesMap.set(catKey, {
          key: catKey,
          name: res.resolvedCategoryName,
          isNone: res.categoryIsNone
        });
      }
      const prodKey = rawIt.productId || `snap:${norm(res.resolvedTitle)}|${norm(res.resolvedBrand)}`;
      return { raw: rawIt, res, catKey, prodKey };
    });

    return {
      raw: r,
      id: r.id,
      iso,
      ym: iso ? iso.slice(0, 7) : "",
      store: rs,
      storeKey,
      name: recName,
      searchName: searchNorm(`${r.note || ""} ${r.sourceListName || ""}`),
      tot,
      items
    };
  });

  // Pulizia eventuali chiavi filtro obsolete
  sf.storeKeys = sf.storeKeys.filter((k) => storeEntriesMap.has(k));
  sf.categoryKeys = sf.categoryKeys.filter((k) => catEntriesMap.has(k));

  const storeEntries = [...storeEntriesMap.values()].sort((a, b) => {
    if (a.isNone && !b.isNone) return 1;
    if (!a.isNone && b.isNone) return -1;
    return a.name.localeCompare(b.name, "it", { sensitivity: "base" });
  });
  const catEntries = [...catEntriesMap.values()].sort((a, b) => {
    if (a.isNone && !b.isNone) return 1;
    if (!a.isNone && b.isNone) return -1;
    return a.name.localeCompare(b.name, "it", { sensitivity: "base" });
  });
  const topReceiptNames = [...receiptNameFreq.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "it", { sensitivity: "base" }))
    .slice(0, 10);

  // Funzione di valutazione di uno scontrino rispetto a un set di filtri
  const evaluateReceipt = (rec, { storeSet, catSet, nameQuery, checkDate, dateObj }) => {
    if (checkDate && !matchesDateFilter(rec.iso, dateObj)) return null;
    if (storeSet && storeSet.size > 0 && !storeSet.has(rec.storeKey)) return null;
    if (nameQuery && !rec.searchName.includes(nameQuery)) return null;

    if (!catSet || catSet.size === 0) {
      return {
        rec,
        spentMinor: rec.tot.finalTotalMinor,
        listMinor: rec.tot.listTotalMinor,
        savingsMinor: Math.max(0, rec.tot.totalSavingsMinor),
        itemsCount: rec.tot.itemsCount,
        itemsSubtotalMinor: rec.tot.itemsSubtotalMinor,
        hasAdjustments: rec.tot.additionsMinor > 0 || rec.tot.deductionsMinor > 0,
        scopedItems: rec.items
      };
    }

    const scopedItems = rec.items.filter((it) => catSet.has(it.catKey));
    if (!scopedItems.length) return null;
    let spentMinor = 0;
    let listMinor = 0;
    let savingsMinor = 0;
    for (const it of scopedItems) {
      const lineTotal = Number.isFinite(it.raw.lineTotalMinor) ? it.raw.lineTotalMinor : 0;
      spentMinor += lineTotal;
      const hasList = it.raw.listUnitPriceMinor !== null && it.raw.listUnitPriceMinor !== undefined;
      if (hasList) {
        const listLine = Number.isFinite(it.raw.listLineTotalMinor)
          ? it.raw.listLineTotalMinor
          : Math.round(it.raw.listUnitPriceMinor * (Number(it.raw.quantity) || 0));
        listMinor += listLine;
        if (!it.raw.priceMissing && it.raw.effectiveUnitPriceMinor !== null && it.raw.effectiveUnitPriceMinor !== undefined && listLine > lineTotal) {
          savingsMinor += (listLine - lineTotal);
        }
      } else {
        listMinor += lineTotal;
      }
    }
    return {
      rec,
      spentMinor,
      listMinor,
      savingsMinor,
      itemsCount: scopedItems.length,
      itemsSubtotalMinor: spentMinor,
      hasAdjustments: false,
      scopedItems
    };
  };

  const activeStoreSet = new Set(sf.storeKeys);
  const activeCatSet = new Set(sf.categoryKeys);
  const activeNameQuery = searchNorm(sf.receiptName || "");
  const hasCatFilter = activeCatSet.size > 0;
  const hasStoreFilter = activeStoreSet.size > 0;
  const hasDateFilter = isDateFilterActive(df);
  const hasNameFilter = !!activeNameQuery;

  const evalAll = (opts) => {
    const out = [];
    for (const rec of resolvedReceipts) {
      const ev = evaluateReceipt(rec, opts);
      if (ev) out.push(ev);
    }
    return out;
  };

  // Dataset a diversi livelli di perimetro
  const scopedNoDate = evalAll({
    storeSet: activeStoreSet,
    catSet: activeCatSet,
    nameQuery: activeNameQuery,
    checkDate: false
  });
  const scopedAllStoresInWindow = evalAll({
    storeSet: null,
    catSet: activeCatSet,
    nameQuery: activeNameQuery,
    checkDate: true,
    dateObj: df
  });
  const filteredEval = evalAll({
    storeSet: activeStoreSet,
    catSet: activeCatSet,
    nameQuery: activeNameQuery,
    checkDate: true,
    dateObj: df
  });

  // Aggregazioni KPI principali
  let totalSpentMinor = 0;
  let totalListMinor = 0;
  let totalSavingsMinor = 0;
  let totalItemsCount = 0;
  let anyAdjustments = false;

  const byMonth = new Map();
  const byStore = new Map();
  const byCategory = new Map();
  const topProdSpend = new Map();

  for (const ev of filteredEval) {
    totalSpentMinor += ev.spentMinor;
    totalListMinor += ev.listMinor;
    totalSavingsMinor += ev.savingsMinor;
    totalItemsCount += ev.itemsCount;
    if (ev.hasAdjustments) anyAdjustments = true;

    if (ev.rec.ym) {
      if (!byMonth.has(ev.rec.ym)) {
        byMonth.set(ev.rec.ym, { ym: ev.rec.ym, spentMinor: 0, count: 0, itemsCount: 0, savingsMinor: 0 });
      }
      const mAcc = byMonth.get(ev.rec.ym);
      mAcc.spentMinor += ev.spentMinor;
      mAcc.count += 1;
      mAcc.itemsCount += ev.itemsCount;
      mAcc.savingsMinor += ev.savingsMinor;
    }

    const sk = ev.rec.storeKey;
    if (!byStore.has(sk)) {
      byStore.set(sk, { key: sk, store: ev.rec.store, spentMinor: 0, count: 0, itemsCount: 0 });
    }
    const stAcc = byStore.get(sk);
    stAcc.spentMinor += ev.spentMinor;
    stAcc.count += 1;
    stAcc.itemsCount += ev.itemsCount;

    for (const it of ev.scopedItems) {
      const lineTotal = Number.isFinite(it.raw.lineTotalMinor) ? it.raw.lineTotalMinor : 0;
      if (!byCategory.has(it.catKey)) {
        byCategory.set(it.catKey, {
          key: it.catKey,
          name: it.res.resolvedCategoryName,
          isNone: it.res.categoryIsNone,
          spentMinor: 0,
          itemsCount: 0
        });
      }
      const cAcc = byCategory.get(it.catKey);
      cAcc.spentMinor += lineTotal;
      cAcc.itemsCount += 1;

      if (!topProdSpend.has(it.prodKey)) {
        topProdSpend.set(it.prodKey, {
          key: it.prodKey,
          title: it.res.resolvedTitle,
          titleHtml: it.res.resolvedTitleHtml,
          brand: it.res.resolvedBrand,
          spentMinor: 0,
          count: 0
        });
      }
      const pAcc = topProdSpend.get(it.prodKey);
      pAcc.spentMinor += lineTotal;
      pAcc.count += 1;
    }
  }

  // Denominatori globali negozi (per KPI 4 anche quando è attivo un filtro negozio)
  let storeDenomSpent = 0;
  let storeDenomCount = 0;
  let storeDenomItems = 0;
  for (const ev of scopedAllStoresInWindow) {
    storeDenomSpent += ev.spentMinor;
    storeDenomCount += 1;
    storeDenomItems += ev.itemsCount;
  }

  // Medie mensili e settimanali (KPI 2 & KPI 3) con pavimento minimo 1 mese / 1 settimana
  const span = computeSpanBounds(filteredEval.map((e) => e.rec), df, todayIso);
  const monthsDiv = Math.max(1, span.days / MONTH_DAYS);
  const weeksDiv = Math.max(1, span.days / 7);
  const avgMonthlyMinor = filteredEval.length ? Math.round(totalSpentMinor / monthsDiv) : 0;
  const avgWeeklyMinor = filteredEval.length ? Math.round(totalSpentMinor / weeksDiv) : 0;
  const avgTicketMinor = filteredEval.length ? Math.round(totalSpentMinor / filteredEval.length) : 0;
  const savingsPct = totalListMinor > 0 ? (totalSavingsMinor / totalListMinor) * 100 : 0;

  // Calcolo Ultimi 30 gg / Ultimi 7 gg e media storica sullo stesso perimetro non-date (per discostamento KPI 2 & KPI 3)
  const last30From = shiftIsoDays(todayIso, -29);
  const last7From = shiftIsoDays(todayIso, -6);
  let last30Minor = 0;
  let last30Count = 0;
  let last7Minor = 0;
  let histTotalMinor = 0;
  let histMinIso = "";
  let histMaxIso = "";
  for (const ev of scopedNoDate) {
    histTotalMinor += ev.spentMinor;
    if (ev.rec.iso) {
      if (!histMinIso || ev.rec.iso < histMinIso) histMinIso = ev.rec.iso;
      if (!histMaxIso || ev.rec.iso > histMaxIso) histMaxIso = ev.rec.iso;
      if (ev.rec.iso >= last30From && ev.rec.iso <= todayIso) {
        last30Minor += ev.spentMinor;
        last30Count += 1;
      }
      if (ev.rec.iso >= last7From && ev.rec.iso <= todayIso) {
        last7Minor += ev.spentMinor;
      }
    }
  }
  const histEndIso = histMaxIso > todayIso ? histMaxIso : todayIso;
  const histDays = histMinIso ? diffDaysInclusive(histMinIso, histEndIso) : 1;
  const histAvgMonthlyMinor = scopedNoDate.length ? Math.round(histTotalMinor / Math.max(1, histDays / MONTH_DAYS)) : 0;
  const histAvgWeeklyMinor = scopedNoDate.length ? Math.round(histTotalMinor / Math.max(1, histDays / 7)) : 0;

  const formatPaceDelta = (baseMinor, subjectMinor) => {
    const has = baseMinor > 0;
    const pct = has ? ((subjectMinor - baseMinor) / baseMinor) * 100 : 0;
    let tone = "is-neutral";
    let arrow = "\u25CF";
    let text = "In linea";
    if (has) {
      if (pct <= -3) {
        tone = "is-good";
        arrow = "\u25BC";
        text = `${pct.toLocaleString("it-IT", { maximumFractionDigits: 1 })}%`;
      } else if (pct >= 3) {
        tone = "is-high";
        arrow = "\u25B2";
        text = `+${pct.toLocaleString("it-IT", { maximumFractionDigits: 1 })}%`;
      } else {
        const sign = pct > 0.05 ? "+" : "";
        text = `${sign}${pct.toLocaleString("it-IT", { maximumFractionDigits: 1 })}%`;
      }
    }
    return { has, pct, tone, arrow, text };
  };

  const compareBaseMinor = span.includesToday ? avgMonthlyMinor : histAvgMonthlyMinor;
  const compareSubjectMinor = span.includesToday ? last30Minor : avgMonthlyMinor;
  const compareLabel = span.includesToday ? "Ultimi 30 gg" : "Vs media storica";
  const { has: hasDelta, tone: deltaTone, arrow: deltaArrow, text: deltaText } = formatPaceDelta(compareBaseMinor, compareSubjectMinor);

  const weekCompareBaseMinor = span.includesToday ? avgWeeklyMinor : histAvgWeeklyMinor;
  const weekCompareSubjectMinor = span.includesToday ? last7Minor : avgWeeklyMinor;
  const weekCompareLabel = span.includesToday ? "Ultimi 7 gg" : "Vs media storica";
  const { has: hasWeekDelta, tone: weekDeltaTone, arrow: weekDeltaArrow, text: weekDeltaText } = formatPaceDelta(weekCompareBaseMinor, weekCompareSubjectMinor);

  // Serie mensile continua (KPI 1)
  const presentYms = [...byMonth.keys()].sort();
  let monthlySeries = [];
  if (presentYms.length) {
    const startYm = presentYms[0];
    const endYm = (!hasDateFilter && todayIso.slice(0, 7) > presentYms[presentYms.length - 1])
      ? todayIso.slice(0, 7)
      : presentYms[presentYms.length - 1];
    const allYms = enumerateMonths(startYm, endYm);
    monthlySeries = allYms.map((ym) => byMonth.get(ym) || { ym, spentMinor: 0, count: 0, itemsCount: 0, savingsMinor: 0 });
  }
  if (!monthlySeries.some((m) => m.ym === sf.selectedMonthKey)) {
    const lastNonZero = [...monthlySeries].reverse().find((m) => m.spentMinor > 0);
    sf.selectedMonthKey = lastNonZero ? lastNonZero.ym : (monthlySeries[monthlySeries.length - 1]?.ym || "");
  }

  // Classifiche KPI 4 (Supermercati), KPI 5 (Reparti), Top 5 Articoli
  const storeRows = [...byStore.values()].map((s) => ({
    ...s,
    pctSpent: storeDenomSpent > 0 ? (s.spentMinor / storeDenomSpent) * 100 : 0,
    pctCount: storeDenomCount > 0 ? (s.count / storeDenomCount) * 100 : 0,
    pctItems: storeDenomItems > 0 ? (s.itemsCount / storeDenomItems) * 100 : 0,
    avgTicketMinor: s.count > 0 ? Math.round(s.spentMinor / s.count) : 0
  }));
  const metricValOf = (row) => (sf.storeSortMetric === "count" ? row.count : (sf.storeSortMetric === "items" ? row.itemsCount : row.spentMinor));
  storeRows.sort((a, b) => metricValOf(b) - metricValOf(a) || b.spentMinor - a.spentMinor);
  const maxStoreMetric = Math.max(1, storeRows[0] ? metricValOf(storeRows[0]) : 1);

  const catRows = [...byCategory.values()].sort((a, b) => b.spentMinor - a.spentMinor || b.itemsCount - a.itemsCount);
  const totalCatSpent = catRows.reduce((acc, c) => acc + c.spentMinor, 0);

  const topProducts = [...topProdSpend.values()]
    .filter((p) => p.spentMinor > 0)
    .sort((a, b) => b.spentMinor - a.spentMinor || b.count - a.count)
    .slice(0, 5);

  // Indice articoli per Tab Prezzi (KPI 6)
  const priceSourceReceipts = sf.priceRespectFilters
    ? filteredEval.map((ev) => ({ rec: ev.rec, items: ev.scopedItems }))
    : resolvedReceipts.map((rec) => ({ rec, items: rec.items }));

  const priceSortedSource = [...priceSourceReceipts].sort((a, b) => (b.rec.iso || "").localeCompare(a.rec.iso || ""));
  const archivedProductMap = new Map();
  for (const { rec, items } of priceSortedSource) {
    for (const it of items) {
      if (!archivedProductMap.has(it.prodKey)) {
        archivedProductMap.set(it.prodKey, {
          key: it.prodKey,
          itemName: it.res.resolvedItemName || it.res.resolvedTitle,
          title: it.res.resolvedTitle,
          titleHtml: it.res.resolvedTitleHtml,
          brand: it.res.resolvedBrand,
          categoryName: it.res.resolvedCategoryName,
          unit: displayUnit(it.raw.unitSnapshot || "pz", it.raw.packagingSnapshot || "confezione"),
          entries: []
        });
      }
      archivedProductMap.get(it.prodKey).entries.push({
        receiptId: rec.id,
        date: rec.iso,
        receiptName: rec.name || "Spesa",
        store: rec.store,
        storeKey: rec.storeKey,
        quantity: it.raw.quantity,
        unitSnapshot: it.raw.unitSnapshot,
        packagingSnapshot: it.raw.packagingSnapshot,
        listUnitPriceMinor: it.raw.listUnitPriceMinor,
        effectiveUnitPriceMinor: it.raw.effectiveUnitPriceMinor,
        isPromo: !!it.raw.isPromo,
        priceMissing: !!it.raw.priceMissing
      });
    }
  }
  const archivedProductsList = [...archivedProductMap.values()]
    .sort((a, b) => b.entries.length - a.entries.length || a.title.localeCompare(b.title, "it", { sensitivity: "base" }));

  if (sf.queryProductId && !archivedProductMap.has(sf.queryProductId)) {
    sf.queryProductId = "";
    sf.selectedPricePointIdx = -1;
  }

  // Contatore filtri avanzati attivi
  const advFilterCount = (hasStoreFilter ? 1 : 0) + (hasCatFilter ? 1 : 0) + (hasNameFilter ? 1 : 0);
  const anyFilterActive = hasDateFilter || advFilterCount > 0;

  // Chip dei filtri attivi (rimovibili con un tap)
  const activeFilterChips = [];
  for (const sk of sf.storeKeys) {
    const st = storeEntriesMap.get(sk);
    if (st) {
      activeFilterChips.push(`<button type="button" class="stats-active-chip" data-rm-store="${esc(sk)}" title="Rimuovi filtro negozio"><span>${esc(st.name)}</span><span class="stats-chip-x" aria-hidden="true">\u00D7</span></button>`);
    }
  }
  for (const ck of sf.categoryKeys) {
    const ct = catEntriesMap.get(ck);
    if (ct) {
      activeFilterChips.push(`<button type="button" class="stats-active-chip is-cat" data-rm-cat="${esc(ck)}" title="Rimuovi filtro reparto"><span>${esc(ct.name)}</span><span class="stats-chip-x" aria-hidden="true">\u00D7</span></button>`);
    }
  }
  if (hasNameFilter) {
    activeFilterChips.push(`<button type="button" class="stats-active-chip is-name" data-rm-name="1" title="Rimuovi filtro nome spesa"><span>\u201C${esc(sf.receiptName.trim())}\u201D</span><span class="stats-chip-x" aria-hidden="true">\u00D7</span></button>`);
  }

  const scopeMetaParts = [
    `${filteredEval.length} ${filteredEval.length === 1 ? "spesa" : "spese"}`,
    `${totalItemsCount} ${totalItemsCount === 1 ? "articolo" : "articoli"}`
  ];
  if (filteredEval.length) {
    scopeMetaParts.push(`${fmtShortIsoDate(span.startIso)}\u2013${fmtShortIsoDate(span.endIso)}`);
  }

  // Costruzione body dei 3 Tab
  const renderOverviewTab = () => {
    if (!filteredEval.length) {
      return `<div class="empty">Nessuna spesa corrisponde ai filtri applicati.<br>Prova ad ampliare il periodo o rimuovere un filtro.</div>`;
    }

    const selIdx = monthlySeries.findIndex((m) => m.ym === sf.selectedMonthKey);
    const selMonth = selIdx >= 0 ? monthlySeries[selIdx] : null;
    const prevMonth = selIdx > 0 ? monthlySeries[selIdx - 1] : null;
    let monthDeltaHtml = "";
    if (selMonth && prevMonth && prevMonth.spentMinor > 0) {
      const mDiff = ((selMonth.spentMinor - prevMonth.spentMinor) / prevMonth.spentMinor) * 100;
      const mSign = mDiff > 0 ? "+" : "";
      const mCls = mDiff <= -3 ? "is-good" : (mDiff >= 3 ? "is-high" : "is-neutral");
      monthDeltaHtml = `<span class="stats-delta-inline ${mCls} tnum">${mSign}${mDiff.toLocaleString("it-IT", { maximumFractionDigits: 1 })}% vs ${esc(IT_MONTHS_SHORT[Number(prevMonth.ym.slice(5, 7)) - 1])}</span>`;
    }

    const monthlyMax = Math.max(1, ...monthlySeries.map((m) => m.spentMinor));
    const monthlyListRows = [...monthlySeries].reverse().map((m, revIdx, arr) => {
      const prev = arr[revIdx + 1];
      let dTxt = "\u2014";
      let dCls = "muted";
      if (prev && prev.spentMinor > 0) {
        const pct = ((m.spentMinor - prev.spentMinor) / prev.spentMinor) * 100;
        dTxt = `${pct > 0 ? "+" : ""}${pct.toLocaleString("it-IT", { maximumFractionDigits: 1 })}%`;
        dCls = pct <= -3 ? "is-green" : (pct >= 3 ? "stats-txt-high" : "muted");
      }
      const barPct = m.spentMinor > 0 ? Math.max(3, Math.round((m.spentMinor / monthlyMax) * 100)) : 0;
      return `
        <div class="stats-m-row${m.spentMinor === 0 ? " is-zero" : ""}">
          <div class="stats-m-row-top">
            <div class="stats-m-row-left">
              <strong class="stats-m-name">${esc(fmtYmLabel(m.ym, true))}</strong>
              <span class="muted small tnum">${m.count} ${m.count === 1 ? "spesa" : "spese"}</span>
            </div>
            <div class="stats-m-row-right tnum">
              <strong>${moneyGrouped(m.spentMinor)}</strong>
              <span class="small ${dCls}">${esc(dTxt)}</span>
            </div>
          </div>
          <div class="bar-track stats-thin-track"><div class="bar-fill" style="width:${barPct}%"></div></div>
        </div>
      `;
    }).join("");

    return `
      <section class="card stats-hero-card">
        <div class="stats-hero-top">
          <div class="stats-hero-main">
            <span class="stats-eyebrow">Totale speso</span>
            <strong class="stats-hero-amount tnum">${moneyGrouped(totalSpentMinor)}</strong>
          </div>
          ${totalSavingsMinor > 0 ? `
            <div class="stats-hero-savings">
              <span class="stats-eyebrow">Risparmio</span>
              <strong class="stats-savings-val tnum">-${moneyGrouped(totalSavingsMinor)}</strong>
              ${savingsPct > 0 ? `<span class="stats-savings-sub tnum">-${fmtPct(savingsPct, 1)} sul listino</span>` : ""}
            </div>
          ` : ""}
        </div>
        <div class="stats-hero-meta tnum">
          <span><strong>${filteredEval.length}</strong> ${filteredEval.length === 1 ? "spesa" : "spese"}</span>
          <span class="meta-sep" aria-hidden="true">\u00B7</span>
          <span>Media <strong>${money(avgTicketMinor)}</strong>/spesa</span>
          <span class="meta-sep" aria-hidden="true">\u00B7</span>
          <span><strong>${totalItemsCount}</strong> art.</span>
        </div>
        ${hasCatFilter ? `<div class="stats-footnote">Totali calcolati sugli articoli dei reparti selezionati.</div>` : ""}
      </section>

      <div class="stats-pace-grid">
        <div class="card stats-pace-card">
          <div class="stats-pace-head">
            <span class="stats-eyebrow">Media mensile</span>
            ${span.days < 30 ? `<span class="stats-pace-note tnum">&lt;30 gg</span>` : ""}
          </div>
          <strong class="stats-pace-val tnum kpi-val-fit">${moneyGrouped(avgMonthlyMinor)}</strong>
          <div class="stats-pace-compare">
            <div class="stats-pace-compare-row">
              <span class="muted small">${esc(compareLabel)}</span>
              ${span.includesToday ? `<strong class="small tnum">${moneyGrouped(last30Minor)}</strong>` : `<strong class="small tnum">${moneyGrouped(histAvgMonthlyMinor)}</strong>`}
            </div>
            ${hasDelta ? `
              <div class="stats-delta-line ${deltaTone} tnum">
                <span aria-hidden="true">${deltaArrow}</span>
                <span>${esc(deltaText)}</span>
                <span class="stats-delta-desc">${deltaTone === "is-good" ? "sotto media" : (deltaTone === "is-high" ? "sopra media" : "in linea")}</span>
              </div>
            ` : `<span class="muted small">Nessun confronto</span>`}
          </div>
        </div>

        <div class="card stats-pace-card">
          <div class="stats-pace-head">
            <span class="stats-eyebrow">Media settimanale</span>
            ${span.days < 7 ? `<span class="stats-pace-note tnum">&lt;7 gg</span>` : ""}
          </div>
          <strong class="stats-pace-val tnum kpi-val-fit">${moneyGrouped(avgWeeklyMinor)}</strong>
          <div class="stats-pace-compare">
            <div class="stats-pace-compare-row">
              <span class="muted small">${esc(weekCompareLabel)}</span>
              ${span.includesToday ? `<strong class="small tnum">${moneyGrouped(last7Minor)}</strong>` : `<strong class="small tnum">${moneyGrouped(histAvgWeeklyMinor)}</strong>`}
            </div>
            ${hasWeekDelta ? `
              <div class="stats-delta-line ${weekDeltaTone} tnum">
                <span aria-hidden="true">${weekDeltaArrow}</span>
                <span>${esc(weekDeltaText)}</span>
                <span class="stats-delta-desc">${weekDeltaTone === "is-good" ? "sotto media" : (weekDeltaTone === "is-high" ? "sopra media" : "in linea")}</span>
              </div>
            ` : `<span class="muted small">Nessun confronto</span>`}
          </div>
        </div>
      </div>

      <section class="card stats-section">
        <div class="section-head">
          <div>
            <h2 class="section-title">Consuntivo mensile</h2>
            <span class="muted small tnum">${monthlySeries.length} ${monthlySeries.length === 1 ? "mese" : "mesi"} nel periodo</span>
          </div>
          <div class="stats-mini-seg" role="tablist" aria-label="Vista consuntivo mensile">
            <button type="button" class="stats-mini-seg-btn${sf.monthlyView === "chart" ? " active" : ""}" data-monthly-view="chart">Grafico</button>
            <button type="button" class="stats-mini-seg-btn${sf.monthlyView === "list" ? " active" : ""}" data-monthly-view="list">Elenco</button>
          </div>
        </div>

        ${sf.monthlyView === "chart" ? `
          ${selMonth ? `
            <div class="stats-chart-inspector" id="statsMonthInspector">
              <div class="stats-insp-main">
                <strong class="stats-insp-title">${esc(fmtYmLabel(selMonth.ym, true))}</strong>
                <span class="stats-insp-val tnum">${moneyGrouped(selMonth.spentMinor)}</span>
              </div>
              <div class="stats-insp-sub tnum">
                <span>${selMonth.count} ${selMonth.count === 1 ? "spesa" : "spese"}</span>
                <span class="meta-sep" aria-hidden="true">\u00B7</span>
                <span>${selMonth.itemsCount} art.</span>
                ${selMonth.savingsMinor > 0 ? `<span class="meta-sep" aria-hidden="true">\u00B7</span><span class="is-green">-${money(selMonth.savingsMinor)}</span>` : ""}
                ${monthDeltaHtml ? `<span class="meta-sep" aria-hidden="true">\u00B7</span>${monthDeltaHtml}` : ""}
              </div>
            </div>
          ` : ""}
          ${buildMonthlyBarChartSvg(monthlySeries, avgMonthlyMinor, sf.selectedMonthKey)}
        ` : `
          <div class="stats-monthly-list">${monthlyListRows}</div>
        `}
      </section>

      ${topProducts.length ? `
        <section class="card stats-section">
          <div class="section-head">
            <h2 class="section-title">Top articoli per spesa</h2>
            <span class="section-meta">Tocca per prezzi</span>
          </div>
          <div class="stats-top-prods">
            ${topProducts.map((p, idx) => `
              <button type="button" class="stats-top-prod-row" data-jump-price-prod="${esc(p.key)}">
                <span class="stats-rank-num tnum">${idx + 1}</span>
                <div class="stats-top-prod-main">
                  <div class="stats-top-prod-title">${p.titleHtml}</div>
                  <div class="muted small">${[p.brand, `${p.count} ${p.count === 1 ? "acquisto" : "acquisti"}`].filter(Boolean).map(esc).join(" \u00B7 ")}</div>
                </div>
                <div class="stats-top-prod-right tnum">
                  <strong>${money(p.spentMinor)}</strong>
                  ${ICONS.chevronRight}
                </div>
              </button>
            `).join("")}
          </div>
        </section>
      ` : ""}
    `;
  };

  const renderBreakdownTab = () => {
    if (!filteredEval.length) {
      return `<div class="empty">Nessuna spesa corrisponde ai filtri applicati.<br>Prova ad ampliare il periodo o rimuovere un filtro.</div>`;
    }

    // Barra proporzionale multi-segmento per Reparti (KPI 5)
    const stackedMax = Math.min(6, catRows.length);
    const topCatsForBar = catRows.slice(0, stackedMax);
    const otherCatsMinor = catRows.slice(stackedMax).reduce((acc, c) => acc + c.spentMinor, 0);
    const stackedSegments = topCatsForBar.map((c, idx) => {
      const pct = totalCatSpent > 0 ? (c.spentMinor / totalCatSpent) * 100 : 0;
      return `<span class="stats-stack-seg" style="width:${pct.toFixed(2)}%;background:${DEPT_PALETTE[idx % DEPT_PALETTE.length]}" title="${esc(c.name)}: ${esc(fmtPct(pct, 1))}"></span>`;
    });
    if (otherCatsMinor > 0 && totalCatSpent > 0) {
      const pct = (otherCatsMinor / totalCatSpent) * 100;
      stackedSegments.push(`<span class="stats-stack-seg" style="width:${pct.toFixed(2)}%;background:#94a3b8" title="Altri reparti: ${esc(fmtPct(pct, 1))}"></span>`);
    }

    const visibleCatCount = sf.showAllCats ? catRows.length : Math.min(6, catRows.length);
    const visibleCats = catRows.slice(0, visibleCatCount);
    const maxCatMinor = Math.max(1, catRows[0]?.spentMinor || 1);

    return `
      <section class="card stats-section">
        <div class="section-head stats-section-head-stack">
          <div class="stats-section-head-row">
            <div>
              <h2 class="section-title">Supermercati</h2>
              <span class="muted small tnum">${storeRows.length} ${storeRows.length === 1 ? "negozio" : "negozi"}${hasStoreFilter ? " \u00B7 Quote su tutti i negozi" : ""}</span>
            </div>
            <div class="stats-mini-seg" role="tablist" aria-label="Ordina supermercati per">
              <button type="button" class="stats-mini-seg-btn${sf.storeSortMetric === "spent" ? " active" : ""}" data-store-metric="spent">Importo</button>
              <button type="button" class="stats-mini-seg-btn${sf.storeSortMetric === "count" ? " active" : ""}" data-store-metric="count">Spese</button>
              <button type="button" class="stats-mini-seg-btn${sf.storeSortMetric === "items" ? " active" : ""}" data-store-metric="items">Articoli</button>
            </div>
          </div>
        </div>

        <div class="stats-store-list">
          ${storeRows.map((row) => {
            const wPct = Math.max(4, Math.round((metricValOf(row) / maxStoreMetric) * 100));
            const barColor = row.store.bgColor || "#174f86";
            const primaryShare = sf.storeSortMetric === "count"
              ? fmtPct(row.pctCount, 1)
              : (sf.storeSortMetric === "items" ? fmtPct(row.pctItems, 1) : fmtPct(row.pctSpent, 1));
            return `
              <div class="stats-store-item">
                <div class="stats-store-item-head">
                  <div class="stats-store-item-name">
                    ${row.store.isNone ? '<span class="it">Senza negozio</span>' : storeChipHtml(row.store, { defaultBold: true })}
                  </div>
                  <div class="stats-store-item-right tnum">
                    <strong>${esc(primaryShare)}</strong>
                    <span class="muted small">Media ${money(row.avgTicketMinor)}</span>
                  </div>
                </div>
                <div class="bar-track"><div class="bar-fill" style="width:${wPct}%;background-color:${esc(barColor)}"></div></div>
                <div class="stats-store-metrics tnum">
                  <div class="stats-sm-col${sf.storeSortMetric === "spent" ? " is-active" : ""}">
                    <span class="stats-sm-lbl">Importo</span>
                    <strong class="stats-sm-pct">${esc(fmtPct(row.pctSpent, 1))}</strong>
                    <span class="stats-sm-abs">${moneyGrouped(row.spentMinor)}</span>
                  </div>
                  <div class="stats-sm-col${sf.storeSortMetric === "count" ? " is-active" : ""}">
                    <span class="stats-sm-lbl">Spese</span>
                    <strong class="stats-sm-pct">${esc(fmtPct(row.pctCount, 1))}</strong>
                    <span class="stats-sm-abs">${row.count} ${row.count === 1 ? "spesa" : "spese"}</span>
                  </div>
                  <div class="stats-sm-col${sf.storeSortMetric === "items" ? " is-active" : ""}">
                    <span class="stats-sm-lbl">Articoli</span>
                    <strong class="stats-sm-pct">${esc(fmtPct(row.pctItems, 1))}</strong>
                    <span class="stats-sm-abs">${row.itemsCount} art.</span>
                  </div>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </section>

      <section class="card stats-section">
        <div class="section-head">
          <div>
            <h2 class="section-title">Spesa per reparto</h2>
            <span class="muted small tnum">${catRows.length} ${catRows.length === 1 ? "reparto" : "reparti"} \u00B7 Ordine decrescente</span>
          </div>
          <strong class="small tnum">${moneyGrouped(totalCatSpent)}</strong>
        </div>

        ${totalCatSpent > 0 ? `<div class="stats-stacked-bar" aria-hidden="true">${stackedSegments.join("")}</div>` : ""}

        <div class="stats-dept-list">
          ${visibleCats.map((row, idx) => {
            const share = totalCatSpent > 0 ? (row.spentMinor / totalCatSpent) * 100 : 0;
            const wPct = row.spentMinor > 0 ? Math.max(3, Math.round((row.spentMinor / maxCatMinor) * 100)) : 0;
            const color = idx < stackedMax ? DEPT_PALETTE[idx % DEPT_PALETTE.length] : "#94a3b8";
            return `
              <div class="stats-dept-row">
                <div class="stats-dept-head">
                  <span class="stats-dept-name-wrap">
                    <span class="stats-dept-swatch" style="background:${color}" aria-hidden="true"></span>
                    <span class="stats-dept-name${row.isNone ? " it" : ""}">${esc(row.name)}</span>
                  </span>
                  <span class="stats-dept-val tnum">
                    <strong>${esc(fmtPct(share, 1))}</strong>
                    <span class="muted small">${money(row.spentMinor)} \u00B7 ${row.itemsCount} art.</span>
                  </span>
                </div>
                <div class="bar-track stats-thin-track"><div class="bar-fill" style="width:${wPct}%;background:${color}"></div></div>
              </div>
            `;
          }).join("")}
        </div>

        ${catRows.length > 6 ? `
          <button type="button" class="stats-expand-btn" id="statsToggleAllCatsBtn">
            ${sf.showAllCats ? "Mostra solo i primi 6 reparti" : `Mostra tutti i ${catRows.length} reparti`}
          </button>
        ` : ""}
        ${anyAdjustments && !hasCatFilter ? `<div class="stats-footnote">Percentuali calcolate sul subtotale articoli (escluse aggiunte/detrazioni di cassa).</div>` : ""}
      </section>
    `;
  };

  const renderPricesTab = () => `
    <section class="card stats-section">
      <div class="section-head">
        <div>
          <h2 class="section-title">Andamento prezzi articolo</h2>
          <span class="muted small tnum">${archivedProductsList.length} articoli tracciati</span>
        </div>
        ${anyFilterActive ? `
          <button type="button" class="stats-scope-toggle${sf.priceRespectFilters ? " is-active" : ""}" id="statsPriceScopeBtn" title="Scegli se applicare i filtri pagina anche allo storico prezzi">
            ${sf.priceRespectFilters ? "Filtri attivi" : "Tutto lo storico"}
          </button>
        ` : ""}
      </div>
      <div class="search-wrap stats-price-search-wrap">
        <input type="search" id="statsProdQuerySearch" class="search-input" placeholder="Cerca articolo o marca nello storico\u2026" autocomplete="off" value="${esc(sf.queryProductSearch || "")}">
      </div>
      <div id="statsProdQueryResults"></div>
      <div id="statsProdHistoryDetail"></div>
    </section>
  `;

  host.innerHTML = `
    <div class="stats-layout">
      <div class="stats-page-head">
        <div class="stats-page-head-main">
          <h1 class="archive-page-title">Statistiche</h1>
          <div class="stats-scope-row">
            <div class="stats-scope-line tnum">${esc(scopeMetaParts.join(" \u00B7 "))}</div>
            <button type="button" class="icon-btn-subtle filters-reset-btn${anyFilterActive ? "" : " dim"}" id="statsResetFiltersBtn" ${anyFilterActive ? "" : "disabled"} aria-label="Azzera filtri" title="Azzera filtri">${SVG_FILTER_CLEAR}</button>
          </div>
        </div>
      </div>

      <div class="stats-filter-bar">
        <button type="button" class="store-filter-trigger stats-date-trigger${hasDateFilter ? " has-filter" : ""}" id="statsDateBtn">
          <span class="filter-summary-txt">${ICONS.calendar} <span>${esc(getDateFilterLabel(df))}</span></span>
          <span class="dd-chevron">${ICONS.chevronDown}</span>
        </button>
        <button type="button" class="stats-adv-btn${advFilterCount > 0 ? " has-filter" : ""}" id="statsAdvFiltersBtn">
          <span>Filtri</span>
          ${advFilterCount > 0 ? `<span class="stats-adv-badge tnum">${advFilterCount}</span>` : ""}
        </button>
      </div>

      ${activeFilterChips.length ? `<div class="stats-active-chips">${activeFilterChips.join("")}</div>` : ""}

      <div class="seg-control catalog-seg-control stats-seg-control" role="tablist" aria-label="Sezioni statistiche">
        <button type="button" role="tab" class="seg-btn${sf.tab === "overview" ? " active" : ""}" aria-selected="${sf.tab === "overview"}" data-stats-tab="overview">
          <span>Andamento</span>
        </button>
        <button type="button" role="tab" class="seg-btn${sf.tab === "breakdown" ? " active" : ""}" aria-selected="${sf.tab === "breakdown"}" data-stats-tab="breakdown">
          <span>Ripartizione</span>
        </button>
        <button type="button" role="tab" class="seg-btn${sf.tab === "prices" ? " active" : ""}" aria-selected="${sf.tab === "prices"}" data-stats-tab="prices">
          <span>Prezzi</span>
        </button>
      </div>

      <div id="statsTabContent">
        ${sf.tab === "overview" ? renderOverviewTab() : (sf.tab === "breakdown" ? renderBreakdownTab() : renderPricesTab())}
      </div>
    </div>
  `;

  // Scroll automatico del grafico mensile verso i mesi più recenti
  const mScroll = $("#statsMonthlyChartScroll");
  if (mScroll && mScroll.scrollWidth > mScroll.clientWidth) {
    mScroll.scrollLeft = mScroll.scrollWidth;
  }

  fitSingleLineTitles(host);

  // Eventi Tab
  host.querySelectorAll("[data-stats-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.statsTab;
      if (next === sf.tab) return;
      sf.tab = next;
      renderStatsSection(host);
    });
  });

  // Evento Calendario Date
  $("#statsDateBtn")?.addEventListener("click", () => {
    openDateFilterSheet(
      scopedNoDate.map((e) => e.rec.raw),
      df,
      () => renderStatsSection(host),
      { statsPresets: true }
    );
  });

  // Evento Sheet Filtri Avanzati (Negozi, Reparti, Nome spesa)
  $("#statsAdvFiltersBtn")?.addEventListener("click", () => {
    openStatsFiltersSheet({
      resolvedReceipts,
      storeEntries,
      catEntries,
      topReceiptNames,
      sf,
      df,
      evaluateReceipt,
      onApply: () => renderStatsSection(host)
    });
  });

  // Evento Reset Filtri
  $("#statsResetFiltersBtn")?.addEventListener("click", () => {
    df.mode = "all";
    df.month = "";
    df.from = "";
    df.to = "";
    df.day = "";
    sf.storeKeys = [];
    sf.categoryKeys = [];
    sf.receiptName = "";
    renderStatsSection(host);
  });

  // Rimozione rapida singolo chip filtro attivo
  host.querySelectorAll("[data-rm-store]").forEach((btn) => {
    btn.addEventListener("click", () => {
      sf.storeKeys = sf.storeKeys.filter((k) => k !== btn.dataset.rmStore);
      renderStatsSection(host);
    });
  });
  host.querySelectorAll("[data-rm-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      sf.categoryKeys = sf.categoryKeys.filter((k) => k !== btn.dataset.rmCat);
      renderStatsSection(host);
    });
  });
  host.querySelector("[data-rm-name]")?.addEventListener("click", () => {
    sf.receiptName = "";
    renderStatsSection(host);
  });

  // Eventi Tab Andamento
  host.querySelectorAll("[data-monthly-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (sf.monthlyView === btn.dataset.monthlyView) return;
      sf.monthlyView = btn.dataset.monthlyView;
      renderStatsSection(host);
    });
  });
  host.querySelectorAll("[data-select-month]").forEach((g) => {
    const pick = () => {
      const ym = g.dataset.selectMonth;
      if (!ym || ym === sf.selectedMonthKey) return;
      sf.selectedMonthKey = ym;
      renderStatsSection(host);
    };
    g.addEventListener("click", pick);
    g.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); }
    });
  });
  host.querySelectorAll("[data-jump-price-prod]").forEach((btn) => {
    btn.addEventListener("click", () => {
      sf.queryProductId = btn.dataset.jumpPriceProd;
      sf.selectedPricePointIdx = -1;
      sf.tab = "prices";
      renderStatsSection(host);
    });
  });

  // Eventi Tab Ripartizione
  host.querySelectorAll("[data-store-metric]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (sf.storeSortMetric === btn.dataset.storeMetric) return;
      sf.storeSortMetric = btn.dataset.storeMetric;
      renderStatsSection(host);
    });
  });
  $("#statsToggleAllCatsBtn")?.addEventListener("click", () => {
    sf.showAllCats = !sf.showAllCats;
    renderStatsSection(host);
  });

  // Eventi Tab Prezzi
  if (sf.tab === "prices") {
    $("#statsPriceScopeBtn")?.addEventListener("click", () => {
      sf.priceRespectFilters = !sf.priceRespectFilters;
      sf.selectedPricePointIdx = -1;
      renderStatsSection(host);
    });
    wirePricesTab({ archivedProductMap, archivedProductsList, sf });
  }
}

function wirePricesTab({ archivedProductMap, archivedProductsList, sf }) {
  const qInp = $("#statsProdQuerySearch");
  const qResEl = $("#statsProdQueryResults");
  const qDetEl = $("#statsProdHistoryDetail");
  if (!qInp || !qResEl || !qDetEl) return;

  const renderSelectedProductHistory = () => {
    const selected = sf.queryProductId ? archivedProductMap.get(sf.queryProductId) : null;
    if (!selected) {
      qDetEl.innerHTML = "";
      return;
    }

    const pricedDesc = selected.entries.filter((e) => !e.priceMissing && e.effectiveUnitPriceMinor !== null);
    const pricedAsc = [...pricedDesc].reverse();

    let minEntry = null;
    let maxEntry = null;
    let avgMinor = 0;
    if (pricedAsc.length) {
      let sum = 0;
      for (const e of pricedAsc) {
        sum += e.effectiveUnitPriceMinor;
        if (!minEntry || e.effectiveUnitPriceMinor < minEntry.effectiveUnitPriceMinor) minEntry = e;
        if (!maxEntry || e.effectiveUnitPriceMinor > maxEntry.effectiveUnitPriceMinor) maxEntry = e;
      }
      avgMinor = Math.round(sum / pricedAsc.length);
    }

    // Trend ultimo vs primo acquisto
    let trendVal = "1 acquisto";
    let trendSub = "Servono almeno 2 prezzi";
    let trendCls = "muted";
    if (pricedAsc.length >= 2) {
      const firstP = pricedAsc[0].effectiveUnitPriceMinor;
      const lastP = pricedAsc[pricedAsc.length - 1].effectiveUnitPriceMinor;
      const diffMinor = lastP - firstP;
      if (diffMinor === 0) {
        trendVal = "Stabile";
        trendSub = "0% dal primo acquisto";
        trendCls = "muted";
      } else {
        const pct = firstP > 0 ? (diffMinor / firstP) * 100 : 0;
        const sign = diffMinor > 0 ? "+" : "";
        trendVal = `${sign}${pct.toLocaleString("it-IT", { maximumFractionDigits: 1 })}%`;
        trendSub = `${sign}${money(diffMinor)} (${fmtShortIsoDate(pricedAsc[0].date)}\u2192${fmtShortIsoDate(pricedAsc[pricedAsc.length - 1].date)})`;
        trendCls = diffMinor < 0 ? "is-green" : "stats-txt-high";
      }
    }

    if (sf.selectedPricePointIdx < 0 || sf.selectedPricePointIdx >= pricedAsc.length) {
      sf.selectedPricePointIdx = pricedAsc.length - 1;
    }
    const selPt = pricedAsc[sf.selectedPricePointIdx] || null;

    // Legenda negozi unici sul grafico
    const legendStoresMap = new Map();
    let hasAnyPromo = false;
    for (const e of pricedAsc) {
      if (e.isPromo) hasAnyPromo = true;
      if (!legendStoresMap.has(e.storeKey)) {
        legendStoresMap.set(e.storeKey, e.store);
      }
    }
    const legendStores = [...legendStoresMap.values()];

    qDetEl.innerHTML = `
      <div class="price-history-card">
        <div class="price-history-head">
          <div>
            <div class="price-history-title">${selected.titleHtml}</div>
            <div class="muted small">${[selected.brand, selected.categoryName].filter(Boolean).map(esc).join(" \u00B7 ")}</div>
          </div>
          <button type="button" class="btn-link" id="clearStatsProdBtn">Cambia</button>
        </div>

        ${pricedAsc.length ? `
          <div class="stats-price-kpis">
            <div class="ph-kpi">
              <span class="ph-lbl">Minimo</span>
              <strong class="is-green tnum">${moneyPerUnit(minEntry.effectiveUnitPriceMinor, selected.unit)}</strong>
              <span class="ph-sub">${esc(minEntry.store.name)}</span>
            </div>
            <div class="ph-kpi">
              <span class="ph-lbl">Medio</span>
              <strong class="tnum">${moneyPerUnit(avgMinor, selected.unit)}</strong>
              <span class="ph-sub tnum">${pricedAsc.length} ${pricedAsc.length === 1 ? "prezzo" : "prezzi"}</span>
            </div>
            <div class="ph-kpi">
              <span class="ph-lbl">Massimo</span>
              <strong class="tnum">${moneyPerUnit(maxEntry.effectiveUnitPriceMinor, selected.unit)}</strong>
              <span class="ph-sub">${esc(maxEntry.store.name)}</span>
            </div>
            <div class="ph-kpi">
              <span class="ph-lbl">Variazione</span>
              <strong class="tnum ${trendCls}">${esc(trendVal)}</strong>
              <span class="ph-sub tnum">${esc(trendSub)}</span>
            </div>
          </div>

          ${selPt ? `
            <div class="stats-chart-inspector stats-price-inspector">
              <div class="stats-insp-main">
                <span class="stats-insp-date tnum">${fmtIsoDate(selPt.date)}</span>
                <span class="stats-insp-store">${selPt.store.isNone ? '<span class="it">Senza negozio</span>' : storeChipHtml(selPt.store, { defaultBold: true })}</span>
              </div>
              <div class="stats-insp-sub">
                <span class="tnum">
                  <strong class="${selPt.isPromo ? "is-promo-txt" : ""}">${moneyPerUnit(selPt.effectiveUnitPriceMinor, selected.unit)}</strong>
                  ${selPt.isPromo ? `<span class="is-green small"> Promo</span>` : ""}
                  ${selPt.isPromo && selPt.listUnitPriceMinor ? ` <span class="old-price-strike">${moneyPerUnit(selPt.listUnitPriceMinor, selected.unit)}</span>` : ""}
                </span>
                <button type="button" class="btn-link small" data-open-rec="${esc(selPt.receiptId)}">Apri scontrino</button>
              </div>
            </div>
          ` : ""}

          ${buildPriceLineChartSvg(pricedAsc, avgMinor, selected.unit, sf.selectedPricePointIdx)}

          ${(legendStores.length > 1 || hasAnyPromo) ? `
            <div class="stats-chart-legend">
              ${legendStores.map((st) => `
                <span class="stats-legend-item">
                  <span class="stats-legend-dot" style="background:${esc(st.bgColor || "#174f86")}"></span>
                  <span>${esc(st.name)}</span>
                </span>
              `).join("")}
              ${hasAnyPromo ? `
                <span class="stats-legend-item">
                  <span class="stats-legend-ring"></span>
                  <span>Promo</span>
                </span>
              ` : ""}
            </div>
          ` : ""}
        ` : `<div class="muted small" style="margin-bottom:10px">Nessun prezzo unitario registrato per questo articolo.</div>`}

        <div class="stats-ph-list-title">Storico acquisti (${selected.entries.length})</div>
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

    const pScroll = $("#statsPriceChartScroll");
    if (pScroll && pScroll.scrollWidth > pScroll.clientWidth) {
      pScroll.scrollLeft = pScroll.scrollWidth;
    }

    $("#clearStatsProdBtn")?.addEventListener("click", () => {
      sf.queryProductId = "";
      sf.selectedPricePointIdx = -1;
      renderQueryList();
      renderSelectedProductHistory();
    });
    qDetEl.querySelectorAll("[data-select-price-pt]").forEach((g) => {
      const pick = () => {
        sf.selectedPricePointIdx = Number(g.dataset.selectPricePt);
        renderSelectedProductHistory();
      };
      g.addEventListener("click", pick);
      g.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); }
      });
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
      : archivedProductsList.slice(0, 8);
    if (!list.length) {
      qResEl.innerHTML = `<div class="muted small" style="padding:8px 0">Nessun articolo trovato nello storico.</div>`;
      return;
    }
    qResEl.innerHTML = `
      ${!q ? `<div class="stats-suggest-kicker">Articoli più frequenti</div>` : ""}
      <div class="ph-suggest-list">${list.slice(0, 14).map((item) => `
        <button type="button" class="ph-suggest-row" data-pick-hist-prod="${esc(item.key)}">
          <div class="ph-suggest-main">
            <div class="ph-suggest-title">${item.titleHtml}</div>
            <div class="muted small">${[item.brand, `${item.entries.length} ${item.entries.length === 1 ? "acquisto" : "acquisti"}`].filter(Boolean).map(esc).join(" \u00B7 ")}</div>
          </div>
          <span class="step-arrow">${ICONS.chevronRight}</span>
        </button>
      `).join("")}</div>
    `;

    qResEl.querySelectorAll("[data-pick-hist-prod]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sf.queryProductId = btn.dataset.pickHistProd;
        sf.selectedPricePointIdx = -1;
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
    sf.selectedPricePointIdx = -1;
    statsAc.hide();
    renderQueryList();
    renderSelectedProductHistory();
  });
  qInp.addEventListener("input", () => {
    sf.queryProductSearch = qInp.value;
    if (sf.queryProductId) {
      sf.queryProductId = "";
      sf.selectedPricePointIdx = -1;
    }
    renderQueryList();
    renderSelectedProductHistory();
  });
  statsAc = attachSearchAutocomplete(qInp, {
    getCandidates: getStatsSearchCandidates,
    onApply: (val) => {
      sf.queryProductSearch = val;
      if (sf.queryProductId) {
        sf.queryProductId = "";
        sf.selectedPricePointIdx = -1;
      }
      renderQueryList();
      renderSelectedProductHistory();
    }
  });

  renderQueryList();
  renderSelectedProductHistory();
}

function openStatsFiltersSheet({ resolvedReceipts, storeEntries, catEntries, topReceiptNames, sf, df, evaluateReceipt, onApply }) {
  const draftStores = new Set(sf.storeKeys || []);
  const draftCats = new Set(sf.categoryKeys || []);
  let draftName = sf.receiptName || "";

  const countMatching = () => {
    const nq = searchNorm(draftName);
    let cnt = 0;
    for (const rec of resolvedReceipts) {
      const ev = evaluateReceipt(rec, {
        storeSet: draftStores,
        catSet: draftCats,
        nameQuery: nq,
        checkDate: true,
        dateObj: df
      });
      if (ev) cnt++;
    }
    return cnt;
  };

  const body = `<div class="stats-adv-sheet" id="statsAdvSheet"></div>`;

  modal("Filtri Statistiche", body, [
    {
      label: "Azzera",
      class: "btn-plain",
      action: () => {
        draftStores.clear();
        draftCats.clear();
        draftName = "";
        renderSheet();
      }
    },
    {
      id: "statsAdvApplyBtn",
      label: "Applica",
      class: "btn-primary",
      action: () => {
        sf.storeKeys = [...draftStores];
        sf.categoryKeys = [...draftCats];
        sf.receiptName = draftName.trim();
        closeModal(false);
        onApply();
      }
    }
  ], { alignTop: true, blueHeader: true, closeButton: true, backdropClose: false });

  const sheetEl = $("#statsAdvSheet");
  const applyBtn = $("#statsAdvApplyBtn");

  const syncApplyBadge = () => {
    if (!applyBtn) return;
    const cnt = countMatching();
    applyBtn.innerHTML = `<span class="df-apply-inner"><span>Applica</span><span class="df-apply-badge tnum">${cnt}</span></span>`;
  };

  const renderSheet = () => {
    if (!sheetEl) return;
    sheetEl.innerHTML = `
      <div class="stats-adv-group">
        <div class="stats-adv-group-head">
          <span class="stats-adv-label">Negozi</span>
          <span class="muted small">${draftStores.size ? `${draftStores.size} selezionati` : "Tutti"}</span>
        </div>
        <div class="stats-adv-chips">
          <button type="button" class="filter-chip${draftStores.size === 0 ? " active" : ""}" data-adv-store="__all__">Tutti</button>
          ${storeEntries.map((st) => {
            const isSel = draftStores.has(st.key);
            const hasCol = !st.isNone && storeHasColors(st);
            const dot = hasCol ? `<span class="stats-chip-dot" style="background:${esc(st.bgColor)}"></span>` : "";
            return `<button type="button" class="filter-chip${isSel ? " active" : ""}" data-adv-store="${esc(st.key)}">${dot}<span>${esc(st.name)}</span></button>`;
          }).join("")}
        </div>
      </div>

      <div class="stats-adv-group">
        <div class="stats-adv-group-head">
          <span class="stats-adv-label">Reparti</span>
          <span class="muted small">${draftCats.size ? `${draftCats.size} selezionati` : "Tutti"}</span>
        </div>
        <div class="stats-adv-chips stats-adv-chips-scroll">
          <button type="button" class="filter-chip${draftCats.size === 0 ? " active" : ""}" data-adv-cat="__all__">Tutti</button>
          ${catEntries.map((ct) => {
            const isSel = draftCats.has(ct.key);
            return `<button type="button" class="filter-chip${isSel ? " active" : ""}" data-adv-cat="${esc(ct.key)}">${esc(ct.name)}</button>`;
          }).join("")}
        </div>
      </div>

      <div class="stats-adv-group">
        <div class="stats-adv-group-head">
          <span class="stats-adv-label">Nome spesa</span>
          <span class="muted small">Note o lista origine</span>
        </div>
        <div class="search-wrap">
          <input type="search" id="statsAdvNameInput" class="search-input" maxlength="30" placeholder="Es. Spesa settimanale, Festa\u2026" autocomplete="off" value="${esc(draftName)}">
        </div>
        ${topReceiptNames.length ? `
          <div class="stats-adv-chips" style="margin-top:8px">
            ${topReceiptNames.map((n) => {
              const isAct = searchNorm(draftName) === searchNorm(n.label);
              return `<button type="button" class="filter-chip${isAct ? " active" : ""}" data-adv-name="${esc(n.label)}">${esc(n.label)} <span class="chip-cnt tnum">${n.count}</span></button>`;
            }).join("")}
          </div>
        ` : ""}
      </div>
    `;

    syncApplyBadge();

    sheetEl.querySelectorAll("[data-adv-store]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const k = btn.dataset.advStore;
        if (k === "__all__") draftStores.clear();
        else if (draftStores.has(k)) draftStores.delete(k);
        else draftStores.add(k);
        renderSheet();
      });
    });

    sheetEl.querySelectorAll("[data-adv-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const k = btn.dataset.advCat;
        if (k === "__all__") draftCats.clear();
        else if (draftCats.has(k)) draftCats.delete(k);
        else draftCats.add(k);
        renderSheet();
      });
    });

    const nameInp = $("#statsAdvNameInput");
    if (nameInp) {
      attachSearchClear(nameInp, () => {
        draftName = "";
        syncApplyBadge();
        sheetEl.querySelectorAll("[data-adv-name]").forEach((b) => b.classList.remove("active"));
      });
      nameInp.addEventListener("input", () => {
        draftName = nameInp.value;
        const curN = searchNorm(draftName);
        sheetEl.querySelectorAll("[data-adv-name]").forEach((b) => {
          b.classList.toggle("active", curN && searchNorm(b.dataset.advName) === curN);
        });
        syncApplyBadge();
      });
    }

    sheetEl.querySelectorAll("[data-adv-name]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = btn.dataset.advName || "";
        draftName = searchNorm(draftName) === searchNorm(val) ? "" : val;
        renderSheet();
      });
    });
  };

  renderSheet();
}
