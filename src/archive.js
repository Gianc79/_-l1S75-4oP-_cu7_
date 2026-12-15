// Archivio spese (Scontrini), dettaglio scontrino con modifica articoli, selezione multipla Sposta/Copia/Rimuovi, salvataggio esplicito e wizard archiviazione (v. 2.09)
import { state } from "./state.js";
import { ICONS, PENCIL_SVG, SVG_FILTER_CLEAR, TRASH_OFFICE } from "./data.js";
import { $, assignUnit, bindNumericValidation, buildPriceLookup, computeListItemPricing, esc, eurosFromInput, extractProductFields, filterBySearch, fitSingleLineTitles, fmtQtyUnit, formatProductNetParts, formatTitleWithNetHtml, isConfezionePackaging, isPiecePackUnit, money, moneyGrouped, moneyPerUnit, norm, now, parsePackPieces, parseQty, productDisplayParts, qtyValid, quantityStepValue, searchNorm, storeChipHtml, storeHasColors, uuid } from "./calculations.js";
import { activeItems, allStoresSorted, delOne, getAll, getOne, putOne, txDone } from "./storage.js";
import { alertDiscountPriceInvalid, attachSearchClear, bindSwipeDelete, bulkSelectBarHtml, closeModal, confirmDialog, customDropdown, getAppScrollTop, goBack, modal, releaseModalKeyboard, resetGlobalInputUndoBaseline, selectAllOnFocus, setAppScrollTop, setPage, showToast, showUndoToast, swipeWrap, syncBulkSelectBarUI, updateHeader, updateScrollTopButton, wireCustomDropdown } from "./ui.js";
import { currentSavedListId } from "./history.js";
import { openProductPickerModal } from "./picker.js";
import { openProductForm } from "./products.js";
import { render } from "./router.js";
import { exportFilteredArchive } from "./archiveExport.js";
import { openCascadeFiltersSheet } from "./filtersSheet.js";

const ADJUSTMENT_PRESETS = {
  add: [
    "Arrotondamento in eccesso",
    "Borse/Sacchetti spesa",
    "Cauzioni",
    "Consegna a domicilio",
    "Contributo per ritiro premi",
    "Sacchetti ortofrutta",
    "Servizi extra"
  ],
  deduct: [
    "Arrotondamento in difetto",
    "Buoni Fedelt\xE0",
    "Buoni Pasto",
    "Resi",
    "Sconto generale"
  ]
};

const IT_MONTHS = [
  "Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno",
  "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"
];

export function todayIsoDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function receiptIsoDate(r) {
  if (typeof r?.purchaseDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.purchaseDate)) return r.purchaseDate;
  if (r?.archivedAt) {
    const dt = new Date(r.archivedAt);
    if (!Number.isNaN(dt.getTime())) {
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    }
  }
  return "";
}

