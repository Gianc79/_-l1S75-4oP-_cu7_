// Cruscotto Statistiche v. 2.00 — Andamento, Ripartizione Negozi/Reparti e Storico Prezzi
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
  forceUppercaseInput,
  modal,
  releaseModalKeyboard,
  updateHeader
} from "./ui.js";
import {
  computeReceiptTotals,
  fmtIsoDate,
  fmtShortIsoDate,
  openDateFilterSheet,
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
  "#4f46e5",
  "#b45309",
  "#0369a1"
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

function mondayOfIso(iso) {
  const p = parseIsoParts(iso);
  if (!p) return "";
  const dt = new Date(p.y, p.m - 1, p.d);
  const dow = (dt.getDay() + 6) % 7; // 0=Lun .. 6=Dom
  dt.setDate(dt.getDate() - dow);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

function enumerateWeeks(startMondayIso, endMondayIso) {
  if (!parseIsoParts(startMondayIso) || !parseIsoParts(endMondayIso)) return [];
  const out = [];
  let cur = startMondayIso;
  let guard = 0;
  while (cur <= endMondayIso && guard < 260) {
    out.push(cur);
    cur = shiftIsoDays(cur, 7);
    guard++;
  }
  return out;
}

function fmtWeekRangeShort(mondayIso) {
  const sundayIso = shiftIsoDays(mondayIso, 6);
  return `${mondayIso.slice(8, 10)}/${mondayIso.slice(5, 7)} \u2013 ${sundayIso.slice(8, 10)}/${sundayIso.slice(5, 7)}`;
}

function fmtWeekYearLabel(mondayIso) {
  const sundayIso = shiftIsoDays(mondayIso, 6);
  const y1 = mondayIso.slice(0, 4);
  const y2 = sundayIso.slice(0, 4);
  return y1 === y2 ? y1 : `${y1}/${y2.slice(-2)}`;
}

function fmtWeekFullTitle(mondayIso) {
  const sundayIso = shiftIsoDays(mondayIso, 6);
  return `${fmtShortIsoDate(mondayIso)} \u2013 ${fmtShortIsoDate(sundayIso)}`;
}

function fmtPct(val, decimals = 1) {
  if (!Number.isFinite(val)) return "0%";
  const rounded = Math.round(val * Math.pow(10, decimals)) / Math.pow(10, decimals);
  return `${rounded.toLocaleString("it-IT", { minimumFractionDigits: decimals > 0 && rounded % 1 !== 0 ? decimals : 0, maximumFractionDigits: decimals })}%`;
}

function fmtPctFixed(val, decimals = 1) {
  const safe = Number.isFinite(val) ? val : 0;
  return `${safe.toLocaleString("it-IT", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}%`;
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

function niceMinorStep(rawStepMinor) {
  const rawEur = Math.max(0.01, (rawStepMinor || 1) / 100);
  const pow10 = Math.pow(10, Math.floor(Math.log10(rawEur)));
  const mults = [1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.8, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 9, 10];
  for (const m of mults) {
    const cand = m * pow10;
    if (cand + 1e-9 >= rawEur) return Math.max(1, Math.round(cand * 100));
  }
  return Math.max(1, Math.round(10 * pow10 * 100));
}

function computeBarChartYScale(peak, avgMinor, plotH, padT) {
  const MIN_GAP = 18;
  const baseYMax = Math.max(100, Math.ceil((peak * 1.12) / 100) * 100);
  const yForWith = (minor, yMax) => padT + plotH - (Math.max(0, minor) / yMax) * plotH;

  if (!avgMinor || avgMinor <= 0) {
    const step = niceMinorStep(baseYMax / 2);
    const yMax = step * 2;
    const ticks = [0, 1, 2].map((i) => ({ val: step * i, y: yForWith(step * i, yMax), hideLabel: false }));
    return { yMax, ticks };
  }

  const validCandidates = [];
  const mults = [1.0, 1.06, 1.12, 1.18, 1.25, 1.32, 1.4, 1.5];
  const minSafeTop = avgMinor / 0.84;

  for (const steps of [2, 3]) {
    for (const mult of mults) {
      const targetMax = Math.max(baseYMax * mult, minSafeTop);
      const step = niceMinorStep(targetMax / steps);
      const yMax = step * steps;
      const avgY = yForWith(avgMinor, yMax);
      const ticks = Array.from({ length: steps + 1 }, (_, i) => {
        const val = step * i;
        return { val, y: yForWith(val, yMax), hideLabel: false };
      });
      const minDist = ticks.reduce((mn, t) => Math.min(mn, Math.abs(t.y - avgY)), Infinity);
      if (minDist >= MIN_GAP) {
        validCandidates.push({ yMax, steps, ticks, minDist });
      }
    }
  }

  if (validCandidates.length) {
    validCandidates.sort((a, b) => a.yMax - b.yMax || a.steps - b.steps || b.minDist - a.minDist);
    return { yMax: validCandidates[0].yMax, ticks: validCandidates[0].ticks };
  }

  // Fallback per outlier estremi (es. media molto vicina a 0): nasconde la sola etichetta collidente
  const step = niceMinorStep(Math.max(baseYMax, minSafeTop) / 2);
  const yMax = step * 2;
  const avgY = yForWith(avgMinor, yMax);
  const ticks = [0, 1, 2].map((i) => {
    const val = step * i;
    const y = yForWith(val, yMax);
    return { val, y, hideLabel: Math.abs(y - avgY) < MIN_GAP };
  });
  return { yMax, ticks };
}

function computePriceChartYScale(minP, maxP, avgMinor, plotH, padT) {
  const MIN_GAP = 18;
  const spread = maxP - minP;
  const padVal = spread > 0 ? Math.max(10, Math.round(spread * 0.22)) : Math.max(20, Math.round(maxP * 0.2) || 50);
  const baseMin = Math.max(0, minP - padVal);
  const baseMax = maxP + padVal;
  const baseRange = Math.max(10, baseMax - baseMin);
  const snap = spread > 0 && spread < 15 ? 1 : 5;

  const yForWith = (minor, yMin, yMax) => padT + plotH - ((minor - yMin) / Math.max(1, yMax - yMin)) * plotH;

  if (!avgMinor || avgMinor <= 0) {
    const yMin = Math.max(0, Math.floor(baseMin / snap) * snap);
    const step = Math.max(snap, Math.ceil((baseMax - yMin) / (2 * snap)) * snap);
    const yMax = yMin + step * 2;
    const ticks = [0, 1, 2].map((i) => {
      const val = yMin + step * i;
      return { val, y: yForWith(val, yMin, yMax), hideLabel: false };
    });
    return { yMin, yMax, ticks };
  }

  const expansions = [
    [0, 0],
    [0, 0.14],
    [0.14, 0],
    [0.1, 0.1],
    [0, 0.28],
    [0.28, 0],
    [0.2, 0.2],
    [0, 0.45],
    [0.45, 0]
  ];
  const validCandidates = [];
  let bestFallback = null;

  for (const steps of [2, 3]) {
    for (const [eBot, eTop] of expansions) {
      const rawMin = Math.max(0, baseMin - Math.round(baseRange * eBot));
      const rawMax = baseMax + Math.round(baseRange * eTop);
      const yMin = Math.max(0, Math.floor(rawMin / snap) * snap);
      const step = Math.max(snap, Math.ceil((rawMax - yMin) / (steps * snap)) * snap);
      const yMax = yMin + step * steps;
      const avgY = yForWith(avgMinor, yMin, yMax);
      const ticks = Array.from({ length: steps + 1 }, (_, i) => {
        const val = yMin + step * i;
        return { val, y: yForWith(val, yMin, yMax), hideLabel: false };
      });
      const minDist = ticks.reduce((mn, t) => Math.min(mn, Math.abs(t.y - avgY)), Infinity);
      const cand = { yMin, yMax, range: yMax - yMin, steps, ticks, minDist, avgY };
      if (minDist >= MIN_GAP) {
        validCandidates.push(cand);
      }
      if (!bestFallback || cand.minDist > bestFallback.minDist) {
        bestFallback = cand;
      }
    }
  }

  if (validCandidates.length) {
    validCandidates.sort((a, b) => a.range - b.range || a.steps - b.steps || b.minDist - a.minDist);
    return { yMin: validCandidates[0].yMin, yMax: validCandidates[0].yMax, ticks: validCandidates[0].ticks };
  }

  const fb = bestFallback;
  const ticks = fb.ticks.map((t) => ({ ...t, hideLabel: Math.abs(t.y - fb.avgY) < MIN_GAP }));
  return { yMin: fb.yMin, yMax: fb.yMax, ticks };
}

function buildAvgAxisBadgeSvg(avgY, label, padL) {
  if (avgY === null || !label) return "";
  const pillW = Math.min(padL - 3, Math.max(32, Math.ceil(label.length * 5.8 + 10)));
  const pillX = Math.max(1, padL - 2 - pillW);
  return `
    <rect x="${pillX.toFixed(1)}" y="${(avgY - 7.5).toFixed(1)}" width="${pillW.toFixed(1)}" height="15" rx="4" class="stats-svg-avg-pill"/>
    <text x="${(pillX + pillW / 2).toFixed(1)}" y="${(avgY + 3.2).toFixed(1)}" text-anchor="middle" class="stats-svg-avg-lbl tnum">${esc(label)}</text>
  `;
}

function buildPeriodBarChartSvg(series, avgMinor, selectedKey, periodMode = "monthly") {
  const count = series.length;
  const isWeekly = periodMode === "weekly";
  const isFit = count <= 6;
  const plotPadL = 4;
  const padR = 12;
  const padT = 22;
  const padB = 34;
  const baseInnerW = 244;
  const slotW = isFit ? (baseInnerW / Math.max(1, count)) : 44;
  const innerW = isFit ? baseInnerW : (count * slotW);
  const plotSvgW = plotPadL + innerW + padR;
  const svgH = 196;
  const plotH = svgH - padT - padB;

  const maxData = series.reduce((mx, m) => Math.max(mx, m.spentMinor), 0);
  const peak = Math.max(maxData, avgMinor || 0, 100);
  const { yMax, ticks: yTicks } = computeBarChartYScale(peak, avgMinor, plotH, padT);

  const yFor = (minor) => padT + plotH - (Math.max(0, minor) / yMax) * plotH;
  const avgY = avgMinor > 0 ? yFor(avgMinor) : null;
  const avgLbl = avgY !== null ? fmtCompactEuro(avgMinor) : "";

  const tickLabels = yTicks.map((t) => fmtCompactEuro(t.val));
  const maxLblLen = Math.max(
    avgLbl.length,
    ...tickLabels.map((l) => l.length)
  );
  const padL = Math.max(48, Math.min(64, Math.ceil(maxLblLen * 6.2 + 12)));

  const yAxisLabelsHtml = yTicks
    .map((t, idx) => (t.hideLabel ? "" : `
      <text x="${padL - 6}" y="${(t.y + 3.5).toFixed(1)}" text-anchor="end" class="stats-svg-axis tnum">${esc(tickLabels[idx])}</text>
    `))
    .join("") + buildAvgAxisBadgeSvg(avgY, avgLbl, padL);

  const gridLinesHtml = yTicks.map((t) => `
    <line x1="-2000" y1="${t.y.toFixed(1)}" x2="${plotSvgW + 2000}" y2="${t.y.toFixed(1)}" class="stats-svg-grid"/>
  `).join("");

  const avgLineHtml = avgY !== null ? `
    <line x1="-2000" y1="${avgY.toFixed(1)}" x2="${plotSvgW + 2000}" y2="${avgY.toFixed(1)}" class="stats-svg-avg-line"/>
    <rect x="${plotSvgW - padR - 42}" y="${(avgY - 15).toFixed(1)}" width="42" height="14" rx="4" class="stats-svg-avg-pill"/>
    <text x="${plotSvgW - padR - 21}" y="${(avgY - 5).toFixed(1)}" text-anchor="middle" class="stats-svg-avg-lbl">Media</text>
  ` : "";

  const barW = Math.min(28, Math.max(18, Math.round(slotW * 0.54)));
  const barsHtml = series.map((m, idx) => {
    const cx = plotPadL + idx * slotW + slotW / 2;
    const x = cx - barW / 2;
    const rawH = (m.spentMinor / yMax) * plotH;
    const h = m.spentMinor > 0 ? Math.max(4, rawH) : 2;
    const y = padT + plotH - h;
    const isSel = m.key === selectedKey;
    const isZero = m.spentMinor === 0;
    const shortLbl = isWeekly
      ? `${m.key.slice(8, 10)}/${m.key.slice(5, 7)}`
      : (IT_MONTHS_SHORT[Number(m.key.slice(5, 7)) - 1] || m.key.slice(5, 7));
    const yr = m.key.slice(2, 4);
    const showYear = isWeekly
      ? (idx === 0 || (idx > 0 && series[idx - 1].key.slice(0, 4) !== m.key.slice(0, 4)) || idx === count - 1)
      : (idx === 0 || m.key.slice(5, 7) === "01" || idx === count - 1);
    const ariaLbl = isWeekly ? fmtWeekFullTitle(m.key) : fmtYmLabel(m.key, true);
    const valLbl = m.spentMinor > 0 ? fmtCompactEuro(m.spentMinor) : "";
    return `
      <g class="stats-bar-group${isSel ? " is-selected" : ""}${isZero ? " is-zero" : ""}" data-select-period="${esc(m.key)}" role="button" tabindex="0" aria-label="${esc(ariaLbl)}: ${esc(money(m.spentMinor))}">
        <rect x="${(cx - slotW / 2).toFixed(1)}" y="${padT}" width="${slotW.toFixed(1)}" height="${plotH + padB}" fill="transparent"/>
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW}" height="${h.toFixed(1)}" rx="5" class="stats-svg-bar"/>
        ${valLbl ? `<text x="${cx.toFixed(1)}" y="${Math.max(12, y - 5).toFixed(1)}" text-anchor="middle" class="stats-svg-bar-val tnum">${esc(valLbl)}</text>` : ""}
        <text x="${cx.toFixed(1)}" y="${(padT + plotH + 15).toFixed(1)}" text-anchor="middle" class="stats-svg-xlabel${isWeekly ? " tnum" : ""}">${esc(shortLbl)}</text>
        ${showYear ? `<text x="${cx.toFixed(1)}" y="${(padT + plotH + 27).toFixed(1)}" text-anchor="middle" class="stats-svg-xyear tnum">'${esc(yr)}</text>` : ""}
      </g>
    `;
  }).join("");

  return `
    <div class="stats-chart-frame">
      <svg class="stats-chart-yaxis" width="${padL}" height="${svgH}" viewBox="0 0 ${padL} ${svgH}" aria-hidden="true">
        ${yAxisLabelsHtml}
      </svg>
      <div class="stats-chart-scroll" id="statsMonthlyChartScroll">
        <svg class="stats-chart-plot-svg${isFit ? " is-fit" : ""}" width="${plotSvgW}" height="${svgH}" viewBox="0 0 ${plotSvgW} ${svgH}" style="width:max(100%, ${plotSvgW}px);height:${svgH}px" role="img" aria-label="${isWeekly ? "Grafico consuntivo settimanale" : "Grafico consuntivo mensile"}">
          ${gridLinesHtml}
          ${barsHtml}
          ${avgLineHtml}
        </svg>
      </div>
    </div>
  `;
}

function buildPriceLineChartSvg(pricedAsc, avgMinor, unit, selectedIdx) {
  const count = pricedAsc.length;
  const plotPadL = 16;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const slotW = count <= 1 ? 180 : (count <= 5 ? 62 : 52);
  const innerW = Math.max(220, (Math.max(1, count - 1)) * slotW);
  const plotSvgW = plotPadL + innerW + padR;
  const svgH = 186;
  const plotH = svgH - padT - padB;

  let minP = Infinity;
  let maxP = -Infinity;
  for (const e of pricedAsc) {
    if (e.effectiveUnitPriceMinor < minP) minP = e.effectiveUnitPriceMinor;
    if (e.effectiveUnitPriceMinor > maxP) maxP = e.effectiveUnitPriceMinor;
  }
  if (!Number.isFinite(minP)) { minP = 0; maxP = 100; }

  const showAvg = avgMinor > 0 && count > 0;
  const { yMin, yMax, ticks: yTicks } = computePriceChartYScale(minP, maxP, showAvg ? avgMinor : 0, plotH, padT);
  const yRange = Math.max(1, yMax - yMin);

  const xFor = (idx) => (count === 1 ? plotPadL + innerW / 2 : plotPadL + (idx / (count - 1)) * innerW);
  const yFor = (minor) => padT + plotH - ((minor - yMin) / yRange) * plotH;

  const fmtPriceAxis = (minor) => `${((minor || 0) / 100).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
  const avgY = showAvg ? yFor(avgMinor) : null;
  const avgLbl = avgY !== null ? fmtPriceAxis(avgMinor) : "";
  const tickLabels = yTicks.map((t) => fmtPriceAxis(t.val));
  const maxLblLen = Math.max(
    avgLbl.length,
    ...tickLabels.map((l) => l.length)
  );
  const padL = Math.max(52, Math.min(68, Math.ceil(maxLblLen * 6.2 + 12)));

  const yAxisLabelsHtml = yTicks
    .map((t, idx) => (t.hideLabel ? "" : `
      <text x="${padL - 6}" y="${(t.y + 3.5).toFixed(1)}" text-anchor="end" class="stats-svg-axis tnum">${esc(tickLabels[idx])}</text>
    `))
    .join("") + buildAvgAxisBadgeSvg(avgY, avgLbl, padL);

  const gridLinesHtml = yTicks.map((t) => `
    <line x1="-2000" y1="${t.y.toFixed(1)}" x2="${plotSvgW + 2000}" y2="${t.y.toFixed(1)}" class="stats-svg-grid"/>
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

  const avgHtml = avgY !== null ? `
    <line x1="-2000" y1="${avgY.toFixed(1)}" x2="${plotSvgW + 2000}" y2="${avgY.toFixed(1)}" class="stats-svg-avg-line"/>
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
    <div class="stats-chart-frame">
      <svg class="stats-chart-yaxis" width="${padL}" height="${svgH}" viewBox="0 0 ${padL} ${svgH}" aria-hidden="true">
        ${yAxisLabelsHtml}
      </svg>
      <div class="stats-chart-scroll" id="statsPriceChartScroll">
        <svg class="stats-chart-plot-svg" width="${plotSvgW}" height="${svgH}" viewBox="0 0 ${plotSvgW} ${svgH}" style="width:max(100%, ${plotSvgW}px);height:${svgH}px" role="img" aria-label="Grafico andamento prezzi articolo">
          <defs>
            <linearGradient id="statsPriceAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#174f86" stop-opacity="0.16"/>
              <stop offset="100%" stop-color="#174f86" stop-opacity="0.01"/>
            </linearGradient>
          </defs>
          ${gridLinesHtml}
          ${avgHtml}
          ${areaPath ? `<path d="${areaPath}" fill="url(#statsPriceAreaGrad)"/>` : ""}
          ${linePath ? `<path d="${linePath}" fill="none" stroke="#174f86" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
          ${dotsHtml}
        </svg>
      </div>
    </div>
  `;
}

export async function renderStats() {
  updateHeader();
  $("#appMain").innerHTML = `<div class="hub-page" id="statsPageHost"></div>`;
  await renderStatsSection($("#statsPageHost"));
}

export async function renderStatsSection(host, opts = {}) {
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

  // Normalizzazione stato filtri Stats v. 2.01
  const sf = state.statsFilters;
  if (!["overview", "breakdown", "prices"].includes(sf.tab)) sf.tab = "overview";
  if (!sf.dateFilter || typeof sf.dateFilter !== "object") {
    sf.dateFilter = { mode: "all", month: "", from: "", to: "", day: "" };
  }
  if (!Array.isArray(sf.storeKeys)) sf.storeKeys = [];
  if (!Array.isArray(sf.categoryKeys)) sf.categoryKeys = [];
  if (!Array.isArray(sf.receiptNames)) {
    const legacyName = typeof sf.receiptName === "string" ? searchNorm(sf.receiptName) : "";
    sf.receiptNames = legacyName ? [legacyName] : [];
  }
  if (!["chart", "list"].includes(sf.monthlyView)) sf.monthlyView = "chart";
  if (!["monthly", "weekly"].includes(sf.summaryPeriod)) sf.summaryPeriod = "monthly";
  if (sf.selectedMonthKey !== null && typeof sf.selectedMonthKey !== "string") sf.selectedMonthKey = "";
  if (sf.selectedWeekKey !== null && typeof sf.selectedWeekKey !== "string") sf.selectedWeekKey = "";
  if (!["spent", "count", "items"].includes(sf.storeSortMetric)) sf.storeSortMetric = "spent";
  if (!["spent", "count", "items"].includes(sf.deptSortMetric)) sf.deptSortMetric = "spent";

  const df = sf.dateFilter;
  const todayIso = todayIsoDate();

  // Pre-risoluzione di tutti gli scontrini archiviati
  const storeEntriesMap = new Map();
  const catEntriesMap = new Map();
  const receiptNameEntriesMap = new Map();

  const resolvedReceipts = receiptsRaw.map((r) => {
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
      const prodKey = rawIt.productId || `snap:${norm(res.resolvedTitle)}|${norm(res.resolvedBrand)}`;
      return { raw: rawIt, res, catKey, prodKey };
    });

    return {
      raw: r,
      id: r.id,
      iso,
      ym: iso ? iso.slice(0, 7) : "",
      weekKey: iso ? mondayOfIso(iso) : "",
      store: rs,
      storeKey,
      name: recName,
      nameKey,
      tot,
      items
    };
  });

  // Pulizia eventuali chiavi filtro obsolete
  sf.storeKeys = sf.storeKeys.filter((k) => storeEntriesMap.has(k));
  sf.categoryKeys = sf.categoryKeys.filter((k) => catEntriesMap.has(k));
  sf.receiptNames = sf.receiptNames.filter((k) => receiptNameEntriesMap.has(k));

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

  // Funzione di valutazione di uno scontrino rispetto a un set di filtri
  const evaluateReceipt = (rec, { storeSet, catSet, nameSet, checkDate, dateObj }) => {
    if (checkDate && !matchesDateFilter(rec.iso, dateObj)) return null;
    if (storeSet && storeSet.size > 0 && !storeSet.has(rec.storeKey)) return null;
    if (nameSet && nameSet.size > 0 && !nameSet.has(rec.nameKey)) return null;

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
  const activeNameSet = new Set(sf.receiptNames);
  const hasCatFilter = activeCatSet.size > 0;
  const hasStoreFilter = activeStoreSet.size > 0;
  const hasDateFilter = isDateFilterActive(df);
  const hasNameFilter = activeNameSet.size > 0;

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
    nameSet: activeNameSet,
    checkDate: false
  });
  const scopedAllStoresInWindow = evalAll({
    storeSet: null,
    catSet: activeCatSet,
    nameSet: activeNameSet,
    checkDate: true,
    dateObj: df
  });
  const filteredEval = evalAll({
    storeSet: activeStoreSet,
    catSet: activeCatSet,
    nameSet: activeNameSet,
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
  const byWeek = new Map();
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
        byMonth.set(ev.rec.ym, { key: ev.rec.ym, ym: ev.rec.ym, spentMinor: 0, listMinor: 0, count: 0, itemsCount: 0, savingsMinor: 0 });
      }
      const mAcc = byMonth.get(ev.rec.ym);
      mAcc.spentMinor += ev.spentMinor;
      mAcc.listMinor += ev.listMinor;
      mAcc.count += 1;
      mAcc.itemsCount += ev.itemsCount;
      mAcc.savingsMinor += ev.savingsMinor;
    }

    if (ev.rec.weekKey) {
      if (!byWeek.has(ev.rec.weekKey)) {
        byWeek.set(ev.rec.weekKey, { key: ev.rec.weekKey, spentMinor: 0, listMinor: 0, count: 0, itemsCount: 0, savingsMinor: 0 });
      }
      const wAcc = byWeek.get(ev.rec.weekKey);
      wAcc.spentMinor += ev.spentMinor;
      wAcc.listMinor += ev.listMinor;
      wAcc.count += 1;
      wAcc.itemsCount += ev.itemsCount;
      wAcc.savingsMinor += ev.savingsMinor;
    }

    const sk = ev.rec.storeKey;
    if (!byStore.has(sk)) {
      byStore.set(sk, { key: sk, store: ev.rec.store, spentMinor: 0, count: 0, itemsCount: 0 });
    }
    const stAcc = byStore.get(sk);
    stAcc.spentMinor += ev.spentMinor;
    stAcc.count += 1;
    stAcc.itemsCount += ev.itemsCount;

    const seenCatsInReceipt = new Set();
    for (const it of ev.scopedItems) {
      const lineTotal = Number.isFinite(it.raw.lineTotalMinor) ? it.raw.lineTotalMinor : 0;
      if (!byCategory.has(it.catKey)) {
        byCategory.set(it.catKey, {
          key: it.catKey,
          name: it.res.resolvedCategoryName,
          isNone: it.res.categoryIsNone,
          spentMinor: 0,
          receiptCount: 0,
          itemsCount: 0
        });
      }
      const cAcc = byCategory.get(it.catKey);
      cAcc.spentMinor += lineTotal;
      cAcc.itemsCount += 1;
      if (!seenCatsInReceipt.has(it.catKey)) {
        seenCatsInReceipt.add(it.catKey);
        cAcc.receiptCount += 1;
      }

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

  // Calcolo Ultimi 30 gg / Ultimi 7 gg sul perimetro filtrato e media storica sullo stesso perimetro non-date (per discostamento KPI 2 & KPI 3)
  const last30From = shiftIsoDays(todayIso, -29);
  const last7From = shiftIsoDays(todayIso, -6);
  let last30Minor = 0;
  let last30Count = 0;
  let last7Minor = 0;
  for (const ev of filteredEval) {
    if (ev.rec.iso) {
      if (ev.rec.iso >= last30From && ev.rec.iso <= todayIso) {
        last30Minor += ev.spentMinor;
        last30Count += 1;
      }
      if (ev.rec.iso >= last7From && ev.rec.iso <= todayIso) {
        last7Minor += ev.spentMinor;
      }
    }
  }
  let histTotalMinor = 0;
  let histMinIso = "";
  let histMaxIso = "";
  for (const ev of scopedNoDate) {
    histTotalMinor += ev.spentMinor;
    if (ev.rec.iso) {
      if (!histMinIso || ev.rec.iso < histMinIso) histMinIso = ev.rec.iso;
      if (!histMaxIso || ev.rec.iso > histMaxIso) histMaxIso = ev.rec.iso;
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

  // Serie mensile e settimanale continua (KPI 1)
  const presentYms = [...byMonth.keys()].sort();
  let monthlySeries = [];
  if (presentYms.length) {
    const startYm = presentYms[0];
    const endYm = (!hasDateFilter && todayIso.slice(0, 7) > presentYms[presentYms.length - 1])
      ? todayIso.slice(0, 7)
      : presentYms[presentYms.length - 1];
    const allYms = enumerateMonths(startYm, endYm);
    monthlySeries = allYms.map((ym) => byMonth.get(ym) || { key: ym, ym, spentMinor: 0, listMinor: 0, count: 0, itemsCount: 0, savingsMinor: 0 });
  }
  if (sf.selectedMonthKey !== null && !monthlySeries.some((m) => m.key === sf.selectedMonthKey)) {
    const lastNonZero = [...monthlySeries].reverse().find((m) => m.spentMinor > 0);
    sf.selectedMonthKey = lastNonZero ? lastNonZero.key : (monthlySeries[monthlySeries.length - 1]?.key || "");
  }

  const presentWeeks = [...byWeek.keys()].sort();
  let weeklySeries = [];
  if (presentWeeks.length) {
    const startWk = presentWeeks[0];
    const todayWk = mondayOfIso(todayIso);
    const endWk = (!hasDateFilter && todayWk > presentWeeks[presentWeeks.length - 1])
      ? todayWk
      : presentWeeks[presentWeeks.length - 1];
    const allWks = enumerateWeeks(startWk, endWk);
    weeklySeries = allWks.map((wk) => byWeek.get(wk) || { key: wk, spentMinor: 0, listMinor: 0, count: 0, itemsCount: 0, savingsMinor: 0 });
  }
  if (sf.selectedWeekKey !== null && !weeklySeries.some((w) => w.key === sf.selectedWeekKey)) {
    const lastNonZeroW = [...weeklySeries].reverse().find((w) => w.spentMinor > 0);
    sf.selectedWeekKey = lastNonZeroW ? lastNonZeroW.key : (weeklySeries[weeklySeries.length - 1]?.key || "");
  }

  // Classifiche KPI 4 (Negozi, ordinati secondo la tab selezionata), KPI 5 (Reparti), Top 5 Articoli
  const storeMetricValOf = (row) => (sf.storeSortMetric === "count" ? row.count : (sf.storeSortMetric === "items" ? row.itemsCount : row.spentMinor));
  const storeRows = [...byStore.values()].map((s) => ({
    ...s,
    pctSpent: storeDenomSpent > 0 ? (s.spentMinor / storeDenomSpent) * 100 : 0,
    pctCount: storeDenomCount > 0 ? (s.count / storeDenomCount) * 100 : 0,
    pctItems: storeDenomItems > 0 ? (s.itemsCount / storeDenomItems) * 100 : 0
  }));
  storeRows.sort((a, b) => storeMetricValOf(b) - storeMetricValOf(a) || b.spentMinor - a.spentMinor || b.count - a.count);
  const maxStoreMetric = Math.max(1, storeRows[0] ? storeMetricValOf(storeRows[0]) : 1);

  const deptMetricValOf = (row) => (sf.deptSortMetric === "count" ? row.receiptCount : (sf.deptSortMetric === "items" ? row.itemsCount : row.spentMinor));
  const catRows = [...byCategory.values()].sort((a, b) => deptMetricValOf(b) - deptMetricValOf(a) || b.spentMinor - a.spentMinor || b.itemsCount - a.itemsCount);
  const totalCatSpent = catRows.reduce((acc, c) => acc + c.spentMinor, 0);
  const totalCatItems = catRows.reduce((acc, c) => acc + c.itemsCount, 0);
  const totalCatReceiptApps = catRows.reduce((acc, c) => acc + c.receiptCount, 0);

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
  for (const nk of sf.receiptNames) {
    const nm = receiptNameEntriesMap.get(nk);
    if (nm) {
      const chipTxt = nm.isNone ? esc(nm.label) : `\u201C${esc(nm.label)}\u201D`;
      activeFilterChips.push(`<button type="button" class="stats-active-chip is-name" data-rm-name="${esc(nk)}" title="Rimuovi filtro nome spesa"><span>${chipTxt}</span><span class="stats-chip-x" aria-hidden="true">\u00D7</span></button>`);
    }
  }

  const scopeMetaParts = [
    `${filteredEval.length} ${filteredEval.length === 1 ? "spesa" : "spese"}`,
    `${totalItemsCount} ${totalItemsCount === 1 ? "articolo" : "articoli"}`
  ];
  if (filteredEval.length) {
    scopeMetaParts.push(`${fmtShortIsoDate(span.startIso)}\u2013${fmtShortIsoDate(span.endIso)}`);
  }

  const buildMonthInspectorInnerHtml = (selItem, isWeekly, activeAvgMinor) => {
    if (!selItem) {
      return `
        <span class="stats-eyebrow">Dettagli selezione</span>
        <span class="stats-insp-empty muted small">Tocca una barra del grafico per visualizzarne i dettagli</span>
      `;
    }
    const selAvgDelta = formatPaceDelta(activeAvgMinor, selItem.spentMinor);
    return `
      <span class="stats-eyebrow">Dettagli selezione</span>
      <div class="stats-insp-main">
        <strong class="stats-insp-title${isWeekly ? " tnum" : ""}">${esc(isWeekly ? fmtWeekFullTitle(selItem.key) : fmtYmLabel(selItem.key, true))}</strong>
        <span class="stats-insp-val tnum">${moneyGrouped(selItem.spentMinor)}</span>
      </div>
      <div class="stats-insp-sub tnum">
        <span>${selItem.count} ${selItem.count === 1 ? "spesa" : "spese"} <span class="meta-sep" aria-hidden="true">\u00B7</span> ${selItem.itemsCount} ${selItem.itemsCount === 1 ? "articolo" : "articoli"}</span>
        ${selItem.savingsMinor > 0 ? `<span class="is-green tnum">-${moneyGrouped(selItem.savingsMinor)}</span>` : ""}
      </div>
      ${selAvgDelta.has ? `
        <div class="stats-delta-line ${selAvgDelta.tone} tnum">
          <span aria-hidden="true">${selAvgDelta.arrow}</span>
          <span>${esc(selAvgDelta.text)}</span>
          <span class="stats-delta-desc">${selAvgDelta.tone === "is-good" ? "sotto media" : (selAvgDelta.tone === "is-high" ? "sopra media" : "in linea")}</span>
        </div>
      ` : ""}
    `;
  };

  // Costruzione body dei 3 Tab
  const renderOverviewTab = () => {
    if (!filteredEval.length) {
      return `<div class="empty">Nessuna spesa corrisponde ai filtri applicati.<br>Prova ad ampliare il periodo o rimuovere un filtro.</div>`;
    }

    const isWeekly = sf.summaryPeriod === "weekly";
    const activeSeries = isWeekly ? weeklySeries : monthlySeries;
    const activeSelectedKey = isWeekly ? sf.selectedWeekKey : sf.selectedMonthKey;
    const activeAvgMinor = isWeekly ? avgWeeklyMinor : avgMonthlyMinor;
    const selIdx = activeSeries.findIndex((m) => m.key === activeSelectedKey);
    const selItem = selIdx >= 0 ? activeSeries[selIdx] : null;

    const periodMax = Math.max(1, ...activeSeries.map((m) => m.spentMinor));
    const periodListRows = [...activeSeries].reverse().map((m) => {
      const barPct = m.spentMinor > 0 ? Math.max(3, Math.round((m.spentMinor / periodMax) * 100)) : 0;
      const col1Line1 = isWeekly
        ? fmtWeekRangeShort(m.key)
        : (IT_MONTHS_FULL[Number(m.key.slice(5, 7)) - 1] || m.key.slice(5, 7));
      const col1Line2 = isWeekly ? fmtWeekYearLabel(m.key) : m.key.slice(0, 4);
      const savPct = m.listMinor > 0 && m.savingsMinor > 0 ? (m.savingsMinor / m.listMinor) * 100 : 0;
      const savTxt = m.spentMinor === 0
        ? "\u2014"
        : (savPct > 0 ? `-${fmtPctFixed(savPct, 1)}` : fmtPctFixed(0, 1));
      const savCls = savPct > 0 ? "is-green" : "muted";
      return `
        <div class="stats-m-row${m.spentMinor === 0 ? " is-zero" : ""}">
          <div class="stats-m-grid">
            <div class="stats-m-col-period">
              <strong class="stats-m-name${isWeekly ? " tnum" : ""}">${esc(col1Line1)}</strong>
              <span class="stats-m-sub muted tnum">${esc(col1Line2)}</span>
            </div>
            <div class="stats-m-col-count tnum">
              <strong class="stats-m-count-val">${m.count}</strong>
              <span class="stats-m-sub muted">${m.count === 1 ? "spesa" : "spese"}</span>
            </div>
            <div class="stats-m-col-amount tnum">
              <strong class="stats-m-amt-val">${moneyGrouped(m.spentMinor)}</strong>
              <span class="stats-m-sub ${savCls}">${esc(savTxt)}</span>
            </div>
          </div>
          <div class="bar-track stats-thin-track"><div class="bar-fill" style="width:${barPct}%"></div></div>
        </div>
      `;
    }).join("");

    return `
      <section class="card stats-hero-card">
        <div class="stats-hero-grid">
          <span class="stats-eyebrow">Totale speso</span>
          <span class="stats-eyebrow stats-hero-right">${totalSavingsMinor > 0 ? "Risparmio" : ""}</span>
          <strong class="stats-hero-amount tnum">${moneyGrouped(totalSpentMinor)}</strong>
          ${totalSavingsMinor > 0
            ? `<strong class="stats-savings-val stats-hero-right tnum">-${moneyGrouped(totalSavingsMinor)}</strong>`
            : `<span class="stats-hero-right"></span>`}
          <span class="stats-hero-sub tnum">${filteredEval.length} ${filteredEval.length === 1 ? "spesa" : "spese"}</span>
          ${totalSavingsMinor > 0 && savingsPct > 0
            ? `<span class="stats-savings-sub stats-hero-right tnum">-${fmtPct(savingsPct, 1)} sul listino</span>`
            : `<span class="stats-hero-right"></span>`}
        </div>
        ${hasCatFilter ? `<div class="stats-footnote">Totali calcolati sugli articoli dei reparti selezionati.</div>` : ""}
      </section>

      <div class="stats-pace-grid">
        <div class="card stats-pace-card ${hasDelta ? `is-tone-${deltaTone.replace("is-", "")}` : "is-tone-neutral"}">
          <div class="stats-pace-head">
            <span class="stats-pace-title-wrap">
              <span class="stats-pace-dot" aria-hidden="true"></span>
              <span class="stats-eyebrow stats-pace-title">Media mensile</span>
            </span>
            ${span.days < 30 ? `<span class="stats-pace-note tnum">&lt;30 gg</span>` : ""}
          </div>
          <strong class="stats-pace-val tnum kpi-val-fit">${moneyGrouped(avgMonthlyMinor)}</strong>
          <div class="stats-pace-compare">
            <span class="stats-pace-compare-lbl muted small">${esc(compareLabel)}</span>
            <strong class="stats-pace-compare-amt small tnum">${span.includesToday ? moneyGrouped(last30Minor) : moneyGrouped(histAvgMonthlyMinor)}</strong>
            ${hasDelta ? `
              <div class="stats-delta-line ${deltaTone} tnum">
                <span aria-hidden="true">${deltaArrow}</span>
                <span>${esc(deltaText)}</span>
                <span class="stats-delta-desc">${deltaTone === "is-good" ? "sotto media" : (deltaTone === "is-high" ? "sopra media" : "in linea")}</span>
              </div>
            ` : `<span class="muted small">Nessun confronto</span>`}
          </div>
        </div>

        <div class="card stats-pace-card ${hasWeekDelta ? `is-tone-${weekDeltaTone.replace("is-", "")}` : "is-tone-neutral"}">
          <div class="stats-pace-head">
            <span class="stats-pace-title-wrap">
              <span class="stats-pace-dot" aria-hidden="true"></span>
              <span class="stats-eyebrow stats-pace-title">Media settimanale</span>
            </span>
            ${span.days < 7 ? `<span class="stats-pace-note tnum">&lt;7 gg</span>` : ""}
          </div>
          <strong class="stats-pace-val tnum kpi-val-fit">${moneyGrouped(avgWeeklyMinor)}</strong>
          <div class="stats-pace-compare">
            <span class="stats-pace-compare-lbl muted small">${esc(weekCompareLabel)}</span>
            <strong class="stats-pace-compare-amt small tnum">${span.includesToday ? moneyGrouped(last7Minor) : moneyGrouped(histAvgWeeklyMinor)}</strong>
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

      <section class="card stats-section stats-consuntivo-card">
        <div class="stats-consuntivo-sticky-top">
          <div class="stats-consuntivo-head">
            <div class="stats-consuntivo-title-row">
              <h2 class="section-title">Consuntivo</h2>
              <div class="stats-mini-seg" role="tablist" aria-label="Vista consuntivo">
                <button type="button" class="stats-mini-seg-btn${sf.monthlyView === "chart" ? " active" : ""}" data-monthly-view="chart">Grafico</button>
                <button type="button" class="stats-mini-seg-btn${sf.monthlyView === "list" ? " active" : ""}" data-monthly-view="list">Elenco</button>
              </div>
            </div>
            <span class="muted small tnum">${activeSeries.length} ${isWeekly ? (activeSeries.length === 1 ? "settimana" : "settimane") : (activeSeries.length === 1 ? "mese" : "mesi")} nel periodo</span>
          </div>

          <div class="stats-full-seg stats-full-seg-2" role="tablist" aria-label="Periodo consuntivo">
            <button type="button" role="tab" class="stats-full-seg-btn${!isWeekly ? " active" : ""}" aria-selected="${!isWeekly}" data-summary-period="monthly">Mensile</button>
            <button type="button" role="tab" class="stats-full-seg-btn${isWeekly ? " active" : ""}" aria-selected="${isWeekly}" data-summary-period="weekly">Settimanale</button>
          </div>
        </div>

        ${sf.monthlyView === "chart" ? `
          <div class="stats-chart-inspector stats-month-inspector${selItem ? "" : " is-empty"}" id="statsMonthInspector">
            ${buildMonthInspectorInnerHtml(selItem, isWeekly, activeAvgMinor)}
          </div>
          ${buildPeriodBarChartSvg(activeSeries, activeAvgMinor, activeSelectedKey, sf.summaryPeriod)}
        ` : `
          <div class="stats-monthly-list">${periodListRows}</div>
        `}
      </section>

      ${topProducts.length ? `
        <section class="card stats-section">
          <div class="section-head">
            <h2 class="section-title">Top 5 articoli acquistati</h2>
          </div>
          <div class="stats-top-prods">
            ${topProducts.map((p, idx) => `
              <button type="button" class="stats-top-prod-row" data-jump-price-prod="${esc(p.key)}">
                <span class="stats-rank-num tnum">${idx + 1}</span>
                <div class="stats-top-prod-main">
                  <div class="stats-top-prod-title">${p.titleHtml}</div>
                  <div class="stats-top-prod-meta">
                    <span class="stats-top-prod-sub muted small">${[p.brand, `${p.count} ${p.count === 1 ? "acquisto" : "acquisti"}`].filter(Boolean).map(esc).join(" \u00B7 ")}</span>
                    <strong class="stats-top-prod-amt tnum">${money(p.spentMinor)}</strong>
                  </div>
                </div>
                <span class="stats-top-prod-chevron" aria-hidden="true">${ICONS.chevronRight}</span>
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
    const stackedMax = Math.min(10, catRows.length);
    const topCatsForBar = catRows.slice(0, stackedMax);
    const stackDenom = sf.deptSortMetric === "count"
      ? totalCatReceiptApps
      : (sf.deptSortMetric === "items" ? totalCatItems : totalCatSpent);
    const otherCatsVal = catRows.slice(stackedMax).reduce((acc, c) => acc + deptMetricValOf(c), 0);
    const stackedSegments = topCatsForBar.map((c, idx) => {
      const pct = stackDenom > 0 ? (deptMetricValOf(c) / stackDenom) * 100 : 0;
      return `<span class="stats-stack-seg" style="width:${pct.toFixed(2)}%;background:${DEPT_PALETTE[idx % DEPT_PALETTE.length]}" title="${esc(c.name)}: ${esc(fmtPctFixed(pct, 1))}"></span>`;
    });
    if (otherCatsVal > 0 && stackDenom > 0) {
      const pct = (otherCatsVal / stackDenom) * 100;
      stackedSegments.push(`<span class="stats-stack-seg" style="width:${pct.toFixed(2)}%;background:#94a3b8" title="Altri reparti: ${esc(fmtPctFixed(pct, 1))}"></span>`);
    }

    const visibleCatCount = sf.showAllCats ? catRows.length : Math.min(10, catRows.length);
    const visibleCats = catRows.slice(0, visibleCatCount);
    const maxCatMetric = Math.max(1, catRows[0] ? deptMetricValOf(catRows[0]) : 1);
    const pctDenom = sf.deptSortMetric === "count"
      ? filteredEval.length
      : (sf.deptSortMetric === "items" ? totalCatItems : totalCatSpent);

    return `
      <section class="card stats-section">
        <div class="section-head">
          <div class="stats-title-with-count">
            <h2 class="section-title">Negozi</h2>
            <span class="count-pill-circle tnum">${storeRows.length}</span>
          </div>
          ${hasStoreFilter ? `<span class="muted small">Quote su tutti i negozi</span>` : ""}
        </div>

        <div class="stats-full-seg stats-full-seg-3" role="tablist" aria-label="Metrica negozi">
          <button type="button" role="tab" class="stats-full-seg-btn${sf.storeSortMetric === "spent" ? " active" : ""}" aria-selected="${sf.storeSortMetric === "spent"}" data-store-metric="spent">Importo</button>
          <button type="button" role="tab" class="stats-full-seg-btn${sf.storeSortMetric === "count" ? " active" : ""}" aria-selected="${sf.storeSortMetric === "count"}" data-store-metric="count">Nr. Spese</button>
          <button type="button" role="tab" class="stats-full-seg-btn${sf.storeSortMetric === "items" ? " active" : ""}" aria-selected="${sf.storeSortMetric === "items"}" data-store-metric="items">Nr. Articoli</button>
        </div>

        <div class="stats-store-list">
          ${storeRows.map((row) => {
            const metricVal = storeMetricValOf(row);
            const wPct = metricVal > 0 ? Math.max(4, Math.round((metricVal / maxStoreMetric) * 100)) : 0;
            const barColor = row.store.bgColor || "#174f86";
            const pctVal = sf.storeSortMetric === "count"
              ? row.pctCount
              : (sf.storeSortMetric === "items" ? row.pctItems : row.pctSpent);
            const qtyText = sf.storeSortMetric === "count"
              ? `${row.count} ${row.count === 1 ? "spesa" : "spese"}`
              : (sf.storeSortMetric === "items"
                ? `${row.itemsCount} ${row.itemsCount === 1 ? "articolo" : "articoli"}`
                : moneyGrouped(row.spentMinor));
            return `
              <div class="stats-store-item">
                <div class="stats-store-item-head">
                  <div class="stats-store-item-name">
                    ${row.store.isNone ? '<span class="it">Senza negozio</span>' : storeChipHtml(row.store, { defaultBold: true })}
                  </div>
                  <span class="stats-store-metric-val tnum">${esc(qtyText)}</span>
                  <strong class="stats-store-pct tnum">${esc(fmtPctFixed(pctVal, 1))}</strong>
                </div>
                <div class="bar-track stats-thin-track"><div class="bar-fill" style="width:${wPct}%;background-color:${esc(barColor)}"></div></div>
              </div>
            `;
          }).join("")}
        </div>
      </section>

      <section class="card stats-section">
        <div class="stats-dept-section-head">
          <div class="stats-dept-title-row">
            <h2 class="section-title">Spesa per reparto</h2>
            <strong class="stats-dept-total tnum">${moneyGrouped(totalCatSpent)}</strong>
          </div>
          <span class="muted small tnum">${catRows.length} ${catRows.length === 1 ? "reparto" : "reparti"}</span>
        </div>

        <div class="stats-full-seg stats-full-seg-3" role="tablist" aria-label="Metrica reparti">
          <button type="button" role="tab" class="stats-full-seg-btn${sf.deptSortMetric === "spent" ? " active" : ""}" aria-selected="${sf.deptSortMetric === "spent"}" data-dept-metric="spent">Importo</button>
          <button type="button" role="tab" class="stats-full-seg-btn${sf.deptSortMetric === "count" ? " active" : ""}" aria-selected="${sf.deptSortMetric === "count"}" data-dept-metric="count">Nr. Spese</button>
          <button type="button" role="tab" class="stats-full-seg-btn${sf.deptSortMetric === "items" ? " active" : ""}" aria-selected="${sf.deptSortMetric === "items"}" data-dept-metric="items">Nr. Articoli</button>
        </div>

        ${stackDenom > 0 ? `<div class="stats-stacked-bar" aria-hidden="true">${stackedSegments.join("")}</div>` : ""}

        <div class="stats-dept-list${sf.deptSortMetric === "spent" ? " is-amount-col" : " is-count-col"}">
          ${visibleCats.map((row, idx) => {
            const metricVal = deptMetricValOf(row);
            const share = pctDenom > 0 ? (metricVal / pctDenom) * 100 : 0;
            const wPct = metricVal > 0 ? Math.max(3, Math.round((metricVal / maxCatMetric) * 100)) : 0;
            const color = idx < stackedMax ? DEPT_PALETTE[idx % DEPT_PALETTE.length] : "#94a3b8";
            const valText = sf.deptSortMetric === "spent"
              ? moneyGrouped(row.spentMinor)
              : String(metricVal);
            return `
              <div class="stats-dept-row">
                <div class="stats-dept-head">
                  <span class="stats-dept-name-wrap">
                    <span class="stats-dept-swatch" style="background:${color}" aria-hidden="true"></span>
                    <span class="stats-dept-name${row.isNone ? " it" : ""}">${esc(row.name)}</span>
                  </span>
                  <strong class="stats-dept-pct tnum">${esc(fmtPctFixed(share, 1))}</strong>
                  <span class="stats-dept-metric-val tnum">${esc(valText)}</span>
                </div>
                <div class="bar-track stats-thin-track"><div class="bar-fill" style="width:${wPct}%;background:${color}"></div></div>
              </div>
            `;
          }).join("")}
        </div>

        ${catRows.length > 10 ? `
          <button type="button" class="stats-expand-btn" id="statsToggleAllCatsBtn">
            ${sf.showAllCats ? "Mostra solo i primi 10 reparti" : `Mostra tutti i ${catRows.length} reparti`}
          </button>
        ` : ""}
        ${anyAdjustments && !hasCatFilter && sf.deptSortMetric === "spent" ? `<div class="stats-footnote">Percentuali calcolate sul subtotale articoli (escluse aggiunte/detrazioni di cassa).</div>` : ""}
      </section>
    `;
  };

  const renderPricesTab = () => {
    const canResetPricesList = !!(sf.queryProductId || (sf.queryProductSearch || "").trim());
    return `
    <section class="card stats-section">
      <div class="section-head">
        <div>
          <h2 class="section-title">Andamento prezzi articolo</h2>
          <span class="muted small tnum">${archivedProductsList.length} articoli tracciati</span>
        </div>
        <div class="stats-price-head-actions">
          ${anyFilterActive ? `
            <button type="button" class="stats-scope-toggle${sf.priceRespectFilters ? " is-active" : ""}" id="statsPriceScopeBtn" title="Scegli se applicare i filtri pagina anche allo storico prezzi">
              ${sf.priceRespectFilters ? "Filtri attivi" : "Tutto lo storico"}
            </button>
          ` : ""}
          <button type="button" class="icon-btn-subtle stats-price-reset-btn${canResetPricesList ? "" : " dim"}" id="statsPriceResetListBtn" ${canResetPricesList ? "" : "disabled"} aria-label="Ripristina elenco articoli" title="Ripristina elenco articoli">${ICONS.list}</button>
        </div>
      </div>
      <div class="search-wrap stats-price-search-wrap">
        <input type="search" id="statsProdQuerySearch" class="search-input" enterkeyhint="search" placeholder="Cerca articolo o marca\u2026" autocomplete="off" value="${esc(sf.queryProductSearch || "")}">
      </div>
      <div id="statsProdQueryResults"></div>
      <div id="statsProdHistoryDetail"></div>
    </section>
  `;
  };

  host.innerHTML = `
    <div class="stats-layout">
      <div class="stats-page-head">
        <div class="stats-page-head-main">
          <h1 class="archive-page-title">Statistiche</h1>
          <div class="stats-scope-line tnum">${esc(scopeMetaParts.join(" \u00B7 "))}</div>
        </div>
        <button type="button" class="icon-btn-subtle filters-reset-btn${anyFilterActive ? "" : " dim"}" id="statsResetFiltersBtn" ${anyFilterActive ? "" : "disabled"} aria-label="Azzera filtri" title="Azzera filtri">${SVG_FILTER_CLEAR}</button>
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

  // Scroll automatico del grafico consuntivo verso i periodi più recenti (o ripristino posizione)
  const mScroll = $("#statsMonthlyChartScroll");
  if (mScroll && mScroll.scrollWidth > mScroll.clientWidth) {
    mScroll.scrollLeft = Number.isFinite(opts.preserveChartScrollLeft)
      ? opts.preserveChartScrollLeft
      : mScroll.scrollWidth;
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
      receiptNameEntries,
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
    sf.receiptNames = [];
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
  host.querySelectorAll("[data-rm-name]").forEach((btn) => {
    btn.addEventListener("click", () => {
      sf.receiptNames = sf.receiptNames.filter((k) => k !== btn.dataset.rmName);
      renderStatsSection(host);
    });
  });

  // Eventi Tab Andamento
  host.querySelectorAll("[data-monthly-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (sf.monthlyView === btn.dataset.monthlyView) return;
      sf.monthlyView = btn.dataset.monthlyView;
      renderStatsSection(host);
    });
  });
  host.querySelectorAll("[data-summary-period]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.summaryPeriod;
      if (sf.summaryPeriod === next) return;
      sf.summaryPeriod = next;
      renderStatsSection(host);
    });
  });
  const periodGroups = [...host.querySelectorAll("[data-select-period]")];
  periodGroups.forEach((g) => {
    g.addEventListener("mousedown", (e) => e.preventDefault());
    const pick = () => {
      g.blur?.();
      const key = g.dataset.selectPeriod;
      if (!key) return;
      const isWeekly = sf.summaryPeriod === "weekly";
      let nextKey;
      if (isWeekly) {
        nextKey = (key === sf.selectedWeekKey) ? null : key;
        sf.selectedWeekKey = nextKey;
      } else {
        nextKey = (key === sf.selectedMonthKey) ? null : key;
        sf.selectedMonthKey = nextKey;
      }
      periodGroups.forEach((el) => {
        el.classList.toggle("is-selected", nextKey !== null && el.dataset.selectPeriod === nextKey);
      });
      const inspEl = $("#statsMonthInspector");
      if (inspEl) {
        const activeSeries = isWeekly ? weeklySeries : monthlySeries;
        const activeAvgMinor = isWeekly ? avgWeeklyMinor : avgMonthlyMinor;
        const nextItem = nextKey !== null ? (activeSeries.find((m) => m.key === nextKey) || null) : null;
        inspEl.classList.toggle("is-empty", !nextItem);
        inspEl.innerHTML = buildMonthInspectorInnerHtml(nextItem, isWeekly, activeAvgMinor);
      }
    };
    g.addEventListener("click", pick);
    g.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); }
    });
  });
  host.querySelectorAll("[data-jump-price-prod]").forEach((btn) => {
    btn.addEventListener("click", () => {
      sf.queryProductId = btn.dataset.jumpPriceProd;
      sf.queryProductSearch = "";
      sf.selectedPricePointIdx = -1;
      sf.tab = "prices";
      renderStatsSection(host, { scrollToPriceTitle: true });
    });
  });

  // Eventi Tab Ripartizione
  host.querySelectorAll("[data-store-metric]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.storeMetric;
      if (sf.storeSortMetric === next) return;
      sf.storeSortMetric = next;
      renderStatsSection(host);
    });
  });
  host.querySelectorAll("[data-dept-metric]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.deptMetric;
      if (sf.deptSortMetric === next) return;
      sf.deptSortMetric = next;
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
    wirePricesTab({ archivedProductMap, archivedProductsList, sf, host });
    if (opts.scrollToPriceTitle) {
      scrollToPriceTitle(host);
    }
  }
}

