// Modulo dedicato esportazione Archivio Spese in Excel (.xlsx OOXML nativo con Tabella), JSON piatto e CSV (v. 2.07)
import { Capacitor } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { strToU8, zipSync } from "fflate";
import { APP_NAME, APP_VERSION } from "./data.js";
import { isPiecePackUnit, now } from "./calculations.js";
import { extractSnapshotParts, receiptIsoDate, resolveReceiptItem, resolveReceiptStore, sortResolvedReceiptItems } from "./archive.js";
import { BackupSaver } from "./history.js";
import { showToast } from "./ui.js";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const JSON_MIME = "application/json";
const CSV_MIME = "text/csv;charset=utf-8";
const TABLE_NAME = "ArchivioSpese";
const SHEET_NAME = "Archivio Spese";

const EXCEL_HEADERS = [
  "Nome",
  "Data",
  "Negozio",
  "Nome Articolo",
  "Marca",
  "Reparto",
  "Imballo",
  "U.M.",
  "Contenuto netto",
  "Pz./Conf.",
  "P.U. Listino",
  "P.U. Scontato",
  "Quantit\u00E0",
  "Importo Listino",
  "Importo Scontato",
  "Aggiunte",
  "Detrazioni",
  "Importo Finale"
];

// Indici (0-based) delle colonne con larghezza fissa 12 (2c e 2d).
// Tutte le altre colonne (Nome, Negozio, Nome Articolo, Marca, Reparto) sono AutoFit.
const FIXED_12_COL_INDICES = new Set([1, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
// In OOXML per Calibri 11pt (MDW=7), width=12.7109375 corrisponde esattamente a 12,00 in Excel.
const EXCEL_FIXED_WIDTH_12 = 12.7109375;

function xmlEsc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function colLetter(idx0) {
  let n = idx0 + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function isoDateToExcelSerial(isoDate, fallbackTs) {
  let y, m, d;
  if (typeof isoDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    [y, m, d] = isoDate.split("-").map(Number);
  } else {
    const dt = new Date(fallbackTs || Date.now());
    if (Number.isNaN(dt.getTime())) return null;
    y = dt.getFullYear();
    m = dt.getMonth() + 1;
    d = dt.getDate();
  }
  const utcMs = Date.UTC(y, m - 1, d);
  const epochMs = Date.UTC(1899, 11, 30);
  return Math.round((utcMs - epochMs) / 86400000);
}

function receiptDateParts(receipt) {
  let iso = receiptIsoDate(receipt);
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const dt = new Date(receipt?.archivedAt || Date.now());
    if (!Number.isNaN(dt.getTime())) {
      iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    } else {
      iso = "";
    }
  }
  const dataIt = /^\d{4}-\d{2}-\d{2}$/.test(iso)
    ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
    : "";
  const dataSerial = iso ? isoDateToExcelSerial(iso, receipt?.archivedAt) : null;
  return { dataIso: iso || null, dataIt, dataSerial };
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function receiptChronoKey(r) {
  return String(receiptIsoDate(r) || (r?.archivedAt || "").slice(0, 10));
}

function compareReceiptsAsc(a, b) {
  const da = receiptChronoKey(a);
  const db = receiptChronoKey(b);
  if (da !== db) return da.localeCompare(db);
  return String(a?.archivedAt || "").localeCompare(String(b?.archivedAt || ""));
}

// Seleziona lo stile numerico con separatore migliaia in base al numero di decimali significativi (0..3)
function groupedNumberStyleId(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return 5;
  const rounded3 = Math.round(val * 1000) / 1000;
  const fixed3 = Math.abs(rounded3).toFixed(3);
  const dec = fixed3.split(".")[1].replace(/0+$/, "");
  if (dec.length === 0) return 5;  // #,##0
  if (dec.length === 1) return 10; // #,##0.0
  if (dec.length === 2) return 11; // #,##0.00
  return 12;                       // #,##0.000
}

function sanitizeFilenameToken(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24);
}

function buildSuggestedFilename(ext, filterMeta = {}) {
  const d = new Date();
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const parts = ["SpesaSuMisura", "Archivio"];
  if (filterMeta?.storeLabel && filterMeta.storeLabel !== "Tutti i negozi") {
    const tok = sanitizeFilenameToken(filterMeta.storeLabel);
    if (tok) parts.push(tok);
  }
  if (filterMeta?.mode === "items" && filterMeta?.searchQuery) {
    const tok = sanitizeFilenameToken(filterMeta.searchQuery);
    if (tok) parts.push(tok);
  }
  parts.push(ymd);
  return `${parts.join("_")}.${ext}`;
}

function extractPromoUnitMinorForExport(it) {
  if (!it || it.priceMissing) return null;
  if (it.isFreeOffer === true) return 0;
  const eff = it.effectiveUnitPriceMinor;
  if (eff === null || eff === undefined) return null;
  if (eff === 0) {
    // Offerta gratuita (retrocompatibile con scontrini salvati prima della v. 2.07)
    if (it.isPromo || it.listUnitPriceMinor === null || it.listUnitPriceMinor === undefined || it.listUnitPriceMinor > 0) {
      return 0;
    }
    return null;
  }
  if (it.isPromo && eff > 0) return eff;
  return null;
}

function buildItemRow(receipt, rs, resolvedItem) {
  const snap = extractSnapshotParts(resolvedItem);
  const receiptName = String(receipt.note || receipt.sourceListName || "Spesa").trim();
  const dateParts = receiptDateParts(receipt);
  const storeName = rs?.name || "Senza negozio";
  const isSfuso = snap.packaging === "sfuso";
  const imballo = isSfuso ? "Sfuso" : "Confezione";
  const um = resolvedItem.resolvedPackUnit || snap.packUnit || "";
  const effPackQty = resolvedItem.resolvedPackUnit !== undefined ? resolvedItem.resolvedPackQty : snap.packQty;
  const isConfPz = !isSfuso && isPiecePackUnit(um);

  // - Sfuso -> Contenuto netto vuoto, Pz./Conf. vuoto
  // - Confezione + pz -> Contenuto netto vuoto, Pz./Conf. = packQty
  // - Confezione + altra U.M. -> Contenuto netto = packQty, Pz./Conf. = resolvedPackPieces
  let netContent = null;
  let packPieces = null;
  if (!isSfuso) {
    if (isConfPz) {
      if (Number.isFinite(effPackQty) && effPackQty > 0) packPieces = Math.round(effPackQty);
    } else {
      if (Number.isFinite(effPackQty) && effPackQty > 0) netContent = effPackQty;
      if (Number.isInteger(resolvedItem.resolvedPackPieces) && resolvedItem.resolvedPackPieces > 0) {
        packPieces = resolvedItem.resolvedPackPieces;
      }
    }
  }

  const listMinor = (resolvedItem.listUnitPriceMinor !== null && resolvedItem.listUnitPriceMinor !== undefined)
    ? Number(resolvedItem.listUnitPriceMinor)
    : null;
  const promoMinor = extractPromoUnitMinorForExport(resolvedItem);
  const qty = Number.isFinite(Number(resolvedItem.quantity)) ? Number(resolvedItem.quantity) : null;

  const puListino = listMinor !== null && Number.isFinite(listMinor) ? round2(listMinor / 100) : null;
  const puScontato = promoMinor !== null && Number.isFinite(promoMinor) ? round2(promoMinor / 100) : null;

  const importoListino = (puListino !== null && qty !== null) ? round2(puListino * qty) : null;
  const importoScontato = (puScontato !== null && qty !== null) ? round2(puScontato * qty) : null;

  let detrazione = null;
  if (importoScontato !== null && importoListino !== null && importoScontato <= importoListino) {
    detrazione = round2(importoScontato - importoListino);
  }

  const importoFinale = (importoListino !== null || detrazione !== null)
    ? round2((importoListino ?? 0) + (detrazione ?? 0))
    : null;

  return {
    kind: "item",
    nome: receiptName,
    dataIso: dateParts.dataIso,
    dataIt: dateParts.dataIt,
    dataSerial: dateParts.dataSerial,
    negozio: storeName,
    nomeArticolo: resolvedItem.resolvedItemName || "",
    marca: resolvedItem.resolvedBrand || "",
    reparto: resolvedItem.resolvedCategoryName || "",
    imballo,
    um,
    contenutoNetto: netContent,
    pzConf: packPieces,
    puListino,
    puScontato,
    quantita: qty,
    importoListino,
    importoScontato,
    aggiunte: null,
    detrazioni: detrazione,
    importoFinale
  };
}

function buildAdjustmentRow(receipt, rs, adj) {
  const receiptName = String(receipt.note || receipt.sourceListName || "Spesa").trim();
  const dateParts = receiptDateParts(receipt);
  const storeName = rs?.name || "Senza negozio";
  const amtEur = round2(Math.max(0, Number(adj?.amountMinor) || 0) / 100);
  const isAdd = adj?.type === "add";
  const isDeduct = adj?.type === "deduct";
  const aggiunte = isAdd ? amtEur : null;
  const detrazioni = isDeduct ? -amtEur : null;
  const importoFinale = (aggiunte !== null || detrazioni !== null)
    ? round2((aggiunte ?? 0) + (detrazioni ?? 0))
    : null;

  return {
    kind: "adjustment",
    nome: receiptName,
    dataIso: dateParts.dataIso,
    dataIt: dateParts.dataIt,
    dataSerial: dateParts.dataSerial,
    negozio: storeName,
    nomeArticolo: String(adj?.label || "").trim(),
    marca: "",
    reparto: "",
    imballo: "",
    um: "",
    contenutoNetto: null,
    pzConf: null,
    puListino: null,
    puScontato: null,
    quantita: null,
    importoListino: null,
    importoScontato: null,
    aggiunte,
    detrazioni,
    importoFinale
  };
}

function buildExportRows({ mode, receipts, matchedItems, pMap, cMap, sMap, routes }) {
  const rows = [];
  if (mode === "items") {
    // Ordine cronologico crescente per data scontrino, preservando l'ordine articoli interno
    const sortedEntries = (matchedItems || [])
      .map((entry, idx) => ({ entry, idx }))
      .sort((a, b) => compareReceiptsAsc(a.entry.receipt, b.entry.receipt) || (a.idx - b.idx))
      .map((x) => x.entry);
    for (const entry of sortedEntries) {
      if (entry.kind === "adjustment" && entry.adjustment) {
        rows.push(buildAdjustmentRow(entry.receipt, entry.rs, entry.adjustment));
      } else {
        rows.push(buildItemRow(entry.receipt, entry.rs, entry.item));
      }
    }
    return rows;
  }

  // Ordine cronologico crescente degli scontrini (2h)
  const orderedReceipts = [...(receipts || [])].sort(compareReceiptsAsc);
  for (const r of orderedReceipts) {
    const rs = resolveReceiptStore(r, sMap);
    const resolvedItems = sortResolvedReceiptItems(
      (r.items || []).map((it) => resolveReceiptItem(it, pMap, cMap)),
      r.storeId,
      sMap,
      routes
    );
    for (const it of resolvedItems) {
      rows.push(buildItemRow(r, rs, it));
    }
    const adjs = Array.isArray(r.adjustments) ? r.adjustments : [];
    for (const adj of adjs) {
      rows.push(buildAdjustmentRow(r, rs, adj));
    }
  }
  return rows;
}

function buildArchiveJsonText(rows) {
  const flatRecords = rows.map((row) => ({
    "Nome": row.nome || null,
    "Data": row.dataIso || null,
    "Negozio": row.negozio || null,
    "Nome Articolo": row.nomeArticolo || null,
    "Marca": row.marca || null,
    "Reparto": row.reparto || null,
    "Imballo": row.imballo || null,
    "U.M.": row.um || null,
    "Contenuto netto": row.contenutoNetto,
    "Pz./Conf.": row.pzConf,
    "P.U. Listino": row.puListino,
    "P.U. Scontato": row.puScontato,
    "Quantit\u00E0": row.quantita,
    "Importo Listino": row.importoListino,
    "Importo Scontato": row.importoScontato,
    "Aggiunte": row.aggiunte,
    "Detrazioni": row.detrazioni,
    "Importo Finale": row.importoFinale
  }));
  return JSON.stringify(flatRecords, null, 2);
}

function csvEscField(val) {
  const str = String(val ?? "");
  if (/[;"\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

function fmtCsvNumberIt(val, fixedDecimals = null) {
  if (val === null || val === undefined || !Number.isFinite(val)) return "";
  const clean = Object.is(val, -0) || val === 0 ? 0 : val;
  if (fixedDecimals !== null) {
    return clean.toFixed(fixedDecimals).replace(".", ",");
  }
  const rounded = Math.round(clean * 1000) / 1000;
  return String(Object.is(rounded, -0) ? 0 : rounded).replace(".", ",");
}

function buildArchiveCsvText(rows) {
  const lines = [EXCEL_HEADERS.map(csvEscField).join(";")];
  for (const row of rows) {
    const fields = [
      row.nome,
      row.dataIt,
      row.negozio,
      row.nomeArticolo,
      row.marca,
      row.reparto,
      row.imballo,
      row.um,
      fmtCsvNumberIt(row.contenutoNetto),
      fmtCsvNumberIt(row.pzConf, 0),
      fmtCsvNumberIt(row.puListino, 2),
      fmtCsvNumberIt(row.puScontato, 2),
      fmtCsvNumberIt(row.quantita),
      fmtCsvNumberIt(row.importoListino, 2),
      fmtCsvNumberIt(row.importoScontato, 2),
      fmtCsvNumberIt(row.aggiunte, 2),
      fmtCsvNumberIt(row.detrazioni, 2),
      fmtCsvNumberIt(row.importoFinale, 2)
    ];
    lines.push(fields.map(csvEscField).join(";"));
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

function buildArchiveXlsxBytes(rows) {
  // Shared Strings table
  const sstMap = new Map();
  const sstList = [];
  let sstTotalCount = 0;
  const sIdx = (text) => {
    const val = String(text ?? "");
    sstTotalCount++;
    if (sstMap.has(val)) return sstMap.get(val);
    const id = sstList.length;
    sstMap.set(val, id);
    sstList.push(val);
    return id;
  };

  // Pre-registra intestazioni e "Totale"
  const headerIds = EXCEL_HEADERS.map((h) => sIdx(h));
  const totaleStrId = sIdx("Totale");

  // Calcola totali per la riga totale + larghezze AutoFit per le colonne non fisse a 12
  const colMaxChars = EXCEL_HEADERS.map((h) => {
    const longestWord = Math.max(...h.split(/\s+/).map((w) => w.length));
    const halfLine = Math.ceil(h.length / 2);
    return Math.max(longestWord, halfLine) + 3.5;
  });

  const trackWidth = (colIdx, len) => {
    if (len > colMaxChars[colIdx]) colMaxChars[colIdx] = len;
  };

  let sumImportoListino = 0;
  let sumAggiunte = 0;
  let sumDetrazioni = 0;
  let sumImportoFinale = 0;

  for (const row of rows) {
    trackWidth(0, row.nome.length);
    trackWidth(2, row.negozio.length);
    trackWidth(3, row.nomeArticolo.length);
    trackWidth(4, row.marca.length);
    trackWidth(5, row.reparto.length);

    if (row.importoListino !== null) sumImportoListino = round2(sumImportoListino + row.importoListino);
    if (row.aggiunte !== null) sumAggiunte = round2(sumAggiunte + row.aggiunte);
    if (row.detrazioni !== null) sumDetrazioni = round2(sumDetrazioni + row.detrazioni);
    if (row.importoFinale !== null) sumImportoFinale = round2(sumImportoFinale + row.importoFinale);
  }

  // Colonne fisse a 12 (2c e 2d); tutte le altre AutoFit (min 12 per contenere intestazione + freccia filtro)
  const colWidths = colMaxChars.map((ch, idx) => (
    FIXED_12_COL_INDICES.has(idx)
      ? EXCEL_FIXED_WIDTH_12
      : Math.max(EXCEL_FIXED_WIDTH_12, Math.min(54, Math.ceil(ch + 2.5) + 0.7109375))
  ));

  const dataEndRow = 1 + rows.length;
  const totalRowNum = dataEndRow + 1;
  const lastCol = colLetter(EXCEL_HEADERS.length - 1); // R

  const strCell = (ref, styleId, text) => {
    const val = String(text ?? "");
    if (!val) return `<c r="${ref}" s="${styleId}"/>`;
    return `<c r="${ref}" s="${styleId}" t="s"><v>${sIdx(val)}</v></c>`;
  };
  const numCell = (ref, styleId, val) => {
    if (val === null || val === undefined || !Number.isFinite(val)) {
      return `<c r="${ref}" s="${styleId}"/>`;
    }
    return `<c r="${ref}" s="${styleId}"><v>${val}</v></c>`;
  };
  const formulaCell = (ref, styleId, formula, cachedNum) => {
    if (cachedNum === null || cachedNum === undefined || !Number.isFinite(cachedNum)) {
      return `<c r="${ref}" s="${styleId}" t="str"><f>${xmlEsc(formula)}</f><v></v></c>`;
    }
    return `<c r="${ref}" s="${styleId}"><f>${xmlEsc(formula)}</f><v>${cachedNum}</v></c>`;
  };

  // Costruzione righe XML del foglio
  const sheetRowsXml = [];

  // Riga 1: intestazione doppia (ht=30), testo a capo, centrato orizzontalmente e allineato in alto (s=1)
  const headerCellsXml = headerIds
    .map((id, i) => `<c r="${colLetter(i)}1" s="1" t="s"><v>${id}</v></c>`)
    .join("");
  sheetRowsXml.push(`<row r="1" ht="30" customHeight="1">${headerCellsXml}</row>`);

  // Righe dati singole (ht=15)
  rows.forEach((row, idx) => {
    const r = idx + 2;
    const isItem = row.kind === "item";
    const cells = [
      strCell(`A${r}`, 2, row.nome),
      numCell(`B${r}`, 3, row.dataSerial),
      strCell(`C${r}`, 2, row.negozio),
      strCell(`D${r}`, 2, row.nomeArticolo),
      strCell(`E${r}`, 2, row.marca),
      strCell(`F${r}`, 2, row.reparto),
      strCell(`G${r}`, 2, row.imballo),
      strCell(`H${r}`, 2, row.um),
      numCell(`I${r}`, groupedNumberStyleId(row.contenutoNetto), row.contenutoNetto),
      numCell(`J${r}`, 5, row.pzConf),
      numCell(`K${r}`, 6, row.puListino),
      numCell(`L${r}`, 6, row.puScontato),
      numCell(`M${r}`, groupedNumberStyleId(row.quantita), row.quantita),
      isItem
        ? formulaCell(`N${r}`, 6, `IF(OR(K${r}="",M${r}=""),"",ROUND(K${r}*M${r},2))`, row.importoListino)
        : `<c r="N${r}" s="6"/>`,
      isItem
        ? formulaCell(`O${r}`, 6, `IF(OR(L${r}="",M${r}=""),"",ROUND(L${r}*M${r},2))`, row.importoScontato)
        : `<c r="O${r}" s="6"/>`,
      numCell(`P${r}`, 6, row.aggiunte),
      isItem
        ? formulaCell(`Q${r}`, 6, `IF(OR(O${r}="",N${r}=""),"",IF(O${r}<=N${r},ROUND(O${r}-N${r},2),""))`, row.detrazioni)
        : numCell(`Q${r}`, 6, row.detrazioni),
      formulaCell(`R${r}`, 6, `IF(COUNT(N${r},P${r},Q${r})=0,"",ROUND(SUM(N${r},P${r},Q${r}),2))`, row.importoFinale)
    ];
    sheetRowsXml.push(`<row r="${r}" ht="15" customHeight="1">${cells.join("")}</row>`);
  });

  // Riga Totale della tabella (singola, ht=15) con SUBTOTAL(109, ...) dinamici (senza subtotale su Importo Scontato)
  const totalCells = [
    `<c r="A${totalRowNum}" s="7" t="s"><v>${totaleStrId}</v></c>`
  ];
  for (let c = 1; c < 13; c++) {
    totalCells.push(`<c r="${colLetter(c)}${totalRowNum}" s="9"/>`);
  }
  totalCells.push(
    `<c r="N${totalRowNum}" s="8"><f>SUBTOTAL(109,${TABLE_NAME}[Importo Listino])</f><v>${sumImportoListino}</v></c>`,
    `<c r="O${totalRowNum}" s="9"/>`,
    `<c r="P${totalRowNum}" s="8"><f>SUBTOTAL(109,${TABLE_NAME}[Aggiunte])</f><v>${sumAggiunte}</v></c>`,
    `<c r="Q${totalRowNum}" s="8"><f>SUBTOTAL(109,${TABLE_NAME}[Detrazioni])</f><v>${sumDetrazioni}</v></c>`,
    `<c r="R${totalRowNum}" s="8"><f>SUBTOTAL(109,${TABLE_NAME}[Importo Finale])</f><v>${sumImportoFinale}</v></c>`
  );
  sheetRowsXml.push(`<row r="${totalRowNum}" ht="15" customHeight="1">${totalCells.join("")}</row>`);

  const colsXml = colWidths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join("");

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <dimension ref="A1:${lastCol}${totalRowNum}"/>
  <sheetViews>
    <sheetView tabSelected="1" workbookViewId="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
      <selection pane="bottomLeft" activeCell="A2" sqref="A2"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="15"/>
  <cols>${colsXml}</cols>
  <sheetData>${sheetRowsXml.join("")}</sheetData>
  <tableParts count="1">
    <tablePart r:id="rId1"/>
  </tableParts>
</worksheet>`;

  const sheetRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="../tables/table1.xml"/>
</Relationships>`;

  const tableColsXml = EXCEL_HEADERS.map((name, i) => {
    const id = i + 1;
    let extra = "";
    if (id === 1) extra = ' totalsRowLabel="Totale"';
    else if (id === 14 || id === 16 || id === 17 || id === 18) extra = ' totalsRowFunction="sum"';
    return `<tableColumn id="${id}" name="${xmlEsc(name)}"${extra}/>`;
  }).join("");

  const tableXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="1" name="${TABLE_NAME}" displayName="${TABLE_NAME}" ref="A1:${lastCol}${totalRowNum}" headerRowCount="1" totalsRowCount="1">
  <autoFilter ref="A1:${lastCol}${dataEndRow}"/>
  <tableColumns count="${EXCEL_HEADERS.length}">${tableColsXml}</tableColumns>
  <tableStyleInfo name="TableStyleMedium9" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/>
</table>`;

  // Formati:
  // built-in 3: #,##0 | built-in 4: #,##0.00 | built-in 49: @ (Testo)
  // 164: dd/mm/yyyy
  // 165: Contabilità € (positivo, negativo con "-", zero come "€ 0,00" per Offerta gratuita)
  // 166: #,##0.0 (1 decimale con separatore migliaia)
  // 167: #,##0.000 (3 decimali con separatore migliaia)
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="4">
    <numFmt numFmtId="164" formatCode="dd/mm/yyyy"/>
    <numFmt numFmtId="165" formatCode="_-&quot;\u20AC&quot;* #,##0.00_-;\\-&quot;\u20AC&quot;* #,##0.00_-;_-&quot;\u20AC&quot;* 0.00_-;_-@_-"/>
    <numFmt numFmtId="166" formatCode="#,##0.0"/>
    <numFmt numFmtId="167" formatCode="#,##0.000"/>
  </numFmts>
  <fonts count="3">
    <font><sz val="11"/><color rgb="FF1E293B"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="11"/><color rgb="FF174372"/><name val="Calibri"/><family val="2"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF174372"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEAF2FA"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left/><right/>
      <top style="thin"><color rgb="FF174372"/></top>
      <bottom style="double"><color rgb="FF174372"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="13">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="top" wrapText="1"/></xf>
    <xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="49" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="165" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`;

  const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sstTotalCount}" uniqueCount="${sstList.length}">${
  sstList.map((s) => `<si><t xml:space="preserve">${xmlEsc(s)}</t></si>`).join("")
}</sst>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <bookViews>
    <workbookView xWindow="0" yWindow="0" windowWidth="28800" windowHeight="15000" activeTab="0"/>
  </bookViews>
  <sheets>
    <sheet name="${xmlEsc(SHEET_NAME)}" sheetId="1" r:id="rId1"/>
  </sheets>
  <calcPr calcId="191029" fullCalcOnLoad="1"/>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
  <Override PartName="/xl/tables/table1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;

  const isoNow = now();
  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${xmlEsc(`${APP_NAME} - Archivio Spese`)}</dc:title>
  <dc:creator>${xmlEsc(`${APP_NAME} v. ${APP_VERSION}`)}</dc:creator>
  <dcterms:created xsi:type="dcterms:W3CDTF">${isoNow}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${isoNow}</dcterms:modified>
</cp:coreProperties>`;

  const appXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
  <Application>${xmlEsc(`${APP_NAME} v. ${APP_VERSION}`)}</Application>
</Properties>`;

  return zipSync({
    "[Content_Types].xml": strToU8(contentTypesXml),
    "_rels/.rels": strToU8(rootRelsXml),
    "docProps/core.xml": strToU8(coreXml),
    "docProps/app.xml": strToU8(appXml),
    "xl/workbook.xml": strToU8(workbookXml),
    "xl/_rels/workbook.xml.rels": strToU8(workbookRelsXml),
    "xl/styles.xml": strToU8(stylesXml),
    "xl/sharedStrings.xml": strToU8(sharedStringsXml),
    "xl/worksheets/sheet1.xml": strToU8(sheetXml),
    "xl/worksheets/_rels/sheet1.xml.rels": strToU8(sheetRelsXml),
    "xl/tables/table1.xml": strToU8(tableXml)
  }, { level: 6 });
}

function uint8ToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode.apply(null, slice);
  }
  return btoa(binary);
}

async function saveExportedFile({ fileName, mimeType, description, extension, textContent = null, binaryBytes = null }) {
  const isBinary = binaryBytes instanceof Uint8Array;
  const isNative = Capacitor.isNativePlatform();

  if (isNative) {
    try {
      const writeOpts = (path, directory) => isBinary
        ? { path, data: uint8ToBase64(binaryBytes), directory }
        : { path, data: textContent || "", directory, encoding: Encoding.UTF8 };

      if (Capacitor.isPluginAvailable("BackupSaver")) {
        const tempCachePath = `__pending_archive_export.${extension}`;
        await Filesystem.writeFile(writeOpts(tempCachePath, Directory.Cache));
        try {
          const res = await BackupSaver.saveFile({
            fileName,
            mimeType,
            sourcePath: tempCachePath
          });
          if (res?.cancelled) return false;
          if (res?.saved) {
            showToast("Esportazione eseguita");
            return true;
          }
          return false;
        } finally {
          Filesystem.deleteFile({ path: tempCachePath, directory: Directory.Cache }).catch(() => {});
        }
      }

      const saved = await Filesystem.writeFile(writeOpts(fileName, Directory.Cache));
      const fileUri = saved?.uri || (await Filesystem.getUri({ path: fileName, directory: Directory.Cache })).uri;
      try {
        await Share.share({
          title: fileName,
          files: [fileUri],
          dialogTitle: "Esporta archivio"
        });
        showToast("Esportazione eseguita");
        return true;
      } catch (shareErr) {
        const msg = String(shareErr?.message || "").toLowerCase();
        if (msg.includes("cancel")) return false;
      }

      await Filesystem.writeFile({ ...writeOpts(fileName, Directory.Documents), recursive: true });
      showToast("File salvato in Documenti");
      return true;
    } catch (e) {
      showToast("Impossibile esportare il file: " + (e?.message || "errore sconosciuto"));
      return false;
    }
  }

  const blob = isBinary
    ? new Blob([binaryBytes], { type: mimeType })
    : new Blob([textContent || ""], { type: mimeType });

  if (typeof window.showSaveFilePicker === "function") {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: fileName,
        types: [{ description, accept: { [mimeType]: [`.${extension}`] } }]
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      showToast("Esportazione eseguita");
      return true;
    } catch (e) {
      if (e?.name === "AbortError") return false;
    }
  }

  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 6e4);
    showToast("Esportazione eseguita");
    return true;
  } catch (e) {
    showToast("Impossibile scaricare il file: " + (e?.message || "errore sconosciuto"));
    return false;
  }
}

