// Calcoli, pricing centralizzato, formattazione importi/quantità, unità di misura, ricerca e colori
import { PROD_CONFEZIONE_UNITS, PROD_LENGTH_UNITS, PROD_SFUSO_UNITS, PROD_VOLUME_UNITS, PROD_WEIGHT_UNITS } from "./data.js";

export const $ = (s) => document.querySelector(s);

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function normHex6(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  return m ? `#${m[1].toUpperCase()}` : null;
}

export function autoTextColor(bgHex) {
  const h = normHex6(bgHex);
  if (!h) return "#000000";
  const n = parseInt(h.slice(1), 16);
  const toLin = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const lum = 0.2126 * toLin((n >> 16) & 255) + 0.7152 * toLin((n >> 8) & 255) + 0.0722 * toLin(n & 255);
  return lum > 0.179 ? "#000000" : "#FFFFFF";
}

export function isLightHex(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  if (!m) return true;
  const n = parseInt(m[1], 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) > 155;
}

export function storeHasColors(s) {
  return !!(s && (s.bgColor || s.textColor));
}

export function storeChipHtml(s, opts = {}) {
  const label = opts.text !== undefined ? opts.text : (s?.name ?? opts.fallback ?? "");
  if (!s || !storeHasColors(s)) {
    if (opts.defaultBold) return `<span class="store-chip-plain">${esc(label)}</span>`;
    return esc(label);
  }
  const bg = s.bgColor || "#eef3f6";
  const fg = s.textColor || autoTextColor(bg);
  const cls = opts.className ? `store-chip ${opts.className}` : "store-chip";
  return `<span class="${cls}" style="background-color:${esc(bg)};color:${esc(fg)}">${esc(label)}</span>`;
}

export function fitStoreChipLabels(root = document) {
  if (!root) return;
  const targets = [...root.querySelectorAll(".product-editor .store-price-row .store-chip, .product-editor .store-price-row .store-chip-plain, .assign-store-field .store-chip, .assign-store-field .dd-opt-name")];
  if (!targets.length) return;
  for (const el of targets) if (el.style.fontSize) el.style.fontSize = "";
  const needsFit = [];
  for (const el of targets) {
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    if (!cw || !ch) continue;
    const sw = el.scrollWidth;
    const sh = el.scrollHeight;
    if (sw > cw + 1 || sh > ch + 1) {
      const baseSize = parseFloat(getComputedStyle(el).fontSize) || 14;
      const ratio = Math.min(cw / Math.max(1, sw), ch / Math.max(1, sh));
      const est = Math.max(10.5, Math.floor(baseSize * ratio * 2) / 2);
      needsFit.push({ el, fs: est });
    }
  }
  for (const item of needsFit) item.el.style.fontSize = item.fs + "px";
  for (let pass = 0; pass < 3 && needsFit.length; pass++) {
    let stillOverflow = false;
    for (const item of needsFit) {
      if (item.fs > 10.5 && (item.el.scrollHeight > item.el.clientHeight + 1 || item.el.scrollWidth > item.el.clientWidth + 1)) {
        item.fs = Math.max(10.5, item.fs - 0.5);
        stillOverflow = true;
      }
    }
    if (!stillOverflow) break;
    for (const item of needsFit) item.el.style.fontSize = item.fs + "px";
  }
}

