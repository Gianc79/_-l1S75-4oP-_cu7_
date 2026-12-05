// Archivio spese (Scontrini), dettaglio scontrino a piena pagina, aggiunte/detrazioni cassa e wizard archiviazione (v. 1.97)
import { state } from "./state.js";
import { ICONS, PENCIL_SVG, SVG_FILTER_CLEAR, TRASH_OFFICE } from "./data.js";
import { $, assignUnit, bindNumericValidation, buildPriceLookup, computeListItemPricing, esc, eurosFromInput, extractProductFields, filterBySearch, fitSingleLineTitles, fmtQtyUnit, formatProductNetParts, formatTitleWithNetHtml, isConfezionePackaging, isPiecePackUnit, money, moneyGrouped, moneyPerUnit, norm, now, parsePackPieces, parseQty, productDisplayParts, searchNorm, storeChipHtml, storeHasColors, uuid } from "./calculations.js";
import { activeItems, delOne, getAll, getOne, putOne, txDone } from "./storage.js";
import { attachSearchClear, bindSwipeDelete, closeModal, confirmDialog, customDropdown, goBack, modal, releaseModalKeyboard, resetGlobalInputUndoBaseline, selectAllOnFocus, setPage, showToast, showUndoToast, singleFilterHtml, swipeWrap, updateHeader, updateSingleFilterUI, wireCustomDropdown, wireSingleFilter } from "./ui.js";
import { currentSavedListId } from "./history.js";
import { render } from "./router.js";
import { exportFilteredArchive } from "./archiveExport.js";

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
  state.detailReceiptId = receiptId;
  state.detailReceiptState = detailState || {};
  setPage("receiptDetail");
}