export function fmtIsoDate(isoDate, fallbackIsoTs) {
  if (typeof isoDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    const [y, m, d] = isoDate.split("-");
    return `${d}/${m}/${y}`;
  }
  const dt = new Date(fallbackIsoTs || Date.now());
  return dt.toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function fmtShortIsoDate(isoDate) {
  if (typeof isoDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    const [y, m, d] = isoDate.split("-");
    return `${d}/${m}/${y.slice(-2)}`;
  }
  return fmtIsoDate(isoDate);
}

function parseItDateToIso(str) {
  const raw = String(str || "").trim();
  if (!raw) return null;
  let d, m, y;
  const sep = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(raw);
  if (sep) {
    d = Number(sep[1]);
    m = Number(sep[2]);
    y = Number(sep[3]);
  } else {
    const compact = /^(\d{2})(\d{2})(\d{4})$/.exec(raw);
    if (!compact) return null;
    d = Number(compact[1]);
    m = Number(compact[2]);
    y = Number(compact[3]);
  }
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function receiptDuplicateSignature(r) {
  const iso = receiptIsoDate(r);
  const storeKey = r?.storeId ? `id:${r.storeId}` : `snap:${norm(r?.storeNameSnapshot || "")}`;
  const noteKey = norm(r?.note || "");
  const itemsKey = (Array.isArray(r?.items) ? r.items : []).map((it) => [
    it.productId || `snap:${norm(it.productNameSnapshot || "")}`,
    Number(it.quantity) || 0,
    it.priceMissing ? "1" : "0",
    it.effectiveUnitPriceMinor ?? "",
    it.lineTotalMinor ?? "",
    it.isPromo ? "1" : "0"
  ].join("|")).sort();
  return JSON.stringify({ iso, storeKey, noteKey, itemsKey });
}

function normalizeSnapshotPackUnit(u) {
  const raw = String(u || "").trim().toLowerCase();
  if (raw === "l") return "lt";
  if (raw === "pz.") return "pz";
  return raw || "pz";
}

function sortReceiptsDesc(list) {
  return [...list].sort((a, b) => {
    const da = String(a.purchaseDate || (a.archivedAt || "").slice(0, 10));
    const db = String(b.purchaseDate || (b.archivedAt || "").slice(0, 10));
    if (da !== db) return db.localeCompare(da);
    return String(b.archivedAt || "").localeCompare(String(a.archivedAt || ""));
  });
}

function formatReceiptItemNameHtml(name) {
  return esc(name).replace(/(@(?:kg|g|lt|l|cl|ml|cm|m|pz\.?))(?=\s|$)/gi, '<span class="desc-net-sfuso">$1</span>');
}

export function extractSnapshotParts(it) {
  if (!it) {
    return { itemName: "Articolo", packaging: "confezione", packUnit: "pz", packQty: null, packPieces: null, netPart: "" };
  }
  if (it.itemNameSnapshot !== undefined) {
    const itemName = String(it.itemNameSnapshot || "").trim() || "Articolo";
    const packaging = it.packagingSnapshot === "sfuso" ? "sfuso" : "confezione";
    const packUnit = normalizeSnapshotPackUnit(it.packUnitSnapshot || it.unitSnapshot || "pz");
    const packQty = packaging === "sfuso"
      ? 1
      : (Number.isFinite(Number(it.packQtySnapshot)) && Number(it.packQtySnapshot) > 0 ? Math.round(Number(it.packQtySnapshot) * 1e3) / 1e3 : null);
    const rawPcs = packaging === "confezione" && !isPiecePackUnit(packUnit) ? parsePackPieces(it.packPiecesSnapshot) : null;
    const packPieces = Number.isInteger(rawPcs) && rawPcs > 1 && rawPcs <= 9999 ? rawPcs : null;
    const { netPart } = formatProductNetParts(packaging === "sfuso" ? 1 : packQty, packUnit, true, packaging, null);
    return { itemName, packaging, packUnit, packQty, packPieces, netPart };
  }
  const rawTitle = String(it.productNameSnapshot || "").trim();
  const dotParts = rawTitle.split(/\s*\u00B7\s*/);
  if (dotParts.length >= 2) {
    const netPart = dotParts[dotParts.length - 1].trim();
    const leftRaw = dotParts.slice(0, -1).join(" \u00B7 ").trim();
    let itemName = leftRaw || "Articolo";
    let packPieces = null;
    const pcsMatch = /^(.*?)\s+(\d+)pz$/i.exec(leftRaw);
    if (pcsMatch && pcsMatch[1].trim()) {
      const n = Number(pcsMatch[2]);
      if (Number.isInteger(n) && n > 1 && n <= 9999) {
        itemName = pcsMatch[1].trim();
        packPieces = n;
      }
    }
    const sfusoMatch = /^@(kg|g|lt|l|cl|ml|cm|m|pz\.?)$/i.exec(netPart);
    if (sfusoMatch) {
      const packUnit = normalizeSnapshotPackUnit(sfusoMatch[1]);
      return { itemName, packaging: "sfuso", packUnit, packQty: 1, packPieces: null, netPart: `@${packUnit}` };
    }
    const confMatch = /^(\d+(?:[.,]\d{1,3})?)(kg|g|lt|l|cl|ml|cm|m|pz\.?)$/i.exec(netPart);
    if (confMatch) {
      const packQty = parseQty(confMatch[1]);
      const packUnit = normalizeSnapshotPackUnit(confMatch[2]);
      const validQty = Number.isFinite(packQty) && packQty > 0 ? Math.round(packQty * 1e3) / 1e3 : null;
      return {
        itemName,
        packaging: "confezione",
        packUnit,
        packQty: validQty,
        packPieces: isPiecePackUnit(packUnit) ? null : packPieces,
        netPart
      };
    }
    const fallbackPackaging = it.packagingSnapshot === "sfuso" ? "sfuso" : (it.packagingSnapshot === "confezione" ? "confezione" : (isConfezionePackaging(null, it.unitSnapshot) ? "confezione" : "sfuso"));
    const fallbackUnit = normalizeSnapshotPackUnit(it.unitSnapshot || "pz");
    return { itemName, packaging: fallbackPackaging, packUnit: fallbackUnit, packQty: fallbackPackaging === "sfuso" ? 1 : null, packPieces, netPart };
  }
  const fallbackPackaging = it.packagingSnapshot === "sfuso" ? "sfuso" : (it.packagingSnapshot === "confezione" ? "confezione" : (isConfezionePackaging(null, it.unitSnapshot) ? "confezione" : "sfuso"));
  const fallbackUnit = normalizeSnapshotPackUnit(it.unitSnapshot || "pz");
  return {
    itemName: rawTitle || "Articolo",
    packaging: fallbackPackaging,
    packUnit: fallbackUnit,
    packQty: fallbackPackaging === "sfuso" ? 1 : null,
    packPieces: null,
    netPart: ""
  };
}

export function resolveReceiptStore(receipt, sMap = null) {
  const liveStore = receipt?.storeId && sMap ? sMap[receipt.storeId] : null;
  if (liveStore) {
    return {
      storeId: liveStore.id,
      name: liveStore.name,
      bgColor: liveStore.bgColor || null,
      textColor: liveStore.textColor || null,
      isNone: false,
      isLive: true
    };
  }
  const rawSnap = receipt?.storeNameSnapshot || "";
  const isNone = !receipt?.storeId && (!rawSnap || rawSnap === "Senza negozio" || rawSnap === "Senza supermercato");
  const snapName = isNone ? "Senza negozio" : rawSnap;
  return {
    storeId: receipt?.storeId || null,
    name: snapName,
    bgColor: receipt?.storeBgColorSnapshot || null,
    textColor: receipt?.storeTextColorSnapshot || null,
    isNone,
    isLive: false
  };
}

export function resolveReceiptItem(it, pMap = null, cMap = null) {
  const snap = extractSnapshotParts(it);
  const liveProd = it?.productId && pMap ? pMap[it.productId] : null;
  if (liveProd) {
    const lf = extractProductFields(liveProd);
    const itemName = (lf.itemName || liveProd.name || snap.itemName || "Articolo").trim();
    const brand = String((lf.isLegacy ? (liveProd.brand || it?.productBrandSnapshot) : lf.brand) || "").trim();
    const isSfuso = snap.packaging === "sfuso";
    const bothConfezione = !isSfuso && lf.packaging === "confezione";
    const livePackUnit = normalizeSnapshotPackUnit(lf.packUnit);
    const confUnitChanged = bothConfezione && livePackUnit !== snap.packUnit;

    let effectivePackUnit = snap.packUnit;
    let effectivePackQty = snap.packQty;
    let netPart = snap.netPart;
    if (confUnitChanged) {
      effectivePackUnit = livePackUnit;
      const rawLiveQty = Number.isFinite(Number(liveProd.packQty)) && Number(liveProd.packQty) > 0
        ? Math.round(Number(liveProd.packQty) * 1e3) / 1e3
        : (lf.packQtyStr ? parseQty(lf.packQtyStr) : null);
      const validLiveQty = Number.isFinite(rawLiveQty) && rawLiveQty > 0
        ? Math.round(rawLiveQty * 1e3) / 1e3
        : null;
      effectivePackQty = isPiecePackUnit(effectivePackUnit)
        ? validLiveQty
        : (validLiveQty !== null ? validLiveQty : snap.packQty);
      netPart = formatProductNetParts(effectivePackQty, effectivePackUnit, true, "confezione", null).netPart;
    }

    let effectivePackPieces = null;
    if (!isSfuso && !isPiecePackUnit(effectivePackUnit)) {
      if (bothConfezione && !isPiecePackUnit(livePackUnit)) {
        effectivePackPieces = Number.isInteger(lf.packPieces) && lf.packPieces > 1 && lf.packPieces <= 9999 ? lf.packPieces : null;
      } else {
        effectivePackPieces = snap.packPieces;
      }
    }
    const piecesPart = effectivePackPieces ? `${effectivePackPieces}pz` : "";
    const left = [itemName, piecesPart].filter(Boolean).join(" ");
    const resolvedTitle = (left && netPart)
      ? `${left} \u00B7 ${netPart}`
      : (left || netPart || it.productNameSnapshot || "Articolo");
    const resolvedTitleHtml = (left || netPart)
      ? formatTitleWithNetHtml(itemName, netPart, isSfuso, piecesPart)
      : formatReceiptItemNameHtml(it.productNameSnapshot || "Articolo");
    const liveCat = liveProd.categoryId && cMap ? cMap[liveProd.categoryId] : null;
    return {
      ...it,
      resolvedTitle,
      resolvedTitleHtml,
      resolvedItemName: itemName,
      resolvedBrand: brand,
      resolvedPackUnit: effectivePackUnit,
      resolvedPackQty: effectivePackQty,
      resolvedPackPieces: effectivePackPieces,
      resolvedCategoryId: liveCat ? liveCat.id : null,
      resolvedCategoryName: liveCat ? liveCat.name : "Senza reparto",
      categoryIsNone: !liveCat,
      isLiveProduct: true
    };
  }
  const title = it?.productNameSnapshot || "Articolo";
  const brand = String(it?.productBrandSnapshot || "").trim();
  const liveCat = it?.categoryId && cMap ? cMap[it.categoryId] : null;
  const resolvedCategoryName = liveCat ? liveCat.name : (it?.categoryNameSnapshot || "Senza reparto");
  const categoryIsNone = liveCat ? false : (!it?.categoryNameSnapshot || it.categoryNameSnapshot === "Senza reparto");
  return {
    ...it,
    resolvedTitle: title,
    resolvedTitleHtml: formatReceiptItemNameHtml(title),
    resolvedItemName: snap.itemName,
    resolvedBrand: brand,
    resolvedPackUnit: snap.packUnit,
    resolvedPackQty: snap.packQty,
    resolvedPackPieces: snap.packPieces,
    resolvedCategoryId: liveCat ? liveCat.id : (it?.categoryId || null),
    resolvedCategoryName,
    categoryIsNone,
    isLiveProduct: false
  };
}

export function sortResolvedReceiptItems(resolvedItems, storeId, sMap, routes = []) {
  if (!Array.isArray(resolvedItems) || resolvedItems.length <= 1) return resolvedItems || [];
  const hasLiveStore = !!(storeId && sMap && sMap[storeId]);
  if (storeId && !hasLiveStore) return [...resolvedItems];
  const routePosition = (sid, catId) => {
    if (!sid || !catId) return 99999;
    return routes.find((r) => r.storeId === sid && r.categoryId === catId)?.position ?? 99999;
  };
  return [...resolvedItems].sort((a, b) => {
    if (hasLiveStore) {
      const d = routePosition(storeId, a.resolvedCategoryId) - routePosition(storeId, b.resolvedCategoryId);
      if (d) return d;
    }
    const ca = a.categoryIsNone ? "" : (a.resolvedCategoryName || "");
    const cb = b.categoryIsNone ? "" : (b.resolvedCategoryName || "");
    return ca.localeCompare(cb, "it", { sensitivity: "base" }) ||
      (a.resolvedTitle || "").localeCompare(b.resolvedTitle || "", "it", { sensitivity: "base" });
  });
}

function productOrphanMatchKey({ itemName, brand, packaging, packUnit, packQty, fallbackTitle = "" }) {
  const pack = packaging === "sfuso" ? "sfuso" : "confezione";
  const u = normalizeSnapshotPackUnit(packUnit);
  const q = pack === "sfuso"
    ? "1"
    : (Number.isFinite(Number(packQty)) && Number(packQty) > 0 ? String(Math.round(Number(packQty) * 1e3) / 1e3) : "");
  const nName = norm(itemName);
  const nBrand = norm(brand);
  if (!q && fallbackTitle) return `legacy|${norm(fallbackTitle)}|${nBrand}|${pack}|${u}`;
  return `${nName}|${nBrand}|${pack}|${u}|${q}`;
}

export async function countArchivedReceiptsForProduct(productId) {
  if (!productId) return 0;
  const receipts = await getAll("archivedReceipts");
  let count = 0;
  for (const r of receipts) {
    if ((r.items || []).some((it) => it.productId === productId)) count++;
  }
  return count;
}

export async function countArchivedReceiptsForCategory(categoryId) {
  if (!categoryId) return 0;
  const [receipts, products] = await Promise.all([getAll("archivedReceipts"), getAll("products")]);
  const pMap = Object.fromEntries(products.map((p) => [p.id, p]));
  let count = 0;
  for (const r of receipts) {
    const hit = (r.items || []).some((it) => {
      const liveProd = it.productId ? pMap[it.productId] : null;
      const effCatId = liveProd ? (liveProd.categoryId || null) : (it.categoryId || null);
      return effCatId === categoryId;
    });
    if (hit) count++;
  }
  return count;
}

export async function countArchivedReceiptsForStore(storeId) {
  if (!storeId) return 0;
  const receipts = await getAll("archivedReceipts");
  return receipts.filter((r) => r.storeId === storeId).length;
}

export function prepareFrozenReceiptsForProductDelete(productIdsSet, pMap, cMap, receipts) {
  if (!productIdsSet || !productIdsSet.size) return [];
  const modified = [];
  for (const r of receipts) {
    let changed = false;
    const nextItems = (r.items || []).map((it) => {
      if (!it.productId || !productIdsSet.has(it.productId)) return it;
      const res = resolveReceiptItem(it, pMap, cMap);
      changed = true;
      return {
        ...it,
        productNameSnapshot: res.resolvedTitle,
        itemNameSnapshot: res.resolvedItemName,
        productBrandSnapshot: res.resolvedBrand,
        categoryId: res.resolvedCategoryId,
        categoryNameSnapshot: res.resolvedCategoryName,
        packUnitSnapshot: res.resolvedPackUnit,
        packQtySnapshot: res.resolvedPackQty,
        packPiecesSnapshot: res.resolvedPackPieces
      };
    });
    if (changed) modified.push({ ...r, items: nextItems });
  }
  return modified;
}

export function prepareFrozenReceiptsForCategoryDelete(categoryIdsSet, pMap, cMap, receipts) {
  if (!categoryIdsSet || !categoryIdsSet.size) return [];
  const modified = [];
  for (const r of receipts) {
    let changed = false;
    const nextItems = (r.items || []).map((it) => {
      const liveProd = it.productId ? pMap[it.productId] : null;
      const effCatId = liveProd ? (liveProd.categoryId || null) : (it.categoryId || null);
      if (effCatId && categoryIdsSet.has(effCatId)) {
        const catName = cMap[effCatId]?.name || it.categoryNameSnapshot || "Senza reparto";
        if (it.categoryId !== effCatId || it.categoryNameSnapshot !== catName) {
          changed = true;
          return { ...it, categoryId: effCatId, categoryNameSnapshot: catName };
        }
      } else if (liveProd && it.categoryId && categoryIdsSet.has(it.categoryId)) {
        const liveCatName = liveProd.categoryId && cMap[liveProd.categoryId] ? cMap[liveProd.categoryId].name : "Senza reparto";
        changed = true;
        return { ...it, categoryId: liveProd.categoryId || null, categoryNameSnapshot: liveCatName };
      }
      return it;
    });
    if (changed) modified.push({ ...r, items: nextItems });
  }
  return modified;
}

export function prepareFrozenReceiptsForStoreDelete(storeIdsSet, pMap, cMap, sMap, routes, receipts) {
  if (!storeIdsSet || !storeIdsSet.size) return [];
  const modified = [];
  for (const r of receipts) {
    if (!r.storeId || !storeIdsSet.has(r.storeId)) continue;
    const st = sMap[r.storeId];
    if (!st) continue;
    const rawItems = Array.isArray(r.items) ? r.items : [];
    const indexed = rawItems.map((it) => ({ raw: it, resolved: resolveReceiptItem(it, pMap, cMap) }));
    const routePosition = (sid, catId) => {
      if (!sid || !catId) return 99999;
      return routes.find((rt) => rt.storeId === sid && rt.categoryId === catId)?.position ?? 99999;
    };
    indexed.sort((a, b) => {
      const d = routePosition(st.id, a.resolved.resolvedCategoryId) - routePosition(st.id, b.resolved.resolvedCategoryId);
      if (d) return d;
      const ca = a.resolved.categoryIsNone ? "" : (a.resolved.resolvedCategoryName || "");
      const cb = b.resolved.categoryIsNone ? "" : (b.resolved.resolvedCategoryName || "");
      return ca.localeCompare(cb, "it", { sensitivity: "base" }) ||
        (a.resolved.resolvedTitle || "").localeCompare(b.resolved.resolvedTitle || "", "it", { sensitivity: "base" });
    });
    const nextItems = indexed.map(({ raw }) => ({ ...raw, storeNameSnapshot: st.name }));
    modified.push({
      ...r,
      storeNameSnapshot: st.name,
      storeBgColorSnapshot: st.bgColor || null,
      storeTextColorSnapshot: st.textColor || null,
      items: nextItems
    });
  }
  return modified;
}

export function findOrphanProductMatch({ itemName, brand, packaging, packUnit, packQty }, existingProducts, receipts) {
  const liveIds = new Set(existingProducts.map((p) => p.id));
  const targetKey = productOrphanMatchKey({ itemName, brand, packaging, packUnit, packQty });
  const sorted = sortReceiptsDesc(receipts);
  const matchedReceiptIds = new Set();
  const orphanIds = [];
  const seenOrphan = new Set();
  for (const r of sorted) {
    for (const it of (r.items || [])) {
      if (!it.productId || liveIds.has(it.productId)) continue;
      const snap = extractSnapshotParts(it);
      const itemKey = productOrphanMatchKey({
        itemName: snap.itemName,
        brand: it.productBrandSnapshot || "",
        packaging: snap.packaging,
        packUnit: snap.packUnit,
        packQty: snap.packQty,
        fallbackTitle: it.productNameSnapshot || ""
      });
      if (itemKey === targetKey) {
        matchedReceiptIds.add(r.id);
        if (!seenOrphan.has(it.productId)) {
          seenOrphan.add(it.productId);
          orphanIds.push(it.productId);
        }
      }
    }
  }
  if (!matchedReceiptIds.size || !orphanIds.length) return null;
  return { primaryId: orphanIds[0], orphanIds, receiptCount: matchedReceiptIds.size };
}

export function findOrphanCategoryMatch(name, existingCategories, receipts) {
  const liveIds = new Set(existingCategories.map((c) => c.id));
  const targetNorm = norm(name);
  if (!targetNorm) return null;
  const sorted = sortReceiptsDesc(receipts);
  const matchedReceiptIds = new Set();
  const orphanIds = [];
  const seenOrphan = new Set();
  const productIds = new Set();
  for (const r of sorted) {
    for (const it of (r.items || [])) {
      if (!it.categoryId || liveIds.has(it.categoryId)) continue;
      if (norm(it.categoryNameSnapshot) === targetNorm) {
        matchedReceiptIds.add(r.id);
        if (!seenOrphan.has(it.categoryId)) {
          seenOrphan.add(it.categoryId);
          orphanIds.push(it.categoryId);
        }
        if (it.productId) productIds.add(it.productId);
      }
    }
  }
  if (!matchedReceiptIds.size || !orphanIds.length) return null;
  return { primaryId: orphanIds[0], orphanIds, receiptCount: matchedReceiptIds.size, productIds: [...productIds] };
}

export function findOrphanStoreMatch(name, existingStores, receipts) {
  const liveIds = new Set(existingStores.map((s) => s.id));
  const targetNorm = norm(name);
  if (!targetNorm) return null;
  const sorted = sortReceiptsDesc(receipts);
  const matchedReceiptIds = new Set();
  const orphanIds = [];
  const seenOrphan = new Set();
  let bgColor = null;
  let textColor = null;
  for (const r of sorted) {
    if (!r.storeId || liveIds.has(r.storeId)) continue;
    if (norm(r.storeNameSnapshot) === targetNorm) {
      matchedReceiptIds.add(r.id);
      if (!seenOrphan.has(r.storeId)) {
        seenOrphan.add(r.storeId);
        orphanIds.push(r.storeId);
      }
      if (!bgColor && r.storeBgColorSnapshot) bgColor = r.storeBgColorSnapshot;
      if (!textColor && r.storeTextColorSnapshot) textColor = r.storeTextColorSnapshot;
    }
  }
  if (!matchedReceiptIds.size || !orphanIds.length) return null;
  return { primaryId: orphanIds[0], orphanIds, receiptCount: matchedReceiptIds.size, bgColor, textColor };
}

export async function promptArchiveRelink({ entityLabel, entityName, receiptCount }) {
  const speseTxt = receiptCount === 1 ? "1 spesa archiviata" : `${receiptCount} spese archiviate`;
  return await confirmDialog(
    "Ricollega storico spese",
    `${entityLabel} <strong>${esc(entityName)}</strong> risulta presente in <strong>${speseTxt}</strong>.<br><br>Vuoi ricollegarlo allo storico per mantenere unite le statistiche?`,
    "Ricollega",
    { overlay: true, cancelFirst: true, confirmClass: "btn-primary", cancelLabel: "Crea separato", backdropClose: false }
  );
}

export function deleteStaleTombstonesInTx(tx, entityType, entityIds, allTombstones) {
  if (!entityIds || !entityIds.length) return;
  const idSet = new Set(entityIds);
  const os = tx.objectStore("tombstones");
  for (const t of allTombstones) {
    if (t.entityType === entityType && idSet.has(t.entityId)) os.delete(t.id);
  }
}

export function unifyOrphanProductIdsInTx(tx, primaryId, orphanIds, receipts) {
  if (!orphanIds || orphanIds.length <= 1) return;
  const otherSet = new Set(orphanIds.filter((id) => id !== primaryId));
  if (!otherSet.size) return;
  const os = tx.objectStore("archivedReceipts");
  for (const r of receipts) {
    let changed = false;
    const nextItems = (r.items || []).map((it) => {
      if (it.productId && otherSet.has(it.productId)) {
        changed = true;
        return { ...it, productId: primaryId };
      }
      return it;
    });
    if (changed) os.put({ ...r, items: nextItems });
  }
}

export function unifyOrphanCategoryIdsInTx(tx, primaryId, orphanIds, receipts) {
  if (!orphanIds || orphanIds.length <= 1) return;
  const otherSet = new Set(orphanIds.filter((id) => id !== primaryId));
  if (!otherSet.size) return;
  const os = tx.objectStore("archivedReceipts");
  for (const r of receipts) {
    let changed = false;
    const nextItems = (r.items || []).map((it) => {
      if (it.categoryId && otherSet.has(it.categoryId)) {
        changed = true;
        return { ...it, categoryId: primaryId };
      }
      return it;
    });
    if (changed) os.put({ ...r, items: nextItems });
  }
}

export function unifyOrphanStoreIdsInTx(tx, primaryId, orphanIds, receipts) {
  if (!orphanIds || orphanIds.length <= 1) return;
  const otherSet = new Set(orphanIds.filter((id) => id !== primaryId));
  if (!otherSet.size) return;
  const os = tx.objectStore("archivedReceipts");
  for (const r of receipts) {
    if (r.storeId && otherSet.has(r.storeId)) {
      const nextItems = (r.items || []).map((it) => (it.storeId && otherSet.has(it.storeId) ? { ...it, storeId: primaryId } : it));
      os.put({ ...r, storeId: primaryId, items: nextItems });
    }
  }
}

export function computeReceiptTotals(receipt) {
  const items = Array.isArray(receipt?.items) ? receipt.items : [];
  const adjustments = Array.isArray(receipt?.adjustments) ? receipt.adjustments : [];
  let itemsSubtotalMinor = 0;
  let listTotalMinor = 0;
  let promoSavingsMinor = 0;
  let missingPricesCount = 0;
  let hasListBaseline = false;

  for (const it of items) {
    const qty = Number(it.quantity) || 0;
    const lineTotal = Number.isFinite(it.lineTotalMinor) ? it.lineTotalMinor : 0;
    itemsSubtotalMinor += lineTotal;
    if (it.priceMissing || it.effectiveUnitPriceMinor === null || it.effectiveUnitPriceMinor === undefined) {
      missingPricesCount++;
    }
    const hasList = it.listUnitPriceMinor !== null && it.listUnitPriceMinor !== undefined;
    if (hasList) {
      hasListBaseline = true;
      const listLine = Number.isFinite(it.listLineTotalMinor) ? it.listLineTotalMinor : Math.round(it.listUnitPriceMinor * qty);
      listTotalMinor += listLine;
      if (!it.priceMissing && it.effectiveUnitPriceMinor !== null && it.effectiveUnitPriceMinor !== undefined) {
        promoSavingsMinor += (listLine - lineTotal);
      }
    } else {
      listTotalMinor += lineTotal;
    }
  }

  let additionsMinor = 0;
  let deductionsMinor = 0;
  for (const adj of adjustments) {
    const amt = Math.max(0, Number(adj.amountMinor) || 0);
    if (adj.type === "add") additionsMinor += amt;
    else if (adj.type === "deduct") deductionsMinor += amt;
  }

  const finalTotalMinor = itemsSubtotalMinor + additionsMinor - deductionsMinor;
  const totalSavingsMinor = promoSavingsMinor + deductionsMinor;
  const netDiffVsListMinor = listTotalMinor - finalTotalMinor;
  const savingsPct = listTotalMinor > 0 ? Math.round((netDiffVsListMinor / listTotalMinor) * 1000) / 10 : 0;

  return {
    itemsCount: items.length,
    itemsSubtotalMinor,
    additionsMinor,
    deductionsMinor,
    finalTotalMinor,
    listTotalMinor,
    promoSavingsMinor,
    totalSavingsMinor,
    netDiffVsListMinor,
    savingsPct,
    missingPricesCount,
    hasListBaseline
  };
}

function receiptItemDisplayUnit(it) {
  if (it?.packagingSnapshot === "confezione") return "Cf";
  if (it?.packagingSnapshot === "sfuso") return assignUnit(it.unitSnapshot || "pz");
  const u = assignUnit(it?.unitSnapshot || "pz");
  if (u !== "pz") return u;
  if (/@(?:kg|g|lt|l|cl|ml|cm|m|pz\.?)(?=\s|$)/i.test(String(it?.productNameSnapshot || ""))) return "pz";
  return "Cf";
}

function buildReceiptSnapshot({ storeObj, storeId, itemsToArchive, purchaseDate, note, sourceListName, quickPricesMap, pMap, cMap, priceLookup, routes = [] }) {
  const ts = now();
  const storeNameSnapshot = storeObj ? storeObj.name : "Senza negozio";
  const routePosition = (sid, catId) => {
    if (!sid || !catId) return 99999;
    return routes.find((r) => r.storeId === sid && r.categoryId === catId)?.position ?? 99999;
  };
  const orderedItems = [...itemsToArchive].sort((a, b) => {
    const pa = pMap[a.productId], pb = pMap[b.productId];
    if (!pa || !pb) return 0;
    if (storeId) {
      const d = routePosition(storeId, pa.categoryId) - routePosition(storeId, pb.categoryId);
      if (d) return d;
    }
    return (cMap[pa.categoryId]?.name || "").localeCompare(cMap[pb.categoryId]?.name || "", "it", { sensitivity: "base" }) ||
      (pa.name || "").localeCompare(pb.name || "", "it", { sensitivity: "base" });
  });

  const snapshotItems = orderedItems.map((item) => {
    const p = pMap[item.productId];
    const dp = productDisplayParts(p);
    const f = extractProductFields(p);
    const cat = p?.categoryId ? cMap[p.categoryId] : null;
    const quickPrice = quickPricesMap.has(item.id) ? quickPricesMap.get(item.id) : null;
    const pricing = computeListItemPricing(item, priceLookup, quickPrice);
    const packQtySnapshot = f.packaging === "sfuso"
      ? 1
      : (Number.isFinite(Number(p?.packQty)) && Number(p.packQty) > 0 ? Math.round(Number(p.packQty) * 1e3) / 1e3 : null);
    const packPiecesSnapshot = f.packaging === "confezione" && !isPiecePackUnit(f.packUnit) ? f.packPieces : null;
    return {
      productId: item.productId,
      productNameSnapshot: dp.title || p?.name || "Articolo",
      itemNameSnapshot: f.itemName || dp.title || p?.name || "Articolo",
      productBrandSnapshot: dp.brand || "",
      categoryId: p?.categoryId || null,
      categoryNameSnapshot: cat?.name || "Senza reparto",
      unitSnapshot: p?.unit || "pz",
      packagingSnapshot: p?.packaging || f.packaging,
      packUnitSnapshot: f.packUnit || p?.unit || "pz",
      packQtySnapshot,
      packPiecesSnapshot,
      storeId: storeId || null,
      storeNameSnapshot,
      quantity: Number(item.quantity),
      listUnitPriceMinor: pricing.listUnitPriceMinor,
      effectiveUnitPriceMinor: pricing.effectiveUnitPriceMinor,
      lineTotalMinor: pricing.lineTotalMinor,
      listLineTotalMinor: pricing.listLineTotalMinor,
      isPromo: pricing.isPromo,
      isFreeOffer: pricing.isFreeOffer,
      priceMissing: pricing.priceMissing
    };
  });

  return {
    id: uuid(),
    schemaVersion: 1,
    itemsOrderedByList: true,
    archivedAt: ts,
    purchaseDate: purchaseDate || todayIsoDate(),
    storeId: storeId || null,
    storeNameSnapshot,
    storeBgColorSnapshot: storeObj?.bgColor || null,
    storeTextColorSnapshot: storeObj?.textColor || null,
    sourceListName: sourceListName || null,
    note: note ? note.trim() : "",
    currency: "EUR",
    items: snapshotItems,
    adjustments: [],
    updatedAt: ts
  };
}

// Navigation helpers
export function openReceiptDetailWindow(receiptId, _archiveOpts = null, detailState = null) {
  state.pendingArchiveQueue = null;
  state.detailReceiptDraft = null;
  state.detailReceiptLeaveGuard = null;
  state.detailReceiptId = receiptId;
  state.detailReceiptState = detailState || {};
  setPage("receiptDetail");
}

export function openArchiveCurrentListModal(opts = {}) {
  state.pendingArchiveQueue = null;
  state.archiveWizardReturnPage = opts?.returnPage || state.page;
  state.archiveWizardCancelFn = typeof opts?.onCancel === "function" ? opts.onCancel : null;
  return setPage("archiveWizard");
}

// ============================================================
// 1. TOP-LEVEL HUB: ARCHIVIO (Scontrini | Statistiche)
// ============================================================
export async function renderArchive() {
  updateHeader();

  const [receiptsRaw, products, cats, storesList, routes] = await Promise.all([
    getAll("archivedReceipts"),
    getAll("products"),
    getAll("categories"),
    getAll("stores"),
    getAll("storeCategoryRoutes")
  ]);

  $("#appMain").innerHTML = `<div class="hub-page"><div id="archiveTabBody"></div></div>`;
  const host = $("#archiveTabBody");

  // ---- Tab Scontrini ----
  const pMap = Object.fromEntries(products.map((p) => [p.id, p]));
  const cMap = Object.fromEntries(cats.map((c) => [c.id, c]));
  const sMap = Object.fromEntries(storesList.map((s) => [s.id, s]));
  const receipts = sortReceiptsDesc(receiptsRaw);

  const af = state.archiveFilters;
  if (!af.dateFilter || typeof af.dateFilter !== "object") {
    af.dateFilter = { mode: "all", month: "", from: "", to: "", day: "" };
  }
  if (!Array.isArray(af.receiptNames)) af.receiptNames = [];
  if (!Array.isArray(af.storeKeys)) af.storeKeys = [];
  if (!Array.isArray(af.categoryKeys)) af.categoryKeys = [];
  if (!Array.isArray(af.brandKeys)) af.brandKeys = [];
  if (!Array.isArray(af.productKeys)) af.productKeys = [];
  if (!Array.isArray(af.adjustmentKeys)) af.adjustmentKeys = [];
  const df = af.dateFilter;

  const shiftIsoDays = (iso, deltaDays) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    if (!m) return todayIsoDate();
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  };

  const isDateActive = (dateObj = df) => {
    if (!dateObj) return false;
    if (dateObj.mode === "month") return /^\d{4}-\d{2}$/.test(dateObj.month);
    if (dateObj.mode === "day") return /^\d{4}-\d{2}-\d{2}$/.test(dateObj.day);
    if (dateObj.mode === "range") return /^\d{4}-\d{2}-\d{2}$/.test(dateObj.from) || /^\d{4}-\d{2}-\d{2}$/.test(dateObj.to);
    return false;
  };

  const getDateLabel = (dateObj = df) => {
    if (!dateObj || !isDateActive(dateObj)) return "Tutto lo storico";
    if (dateObj.mode === "month" && /^\d{4}-\d{2}$/.test(dateObj.month)) {
      const [y, m] = dateObj.month.split("-");
      return `${(IT_MONTHS[Number(m) - 1] || m).slice(0, 3)} ${y}`;
    }
    if (dateObj.mode === "day" && /^\d{4}-\d{2}-\d{2}$/.test(dateObj.day)) return fmtIsoDate(dateObj.day);
    if (dateObj.mode === "range") {
      const todayIso = todayIsoDate();
      if (dateObj.from && dateObj.to) {
        if (dateObj.to === todayIso) {
          if (dateObj.from === shiftIsoDays(todayIso, -29)) return "Ultimi 30 gg";
          if (dateObj.from === `${todayIso.slice(0, 4)}-01-01`) return `Anno ${todayIso.slice(0, 4)}`;
        }
        return `${fmtShortIsoDate(dateObj.from)}\u2013${fmtShortIsoDate(dateObj.to)}`;
      }
      if (dateObj.from) return `Dal ${fmtShortIsoDate(dateObj.from)}`;
      if (dateObj.to) return `Al ${fmtShortIsoDate(dateObj.to)}`;
    }
    return "Tutto lo storico";
  };

  const lastDayOfMonthIso = (ym) => {
    const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ""));
    if (!m) return todayIsoDate();
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const lastD = new Date(y, mo, 0).getDate();
    return `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(lastD).padStart(2, "0")}`;
  };

  const computeDateSpan = (scopedRecs, dateObj, todayIso) => {
    let minIso = "";
    let maxIso = "";
    for (const r of scopedRecs) {
      if (!r.iso) continue;
      if (!minIso || r.iso < minIso) minIso = r.iso;
      if (!maxIso || r.iso > maxIso) maxIso = r.iso;
    }
    if (!minIso) return { startIso: todayIso, endIso: todayIso };
    if (!isDateActive(dateObj)) {
      const endIso = maxIso > todayIso ? maxIso : todayIso;
      return { startIso: minIso, endIso };
    }
    if (dateObj.mode === "day" && /^\d{4}-\d{2}-\d{2}$/.test(dateObj.day)) {
      return { startIso: dateObj.day, endIso: dateObj.day };
    }
    if (dateObj.mode === "month" && /^\d{4}-\d{2}$/.test(dateObj.month)) {
      const mStart = `${dateObj.month}-01`;
      const mEnd = lastDayOfMonthIso(dateObj.month);
      const includesToday = todayIso >= mStart && todayIso <= mEnd;
      return { startIso: mStart, endIso: includesToday ? todayIso : mEnd };
    }
    if (dateObj.mode === "range") {
      const hasFrom = /^\d{4}-\d{2}-\d{2}$/.test(dateObj.from);
      const hasTo = /^\d{4}-\d{2}-\d{2}$/.test(dateObj.to);
      let lo = hasFrom ? dateObj.from : minIso;
      let hi = hasTo ? dateObj.to : (maxIso > todayIso ? maxIso : todayIso);
      if (hasFrom && hasTo && lo > hi) [lo, hi] = [hi, lo];
      const effectiveEnd = (hi > todayIso && lo <= todayIso) ? todayIso : hi;
      return { startIso: lo, endIso: effectiveEnd };
    }
    const endIso = maxIso > todayIso ? maxIso : todayIso;
    return { startIso: minIso, endIso };
  };

  const matchesDateIso = (iso, dateObj) => {
    if (!isDateActive(dateObj)) return true;
    if (!iso) return false;
    if (dateObj.mode === "month") return iso.startsWith(dateObj.month);
    if (dateObj.mode === "day") return iso === dateObj.day;
    if (dateObj.mode === "range") {
      const hasFrom = /^\d{4}-\d{2}-\d{2}$/.test(dateObj.from);
      const hasTo = /^\d{4}-\d{2}-\d{2}$/.test(dateObj.to);
      if (hasFrom && hasTo) {
        const [lo, hi] = dateObj.from <= dateObj.to ? [dateObj.from, dateObj.to] : [dateObj.to, dateObj.from];
        return iso >= lo && iso <= hi;
      }
      if (hasFrom) return iso >= dateObj.from;
      if (hasTo) return iso <= dateObj.to;
    }
    return true;
  };

  // Pre-risoluzione scontrini e dizionari per la cascata (Spese > Negozi > Reparti > Marca > Articoli > Cassa)
  const storeEntriesMap = new Map();
  const catEntriesMap = new Map();
  const receiptNameEntriesMap = new Map();
  const brandEntriesMap = new Map();
  const productEntriesMap = new Map();
  const adjustmentEntriesMap = new Map();

  const resolvedReceipts = receipts.map((r) => {
    const iso = receiptIsoDate(r);
    const rs = resolveReceiptStore(r, sMap);
    const storeKey = rs.isNone ? "__none__" : (rs.isLive ? `live:${rs.storeId}` : `snap:${norm(rs.name)}`);
    if (!storeEntriesMap.has(storeKey)) {
      storeEntriesMap.set(storeKey, { key: storeKey, ...rs });
    }
    const tot = computeReceiptTotals(r);
    const recName = String(r.note || r.sourceListName || "").trim();
    const nameKey = recName ? searchNorm(recName) : "__none__";
    if (!receiptNameEntriesMap.has(nameKey)) {
      receiptNameEntriesMap.set(nameKey, {
        key: nameKey,
        label: recName || "Senza nome",
        count: 0,
        isNone: !recName
      });
    }
    receiptNameEntriesMap.get(nameKey).count += 1;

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
      const brandName = String(res.resolvedBrand || "").trim();
      const brandKey = brandName ? `b:${searchNorm(brandName)}` : "__none__";
      if (!brandEntriesMap.has(brandKey)) {
        brandEntriesMap.set(brandKey, {
          key: brandKey,
          name: brandName || "Senza marca",
          isNone: !brandName
        });
      }
      const prodKey = rawIt.productId || `snap:${norm(res.resolvedTitle)}|${norm(res.resolvedBrand)}`;
      if (!productEntriesMap.has(prodKey)) {
        productEntriesMap.set(prodKey, {
          key: prodKey,
          title: res.resolvedTitle,
          itemName: res.resolvedItemName || res.resolvedTitle,
          brand: brandName,
          categoryName: res.resolvedCategoryName,
          categoryIsNone: res.categoryIsNone
        });
      }
      return { raw: rawIt, res, catKey, brandKey, prodKey };
    });

    const adjustments = (Array.isArray(r.adjustments) ? r.adjustments : []).map((rawAdj) => {
      const type = rawAdj?.type === "deduct" ? "deduct" : "add";
      const label = String(rawAdj?.label || "").trim() || (type === "deduct" ? "Detrazione di cassa" : "Aggiunta di cassa");
      const adjKey = `${type}:${searchNorm(label)}`;
      if (!adjustmentEntriesMap.has(adjKey)) {
        adjustmentEntriesMap.set(adjKey, { key: adjKey, type, label });
      }
      return { raw: rawAdj, type, label, adjKey };
    });

    return {
      raw: r,
      id: r.id,
      iso,
      store: rs,
      storeKey,
      name: recName,
      nameKey,
      tot,
      items,
      adjustments
    };
  });

  // Pulizia eventuali chiavi filtro obsolete
  af.receiptNames = af.receiptNames.filter((k) => receiptNameEntriesMap.has(k));
  af.storeKeys = af.storeKeys.filter((k) => storeEntriesMap.has(k));
  af.categoryKeys = af.categoryKeys.filter((k) => catEntriesMap.has(k));
  af.brandKeys = af.brandKeys.filter((k) => brandEntriesMap.has(k));
  af.productKeys = af.productKeys.filter((k) => productEntriesMap.has(k));
  af.adjustmentKeys = af.adjustmentKeys.filter((k) => adjustmentEntriesMap.has(k));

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
  const receiptNameEntries = [...receiptNameEntriesMap.values()].sort((a, b) => {
    if (a.isNone && !b.isNone) return 1;
    if (!a.isNone && b.isNone) return -1;
    return a.label.localeCompare(b.label, "it", { sensitivity: "base" });
  });
  const brandEntries = [...brandEntriesMap.values()].sort((a, b) => {
    if (a.isNone && !b.isNone) return 1;
    if (!a.isNone && b.isNone) return -1;
    return a.name.localeCompare(b.name, "it", { sensitivity: "base" });
  });
  const productEntries = [...productEntriesMap.values()].sort((a, b) =>
    a.title.localeCompare(b.title, "it", { sensitivity: "base" }) ||
    a.brand.localeCompare(b.brand, "it", { sensitivity: "base" })
  );
  const adjustmentEntries = [...adjustmentEntriesMap.values()].sort((a, b) =>
    a.label.localeCompare(b.label, "it", { sensitivity: "base" }) ||
    a.type.localeCompare(b.type)
  );

  const evaluateReceipt = (rec, { storeSet, catSet, nameSet, brandSet, productSet, adjSet, checkDate, dateObj }) => {
    if (checkDate && !matchesDateIso(rec.iso, dateObj)) return null;
    if (nameSet && nameSet.size > 0 && !nameSet.has(rec.nameKey)) return null;
    if (storeSet && storeSet.size > 0 && !storeSet.has(rec.storeKey)) return null;

    const hasCat = !!(catSet && catSet.size > 0);
    const hasBrand = !!(brandSet && brandSet.size > 0);
    const hasProd = !!(productSet && productSet.size > 0);
    const hasItem = hasCat || hasBrand || hasProd;
    const hasAdj = !!(adjSet && adjSet.size > 0);

    if (!hasItem && !hasAdj) {
      return {
        rec,
        spentMinor: rec.tot.finalTotalMinor,
        scopedItems: rec.items,
        scopedAdjustments: rec.adjustments
      };
    }

    const scopedItems = hasItem
      ? rec.items.filter((it) => {
          if (hasCat && !catSet.has(it.catKey)) return false;
          if (hasBrand && !brandSet.has(it.brandKey)) return false;
          if (hasProd && !productSet.has(it.prodKey)) return false;
          return true;
        })
      : [];

    const scopedAdjustments = hasAdj
      ? rec.adjustments.filter((adj) => adjSet.has(adj.adjKey))
      : [];

    if (hasItem && !scopedItems.length) return null;
    if (hasAdj && !scopedAdjustments.length) return null;

    let spentMinor = 0;
    for (const it of scopedItems) {
      spentMinor += Number.isFinite(it.raw.lineTotalMinor) ? it.raw.lineTotalMinor : 0;
    }
    for (const adj of scopedAdjustments) {
      const amt = Math.max(0, Number(adj.raw?.amountMinor) || 0);
      spentMinor += adj.type === "deduct" ? -amt : amt;
    }

    return {
      rec,
      spentMinor,
      scopedItems,
      scopedAdjustments
    };
  };

  const activeNameSet = new Set(af.receiptNames);
  const activeStoreSet = new Set(af.storeKeys);
  const activeCatSet = new Set(af.categoryKeys);
  const activeBrandSet = new Set(af.brandKeys);
  const activeProductSet = new Set(af.productKeys);
  const activeAdjSet = new Set(af.adjustmentKeys);

  const hasNameFilter = activeNameSet.size > 0;
  const hasStoreFilter = activeStoreSet.size > 0;
  const hasCatFilter = activeCatSet.size > 0;
  const hasBrandFilter = activeBrandSet.size > 0;
  const hasProductFilter = activeProductSet.size > 0;
  const hasAdjFilter = activeAdjSet.size > 0;
  const hasItemFilter = hasCatFilter || hasBrandFilter || hasProductFilter;
  const showDetailMode = hasItemFilter || hasAdjFilter;
  const hasDateFilter = isDateActive(df);
  const advFilterCount =
    (hasNameFilter ? 1 : 0) +
    (hasStoreFilter ? 1 : 0) +
    (hasCatFilter ? 1 : 0) +
    (hasBrandFilter ? 1 : 0) +
    (hasProductFilter || hasAdjFilter ? 1 : 0);
  const anyFilterActive = hasDateFilter || advFilterCount > 0;

  const evalAll = (opts) => {
    const out = [];
    for (const rec of resolvedReceipts) {
      const ev = evaluateReceipt(rec, opts);
      if (ev) out.push(ev);
    }
    return out;
  };

  const scopedNoDate = evalAll({
    nameSet: activeNameSet,
    storeSet: activeStoreSet,
    catSet: activeCatSet,
    brandSet: activeBrandSet,
    productSet: activeProductSet,
    adjSet: activeAdjSet,
    checkDate: false
  });

  const filteredEval = evalAll({
    nameSet: activeNameSet,
    storeSet: activeStoreSet,
    catSet: activeCatSet,
    brandSet: activeBrandSet,
    productSet: activeProductSet,
    adjSet: activeAdjSet,
    checkDate: true,
    dateObj: df
  });

  // Chip dei filtri attivi (ordine a cascata, rimovibili con un tap)
  const activeFilterChips = [];
  for (const nk of af.receiptNames) {
    const nm = receiptNameEntriesMap.get(nk);
    if (nm) {
      const chipTxt = nm.isNone ? esc(nm.label) : `\u201C${esc(nm.label)}\u201D`;
      activeFilterChips.push(`<button type="button" class="stats-active-chip is-name" data-rm-name="${esc(nk)}" title="Rimuovi filtro nome spesa"><span>${chipTxt}</span><span class="stats-chip-x" aria-hidden="true">\u00D7</span></button>`);
    }
  }
  for (const sk of af.storeKeys) {
    const st = storeEntriesMap.get(sk);
    if (st) {
      activeFilterChips.push(`<button type="button" class="stats-active-chip" data-rm-store="${esc(sk)}" title="Rimuovi filtro negozio"><span>${esc(st.name)}</span><span class="stats-chip-x" aria-hidden="true">\u00D7</span></button>`);
    }
  }
  for (const ck of af.categoryKeys) {
    const ct = catEntriesMap.get(ck);
    if (ct) {
      activeFilterChips.push(`<button type="button" class="stats-active-chip is-cat" data-rm-cat="${esc(ck)}" title="Rimuovi filtro reparto"><span>${esc(ct.name)}</span><span class="stats-chip-x" aria-hidden="true">\u00D7</span></button>`);
    }
  }
  for (const bk of af.brandKeys) {
    const br = brandEntriesMap.get(bk);
    if (br) {
      activeFilterChips.push(`<button type="button" class="stats-active-chip is-brand" data-rm-brand="${esc(bk)}" title="Rimuovi filtro marca"><span>${esc(br.name)}</span><span class="stats-chip-x" aria-hidden="true">\u00D7</span></button>`);
    }
  }
  for (const pk of af.productKeys) {
    const pr = productEntriesMap.get(pk);
    if (pr) {
      activeFilterChips.push(`<button type="button" class="stats-active-chip is-prod" data-rm-prod="${esc(pk)}" title="Rimuovi filtro articolo"><span>${esc(pr.title)}</span><span class="stats-chip-x" aria-hidden="true">\u00D7</span></button>`);
    }
  }
  for (const ak of af.adjustmentKeys) {
    const adj = adjustmentEntriesMap.get(ak);
    if (adj) {
      activeFilterChips.push(`<button type="button" class="stats-active-chip is-adj" data-rm-adj="${esc(ak)}" title="Rimuovi filtro voce di cassa"><span>${esc(adj.label)}</span><span class="stats-chip-x" aria-hidden="true">\u00D7</span></button>`);
    }
  }

  const totalItemsCount = filteredEval.reduce((acc, ev) => acc + ev.scopedItems.length, 0);
  const span = computeDateSpan(filteredEval.map((e) => e.rec), df, todayIsoDate());
  const scopePeriodText = filteredEval.length
    ? `${fmtShortIsoDate(span.startIso)}\u2013${fmtShortIsoDate(span.endIso)}`
    : "";

  host.innerHTML = `
    <div class="archive-page-head">
      <div class="stats-page-head-main">
        <h1 class="archive-page-title">Archivio Spese</h1>
        ${receipts.length && scopePeriodText ? `<div class="stats-scope-line tnum">${esc(scopePeriodText)}</div>` : ""}
      </div>
      <div class="archive-page-actions">
        <button type="button" class="icon-btn-subtle${receipts.length ? "" : " dim"}" id="exportReceiptsBtn" ${receipts.length ? "" : "disabled"} aria-label="Esporta archivio filtrato" title="Esporta archivio">${ICONS.exportFile}</button>
        <button type="button" class="icon-btn-subtle${(receipts.length && !showDetailMode) ? "" : " dim"}" id="delAllReceiptsBtn" ${(receipts.length && !showDetailMode) ? "" : "disabled"} aria-label="Seleziona scontrini da eliminare" title="${showDetailMode ? "Disponibile nella vista Scontrini" : "Elimina scontrini"}">${TRASH_OFFICE}</button>
      </div>
    </div>
    ${receipts.length ? `
      <div class="archive-sticky-filters">
        <div class="stats-filter-bar archive-filter-bar">
          <button type="button" class="store-filter-trigger stats-date-trigger${hasDateFilter ? " has-filter" : ""}" id="archDateBtn">
            <span class="filter-summary-txt">${ICONS.calendar} <span>${esc(getDateLabel(df))}</span></span>
            <span class="dd-chevron">${ICONS.chevronDown}</span>
          </button>
          <button type="button" class="stats-adv-btn${advFilterCount > 0 ? " has-filter" : ""}" id="archAdvFiltersBtn">
            <span>Filtri</span>
            ${advFilterCount > 0 ? `<span class="stats-adv-badge tnum">${advFilterCount}</span>` : ""}
          </button>
          <button type="button" class="icon-btn-subtle filters-reset-btn${anyFilterActive ? "" : " dim"}" id="archResetFiltersBtn" ${anyFilterActive ? "" : "disabled"} aria-label="Azzera filtri" title="Azzera filtri">${SVG_FILTER_CLEAR}</button>
        </div>
        ${activeFilterChips.length ? `<div class="stats-active-chips archive-active-chips">${activeFilterChips.join("")}</div>` : ""}
        <div class="archive-box-header" id="archSummaryStrip"></div>
        <div id="archBulkBarHost" class="hidden">${bulkSelectBarHtml({ idPrefix: "archBulk", deleteLabel: "Elimina" })}</div>
      </div>

      <section class="archive-receipts-box">
        <div class="list-stack archive-receipts-list" id="archReceiptsList"></div>
      </section>
    ` : `
      <div class="empty">
        <strong>Nessuna spesa archiviata.</strong><br>
        Quando concludi una spesa, dal menu <strong>Opzioni lista</strong> scegli <strong>Archivia spesa</strong> per salvare uno scontrino.
      </div>
    `}
  `;

  if (!receipts.length) return;

  const listEl = $("#archReceiptsList");
  const summaryEl = $("#archSummaryStrip");
  const exportBtn = $("#exportReceiptsBtn");
  const delAllBtn = $("#delAllReceiptsBtn");
  const bulkHost = $("#archBulkBarHost");

  let selectMode = false;
  const selectedIds = new Set();

  const syncBulkUI = (filtered) => {
    if (delAllBtn) delAllBtn.classList.toggle("is-bulk-active", selectMode);
    if (!selectMode) return;
    syncBulkSelectBarUI({
      idPrefix: "archBulk",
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
    if (showDetailMode || !getDisplayedReceipts().length) return;
    selectMode = true;
    selectedIds.clear();
    state.activeBulkSelectCancel = exitSelectMode;
    bulkHost?.classList.remove("hidden");
    paint();
  };

  const getMatchedEntries = () => {
    const matched = [];
    for (const ev of filteredEval) {
      if (hasItemFilter) {
        for (const it of ev.scopedItems) {
          matched.push({ kind: "item", receipt: ev.rec.raw, rs: ev.rec.store, item: it.res });
        }
      }
      if (hasAdjFilter) {
        for (const adj of ev.scopedAdjustments) {
          matched.push({ kind: "adjustment", receipt: ev.rec.raw, rs: ev.rec.store, adjustment: adj.raw });
        }
      }
    }
    return matched;
  };

  const getDisplayedReceipts = () => filteredEval.map((ev) => ev.rec.raw);

  const paint = () => {
    if (showDetailMode) {
      if (selectMode) {
        selectMode = false;
        selectedIds.clear();
        if (state.activeBulkSelectCancel === exitSelectMode) state.activeBulkSelectCancel = null;
        bulkHost?.classList.add("hidden");
      }
      const matchedEntries = getMatchedEntries();
      const hasMatched = matchedEntries.length > 0;
      if (exportBtn) {
        exportBtn.disabled = !hasMatched;
        exportBtn.classList.toggle("dim", !hasMatched);
      }
      if (delAllBtn) {
        delAllBtn.disabled = true;
        delAllBtn.classList.add("dim");
        delAllBtn.classList.remove("is-bulk-active");
        delAllBtn.title = "Disponibile nella vista Scontrini";
      }

      let totalMinor = 0;
      for (const entry of matchedEntries) {
        if (entry.kind === "adjustment") {
          const amt = Math.max(0, Number(entry.adjustment?.amountMinor) || 0);
          if (entry.adjustment?.type === "deduct") totalMinor -= amt;
          else totalMinor += amt;
        } else {
          const it = entry.item;
          totalMinor += Number.isFinite(it.lineTotalMinor) ? it.lineTotalMinor : 0;
        }
      }

      const subtotalHtml = totalMinor < 0
        ? `<strong class="archive-box-subtotal savings-green">\u2212${moneyGrouped(Math.abs(totalMinor))}</strong>`
        : `<strong class="archive-box-subtotal">${moneyGrouped(totalMinor)}</strong>`;

      const boxTitle = hasAdjFilter && !hasItemFilter
        ? "Voci cassa"
        : (hasAdjFilter && hasItemFilter ? "Articoli e cassa" : "Articoli");

      summaryEl.innerHTML = `
        <div class="archive-box-head-left">
          <span class="archive-box-title">${boxTitle}</span>
          <span class="count-pill-circle tnum">${matchedEntries.length}</span>
        </div>
        <div class="archive-box-totals tnum">
          ${subtotalHtml}
        </div>
      `;

      if (!matchedEntries.length) {
        const emptyLbl = hasAdjFilter && !hasItemFilter
          ? "Nessuna voce di cassa corrisponde ai filtri applicati."
          : "Nessun articolo corrisponde ai filtri applicati.";
        listEl.innerHTML = `<div class="empty">${emptyLbl}</div>`;
        return;
      }

      listEl.innerHTML = matchedEntries.map((entry) => {
        const { receipt: r, rs } = entry;
        const recName = (r.note || r.sourceListName || "Spesa").trim();
        const recDate = fmtIsoDate(receiptIsoDate(r), r.archivedAt);
        const storeTag = rs.isNone ? '<span class="it">Senza negozio</span>' : storeChipHtml(rs, { defaultBold: true });

        if (entry.kind === "adjustment") {
          const adj = entry.adjustment || {};
          const isDeduct = adj.type === "deduct";
          const amt = Math.max(0, Number(adj.amountMinor) || 0);
          return `
            <div class="list-row prod-card-row rec-prod-card-row arch-item-card-row arch-adj-card-row">
              <button type="button" class="row-button prod-card-btn" data-receipt-open="${r.id}" data-open-adj="${isDeduct ? "deduct" : "add"}">
                <div class="prod-card-body-row prod-card-head-row">
                  <div class="row-main-line prod-row-title-1line">${esc(adj.label || "")}</div>
                  <div class="shop-row-total arch-adj-card-amt tnum ${isDeduct ? "savings-green" : "adj-amt-add"}">${isDeduct ? "\u2212" : "+"}${money(amt)}</div>
                </div>
                <div class="prod-card-body-row">
                  <div class="arch-adj-card-type ${isDeduct ? "is-deduct" : "is-add"}">${isDeduct ? "Detrazione di cassa" : "Aggiunta di cassa"}</div>
                </div>
                <div class="arch-item-ref-row">
                  <span class="arch-item-ref-left">
                    <span class="arch-item-ref-name">${esc(recName)}</span>
                    <span class="meta-sep">\u00B7</span>
                    <span class="arch-item-ref-store">${storeTag}</span>
                  </span>
                  <span class="arch-item-ref-date tnum">${recDate}</span>
                </div>
              </button>
            </div>
          `;
        }

        const it = entry.item;
        const du = receiptItemDisplayUnit(it);
        const qtyStr = `${fmtQtyUnit(it.quantity, it.unitSnapshot || "pz")} ${du}`;
        const hasEff = !it.priceMissing && it.effectiveUnitPriceMinor !== null && it.effectiveUnitPriceMinor !== undefined;
        let unitPriceHtml = "";
        if (!hasEff) {
          unitPriceHtml = `<span class="is-nd-txt">N/D \u20AC/${esc(du)}</span>`;
        } else if (it.effectiveUnitPriceMinor === 0) {
          unitPriceHtml = '<span class="promo-price-badge">Gratis</span>';
        } else if (it.isPromo) {
          unitPriceHtml = `<span class="promo-price-badge tnum">${esc(moneyPerUnit(it.effectiveUnitPriceMinor, du))}</span>`;
        } else {
          unitPriceHtml = `<span class="tnum">${esc(moneyPerUnit(it.effectiveUnitPriceMinor, du))}</span>`;
        }
        const totalHtml = !hasEff
          ? '<span class="is-nd-txt">N/D</span>'
          : `<span class="tnum${it.isPromo ? " is-promo-txt" : ""}">${money(it.lineTotalMinor)}</span>`;

        return `
          <div class="list-row prod-card-row rec-prod-card-row arch-item-card-row">
            <button type="button" class="row-button prod-card-btn" data-receipt-open="${r.id}">
              <div class="prod-card-body-row prod-card-head-row">
                <div class="row-main-line prod-row-title-1line">${it.resolvedTitleHtml}</div>
                <div class="shop-row-qty tnum">${esc(qtyStr)}</div>
              </div>
              <div class="prod-card-body-row">
                <div class="prod-row-brand brand-bold-blue">${it.resolvedBrand ? esc(it.resolvedBrand) : "&nbsp;"}</div>
                <div class="shop-row-unitprice">${unitPriceHtml}</div>
              </div>
              <div class="prod-card-body-row">
                <div class="prod-row-cat${it.categoryIsNone ? " it" : ""}">${it.categoryIsNone ? "Senza reparto" : esc(it.resolvedCategoryName)}</div>
                <div class="shop-row-total">${totalHtml}</div>
              </div>
              <div class="arch-item-ref-row">
                <span class="arch-item-ref-left">
                  <span class="arch-item-ref-name">${esc(recName)}</span>
                  <span class="meta-sep">\u00B7</span>
                  <span class="arch-item-ref-store">${storeTag}</span>
                </span>
                <span class="arch-item-ref-date tnum">${recDate}</span>
              </div>
            </button>
          </div>
        `;
      }).join("");

      listEl.querySelectorAll("[data-receipt-open]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const adjTab = btn.dataset.openAdj;
          if (adjTab === "add" || adjTab === "deduct") {
            openReceiptDetailWindow(btn.dataset.receiptOpen, null, { adjOpen: true, adjType: adjTab });
          } else {
            openReceiptDetailWindow(btn.dataset.receiptOpen);
          }
        });
      });
      fitSingleLineTitles(listEl);
      return;
    }

    const filtered = getDisplayedReceipts();
    if (selectMode) {
      const visIds = new Set(filtered.map((r) => r.id));
      for (const id of [...selectedIds]) {
        if (!visIds.has(id)) selectedIds.delete(id);
      }
    }
    if (exportBtn) {
      exportBtn.disabled = !filtered.length;
      exportBtn.classList.toggle("dim", !filtered.length);
    }
    if (delAllBtn) {
      delAllBtn.disabled = !filtered.length && !selectMode;
      delAllBtn.classList.toggle("dim", !filtered.length && !selectMode);
      delAllBtn.classList.toggle("is-bulk-active", selectMode);
      delAllBtn.title = "Elimina scontrini";
    }
    syncBulkUI(filtered);
    let totalMinor = 0;
    for (const ev of filteredEval) {
      totalMinor += ev.spentMinor;
    }

    summaryEl.innerHTML = `
      <div class="archive-box-head-col">
        <div class="archive-box-head-left">
          <span class="archive-box-title">Scontrini</span>
          <span class="count-pill-circle tnum">${filtered.length}</span>
        </div>
        <div class="stats-scope-line tnum">${totalItemsCount} ${totalItemsCount === 1 ? "articolo" : "articoli"}</div>
      </div>
      <div class="archive-box-totals tnum">
        <strong class="archive-box-subtotal">${moneyGrouped(totalMinor)}</strong>
      </div>
    `;

    if (!filtered.length) {
      listEl.innerHTML = `<div class="empty">Nessuna spesa corrisponde ai filtri applicati.</div>`;
      return;
    }

    listEl.innerHTML = filtered.map((r) => {
      const rs = resolveReceiptStore(r, sMap);
      const tot = computeReceiptTotals(r);
      const titleText = (r.note || r.sourceListName || "Spesa").trim();
      const dateStr = fmtIsoDate(receiptIsoDate(r), r.archivedAt);
      const leftMetaParts = [`<span class="tnum">${dateStr}</span>`];
      if (tot.missingPricesCount > 0) {
        leftMetaParts.push(`<span class="is-nd-txt tnum">${tot.missingPricesCount} N/D</span>`);
      }
      const btnInner = `
        <button type="button" class="row-button" data-receipt-open="${r.id}">
          <div class="receipt-card-top">
            <span class="receipt-card-store">${rs.isNone ? '<span class="it">Senza negozio</span>' : storeChipHtml(rs, { defaultBold: true })}</span>
            <strong class="receipt-card-total tnum">${money(tot.finalTotalMinor)}</strong>
          </div>
          <div class="receipt-card-mid">
            <div class="receipt-card-title">${esc(titleText)}</div>
          </div>
          <div class="receipt-card-bot row-meta-line">
            <span class="receipt-card-meta-left">${leftMetaParts.join(' <span class="meta-sep">\u00B7</span> ')}</span>
            <span class="receipt-card-items-count tnum">${tot.itemsCount} ${tot.itemsCount === 1 ? "articolo" : "articoli"}</span>
          </div>
        </button>
      `;
      if (selectMode) {
        const isSel = selectedIds.has(r.id);
        return `
          <div class="list-row receipt-card-row is-bulk-select-mode${isSel ? " is-bulk-selected" : ""}" data-receipt-del="${r.id}">
            <span class="bulk-check-hit"><input type="checkbox" class="cb-3d" tabindex="-1"${isSel ? " checked" : ""}></span>
            ${btnInner}
          </div>
        `;
      }
      return swipeWrap(`
        <div class="list-row receipt-card-row" data-receipt-del="${r.id}">
          ${btnInner}
        </div>
      `, "swipe-compact");
    }).join("");

    if (selectMode) {
      listEl.querySelectorAll("[data-receipt-del]").forEach((row) => {
        row.addEventListener("click", () => {
          const rid = row.dataset.receiptDel;
          if (selectedIds.has(rid)) selectedIds.delete(rid);
          else selectedIds.add(rid);
          const isSel = selectedIds.has(rid);
          row.classList.toggle("is-bulk-selected", isSel);
          const cb = row.querySelector(".bulk-check-hit input");
          if (cb) cb.checked = isSel;
          syncBulkUI(filtered);
        });
      });
      return;
    }

    listEl.querySelectorAll("[data-receipt-open]").forEach((btn) => {
      btn.addEventListener("click", () => openReceiptDetailWindow(btn.dataset.receiptOpen));
    });

    bindSwipeDelete(listEl, "[data-receipt-del]", async (row) => {
      const id = row.dataset.receiptDel;
      const target = receipts.find((x) => x.id === id);
      if (!target) return false;
      const yes = await confirmDialog(
        "Elimina spesa archiviata",
        `Eliminare lo scontrino del <strong>${fmtIsoDate(receiptIsoDate(target), target.archivedAt)}</strong>?`,
        "Elimina",
        { cancelFirst: true }
      );
      if (!yes) return false;
      await delOne("archivedReceipts", id);
      await renderArchive();
      showUndoToast("Spesa eliminata", async () => {
        await putOne("archivedReceipts", target);
        await render();
      });
    });
  };

  // Evento Calendario Date
  $("#archDateBtn")?.addEventListener("click", () => {
    openDateFilterSheet(
      scopedNoDate.map((e) => e.rec.raw),
      df,
      () => renderArchive(),
      { statsPresets: true }
    );
  });

  // Evento Sheet Filtri Avanzati a cascata (Spese > Negozi > Reparti > Marca > Articoli > Cassa)
  $("#archAdvFiltersBtn")?.addEventListener("click", () => {
    openCascadeFiltersSheet({
      title: "Filtri Archivio",
      resolvedReceipts,
      storeEntries,
      catEntries,
      receiptNameEntries,
      brandEntries,
      productEntries,
      adjustmentEntries,
      filterState: af,
      df,
      periodLabel: getDateLabel(df),
      evaluateReceipt,
      includeAdjustments: true,
      detailModeForRows: true,
      onApply: () => renderArchive()
    });
  });

  // Evento Reset Filtri
  $("#archResetFiltersBtn")?.addEventListener("click", () => {
    df.mode = "all";
    df.month = "";
    df.from = "";
    df.to = "";
    df.day = "";
    af.receiptNames = [];
    af.storeKeys = [];
    af.categoryKeys = [];
    af.brandKeys = [];
    af.productKeys = [];
    af.adjustmentKeys = [];
    renderArchive();
  });

  // Rimozione rapida singolo chip filtro attivo
  host.querySelectorAll("[data-rm-name]").forEach((btn) => {
    btn.addEventListener("click", () => {
      af.receiptNames = af.receiptNames.filter((k) => k !== btn.dataset.rmName);
      renderArchive();
    });
  });
  host.querySelectorAll("[data-rm-store]").forEach((btn) => {
    btn.addEventListener("click", () => {
      af.storeKeys = af.storeKeys.filter((k) => k !== btn.dataset.rmStore);
      renderArchive();
    });
  });
  host.querySelectorAll("[data-rm-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      af.categoryKeys = af.categoryKeys.filter((k) => k !== btn.dataset.rmCat);
      renderArchive();
    });
  });
  host.querySelectorAll("[data-rm-brand]").forEach((btn) => {
    btn.addEventListener("click", () => {
      af.brandKeys = af.brandKeys.filter((k) => k !== btn.dataset.rmBrand);
      renderArchive();
    });
  });
  host.querySelectorAll("[data-rm-prod]").forEach((btn) => {
    btn.addEventListener("click", () => {
      af.productKeys = af.productKeys.filter((k) => k !== btn.dataset.rmProd);
      renderArchive();
    });
  });
  host.querySelectorAll("[data-rm-adj]").forEach((btn) => {
    btn.addEventListener("click", () => {
      af.adjustmentKeys = af.adjustmentKeys.filter((k) => k !== btn.dataset.rmAdj);
      renderArchive();
    });
  });

  exportBtn?.addEventListener("click", () => {
    const matchedItems = showDetailMode ? getMatchedEntries() : [];
    const filteredReceipts = showDetailMode ? [] : getDisplayedReceipts();
    const hasData = showDetailMode ? matchedItems.length > 0 : filteredReceipts.length > 0;
    if (!hasData) return;

    const storeLabel = af.storeKeys.length === 1
      ? (storeEntriesMap.get(af.storeKeys[0])?.name || "Negozio")
      : "Tutti i negozi";
    const dateLabel = getDateLabel(df);
    let detailToken = "";
    if (showDetailMode) {
      if (af.productKeys.length === 1) detailToken = productEntriesMap.get(af.productKeys[0])?.itemName || "";
      else if (af.brandKeys.length === 1) detailToken = brandEntriesMap.get(af.brandKeys[0])?.name || "";
      else if (af.categoryKeys.length === 1) detailToken = catEntriesMap.get(af.categoryKeys[0])?.name || "";
      else if (af.adjustmentKeys.length === 1) detailToken = adjustmentEntriesMap.get(af.adjustmentKeys[0])?.label || "";
    }

    let scopeSummary = "";
    if (showDetailMode) {
      if (hasAdjFilter && !hasItemFilter) {
        scopeSummary = matchedItems.length === 1
          ? "Verr\u00E0 esportata <strong>1 voce di cassa</strong> filtrata."
          : `Verranno esportate <strong>${matchedItems.length} voci di cassa</strong> filtrate.`;
      } else if (hasAdjFilter && hasItemFilter) {
        scopeSummary = matchedItems.length === 1
          ? "Verr\u00E0 esportata <strong>1 voce</strong> filtrata."
          : `Verranno esportate <strong>${matchedItems.length} voci</strong> filtrate.`;
      } else {
        scopeSummary = matchedItems.length === 1
          ? "Verr\u00E0 esportato <strong>1 articolo</strong> filtrato."
          : `Verranno esportati <strong>${matchedItems.length} articoli</strong> filtrati.`;
      }
    } else {
      scopeSummary = filteredReceipts.length === 1
        ? "Verr\u00E0 esportato <strong>1 scontrino</strong> filtrato."
        : `Verranno esportati <strong>${filteredReceipts.length} scontrini</strong> filtrati.`;
    }

    const body = `
      <div class="export-archive-sheet">
        <p class="export-archive-summary">${scopeSummary}</p>
        <div class="export-format-group" role="radiogroup" aria-label="Formato di esportazione">
          <label class="export-format-opt is-selected">
            <input type="radio" name="archExportFormat" value="xlsx" checked>
            <span class="export-format-radio" aria-hidden="true"></span>
            <span class="export-format-txt">
              <strong>Excel (.xlsx)</strong>
              <span class="muted small">Tabella Excel formattata e pronta all\u2019uso</span>
            </span>
          </label>
          <label class="export-format-opt">
            <input type="radio" name="archExportFormat" value="json">
            <span class="export-format-radio" aria-hidden="true"></span>
            <span class="export-format-txt">
              <strong>JSON (.json)</strong>
              <span class="muted small">Dataset strutturato con tipi nativi, ideale per l\u2019importazione e l\u2019analisi su piattaforme BI</span>
            </span>
          </label>
          <label class="export-format-opt">
            <input type="radio" name="archExportFormat" value="csv">
            <span class="export-format-radio" aria-hidden="true"></span>
            <span class="export-format-txt">
              <strong>CSV (.csv)</strong>
              <span class="muted small">File tabellare UTF-8, universale per l\u2019importazione su fogli di calcolo e piattaforme BI</span>
            </span>
          </label>
        </div>
      </div>
    `;

    let exporting = false;
    modal("Esporta archivio", body, [
      { label: "Annulla", class: "btn-plain", action: () => closeModal(false) },
      {
        id: "archExportConfirmBtn",
        label: "Esporta",
        class: "btn-primary",
        action: async () => {
          if (exporting) return;
          exporting = true;
          const btn = $("#archExportConfirmBtn");
          if (btn) {
            btn.disabled = true;
            btn.textContent = "Esportazione\u2026";
          }
          const selectedFmt = document.querySelector('input[name="archExportFormat"]:checked')?.value;
          const format = selectedFmt === "json" || selectedFmt === "csv" ? selectedFmt : "xlsx";
          try {
            const ok = await exportFilteredArchive({
              format,
              mode: showDetailMode ? "items" : "receipts",
              receipts: filteredReceipts,
              matchedItems,
              pMap,
              cMap,
              sMap,
              routes,
              filterMeta: {
                storeLabel,
                dateLabel,
                searchQuery: detailToken
              }
            });
            if (ok) closeModal(false);
            else if (btn) {
              btn.disabled = false;
              btn.textContent = "Esporta";
            }
          } catch (err) {
            showToast("Errore durante l\u2019esportazione: " + (err?.message || "errore sconosciuto"));
            if (btn) {
              btn.disabled = false;
              btn.textContent = "Esporta";
            }
          } finally {
            exporting = false;
          }
        }
      }
    ], { alignTop: true, blueHeader: true, closeButton: true, backdropClose: false });

    const optsWrap = $("#modalRoot .export-format-group");
    optsWrap?.querySelectorAll('input[name="archExportFormat"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        optsWrap.querySelectorAll(".export-format-opt").forEach((lbl) => {
          lbl.classList.toggle("is-selected", !!lbl.querySelector("input")?.checked);
        });
      });
    });
  });

  $("#archBulkAllCb")?.addEventListener("change", (e) => {
    const filtered = getDisplayedReceipts();
    const checked = Boolean(e.target.checked);
    selectedIds.clear();
    if (checked) {
      for (const r of filtered) selectedIds.add(r.id);
    }
    listEl.querySelectorAll("[data-receipt-del]").forEach((row) => {
      const isSel = selectedIds.has(row.dataset.receiptDel);
      row.classList.toggle("is-bulk-selected", isSel);
      const cb = row.querySelector(".bulk-check-hit input");
      if (cb) cb.checked = isSel;
    });
    syncBulkUI(filtered);
  });
  $("#archBulkCloseBtn")?.addEventListener("click", () => exitSelectMode());
  $("#archBulkCancelBtn")?.addEventListener("click", () => exitSelectMode());
  $("#archBulkConfirmBtn")?.addEventListener("click", async () => {
    if (showDetailMode) return;
    const visible = getDisplayedReceipts();
    const targets = visible.filter((r) => selectedIds.has(r.id));
    if (!targets.length) return;
    const isAllArchive = !anyFilterActive && targets.length === receipts.length;
    const dlgTitle = targets.length === 1
      ? "Elimina scontrino"
      : (isAllArchive ? `Elimina tutti i ${targets.length} scontrini` : `Elimina ${targets.length} scontrini`);
    const dlgMsg = targets.length === 1
      ? `Lo scontrino del <strong>${fmtIsoDate(receiptIsoDate(targets[0]), targets[0].archivedAt)}</strong> verr\xE0 rimosso dall\u2019archivio spese.`
      : (isAllArchive
        ? "Tutti gli scontrini presenti nell\u2019archivio spese verranno rimossi."
        : "Gli scontrini selezionati verranno rimossi dall\u2019archivio spese.");
    const yes = await confirmDialog(dlgTitle, dlgMsg, isAllArchive ? "Elimina tutti" : "Elimina", { cancelFirst: true, blueHeader: true });
    if (!yes) return;
    selectMode = false;
    selectedIds.clear();
    if (state.activeBulkSelectCancel === exitSelectMode) state.activeBulkSelectCancel = null;
    const deletedSnapshot = targets.map((r) => ({ ...r }));
    const tx = state.db.transaction("archivedReceipts", "readwrite");
    const os = tx.objectStore("archivedReceipts");
    for (const r of targets) os.delete(r.id);
    await txDone(tx);
    await renderArchive();
    showUndoToast(targets.length === 1 ? "Scontrino eliminato" : "Scontrini eliminati", async () => {
      const restoreTx = state.db.transaction("archivedReceipts", "readwrite");
      const restoreOs = restoreTx.objectStore("archivedReceipts");
      for (const r of deletedSnapshot) restoreOs.put(r);
      await txDone(restoreTx);
      await render();
    });
  });

  delAllBtn?.addEventListener("click", () => {
    if (showDetailMode) return;
    if (selectMode) exitSelectMode();
    else enterSelectMode();
  });

  paint();

  if (state.restoreArchiveScroll) {
    state.restoreArchiveScroll = false;
    const targetY = state.archiveScrollY || 0;
    setAppScrollTop(targetY, "auto");
    requestAnimationFrame(() => {
      setAppScrollTop(targetY, "auto");
      updateScrollTopButton();
    });
  }
}