function scrollToStatsTarget(getTarget, { afterKeyboard = false } = {}) {
  const doScroll = () => {
    const target = typeof getTarget === "function" ? getTarget() : getTarget;
    const mainEl = $("#appMain");
    if (!target || !target.isConnected || !mainEl) return;
    const targetTop = target.getBoundingClientRect().top - mainEl.getBoundingClientRect().top + mainEl.scrollTop;
    mainEl.scrollTo({ top: Math.max(0, Math.round(targetTop - 10)), behavior: "smooth" });
  };
  requestAnimationFrame(doScroll);
  if (afterKeyboard) {
    let cancelled = false;
    const mainEl = $("#appMain");
    const cancel = () => { cancelled = true; };
    mainEl?.addEventListener("touchstart", cancel, { passive: true, once: true });
    mainEl?.addEventListener("wheel", cancel, { passive: true, once: true });
    setTimeout(() => {
      mainEl?.removeEventListener("touchstart", cancel);
      mainEl?.removeEventListener("wheel", cancel);
      if (!cancelled) doScroll();
    }, 260);
  }
}

function scrollToPriceTitle(root, opts = {}) {
  const scope = root || document;
  scrollToStatsTarget(
    () => scope.querySelector("#statsProdHistoryDetail .price-history-head") || scope.querySelector("#statsProdHistoryDetail"),
    opts
  );
}