export function openArchiveCurrentListModal(opts = {}) {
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
  const df = af.dateFilter || { mode: "all", month: "", from: "", to: "", day: "" };
  af.dateFilter = df;

  const receiptStoreKey = (r) => {
    const rs = resolveReceiptStore(r, sMap);
    if (rs.isNone) return "__none__";
    return rs.isLive ? `live:${rs.storeId}` : `snap:${norm(rs.name)}`;
  };

  const storeFilterMap = new Map();
  for (const r of receipts) {
    const rs = resolveReceiptStore(r, sMap);
    const key = receiptStoreKey(r);
    if (!storeFilterMap.has(key)) storeFilterMap.set(key, { key, ...rs });
  }
  const storeEntries = [...storeFilterMap.values()].sort((a, b) => {
    if (a.isNone && !b.isNone) return 1;
    if (!a.isNone && b.isNone) return -1;
    return a.name.localeCompare(b.name, "it", { sensitivity: "base" });
  });
  if (af.storeFilter !== "all" && !storeFilterMap.has(af.storeFilter)) af.storeFilter = "all";

  const storeFilterOptions = storeEntries.map((info) => ({
    id: info.key,
    label: info.name,
    html: info.isNone ? '<span class="it">Senza negozio</span>' : (storeHasColors(info) ? storeChipHtml(info) : "")
  }));

  const isDateActive = () => {
    if (df.mode === "month") return /^\d{4}-\d{2}$/.test(df.month);
    if (df.mode === "day") return /^\d{4}-\d{2}-\d{2}$/.test(df.day);
    if (df.mode === "range") return /^\d{4}-\d{2}-\d{2}$/.test(df.from) || /^\d{4}-\d{2}-\d{2}$/.test(df.to);
    return false;
  };

  const getDateLabel = () => {
    if (df.mode === "month" && /^\d{4}-\d{2}$/.test(df.month)) {
      const [y, m] = df.month.split("-");
      return `${(IT_MONTHS[Number(m) - 1] || m).slice(0, 3)} ${y}`;
    }
    if (df.mode === "day" && /^\d{4}-\d{2}-\d{2}$/.test(df.day)) return fmtIsoDate(df.day);
    if (df.mode === "range") {
      if (df.from && df.to) return `${fmtShortIsoDate(df.from)}\u2013${fmtShortIsoDate(df.to)}`;
      if (df.from) return `Dal ${fmtShortIsoDate(df.from)}`;
      if (df.to) return `Al ${fmtShortIsoDate(df.to)}`;
    }
    return "Tutte le date";
  };

  const matchesDate = (r) => {
    if (!isDateActive()) return true;
    const iso = receiptIsoDate(r);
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
  };

  const SCOPE_LABELS = { receipt: "Spesa", item: "Articolo", brand: "Marca", category: "Reparto" };
  if (!SCOPE_LABELS[af.searchField]) af.searchField = "receipt";
  const isUpperScope = () => af.searchField === "brand" || af.searchField === "category";
  if (isUpperScope() && af.searchQuery) af.searchQuery = af.searchQuery.toLocaleUpperCase("it");

  host.innerHTML = `
    <div class="archive-page-head">
      <h1 class="archive-page-title">Archivio Spese</h1>
      <div class="archive-page-actions">
        <button type="button" class="icon-btn-subtle${receipts.length ? "" : " dim"}" id="exportReceiptsBtn" ${receipts.length ? "" : "disabled"} aria-label="Esporta archivio filtrato" title="Esporta archivio">${ICONS.exportFile}</button>
        <button type="button" class="icon-btn-subtle${receipts.length ? "" : " dim"}" id="delAllReceiptsBtn" ${receipts.length ? "" : "disabled"} aria-label="Elimina scontrini in elenco" title="Elimina scontrini">${TRASH_OFFICE}</button>
      </div>
    </div>
    ${receipts.length ? `
      <div class="filters-box-stacked archive-filters-box">
        <div class="archive-filters-top">
          <div class="filters-stack-col">
            ${singleFilterHtml({ id: "archStoreFilter", allLabel: "Tutti i negozi", options: storeFilterOptions, selectedValue: af.storeFilter, searchUppercase: true })}
            <button type="button" class="store-filter-trigger${isDateActive() ? " has-filter" : ""}" id="archDateBtn">
              <span class="filter-summary-txt">${ICONS.calendar} <span>${esc(getDateLabel())}</span></span>
              <span class="dd-chevron">${ICONS.chevronDown}</span>
            </button>
          </div>
          <button type="button" class="icon-btn-subtle filters-reset-btn" id="archResetFiltersBtn" aria-label="Azzera filtri" title="Azzera filtri">${SVG_FILTER_CLEAR}</button>
        </div>
        <div class="arch-search-tabs-box">
          <div class="arch-search-tabs" role="tablist" aria-label="Campo di ricerca archivio">
            ${Object.entries(SCOPE_LABELS).map(([k, lbl]) => `
              <button type="button" class="arch-search-tab${af.searchField === k ? " active" : ""}" role="tab" aria-selected="${af.searchField === k ? "true" : "false"}" data-arch-scope="${k}">${esc(lbl)}</button>
            `).join("")}
          </div>
          <div class="search-wrap arch-search-input-wrap">
            <input type="search" id="archSearchInput" class="search-input${isUpperScope() ? " force-upper" : ""}" maxlength="25" placeholder="Cerca per ${esc(SCOPE_LABELS[af.searchField].toLowerCase())}\u2026" autocomplete="off" autocapitalize="${isUpperScope() ? "characters" : "sentences"}" value="${esc(af.searchQuery || "")}">
          </div>
        </div>
      </div>

      <section class="archive-receipts-box">
        <div class="archive-box-header" id="archSummaryStrip"></div>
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
  const searchInp = $("#archSearchInput");
  const resetBtn = $("#archResetFiltersBtn");
  const exportBtn = $("#exportReceiptsBtn");
  const delAllBtn = $("#delAllReceiptsBtn");

  const getBaseReceipts = () => receipts.filter((r) => {
    if (af.storeFilter !== "all" && receiptStoreKey(r) !== af.storeFilter) return false;
    if (!matchesDate(r)) return false;
    return true;
  });

  const filterReceipts = () => {
    const q = searchNorm(af.searchQuery || "");
    return getBaseReceipts().filter((r) => {
      if (!q) return true;
      const hay = searchNorm(`${r.note || ""} ${r.sourceListName || ""}`);
      return hay.includes(q);
    });
  };

  const filterArchivedItems = () => {
    const q = searchNorm(af.searchQuery || "");
    const base = getBaseReceipts();
    const matched = [];
    for (const r of base) {
      const rs = resolveReceiptStore(r, sMap);
      for (const rawIt of (r.items || [])) {
        const res = resolveReceiptItem(rawIt, pMap, cMap);
        let hit = false;
        if (af.searchField === "item") hit = searchNorm(res.resolvedTitle).includes(q);
        else if (af.searchField === "brand") hit = searchNorm(res.resolvedBrand).includes(q);
        else if (af.searchField === "category") hit = searchNorm(res.resolvedCategoryName).includes(q);
        if (hit) matched.push({ receipt: r, rs, item: res });
      }
    }
    return matched;
  };

  const getDisplayedReceipts = () => {
    const hasQuery = !!(af.searchQuery || "").trim();
    if (hasQuery && af.searchField !== "receipt") {
      const seen = new Set();
      const out = [];
      for (const { receipt } of filterArchivedItems()) {
        if (!seen.has(receipt.id)) {
          seen.add(receipt.id);
          out.push(receipt);
        }
      }
      return out;
    }
    return filterReceipts();
  };

  const paint = () => {
    const hasQuery = !!(af.searchQuery || "").trim();
    const hasFilter = af.storeFilter !== "all" || isDateActive() || hasQuery;
    if (resetBtn) {
      resetBtn.disabled = !hasFilter;
      resetBtn.classList.toggle("dim", !hasFilter);
    }

    const showItemMode = hasQuery && af.searchField !== "receipt";

    if (showItemMode) {
      const matchedItems = filterArchivedItems();
      const hasMatchedReceipts = matchedItems.length > 0;
      if (exportBtn) {
        exportBtn.disabled = !hasMatchedReceipts;
        exportBtn.classList.toggle("dim", !hasMatchedReceipts);
      }
      if (delAllBtn) {
        delAllBtn.disabled = !hasMatchedReceipts;
        delAllBtn.classList.toggle("dim", !hasMatchedReceipts);
      }
      let totalMinor = 0;
      let totalSavings = 0;
      for (const { item: it } of matchedItems) {
        const lineTotal = Number.isFinite(it.lineTotalMinor) ? it.lineTotalMinor : 0;
        totalMinor += lineTotal;
        if (!it.priceMissing && it.listUnitPriceMinor !== null && it.listUnitPriceMinor !== undefined && it.effectiveUnitPriceMinor !== null && it.effectiveUnitPriceMinor !== undefined) {
          const listLine = Number.isFinite(it.listLineTotalMinor) ? it.listLineTotalMinor : Math.round(it.listUnitPriceMinor * (Number(it.quantity) || 0));
          if (listLine > lineTotal) totalSavings += (listLine - lineTotal);
        }
      }

      summaryEl.innerHTML = `
        <div class="archive-box-head-left">
          <span class="archive-box-title">Articoli</span>
          <span class="count-pill-circle tnum">${matchedItems.length}</span>
        </div>
        <div class="archive-box-totals tnum">
          <strong class="archive-box-subtotal">${moneyGrouped(totalMinor)}</strong>
          ${totalSavings > 0 ? `<span class="archive-box-savings savings-green">-${moneyGrouped(totalSavings)}</span>` : ""}
        </div>
      `;

      if (!matchedItems.length) {
        listEl.innerHTML = `<div class="empty">Nessun articolo corrisponde ai filtri applicati.</div>`;
        return;
      }

      listEl.innerHTML = matchedItems.map(({ receipt: r, rs, item: it }) => {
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
        const recName = (r.note || r.sourceListName || "Spesa").trim();
        const recDate = fmtIsoDate(receiptIsoDate(r), r.archivedAt);
        const storeTag = rs.isNone ? '<span class="it">Senza negozio</span>' : storeChipHtml(rs, { defaultBold: true });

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
        btn.addEventListener("click", () => openReceiptDetailWindow(btn.dataset.receiptOpen));
      });
      fitSingleLineTitles(listEl);
      return;
    }

    const filtered = filterReceipts();
    if (exportBtn) {
      exportBtn.disabled = !filtered.length;
      exportBtn.classList.toggle("dim", !filtered.length);
    }
    if (delAllBtn) {
      delAllBtn.disabled = !filtered.length;
      delAllBtn.classList.toggle("dim", !filtered.length);
    }
    let totalMinor = 0;
    let totalSavings = 0;
    let totalListBaseline = 0;
    for (const r of filtered) {
      const t = computeReceiptTotals(r);
      totalMinor += t.finalTotalMinor;
      if (t.totalSavingsMinor > 0) totalSavings += t.totalSavingsMinor;
      totalListBaseline += t.listTotalMinor;
    }
    const savingsPct = totalListBaseline > 0 && totalSavings > 0
      ? Math.floor((totalSavings * 200 + totalListBaseline) / (totalListBaseline * 2))
      : 0;

    summaryEl.innerHTML = `
      <div class="archive-box-head-left">
        <span class="archive-box-title">Scontrini</span>
        <span class="count-pill-circle tnum">${filtered.length}</span>
      </div>
      <div class="archive-box-totals tnum">
        <strong class="archive-box-subtotal">${moneyGrouped(totalMinor)}</strong>
        ${totalSavings > 0 ? `<span class="archive-box-savings savings-green">${totalListBaseline > 0 ? `<span class="archive-box-savings-pct">(${savingsPct}%)</span> ` : ""}-${moneyGrouped(totalSavings)}</span>` : ""}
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
      return swipeWrap(`
        <div class="list-row receipt-card-row" data-receipt-del="${r.id}">
          <button type="button" class="row-button" data-receipt-open="${r.id}">
            <div class="receipt-card-top">
              <span class="receipt-card-store">${rs.isNone ? '<span class="it">Senza negozio</span>' : storeChipHtml(rs, { defaultBold: true })}</span>
              <strong class="receipt-card-total tnum">${money(tot.finalTotalMinor)}</strong>
            </div>
            <div class="receipt-card-mid">
              <div class="receipt-card-title">${esc(titleText)}</div>
              ${tot.totalSavingsMinor > 0 ? `<span class="receipt-card-savings savings-green tnum">-${money(tot.totalSavingsMinor)}</span>` : ""}
            </div>
            <div class="receipt-card-bot row-meta-line">
              <span class="receipt-card-meta-left">${leftMetaParts.join(' <span class="meta-sep">\u00B7</span> ')}</span>
              <span class="receipt-card-items-count tnum">${tot.itemsCount} ${tot.itemsCount === 1 ? "articolo" : "articoli"}</span>
            </div>
          </button>
        </div>
      `, "swipe-compact");
    }).join("");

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

  wireSingleFilter("archStoreFilter", {
    searchUppercase: true,
    onSelect: (val) => {
      af.storeFilter = val || "all";
      updateSingleFilterUI("archStoreFilter", { allLabel: "Tutti i negozi", options: storeFilterOptions, selectedValue: af.storeFilter });
      paint();
    }
  });

  $("#archDateBtn")?.addEventListener("click", () => {
    const scoped = af.storeFilter === "all" ? receipts : receipts.filter((r) => receiptStoreKey(r) === af.storeFilter);
    openDateFilterSheet(scoped, df, () => renderArchive());
  });

  const syncSearchInputCase = () => {
    const up = isUpperScope();
    searchInp.classList.toggle("force-upper", up);
    searchInp.setAttribute("autocapitalize", up ? "characters" : "sentences");
    if (up && searchInp.value) {
      const upper = searchInp.value.toLocaleUpperCase("it");
      if (searchInp.value !== upper) searchInp.value = upper;
      af.searchQuery = upper.slice(0, 25);
    }
  };

  host.querySelectorAll("[data-arch-scope]").forEach((btn) => {
    btn.addEventListener("click", () => {
      af.searchField = btn.dataset.archScope;
      host.querySelectorAll("[data-arch-scope]").forEach((b) => {
        const isAct = b === btn;
        b.classList.toggle("active", isAct);
        b.setAttribute("aria-selected", isAct ? "true" : "false");
      });
      searchInp.placeholder = `Cerca per ${SCOPE_LABELS[af.searchField].toLowerCase()}\u2026`;
      syncSearchInputCase();
      paint();
    });
  });

  attachSearchClear(searchInp, () => { af.searchQuery = ""; paint(); });

  let searchComposing = false;
  searchInp.addEventListener("compositionstart", () => { searchComposing = true; });
  searchInp.addEventListener("compositionend", () => {
    searchComposing = false;
    if (isUpperScope()) {
      const start = searchInp.selectionStart, end = searchInp.selectionEnd;
      const upper = searchInp.value.toLocaleUpperCase("it");
      if (searchInp.value !== upper) {
        searchInp.value = upper;
        try { if (start !== null && end !== null) searchInp.setSelectionRange(start, end); } catch (_) {}
      }
    }
    af.searchQuery = searchInp.value.slice(0, 25);
    paint();
  });

  searchInp.addEventListener("input", () => {
    if (!searchComposing && isUpperScope()) {
      const start = searchInp.selectionStart, end = searchInp.selectionEnd;
      const upper = searchInp.value.toLocaleUpperCase("it");
      if (searchInp.value !== upper) {
        searchInp.value = upper;
        try { if (start !== null && end !== null) searchInp.setSelectionRange(start, end); } catch (_) {}
      }
    }
    af.searchQuery = searchInp.value.slice(0, 25);
    paint();
  });

  searchInp.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      e.preventDefault();
      searchInp.blur();
      releaseModalKeyboard();
    }
  });

  resetBtn?.addEventListener("click", () => {
    af.storeFilter = "all";
    af.searchQuery = "";
    df.mode = "all";
    df.month = "";
    df.from = "";
    df.to = "";
    df.day = "";
    if (searchInp) {
      searchInp.value = "";
      const clearBtn = searchInp.parentElement?.querySelector(".search-clear");
      if (clearBtn) clearBtn.hidden = true;
    }
    updateSingleFilterUI("archStoreFilter", { allLabel: "Tutti i negozi", options: storeFilterOptions, selectedValue: "all" });
    const dateBtn = $("#archDateBtn");
    if (dateBtn) {
      dateBtn.classList.remove("has-filter");
      const txt = dateBtn.querySelector(".filter-summary-txt");
      if (txt) txt.innerHTML = `${ICONS.calendar} <span>${esc(getDateLabel())}</span>`;
    }
    paint();
  });

  exportBtn?.addEventListener("click", () => {
    const hasQuery = !!(af.searchQuery || "").trim();
    const showItemMode = hasQuery && af.searchField !== "receipt";
    const matchedItems = showItemMode ? filterArchivedItems() : [];
    const filteredReceipts = showItemMode ? [] : filterReceipts();
    const hasData = showItemMode ? matchedItems.length > 0 : filteredReceipts.length > 0;
    if (!hasData) return;

    const storeLabel = af.storeFilter === "all"
      ? "Tutti i negozi"
      : (storeFilterMap.get(af.storeFilter)?.name || "Negozio");
    const dateLabel = getDateLabel();

    const scopeSummary = showItemMode
      ? (matchedItems.length === 1
          ? "Verr\u00E0 esportato <strong>1 articolo</strong> filtrato."
          : `Verranno esportati <strong>${matchedItems.length} articoli</strong> filtrati.`)
      : (filteredReceipts.length === 1
          ? "Verr\u00E0 esportato <strong>1 scontrino</strong> filtrato."
          : `Verranno esportati <strong>${filteredReceipts.length} scontrini</strong> filtrati.`);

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
              mode: showItemMode ? "items" : "receipts",
              receipts: filteredReceipts,
              matchedItems,
              pMap,
              cMap,
              sMap,
              routes,
              filterMeta: {
                storeLabel,
                dateLabel,
                searchField: af.searchField,
                searchQuery: (af.searchQuery || "").trim()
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

  delAllBtn?.addEventListener("click", async () => {
    const targets = getDisplayedReceipts();
    if (!targets.length) return;
    const hasFilter = af.storeFilter !== "all" || isDateActive() || !!(af.searchQuery || "").trim();
    const dlgTitle = hasFilter
      ? (targets.length === 1 ? "Elimina 1 scontrino filtrato" : `Elimina ${targets.length} scontrini filtrati`)
      : (targets.length === 1 ? "Elimina scontrino" : `Elimina tutti i ${targets.length} scontrini`);
    const dlgMsg = hasFilter
      ? "Gli scontrini filtrati attualmente in elenco verranno rimossi dall\u2019archivio spese."
      : "Tutti gli scontrini presenti nell\u2019archivio spese verranno rimossi.";
    const yes = await confirmDialog(dlgTitle, dlgMsg, hasFilter ? "Elimina" : "Elimina tutti", { cancelFirst: true, blueHeader: true });
    if (!yes) return;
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

  paint();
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
        ${bodyGridHtml}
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

    $("#dfCalPrev")?.addEventListener("click", () => {
      if (pickerView === "months") {
        viewYear -= 1;
      } else {
        viewMonth -= 1;
        if (viewMonth < 0) { viewMonth = 11; viewYear -= 1; }
      }
      renderCal();
    });

    $("#dfCalNext")?.addEventListener("click", () => {
      if (pickerView === "months") {
        viewYear += 1;
      } else {
        viewMonth += 1;
        if (viewMonth > 11) { viewMonth = 0; viewYear += 1; }
      }
      renderCal();
    });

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
// 2. SUB-PAGE: DETTAGLIO SCONTRINO ARCHIVIATO
// ============================================================
export async function renderReceiptDetail(receiptId) {
  document.querySelectorAll(".saved-rename-overlay.is-fixed-overlay").forEach((el) => el.remove());
  const receipt = await getOne("archivedReceipts", receiptId);
  if (!receipt) {
    goBack("archive");
    return;
  }

  const [products, cats, storesList, routes] = await Promise.all([
    getAll("products"),
    getAll("categories"),
    getAll("stores"),
    getAll("storeCategoryRoutes")
  ]);

  const pMap = Object.fromEntries(products.map((p) => [p.id, p]));
  const cMap = Object.fromEntries(cats.map((c) => [c.id, c]));
  const sMap = Object.fromEntries(storesList.map((s) => [s.id, s]));

  const rs = resolveReceiptStore(receipt, sMap);
  const tot = computeReceiptTotals(receipt);
  const dateStr = fmtIsoDate(receiptIsoDate(receipt), receipt.archivedAt);
  const resolvedItems = sortResolvedReceiptItems(
    (receipt.items || []).map((it) => resolveReceiptItem(it, pMap, cMap)),
    receipt.storeId,
    sMap,
    routes
  );

  updateHeader(rs.isNone ? "Senza negozio" : rs.name, `Scontrino del ${dateStr}`);

  const adjustments = Array.isArray(receipt.adjustments) ? receipt.adjustments : [];
  let adjType = state.detailReceiptState?.adjType === "deduct" ? "deduct" : "add";
  let adjOpen = Boolean(state.detailReceiptState?.adjOpen);
  const savingsMinor = Math.max(0, tot.totalSavingsMinor);
  const savingsPct = tot.listTotalMinor > 0 && savingsMinor > 0
    ? Math.round((savingsMinor / tot.listTotalMinor) * 100)
    : 0;
  const savingsPctStr = savingsPct.toLocaleString("it-IT", { maximumFractionDigits: 0 });

  $("#appMain").innerHTML = `
    <div class="subpage-layout">
      <section class="card form-card blue-card receipt-hero-card">
        <div class="receipt-detail-head">
          <div>${rs.isNone ? '<span class="it">Senza negozio</span>' : storeChipHtml(rs, { defaultBold: true })}</div>
          <span class="receipt-date-pill tnum">${dateStr}</span>
        </div>
        <div class="field" style="margin:10px 0 12px">
          <label for="recNoteInput">Nome spesa <span class="label-hint">(max 20)</span></label>
          <input id="recNoteInput" type="text" maxlength="20" enterkeyhint="done" placeholder="Es. Spesa settimanale" value="${esc(receipt.note || receipt.sourceListName || "")}" autocomplete="off">
        </div>
        <div class="home-month-kpis">
          <div class="kpi-mini">
            <span class="kpi-mini-lbl">Totale cassa</span>
            <strong class="kpi-mini-val tnum kpi-val-fit">${money(tot.finalTotalMinor)}</strong>
          </div>
          <div class="kpi-mini">
            <span class="kpi-mini-lbl">Articoli (${tot.itemsCount})</span>
            <strong class="kpi-mini-val tnum kpi-val-fit">${money(tot.itemsSubtotalMinor)}</strong>
          </div>
          <div class="kpi-mini">
            <span class="kpi-mini-lbl kpi-lbl-fit">Risparmio (${savingsPctStr}%)</span>
            <strong class="kpi-mini-val savings-green tnum kpi-val-fit">${money(savingsMinor)}</strong>
          </div>
        </div>
        ${(tot.additionsMinor > 0 || tot.deductionsMinor > 0) ? `
          <div class="receipt-adj-summary muted small tnum">
            ${tot.additionsMinor > 0 ? `<span class="adj-amt-add">Aggiunte: +${money(tot.additionsMinor)}</span>` : ""}
            ${tot.additionsMinor > 0 && tot.deductionsMinor > 0 ? '<span class="meta-sep">\u00B7</span>' : ""}
            ${tot.deductionsMinor > 0 ? `<span class="savings-green">Detrazioni: \u2212${money(tot.deductionsMinor)}</span>` : ""}
          </div>
        ` : ""}
      </section>

      <section class="card form-card blue-card receipt-section-card${adjOpen ? "" : " is-collapsed"}" id="recAdjSection">
        <div class="receipt-band-head receipt-adj-band-head" id="recAdjHead" role="button" tabindex="0" aria-expanded="${adjOpen ? "true" : "false"}">
          <div class="receipt-band-left">
            <h2 class="section-title">Aggiunte e detrazioni</h2>
            <span class="count-pill-circle tnum">${adjustments.length}</span>
          </div>
          <div class="receipt-band-right">
            <button type="button" class="receipt-collapse-btn${adjOpen ? " is-open" : ""}" id="recAdjToggle" aria-expanded="${adjOpen ? "true" : "false"}" aria-label="${adjOpen ? "Comprimi" : "Espandi"} aggiunte e detrazioni" title="${adjOpen ? "Comprimi" : "Espandi"}">${ICONS.chevronDown}</button>
          </div>
        </div>

        <div id="recAdjBody" class="receipt-band-body${adjOpen ? "" : " hidden"}">
          <div class="seg-control compact-seg adj-type-seg" id="adjTypeSeg" style="margin-bottom:10px">
            <button type="button" class="seg-btn${adjType === "add" ? " active" : ""}" data-adj-type="add">+ Aggiunta</button>
            <button type="button" class="seg-btn${adjType === "deduct" ? " active" : ""}" data-adj-type="deduct">\u2212 Detrazione</button>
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

          ${adjustments.length ? '<div class="adj-list-divider"></div>' : ""}

          <div class="list-stack adj-summary-list" id="adjList">
            ${adjustments.length ? adjustments.map((a) => swipeWrap(`
              <div class="adj-summary-row tnum${a.type === "deduct" ? " is-deduct" : " is-add"}" data-adj-del="${a.id}">
                <span class="adj-summary-lbl">${esc(a.label)}</span>
                <span class="adj-summary-right">
                  <button type="button" class="adj-edit-pencil-btn" data-adj-edit="${a.id}" aria-label="Modifica importo ${esc(a.label)}" title="Modifica importo">${PENCIL_SVG}</button>
                  <span class="adj-summary-amt">${a.type === "add" ? "+" : "\u2212"}${money(a.amountMinor)}</span>
                </span>
              </div>
            `, "swipe-compact")).join("") : `<div class="muted small" style="padding:6px 0 0">Nessuna aggiunta o detrazione registrata.</div>`}
          </div>
        </div>
      </section>

      <section class="card form-card blue-card receipt-section-card">
        <div class="receipt-band-head receipt-items-band-head">
          <div class="receipt-band-left">
            <h2 class="section-title">Articoli acquistati</h2>
            <span class="count-pill-circle tnum">${resolvedItems.length}</span>
          </div>
          <span class="receipt-band-total-pill tnum">${money(tot.itemsSubtotalMinor)}</span>
        </div>
        <div class="receipt-band-body receipt-items-list">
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

            return `<div class="list-row prod-card-row rec-prod-card-row">
              <div class="row-button prod-card-btn">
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
              </div>
            </div>`;
          }).join("")}
        </div>
      </section>

      <button type="button" class="btn btn-danger-outline btn-block" id="deleteReceiptBtn">${TRASH_OFFICE}<span>Elimina scontrino</span></button>
    </div>
  `;

  fitSingleLineTitles($("#appMain"));
  const heroKpiVals = [...document.querySelectorAll(".receipt-hero-card .kpi-mini-val")];
  if (heroKpiVals.length > 1) {
    const minFs = Math.min(...heroKpiVals.map((el) => parseFloat(getComputedStyle(el).fontSize) || 15.5));
    heroKpiVals.forEach((el) => { el.style.fontSize = `${minFs}px`; });
  }

  const fmtEurVal = (minor) => (minor / 100).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });

  // Salvataggio inline nome spesa
  const noteInp = $("#recNoteInput");
  const saveNote = async () => {
    const val = noteInp.value.trim().slice(0, 20);
    if (noteInp.value.length > 20) noteInp.value = val;
    if (val === (receipt.note || "")) return;
    receipt.note = val;
    receipt.updatedAt = now();
    await putOne("archivedReceipts", receipt);
    showToast("Nome spesa aggiornato");
  };
  noteInp?.addEventListener("input", () => {
    if (noteInp.value.length > 20) noteInp.value = noteInp.value.slice(0, 20);
  });
  noteInp?.addEventListener("blur", saveNote);
  noteInp?.addEventListener("keydown", async (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      e.preventDefault();
      e.stopPropagation();
      await saveNote();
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
  $("#appMain")?.addEventListener("pointerdown", (e) => {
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

  document.querySelectorAll("[data-adj-type]").forEach((btn) => {
    btn.addEventListener("click", () => {
      adjType = btn.dataset.adjType;
      state.detailReceiptState = { ...state.detailReceiptState, adjType };
      document.querySelectorAll("[data-adj-type]").forEach((b) => b.classList.toggle("active", b === btn));
      renderAdjDropdown();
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
    receipt.updatedAt = now();
    state.detailReceiptState = { ...state.detailReceiptState, adjOpen: true };
    await putOne("archivedReceipts", receipt);
    await renderReceiptDetail(receiptId);
  });

  bindSwipeDelete($("#adjList"), "[data-adj-del]", async (row) => {
    const id = row.dataset.adjDel;
    const prev = [...adjustments];
    receipt.adjustments = adjustments.filter((x) => x.id !== id);
    receipt.updatedAt = now();
    state.detailReceiptState = { ...state.detailReceiptState, adjOpen: true };
    await putOne("archivedReceipts", receipt);
    await renderReceiptDetail(receiptId);
    showUndoToast("Voce rimossa", async () => {
      receipt.adjustments = prev;
      receipt.updatedAt = now();
      await putOne("archivedReceipts", receipt);
      if (state.page === "receiptDetail" && state.detailReceiptId === receiptId) await renderReceiptDetail(receiptId);
    });
  });

  let activeAdjEditOverlay = null;
  const closeAdjEditOverlay = () => {
    if (activeAdjEditOverlay) {
      activeAdjEditOverlay.remove();
      activeAdjEditOverlay = null;
    }
  };

  document.querySelectorAll("[data-adj-edit]").forEach((btn) => {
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
        receipt.updatedAt = now();
        state.detailReceiptState = { ...state.detailReceiptState, adjOpen: true };
        await putOne("archivedReceipts", receipt);
        await renderReceiptDetail(receiptId);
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

  $("#deleteReceiptBtn")?.addEventListener("click", async () => {
    const yes = await confirmDialog("Elimina scontrino", `Eliminare definitivamente questa spesa del <strong>${dateStr}</strong>?`, "Elimina", { cancelFirst: true });
    if (!yes) return;
    const deletedReceipt = {
      ...receipt,
      items: Array.isArray(receipt.items) ? receipt.items.map((it) => ({ ...it })) : [],
      adjustments: Array.isArray(receipt.adjustments) ? receipt.adjustments.map((a) => ({ ...a })) : []
    };
    await delOne("archivedReceipts", receipt.id);
    await goBack("archive");
    showUndoToast("Scontrino eliminato", async () => {
      await putOne("archivedReceipts", deletedReceipt);
      await render();
    });
  });
}

// ============================================================
// 3. SUB-PAGE: WIZARD ARCHIVIAZIONE SPESA CORRENTE
// ============================================================
export async function renderArchiveWizard() {
  updateHeader("Archivia spesa", "Salva scontrino nello storico");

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
        <button type="button" class="btn btn-primary" id="wizSaveBtn">Archivia spesa</button>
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
    const createdReceipts = [];
    const archivedItemIds = new Set();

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
      createdReceipts.push(rec);
      for (const it of groupItems) archivedItemIds.add(it.id);
    }

    if (!createdReceipts.length) { showToast("Nessun articolo da archiviare."); return; }

    const existingReceipts = await getAll("archivedReceipts");
    const existingSigs = new Set(existingReceipts.map(receiptDuplicateSignature));
    if (createdReceipts.some((r) => existingSigs.has(receiptDuplicateSignature(r)))) {
      showToast("Spesa gi\xE0 archiviata.");
      return;
    }

    const [allAssocs, allPrices] = syncCatalog && quickPricesMap.size
      ? await Promise.all([getAll("productStores"), getAll("productPrices")])
      : [[], []];

    const txStores = ["archivedReceipts"];
    if (removeArchived) txStores.push("shoppingListItems");
    if (syncCatalog && quickPricesMap.size) txStores.push("productStores", "productPrices");

    const tx = state.db.transaction(txStores, "readwrite");
    for (const r of createdReceipts) tx.objectStore("archivedReceipts").put(r);
    if (removeArchived) {
      for (const id of archivedItemIds) tx.objectStore("shoppingListItems").delete(id);
    }
    if (syncCatalog && quickPricesMap.size) {
      for (const [itemId, unitMinor] of quickPricesMap.entries()) {
        const it = scoped.find((x) => x.id === itemId);
        if (!it || !it.storeId || unitMinor === null || Number.isNaN(unitMinor)) continue;
        if (!allAssocs.some((a) => a.productId === it.productId && a.storeId === it.storeId)) {
          tx.objectStore("productStores").put({ id: uuid(), productId: it.productId, storeId: it.storeId, createdAt: now() });
        }
        const exP = allPrices.find((x) => x.productId === it.productId && x.storeId === it.storeId);
        tx.objectStore("productPrices").put({
          id: exP ? exP.id : uuid(),
          productId: it.productId,
          storeId: it.storeId,
          amountMinor: unitMinor,
          currency: "EUR",
          updatedAt: now()
        });
      }
    }
    await txDone(tx);

    state.archiveWizardCancelFn = null;
    state.pageStack = [];
    if (createdReceipts.length === 1) {
      state.detailReceiptId = createdReceipts[0].id;
      state.archiveTab = "receipts";
      state.pageStack.push({ page: "archive", archiveTab: "receipts" });
      setPage("receiptDetail", { remember: false });
      showToast("Spesa archiviata");
    } else {
      state.archiveTab = "receipts";
      setPage("archive", { clearStack: true });
      showToast(`${createdReceipts.length} spese archiviate`);
    }
  });

  paintDynamic();
}