export async function exportFilteredArchive({ format = "xlsx", mode = "receipts", receipts = [], matchedItems = [], pMap = {}, cMap = {}, sMap = {}, routes = [], filterMeta = {} }) {
  const rows = buildExportRows({ mode, receipts, matchedItems, pMap, cMap, sMap, routes });
  if (!rows.length) {
    showToast("Nessun dato da esportare.");
    return false;
  }

  if (format === "json") {
    return await saveExportedFile({
      fileName: buildSuggestedFilename("json", { ...filterMeta, mode }),
      mimeType: JSON_MIME,
      description: "Archivio SpesaSuMisura (JSON)",
      extension: "json",
      textContent: buildArchiveJsonText(rows)
    });
  }

  if (format === "csv") {
    return await saveExportedFile({
      fileName: buildSuggestedFilename("csv", { ...filterMeta, mode }),
      mimeType: CSV_MIME,
      description: "Archivio SpesaSuMisura (CSV)",
      extension: "csv",
      textContent: buildArchiveCsvText(rows)
    });
  }

  const xlsxBytes = buildArchiveXlsxBytes(rows);
  return await saveExportedFile({
    fileName: buildSuggestedFilename("xlsx", { ...filterMeta, mode }),
    mimeType: XLSX_MIME,
    description: "Archivio SpesaSuMisura (Excel)",
    extension: "xlsx",
    binaryBytes: xlsxBytes
  });
}