export function openDateFilterSheet(receipts, df, onApply, opts = {}) {
  const IT_WEEKDAYS = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
  const todayIso = todayIsoDate();
  const toIso = (y, mIdx, d) => {
    const dt = new Date(y, mIdx, d);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  };
  const parseIsoParts = (iso) => {
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    const [y, m, d] = iso.split("-").map(Number);
    return { y, mIdx: m - 1, d };
  };
  const shiftIsoDays = (iso, deltaDays) => {
    const p = parseIsoParts(iso) || parseIsoParts(todayIso);
    return toIso(p.y, p.mIdx, p.d + deltaDays);
  };

  // Mappa conteggi scontrini per giorno (YYYY-MM-DD) e per mese (YYYY-MM)
  const dayCounts = new Map();
  const monthCounts = new Map();
  let latestIso = "";
  for (const r of receipts) {
    const iso = receiptIsoDate(r);
    if (!iso) continue;
    dayCounts.set(iso, (dayCounts.get(iso) || 0) + 1);
    const ym = iso.slice(0, 7);
    monthCounts.set(ym, (monthCounts.get(ym) || 0) + 1);
    if (!latestIso || iso > latestIso) latestIso = iso;
  }
  if (!latestIso) latestIso = todayIso;

  const draft = {
    mode: df.mode || "all",
    month: df.month || "",
    day: df.day || "",
    from: df.from || "",
    to: df.to || ""
  };

  // Mese iniziale visualizzato nel calendario
  const initAnchor =
    (draft.mode === "month" && /^\d{4}-\d{2}$/.test(draft.month) && `${draft.month}-01`) ||
    (draft.mode === "day" && /^\d{4}-\d{2}-\d{2}$/.test(draft.day) && draft.day) ||
    (draft.mode === "range" && (/^\d{4}-\d{2}-\d{2}$/.test(draft.from) ? draft.from : (/^\d{4}-\d{2}-\d{2}$/.test(draft.to) ? draft.to : ""))) ||
    latestIso;
  const initP = parseIsoParts(initAnchor) || parseIsoParts(todayIso);
  let viewYear = initP.y;
  let viewMonth = initP.mIdx; // 0..11
  let pickerView = "days"; // "days" | "months"

  const todayP = parseIsoParts(todayIso);
  const last30From = shiftIsoDays(todayIso, -29);
  const last30To = todayIso;
  const yearFrom = `${todayP.y}-01-01`;
  const allCount = receipts.length;
  let last30Count = 0;
  let yearCount = 0;
  for (const r of receipts) {
    const iso = receiptIsoDate(r);
    if (!iso) continue;
    if (iso >= last30From && iso <= last30To) last30Count++;
    if (iso >= yearFrom && iso <= last30To) yearCount++;
  }

  const normalizedRange = () => {
    const hasFrom = /^\d{4}-\d{2}-\d{2}$/.test(draft.from);
    const hasTo = /^\d{4}-\d{2}-\d{2}$/.test(draft.to);
    if (hasFrom && hasTo) {
      return draft.from <= draft.to ? { from: draft.from, to: draft.to } : { from: draft.to, to: draft.from };
    }
    return { from: hasFrom ? draft.from : "", to: hasTo ? draft.to : "" };
  };

  const countMatchingDraft = () => {
    if (draft.mode === "all") return receipts.length;
    let cnt = 0;
    const rng = draft.mode === "range" ? normalizedRange() : null;
    for (const r of receipts) {
      const iso = receiptIsoDate(r);
      if (!iso) continue;
      if (draft.mode === "month") {
        if (draft.month && iso.startsWith(draft.month)) cnt++;
      } else if (draft.mode === "day") {
        if (draft.day && iso === draft.day) cnt++;
      } else if (draft.mode === "range" && rng) {
        if (rng.from && rng.to) {
          if (iso >= rng.from && iso <= rng.to) cnt++;
        } else if (rng.from) {
          if (iso >= rng.from) cnt++;
        } else if (rng.to) {
          if (iso <= rng.to) cnt++;
        } else {
          cnt++;
        }
      }
    }
    return cnt;
  };

  const body = `<div class="date-filter-sheet" id="dfCalSheet"></div>`;

  modal("Filtra per Data", body, [
    { label: "Annulla", class: "btn-plain", action: () => closeModal(false) },
    {
      id: "dfApplyBtn",
      label: "Applica",
      class: "btn-primary",
      action: () => {
        df.mode = draft.mode;
        df.month = draft.mode === "month" ? draft.month : "";
        df.day = draft.mode === "day" ? draft.day : "";
        if (draft.mode === "range") {
          const rng = normalizedRange();
          df.from = rng.from;
          df.to = rng.to;
        } else {
          df.from = "";
          df.to = "";
        }
        closeModal(false);
        onApply();
      }
    }
  ], { alignTop: true, blueHeader: true, closeButton: true, backdropClose: false });

  const sheetEl = $("#dfCalSheet");
  const applyBtn = $("#dfApplyBtn");
  let pendingSlideDir = 0;
  let wheelLockUntil = 0;

  const stepCalendar = (dir) => {
    if (!dir) return;
    if (pickerView === "months") {
      viewYear += dir;
    } else {
      viewMonth += dir;
      if (viewMonth < 0) { viewMonth = 11; viewYear -= 1; }
      else if (viewMonth > 11) { viewMonth = 0; viewYear += 1; }
    }
    pendingSlideDir = dir;
    renderCal();
  };

  const renderCal = () => {
    if (!sheetEl) return;
    const viewYm = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`;
    const viewMonthCount = monthCounts.get(viewYm) || 0;
    const isAllActive = draft.mode === "all";
    const isViewMonthActive = draft.mode === "month" && draft.month === viewYm;
    const rng = draft.mode === "range" ? normalizedRange() : { from: "", to: "" };
    const isLast30Active = draft.mode === "range" && rng.from === last30From && rng.to === last30To;
    const isYearActive = draft.mode === "range" && rng.from === yearFrom && rng.to === last30To;

    let bodyGridHtml = "";
    if (pickerView === "months") {
      bodyGridHtml = `<div class="df-cal-months">
        ${IT_MONTHS.map((name, idx) => {
          const ym = `${viewYear}-${String(idx + 1).padStart(2, "0")}`;
          const cnt = monthCounts.get(ym) || 0;
          const isCur = idx === viewMonth;
          const isSel = draft.mode === "month" && draft.month === ym;
          return `<button type="button" class="df-cal-month-btn${isCur ? " is-current" : ""}${isSel ? " is-selected" : ""}${cnt > 0 ? " has-receipts" : ""}" data-df-pick-month="${idx}">
            <span class="df-cal-month-name">${name.slice(0, 3)}</span>
            ${cnt > 0 ? `<span class="df-cal-month-cnt tnum">${cnt}</span>` : `<span class="df-cal-month-cnt is-empty">\u2014</span>`}
          </button>`;
        }).join("")}
      </div>`;
    } else {
      const firstDow = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7; // 0=Lun .. 6=Dom
      const totalDays = new Date(viewYear, viewMonth + 1, 0).getDate();
      const totalCells = Math.ceil((firstDow + totalDays) / 7) * 7;
      const cells = [];

      for (let i = 0; i < totalCells; i++) {
        const dayOffset = i - firstDow + 1;
        const dt = new Date(viewYear, viewMonth, dayOffset);
        const y = dt.getFullYear();
        const mIdx = dt.getMonth();
        const d = dt.getDate();
        const iso = toIso(y, mIdx, d);
        const isOutside = mIdx !== viewMonth;
        const cnt = dayCounts.get(iso) || 0;

        const cls = ["df-cal-day"];
        if (isOutside) cls.push("is-outside");
        if (iso === todayIso) cls.push("is-today");
        if (cnt > 0) cls.push("has-receipts");

        if (draft.mode === "day" && draft.day === iso) {
          cls.push("is-selected");
        } else if (draft.mode === "range") {
          const isStart = rng.from && iso === rng.from;
          const isEnd = rng.to && iso === rng.to;
          if (isStart && isEnd) cls.push("is-selected");
          else if (isStart) cls.push("is-range-start");
          else if (isEnd) cls.push("is-range-end");
          else if (rng.from && rng.to && iso > rng.from && iso < rng.to) cls.push("is-in-range");
        } else if (draft.mode === "month" && !isOutside && iso.startsWith(draft.month)) {
          cls.push("is-month-selected");
        }

        const ariaCnt = cnt > 0 ? `, ${cnt} ${cnt === 1 ? "spesa" : "spese"}` : "";
        cells.push(`<button type="button" class="${cls.join(" ")}" data-df-iso="${iso}" aria-label="${fmtIsoDate(iso)}${ariaCnt}">
          <span class="df-cal-num tnum">${d}</span>
          <span class="df-cal-dot${cnt > 1 ? " is-multi" : ""}" aria-hidden="true"></span>
        </button>`);
      }

      bodyGridHtml = `
        <div class="df-cal-weekdays">
          ${IT_WEEKDAYS.map((w) => `<span>${w}</span>`).join("")}
        </div>
        <div class="df-cal-grid">${cells.join("")}</div>
      `;
    }

    let summaryTitle = "Tutte le date";
    let summaryHint = "Tocca un giorno o un intervallo";
    if (draft.mode === "month" && /^\d{4}-\d{2}$/.test(draft.month)) {
      const [my, mm] = draft.month.split("-");
      summaryTitle = `${IT_MONTHS[Number(mm) - 1] || mm} ${my}`;
      summaryHint = "Intero mese selezionato";
    } else if (draft.mode === "day" && draft.day) {
      summaryTitle = fmtIsoDate(draft.day);
      summaryHint = "Tocca un\u2019altra data per intervallo";
    } else if (draft.mode === "range") {
      if (rng.from && rng.to) {
        summaryTitle = `${fmtShortIsoDate(rng.from)} \u2013 ${fmtShortIsoDate(rng.to)}`;
        summaryHint = "Tocca un giorno per nuova scelta";
      } else if (rng.from) {
        summaryTitle = `Dal ${fmtShortIsoDate(rng.from)}`;
        summaryHint = "Intervallo aperto";
      } else if (rng.to) {
        summaryTitle = `Al ${fmtShortIsoDate(rng.to)}`;
        summaryHint = "Intervallo aperto";
      }
    }

    sheetEl.innerHTML = `
      <div class="df-quick-row${opts.statsPresets ? " is-wrap" : ""}">
        <button type="button" class="filter-chip${isAllActive ? " active" : ""}" data-df-quick="all">Tutte <span class="chip-cnt tnum">${allCount}</span></button>
        <button type="button" class="filter-chip${isViewMonthActive ? " active" : ""}" data-df-quick="month">Tutto il mese <span class="chip-cnt tnum">${viewMonthCount}</span></button>
        <button type="button" class="filter-chip${isLast30Active ? " active" : ""}" data-df-quick="last30">Ultimi 30 gg <span class="chip-cnt tnum">${last30Count}</span></button>
        ${opts.statsPresets ? `
          <button type="button" class="filter-chip${isYearActive ? " active" : ""}" data-df-quick="year">Anno ${todayP.y} <span class="chip-cnt tnum">${yearCount}</span></button>
        ` : ""}
      </div>

      <div class="df-cal-card">
        <div class="df-cal-head">
          <button type="button" class="df-cal-nav" id="dfCalPrev" aria-label="${pickerView === "months" ? "Anno precedente" : "Mese precedente"}">${ICONS.chevronLeft}</button>
          <button type="button" class="df-cal-title${pickerView === "months" ? " is-open" : ""}" id="dfCalTitle" aria-expanded="${pickerView === "months" ? "true" : "false"}">
            <span>${pickerView === "months" ? String(viewYear) : `${IT_MONTHS[viewMonth]} ${viewYear}`}</span>
            <span class="df-cal-title-caret">${ICONS.chevronDown}</span>
          </button>
          <button type="button" class="df-cal-nav" id="dfCalNext" aria-label="${pickerView === "months" ? "Anno successivo" : "Mese successivo"}">${ICONS.chevronRight}</button>
        </div>
        <div class="df-cal-stage${pendingSlideDir > 0 ? " is-slide-next" : (pendingSlideDir < 0 ? " is-slide-prev" : "")}">
          ${bodyGridHtml}
        </div>
      </div>

      <div class="df-cal-footer">
        <div class="df-cal-summary">
          <strong class="df-cal-summary-val tnum">${esc(summaryTitle)}</strong>
          <span class="df-cal-hint">${esc(summaryHint)}</span>
        </div>
        <div class="df-cal-legend-stack">
          <span class="df-cal-legend"><span class="df-cal-dot-slot" aria-hidden="true"><span class="df-cal-dot-sample"></span></span>Spesa</span>
          <span class="df-cal-legend"><span class="df-cal-dot-slot" aria-hidden="true"><span class="df-cal-dot-sample is-multi"></span></span>Più spese</span>
        </div>
      </div>
    `;

    const matchCnt = countMatchingDraft();
    if (applyBtn) {
      applyBtn.innerHTML = `<span class="df-apply-inner"><span>Visualizza</span><span class="df-apply-badge tnum">${matchCnt}</span></span>`;
    }

    sheetEl.querySelectorAll("[data-df-quick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const q = btn.dataset.dfQuick;
        if (q === "all") {
          draft.mode = "all";
          draft.month = "";
          draft.day = "";
          draft.from = "";
          draft.to = "";
        } else if (q === "month") {
          draft.mode = "month";
          draft.month = viewYm;
          draft.day = "";
          draft.from = "";
          draft.to = "";
          pickerView = "days";
        } else if (q === "last30" || q === "year") {
          draft.mode = "range";
          draft.from = q === "last30" ? last30From : yearFrom;
          draft.to = last30To;
          draft.month = "";
          draft.day = "";
          const tp = parseIsoParts(todayIso);
          if (tp) { viewYear = tp.y; viewMonth = tp.mIdx; }
          pickerView = "days";
        }
        renderCal();
      });
    });

    pendingSlideDir = 0;

    $("#dfCalPrev")?.addEventListener("click", () => stepCalendar(-1));
    $("#dfCalNext")?.addEventListener("click", () => stepCalendar(1));

    const calCardEl = sheetEl.querySelector(".df-cal-card");
    const calStageEl = calCardEl?.querySelector(".df-cal-stage");
    if (calCardEl && calStageEl) {
      calCardEl.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        const pid = e.pointerId;
        const startX = e.clientX;
        const startY = e.clientY;
        let lastX = startX;
        let lastT = performance.now();
        let swipeState = "pending";
        let offset = 0;

        const onMove = (ev) => {
          if (ev.pointerId !== pid) return;
          const dx = ev.clientX - startX;
          const dy = ev.clientY - startY;
          if (swipeState === "pending") {
            if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
              swipeState = "cancel";
              cleanup();
              return;
            }
            if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
              swipeState = "swiping";
              calStageEl.style.transition = "none";
            } else {
              return;
            }
          }
          if (swipeState === "swiping") {
            if (ev.cancelable) ev.preventDefault();
            const nowT = performance.now();
            if (nowT - lastT > 40) {
              lastX = ev.clientX;
              lastT = nowT;
            }
            offset = Math.max(-96, Math.min(96, dx));
            calStageEl.style.transform = `translate3d(${offset}px, 0, 0)`;
            calStageEl.style.opacity = String(Math.max(0.55, 1 - Math.abs(offset) / 220));
          }
        };

        const onEnd = (ev) => {
          if (ev.pointerId !== pid) return;
          cleanup();
          if (swipeState !== "swiping") return;
          const suppress = (ce) => { ce.preventDefault(); ce.stopPropagation(); };
          calCardEl.addEventListener("click", suppress, true);
          setTimeout(() => calCardEl.removeEventListener("click", suppress, true), 320);

          const dt = Math.max(16, performance.now() - lastT);
          const vx = (ev.clientX - lastX) / dt;
          const shouldStep = ev.type === "pointerup" && (Math.abs(offset) >= 42 || (Math.abs(offset) >= 22 && Math.abs(vx) >= 0.35));
          if (shouldStep) {
            stepCalendar(offset < 0 ? 1 : -1);
          } else {
            calStageEl.style.transition = "transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.18s ease";
            calStageEl.style.transform = "translate3d(0, 0, 0)";
            calStageEl.style.opacity = "1";
            setTimeout(() => {
              calStageEl.style.transition = "";
              calStageEl.style.transform = "";
              calStageEl.style.opacity = "";
            }, 190);
          }
        };

        const cleanup = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onEnd);
          window.removeEventListener("pointercancel", onEnd);
        };

        window.addEventListener("pointermove", onMove, { passive: false });
        window.addEventListener("pointerup", onEnd);
        window.addEventListener("pointercancel", onEnd);
      });

      calCardEl.addEventListener("wheel", (e) => {
        if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Math.abs(e.deltaX) < 18) return;
        e.preventDefault();
        const nowT = performance.now();
        if (nowT < wheelLockUntil) return;
        wheelLockUntil = nowT + 320;
        stepCalendar(e.deltaX > 0 ? 1 : -1);
      }, { passive: false });
    }

    $("#dfCalTitle")?.addEventListener("click", () => {
      pickerView = pickerView === "days" ? "months" : "days";
      renderCal();
    });

    sheetEl.querySelectorAll("[data-df-pick-month]").forEach((btn) => {
      btn.addEventListener("click", () => {
        viewMonth = Number(btn.dataset.dfPickMonth);
        pickerView = "days";
        renderCal();
      });
    });

    sheetEl.querySelectorAll("[data-df-iso]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const iso = btn.dataset.dfIso;
        const p = parseIsoParts(iso);
        if (p && (p.y !== viewYear || p.mIdx !== viewMonth)) {
          viewYear = p.y;
          viewMonth = p.mIdx;
        }
        if (draft.mode === "day" && draft.day) {
          if (iso === draft.day) {
            draft.mode = "all";
            draft.day = "";
          } else {
            const [lo, hi] = iso < draft.day ? [iso, draft.day] : [draft.day, iso];
            draft.mode = "range";
            draft.from = lo;
            draft.to = hi;
            draft.day = "";
            draft.month = "";
          }
        } else {
          draft.mode = "day";
          draft.day = iso;
          draft.month = "";
          draft.from = "";
          draft.to = "";
        }
        renderCal();
      });
    });
  };

  renderCal();
}

// ============================================================
// 2. SUB-PAGE: DETTAGLIO SCONTRINO ARCHIVIATO (v. 2.09)
// ============================================================
const fmtRecEurInput = (minor) => (minor !== undefined && minor !== null && Number.isFinite(minor))
  ? (minor / 100).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false })
  : "";

function stripReceiptItemUid(it) {
  if (!it) return it;
  const copy = { ...it };
  delete copy._uid;
  return copy;
}

function stripReceiptForDb(r) {
  return {
    ...r,
    note: String(r?.note || "").trim().slice(0, 20),
    items: (Array.isArray(r?.items) ? r.items : []).map(stripReceiptItemUid),
    adjustments: (Array.isArray(r?.adjustments) ? r.adjustments : []).map((a) => ({ ...a }))
  };
}

function canonicalReceiptDraftJson(r) {
  return JSON.stringify({
    note: String(r?.note || "").trim().slice(0, 20),
    purchaseDate: r?.purchaseDate || "",
    storeId: r?.storeId || null,
    items: (Array.isArray(r?.items) ? r.items : []).map(stripReceiptItemUid),
    adjustments: (Array.isArray(r?.adjustments) ? r.adjustments : []).map((a) => ({
      id: a.id,
      type: a.type,
      label: a.label,
      amountMinor: a.amountMinor
    }))
  });
}

function initOrReuseReceiptDraft(receipt, opts = {}) {
  if (state.detailReceiptDraft && state.detailReceiptDraft.receiptId === receipt.id) {
    return state.detailReceiptDraft;
  }
  const cloned = {
    ...receipt,
    note: receipt.note || receipt.sourceListName || "",
    items: (Array.isArray(receipt.items) ? receipt.items : []).map((it) => ({ ...it, _uid: uuid() })),
    adjustments: (Array.isArray(receipt.adjustments) ? receipt.adjustments : []).map((a) => ({ ...a }))
  };
  const ds = {
    receiptId: receipt.id,
    baselineJson: canonicalReceiptDraftJson(cloned),
    draft: cloned,
    selectedUids: new Set(),
    selectMode: false,
    justArchived: Boolean(opts.justArchived),
    isPendingArchive: Boolean(opts.isPendingArchive)
  };
  state.detailReceiptDraft = ds;
  return ds;
}

function applyReceiptItemPricing(item, { qty, listUnitPriceMinor, promoUnitMinor, isFreeOffer }) {
  const hasList = listUnitPriceMinor !== null && listUnitPriceMinor !== undefined && !Number.isNaN(listUnitPriceMinor) && listUnitPriceMinor >= 0;
  const listMinor = hasList ? listUnitPriceMinor : null;
  const isFree = Boolean(isFreeOffer);
  const hasPromoVal = !isFree && promoUnitMinor !== null && promoUnitMinor !== undefined && !Number.isNaN(promoUnitMinor) && promoUnitMinor > 0;
  const isPromo = isFree || hasPromoVal;
  const effectiveUnitPriceMinor = isFree ? 0 : (hasPromoVal ? promoUnitMinor : listMinor);
  const priceMissing = effectiveUnitPriceMinor === null;
  const lineTotalMinor = priceMissing ? 0 : Math.round(effectiveUnitPriceMinor * qty);
  const listLineTotalMinor = listMinor !== null ? Math.round(listMinor * qty) : lineTotalMinor;
  return {
    ...item,
    quantity: Number(qty),
    listUnitPriceMinor: listMinor,
    effectiveUnitPriceMinor,
    lineTotalMinor,
    listLineTotalMinor,
    isPromo,
    isFreeOffer: isFree,
    priceMissing
  };
}

function buildReceiptItemSnapshotFromProduct(prod, { storeId, storeNameSnapshot, cMap, qty, listUnitPriceMinor, promoUnitMinor, isFreeOffer }) {
  const dp = productDisplayParts(prod);
  const f = extractProductFields(prod);
  const cat = prod?.categoryId ? cMap[prod.categoryId] : null;
  const packQtySnapshot = f.packaging === "sfuso"
    ? 1
    : (Number.isFinite(Number(prod?.packQty)) && Number(prod.packQty) > 0 ? Math.round(Number(prod.packQty) * 1e3) / 1e3 : null);
  const packPiecesSnapshot = f.packaging === "confezione" && !isPiecePackUnit(f.packUnit) ? f.packPieces : null;
  const base = {
    _uid: uuid(),
    productId: prod.id,
    productNameSnapshot: dp.title || prod?.name || "Articolo",
    itemNameSnapshot: f.itemName || dp.title || prod?.name || "Articolo",
    productBrandSnapshot: dp.brand || "",
    categoryId: prod?.categoryId || null,
    categoryNameSnapshot: cat?.name || "Senza reparto",
    unitSnapshot: prod?.unit || "pz",
    packagingSnapshot: prod?.packaging || f.packaging,
    packUnitSnapshot: f.packUnit || prod?.unit || "pz",
    packQtySnapshot,
    packPiecesSnapshot,
    storeId: storeId || null,
    storeNameSnapshot: storeNameSnapshot || "Senza negozio"
  };
  return applyReceiptItemPricing(base, { qty, listUnitPriceMinor, promoUnitMinor, isFreeOffer });
}

async function openReceiptItemSheet({ mode, receiptId, draftState, itemUid = null, product = null, pMap, cMap, sMap, priceLookup, onReturn = undefined, instant = false }) {
  const isAdd = mode === "add";
  const draft = draftState.draft;
  const existingItem = !isAdd ? (draft.items || []).find((x) => x._uid === itemUid) : null;
  if (!isAdd && !existingItem) return;
  if (isAdd && !product) return;

  const rs = resolveReceiptStore(draft, sMap);
  let titleHtml = "";
  let brandText = "";
  let catName = "";
  let du = "Cf";
  let isSfuso = false;
  let qtyUnit = "pz";
  let isIntQty = true;
  let initQty = 1;
  let initListMinor = null;
  let initPromoMinor = null;
  let initFree = false;

  if (isAdd) {
    const dp = productDisplayParts(product);
    const f = extractProductFields(product);
    titleHtml = dp.titleHtml;
    brandText = dp.brand || "";
    catName = product.categoryId && cMap[product.categoryId] ? cMap[product.categoryId].name : "";
    isSfuso = dp.isSfuso;
    qtyUnit = product.unit || "pz";
    isIntQty = isConfezionePackaging(product.packaging, product.unit) || product.unit === "pz";
    du = isSfuso ? assignUnit(qtyUnit) : "Cf";
    initQty = 1;
    const pr = draft.storeId ? priceLookup.get(`${product.id}|${draft.storeId}`) : null;
    initListMinor = pr ? pr.amountMinor : null;
    initPromoMinor = null;
    initFree = false;
    void f;
  } else {
    const res = resolveReceiptItem(existingItem, pMap, cMap);
    const snap = extractSnapshotParts(existingItem);
    titleHtml = res.resolvedTitleHtml;
    brandText = res.resolvedBrand || "";
    catName = res.categoryIsNone ? "" : res.resolvedCategoryName;
    du = receiptItemDisplayUnit(existingItem);
    isSfuso = snap.packaging === "sfuso";
    qtyUnit = existingItem.unitSnapshot || snap.packUnit || "pz";
    isIntQty = !isSfuso || qtyUnit === "pz";
    initQty = Number(existingItem.quantity) || 1;
    if (isIntQty) initQty = Math.max(1, Math.min(9999, Math.round(initQty)));
    const hasEff = !existingItem.priceMissing && existingItem.effectiveUnitPriceMinor !== null && existingItem.effectiveUnitPriceMinor !== undefined;
    const hasList = existingItem.listUnitPriceMinor !== null && existingItem.listUnitPriceMinor !== undefined;
    initFree = Boolean(existingItem.isFreeOffer) || (hasEff && existingItem.effectiveUnitPriceMinor === 0);
    initListMinor = hasList ? existingItem.listUnitPriceMinor : (!existingItem.isPromo && hasEff ? existingItem.effectiveUnitPriceMinor : null);
    initPromoMinor = (!initFree && existingItem.isPromo && hasEff && existingItem.effectiveUnitPriceMinor > 0)
      ? existingItem.effectiveUnitPriceMinor
      : null;
  }

  const unitLabelHtml = isSfuso
    ? `<span class="sfuso-unit-orange">${esc(du)}</span>`
    : esc(du);

  const body = `
    <div class="aisle-sheet">
      <div class="aisle-prod-head">
        <div class="aisle-prod-title">${titleHtml}</div>
        ${brandText ? `<div class="aisle-prod-brand brand-bold-blue">${esc(brandText)}</div>` : ""}
        ${catName ? `<div class="aisle-prod-dept">${esc(catName)}</div>` : ""}
        <div class="rec-sheet-scope-note">Valido solo per questo scontrino (non modifica il catalogo).</div>
      </div>

      <div class="field inline-field-row aisle-qty-row">
        <label for="recItemQty" class="inline-field-lbl">Quantit\xE0 (${unitLabelHtml})</label>
        <div class="qty-stepper inline-qty-stepper">
          <button type="button" class="step-btn" id="recItemQtyMinus" aria-label="Diminuisci">\u2212</button>
          <input type="text" inputmode="${isIntQty ? "numeric" : "decimal"}" enterkeyhint="next" class="tnum" id="recItemQty" value="${esc(fmtQtyUnit(initQty, isIntQty ? "pz" : qtyUnit))}" autocomplete="off">
          <button type="button" class="step-btn" id="recItemQtyPlus" aria-label="Aumenta">+</button>
        </div>
      </div>

      <div class="aisle-grid-2">
        <div class="field">
          <label for="recItemListPrice">Listino (\u20AC/${unitLabelHtml})</label>
          <input type="text" inputmode="decimal" enterkeyhint="next" class="tnum" id="recItemListPrice" placeholder="N/D" value="${esc(fmtRecEurInput(initListMinor))}" autocomplete="off">
        </div>
        <div class="field">
          <label for="recItemPromoPrice">Scontato (\u20AC/${unitLabelHtml})</label>
          <div class="input-clear-wrap">
            <input type="text" inputmode="decimal" enterkeyhint="done" class="tnum has-fixed-clear input-discount-green" id="recItemPromoPrice" data-no-global-undo="1" value="${initFree ? "" : esc(fmtRecEurInput(initPromoMinor))}" autocomplete="off"${initFree ? " disabled" : ""}>
            <button type="button" class="input-clear-btn is-always-visible" id="recItemClearPromoBtn" aria-label="Annulla prezzo scontato" title="Annulla prezzo scontato"${initFree ? " disabled" : ""}>\u00D7</button>
          </div>
        </div>
      </div>

      <div class="check-line-wrap" style="margin:2px 0 12px">
        <label class="check-line check-line-fit">
          <input type="checkbox" class="cb-3d" id="recItemFreeOffer"${initFree ? " checked" : ""}>
          <span>Offerta gratuita (0,00 \u20AC)</span>
        </label>
      </div>

      <div class="aisle-subtotal-bar">
        <div>
          <span class="aisle-sub-lbl">SUBTOTALE</span>
          <span class="aisle-sub-save is-green small tnum" id="recItemSaveHint"></span>
        </div>
        <strong class="aisle-sub-val tnum" id="recItemSubtotalVal">0,00 \u20AC</strong>
      </div>
    </div>
  `;

  const saveAction = async () => {
    const qty = parseQty($("#recItemQty").value);
    const packForValid = isIntQty ? "confezione" : "sfuso";
    if (!qtyValid(qty, isIntQty ? "pz" : qtyUnit, packForValid)) {
      showToast(isIntQty ? "Inserisci un numero intero da 1 a 9999." : "Inserisci una quantit\xE0 valida (max 9999, 3 decimali).");
      return;
    }
    const listPriceMinor = eurosFromInput(($("#recItemListPrice").value || "").trim());
    if (Number.isNaN(listPriceMinor)) {
      showToast("Controlla il prezzo di listino (0\u20139999, max 2 decimali).");
      return;
    }
    const isFree = Boolean($("#recItemFreeOffer").checked);
    let promoUnitMinor = null;
    if (isFree) {
      promoUnitMinor = 0;
    } else {
      const parsedPromo = eurosFromInput(($("#recItemPromoPrice").value || "").trim());
      if (Number.isNaN(parsedPromo)) {
        showToast("Controlla il prezzo scontato (0\u20139999, max 2 decimali).");
        return;
      }
      if (parsedPromo !== null && listPriceMinor !== null && !Number.isNaN(listPriceMinor) && parsedPromo >= listPriceMinor) {
        $("#recItemPromoPrice")?.classList.add("invalid");
        await alertDiscountPriceInvalid(listPriceMinor);
        $("#recItemPromoPrice")?.focus();
        return;
      }
      if (parsedPromo !== null && parsedPromo > 0) {
        promoUnitMinor = parsedPromo;
      }
    }

    if (isAdd) {
      const snapItem = buildReceiptItemSnapshotFromProduct(product, {
        storeId: draft.storeId || null,
        storeNameSnapshot: rs.isNone ? "Senza negozio" : rs.name,
        cMap,
        qty,
        listUnitPriceMinor: listPriceMinor,
        promoUnitMinor,
        isFreeOffer: isFree
      });
      draft.items = [...(draft.items || []), snapItem];
      closeModal(false);
      await renderReceiptDetail(receiptId, { preserveScroll: true });
      showToast("Articolo aggiunto alla spesa");
    } else {
      draft.items = (draft.items || []).map((x) => (x._uid === itemUid
        ? applyReceiptItemPricing(x, { qty, listUnitPriceMinor: listPriceMinor, promoUnitMinor, isFreeOffer: isFree })
        : x));
      closeModal(false);
      await renderReceiptDetail(receiptId, { preserveScroll: true });
      showToast("Articolo aggiornato");
    }
  };

  modal(
    isAdd ? "Aggiungi alla spesa" : "Modifica articolo",
    body,
    [
      { label: "Annulla", class: "btn-plain", action: () => closeModal(!!(isAdd && onReturn)) },
      { id: "recItemConfirmBtn", label: isAdd ? "Aggiungi" : "Applica", class: "btn-primary", disabled: !isAdd, action: saveAction }
    ],
    {
      alignTop: true,
      blueHeader: true,
      stickyFooter: true,
      closeButton: true,
      backdropClose: false,
      keepModalOnClose: !!(isAdd && onReturn),
      onClose: isAdd ? onReturn : undefined,
      instant: !!instant
    }
  );

  const qtyInp = $("#recItemQty");
  const listPrInp = $("#recItemListPrice");
  const promoPrInp = $("#recItemPromoPrice");
  const freeCb = $("#recItemFreeOffer");
  const clearPromoBtn = $("#recItemClearPromoBtn");
  const subValEl = $("#recItemSubtotalVal");
  const saveHintEl = $("#recItemSaveHint");
  const confirmBtn = $("#recItemConfirmBtn");

  bindNumericValidation(qtyInp, isIntQty ? { type: "int", min: 1, max: 9999 } : { type: "decimal", max: 9999, maxDecimals: 3 });
  bindNumericValidation(listPrInp, { type: "decimal", max: 9999.99, maxDecimals: 2 });
  bindNumericValidation(promoPrInp, { type: "decimal", max: 9999.99, maxDecimals: 2 });
  selectAllOnFocus(qtyInp);
  selectAllOnFocus(listPrInp);
  selectAllOnFocus(promoPrInp);
  if (listPrInp) listPrInp.dataset.undoInitial = fmtRecEurInput(initListMinor);

  const syncConfirmState = () => {
    if (isAdd || !confirmBtn) return;
    const curQty = parseQty(qtyInp.value);
    const qtyChanged = !Number.isFinite(curQty) || Math.abs(curQty - initQty) > 1e-6;
    const curListM = eurosFromInput(listPrInp.value);
    const listChanged = Number.isNaN(curListM) || curListM !== initListMinor;
    const curFree = Boolean(freeCb.checked);
    const freeChanged = curFree !== initFree;
    const rawPromoM = curFree ? null : eurosFromInput(promoPrInp.value);
    const normPromoM = curFree ? null : (rawPromoM !== null && !Number.isNaN(rawPromoM) && rawPromoM > 0 ? rawPromoM : null);
    const promoChanged = (!curFree && Number.isNaN(rawPromoM)) || normPromoM !== initPromoMinor;
    confirmBtn.disabled = !(qtyChanged || listChanged || freeChanged || promoChanged);
  };

  const recalc = () => {
    const qty = parseQty(qtyInp.value);
    const validQ = Number.isFinite(qty) && qty > 0 ? qty : 0;
    const listM = eurosFromInput(listPrInp.value);
    const rawPromoM = freeCb.checked ? 0 : eurosFromInput(promoPrInp.value);
    const promoM = freeCb.checked ? 0 : (rawPromoM !== null && !Number.isNaN(rawPromoM) && rawPromoM > 0 ? rawPromoM : null);
    if (clearPromoBtn) clearPromoBtn.disabled = freeCb.checked;

    const hasList = listM !== null && !Number.isNaN(listM) && listM >= 0;
    const promoTooHigh = !freeCb.checked && hasList && rawPromoM !== null && !Number.isNaN(rawPromoM) && rawPromoM >= listM;
    promoPrInp?.classList.toggle("invalid", promoTooHigh);

    syncConfirmState();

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

  $("#recItemQtyMinus")?.addEventListener("click", () => {
    const cur = parseQty(qtyInp.value);
    const stepU = isIntQty ? "pz" : qtyUnit;
    const next = quantityStepValue(Number.isFinite(cur) && cur > 0 ? cur : 1, stepU, -1);
    qtyInp.value = fmtQtyUnit(next, stepU);
    recalc();
  });
  $("#recItemQtyPlus")?.addEventListener("click", () => {
    const cur = parseQty(qtyInp.value);
    const stepU = isIntQty ? "pz" : qtyUnit;
    const next = quantityStepValue(Number.isFinite(cur) && cur > 0 ? cur : 1, stepU, 1);
    qtyInp.value = fmtQtyUnit(next, stepU);
    recalc();
  });

  freeCb.addEventListener("change", () => {
    promoPrInp.disabled = freeCb.checked;
    if (freeCb.checked) promoPrInp.value = "";
    recalc();
  });

  if (clearPromoBtn) {
    let lastClr = 0;
    const doClr = (e) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      if (freeCb.checked) return;
      const t = Date.now();
      if (t - lastClr < 220) return;
      lastClr = t;
      promoPrInp.value = "";
      recalc();
    };
    clearPromoBtn.addEventListener("touchstart", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    clearPromoBtn.addEventListener("mousedown", (e) => e.preventDefault());
    clearPromoBtn.addEventListener("pointerdown", doClr);
    clearPromoBtn.addEventListener("click", doClr);
  }

  qtyInp.addEventListener("input", recalc);
  listPrInp.addEventListener("input", recalc);
  promoPrInp.addEventListener("input", recalc);
  listPrInp.addEventListener("blur", () => {
    const c = eurosFromInput(listPrInp.value);
    if (c !== null && !Number.isNaN(c)) listPrInp.value = fmtRecEurInput(c);
  });

  promoPrInp.addEventListener("blur", () => {
    const c = eurosFromInput(promoPrInp.value);
    if (c !== null && !Number.isNaN(c)) promoPrInp.value = fmtRecEurInput(c);
    recalc();
  });

  qtyInp.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      e.preventDefault();
      if (listPrInp && !listPrInp.disabled) listPrInp.focus();
      else { qtyInp.blur(); releaseModalKeyboard(); }
    }
  });
  listPrInp.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      e.preventDefault();
      const c = eurosFromInput(listPrInp.value);
      if (c !== null && !Number.isNaN(c)) listPrInp.value = fmtRecEurInput(c);
      if (promoPrInp && !promoPrInp.disabled) promoPrInp.focus();
      else { listPrInp.blur(); releaseModalKeyboard(); }
    }
  });
  promoPrInp.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      e.preventDefault();
      const c = eurosFromInput(promoPrInp.value);
      if (c !== null && !Number.isNaN(c)) promoPrInp.value = fmtRecEurInput(c);
      recalc();
      promoPrInp.blur();
      releaseModalKeyboard();
    }
  });

  recalc();
}

function extractReceiptItemPricingState(it) {
  const hasList = it?.listUnitPriceMinor !== null && it?.listUnitPriceMinor !== undefined && !Number.isNaN(Number(it.listUnitPriceMinor)) && Number(it.listUnitPriceMinor) >= 0;
  const listMinor = hasList ? Number(it.listUnitPriceMinor) : null;
  const hasEff = !it?.priceMissing && it?.effectiveUnitPriceMinor !== null && it?.effectiveUnitPriceMinor !== undefined && !Number.isNaN(Number(it.effectiveUnitPriceMinor));
  const effMinor = hasEff ? Number(it.effectiveUnitPriceMinor) : null;
  const isFree = Boolean(it?.isFreeOffer) || (hasEff && effMinor === 0);
  const isPromo = Boolean(it?.isPromo) || isFree;
  const promoMinor = (!isFree && isPromo && hasEff && effMinor > 0) ? effMinor : null;
  const normalizedListMinor = listMinor !== null ? listMinor : (!isPromo && hasEff ? effMinor : null);
  const priceMissing = !isFree && promoMinor === null && normalizedListMinor === null;
  return {
    listMinor: normalizedListMinor,
    promoMinor,
    isFree,
    isPromo: isFree || promoMinor !== null,
    priceMissing,
    effectiveMinor: isFree ? 0 : (promoMinor !== null ? promoMinor : normalizedListMinor)
  };
}

function areReceiptItemPricesEqual(pA, pB) {
  return pA.listMinor === pB.listMinor &&
    pA.promoMinor === pB.promoMinor &&
    pA.isFree === pB.isFree &&
    pA.priceMissing === pB.priceMissing;
}

function getReceiptItemTransferMatchInfo(it, pMap, cMap) {
  const res = resolveReceiptItem(it, pMap, cMap);
  const snap = extractSnapshotParts(it);
  const packaging = snap.packaging === "sfuso" ? "sfuso" : "confezione";
  const packUnit = res.resolvedPackUnit || snap.packUnit || "pz";
  const packQty = packaging === "sfuso"
    ? 1
    : (Number.isFinite(Number(res.resolvedPackQty)) && Number(res.resolvedPackQty) > 0
      ? Math.round(Number(res.resolvedPackQty) * 1e3) / 1e3
      : null);
  const packPieces = res.resolvedPackPieces || null;
  const formatKey = `${packaging}|${packUnit}|${packQty ?? ""}|${packPieces ?? ""}`;
  const titleKey = norm(res.resolvedTitle);
  const brandKey = norm(res.resolvedBrand);
  const deptName = res.categoryIsNone ? "Senza reparto" : (res.resolvedCategoryName || "Senza reparto");
  const deptNorm = res.categoryIsNone ? "__none__" : norm(deptName);
  const pricing = extractReceiptItemPricingState(it);
  return {
    res,
    snap,
    packaging,
    packUnit,
    packQty,
    packPieces,
    formatKey,
    titleKey,
    brandKey,
    deptName,
    deptNorm,
    pricing
  };
}

function isSameTransferReceiptItem(infoA, itemA, infoB, itemB) {
  if (infoA.formatKey !== infoB.formatKey) return false;
  if (infoA.res.isLiveProduct && infoB.res.isLiveProduct && itemA?.productId && itemA.productId === itemB?.productId) {
    return true;
  }
  return infoA.titleKey === infoB.titleKey && infoA.brandKey === infoB.brandKey;
}

function formatTransferUnitPriceHtml(pricing, du) {
  const unitTxt = esc(du);
  if (pricing.priceMissing) return `<span class="muted">N/D</span>`;
  if (pricing.isFree) {
    const listPart = pricing.listMinor !== null ? ` <span class="muted">\u00B7 List. ${money(pricing.listMinor)}</span>` : "";
    return `<strong style="color:#548235">0,00 \u20AC/${unitTxt}</strong> <span class="muted">(Omaggio)</span>${listPart}`;
  }
  if (pricing.promoMinor !== null) {
    const listPart = pricing.listMinor !== null ? ` <span class="muted">\u00B7 List. ${money(pricing.listMinor)}</span>` : "";
    return `<strong style="color:#548235">${money(pricing.promoMinor)}/${unitTxt}</strong> <span class="muted">(Scontato)</span>${listPart}`;
  }
  return `<strong>${money(pricing.listMinor)}/${unitTxt}</strong>`;
}

function sumTransferItemQuantities(destItem, srcItem, snap) {
  const isSfuso = snap.packaging === "sfuso";
  const qtyUnit = destItem.unitSnapshot || snap.packUnit || "pz";
  const isIntQty = !isSfuso || qtyUnit === "pz";
  const raw = (Number(destItem.quantity) || 0) + (Number(srcItem.quantity) || 0);
  const sum = isIntQty
    ? Math.min(9999, Math.max(1, Math.round(raw)))
    : Math.min(9999, Math.round(raw * 1000) / 1000);
  return { sum, isIntQty, qtyUnit, du: receiptItemDisplayUnit(destItem) };
}

async function promptTransferDuplicateConflict({ srcItem, destItem, srcInfo, destInfo, destReceiptTitle }) {
  const samePrice = areReceiptItemPricesEqual(srcInfo.pricing, destInfo.pricing);
  const sameDept = srcInfo.deptNorm === destInfo.deptNorm;
  const { sum, isIntQty, qtyUnit, du } = sumTransferItemQuantities(destItem, srcItem, destInfo.snap);
  const stepUnit = isIntQty ? "pz" : qtyUnit;
  const destQtyTxt = `${fmtQtyUnit(Number(destItem.quantity) || 0, stepUnit)} ${du}`;
  const srcQtyTxt = `${fmtQtyUnit(Number(srcItem.quantity) || 0, stepUnit)} ${du}`;
  const sumQtyTxt = `${fmtQtyUnit(sum, stepUnit)} ${du}`;

  let introHtml = "";
  let noteHtml = "";
  if (sameDept && samePrice) {
    introHtml = `Nella spesa <strong>\u201C${esc(destReceiptTitle)}\u201D</strong> \xE8 gi\xE0 presente questo articolo con lo stesso reparto e lo stesso prezzo unitario.`;
    noteHtml = `Confermando, le quantit\xE0 verranno sommate.`;
  } else if (sameDept && !samePrice) {
    introHtml = `Nella spesa <strong>\u201C${esc(destReceiptTitle)}\u201D</strong> \xE8 gi\xE0 presente questo articolo con lo stesso reparto ma con <strong>prezzo unitario diverso</strong>.`;
    noteHtml = `I prezzi storici archiviati non vengono modificati: confermando, le quantit\xE0 verranno sommate mantenendo il <strong>prezzo unitario di destinazione</strong>.`;
  } else if (!sameDept && samePrice) {
    introHtml = `Nella spesa <strong>\u201C${esc(destReceiptTitle)}\u201D</strong> \xE8 gi\xE0 presente questo articolo con lo stesso prezzo unitario ma abbinato a un <strong>reparto diverso</strong>.`;
    noteHtml = `Le quantit\xE0 verranno sommate: scegli quale reparto abbinare oppure annulla l'operazione.`;
  } else {
    introHtml = `Nella spesa <strong>\u201C${esc(destReceiptTitle)}\u201D</strong> \xE8 gi\xE0 presente questo articolo con <strong>reparto e prezzo unitario diversi</strong>.`;
    noteHtml = `I prezzi storici archiviati non vengono modificati: le quantit\xE0 verranno sommate mantenendo il <strong>prezzo unitario di destinazione</strong> e il reparto selezionato.`;
  }

  const priceCmpHtml = !samePrice ? `
    <div class="rec-dup-cmp">
      <div class="rec-dup-cmp-row">
        <span class="rec-dup-cmp-lbl">Prezzo destinazione</span>
        <span class="rec-dup-cmp-val tnum">${formatTransferUnitPriceHtml(destInfo.pricing, du)}</span>
      </div>
      <div class="rec-dup-cmp-row">
        <span class="rec-dup-cmp-lbl">Prezzo origine</span>
        <span class="rec-dup-cmp-val tnum">${formatTransferUnitPriceHtml(srcInfo.pricing, du)}</span>
      </div>
    </div>
  ` : "";

  const deptChoiceHtml = !sameDept ? `
    <div class="rec-dup-dept-opts" role="radiogroup" aria-label="Scegli reparto da abbinare">
      <label class="rec-dup-dept-opt is-selected">
        <input type="radio" name="recDupDeptChoice" value="dest" checked>
        <span class="rec-dup-dept-opt-text">
          <span class="rec-dup-dept-opt-tag">Reparto spesa di destinazione</span>
          <span class="rec-dup-dept-opt-name">${esc(destInfo.deptName)}</span>
        </span>
      </label>
      <label class="rec-dup-dept-opt">
        <input type="radio" name="recDupDeptChoice" value="src">
        <span class="rec-dup-dept-opt-text">
          <span class="rec-dup-dept-opt-tag">Reparto articolo di origine</span>
          <span class="rec-dup-dept-opt-name">${esc(srcInfo.deptName)}</span>
        </span>
      </label>
    </div>
  ` : "";

  const bodyHtml = `
    <div class="rec-dup-dialog">
      <p class="rec-dup-note">${introHtml}</p>
      <div class="rec-dup-item-box">
        <div class="rec-dup-item-title">${destInfo.res.resolvedTitleHtml}</div>
        ${destInfo.res.resolvedBrand ? `<div class="rec-dup-item-brand">${esc(destInfo.res.resolvedBrand)}</div>` : ""}
        <div class="rec-dup-item-qty tnum">Quantit\xE0: ${esc(destQtyTxt)} + ${esc(srcQtyTxt)} \u2192 <strong>${esc(sumQtyTxt)}</strong></div>
      </div>
      ${priceCmpHtml}
      ${deptChoiceHtml}
      <p class="rec-dup-note">${noteHtml}</p>
    </div>
  `;

  let chosenDept = "dest";
  const yes = await confirmDialog(
    "Articolo gi\xE0 presente",
    bodyHtml,
    "Somma quantit\xE0",
    {
      overlay: true,
      rawBody: true,
      cancelFirst: true,
      confirmClass: "btn-primary",
      blueHeader: true,
      onMount: (overlay) => {
        if (sameDept) return;
        const radios = overlay.querySelectorAll('input[name="recDupDeptChoice"]');
        radios.forEach((radio) => {
          radio.addEventListener("change", () => {
            if (!radio.checked) return;
            chosenDept = radio.value === "src" ? "src" : "dest";
            overlay.querySelectorAll(".rec-dup-dept-opt").forEach((lbl) => {
              const r = lbl.querySelector('input[name="recDupDeptChoice"]');
              lbl.classList.toggle("is-selected", Boolean(r?.checked));
            });
          });
        });
      }
    }
  );
  return { confirmed: Boolean(yes), chosenDept, mergedQty: sum };
}