export function fitSingleLineTitles(root = document) {
  if (!root) return;
  const targets = [...root.querySelectorAll(".prod-row-title-1line, .list-page-title, .kpi-val-fit, .kpi-lbl-fit")];
  if (!targets.length) return;
  // Pass 1: reset only modified font sizes
  for (const el of targets) {
    if (el.style.fontSize) el.style.fontSize = "";
  }
  // Pass 2: batch read widths; skip elements that already fit (fast path)
  const overflowItems = [];
  for (const el of targets) {
    const cw = el.clientWidth;
    if (!cw) continue;
    const sw = el.scrollWidth;
    if (sw > cw) {
      const isListTitle = el.classList.contains("list-page-title");
      const isKpiFit = el.classList.contains("kpi-val-fit");
      const isKpiLblFit = el.classList.contains("kpi-lbl-fit");
      const minSize = isListTitle ? 11 : (isKpiFit ? 9.5 : (isKpiLblFit ? 8.5 : 6));
      const baseFs = parseFloat(getComputedStyle(el).fontSize) || (isListTitle ? 16.5 : (isKpiFit ? 15.5 : (isKpiLblFit ? 11.5 : 14)));
      const est = Math.max(minSize, Math.min(baseFs, Math.floor((baseFs * (cw / sw) * 0.99) * 4) / 4));
      overflowItems.push({ el, fs: est, minSize });
    }
  }
  if (!overflowItems.length) return;
  // Pass 3: batch write estimated sizes, then refine until every title fits completely on 1 line
  for (const item of overflowItems) item.el.style.fontSize = item.fs + "px";
  for (let pass = 0; pass < 16; pass++) {
    let anyChanged = false;
    for (const item of overflowItems) {
      const cw = item.el.clientWidth;
      const sw = item.el.scrollWidth;
      if (cw > 0 && item.fs > item.minSize && sw > cw) {
        const ratioFs = Math.floor((item.fs * (cw / sw)) * 4) / 4;
        const nextFs = Math.min(item.fs - 0.25, ratioFs);
        item.fs = Math.max(item.minSize, nextFs);
        anyChanged = true;
      }
    }
    if (!anyChanged) break;
    for (const item of overflowItems) item.el.style.fontSize = item.fs + "px";
  }
}

export const uuid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);

export const now = () => (/* @__PURE__ */ new Date()).toISOString();

