// Picker unificato riutilizzabile per selezionare o creare articoli (Lista, Sostituzione, Reparto)
import { ICONS, SVG_FILTER_CLEAR } from "./data.js";
import { $, buildPriceLookup, computeListItemPricing, displayUnit, esc, filterBySearch, fitSingleLineTitles, moneyPerUnit, productAutocompleteCandidates, productDisplayParts, productSearchText, storeChipHtml, storeHasColors } from "./calculations.js";
import { activeItems, allCategoriesSorted, allProductsSorted, allStoresSorted, getAll, settings } from "./storage.js";
import { attachSearchAutocomplete, attachSearchClear, closeModal, modal, singleFilterHtml, updateSingleFilterUI, wireSingleFilter } from "./ui.js";

export async function openProductPickerModal(opts = {}) {
  const {
    title = "Seleziona articolo",
    initialStoreId = "all",
    initialCategoryId = "all",
    initialQuery = "",
    showStoreFilter = true,
    showCategoryFilter = true,
    excludeProductIds = new Set(),
    inListProductIds = new Set(),
    createNewLabel = "Crea nuovo articolo",
    keepOpenOnSelect = false,
    onSelect,
    onCreateNew,
    onClose,
    onFilterChange,
    instant = false
  } = opts;

  const [products, storesList, cats, assoc, prices, stg, listItems] = await Promise.all([
    allProductsSorted(),
    allStoresSorted(),
    allCategoriesSorted(),
    getAll("productStores"),
    getAll("productPrices"),
    settings(),
    activeItems()
  ]);

  const cMap = Object.fromEntries(cats.map((c) => [c.id, c]));
  const priceLookup = buildPriceLookup(prices);
  const storeSetByProduct = new Map();
  for (const a of assoc) {
    let set = storeSetByProduct.get(a.productId);
    if (!set) { set = new Set(); storeSetByProduct.set(a.productId, set); }
    set.add(a.storeId);
  }
  const listItemsByProduct = new Map();
  for (const it of listItems) {
    let arr = listItemsByProduct.get(it.productId);
    if (!arr) { arr = []; listItemsByProduct.set(it.productId, arr); }
    arr.push(it);
  }

  let selectedStore = initialStoreId || "all";
  if (selectedStore !== "all" && selectedStore !== "__none__" && !storesList.some((s) => s.id === selectedStore)) {
    selectedStore = "all";
  }
  let selectedCat = initialCategoryId || "all";
  if (selectedCat !== "all" && selectedCat !== "__none__" && !cMap[selectedCat]) {
    selectedCat = "all";
  }
  let query = String(initialQuery || "").slice(0, 25);

  const notifyFilterChange = () => {
    if (typeof onFilterChange === "function") {
      onFilterChange({ store: selectedStore, cat: selectedCat, query });
    }
  };
  notifyFilterChange();

  const storeOpts = storesList.map((s) => ({
    id: s.id,
    label: s.name,
    html: storeHasColors(s) ? storeChipHtml(s) : ""
  }));
  const catOpts = [{ id: "__none__", label: "Senza reparto", html: '<span class="it">Senza reparto</span>' }]
    .concat(cats.map((c) => ({ id: c.id, label: c.name })));

  const hasInitFilter = (showStoreFilter && selectedStore !== "all") || (showCategoryFilter && selectedCat !== "all") || !!query.trim();
  const filtersHtml = (showStoreFilter || showCategoryFilter)
    ? `<div class="filters-box-stacked picker-filters-box">
        <div class="filters-stack-col">
          ${showStoreFilter ? singleFilterHtml({ id: "pickerStoreFilter", allLabel: "Tutti i negozi", options: storeOpts, selectedValue: selectedStore, searchUppercase: true }) : ""}
          ${showCategoryFilter ? singleFilterHtml({ id: "pickerCatFilter", allLabel: "Tutti i reparti", options: catOpts, selectedValue: selectedCat, searchMaxLength: 25, searchUppercase: true }) : ""}
        </div>
        <button type="button" class="icon-btn-subtle filters-reset-btn${hasInitFilter ? "" : " dim"}" id="resetPickerFiltersBtn" ${hasInitFilter ? "" : "disabled"} aria-label="Azzera filtri" title="Azzera filtri">${SVG_FILTER_CLEAR}</button>
      </div>`
    : "";

  const body = `<div class="picker-shell">
    <div class="picker-top">
      <div class="search-wrap">
        <input type="search" id="pickerSearch" class="search-input" maxlength="25" placeholder="Cerca articolo o marca\u2026" value="${esc(query)}" autocomplete="off">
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
    keepModalOnClose: typeof onClose === "function",
    onClose,
    instant: !!instant
  });

  const searchInp = $("#pickerSearch");
  const listEl = $("#pickerList");
  const createBtn = $("#pickerCreateBtn");
  const createLbl = $("#pickerCreateLabel");
  const resetBtn = $("#resetPickerFiltersBtn");

  const getBaseProducts = () => {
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
    return list;
  };

  const getFiltered = () => {
    let list = getBaseProducts();
    if (query.trim()) {
      list = filterBySearch(list, query, productSearchText);
    }
    return list;
  };

  const paint = () => {
    const qTrim = query.trim();
    const activeFilter = (showStoreFilter && selectedStore !== "all") || (showCategoryFilter && selectedCat !== "all") || !!qTrim;
    if (resetBtn) {
      resetBtn.disabled = !activeFilter;
      resetBtn.classList.toggle("dim", !activeFilter);
    }
    if (createLbl) {
      createLbl.textContent = qTrim ? `Crea \u00AB${qTrim}\u00BB` : createNewLabel;
    }
    const items = getFiltered();
    if (!items.length) {
      listEl.innerHTML = `<div class="empty">${products.length ? "Nessun articolo corrisponde ai filtri." : "Il catalogo \xE8 ancora vuoto. Crea il primo articolo qui sopra."}</div>`;
      return;
    }

    const effectiveStoreId = selectedStore === "__none__"
      ? null
      : (selectedStore !== "all" ? selectedStore : (stg.defaultStoreId || null));

    listEl.innerHTML = items.map((p) => {
      const dp = productDisplayParts(p);
      const cat = p.categoryId ? cMap[p.categoryId] : null;
      const du = displayUnit(p);
      const inList = inListProductIds.has(p.id);
      const pr = effectiveStoreId ? priceLookup.get(`${p.id}|${effectiveStoreId}`) : null;
      const listPriceText = pr ? moneyPerUnit(pr.amountMinor, p) : "N/D";

      const prodItems = listItemsByProduct.get(p.id) || [];
      let promoUnitMinor = null;
      if (prodItems.length) {
        const matchingItems = effectiveStoreId
          ? prodItems.filter((it) => it.storeId === effectiveStoreId)
          : prodItems;
        const checkItems = matchingItems.length ? matchingItems : prodItems;
        for (const it of checkItems) {
          const pricing = computeListItemPricing(it, priceLookup);
          if (pricing.isPromo && pricing.effectiveUnitPriceMinor !== null) {
            promoUnitMinor = pricing.effectiveUnitPriceMinor;
            break;
          }
        }
      }

      return `<div class="list-row prod-card-row${inList ? " is-in-list" : ""}">
        <button type="button" class="row-button prod-card-btn" data-pick-id="${p.id}"${inList ? " disabled" : ""}>
          <div class="prod-card-body-row prod-card-head-row">
            <div class="row-main-line prod-row-title-1line">${dp.titleHtml}</div>
            <div class="prod-right-unit${dp.isSfuso ? " sfuso-unit-orange" : ""}">${esc(du)}</div>
          </div>
          <div class="prod-card-body-row">
            <div class="prod-row-brand brand-bold-blue">${dp.brand ? esc(dp.brand) : "&nbsp;"}</div>
          </div>
          <div class="prod-card-body-row">
            <div class="prod-row-cat">${cat ? esc(cat.name) : '<span class="it">Senza reparto</span>'}</div>
            <div class="prod-right-price-wrap">
              ${promoUnitMinor !== null ? `<span class="promo-price-badge tnum">${esc(moneyPerUnit(promoUnitMinor, p))}</span>` : ""}
              <span class="prod-right-price tnum${pr ? "" : " is-nd"}${promoUnitMinor !== null ? " is-struck" : ""}">${esc(listPriceText)}</span>
            </div>
          </div>
        </button>
      </div>`;
    }).join("");

    fitSingleLineTitles(listEl);
    requestAnimationFrame(() => fitSingleLineTitles(listEl));

    listEl.querySelectorAll("[data-pick-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const prod = products.find((x) => x.id === btn.dataset.pickId);
        if (!prod || !onSelect) return;
        if (!keepOpenOnSelect) closeModal(false);
        await onSelect(prod, {
          selectedStore: selectedStore !== "all" && selectedStore !== "__none__" ? selectedStore : null,
          selectedCategory: selectedCat !== "all" && selectedCat !== "__none__" ? selectedCat : null
        });
      });
    });
  };

  let pickerAc = { hide() {} };

  if (showStoreFilter) {
    wireSingleFilter("pickerStoreFilter", {
      searchUppercase: true,
      onSelect: (val) => {
        selectedStore = val || "all";
        updateSingleFilterUI("pickerStoreFilter", { allLabel: "Tutti i negozi", options: storeOpts, selectedValue: selectedStore });
        notifyFilterChange();
        pickerAc.hide();
        paint();
      }
    });
  }
  if (showCategoryFilter) {
    wireSingleFilter("pickerCatFilter", {
      searchMaxLength: 25,
      searchUppercase: true,
      onSelect: (val) => {
        selectedCat = val || "all";
        updateSingleFilterUI("pickerCatFilter", { allLabel: "Tutti i reparti", options: catOpts, selectedValue: selectedCat });
        notifyFilterChange();
        pickerAc.hide();
        paint();
      }
    });
  }

  resetBtn?.addEventListener("click", () => {
    selectedStore = "all";
    selectedCat = "all";
    query = "";
    if (searchInp) {
      searchInp.value = "";
      const clr = searchInp.parentElement?.querySelector(".search-clear");
      if (clr) clr.hidden = true;
    }
    notifyFilterChange();
    pickerAc.hide();
    if (showStoreFilter) updateSingleFilterUI("pickerStoreFilter", { allLabel: "Tutti i negozi", options: storeOpts, selectedValue: "all" });
    if (showCategoryFilter) updateSingleFilterUI("pickerCatFilter", { allLabel: "Tutti i reparti", options: catOpts, selectedValue: "all" });
    paint();
  });

  attachSearchClear(searchInp, () => {
    query = "";
    notifyFilterChange();
    pickerAc.hide();
    paint();
  });
  searchInp.addEventListener("input", () => {
    query = searchInp.value.slice(0, 25);
    notifyFilterChange();
    paint();
  });
  pickerAc = attachSearchAutocomplete(searchInp, {
    maxLength: 25,
    getCandidates: () => productAutocompleteCandidates(getBaseProducts()),
    onApply: (val) => {
      query = val;
      notifyFilterChange();
      paint();
    }
  });

  createBtn?.addEventListener("click", async () => {
    const prefillName = query.trim();
    await onCreateNew(prefillName, {
      selectedStore: selectedStore !== "all" && selectedStore !== "__none__" ? selectedStore : null,
      selectedCategory: selectedCat !== "all" && selectedCat !== "__none__" ? selectedCat : null
    });
    closeModal(false, { immediate: true, skipScrollRestore: true });
  });

  paint();
}