function mergeTransferReceiptItems({ destItem, srcItem, destInfo, srcInfo, chosenDept, mergedQty, destStoreId, destStoreName }) {
  const mergedBase = {
    ...stripReceiptItemUid(destItem),
    storeId: destStoreId,
    storeNameSnapshot: destStoreName
  };
  if (chosenDept === "src" && srcInfo.deptNorm !== destInfo.deptNorm) {
    mergedBase.categoryId = srcInfo.res.resolvedCategoryId;
    mergedBase.categoryNameSnapshot = srcInfo.deptName;
    if (destInfo.res.isLiveProduct) {
      if (srcInfo.res.isLiveProduct) {
        mergedBase.productId = srcItem.productId;
      } else {
        // Congela lo snapshot e scollega dal prodotto vivo per rispettare il reparto scelto
        mergedBase.productId = srcItem.productId || null;
        mergedBase.productNameSnapshot = destInfo.res.resolvedTitle;
        mergedBase.itemNameSnapshot = destInfo.res.resolvedItemName;
        mergedBase.productBrandSnapshot = destInfo.res.resolvedBrand;
        mergedBase.packUnitSnapshot = destInfo.res.resolvedPackUnit;
        mergedBase.packQtySnapshot = destInfo.res.resolvedPackQty;
        mergedBase.packPiecesSnapshot = destInfo.res.resolvedPackPieces;
      }
    } else if (srcInfo.res.isLiveProduct) {
      mergedBase.productId = srcItem.productId;
    }
  }
  return applyReceiptItemPricing(mergedBase, {
    qty: mergedQty,
    listUnitPriceMinor: destInfo.pricing.listMinor,
    promoUnitMinor: destInfo.pricing.promoMinor,
    isFreeOffer: destInfo.pricing.isFree
  });
}

