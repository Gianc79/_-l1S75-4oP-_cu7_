// Picker unificato riutilizzabile per selezionare o creare articoli (Lista, Sostituzione, Reparto)
import { ICONS } from "./data.js";
import { $, buildPriceLookup, displayUnit, esc, filterBySearch, fitSingleLineTitles, moneyPerUnit, productDisplayParts, productInStore, productSearchText, storeChipHtml, storeHasColors } from "./calculations.js";
import { allCategoriesSorted, allProductsSorted, allStoresSorted, getAll } from "./storage.js";
import { attachSearchClear, closeModal, modal, singleFilterHtml, updateSingleFilterUI, wireSingleFilter } from "./ui.js";

export async function openProductPickerModal(opts = {}) {
  const {
    title = "Seleziona articolo",
    initialStoreId = "all",
    initialCategoryId = "all",
    showStoreFilter = true,
    showCategoryFilter = true,
    excludeProductIds = new Set(),
    inListProductIds = new Set(),
    createNewLabel = "Crea nuovo articolo",
    onSelect,
    onCreateNew,
    onClose
  } = opts;

  const [products, storesList, cats, assoc, prices] = await Promise.all([
    allProductsSorted(),
    allStoresSorted(),
    allCategoriesSorted(),
    getAll("productStores"),
    getAll("productPrices")
  ]);

  const cMap = Object.fromEntries(cats.map((c) => [c.id, c]));
  const priceLookup = buildPriceLookup(prices);
  const storeSetByProduct = new Map();
  for (const a of assoc) {
    let set = storeSetByProduct.get(a.productId);
    if (!set) { set = new Set(); storeSetByProduct.set(a.productId, set); }
    set.add(a.storeId);
  }

  let selectedStore = initialStoreId || "all";
  let selectedCat = initialCategoryId || "all";
  let query = "";

  const storeOpts = storesList.map((s) => ({
    id: s.id,
    label: s.name,
    html: storeHasColors(s) ? storeChipHtml(s) : ""
  }));
  const catOpts = [{ id: "__none__", label: "Senza reparto", html: '<span class="it">Senza reparto</span>' }]
    .concat(cats.map((c) => ({ id: c.id, label: c.name })));

  const filtersHtml = (showStoreFilter || showCategoryFilter)
    ? `<div class="picker-filters">
        ${showStoreFilter ? singleFilterHtml({ id: "pickerStoreFilter", allLabel: "Tutti i negozi", options: storeOpts, selectedValue: selectedStore, searchUppercase: true }) : ""}
        ${showCategoryFilter ? singleFilterHtml({ id: "pickerCatFilter", allLabel: "Tutti i reparti", options: catOpts, selectedValue: selectedCat, searchUppercase: true }) : ""}
      </div>`
    : "";

  const body = `<div class="picker-shell">
    <div class="picker-top">
      <div class="search-wrap">
        <input type="search" id="pickerSearch" class="search-input" maxlength="25" placeholder="Cerca articolo o marca\u2026" autocomplete="off">
      </div>
      ${filtersHtml}
      ${onCreateNew ? `<button type="button" class="btn btn-secondary btn-block picker-create-btn" id="pickerCreateBtn">${ICONS.plus} <span id="pickerCreateLabel">${esc(createNewLabel)}</span></button>` : ""}
    </div>
    <div class="picker-list" id="pickerList"></div>
  </div>`;

  modal(title, body, [], {
    alignTop: true,
    blueHeader: true,
    stickyFooter: true,
    closeButton: true,
    backdropClose: false,
    onClose
  });

  const searchInp = $("#pickerSearch");
  const listEl = $("#pickerList");
  const createBtn = $("#pickerCreateBtn");
  const createLbl = $("#pickerCreateLabel");

  const getFiltered = () => {
    let list = products.filter((p) => !excludeProductIds.has(p.id));
    if (showStoreFilter && selectedStore !== "all") {
      list = selectedStore === "__none__"
        ? list.filter((p) => !storeSetByProduct.has(p.id))
        : list.filter((p) => storeSetByProduct.get(p.id)?.has(selectedStore));
    }
    if (showCategoryFilter && selectedCat !== "all") {
      if (selectedCat === "__none__") list = list.filter((p) => !p.categoryId || !cMap[p.categoryId]);
      else list = list.filter((p) => p.categoryId === selectedCat);
    }
    if (query.trim()) {
      list = filterBySearch(list, query, productSearchText);
    }
    return list;
  };

  const paint = () => {
    const qTrim = query.trim();
    if (createLbl) {
      createLbl.textContent = qTrim ? `Crea \u00AB${qTrim}\u00BB` : createNewLabel;
    }
    const items = getFiltered();
    if (!items.length) {
      listEl.innerHTML = `<div class="empty">${products.length ? "Nessun articolo corrisponde ai filtri." : "Il catalogo \xE8 ancora vuoto. Crea il primo articolo qui sopra."}</div>`;
      return;
    }
    listEl.innerHTML = items.map((p) => {
      const dp = productDisplayParts(p);
      const cat = p.categoryId ? cMap[p.categoryId] : null;
      const inList = inListProductIds.has(p.id);
      const pr = selectedStore !== "all" && selectedStore !== "__none__"
        ? priceLookup.get(`${p.id}|${selectedStore}`)
        : null;
      const unitCls = dp.isSfuso ? "picker-unit sfuso-unit-orange" : "picker-unit";
      return `<button type="button" class="picker-row prod-card-row${inList ? " is-in-list" : ""}" data-pick-id="${p.id}"${inList ? " disabled" : ""}>
        <div class="picker-row-main">
          <div class="picker-row-title prod-row-title-1line">${dp.titleHtml}</div>
          <div class="picker-row-brand brand-bold-blue">${dp.brand ? esc(dp.brand) : "&nbsp;"}</div>
          <div class="picker-row-cat">${cat ? esc(cat.name) : '<span class="it">Senza reparto</span>'}</div>
        </div>
        <div class="picker-row-right">
          ${inList ? '<span class="picker-in-list-tag">In lista</span>' : `<span class="${unitCls}">${esc(displayUnit(p))}</span>`}
          ${pr ? `<span class="picker-price tnum">${esc(moneyPerUnit(pr.amountMinor, p))}</span>` : ""}
        </div>
      </button>`;
    }).join("");

    fitSingleLineTitles(listEl);

    listEl.querySelectorAll("[data-pick-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const prod = products.find((x) => x.id === btn.dataset.pickId);
        if (!prod || !onSelect) return;
        closeModal(false);
        await onSelect(prod, {
          selectedStore: selectedStore !== "all" && selectedStore !== "__none__" ? selectedStore : null,
          selectedCategory: selectedCat !== "all" && selectedCat !== "__none__" ? selectedCat : null
        });
      });
    });
  };

  if (showStoreFilter) {
    wireSingleFilter("pickerStoreFilter", {
      searchUppercase: true,
      onSelect: (val) => {
        selectedStore = val || "all";
        updateSingleFilterUI("pickerStoreFilter", { allLabel: "Tutti i negozi", options: storeOpts, selectedValue: selectedStore });
        paint();
      }
    });
  }
  if (showCategoryFilter) {
    wireSingleFilter("pickerCatFilter", {
      searchUppercase: true,
      onSelect: (val) => {
        selectedCat = val || "all";
        updateSingleFilterUI("pickerCatFilter", { allLabel: "Tutti i reparti", options: catOpts, selectedValue: selectedCat });
        paint();
      }
    });
  }

  attachSearchClear(searchInp, () => {
    query = "";
    paint();
  });
  searchInp.addEventListener("input", () => {
    query = searchInp.value.slice(0, 25);
    paint();
  });

  createBtn?.addEventListener("click", async () => {
    const prefillName = query.trim();
    closeModal(false);
    await onCreateNew(prefillName, {
      selectedStore: selectedStore !== "all" && selectedStore !== "__none__" ? selectedStore : null,
      selectedCategory: selectedCat !== "all" && selectedCat !== "__none__" ? selectedCat : null
    });
  });

  paint();
}