export const norm = (s) => String(s ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("it");

export const searchNorm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("it");

export function searchRank(label, rawQuery) {
  const q = searchNorm(rawQuery);
  if (!q) return 0;
  const t = searchNorm(label);
  if (t.startsWith(q)) return 0;
  if (t.split(/[\s\-/'().,]+/).some((w) => w.startsWith(q))) return 1;
  if (t.includes(q)) return 2;
  return -1;
}

export function filterBySearch(list, rawQuery, getLabel) {
  const q = searchNorm(rawQuery);
  if (!q) return list;
  const ranked = [];
  for (let i = 0; i < list.length; i++) {
    const r = searchRank(getLabel(list[i]), q);
    if (r >= 0) ranked.push({ item: list[i], r, i });
  }
  ranked.sort((a, b) => (a.r - b.r) || (a.i - b.i));
  return ranked.map((x) => x.item);
}

export function applyDropdownSearch(container, rows, rawQuery, getLabel, opts = {}) {
  const q = searchNorm(rawQuery);
  const keepFirst = opts.keepFirst;
  const keepLast = opts.keepLast;
  const anchor = opts.insertBefore || null;
  let vis = 0;
  const items = rows.map((row, idx) => {
    if (row.dataset.origIdx === undefined) row.dataset.origIdx = String(idx);
    const origIdx = Number(row.dataset.origIdx);
    const pinnedFirst = !!(keepFirst && keepFirst(row));
    const pinnedLast = !pinnedFirst && !!(keepLast && keepLast(row));
    const rank = pinnedFirst ? -1 : (pinnedLast ? 99 : searchRank(getLabel(row), q));
    const hide = !!q && !pinnedFirst && !pinnedLast && rank < 0;
    row.hidden = hide;
    if (!hide && !pinnedFirst && !pinnedLast) vis++;
    const pinOrder = q ? (pinnedFirst ? -1 : (pinnedLast ? 1 : 0)) : (pinnedLast ? 1 : 0);
    return { row, rank: q ? rank : 0, origIdx, pinOrder };
  });
  items.sort((a, b) => (a.pinOrder - b.pinOrder) || (a.rank - b.rank) || (a.origIdx - b.origIdx));
  items.forEach(({ row }) => container.insertBefore(row, anchor));
  return vis;
}

export const money = (cents) => new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format((cents || 0) / 100);

export function moneyGrouped(cents) {
  const n = (cents || 0) / 100;
  const neg = n < 0;
  const fixed = Math.abs(n).toFixed(2);
  const [intPart, decPart] = fixed.split(".");
  const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${neg ? "-" : ""}${groupedInt},${decPart}\u00A0\u20AC`;
}

export const moneyPlain = (cents) => ((cents || 0) / 100).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const assignUnit = (u) => u === "pz." ? "pz" : u;

export function isConfezionePackaging(pOrPackaging, unit = null) {
  if (pOrPackaging && typeof pOrPackaging === "object") {
    if (pOrPackaging.packaging === "sfuso") return false;
    if (pOrPackaging.packaging === "confezione") return true;
    const u = pOrPackaging.unit;
    return !(u === "kg" || u === "lt" || u === "l" || u === "m");
  }
  if (pOrPackaging === "sfuso") return false;
  if (pOrPackaging === "confezione") return true;
  if (unit !== null) return !(unit === "kg" || unit === "lt" || unit === "l" || unit === "m");
  return false;
}

export function displayUnit(pOrUnit, packaging = null) {
  if (pOrUnit && typeof pOrUnit === "object") {
    return isConfezionePackaging(pOrUnit) ? "Cf" : assignUnit(pOrUnit.unit);
  }
  if (packaging !== null) {
    return packaging !== "sfuso" ? "Cf" : assignUnit(pOrUnit);
  }
  return assignUnit(pOrUnit);
}

export const moneyPerUnit = (cents, unitOrProduct, packaging = null) => `${((cents || 0) / 100).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} \u20AC/${displayUnit(unitOrProduct, packaging)}`;

export const numFmt = (n) => new Intl.NumberFormat("it-IT", { maximumFractionDigits: 3 }).format(n);

export const parseQty = (s) => {
  let x = String(s ?? "").trim().replace(/\s/g, "").replace(",", ".");
  if (!x || !Number.isFinite(Number(x))) return NaN;
  return Number(x);
};

// Calcolo centralizzato del prezzo effettivo di un articolo nella lista della spesa
export function buildPriceLookup(prices) {
  const map = new Map();
  for (const pr of (prices || [])) {
    map.set(`${pr.productId}|${pr.storeId}`, pr);
  }
  return map;
}

export function computeListItemPricing(item, priceLookup, quickUnitMinor = null) {
  const qty = Number(item?.quantity) || 0;
  const pr = item?.storeId && priceLookup ? priceLookup.get(`${item.productId}|${item.storeId}`) : null;
  const listUnitPriceMinor = pr ? pr.amountMinor : null;
  const listLineTotalMinor = listUnitPriceMinor !== null ? Math.round(listUnitPriceMinor * qty) : null;

  if (quickUnitMinor !== null && !Number.isNaN(quickUnitMinor)) {
    const lineTotalMinor = Math.round(quickUnitMinor * qty);
    return {
      listUnitPriceMinor: listUnitPriceMinor !== null ? listUnitPriceMinor : quickUnitMinor,
      effectiveUnitPriceMinor: quickUnitMinor,
      lineTotalMinor,
      listLineTotalMinor: listLineTotalMinor !== null ? listLineTotalMinor : lineTotalMinor,
      isPromo: listUnitPriceMinor !== null && quickUnitMinor !== listUnitPriceMinor,
      isFreeOffer: quickUnitMinor === 0,
      priceMissing: false
    };
  }

  if (item?.manualUnitPriceMinor !== undefined && item?.manualUnitPriceMinor !== null) {
    const eff = item.manualUnitPriceMinor;
    const lineTotalMinor = Math.round(eff * qty);
    return {
      listUnitPriceMinor,
      effectiveUnitPriceMinor: eff,
      lineTotalMinor,
      listLineTotalMinor,
      isPromo: listUnitPriceMinor !== null ? eff !== listUnitPriceMinor : true,
      isFreeOffer: eff === 0,
      priceMissing: false
    };
  }

  if (item?.manualAmountMinor !== undefined && item?.manualAmountMinor !== null) {
    const lineTotalMinor = item.manualAmountMinor;
    const eff = qty > 0 ? Math.round(lineTotalMinor / qty) : null;
    return {
      listUnitPriceMinor,
      effectiveUnitPriceMinor: eff,
      lineTotalMinor,
      listLineTotalMinor,
      isPromo: listLineTotalMinor !== null ? lineTotalMinor !== listLineTotalMinor : true,
      isFreeOffer: lineTotalMinor === 0,
      priceMissing: false
    };
  }

  if (listUnitPriceMinor !== null) {
    return {
      listUnitPriceMinor,
      effectiveUnitPriceMinor: listUnitPriceMinor,
      lineTotalMinor: listLineTotalMinor,
      listLineTotalMinor,
      isPromo: false,
      isFreeOffer: false,
      priceMissing: false
    };
  }

  return {
    listUnitPriceMinor: null,
    effectiveUnitPriceMinor: null,
    lineTotalMinor: 0,
    listLineTotalMinor: null,
    isPromo: false,
    isFreeOffer: false,
    priceMissing: true
  };
}

export function catOptionsFor(storeId, catList, routes) {
  let list = catList;
  if (storeId && storeId !== "__none__") {
    const ids = new Set(routes.filter((r) => r.storeId === storeId).map((r) => r.categoryId));
    list = catList.filter((c) => ids.has(c.id));
  }
  return [{ id: "", name: "Tutti i reparti" }, { id: "__none__", name: "Senza reparto" }].concat(list.map((c) => ({ id: c.id, name: c.name })));
}

export function productInStore(p, assoc, sid) {
  if (!sid) return true;
  if (sid === "__none__") return !assoc.some((a) => a.productId === p.id);
  return assoc.some((a) => a.productId === p.id && a.storeId === sid);
}

export function canonicalSavedItem(i, pMap, sMap) {
  if (!i || !pMap[i.productId]) return null;
  const sid = i.storeId && sMap[i.storeId] ? i.storeId : null;
  const mup = i.manualUnitPriceMinor !== undefined && i.manualUnitPriceMinor !== null ? Number(i.manualUnitPriceMinor) : null;
  const mam = i.manualAmountMinor !== undefined && i.manualAmountMinor !== null ? Number(i.manualAmountMinor) : null;
  return `${i.productId}|${sid || ""}|${Number(i.quantity)}|${mup ?? ""}|${mam ?? ""}`;
}

export function sanitizeIntInput(raw, max = 9999) {
  let s = String(raw ?? "").replace(/\D+/g, "");
  s = s.replace(/^0+/, "");
  const maxStr = String(max);
  if (s.length > maxStr.length) s = s.slice(0, maxStr.length);
  if (s && Number(s) > max) s = maxStr;
  return s;
}

export function sanitizeDecimalInput(raw, max = 9999, maxDecimals = 2) {
  const str = String(raw ?? "").replace(/\./g, ",").replace(/[^0-9,]/g, "");
  const firstComma = str.indexOf(",");
  let intPart = firstComma === -1 ? str : str.slice(0, firstComma);
  let decPart = firstComma === -1 ? null : str.slice(firstComma + 1).replace(/,/g, "");
  if (intPart === "" && decPart !== null) intPart = "0";
  intPart = intPart.replace(/^0+(?=\d)/, "");
  const maxInt = Math.floor(max);
  const maxIntStr = String(maxInt);
  if (intPart.length > maxIntStr.length) intPart = intPart.slice(0, maxIntStr.length);
  if (intPart && Number(intPart) > maxInt) intPart = maxIntStr;
  if (decPart !== null) {
    decPart = decPart.slice(0, maxDecimals);
    if (decPart && Number(`${intPart || 0}.${decPart}`) > max) {
      const maxDecPart = max > maxInt
        ? String(Math.round((max - maxInt) * Math.pow(10, maxDecimals))).padStart(maxDecimals, "0")
        : "0".repeat(maxDecimals);
      let clamped = "";
      for (let i = 0; i < decPart.length; i++) {
        const candidate = clamped + decPart[i];
        if (Number(`${intPart || 0}.${candidate}`) <= max) clamped = candidate;
        else {
          const fallbackDigit = maxDecPart[i] || "0";
          if (Number(`${intPart || 0}.${clamped}${fallbackDigit}`) <= max) clamped += fallbackDigit;
          break;
        }
      }
      decPart = clamped;
    }
    return `${intPart},${decPart}`;
  }
  return intPart;
}

export function bindNumericValidation(inp, modeOrFn) {
  if (!inp) return;
  const getMode = typeof modeOrFn === "function" ? modeOrFn : () => modeOrFn;
  const syncModeAttrs = () => {
    const m = getMode() || { type: "decimal", max: 9999, maxDecimals: 2 };
    inp.setAttribute("inputmode", m.type === "int" ? "numeric" : "decimal");
  };
  syncModeAttrs();
  inp._syncNumericMode = syncModeAttrs;
  if (inp.dataset.numValBound) return;
  inp.dataset.numValBound = "1";
  inp.addEventListener("input", () => {
    const m = getMode() || { type: "decimal", max: 9999, maxDecimals: 2 };
    const before = inp.value;
    const caret = inp.selectionStart;
    const after = m.type === "int"
      ? sanitizeIntInput(before, m.max ?? 9999)
      : sanitizeDecimalInput(before, m.max ?? 9999, m.maxDecimals ?? 2);
    if (after !== before) {
      inp.value = after;
      if (caret !== null) {
        const diff = before.length - after.length;
        const nextPos = Math.max(0, Math.min(after.length, caret - diff));
        try { inp.setSelectionRange(nextPos, nextPos); } catch (_) {}
      }
    }
  });
}

export function eurosFromInput(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/\u20AC|€/g, "").trim();
  if (s === "") return null;
  const normalized = s.replace(",", ".");
  if (!/^(?:\d{1,4}(?:\.\d{0,2})?|\.\d{1,2})$/.test(normalized)) return NaN;
  const n = Number(normalized);
  if (!Number.isFinite(n) || n < 0 || n > 9999.99) return NaN;
  return Math.round(n * 100);
}

export function qtyValid(q, unit, packaging = null) {
  const isInt = packaging !== null
    ? (packaging !== "sfuso" || unit === "pz" || unit === "pz.")
    : (unit === "pz" || unit === "pz.");
  if (!Number.isFinite(q)) return false;
  if (isInt) return Number.isInteger(q) && q >= 1 && q <= 9999;
  return q > 0 && q <= 9999 && Math.abs(Math.round(q * 1e3) - q * 1e3) < 1e-6;
}

export function fmtQtyUnit(q, u) {
  const n = Number(q);
  if (u === "pz" || u === "pz.") return String(Math.round(n));
  const d = u === "kg" ? 3 : 1;
  return n.toLocaleString("it-IT", { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function formatQty(q, u) {
  return u ? fmtQtyUnit(q, u) : numFmt(q);
}

export function quantityStepValue(q, unit, dir) {
  if (unit === "pz" || unit === "pz.") {
    const next = dir > 0 ? Math.max(1, Math.floor(q + 1e-8) + 1) : Math.max(1, Math.ceil(q - 1e-8) - 1);
    return Math.min(9999, next);
  }
  const k = unit === "lt" ? 2 : 10, sc = q * k, n = dir > 0 ? Math.floor(sc + 1e-8) + 1 : Math.ceil(sc - 1e-8) - 1;
  return Math.min(9999, Math.max(1 / k, Math.round(n) / k));
}

export function isWeightPackUnit(u) {
  return PROD_WEIGHT_UNITS.includes(u);
}

export function isVolumePackUnit(u) {
  return PROD_VOLUME_UNITS.includes(u);
}

export function isLengthPackUnit(u) {
  return PROD_LENGTH_UNITS.includes(u);
}

export function isPiecePackUnit(u) {
  return u === "pz";
}

export function salesUnitForPackaging(packaging, packUnit = "kg") {
  if (packaging !== "sfuso") return "pz";
  if (isPiecePackUnit(packUnit)) return "pz";
  if (isVolumePackUnit(packUnit)) return "lt";
  if (isLengthPackUnit(packUnit)) return "m";
  return "kg";
}

export function storesDescFor(packaging, packUnit = "kg") {
  if (packaging !== "sfuso") return "Attiva i negozi e inserisci il prezzo per confezione (\u20AC/Cf).";
  if (isPiecePackUnit(packUnit)) return "Attiva i negozi e inserisci il prezzo (\u20AC/pz).";
  if (isVolumePackUnit(packUnit)) return "Attiva i negozi e inserisci il prezzo (\u20AC/lt).";
  if (isLengthPackUnit(packUnit)) return "Attiva i negozi e inserisci il prezzo (\u20AC/m).";
  return "Attiva i negozi e inserisci il prezzo (\u20AC/kg).";
}

export function packQtyValid(q, packUnit = "kg") {
  if (!Number.isFinite(q) || q <= 0 || q > 9999) return false;
  if (isPiecePackUnit(packUnit)) return Number.isInteger(q) && q >= 1 && q <= 9999;
  return Math.abs(Math.round(q * 1e3) - q * 1e3) < 1e-6;
}

export function parsePackPieces(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  if (!/^\d+$/.test(s)) return NaN;
  const n = Number(s);
  if (!Number.isInteger(n) || n < 1 || n > 9999) return NaN;
  return n;
}

export function packPiecesValid(raw) {
  const n = parsePackPieces(raw);
  return n === null || (Number.isInteger(n) && n >= 1 && n <= 9999);
}

export function formatPackQtyValue(q) {
  const n = Number(q);
  if (!Number.isFinite(n) || n <= 0) return "";
  return n.toLocaleString("it-IT", { maximumFractionDigits: 3, useGrouping: false });
}

export function formatProductNetParts(packQtyRaw, packUnit, strictFormat = false, packaging = "confezione", packPiecesRaw = null) {
  const u = String(packUnit || "").trim();
  if (packaging === "sfuso") {
    return { piecesPart: "", netPart: u ? `@${u}` : "" };
  }
  const rawQ = String(packQtyRaw ?? "").trim();
  let qtyText = "";
  if (rawQ) {
    const q = parseQty(rawQ);
    if (strictFormat) {
      qtyText = formatPackQtyValue(q);
    } else if (/[.,]$/.test(rawQ)) {
      qtyText = rawQ.replace(".", ",");
    } else if (Number.isFinite(q) && q > 0) {
      qtyText = formatPackQtyValue(q);
    } else {
      qtyText = rawQ.replace(".", ",");
    }
  }
  const netPart = qtyText && u ? `${qtyText}${u}` : qtyText;
  const pcs = !isPiecePackUnit(u) ? parsePackPieces(packPiecesRaw) : null;
  const piecesPart = Number.isInteger(pcs) && pcs > 1 && pcs <= 9999 ? `${pcs}pz` : "";
  return { piecesPart, netPart };
}

export function composeProductDescription(itemName, brand, packQtyRaw, packUnit, strictFormat = false, packaging = "confezione", packPiecesRaw = null) {
  const n = String(itemName || "").trim().replace(/\s+/g, " ");
  const b = String(brand || "").trim().replace(/\s+/g, " ").toLocaleUpperCase("it");
  const { piecesPart, netPart } = formatProductNetParts(packQtyRaw, packUnit, strictFormat, packaging, packPiecesRaw);
  const qtyPart = [piecesPart, netPart].filter(Boolean).join(" ");
  return [n, b, qtyPart].filter(Boolean).join(" ");
}

export function formatTitleWithNetHtml(itemNameVal, netPartVal, isSfuso, piecesPartVal = "") {
  const n = String(itemNameVal || "").trim().replace(/\s+/g, " ");
  const pcs = String(piecesPartVal || "").trim();
  const left = [n, pcs].filter(Boolean).join(" ");
  const net = String(netPartVal || "").trim();
  if (!net) return esc(left);
  const netHtml = isSfuso ? `<span class="desc-net-sfuso">${esc(net)}</span>` : esc(net);
  return left ? `${esc(left)} \u00B7 ${netHtml}` : netHtml;
}

export function productDisplayParts(p) {
  if (!p) return { title: "", titleHtml: "", brand: "", isSfuso: false };
  if (p.packaging === "confezione" || p.packaging === "sfuso") {
    const f = extractProductFields(p);
    const isSfuso = f.packaging === "sfuso";
    const { piecesPart, netPart } = formatProductNetParts(isSfuso ? 1 : p.packQty, f.packUnit, true, f.packaging, f.packPieces);
    const left = [f.itemName, piecesPart].filter(Boolean).join(" ");
    const title = (left && netPart) ? `${left} \u00B7 ${netPart}` : (left || netPart || String(p.name || "").trim());
    const titleHtml = (left || netPart) ? formatTitleWithNetHtml(f.itemName, netPart, isSfuso, piecesPart) : esc(String(p.name || "").trim());
    const brand = String(f.brand || "").trim();
    return { title, titleHtml, brand, isSfuso };
  }
  const rawName = String(p.name || "").trim();
  const brand = String(p.brand || "").trim().replace(/\s+/g, " ").toLocaleUpperCase("it");
  return { title: rawName, titleHtml: esc(rawName), brand, isSfuso: false };
}

export function productSearchText(p) {
  const dp = productDisplayParts(p);
  const cleanTitle = dp.title.replace(/\s*\u00B7\s*/g, " ");
  return dp.brand ? `${cleanTitle} ${dp.brand}` : cleanTitle;
}

export function productAutocompleteCandidates(productsList) {
  const seen = new Map();
  const add = (val) => {
    const t = String(val || "").trim();
    if (!t) return;
    const k = searchNorm(t);
    if (k && !seen.has(k)) seen.set(k, t);
  };
  for (const p of (productsList || [])) {
    const f = extractProductFields(p);
    const dp = productDisplayParts(p);
    add(f.itemName || dp.title);
    if (dp.brand) add(dp.brand.toLocaleUpperCase("it"));
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "it", { sensitivity: "base" }));
}

export function extractProductFields(p) {
  if (!p) {
    return { isLegacy: false, itemName: "", brand: "", packaging: "confezione", packUnit: "g", packQtyStr: "", packPieces: null, packPiecesStr: "", legacyName: "" };
  }
  if (p.packaging === "confezione" || p.packaging === "sfuso") {
    const packaging = p.packaging;
    const rawU = p.packUnit === "l" ? "lt" : (p.packUnit === "pz." ? "pz" : p.packUnit);
    const packUnit = packaging === "sfuso"
      ? (PROD_SFUSO_UNITS.includes(rawU) ? rawU : (isVolumePackUnit(rawU) || p.unit === "lt" ? "lt" : (isLengthPackUnit(rawU) || p.unit === "m" ? "m" : (p.unit === "pz" || p.unit === "pz." ? "pz" : "kg"))))
      : (PROD_CONFEZIONE_UNITS.includes(rawU) ? rawU : "g");
    const packQtyStr = packaging === "sfuso"
      ? (isPiecePackUnit(packUnit) ? "1" : "1,000")
      : (Number.isFinite(Number(p.packQty)) && Number(p.packQty) > 0 ? formatPackQtyValue(Number(p.packQty)) : "");
    const rawPcs = packaging === "confezione" && !isPiecePackUnit(packUnit) ? parsePackPieces(p.packPieces) : null;
    const packPieces = Number.isInteger(rawPcs) && rawPcs >= 1 && rawPcs <= 9999 ? rawPcs : null;
    const packPiecesStr = packaging === "confezione" ? (isPiecePackUnit(packUnit) ? packQtyStr : (packPieces !== null ? String(packPieces) : "")) : "";
    return { isLegacy: false, itemName: p.itemName || "", brand: String(p.brand || "").toLocaleUpperCase("it"), packaging, packUnit, packQtyStr, packPieces, packPiecesStr, legacyName: "" };
  }
  const packaging = (p.unit === "kg" || p.unit === "lt" || p.unit === "l" || p.unit === "m") ? "sfuso" : "confezione";
  let packUnit = (p.unit === "lt" || p.unit === "l") ? "lt" : (p.unit === "m" ? "m" : (packaging === "confezione" ? "g" : "kg"));
  let itemName = String(p.name || "").trim();
  let packQtyStr = packaging === "sfuso" ? "1,000" : "";
  const m = /^(.*?)\s+(\d+(?:[.,]\d{1,3})?)\s*(kg|g|lt|l|cl|ml|cm|m|pz\.?)$/i.exec(itemName);
  if (m) {
    const uMatch = m[3].toLowerCase();
    const normU = uMatch === "l" ? "lt" : (uMatch === "pz." ? "pz" : uMatch);
    if (packaging === "confezione" || PROD_SFUSO_UNITS.includes(normU)) {
      const qVal = parseQty(m[2]);
      if (packQtyValid(qVal, normU)) {
        itemName = m[1].trim();
        packUnit = normU;
        if (packaging === "confezione") packQtyStr = formatPackQtyValue(qVal);
        else if (isPiecePackUnit(normU)) packQtyStr = "1";
      }
    }
  }
  return { isLegacy: true, itemName, brand: "", packaging, packUnit, packQtyStr, packPieces: null, packPiecesStr: "", legacyName: String(p.name || "").trim() };
}

export function packQtyPlaceholderFor(packUnit) {
  if (packUnit === "pz") return "Es. 6";
  if (packUnit === "g" || packUnit === "ml") return "Es. 500";
  if (packUnit === "cl") return "Es. 50";
  if (packUnit === "lt") return "Es. 0,5";
  if (packUnit === "m") return "Es. 25";
  if (packUnit === "cm") return "Es. 30";
  return "Es. 0,5";
}

export function formatCompactTabCount(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (n <= 999) return { text: String(n), isCompact: false };
  const tenths = Math.floor(n / 100);
  const whole = Math.floor(tenths / 10);
  const dec = tenths % 10;
  return { text: `${whole},${dec}k`, isCompact: n > 9999 };
}

// Ultimo prezzo unitario scontato (> 0) nello storico archiviato per singolo supermercato
export function buildArchivedPromoByStore(productId, archivedReceipts) {
  const map = new Map();
  if (!productId || !Array.isArray(archivedReceipts) || !archivedReceipts.length) return map;
  const sortedReceipts = [...archivedReceipts].sort((a, b) => {
    const da = String(a.purchaseDate || (a.archivedAt || "").slice(0, 10));
    const db = String(b.purchaseDate || (b.archivedAt || "").slice(0, 10));
    if (da !== db) return db.localeCompare(da);
    return String(b.archivedAt || "").localeCompare(String(a.archivedAt || ""));
  });
  for (const r of sortedReceipts) {
    if (!r.storeId || map.has(r.storeId)) continue;
    for (const it of (r.items || [])) {
      if (it.productId !== productId) continue;
      const eff = Number(it.effectiveUnitPriceMinor);
      if (
        it.isPromo &&
        !it.priceMissing &&
        it.effectiveUnitPriceMinor !== null &&
        it.effectiveUnitPriceMinor !== undefined &&
        Number.isFinite(eff) &&
        eff > 0
      ) {
        map.set(r.storeId, eff);
        break;
      }
    }
  }
  return map;
}

export function resolveArchivedPromoMinor(archivedPromoByStore, storeId, listMinor = null) {
  if (!storeId || !archivedPromoByStore) return null;
  const promoMinor = archivedPromoByStore.get(storeId);
  if (promoMinor === undefined || promoMinor === null || !Number.isFinite(promoMinor) || promoMinor <= 0) {
    return null;
  }
  if (listMinor !== null && listMinor !== undefined && !Number.isNaN(listMinor) && promoMinor >= listMinor) {
    return null;
  }
  return promoMinor;
}