async function openTransferReceiptItemsModal({ mode, draftState, selectedItems, pMap = {}, cMap = {}, sMap, storesList }) {
  const isMove = mode === "move";
  const draft = draftState.draft;
  const allReceipts = sortReceiptsDesc(await getAll("archivedReceipts"));
  const otherReceipts = allReceipts.filter((r) => r.id !== draft.id);
  const selCount = selectedItems.length;
  const selLabel = selCount === 1 ? "1 articolo selezionato" : `${selCount} articoli selezionati`;
  const initIso = receiptIsoDate(draft) || todayIsoDate();
  const initStoreId = draft.storeId && sMap[draft.storeId] ? draft.storeId : "";

  let destMode = otherReceipts.length ? "existing" : "new";
  let selectedTargetId = null;
  let searchQ = "";

  const storeOptions = [{ id: "", name: "Senza negozio" }].concat(
    storesList.map((s) => {
      const chip = storeHasColors(s) ? storeChipHtml(s) : esc(s.name);
      return { id: s.id, name: s.name, labelHtml: chip, menuHtml: `<span class="dd-store-opt">${chip}</span>` };
    })
  );

  const body = `
    <div class="rec-transfer-sheet">
      <div class="rec-transfer-sub muted small">${esc(selLabel)}</div>
      <div class="seg-control compact-seg adj-type-seg" id="recTransferModeSeg" style="margin-bottom:12px">
        <button type="button" class="seg-btn${destMode === "existing" ? " active" : ""}" data-tr-mode="existing"${otherReceipts.length ? "" : " disabled"}>Spesa esistente (${otherReceipts.length})</button>
        <button type="button" class="seg-btn${destMode === "new" ? " active" : ""}" data-tr-mode="new">Nuova spesa</button>
      </div>

      <div id="recTransferExistingPane"${destMode === "existing" ? "" : " class=\"hidden\""}>
        <div class="search-wrap" style="margin-bottom:10px">
          <input type="search" id="recTransferSearch" class="search-input" maxlength="25" placeholder="Cerca spesa, negozio o data\u2026" autocomplete="off">
        </div>
        <div class="list-stack rec-transfer-list" id="recTransferList"></div>
      </div>

      <div id="recTransferNewPane"${destMode === "new" ? "" : " class=\"hidden\""}>
        <div class="field">
          <label for="trNewDateText">Data spesa</label>
          <div class="wiz-date-row">
            <input id="trNewDateText" type="text" inputmode="numeric" enterkeyhint="done" maxlength="10" class="tnum wiz-date-input" value="${esc(fmtIsoDate(initIso))}" placeholder="GG/MM/AAAA" autocomplete="off">
            <button type="button" class="icon-btn-subtle wiz-date-cal-btn" id="trNewDateCalBtn" aria-label="Apri calendario" title="Scegli data">
              ${ICONS.calendar}
              <input id="trNewDatePicker" type="date" class="wiz-date-native-overlay" value="${initIso}" tabindex="-1" aria-hidden="true">
            </button>
          </div>
        </div>
        <div class="field">
          <label>Negozio</label>
          ${customDropdown("trNewStore", initStoreId, storeOptions, false, false, false)}
        </div>
        <div class="field" style="margin-bottom:0">
          <label for="trNewNote">Nome spesa <span class="label-hint">(max 20)</span></label>
          <input id="trNewNote" type="text" maxlength="20" enterkeyhint="done" value="" placeholder="Es. Spesa separata" autocomplete="off">
        </div>
      </div>
    </div>
  `;

  const confirmTransfer = async () => {
    const isAllMoved = isMove && selCount >= (draft.items || []).length;
    let destReceiptOrig = null;
    let destReceiptNext = null;
    let isNewDest = false;
    let destStoreId = null;
    let destStoreName = "Senza negozio";
    let mergedCount = 0;
    let addedCount = 0;

    if (destMode === "existing") {
      if (!selectedTargetId) {
        showToast("Seleziona una spesa di destinazione.");
        return;
      }
      const targetDb = await getOne("archivedReceipts", selectedTargetId);
      if (!targetDb) {
        showToast("La spesa selezionata non \xE8 pi\xF9 disponibile.");
        return;
      }
      destReceiptOrig = {
        ...targetDb,
        items: (Array.isArray(targetDb.items) ? targetDb.items : []).map((x) => ({ ...x })),
        adjustments: (Array.isArray(targetDb.adjustments) ? targetDb.adjustments : []).map((a) => ({ ...a }))
      };
      const targetRs = resolveReceiptStore(targetDb, sMap);
      destStoreId = targetDb.storeId || null;
      destStoreName = targetRs.isNone ? "Senza negozio" : targetRs.name;
      const destReceiptTitle = (targetDb.note || targetDb.sourceListName || destStoreName || "Spesa").trim();
      const workingItems = (Array.isArray(targetDb.items) ? targetDb.items : []).map((x) => ({ ...x }));

      for (const srcItem of selectedItems) {
        const srcInfo = getReceiptItemTransferMatchInfo(srcItem, pMap, cMap);
        let matchIdx = -1;
        let matchInfo = null;
        for (let i = 0; i < workingItems.length; i++) {
          const candInfo = getReceiptItemTransferMatchInfo(workingItems[i], pMap, cMap);
          if (isSameTransferReceiptItem(srcInfo, srcItem, candInfo, workingItems[i])) {
            matchIdx = i;
            matchInfo = candInfo;
            break;
          }
        }
        if (matchIdx >= 0 && matchInfo) {
          const dupRes = await promptTransferDuplicateConflict({
            srcItem,
            destItem: workingItems[matchIdx],
            srcInfo,
            destInfo: matchInfo,
            destReceiptTitle
          });
          if (!dupRes.confirmed) return;
          workingItems[matchIdx] = mergeTransferReceiptItems({
            destItem: workingItems[matchIdx],
            srcItem,
            destInfo: matchInfo,
            srcInfo,
            chosenDept: dupRes.chosenDept,
            mergedQty: dupRes.mergedQty,
            destStoreId,
            destStoreName
          });
          mergedCount++;
        } else {
          workingItems.push({
            ...stripReceiptItemUid(srcItem),
            storeId: destStoreId,
            storeNameSnapshot: destStoreName
          });
          addedCount++;
        }
      }

      destReceiptNext = {
        ...targetDb,
        items: workingItems,
        updatedAt: now()
      };
    } else {
      const dateInp = $("#trNewDateText");
      const purchaseDate = parseItDateToIso(dateInp?.value || "");
      if (!purchaseDate) {
        dateInp?.classList.add("invalid");
        dateInp?.focus();
        showToast("Inserisci una data valida.");
        return;
      }
      const newStoreVal = ($("#trNewStore")?.value || "").trim();
      const newStoreObj = newStoreVal ? sMap[newStoreVal] : null;
      destStoreId = newStoreObj ? newStoreObj.id : null;
      destStoreName = newStoreObj ? newStoreObj.name : "Senza negozio";
      const note = ($("#trNewNote")?.value || "").trim().slice(0, 20);
      const ts = now();
      const clonedItems = selectedItems.map((it) => ({
        ...stripReceiptItemUid(it),
        storeId: destStoreId,
        storeNameSnapshot: destStoreName
      }));
      addedCount = clonedItems.length;
      isNewDest = true;
      destReceiptNext = {
        id: uuid(),
        schemaVersion: 1,
        itemsOrderedByList: true,
        archivedAt: ts,
        purchaseDate,
        storeId: destStoreId,
        storeNameSnapshot: destStoreName,
        storeBgColorSnapshot: newStoreObj?.bgColor || null,
        storeTextColorSnapshot: newStoreObj?.textColor || null,
        sourceListName: null,
        note,
        currency: "EUR",
        items: clonedItems,
        adjustments: [],
        updatedAt: ts
      };
    }

    const isPendingSource = Boolean(draftState.isPendingArchive);
    if (isAllMoved) {
      const adjCount = (draft.adjustments || []).length;
      const adjWarn = adjCount > 0
        ? `<br><br>Nota: anche le <strong>${adjCount}</strong> aggiunte/detrazioni registrate su questo scontrino verranno rimosse.`
        : "";
      const yes = await confirmDialog(
        isPendingSource ? "Annulla spesa di origine" : "Elimina scontrino di origine",
        isPendingSource
          ? `Spostando tutti gli articoli, questa spesa da archiviare rester\xE0 vuota e verr\xE0 <strong>annullata</strong>. Vuoi procedere?${adjWarn}`
          : `Spostando tutti gli articoli, lo scontrino di origine rester\xE0 vuoto e verr\xE0 <strong>eliminato</strong>. Vuoi procedere?${adjWarn}`,
        isPendingSource ? "Sposta e annulla" : "Sposta ed elimina",
        { overlay: true, cancelFirst: true, blueHeader: true }
      );
      if (!yes) return;
    } else if (!(destMode === "existing" && mergedCount === selCount)) {
      const destLabel = isNewDest
        ? (destReceiptNext.note ? `la nuova spesa \u201C${esc(destReceiptNext.note)}\u201D` : `una nuova spesa (${esc(fmtIsoDate(destReceiptNext.purchaseDate))})`)
        : `la spesa \u201C${esc((destReceiptNext.note || destReceiptNext.sourceListName || destStoreName || "Spesa").trim())}\u201D`;
      const confirmTitle = isMove
        ? (selCount === 1 ? "Sposta articolo" : "Sposta articoli")
        : (selCount === 1 ? "Copia articolo" : "Copia articoli");
      const mergeDetail = mergedCount > 0 && addedCount > 0
        ? `<br><span class="muted small">(${mergedCount} ${mergedCount === 1 ? "unito per somma quantit\xE0" : "uniti per somma quantit\xE0"}, ${addedCount} ${addedCount === 1 ? "aggiunto" : "aggiunti"})</span>`
        : "";
      const confirmMsg = isMove
        ? (selCount === 1 ? `Vuoi spostare l'articolo selezionato in <strong>${destLabel}</strong>?` : `Vuoi spostare i <strong>${selCount}</strong> articoli selezionati in <strong>${destLabel}</strong>?${mergeDetail}`)
        : (selCount === 1 ? `Vuoi copiare l'articolo selezionato in <strong>${destLabel}</strong>?` : `Vuoi copiare i <strong>${selCount}</strong> articoli selezionati in <strong>${destLabel}</strong>?${mergeDetail}`);
      const yes = await confirmDialog(
        confirmTitle,
        confirmMsg,
        isMove ? "Sposta" : "Copia",
        { overlay: true, cancelFirst: true, confirmClass: "btn-primary", blueHeader: true }
      );
      if (!yes) return;
    }

    const sourceDbOrig = isPendingSource ? null : await getOne("archivedReceipts", draft.id);
    const prevSourceCopy = sourceDbOrig
      ? {
        ...sourceDbOrig,
        items: (Array.isArray(sourceDbOrig.items) ? sourceDbOrig.items : []).map((x) => ({ ...x })),
        adjustments: (Array.isArray(sourceDbOrig.adjustments) ? sourceDbOrig.adjustments : []).map((a) => ({ ...a }))
      }
      : null;
    const prevDraftItems = (draft.items || []).map((x) => ({ ...x }));

    const moveUidSet = new Set(selectedItems.map((x) => x._uid));
    const tx = state.db.transaction("archivedReceipts", "readwrite");
    const os = tx.objectStore("archivedReceipts");
    os.put(destReceiptNext);

    if (isMove) {
      if (isAllMoved) {
        if (!isPendingSource) os.delete(draft.id);
      } else {
        draft.items = (draft.items || []).filter((x) => !moveUidSet.has(x._uid));
        if (!isPendingSource) {
          const nextSource = { ...stripReceiptForDb(draft), updatedAt: now() };
          os.put(nextSource);
        }
      }
    }
    await txDone(tx);

    closeModal(false);

    const destTitle = (destReceiptNext.note || destReceiptNext.sourceListName || destStoreName || "spesa").trim();
    const actionTxt = isMove
      ? (selCount === 1 ? `Articolo spostato in ${destTitle}` : `${selCount} articoli spostati in ${destTitle}`)
      : (selCount === 1 ? `Articolo copiato in ${destTitle}` : `${selCount} articoli copiati in ${destTitle}`);

    if (isMove && isAllMoved) {
      const deletedSourceId = draft.id;
      const pendingQ = isPendingSource ? state.pendingArchiveQueue : null;
      state.detailReceiptDraft = null;
      state.detailReceiptLeaveGuard = null;
      state.detailReceiptState = {};
      if (pendingQ && pendingQ.index + 1 < pendingQ.entries.length) {
        pendingQ.index++;
        const nextRec = pendingQ.entries[pendingQ.index].receipt;
        state.detailReceiptId = nextRec.id;
        await renderReceiptDetail(nextRec.id);
        showToast(actionTxt);
        return;
      }
      if (isPendingSource) {
        state.pendingArchiveQueue = null;
        state.archiveWizardCancelFn = null;
        state.pageStack = [{ page: "archive", archiveTab: "receipts" }];
      }
      state.detailReceiptId = destReceiptNext.id;
      await renderReceiptDetail(destReceiptNext.id);
      showUndoToast(actionTxt, async () => {
        const utx = state.db.transaction("archivedReceipts", "readwrite");
        const uos = utx.objectStore("archivedReceipts");
        if (!isPendingSource && prevSourceCopy) uos.put(prevSourceCopy);
        if (isNewDest) uos.delete(destReceiptNext.id);
        else if (destReceiptOrig) uos.put(destReceiptOrig);
        await txDone(utx);
        state.detailReceiptDraft = null;
        state.detailReceiptLeaveGuard = null;
        if (!isPendingSource && state.page === "receiptDetail" && state.detailReceiptId === destReceiptNext.id) {
          state.detailReceiptId = deletedSourceId;
          await renderReceiptDetail(deletedSourceId);
        } else {
          await render();
        }
      });
      return;
    }

    if (isMove && !isPendingSource) {
      draftState.baselineJson = canonicalReceiptDraftJson(draft);
      draftState.justArchived = false;
    }
    draftState.selectMode = false;
    draftState.selectedUids.clear();
    await renderReceiptDetail(draft.id, { preserveScroll: true });

    showUndoToast(actionTxt, async () => {
      const utx = state.db.transaction("archivedReceipts", "readwrite");
      const uos = utx.objectStore("archivedReceipts");
      if (isMove && !isPendingSource && prevSourceCopy) uos.put(prevSourceCopy);
      if (isNewDest) uos.delete(destReceiptNext.id);
      else if (destReceiptOrig) uos.put(destReceiptOrig);
      await txDone(utx);
      if (isMove && isPendingSource) {
        if (state.detailReceiptDraft?.receiptId === draft.id) {
          state.detailReceiptDraft.draft.items = prevDraftItems;
        }
      } else if (isMove) {
        state.detailReceiptDraft = null;
      }
      if (state.page === "receiptDetail" && state.detailReceiptId === draft.id) {
        await renderReceiptDetail(draft.id, { preserveScroll: true });
      } else {
        await render();
      }
    });
  };

  modal(
    isMove ? "Sposta articoli" : "Copia articoli",
    body,
    [
      { label: "Annulla", class: "btn-plain", action: () => closeModal(false) },
      {
        id: "recTransferConfirmBtn",
        label: isMove ? "Sposta" : "Copia",
        class: "btn-primary",
        disabled: destMode === "existing",
        action: confirmTransfer
      }
    ],
    { alignTop: true, blueHeader: true, stickyFooter: true, closeButton: true, backdropClose: false }
  );

  wireCustomDropdown("trNewStore");

  const existingPane = $("#recTransferExistingPane");
  const newPane = $("#recTransferNewPane");
  const listEl = $("#recTransferList");
  const searchInp = $("#recTransferSearch");
  const confirmBtn = $("#recTransferConfirmBtn");
  const dateTextInp = $("#trNewDateText");
  const datePicker = $("#trNewDatePicker");
  const noteInp = $("#trNewNote");

  const syncConfirmBtn = () => {
    if (!confirmBtn) return;
    confirmBtn.disabled = destMode === "existing" ? !selectedTargetId : false;
  };

  const paintOtherReceipts = () => {
    if (!listEl) return;
    const q = searchNorm(searchQ);
    const filtered = otherReceipts.filter((r) => {
      if (!q) return true;
      const rStore = resolveReceiptStore(r, sMap);
      const rDate = fmtIsoDate(receiptIsoDate(r), r.archivedAt);
      const hay = searchNorm(`${r.note || ""} ${r.sourceListName || ""} ${rStore.name} ${rDate}`);
      return hay.includes(q);
    });
    if (!filtered.length) {
      listEl.innerHTML = `<div class="empty-inline">Nessuna spesa corrisponde alla ricerca.</div>`;
      return;
    }
    listEl.innerHTML = filtered.map((r) => {
      const rStore = resolveReceiptStore(r, sMap);
      const rDate = fmtIsoDate(receiptIsoDate(r), r.archivedAt);
      const rTot = computeReceiptTotals(r);
      const rTitle = (r.note || r.sourceListName || "Spesa").trim();
      const isSel = r.id === selectedTargetId;
      return `
        <button type="button" class="list-row rec-transfer-row${isSel ? " is-saved-selected" : ""}" data-tr-target="${r.id}">
          <div class="rec-transfer-row-top">
            <span class="rec-transfer-store">${rStore.isNone ? '<span class="it">Senza negozio</span>' : storeChipHtml(rStore, { defaultBold: true })}</span>
            <span class="receipt-date-pill tnum">${rDate}</span>
          </div>
          <div class="rec-transfer-row-bot">
            <span class="rec-transfer-name">${esc(rTitle)}</span>
            <span class="muted small tnum rec-transfer-meta">${rTot.itemsCount} art. \u00B7 <strong>${money(rTot.finalTotalMinor)}</strong></span>
          </div>
        </button>
      `;
    }).join("");

    listEl.querySelectorAll("[data-tr-target]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tid = btn.dataset.trTarget;
        selectedTargetId = selectedTargetId === tid ? null : tid;
        listEl.querySelectorAll("[data-tr-target]").forEach((x) => {
          x.classList.toggle("is-saved-selected", x.dataset.trTarget === selectedTargetId);
        });
        syncConfirmBtn();
      });
    });
  };

  document.querySelectorAll("[data-tr-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.disabled) return;
      destMode = btn.dataset.trMode;
      document.querySelectorAll("[data-tr-mode]").forEach((b) => b.classList.toggle("active", b === btn));
      existingPane?.classList.toggle("hidden", destMode !== "existing");
      newPane?.classList.toggle("hidden", destMode !== "new");
      syncConfirmBtn();
    });
  });

  if (searchInp) {
    attachSearchClear(searchInp, () => {
      searchQ = "";
      paintOtherReceipts();
    });
    searchInp.addEventListener("input", () => {
      searchQ = searchInp.value.slice(0, 25);
      paintOtherReceipts();
    });
  }

  if (dateTextInp) {
    dateTextInp.dataset.undoInitial = fmtIsoDate(initIso);
    selectAllOnFocus(dateTextInp);
    let lastDateDel = false;
    dateTextInp.addEventListener("beforeinput", (e) => {
      lastDateDel = (e.inputType || "").startsWith("delete");
    });
    dateTextInp.addEventListener("input", () => {
      const digits = String(dateTextInp.value || "").replace(/\D/g, "").slice(0, 8);
      let formatted = digits;
      if (digits.length === 2) formatted = lastDateDel ? digits : `${digits}/`;
      else if (digits.length > 2 && digits.length < 4) formatted = `${digits.slice(0, 2)}/${digits.slice(2)}`;
      else if (digits.length === 4) formatted = lastDateDel ? `${digits.slice(0, 2)}/${digits.slice(2)}` : `${digits.slice(0, 2)}/${digits.slice(2)}/`;
      else if (digits.length > 4) formatted = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
      if (dateTextInp.value !== formatted) dateTextInp.value = formatted;
      lastDateDel = false;
      dateTextInp.classList.remove("invalid");
      const iso = parseItDateToIso(dateTextInp.value);
      if (iso && datePicker) datePicker.value = iso;
    });
    dateTextInp.addEventListener("blur", () => {
      const iso = parseItDateToIso(dateTextInp.value);
      if (iso) {
        dateTextInp.value = fmtIsoDate(iso);
        if (datePicker) datePicker.value = iso;
        dateTextInp.classList.remove("invalid");
      }
    });
  }
  if (datePicker) {
    datePicker.addEventListener("click", () => { try { datePicker.showPicker?.(); } catch (_) {} });
    datePicker.addEventListener("change", () => {
      const iso = datePicker.value;
      if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) && dateTextInp) {
        const formatted = fmtIsoDate(iso);
        dateTextInp.value = formatted;
        dateTextInp.classList.remove("invalid");
        resetGlobalInputUndoBaseline(dateTextInp, formatted);
      }
    });
  }
  if (noteInp) {
    noteInp.addEventListener("input", () => {
      if (noteInp.value.length > 20) noteInp.value = noteInp.value.slice(0, 20);
    });
    noteInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.keyCode === 13) {
        e.preventDefault();
        noteInp.blur();
        releaseModalKeyboard();
      }
    });
  }

  paintOtherReceipts();
  syncConfirmBtn();
}