function wirePricesTab({ archivedProductMap, archivedProductsList, sf, host }) {
  const qInp = $("#statsProdQuerySearch");
  const qResEl = $("#statsProdQueryResults");
  const qDetEl = $("#statsProdHistoryDetail");
  const resetListBtn = $("#statsPriceResetListBtn");
  if (!qInp || !qResEl || !qDetEl) return;

  const syncResetListBtn = () => {
    if (!resetListBtn) return;
    const active = !!(sf.queryProductId || (qInp.value || "").trim());
    resetListBtn.disabled = !active;
    resetListBtn.classList.toggle("dim", !active);
  };

  const renderSelectedProductHistory = (preserveScrollLeft = null) => {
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

    // Trend ultimo acquisto vs acquisto precedente
    let trendVal = "1 acquisto";
    let trendSub = "Servono almeno 2 prezzi";
    let trendCls = "muted";
    if (pricedAsc.length >= 2) {
      const prevEntry = pricedAsc[pricedAsc.length - 2];
      const lastEntry = pricedAsc[pricedAsc.length - 1];
      const prevP = prevEntry.effectiveUnitPriceMinor;
      const lastP = lastEntry.effectiveUnitPriceMinor;
      const diffMinor = lastP - prevP;
      if (diffMinor === 0) {
        trendVal = "Stabile";
        trendSub = "0% dall'ultimo acquisto";
        trendCls = "muted";
      } else {
        const sign = diffMinor > 0 ? "+" : "";
        trendVal = prevP > 0
          ? `${sign}${((diffMinor / prevP) * 100).toLocaleString("it-IT", { maximumFractionDigits: 1 })}%`
          : `${sign}${money(diffMinor)}`;
        trendSub = `${sign}${money(diffMinor)} (${fmtShortIsoDate(prevEntry.date)}\u2192${fmtShortIsoDate(lastEntry.date)})`;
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
        </div>

        ${pricedAsc.length ? `
          <div class="stats-price-kpis">
            <div class="ph-kpi">
              <span class="ph-lbl">Minimo</span>
              <strong class="is-green tnum">${moneyPerUnit(minEntry.effectiveUnitPriceMinor, selected.unit)}</strong>
              <span class="ph-sub ph-sub-store">${minEntry.store.isNone ? '<span class="it">Senza negozio</span>' : storeChipHtml(minEntry.store, { defaultBold: true, className: "ph-store-chip" })}</span>
            </div>
            <div class="ph-kpi">
              <span class="ph-lbl">Medio</span>
              <strong class="tnum">${moneyPerUnit(avgMinor, selected.unit)}</strong>
              <span class="ph-sub tnum">${pricedAsc.length} ${pricedAsc.length === 1 ? "prezzo" : "prezzi"}</span>
            </div>
            <div class="ph-kpi">
              <span class="ph-lbl">Massimo</span>
              <strong class="tnum">${moneyPerUnit(maxEntry.effectiveUnitPriceMinor, selected.unit)}</strong>
              <span class="ph-sub ph-sub-store">${maxEntry.store.isNone ? '<span class="it">Senza negozio</span>' : storeChipHtml(maxEntry.store, { defaultBold: true, className: "ph-store-chip" })}</span>
            </div>
            <div class="ph-kpi">
              <span class="ph-lbl">Variazione</span>
              <strong class="tnum ${trendCls}">${esc(trendVal)}</strong>
              <span class="ph-sub tnum">${esc(trendSub)}</span>
            </div>
          </div>

          ${selPt ? `
            <div class="stats-chart-inspector stats-price-inspector">
              <span class="ph-lbl">Dettagli selezione</span>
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
              </div>
            </div>
          ` : ""}

          ${buildPriceLineChartSvg(pricedAsc, avgMinor, selected.unit, sf.selectedPricePointIdx)}

          ${(legendStores.length > 1 || hasAnyPromo || avgMinor > 0) ? `
            <div class="stats-chart-legend">
              ${legendStores.length > 1 ? legendStores.map((st) => `
                <span class="stats-legend-item">
                  <span class="stats-legend-dot" style="background:${esc(st.bgColor || "#174f86")}"></span>
                  <span>${esc(st.name)}</span>
                </span>
              `).join("") : ""}
              ${hasAnyPromo ? `
                <span class="stats-legend-item">
                  <span class="stats-legend-ring"></span>
                  <span>Promo</span>
                </span>
              ` : ""}
              ${avgMinor > 0 ? `
                <span class="stats-legend-item">
                  <span class="stats-legend-avg-line" aria-hidden="true"></span>
                  <span>Media</span>
                </span>
              ` : ""}
            </div>
          ` : ""}
        ` : `<div class="muted small" style="margin-bottom:10px">Nessun prezzo unitario registrato per questo articolo.</div>`}

        <div class="stats-ph-list-title">Storico acquisti (${selected.entries.length})</div>
        <div class="price-history-list">
          ${selected.entries.map((e) => {
            const pText = e.priceMissing
              ? '<span class="is-nd-txt">N/D</span>'
              : (e.isPromo
                ? `<strong class="ph-price-val tnum is-promo-txt">${moneyPerUnit(e.effectiveUnitPriceMinor, selected.unit)}</strong>`
                : `<span class="ph-price-val tnum">${moneyPerUnit(e.effectiveUnitPriceMinor, selected.unit)}</span>`);
            return `<div class="ph-entry is-static">
              <div class="ph-entry-top">
                <span class="ph-date tnum">${fmtIsoDate(e.date)}</span>
              </div>
              <div class="ph-entry-bot">
                <span class="ph-store">${e.store.isNone ? '<span class="it">Senza negozio</span>' : storeChipHtml(e.store, { defaultBold: true })}</span>
                <span class="ph-price tnum">${pText}</span>
              </div>
            </div>`;
          }).join("")}
        </div>
      </div>
    `;

    const pScroll = $("#statsPriceChartScroll");
    if (pScroll && pScroll.scrollWidth > pScroll.clientWidth) {
      pScroll.scrollLeft = Number.isFinite(preserveScrollLeft)
        ? preserveScrollLeft
        : pScroll.scrollWidth;
    }

    qDetEl.querySelectorAll("[data-select-price-pt]").forEach((g) => {
      const pick = () => {
        g.blur?.();
        const prevScrollLeft = $("#statsPriceChartScroll")?.scrollLeft;
        sf.selectedPricePointIdx = Number(g.dataset.selectPricePt);
        renderSelectedProductHistory(prevScrollLeft);
      };
      g.addEventListener("click", pick);
      g.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); }
      });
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

    const selectProduct = (prodKey, { fromSearch = false } = {}) => {
      sf.queryProductId = prodKey;
      sf.queryProductSearch = "";
      sf.selectedPricePointIdx = -1;
      qInp.value = "";
      const clearBtn = qInp.parentElement?.querySelector(".search-clear");
      if (clearBtn) clearBtn.hidden = true;
      qInp.blur();
      releaseModalKeyboard();
      renderQueryList();
      renderSelectedProductHistory();
      syncResetListBtn();
      scrollToPriceTitle(host, { afterKeyboard: fromSearch });
    };

    qResEl.querySelectorAll("[data-pick-hist-prod]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const hadSearchFocus = document.activeElement === qInp || !!(qInp.value || "").trim();
        selectProduct(btn.dataset.pickHistProd, { fromSearch: hadSearchFocus });
      });
    });
  };

  const confirmSearchSelection = () => {
    const q = searchNorm(qInp.value || "");
    if (!q) return false;
    const matches = filterBySearch(archivedProductsList, q, (x) => `${x.title} ${x.brand}`);
    if (!matches.length) return false;
    const exact = matches.find((x) => searchNorm(x.title) === q || searchNorm(x.itemName) === q);
    const chosen = matches.length === 1 ? matches[0] : exact;
    if (chosen) {
      sf.queryProductId = chosen.key;
      sf.queryProductSearch = "";
      sf.selectedPricePointIdx = -1;
      qInp.value = "";
      const clearBtn = qInp.parentElement?.querySelector(".search-clear");
      if (clearBtn) clearBtn.hidden = true;
      qInp.blur();
      releaseModalKeyboard();
      renderQueryList();
      renderSelectedProductHistory();
      syncResetListBtn();
      scrollToPriceTitle(host, { afterKeyboard: true });
      return true;
    }
    qInp.blur();
    releaseModalKeyboard();
    scrollToStatsTarget(() => qResEl.querySelector(".ph-suggest-row") || qResEl, { afterKeyboard: true });
    return true;
  };

  const resetPricesList = () => {
    sf.queryProductSearch = "";
    sf.queryProductId = "";
    sf.selectedPricePointIdx = -1;
    qInp.value = "";
    const clearBtn = qInp.parentElement?.querySelector(".search-clear");
    if (clearBtn) clearBtn.hidden = true;
    statsAc.hide();
    qInp.blur();
    releaseModalKeyboard();
    renderQueryList();
    renderSelectedProductHistory();
    syncResetListBtn();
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
    syncResetListBtn();
  });
  qInp.addEventListener("input", () => {
    sf.queryProductSearch = qInp.value;
    if (sf.queryProductId) {
      sf.queryProductId = "";
      sf.selectedPricePointIdx = -1;
    }
    renderQueryList();
    renderSelectedProductHistory();
    syncResetListBtn();
  });
  qInp.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.keyCode === 13) {
      if (confirmSearchSelection()) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }
  });
  qInp.addEventListener("search", () => {
    if ((qInp.value || "").trim()) confirmSearchSelection();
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
      syncResetListBtn();
    }
  });

  resetListBtn?.addEventListener("click", resetPricesList);

  renderQueryList();
  renderSelectedProductHistory();
  syncResetListBtn();
}

function openStatsFiltersSheet({ resolvedReceipts, storeEntries, catEntries, receiptNameEntries, sf, df, evaluateReceipt, onApply }) {
  const draftStores = new Set(sf.storeKeys || []);
  const draftCats = new Set(sf.categoryKeys || []);
  const draftNames = new Set(sf.receiptNames || []);

  const filterConfigs = [
    {
      id: "statsAdvStores",
      title: "Negozi",
      allLabel: "Tutti i negozi",
      allCountLabel: "Tutti",
      gender: "m",
      draftSet: draftStores,
      options: storeEntries.map((st) => ({
        key: st.key,
        label: st.name,
        isNone: !!st.isNone,
        dotColor: (!st.isNone && storeHasColors(st)) ? st.bgColor : ""
      }))
    },
    {
      id: "statsAdvCats",
      title: "Reparti",
      allLabel: "Tutti i reparti",
      allCountLabel: "Tutti",
      gender: "m",
      searchMaxLength: 25,
      searchUppercase: true,
      draftSet: draftCats,
      options: catEntries.map((ct) => ({
        key: ct.key,
        label: ct.name,
        isNone: !!ct.isNone,
        dotColor: ""
      }))
    },
    {
      id: "statsAdvNames",
      title: "Nome spesa",
      allLabel: "Tutte le spese",
      allCountLabel: "Tutte",
      gender: "f",
      draftSet: draftNames,
      options: receiptNameEntries.map((nm) => ({
        key: nm.key,
        label: nm.label,
        isNone: !!nm.isNone,
        dotColor: "",
        count: nm.count
      }))
    }
  ];

  const countMatching = () => {
    let cnt = 0;
    for (const rec of resolvedReceipts) {
      const ev = evaluateReceipt(rec, {
        storeSet: draftStores,
        catSet: draftCats,
        nameSet: draftNames,
        checkDate: true,
        dateObj: df
      });
      if (ev) cnt++;
    }
    return cnt;
  };

  const buildDropdownGroupHtml = (cfg) => {
    const showSearch = cfg.options.length > 5;
    const searchMaxAttr = Number.isInteger(cfg.searchMaxLength) && cfg.searchMaxLength > 0 ? ` maxlength="${cfg.searchMaxLength}"` : "";
    const searchUpperAttr = cfg.searchUppercase ? ' autocapitalize="characters"' : "";
    const searchCls = cfg.searchUppercase ? "dd-search force-upper" : "dd-search";
    return `
      <div class="stats-adv-group" data-dd-group="${cfg.id}">
        <div class="stats-adv-group-head">
          <span class="stats-adv-label">${esc(cfg.title)}</span>
          <span class="muted small tnum" id="${cfg.id}Count"></span>
        </div>
        <div class="store-filter-wrap stats-adv-dd-wrap" data-stats-dd="${cfg.id}">
          <button type="button" class="store-filter-trigger stats-adv-dd-trigger" id="${cfg.id}Trigger" aria-haspopup="listbox" aria-expanded="false">
            <span class="filter-summary-txt" id="${cfg.id}Summary"></span>
            <span class="dd-chevron">${ICONS.chevronDown}</span>
          </button>
          <div class="store-filter-menu stats-adv-dd-menu" id="${cfg.id}Menu" role="listbox" aria-multiselectable="true" hidden>
            ${showSearch ? `
              <div class="dd-search-wrap">
                <input type="text" class="${searchCls}" placeholder="Cerca\u2026" autocomplete="off"${searchMaxAttr}${searchUpperAttr}>
                <button type="button" class="dd-clear" hidden aria-label="Cancella testo">\u00D7</button>
              </div>
            ` : ""}
            <div class="stats-adv-dd-list">
              <label class="stats-adv-dd-opt is-all">
                <input type="checkbox" class="cb-3d" data-dd-all="${cfg.id}">
                <span class="stats-adv-dd-opt-label">${esc(cfg.allLabel)}</span>
              </label>
              ${cfg.options.map((opt) => `
                <label class="stats-adv-dd-opt" data-dd-label="${esc(opt.label)}">
                  <input type="checkbox" class="cb-3d" data-dd-opt="${cfg.id}" value="${esc(opt.key)}">
                  <span class="stats-adv-dd-opt-label${opt.isNone ? " it" : ""}">
                    ${opt.dotColor ? `<span class="stats-chip-dot" style="background:${esc(opt.dotColor)}"></span>` : ""}
                    <span class="stats-adv-dd-opt-txt">${esc(opt.label)}</span>
                  </span>
                  ${Number.isFinite(opt.count) ? `<span class="stats-adv-dd-cnt tnum">${opt.count}</span>` : ""}
                </label>
              `).join("")}
              <div class="filter-empty-msg muted small" hidden>Nessun risultato.</div>
            </div>
            <div class="stats-adv-dd-foot">
              <button type="button" class="stats-adv-dd-clear-btn" data-dd-clear-sel="${cfg.id}">Deseleziona</button>
              <button type="button" class="stats-adv-dd-close-btn" data-dd-close="${cfg.id}">Chiudi</button>
            </div>
          </div>
        </div>
      </div>
    `;
  };

  const body = `<div class="stats-adv-sheet" id="statsAdvSheet">${filterConfigs.map(buildDropdownGroupHtml).join("")}</div>`;

  let syncAllDropdowns = () => {};

  modal("Filtri Statistiche", body, [
    {
      label: "Azzera",
      class: "btn-plain",
      action: () => {
        draftStores.clear();
        draftCats.clear();
        draftNames.clear();
        syncAllDropdowns();
      }
    },
    {
      id: "statsAdvApplyBtn",
      label: "Applica",
      class: "btn-primary",
      action: () => {
        sf.storeKeys = [...draftStores];
        sf.categoryKeys = [...draftCats];
        sf.receiptNames = [...draftNames];
        closeModal(false);
        onApply();
      }
    }
  ], { alignTop: true, blueHeader: true, stickyFooter: true, closeButton: true, backdropClose: false });

  const sheetEl = $("#statsAdvSheet");
  const applyBtn = $("#statsAdvApplyBtn");
  if (!sheetEl) return;

  const syncApplyBadge = () => {
    if (!applyBtn) return;
    const cnt = countMatching();
    applyBtn.innerHTML = `<span class="df-apply-inner"><span>Applica</span><span class="df-apply-badge tnum">${cnt}</span></span>`;
  };

  const closeMenu = (cfg) => {
    const trigger = $(`#${cfg.id}Trigger`);
    const menu = $(`#${cfg.id}Menu`);
    if (menu) menu.hidden = true;
    if (trigger) trigger.setAttribute("aria-expanded", "false");
  };

  const syncDropdownUI = (cfg) => {
    const n = cfg.draftSet.size;
    const countEl = $(`#${cfg.id}Count`);
    const trigger = $(`#${cfg.id}Trigger`);
    const summaryEl = $(`#${cfg.id}Summary`);
    const menu = $(`#${cfg.id}Menu`);
    if (!trigger || !menu) return;

    if (countEl) {
      if (n === 0) {
        countEl.textContent = cfg.allCountLabel;
      } else if (n === 1) {
        countEl.textContent = cfg.gender === "f" ? "1 selezionata" : "1 selezionato";
      } else {
        countEl.textContent = cfg.gender === "f" ? `${n} selezionate` : `${n} selezionati`;
      }
    }

    trigger.classList.toggle("has-filter", n > 0);
    if (summaryEl) {
      if (n === 0) {
        summaryEl.innerHTML = esc(cfg.allLabel);
      } else {
        const selectedOpts = cfg.options.filter((o) => cfg.draftSet.has(o.key));
        if (selectedOpts.length === 1) {
          const o = selectedOpts[0];
          const dot = o.dotColor ? `<span class="stats-chip-dot" style="background:${esc(o.dotColor)}"></span>` : "";
          summaryEl.innerHTML = `${dot}<span class="stats-adv-dd-summary-txt${o.isNone ? " it" : ""}">${esc(o.label)}</span>`;
        } else {
          summaryEl.innerHTML = `<span class="stats-adv-dd-summary-txt">${esc(selectedOpts.map((o) => o.label).join(", "))}</span>`;
        }
      }
    }

    const allCb = menu.querySelector(`[data-dd-all="${cfg.id}"]`);
    if (allCb) {
      allCb.checked = n === 0;
      allCb.closest(".stats-adv-dd-opt")?.classList.toggle("is-checked", n === 0);
    }

    menu.querySelectorAll(`[data-dd-opt="${cfg.id}"]`).forEach((cb) => {
      const isSel = cfg.draftSet.has(cb.value);
      cb.checked = isSel;
      cb.closest(".stats-adv-dd-opt")?.classList.toggle("is-checked", isSel);
    });

    const clearSelBtn = menu.querySelector(`[data-dd-clear-sel="${cfg.id}"]`);
    if (clearSelBtn) clearSelBtn.disabled = n === 0;
  };

  syncAllDropdowns = () => {
    for (const cfg of filterConfigs) syncDropdownUI(cfg);
    syncApplyBadge();
  };

  for (const cfg of filterConfigs) {
    const trigger = $(`#${cfg.id}Trigger`);
    const menu = $(`#${cfg.id}Menu`);
    if (!trigger || !menu) continue;

    const searchInp = menu.querySelector(".dd-search");
    const searchClr = menu.querySelector(".dd-clear");
    const allRow = menu.querySelector(".stats-adv-dd-opt.is-all");
    const optRows = [...menu.querySelectorAll(".stats-adv-dd-opt[data-dd-label]")];
    const emptyMsg = menu.querySelector(".filter-empty-msg");

    const maxLen = Number.isInteger(cfg.searchMaxLength) && cfg.searchMaxLength > 0 ? cfg.searchMaxLength : 0;
    if (searchInp && maxLen) searchInp.maxLength = maxLen;
    if (searchInp && cfg.searchUppercase) forceUppercaseInput(searchInp);

    const applySearch = () => {
      if (!searchInp) return;
      if (maxLen && searchInp.value.length > maxLen) {
        searchInp.value = searchInp.value.slice(0, maxLen);
      }
      const q = searchNorm(searchInp.value || "");
      if (searchClr) searchClr.hidden = !searchInp.value;
      if (allRow) allRow.hidden = !!q;
      let visible = 0;
      for (const row of optRows) {
        const match = !q || searchNorm(row.dataset.ddLabel || "").includes(q);
        row.hidden = !match;
        if (match) visible++;
      }
      if (emptyMsg) emptyMsg.hidden = !q || visible > 0;
    };

    if (searchInp) {
      searchInp.addEventListener("input", applySearch);
      searchInp.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.keyCode === 13) {
          e.preventDefault();
          searchInp.blur();
          releaseModalKeyboard();
        }
      });
    }
    if (searchClr && searchInp) {
      searchClr.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        searchInp.value = "";
        applySearch();
        searchInp.focus();
      });
    }

    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = menu.hidden;
      for (const other of filterConfigs) {
        if (other.id !== cfg.id) closeMenu(other);
      }
      if (willOpen) {
        if (searchInp && searchInp.value) {
          searchInp.value = "";
          applySearch();
        }
        menu.hidden = false;
        trigger.setAttribute("aria-expanded", "true");
      } else {
        closeMenu(cfg);
      }
    });

    const allCb = menu.querySelector(`[data-dd-all="${cfg.id}"]`);
    allCb?.addEventListener("change", () => {
      if (allCb.checked) {
        cfg.draftSet.clear();
      } else if (cfg.draftSet.size === 0) {
        allCb.checked = true;
      }
      syncDropdownUI(cfg);
      syncApplyBadge();
    });

    menu.querySelectorAll(`[data-dd-opt="${cfg.id}"]`).forEach((cb) => {
      cb.addEventListener("change", () => {
        if (cb.checked) cfg.draftSet.add(cb.value);
        else cfg.draftSet.delete(cb.value);
        syncDropdownUI(cfg);
        syncApplyBadge();
      });
    });

    menu.querySelector(`[data-dd-clear-sel="${cfg.id}"]`)?.addEventListener("click", (e) => {
      e.stopPropagation();
      cfg.draftSet.clear();
      syncDropdownUI(cfg);
      syncApplyBadge();
    });

    menu.querySelector(`[data-dd-close="${cfg.id}"]`)?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (document.activeElement instanceof HTMLElement && menu.contains(document.activeElement)) {
        document.activeElement.blur();
      }
      closeMenu(cfg);
    });
  }

  syncAllDropdowns();
}