let suppressRecItemClickUntil = 0;

export async function renderReceiptDetail(receiptId, opts = {}) {
  const prevScrollY = opts?.preserveScroll ? getAppScrollTop() : 0;
  document.querySelectorAll(".saved-rename-overlay.is-fixed-overlay").forEach((el) => el.remove());
  const pendingQueue = state.pendingArchiveQueue;
  const pendingEntry = pendingQueue && pendingQueue.entries[pendingQueue.index]?.receipt?.id === receiptId
    ? pendingQueue.entries[pendingQueue.index]
    : null;
  const isPendingArchive = Boolean(pendingEntry);
  const receiptFromDb = isPendingArchive ? null : await getOne("archivedReceipts", receiptId);
  const sourceReceipt = isPendingArchive ? pendingEntry.receipt : receiptFromDb;
  if (!sourceReceipt) {
    state.detailReceiptDraft = null;
    state.detailReceiptLeaveGuard = null;
    goBack("archive");
    return;
  }

  const [products, cats, storesList, routes, prices] = await Promise.all([
    getAll("products"),
    getAll("categories"),
    allStoresSorted(),
    getAll("storeCategoryRoutes"),
    getAll("productPrices")
  ]);

  const pMap = Object.fromEntries(products.map((p) => [p.id, p]));
  const cMap = Object.fromEntries(cats.map((c) => [c.id, c]));
  const sMap = Object.fromEntries(storesList.map((s) => [s.id, s]));
  const priceLookup = buildPriceLookup(prices);

  const ds = initOrReuseReceiptDraft(sourceReceipt, {
    justArchived: Boolean(state.detailReceiptState?.justArchived),
    isPendingArchive
  });
  const receipt = ds.draft;

  // Rimuove eventuali UID selezionati non più presenti nella bozza
  const validUidSet = new Set((receipt.items || []).map((x) => x._uid));
  for (const uid of [...ds.selectedUids]) {
    if (!validUidSet.has(uid)) ds.selectedUids.delete(uid);
  }
  if (!(receipt.items || []).length) {
    ds.selectMode = false;
    ds.selectedUids.clear();
  }

  const isDraftDirty = () => canonicalReceiptDraftJson(receipt) !== ds.baselineJson;
  const canSaveDraft = () => ((receipt.items || []).length > 0) && (isDraftDirty() || ds.isPendingArchive || ds.justArchived);

  const exitPendingReceipt = async () => {
    state.detailReceiptDraft = null;
    state.detailReceiptLeaveGuard = null;
    state.detailReceiptState = {};
    if (pendingQueue && pendingQueue.index + 1 < pendingQueue.entries.length) {
      pendingQueue.index++;
      const nextRec = pendingQueue.entries[pendingQueue.index].receipt;
      state.detailReceiptId = nextRec.id;
      await setPage("receiptDetail", { remember: false });
      return;
    }
    const savedSoFar = pendingQueue?.savedCount || 0;
    state.pendingArchiveQueue = null;
    if (savedSoFar > 0) {
      state.archiveWizardCancelFn = null;
      state.archiveTab = "receipts";
      await setPage("archive", { clearStack: true });
    } else {
      goBack("archiveWizard");
    }
  };

  const leaveReceiptDetail = async (fallbackPage = "archive") => {
    if (ds.selectMode) {
      ds.selectMode = false;
      ds.selectedUids.clear();
      await renderReceiptDetail(receiptId, { preserveScroll: true });
      return;
    }
    if (isPendingArchive) {
      const isMulti = pendingQueue && pendingQueue.total > 1;
      const yes = await confirmDialog(
        isMulti ? "Salta spesa" : "Annulla archiviazione",
        isMulti
          ? `Questa spesa (${pendingQueue.index + 1} di ${pendingQueue.total}) non \xE8 ancora stata archiviata. Vuoi saltarla senza archiviarla?`
          : "Questa spesa non \xE8 ancora stata archiviata. Vuoi tornare indietro senza archiviarla?",
        isMulti ? "Salta spesa" : "Torna indietro",
        { cancelFirst: true, blueHeader: true, cancelLabel: "Resta" }
      );
      if (!yes) return;
      await exitPendingReceipt();
      return;
    }
    if (isDraftDirty()) {
      const yes = await confirmDialog(
        "Modifiche non salvate",
        "Hai modifiche non ancora salvate in questa spesa. Vuoi uscire senza salvare?",
        "Esci senza salvare",
        { cancelFirst: true, blueHeader: true, cancelLabel: "Resta" }
      );
      if (!yes) return;
    }
    state.detailReceiptDraft = null;
    state.detailReceiptLeaveGuard = null;
    state.detailReceiptState = {};
    goBack(fallbackPage || "archive");
  };
  state.detailReceiptLeaveGuard = leaveReceiptDetail;

  const rs = resolveReceiptStore(receipt, sMap);
  const tot = computeReceiptTotals(receipt);
  const dateStr = fmtIsoDate(receiptIsoDate(receipt), receipt.archivedAt);
  const resolvedItems = sortResolvedReceiptItems(
    (receipt.items || []).map((it) => resolveReceiptItem(it, pMap, cMap)),
    receipt.storeId,
    sMap,
    routes
  );

  const headerSub = isPendingArchive
    ? (pendingQueue.total > 1
      ? `Configura spesa ${pendingQueue.index + 1} di ${pendingQueue.total} \u00B7 ${dateStr}`
      : `Configura spesa del ${dateStr}`)
    : `Scontrino del ${dateStr}`;
  updateHeader(rs.isNone ? "Senza negozio" : rs.name, headerSub);

  const adjustments = Array.isArray(receipt.adjustments) ? receipt.adjustments : [];
  let adjType = state.detailReceiptState?.adjType === "deduct" ? "deduct" : "add";
  let adjOpen = Boolean(state.detailReceiptState?.adjOpen);
  const savingsMinor = Math.max(0, tot.promoSavingsMinor);
  const savingsPct = tot.listTotalMinor > 0 && savingsMinor > 0
    ? Math.round((savingsMinor / tot.listTotalMinor) * 100)
    : 0;
  const savingsPctStr = savingsPct.toLocaleString("it-IT", { maximumFractionDigits: 0 });
  const netAdjMinor = tot.additionsMinor - tot.deductionsMinor;
  const adjSubtotalStr = netAdjMinor > 0
    ? `+${money(netAdjMinor)}`
    : (netAdjMinor < 0 ? `\u2212${money(Math.abs(netAdjMinor))}` : money(0));
  const savingsSourceLabel = savingsMinor > 0 ? "Da Promo sul Listino" : "Nessuno sconto";
  const selCount = ds.selectedUids.size;
  const allSelected = resolvedItems.length > 0 && selCount === resolvedItems.length;

  $("#appMain").innerHTML = `
    <div class="subpage-layout" id="recDetailLayout">
      <section class="card form-card blue-card receipt-hero-card">
        <div class="receipt-detail-head">
          <div>${rs.isNone ? '<span class="it">Senza negozio</span>' : storeChipHtml(rs, { defaultBold: true })}</div>
          <span class="receipt-date-pill tnum">${dateStr}</span>
        </div>
        <div class="field" style="margin:10px 0 10px">
          <label for="recNoteInput">Nome spesa <span class="label-hint">(max 20)</span></label>
          <input id="recNoteInput" type="text" maxlength="20" enterkeyhint="done" placeholder="Es. Spesa settimanale" value="${esc(receipt.note || "")}" autocomplete="off">
        </div>

        <div class="home-month-kpis rec-kpi-grid">
          <div class="kpi-mini kpi-mini-total rec-kpi-hero">
            <div class="rec-kpi-hero-main">
              <span class="rec-kpi-hero-ico" aria-hidden="true">${ICONS.receipt}</span>
              <div class="rec-kpi-hero-copy">
                <span class="kpi-mini-lbl">Totale cassa</span>
                <strong class="kpi-mini-val tnum kpi-val-fit">${money(tot.finalTotalMinor)}</strong>
              </div>
            </div>
            <div class="rec-kpi-sub rec-kpi-hero-sub tnum">Solo articoli: ${money(tot.itemsSubtotalMinor)}</div>
          </div>

          <div class="kpi-mini rec-kpi-subcard rec-kpi-savings${savingsMinor > 0 ? " has-savings" : ""}">
            <div class="rec-kpi-card-top">
              <div class="rec-kpi-card-copy">
                <span class="kpi-mini-lbl">Risparmio</span>
                <strong class="kpi-mini-val ${savingsMinor > 0 ? "savings-green" : "rec-kpi-val-zero"} tnum kpi-val-fit">${money(savingsMinor)}</strong>
              </div>
              <div class="rec-kpi-dial rec-kpi-dial-pct${savingsMinor > 0 ? " has-savings" : ""}" aria-label="Risparmio ${savingsPctStr}%">
                <span class="rec-kpi-pct-txt tnum${savingsPct >= 100 ? " is-wide" : ""}">${savingsPctStr}%</span>
              </div>
            </div>
            <div class="rec-kpi-sub">${savingsSourceLabel}</div>
          </div>
        </div>

        <div class="receipt-adj-embedded${adjOpen ? "" : " is-collapsed"}" id="recAdjSection">
          <div class="receipt-band-head receipt-adj-band-head" id="recAdjHead" role="button" tabindex="0" aria-expanded="${adjOpen ? "true" : "false"}">
            <div class="receipt-adj-head-row">
              <div class="receipt-band-left">
                <h2 class="section-title kpi-lbl-fit">Aggiunte e detrazioni</h2>
                <span class="count-pill-circle tnum">${adjustments.length}</span>
              </div>
              <div class="receipt-band-right">
                <span class="receipt-band-total-pill receipt-adj-total-pill tnum${netAdjMinor > 0 ? " is-add" : (netAdjMinor < 0 ? " is-deduct" : "")}">${adjSubtotalStr}</span>
                <button type="button" class="receipt-collapse-btn${adjOpen ? " is-open" : ""}" id="recAdjToggle" aria-expanded="${adjOpen ? "true" : "false"}" aria-label="${adjOpen ? "Comprimi" : "Espandi"} aggiunte e detrazioni" title="${adjOpen ? "Comprimi" : "Espandi"}">${ICONS.chevronDown}</button>
              </div>
            </div>
            ${(tot.additionsMinor > 0 || tot.deductionsMinor > 0) ? `
              <div class="receipt-adj-summary muted small tnum">
                ${tot.additionsMinor > 0 ? `<span class="adj-amt-add">Aggiunte: +${money(tot.additionsMinor)}</span>` : ""}
                ${tot.additionsMinor > 0 && tot.deductionsMinor > 0 ? '<span class="meta-sep">\u00B7</span>' : ""}
                ${tot.deductionsMinor > 0 ? `<span class="savings-green">Detrazioni: \u2212${money(tot.deductionsMinor)}</span>` : ""}
              </div>
            ` : ""}
          </div>

          <div id="recAdjBody" class="receipt-band-body${adjOpen ? "" : " hidden"}">
            <div class="seg-control compact-seg adj-type-seg" id="adjTypeSeg" style="margin-bottom:10px">
              <button type="button" class="seg-btn${adjType === "add" ? " active" : ""}" data-adj-type="add">${ICONS.adjAddCircle}<span>Aggiunte</span></button>
              <button type="button" class="seg-btn${adjType === "deduct" ? " active" : ""}" data-adj-type="deduct">${ICONS.adjDeductCircle}<span>Detrazioni</span></button>
            </div>

            <div id="adjSelectWrap" class="adj-select-wrap"></div>

            <div class="adj-amount-action-row">
              <div class="input-clear-wrap adj-amt-wrap">
                <span class="adj-amt-sign ${adjType === "add" ? "is-add" : "is-deduct"} is-disabled" id="adjAmtSign" aria-hidden="true">${adjType === "add" ? "+" : "\u2212"}</span>
                <input id="adjAmtInput" type="text" inputmode="decimal" enterkeyhint="done" class="tnum has-fixed-clear adj-amt-input" data-no-global-undo="1" placeholder="0,00" autocomplete="off" disabled>
                <button type="button" class="input-clear-btn is-always-visible" id="adjClearAmtBtn" aria-label="Cancella importo" title="Cancella importo" disabled>\u00D7</button>
              </div>
              <button type="button" class="btn ${adjType === "add" ? "btn-adj-add" : "btn-adj-deduct"}" id="adjAddBtn">${adjType === "add" ? "Aggiungi" : "Detrai"}</button>
            </div>

            <div class="adj-list-divider hidden" id="adjListDivider"></div>

            <div class="list-stack adj-summary-list" id="adjList"></div>
          </div>
        </div>
      </section>

      <section class="card form-card blue-card receipt-section-card">
        <div class="receipt-band-head receipt-items-band-head${ds.selectMode ? " is-selecting" : ""}">
          ${ds.selectMode ? `
            <div class="rec-select-bar">
              <div class="rec-select-bar-top">
                <label class="rec-select-all-lbl">
                  <input type="checkbox" class="cb-3d" id="recSelectAllCb"${allSelected ? " checked" : ""}>
                  <span id="recSelectCountTxt" class="tnum">${selCount} di ${resolvedItems.length} selezionati</span>
                </label>
                <button type="button" class="rec-select-close-btn" id="recExitSelectBtn" aria-label="Esci dalla selezione" title="Chiudi selezione">\u00D7</button>
              </div>
              <div class="rec-select-actions">
                <button type="button" class="btn btn-secondary btn-small rec-sel-act-btn" id="recBulkCopyBtn"${selCount ? "" : " disabled"}>${ICONS.copy}<span>Copia</span></button>
                <button type="button" class="btn btn-secondary btn-small rec-sel-act-btn" id="recBulkMoveBtn"${selCount ? "" : " disabled"}>${ICONS.replace}<span>Sposta</span></button>
                <button type="button" class="btn btn-danger-outline btn-small rec-sel-act-btn" id="recBulkDeleteBtn"${selCount ? "" : " disabled"}>${TRASH_OFFICE}<span>Rimuovi</span></button>
              </div>
            </div>
          ` : `
            <div class="receipt-band-left">
              <h2 class="section-title">Articoli acquistati</h2>
              <span class="count-pill-circle tnum">${resolvedItems.length}</span>
              <button type="button" class="receipt-add-item-btn" id="recAddItemBtn" aria-label="Aggiungi articolo alla spesa" title="Aggiungi articolo"><svg viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false"><path d="M8 3.2V12.8M3.2 8H12.8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>
            </div>
            <div class="receipt-band-right">
              <span class="receipt-band-total-pill tnum">${money(tot.itemsSubtotalMinor)}</span>
            </div>
          `}
        </div>
        <div class="receipt-band-body receipt-items-list" id="recItemsList">
          ${!ds.selectMode && resolvedItems.length ? `<div class="rec-items-hint muted small">Tocca un articolo per modificarlo o tieni premuto per copiarlo, spostarlo o rimuoverlo. Per aggiungere nuovi articoli alla spesa, premi "+" qui sopra.</div>` : ""}
          ${resolvedItems.map((it) => {
            const du = receiptItemDisplayUnit(it);
            const qtyStr = `${fmtQtyUnit(it.quantity, it.unitSnapshot || "pz")} ${du}`;
            const hasEff = !it.priceMissing && it.effectiveUnitPriceMinor !== null && it.effectiveUnitPriceMinor !== undefined;
            const hasList = it.listUnitPriceMinor !== null && it.listUnitPriceMinor !== undefined && Number(it.listUnitPriceMinor) > 0;
            let discPctHtml = "";
            if (hasEff && hasList && (it.isPromo || it.effectiveUnitPriceMinor === 0) && it.effectiveUnitPriceMinor < it.listUnitPriceMinor) {
              const diff = it.listUnitPriceMinor - it.effectiveUnitPriceMinor;
              const discPct = Math.floor((diff * 200 + it.listUnitPriceMinor) / (it.listUnitPriceMinor * 2));
              if (discPct > 0) {
                discPctHtml = `<span class="rec-promo-disc-pct tnum">-${discPct}%</span>`;
              }
            }
            let unitPriceHtml = "";
            if (!hasEff) {
              unitPriceHtml = `<span class="is-nd-txt">N/D \u20AC/${esc(du)}</span>`;
            } else if (it.effectiveUnitPriceMinor === 0) {
              unitPriceHtml = `${discPctHtml}<span class="promo-price-badge">Gratis</span>`;
            } else if (it.isPromo) {
              unitPriceHtml = `${discPctHtml}<span class="promo-price-badge tnum">${esc(moneyPerUnit(it.effectiveUnitPriceMinor, du))}</span>`;
            } else {
              unitPriceHtml = `<span class="tnum">${esc(moneyPerUnit(it.effectiveUnitPriceMinor, du))}</span>`;
            }
            const totalHtml = !hasEff
              ? '<span class="is-nd-txt">N/D</span>'
              : `<span class="tnum${it.isPromo ? " is-promo-txt" : ""}">${money(it.lineTotalMinor)}</span>`;
            const isSel = ds.selectMode && ds.selectedUids.has(it._uid);

            return `<div class="list-row prod-card-row rec-prod-card-row${ds.selectMode ? " is-select-mode" : ""}${isSel ? " is-rec-selected" : ""}" data-rec-item-uid="${esc(it._uid)}">
              ${ds.selectMode ? `
                <span class="shop-check-hit rec-item-check-hit" aria-hidden="true">
                  <input type="checkbox" class="shop-check-input rec-item-cb" tabindex="-1"${isSel ? " checked" : ""}>
                  <span class="shop-check-box">${ICONS.check}</span>
                </span>
              ` : ""}
              <button type="button" class="row-button prod-card-btn rec-item-card-btn">
                <div class="prod-card-body-row prod-card-head-row">
                  <div class="row-main-line prod-row-title-1line">${it.resolvedTitleHtml}</div>
                  <div class="shop-row-qty tnum">${esc(qtyStr)}</div>
                </div>
                <div class="prod-card-body-row">
                  <div class="prod-row-brand brand-bold-blue">${it.resolvedBrand ? esc(it.resolvedBrand) : "&nbsp;"}</div>
                  <div class="shop-row-unitprice">${unitPriceHtml}</div>
                </div>
                <div class="prod-card-body-row">
                  <div class="prod-row-cat${it.categoryIsNone ? " it" : ""}">${it.categoryIsNone ? "Senza reparto" : esc(it.resolvedCategoryName)}</div>
                  <div class="shop-row-total">${totalHtml}</div>
                </div>
              </button>
            </div>`;
          }).join("")}
        </div>
      </section>

      ${isPendingArchive ? "" : `<button type="button" class="btn btn-danger-outline btn-block" id="deleteReceiptBtn">${TRASH_OFFICE}<span>Elimina scontrino</span></button>`}

      <div class="sticky-form-footer">
        <button type="button" class="btn btn-plain" id="recCancelBtn">Annulla</button>
        <button type="button" class="btn btn-primary" id="recSaveBtn"${canSaveDraft() ? "" : " disabled"}>Salva</button>
      </div>
    </div>
  `;

  fitSingleLineTitles($("#appMain"));
  const heroKpiVals = [...document.querySelectorAll(".receipt-hero-card .rec-kpi-grid .kpi-mini-val")];
  if (heroKpiVals.length > 1) {
    const minFs = Math.min(...heroKpiVals.map((el) => parseFloat(getComputedStyle(el).fontSize) || 16));
    heroKpiVals.forEach((el) => { el.style.fontSize = `${minFs}px`; });
  }

  const saveReceiptBtn = $("#recSaveBtn");
  const syncSaveBtnState = () => {
    if (saveReceiptBtn) saveReceiptBtn.disabled = !canSaveDraft();
  };

  const fmtEurVal = (minor) => (minor / 100).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });

  // Aggiornamento bozza nome spesa (salvataggio definitivo con pulsante Salva)
  const noteInp = $("#recNoteInput");
  const syncNoteDraft = (trimVal = false) => {
    const raw = noteInp.value.slice(0, 20);
    const val = trimVal ? raw.trim() : raw;
    if (noteInp.value !== val) noteInp.value = val;
    receipt.note = val;
    syncSaveBtnState();
  };
  noteInp?.addEventListener("input", () => syncNoteDraft(false));
  noteInp?.addEventListener("blur", () => syncNoteDraft(true));
  noteInp?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      e.preventDefault();
      e.stopPropagation();
      syncNoteDraft(true);
      noteInp.blur();
      releaseModalKeyboard();
    }
  });

  // Pulsante espandi/comprimi aggiunte e detrazioni
  const adjSection = $("#recAdjSection");
  const adjHead = $("#recAdjHead");
  const adjToggle = $("#recAdjToggle");
  const adjBody = $("#recAdjBody");
  const toggleAdjOpen = () => {
    adjOpen = !adjOpen;
    adjBody?.classList.toggle("hidden", !adjOpen);
    adjSection?.classList.toggle("is-collapsed", !adjOpen);
    adjToggle?.classList.toggle("is-open", adjOpen);
    adjToggle?.setAttribute("aria-expanded", String(adjOpen));
    adjToggle?.setAttribute("aria-label", `${adjOpen ? "Comprimi" : "Espandi"} aggiunte e detrazioni`);
    adjToggle?.setAttribute("title", adjOpen ? "Comprimi" : "Espandi");
    adjHead?.setAttribute("aria-expanded", String(adjOpen));
    state.detailReceiptState = { ...state.detailReceiptState, adjOpen };
  };
  adjToggle?.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleAdjOpen();
  });
  adjHead?.addEventListener("click", toggleAdjOpen);
  adjHead?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleAdjOpen();
    }
  });

  // Menu a tendina voci (non modificabile manualmente) + importo + Aggiungi/Detrai
  const selectWrap = $("#adjSelectWrap");
  const adjAmtSign = $("#adjAmtSign");
  const adjAmtInp = $("#adjAmtInput");
  const adjClearBtn = $("#adjClearAmtBtn");
  const adjAddBtn = $("#adjAddBtn");

  selectAllOnFocus(adjAmtInp);
  bindNumericValidation(adjAmtInp, { type: "decimal", max: 9999.99, maxDecimals: 2 });

  const formatAdjAmtOnCommit = () => {
    const c = eurosFromInput(adjAmtInp.value);
    if (c !== null && !Number.isNaN(c)) adjAmtInp.value = fmtEurVal(c);
  };
  adjAmtInp?.addEventListener("blur", formatAdjAmtOnCommit);
  adjAmtInp?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      e.preventDefault();
      formatAdjAmtOnCommit();
      adjAmtInp.blur();
      releaseModalKeyboard();
    }
  });

  if (adjClearBtn) {
    let lastClrAdj = 0;
    const doClearAdj = (e) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      if (adjAmtInp.disabled) return;
      const t = Date.now();
      if (t - lastClrAdj < 220) return;
      lastClrAdj = t;
      adjAmtInp.value = "";
    };
    adjClearBtn.addEventListener("touchstart", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    adjClearBtn.addEventListener("mousedown", (e) => e.preventDefault());
    adjClearBtn.addEventListener("pointerdown", doClearAdj);
    adjClearBtn.addEventListener("click", doClearAdj);
  }

  // Clic/tap su una parte vuota della finestra -> conferma e chiude la tastiera
  $("#recDetailLayout")?.addEventListener("pointerdown", (e) => {
    const active = document.activeElement;
    if (active && active.matches("input, textarea") && !e.target.closest("input, textarea, .input-clear-btn, .input-undo-x, button")) {
      active.blur();
      releaseModalKeyboard();
    }
  });

  const syncAdjInputEnabled = () => {
    const hasSel = !!($("#adjPresetSelect")?.value || "").trim();
    if (adjAmtInp) {
      adjAmtInp.disabled = !hasSel;
      if (!hasSel) adjAmtInp.value = "";
    }
    if (adjAmtSign) adjAmtSign.classList.toggle("is-disabled", !hasSel);
    if (adjClearBtn) adjClearBtn.disabled = !hasSel;
  };

  const renderAdjDropdown = () => {
    const defaultLabel = adjType === "add" ? "Aggiungi voce" : "Detrai voce";
    const usedSet = new Set(adjustments.filter((a) => a.type === adjType).map((a) => norm(a.label)));
    const presetList = ADJUSTMENT_PRESETS[adjType] || [];
    const options = [{ id: "", name: defaultLabel }].concat(
      presetList.map((lbl) => ({ id: lbl, name: lbl, disabled: usedSet.has(norm(lbl)) }))
    );
    selectWrap.innerHTML = customDropdown("adjPresetSelect", "", options, false, false, false);
    wireCustomDropdown("adjPresetSelect");
    $("#adjPresetSelect")?.addEventListener("change", syncAdjInputEnabled);
    syncAdjInputEnabled();
    if (adjAmtSign) {
      adjAmtSign.textContent = adjType === "add" ? "+" : "\u2212";
      adjAmtSign.classList.toggle("is-add", adjType === "add");
      adjAmtSign.classList.toggle("is-deduct", adjType === "deduct");
    }
    if (adjAddBtn) {
      adjAddBtn.textContent = adjType === "add" ? "Aggiungi" : "Detrai";
      adjAddBtn.classList.toggle("btn-adj-add", adjType === "add");
      adjAddBtn.classList.toggle("btn-adj-deduct", adjType === "deduct");
    }
  };
  renderAdjDropdown();

  let activeAdjEditOverlay = null;
  const closeAdjEditOverlay = () => {
    if (activeAdjEditOverlay) {
      activeAdjEditOverlay.remove();
      activeAdjEditOverlay = null;
    }
  };

  const adjListEl = $("#adjList");
  const adjListDividerEl = $("#adjListDivider");
  const renderAdjList = () => {
    if (!adjListEl) return;
    const filteredAdj = adjustments.filter((a) => (a.type === "deduct" ? "deduct" : "add") === adjType);
    adjListDividerEl?.classList.toggle("hidden", !filteredAdj.length);
    adjListEl.innerHTML = filteredAdj.length
      ? filteredAdj.map((a) => swipeWrap(`
          <div class="adj-summary-row tnum${a.type === "deduct" ? " is-deduct" : " is-add"}" data-adj-del="${a.id}">
            <span class="adj-summary-lbl">${esc(a.label)}</span>
            <span class="adj-summary-right">
              <button type="button" class="adj-edit-pencil-btn" data-adj-edit="${a.id}" aria-label="Modifica importo ${esc(a.label)}" title="Modifica importo">${PENCIL_SVG}</button>
              <span class="adj-summary-amt">${a.type === "add" ? "+" : "\u2212"}${money(a.amountMinor)}</span>
            </span>
          </div>
        `, "swipe-compact")).join("")
      : `<div class="muted small" style="padding:6px 0 0">${adjType === "deduct" ? "Nessuna detrazione registrata." : "Nessuna aggiunta registrata."}</div>`;

    bindSwipeDelete(adjListEl, "[data-adj-del]", async (row) => {
      const id = row.dataset.adjDel;
      const prev = adjustments.map((a) => ({ ...a }));
      receipt.adjustments = adjustments.filter((x) => x.id !== id);
      state.detailReceiptState = { ...state.detailReceiptState, adjOpen: true };
      await renderReceiptDetail(receiptId, { preserveScroll: true });
      showUndoToast("Voce rimossa", async () => {
        if (state.detailReceiptDraft?.receiptId === receiptId) {
          state.detailReceiptDraft.draft.adjustments = prev;
          if (state.page === "receiptDetail" && state.detailReceiptId === receiptId) {
            await renderReceiptDetail(receiptId, { preserveScroll: true });
          }
        }
      });
    });

    adjListEl.querySelectorAll("[data-adj-edit]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const target = adjustments.find((x) => x.id === btn.dataset.adjEdit);
        if (!target) return;
        closeAdjEditOverlay();

        const overlay = document.createElement("div");
        overlay.className = "saved-rename-overlay is-fixed-overlay";
        overlay.innerHTML = `
          <div class="saved-rename-box" role="dialog" aria-label="Modifica importo ${esc(target.label)}">
            <input type="text" inputmode="decimal" enterkeyhint="done" class="saved-rename-input tnum" data-no-global-undo="1" value="${fmtEurVal(target.amountMinor)}" placeholder="0,00" autocomplete="off" aria-label="Importo ${esc(target.label)}">
            <div class="saved-rename-icons">
              <button type="button" class="saved-rename-ico-btn is-cancel" data-adj-edit-cancel aria-label="Annulla" title="Annulla">\u00D7</button>
              <button type="button" class="saved-rename-ico-btn is-confirm" data-adj-edit-save disabled aria-label="Conferma" title="Conferma">${ICONS.check}</button>
            </div>
          </div>
        `;
        document.body.appendChild(overlay);
        activeAdjEditOverlay = overlay;

        const editInp = overlay.querySelector(".saved-rename-input");
        const cancelBtn = overlay.querySelector("[data-adj-edit-cancel]");
        const saveEditBtn = overlay.querySelector("[data-adj-edit-save]");
        selectAllOnFocus(editInp);
        bindNumericValidation(editInp, { type: "decimal", max: 9999.99, maxDecimals: 2 });

        const syncEditSaveState = () => {
          if (!saveEditBtn) return;
          const raw = (editInp?.value || "").trim();
          const parsed = eurosFromInput(raw);
          saveEditBtn.disabled = !raw || (!Number.isNaN(parsed) && parsed === target.amountMinor);
        };
        editInp?.addEventListener("input", syncEditSaveState);
        syncEditSaveState();

        const commitEdit = async () => {
          const amt = eurosFromInput(editInp?.value || "");
          if (amt === null || Number.isNaN(amt) || amt <= 0) {
            showToast("Importo non valido (0\u20139999,99).");
            editInp?.focus();
            return;
          }
          closeAdjEditOverlay();
          releaseModalKeyboard();
          receipt.adjustments = adjustments.map((x) => (x.id === target.id ? { ...x, amountMinor: amt } : x));
          state.detailReceiptState = { ...state.detailReceiptState, adjOpen: true };
          await renderReceiptDetail(receiptId, { preserveScroll: true });
        };

        overlay.addEventListener("pointerdown", (e) => {
          if (e.target === overlay) {
            e.preventDefault();
            e.stopPropagation();
          }
        });
        overlay.addEventListener("click", (e) => {
          if (e.target === overlay) {
            e.preventDefault();
            e.stopPropagation();
          }
        });
        cancelBtn?.addEventListener("click", (e) => {
          e.stopPropagation();
          closeAdjEditOverlay();
          releaseModalKeyboard();
        });
        saveEditBtn?.addEventListener("click", (e) => {
          e.stopPropagation();
          commitEdit();
        });
        editInp?.addEventListener("click", (e) => e.stopPropagation());
        editInp?.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.keyCode === 13) {
            e.preventDefault();
            e.stopPropagation();
            commitEdit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            closeAdjEditOverlay();
            releaseModalKeyboard();
          }
        });
        setTimeout(() => {
          editInp?.focus();
          try { editInp?.select(); } catch (_) {}
        }, 30);
      });
    });
  };
  renderAdjList();

  document.querySelectorAll("[data-adj-type]").forEach((btn) => {
    btn.addEventListener("click", () => {
      adjType = btn.dataset.adjType;
      state.detailReceiptState = { ...state.detailReceiptState, adjType };
      document.querySelectorAll("[data-adj-type]").forEach((b) => b.classList.toggle("active", b === btn));
      closeAdjEditOverlay();
      renderAdjDropdown();
      renderAdjList();
    });
  });

  adjAddBtn?.addEventListener("click", async () => {
    const label = ($("#adjPresetSelect")?.value || "").trim();
    if (!label) {
      showToast(adjType === "add" ? "Seleziona una voce da aggiungere." : "Seleziona una voce da detrarre.");
      return;
    }
    if (adjustments.some((a) => a.type === adjType && norm(a.label) === norm(label))) {
      showToast("Questa voce \xE8 gi\xE0 stata inserita.");
      return;
    }
    const amt = eurosFromInput(adjAmtInp.value);
    if (amt === null || Number.isNaN(amt) || amt <= 0) {
      showToast("Inserisci un importo valido (0\u20139999,99).");
      return;
    }
    const nextAdj = { id: uuid(), type: adjType, label, amountMinor: amt, createdAt: now() };
    receipt.adjustments = [...adjustments, nextAdj];
    state.detailReceiptState = { ...state.detailReceiptState, adjOpen: true };
    await renderReceiptDetail(receiptId, { preserveScroll: true });
  });

  // ---- Pulsante "+" aggiungi articolo allo scontrino ----
  const openReceiptAddItemPicker = async (pickerOpts = {}) => {
    const pvs = state.receiptPickerViewState || (state.receiptPickerViewState = { store: "all", cat: "all", query: "" });
    const defaultStore = receipt.storeId && sMap[receipt.storeId] ? receipt.storeId : "all";
    const initStore = pickerOpts.keepFilters ? (pvs.store || defaultStore) : defaultStore;
    const initCat = pickerOpts.keepFilters ? (pvs.cat || "all") : "all";
    const initQuery = pickerOpts.keepFilters ? (pvs.query || "") : "";

    await openProductPickerModal({
      title: "Aggiungi alla spesa",
      initialStoreId: initStore,
      initialCategoryId: initCat,
      initialQuery: initQuery,
      showStoreFilter: true,
      showCategoryFilter: true,
      inListProductIds: new Set(),
      createNewLabel: "Crea nuovo articolo",
      keepOpenOnSelect: true,
      instant: !!pickerOpts.instant,
      onFilterChange: ({ store, cat, query }) => {
        pvs.store = store || "all";
        pvs.cat = cat || "all";
        pvs.query = query || "";
      },
      onSelect: async (prod) => {
        await openReceiptItemSheet({
          mode: "add",
          receiptId,
          draftState: ds,
          product: prod,
          pMap,
          cMap,
          sMap,
          priceLookup,
          onReturn: () => openReceiptAddItemPicker({ keepFilters: true })
        });
      },
      onCreateNew: (prefillName, ctx) => {
        return openProductForm(null, "receiptDetail", null, async (res) => {
          if (state.pageStack.length && state.pageStack[state.pageStack.length - 1]?.page === "receiptDetail") {
            state.pageStack.pop();
          }
          state.page = "receiptDetail";
          await render();
          if (res?.saved && res.product) {
            const [freshProds, freshCats, freshPrices] = await Promise.all([
              getAll("products"),
              getAll("categories"),
              getAll("productPrices")
            ]);
            const freshPMap = Object.fromEntries(freshProds.map((p) => [p.id, p]));
            const freshCMap = Object.fromEntries(freshCats.map((c) => [c.id, c]));
            const freshPriceLookup = buildPriceLookup(freshPrices);
            await openReceiptItemSheet({
              mode: "add",
              receiptId,
              draftState: ds,
              product: res.product,
              pMap: freshPMap,
              cMap: freshCMap,
              sMap,
              priceLookup: freshPriceLookup,
              onReturn: () => openReceiptAddItemPicker({ keepFilters: true }),
              instant: true
            });
          } else {
            await openReceiptAddItemPicker({ keepFilters: true, instant: true });
          }
        }, ctx?.selectedCategory || null, [], null, {
          prefillName,
          presetStore: ctx?.selectedStore || (receipt.storeId && sMap[receipt.storeId] ? receipt.storeId : null)
        });
      }
    });
  };

  $("#recAddItemBtn")?.addEventListener("click", () => openReceiptAddItemPicker());

  // ---- Selezione multipla (long-press) e modifica singola (tap breve) sugli articoli ----
  const selectAllCb = $("#recSelectAllCb");
  const selectCountTxt = $("#recSelectCountTxt");
  const bulkMoveBtn = $("#recBulkMoveBtn");
  const bulkCopyBtn = $("#recBulkCopyBtn");
  const bulkDeleteBtn = $("#recBulkDeleteBtn");
  const itemsListEl = $("#recItemsList");

  const syncSelectionBarUI = () => {
    const total = resolvedItems.length;
    const cnt = ds.selectedUids.size;
    if (selectCountTxt) selectCountTxt.textContent = `${cnt} di ${total} selezionati`;
    if (selectAllCb) {
      selectAllCb.checked = total > 0 && cnt === total;
      selectAllCb.indeterminate = cnt > 0 && cnt < total;
    }
    if (bulkMoveBtn) bulkMoveBtn.disabled = cnt === 0;
    if (bulkCopyBtn) bulkCopyBtn.disabled = cnt === 0;
    if (bulkDeleteBtn) bulkDeleteBtn.disabled = cnt === 0;
  };
  if (ds.selectMode) syncSelectionBarUI();

  selectAllCb?.addEventListener("change", () => {
    if (selectAllCb.checked) {
      for (const it of resolvedItems) ds.selectedUids.add(it._uid);
    } else {
      ds.selectedUids.clear();
    }
    itemsListEl?.querySelectorAll("[data-rec-item-uid]").forEach((row) => {
      const uid = row.dataset.recItemUid;
      const checked = ds.selectedUids.has(uid);
      row.classList.toggle("is-rec-selected", checked);
      const cb = row.querySelector(".rec-item-cb");
      if (cb) cb.checked = checked;
    });
    syncSelectionBarUI();
  });

  $("#recExitSelectBtn")?.addEventListener("click", async () => {
    ds.selectMode = false;
    ds.selectedUids.clear();
    await renderReceiptDetail(receiptId, { preserveScroll: true });
  });

  const getSelectedDraftItems = () => (receipt.items || []).filter((x) => ds.selectedUids.has(x._uid));

  bulkMoveBtn?.addEventListener("click", async () => {
    const selItems = getSelectedDraftItems();
    if (!selItems.length) return;
    await openTransferReceiptItemsModal({ mode: "move", draftState: ds, selectedItems: selItems, pMap, cMap, sMap, storesList });
  });

  bulkCopyBtn?.addEventListener("click", async () => {
    const selItems = getSelectedDraftItems();
    if (!selItems.length) return;
    await openTransferReceiptItemsModal({ mode: "copy", draftState: ds, selectedItems: selItems, pMap, cMap, sMap, storesList });
  });

  bulkDeleteBtn?.addEventListener("click", async () => {
    const selItems = getSelectedDraftItems();
    if (!selItems.length) return;
    const isAll = selItems.length >= (receipt.items || []).length;
    if (isAll) {
      if (isPendingArchive) {
        const yes = await confirmDialog(
          "Annulla archiviazione",
          `Rimuovendo tutti gli articoli, questa spesa del <strong>${dateStr}</strong> rester\xE0 vuota e non potr\xE0 essere archiviata.<br><br>Vuoi annullare questa spesa?`,
          "Annulla spesa",
          { cancelFirst: true, blueHeader: true }
        );
        if (!yes) return;
        await exitPendingReceipt();
        return;
      }
      const adjWarn = adjustments.length > 0
        ? `<br><br>Anche le <strong>${adjustments.length}</strong> aggiunte/detrazioni registrate verranno rimosse.`
        : "";
      const yes = await confirmDialog(
        "Elimina scontrino vuoto",
        `Rimuovendo tutti gli articoli, questa spesa del <strong>${dateStr}</strong> rester\xE0 vuota.<br><br>Vuoi <strong>eliminare definitivamente</strong> l'intero scontrino?${adjWarn}`,
        "Elimina scontrino",
        { cancelFirst: true, blueHeader: true }
      );
      if (!yes) return;
      const origSaved = await getOne("archivedReceipts", receipt.id);
      const deletedCopy = origSaved
        ? {
          ...origSaved,
          items: (Array.isArray(origSaved.items) ? origSaved.items : []).map((x) => ({ ...x })),
          adjustments: (Array.isArray(origSaved.adjustments) ? origSaved.adjustments : []).map((a) => ({ ...a }))
        }
        : null;
      await delOne("archivedReceipts", receipt.id);
      state.detailReceiptDraft = null;
      state.detailReceiptLeaveGuard = null;
      state.detailReceiptState = {};
      await goBack("archive");
      showUndoToast("Scontrino eliminato", async () => {
        if (deletedCopy) await putOne("archivedReceipts", deletedCopy);
        await render();
      });
      return;
    }

    const yesRemove = await confirmDialog(
      selItems.length === 1 ? "Rimuovi articolo" : "Rimuovi articoli",
      selItems.length === 1
        ? "Vuoi rimuovere l'articolo selezionato da questa spesa?"
        : `Vuoi rimuovere i <strong>${selItems.length}</strong> articoli selezionati da questa spesa?`,
      "Rimuovi",
      { cancelFirst: true, blueHeader: true }
    );
    if (!yesRemove) return;

    const prevItems = (receipt.items || []).map((x) => ({ ...x }));
    const rmSet = new Set(selItems.map((x) => x._uid));
    receipt.items = (receipt.items || []).filter((x) => !rmSet.has(x._uid));
    ds.selectMode = false;
    ds.selectedUids.clear();
    await renderReceiptDetail(receiptId, { preserveScroll: true });
    showUndoToast(selItems.length === 1 ? "Articolo rimosso" : `${selItems.length} articoli rimossi`, async () => {
      if (state.detailReceiptDraft?.receiptId === receiptId) {
        state.detailReceiptDraft.draft.items = prevItems;
        if (state.page === "receiptDetail" && state.detailReceiptId === receiptId) {
          await renderReceiptDetail(receiptId, { preserveScroll: true });
        }
      }
    });
  });

  itemsListEl?.querySelectorAll("[data-rec-item-uid]").forEach((row) => {
    const uid = row.dataset.recItemUid;
    row.addEventListener("contextmenu", (e) => e.preventDefault());

    if (!ds.selectMode) {
      row.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        const pid = e.pointerId;
        const startX = e.clientX;
        const startY = e.clientY;
        let canceled = false;
        const timer = setTimeout(async () => {
          if (canceled) return;
          cleanup();
          row.dataset.lpFired = "1";
          suppressRecItemClickUntil = Date.now() + 500;
          try { navigator.vibrate?.(18); } catch (_) {}
          ds.selectMode = true;
          ds.selectedUids.clear();
          ds.selectedUids.add(uid);
          await renderReceiptDetail(receiptId, { preserveScroll: true });
        }, 420);

        const onMove = (ev) => {
          if (ev.pointerId !== pid) return;
          if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 10) {
            canceled = true;
            clearTimeout(timer);
            cleanup();
          }
        };
        const onEnd = (ev) => {
          if (ev.pointerId !== pid) return;
          canceled = true;
          clearTimeout(timer);
          cleanup();
        };
        const cleanup = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onEnd);
          window.removeEventListener("pointercancel", onEnd);
        };
        window.addEventListener("pointermove", onMove, { passive: true });
        window.addEventListener("pointerup", onEnd);
        window.addEventListener("pointercancel", onEnd);
      });
    }

    row.addEventListener("click", async () => {
      if (Date.now() < suppressRecItemClickUntil || row.dataset.lpFired === "1") {
        delete row.dataset.lpFired;
        return;
      }
      if (ds.selectMode) {
        const nextChecked = !ds.selectedUids.has(uid);
        if (nextChecked) ds.selectedUids.add(uid);
        else ds.selectedUids.delete(uid);
        row.classList.toggle("is-rec-selected", nextChecked);
        const cb = row.querySelector(".rec-item-cb");
        if (cb) cb.checked = nextChecked;
        syncSelectionBarUI();
        return;
      }
      await openReceiptItemSheet({
        mode: "edit",
        receiptId,
        draftState: ds,
        itemUid: uid,
        pMap,
        cMap,
        sMap,
        priceLookup
      });
    });
  });

  // ---- Pulsanti Annulla / Salva (sticky footer) ed Elimina scontrino ----
  $("#recCancelBtn")?.addEventListener("click", () => leaveReceiptDetail("archive"));

  saveReceiptBtn?.addEventListener("click", async () => {
    if (!canSaveDraft()) return;
    if (noteInp) receipt.note = noteInp.value.trim().slice(0, 20);
    const toSave = { ...stripReceiptForDb(receipt), updatedAt: now() };

    if (isPendingArchive) {
      const removeIds = pendingQueue.removeArchived ? (pendingEntry.itemIds || []) : [];
      const syncPrices = pendingQueue.syncCatalog ? (pendingEntry.quickPrices || []) : [];
      const [allAssocs, allPrices] = syncPrices.length
        ? await Promise.all([getAll("productStores"), getAll("productPrices")])
        : [[], []];

      const txStores = ["archivedReceipts"];
      if (removeIds.length) txStores.push("shoppingListItems");
      if (syncPrices.length) txStores.push("productStores", "productPrices");

      const tx = state.db.transaction(txStores, "readwrite");
      tx.objectStore("archivedReceipts").put(toSave);
      if (removeIds.length) {
        for (const id of removeIds) tx.objectStore("shoppingListItems").delete(id);
      }
      if (syncPrices.length) {
        for (const qp of syncPrices) {
          if (!allAssocs.some((a) => a.productId === qp.productId && a.storeId === qp.storeId)) {
            tx.objectStore("productStores").put({ id: uuid(), productId: qp.productId, storeId: qp.storeId, createdAt: now() });
          }
          const exP = allPrices.find((x) => x.productId === qp.productId && x.storeId === qp.storeId);
          tx.objectStore("productPrices").put({
            id: exP ? exP.id : uuid(),
            productId: qp.productId,
            storeId: qp.storeId,
            amountMinor: qp.unitMinor,
            currency: "EUR",
            updatedAt: now()
          });
        }
      }
      await txDone(tx);

      pendingQueue.savedCount++;
      state.detailReceiptDraft = null;
      state.detailReceiptLeaveGuard = null;
      state.detailReceiptState = {};

      if (pendingQueue.index + 1 < pendingQueue.entries.length) {
        pendingQueue.index++;
        const nextRec = pendingQueue.entries[pendingQueue.index].receipt;
        state.detailReceiptId = nextRec.id;
        await setPage("receiptDetail", { remember: false });
        showToast("Spesa archiviata");
      } else {
        const totalSaved = pendingQueue.savedCount;
        state.pendingArchiveQueue = null;
        state.archiveWizardCancelFn = null;
        state.archiveTab = "receipts";
        await setPage("archive", { clearStack: true });
        showToast(totalSaved > 1 ? `${totalSaved} spese archiviate` : "Spesa archiviata");
      }
      return;
    }

    await putOne("archivedReceipts", toSave);
    const wasJustArchived = ds.justArchived;
    state.detailReceiptDraft = null;
    state.detailReceiptLeaveGuard = null;
    state.detailReceiptState = {};
    await goBack("archive");
    showToast(wasJustArchived ? "Spesa archiviata e salvata" : "Modifiche salvate");
  });

  $("#deleteReceiptBtn")?.addEventListener("click", async () => {
    const yes = await confirmDialog("Elimina scontrino", `Eliminare definitivamente questa spesa del <strong>${dateStr}</strong>?`, "Elimina", { cancelFirst: true });
    if (!yes) return;
    const origSaved = await getOne("archivedReceipts", receipt.id);
    const deletedReceipt = origSaved
      ? {
        ...origSaved,
        items: Array.isArray(origSaved.items) ? origSaved.items.map((it) => ({ ...it })) : [],
        adjustments: Array.isArray(origSaved.adjustments) ? origSaved.adjustments.map((a) => ({ ...a })) : []
      }
      : stripReceiptForDb(receipt);
    await delOne("archivedReceipts", receipt.id);
    state.detailReceiptDraft = null;
    state.detailReceiptLeaveGuard = null;
    state.detailReceiptState = {};
    await goBack("archive");
    showUndoToast("Scontrino eliminato", async () => {
      await putOne("archivedReceipts", deletedReceipt);
      await render();
    });
  });

  if (opts?.preserveScroll) {
    requestAnimationFrame(() => setAppScrollTop(prevScrollY, "auto"));
  }
}

// ============================================================
// 3. SUB-PAGE: WIZARD ARCHIVIAZIONE SPESA CORRENTE
// ============================================================
export async function renderArchiveWizard() {
  updateHeader("Archivia spesa", "Prepara scontrino da archiviare");

  const [itemsRaw, products, cats, storesList, prices, routes, savedLists, curSavedId] = await Promise.all([
    activeItems(),
    getAll("products"),
    getAll("categories"),
    getAll("stores"),
    getAll("productPrices"),
    getAll("storeCategoryRoutes"),
    getAll("savedLists"),
    currentSavedListId()
  ]);

  const pMap = Object.fromEntries(products.map((p) => [p.id, p]));
  const cMap = Object.fromEntries(cats.map((c) => [c.id, c]));
  const sMap = Object.fromEntries(storesList.map((s) => [s.id, s]));
  const priceLookup = buildPriceLookup(prices);

  const validItems = itemsRaw.filter((i) => !!pMap[i.productId]);
  if (!validItems.length) {
    $("#appMain").innerHTML = `<div class="subpage-layout"><div class="empty">La lista della spesa \xE8 vuota: non ci sono articoli da archiviare.</div></div>`;
    return;
  }

  const checkedItems = validItems.filter((i) => i.checked);
  const curSavedList = curSavedId ? savedLists.find((l) => l.id === curSavedId) : null;
  const todayIso = todayIsoDate();
  const defaultNote = (curSavedList?.name || `Spesa ${todayIso.slice(8, 10)}/${todayIso.slice(5, 7)}`).slice(0, 20);

  let scope = "all";
  const quickPricesMap = new Map();

  // Calcola negozi presenti per lo scope selezionato
  const getScopedItems = () => (scope === "checked" ? checkedItems : validItems);
  const getStoreKeysFor = (itemsList) => {
    const map = new Map();
    for (const it of itemsList) {
      const k = it.storeId && sMap[it.storeId] ? it.storeId : "__none__";
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(it);
    }
    return map;
  };

  let selectedStoreKeys = new Set();
  const initStoresMap = getStoreKeysFor(getScopedItems());
  if (state.selectedStore && state.selectedStore !== "all" && initStoresMap.has(state.selectedStore)) {
    selectedStoreKeys.add(state.selectedStore);
  } else {
    for (const k of initStoresMap.keys()) selectedStoreKeys.add(k);
  }

  $("#appMain").innerHTML = `
    <div class="subpage-layout">
      <section class="card form-card blue-card">
        <h2 class="section-title">Dettagli spesa</h2>
        <div class="field">
          <label for="wizDateText">Data spesa</label>
          <div class="wiz-date-row">
            <input id="wizDateText" type="text" inputmode="numeric" enterkeyhint="done" maxlength="10" class="tnum wiz-date-input" value="${esc(fmtIsoDate(todayIso))}" placeholder="GG/MM/AAAA" autocomplete="off">
            <button type="button" class="icon-btn-subtle wiz-date-cal-btn" id="wizDateCalBtn" aria-label="Apri calendario" title="Scegli data">
              ${ICONS.calendar}
              <input id="wizDatePicker" type="date" class="wiz-date-native-overlay" value="${todayIso}" tabindex="-1" aria-hidden="true">
            </button>
          </div>
        </div>
        <div class="field" style="margin-bottom:0">
          <label for="wizNote">Nome spesa <span class="label-hint">(max 20)</span></label>
          <input id="wizNote" type="text" maxlength="20" enterkeyhint="done" value="${esc(defaultNote)}" placeholder="Es. Spesa settimanale" autocomplete="off">
        </div>
      </section>

      <section class="card form-card blue-card" id="wizStoresCard"></section>
      <section class="card form-card blue-card hidden" id="wizMissingCard"></section>

      <section class="card form-card blue-card" id="wizScopeCard">
        <h2 class="section-title" style="margin-bottom:8px">Articoli da archiviare</h2>
        <div class="seg-control compact-seg wiz-scope-seg" id="wizScopeSeg">
          <button type="button" class="seg-btn${scope === "all" ? " active" : ""}" data-wiz-scope="all">Tutti (${validItems.length})</button>
          <button type="button" class="seg-btn${scope === "checked" ? " active" : ""}" data-wiz-scope="checked"${checkedItems.length === 0 ? " disabled" : ""}>Solo flaggati (${checkedItems.length})</button>
        </div>
      </section>

      <section class="card form-card blue-card">
        <label class="switch-row" style="padding:0">
          <div>
            <strong>Rimuovi dalla lista corrente<br>gli articoli archiviati</strong>
          </div>
          <input type="checkbox" class="toggle-switch" id="wizRemoveArchived">
        </label>
      </section>

      <div class="sticky-form-footer">
        <button type="button" class="btn btn-plain" id="wizCancelBtn">Annulla</button>
        <button type="button" class="btn btn-primary" id="wizSaveBtn">Configura spesa</button>
      </div>
    </div>
  `;

  const dateTextInp = $("#wizDateText");
  const datePicker = $("#wizDatePicker");
  const noteInp = $("#wizNote");
  const storesCard = $("#wizStoresCard");
  const missingCard = $("#wizMissingCard");
  const saveBtn = $("#wizSaveBtn");

  if (dateTextInp) {
    dateTextInp.dataset.undoInitial = fmtIsoDate(todayIso);
    selectAllOnFocus(dateTextInp);
    dateTextInp.addEventListener("click", () => {
      if (dateTextInp.value.length && dateTextInp.selectionStart === dateTextInp.selectionEnd) {
        try { dateTextInp.select(); } catch (_) {}
        try { dateTextInp.setSelectionRange(0, dateTextInp.value.length); } catch (_) {}
      }
    });

    let lastDateDelete = false;
    dateTextInp.addEventListener("beforeinput", (e) => {
      lastDateDelete = (e.inputType || "").startsWith("delete");
    });

    const formatDateMask = (raw, isDel) => {
      const digits = String(raw || "").replace(/\D/g, "").slice(0, 8);
      if (digits.length < 2) return digits;
      if (digits.length === 2) return isDel ? digits : `${digits}/`;
      if (digits.length < 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
      if (digits.length === 4) return isDel ? `${digits.slice(0, 2)}/${digits.slice(2)}` : `${digits.slice(0, 2)}/${digits.slice(2)}/`;
      return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
    };

    const caretPosForDigitCount = (formatted, digitCount) => {
      if (digitCount <= 0) return 0;
      let seen = 0;
      for (let i = 0; i < formatted.length; i++) {
        if (/\d/.test(formatted[i])) {
          seen++;
          if (seen === digitCount) {
            return formatted[i + 1] === "/" ? i + 2 : i + 1;
          }
        }
      }
      return formatted.length;
    };

    dateTextInp.addEventListener("input", () => {
      const raw = dateTextInp.value;
      const selStart = dateTextInp.selectionStart ?? raw.length;
      const digitsBeforeCaret = raw.slice(0, selStart).replace(/\D/g, "").length;
      const formatted = formatDateMask(raw, lastDateDelete);
      if (dateTextInp.value !== formatted) {
        dateTextInp.value = formatted;
        const nextPos = lastDateDelete
          ? Math.min(formatted.length, selStart)
          : caretPosForDigitCount(formatted, digitsBeforeCaret);
        try { dateTextInp.setSelectionRange(nextPos, nextPos); } catch (_) {}
      }
      lastDateDelete = false;
      dateTextInp.classList.remove("invalid");
      const iso = parseItDateToIso(dateTextInp.value);
      if (iso && datePicker) datePicker.value = iso;
    });

    const syncDateTextCommit = (updateBaseline = false) => {
      const iso = parseItDateToIso(dateTextInp.value);
      if (iso) {
        const formatted = fmtIsoDate(iso);
        dateTextInp.value = formatted;
        if (datePicker) datePicker.value = iso;
        dateTextInp.classList.remove("invalid");
        if (updateBaseline) resetGlobalInputUndoBaseline(dateTextInp, formatted);
      }
    };
    dateTextInp.addEventListener("blur", () => syncDateTextCommit(false));
    dateTextInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.keyCode === 13) {
        e.preventDefault();
        syncDateTextCommit(true);
        dateTextInp.blur();
        releaseModalKeyboard();
      }
    });
  }

  if (datePicker) {
    datePicker.addEventListener("click", () => {
      try { datePicker.showPicker?.(); } catch (_) {}
    });
    datePicker.addEventListener("change", () => {
      const iso = datePicker.value;
      if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) && dateTextInp) {
        const formatted = fmtIsoDate(iso);
        dateTextInp.value = formatted;
        dateTextInp.classList.remove("invalid");
        resetGlobalInputUndoBaseline(dateTextInp, formatted);
      }
    });
  }

  if (noteInp) {
    noteInp.dataset.undoInitial = defaultNote;
    noteInp.addEventListener("input", () => {
      if (noteInp.value.length > 20) noteInp.value = noteInp.value.slice(0, 20);
    });
    noteInp.addEventListener("blur", () => {
      noteInp.value = noteInp.value.trim().slice(0, 20);
    });
    noteInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.keyCode === 13) {
        e.preventDefault();
        noteInp.value = noteInp.value.trim().slice(0, 20);
        resetGlobalInputUndoBaseline(noteInp, noteInp.value);
        noteInp.blur();
        releaseModalKeyboard();
      }
    });
  }

  $("#appMain")?.addEventListener("pointerdown", (e) => {
    const active = document.activeElement;
    if (active && active.matches("input, textarea") && !e.target.closest("input, textarea, .input-clear-btn, .input-undo-x, button")) {
      active.blur();
      releaseModalKeyboard();
    }
  });

  const paintDynamic = () => {
    const scoped = getScopedItems();
    const byStore = getStoreKeysFor(scoped);

    // Mantieni solo chiavi ancora esistenti
    for (const k of [...selectedStoreKeys]) if (!byStore.has(k)) selectedStoreKeys.delete(k);
    if (!selectedStoreKeys.size) for (const k of byStore.keys()) selectedStoreKeys.add(k);

    const storeRowsHtml = [...byStore.entries()].map(([k, list]) => {
      const st = k === "__none__" ? null : sMap[k];
      let sum = 0;
      for (const it of list) {
        const qp = quickPricesMap.has(it.id) ? quickPricesMap.get(it.id) : null;
        sum += computeListItemPricing(it, priceLookup, qp).lineTotalMinor;
      }
      const checked = selectedStoreKeys.has(k);
      return `<label class="wiz-store-row${checked ? " is-active" : ""}">
        <input type="checkbox" data-wiz-store="${esc(k)}"${checked ? " checked" : ""}>
        <span class="wiz-store-main">
          <span>${st ? storeChipHtml(st, { defaultBold: true }) : '<span class="it">Senza negozio</span>'}</span>
          <span class="muted small tnum">${list.length} ${list.length === 1 ? "articolo" : "articoli"}</span>
        </span>
        <strong class="tnum">${money(sum)}</strong>
      </label>`;
    }).join("");

    storesCard.innerHTML = `
      <div class="section-head">
        <h2 class="section-title">Negozi da archiviare</h2>
        <span class="section-meta tnum">${selectedStoreKeys.size} ${selectedStoreKeys.size === 1 ? "scontrino" : "scontrini"}</span>
      </div>
      <div class="wiz-stores-list">${storeRowsHtml}</div>
    `;

    storesCard.querySelectorAll("[data-wiz-store]").forEach((cb) => {
      cb.addEventListener("change", () => {
        if (cb.checked) selectedStoreKeys.add(cb.dataset.wizStore);
        else selectedStoreKeys.delete(cb.dataset.wizStore);
        paintDynamic();
      });
    });

    // Articoli senza prezzo (N/D) nei negozi selezionati
    const selectedItems = scoped.filter((it) => selectedStoreKeys.has(it.storeId && sMap[it.storeId] ? it.storeId : "__none__"));
    const missingItems = selectedItems.filter((it) => computeListItemPricing(it, priceLookup).priceMissing);

    if (missingItems.length) {
      missingCard.classList.remove("hidden");
      missingCard.innerHTML = `
        <div class="section-head">
          <h2 class="section-title">Prezzi mancanti (N/D)</h2>
          <span class="section-meta tnum">${missingItems.length}</span>
        </div>
        <p class="muted small" style="margin:0 0 10px">Puoi completarli ora per avere totali e statistiche completi.</p>
        <div class="wiz-missing-list">
          ${missingItems.map((it) => {
            const p = pMap[it.productId];
            const dp = productDisplayParts(p);
            const qp = quickPricesMap.get(it.id);
            const valStr = qp !== undefined && qp !== null
              ? (qp / 100).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false })
              : "";
            return `<div class="wiz-missing-row">
              <div class="wiz-missing-info">
                <div class="row-main-line">${dp.titleHtml}</div>
                <div class="row-meta-line tnum">${fmtQtyUnit(it.quantity, p.unit)} ${esc(p.packaging === "sfuso" ? assignUnit(p.unit) : "Cf")}</div>
              </div>
              <input type="text" inputmode="decimal" class="price-input tnum" data-wiz-qprice="${it.id}" placeholder="0,00" value="${esc(valStr)}" autocomplete="off">
            </div>`;
          }).join("")}
        </div>
        <label class="check-line" style="margin-top:10px">
          <input type="checkbox" id="wizSyncCatalogPrices" checked>
          <span>Salva questi prezzi anche nel catalogo</span>
        </label>
      `;
      missingCard.querySelectorAll("[data-wiz-qprice]").forEach((inp) => {
        selectAllOnFocus(inp);
        bindNumericValidation(inp, { type: "decimal", max: 9999.99, maxDecimals: 2 });
        inp.addEventListener("input", () => {
          const c = eurosFromInput(inp.value);
          if (c !== null && !Number.isNaN(c) && c >= 0) quickPricesMap.set(inp.dataset.wizQprice, c);
          else quickPricesMap.delete(inp.dataset.wizQprice);
        });
      });
    } else {
      missingCard.classList.add("hidden");
      missingCard.innerHTML = "";
    }

    saveBtn.disabled = selectedStoreKeys.size === 0;
    saveBtn.textContent = selectedStoreKeys.size > 1 ? "Configura spese" : "Configura spesa";
  };

  document.querySelectorAll("[data-wiz-scope]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.disabled) return;
      scope = btn.dataset.wizScope;
      document.querySelectorAll("[data-wiz-scope]").forEach((b) => b.classList.toggle("active", b === btn));
      paintDynamic();
    });
  });

  $("#wizCancelBtn")?.addEventListener("click", () => goBack(state.archiveWizardReturnPage || "list"));

  saveBtn?.addEventListener("click", async () => {
    if (!selectedStoreKeys.size) { showToast("Seleziona almeno un negozio."); return; }
    const purchaseDate = parseItDateToIso(dateTextInp?.value || "");
    if (!purchaseDate) {
      dateTextInp?.classList.add("invalid");
      dateTextInp?.focus();
      showToast("Inserisci una data valida.");
      return;
    }
    const note = (noteInp?.value || "").trim().slice(0, 20);
    const removeArchived = !!$("#wizRemoveArchived")?.checked;
    const syncCatalog = !!$("#wizSyncCatalogPrices")?.checked;

    const scoped = getScopedItems();
    const byStore = getStoreKeysFor(scoped);
    const pendingEntries = [];

    for (const sk of selectedStoreKeys) {
      const groupItems = byStore.get(sk) || [];
      if (!groupItems.length) continue;
      const storeId = sk === "__none__" ? null : sk;
      const storeObj = storeId ? sMap[storeId] : null;
      const rec = buildReceiptSnapshot({
        storeObj,
        storeId,
        itemsToArchive: groupItems,
        purchaseDate,
        note,
        sourceListName: curSavedList?.name || null,
        quickPricesMap,
        pMap,
        cMap,
        priceLookup,
        routes
      });
      const groupQuickPrices = [];
      if (syncCatalog && quickPricesMap.size) {
        for (const it of groupItems) {
          if (!it.storeId || !quickPricesMap.has(it.id)) continue;
          const unitMinor = quickPricesMap.get(it.id);
          if (unitMinor !== null && !Number.isNaN(unitMinor)) {
            groupQuickPrices.push({ productId: it.productId, storeId: it.storeId, unitMinor });
          }
        }
      }
      pendingEntries.push({
        receipt: rec,
        itemIds: groupItems.map((it) => it.id),
        quickPrices: groupQuickPrices
      });
    }

    if (!pendingEntries.length) { showToast("Nessun articolo da archiviare."); return; }

    const existingReceipts = await getAll("archivedReceipts");
    const existingSigs = new Set(existingReceipts.map(receiptDuplicateSignature));
    if (pendingEntries.some((entry) => existingSigs.has(receiptDuplicateSignature(entry.receipt)))) {
      showToast("Spesa gi\xE0 archiviata.");
      return;
    }

    state.pendingArchiveQueue = {
      entries: pendingEntries,
      index: 0,
      total: pendingEntries.length,
      savedCount: 0,
      removeArchived,
      syncCatalog,
      returnPage: state.archiveWizardReturnPage || "list"
    };
    state.detailReceiptDraft = null;
    state.detailReceiptLeaveGuard = null;
    state.detailReceiptId = pendingEntries[0].receipt.id;
    state.detailReceiptState = {};
    setPage("receiptDetail");
  });

  paintDynamic();
}
