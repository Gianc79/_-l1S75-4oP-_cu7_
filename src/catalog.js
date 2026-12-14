// Hub Catalogo unificato: Articoli | Negozi | Reparti
import { state } from "./state.js";
import { $, filterBySearch, formatCompactTabCount, productSearchText } from "./calculations.js";
import { getAll } from "./storage.js";
import { updateHeader } from "./ui.js";
import { renderProductsSection } from "./products.js";
import { renderStoresSection } from "./stores.js";
import { renderCategoriesSection } from "./categories.js";

export async function renderCatalog() {
  updateHeader();
  const [prods, storesList, cats, productStores] = await Promise.all([
    getAll("products"),
    getAll("stores"),
    getAll("categories"),
    getAll("productStores")
  ]);

  const tab = ["stores", "categories", "products"].includes(state.catalogTab) ? state.catalogTab : "stores";
  state.catalogTab = tab;

  const sortedCats = [...cats].sort((a, b) => a.name.localeCompare(b.name, "it", { sensitivity: "base" }));
  const sortedStores = [...storesList].sort((a, b) => a.name.localeCompare(b.name, "it", { sensitivity: "base" }));
  const sortedProds = [...prods].sort((a, b) => a.name.localeCompare(b.name, "it", { sensitivity: "base" }));
  const preloaded = { products: sortedProds, storesList: sortedStores, cats: sortedCats, productStores };

  if (state.productsView.store !== "all" && state.productsView.store !== "__none__" && !sortedStores.some((s) => s.id === state.productsView.store)) {
    state.productsView.store = "all";
  }
  if (state.productsView.cat !== "all" && state.productsView.cat !== "__none__" && !sortedCats.some((c) => c.id === state.productsView.cat)) {
    state.productsView.cat = "all";
  }
  const storeSetByProduct = new Map();
  for (const a of productStores) {
    let set = storeSetByProduct.get(a.productId);
    if (!set) { set = new Set(); storeSetByProduct.set(a.productId, set); }
    set.add(a.storeId);
  }
  const catIdSet = new Set(sortedCats.map((c) => c.id));
  let filteredProds = sortedProds;
  if (state.productsView.store !== "all") {
    filteredProds = state.productsView.store === "__none__"
      ? filteredProds.filter((p) => !storeSetByProduct.has(p.id))
      : filteredProds.filter((p) => storeSetByProduct.get(p.id)?.has(state.productsView.store));
  }
  if (state.productsView.cat !== "all") {
    filteredProds = state.productsView.cat === "__none__"
      ? filteredProds.filter((p) => !p.categoryId || !catIdSet.has(p.categoryId))
      : filteredProds.filter((p) => p.categoryId === state.productsView.cat);
  }
  if ((state.productsView.q || "").trim()) {
    filteredProds = filterBySearch(filteredProds, state.productsView.q, productSearchText);
  }

  const prodCountFmt = formatCompactTabCount(filteredProds.length);

  $("#appMain").innerHTML = `
    <div class="hub-page">
      <div class="seg-control catalog-seg-control" role="tablist" aria-label="Sezioni del catalogo">
        <button type="button" role="tab" class="seg-btn${tab === "stores" ? " active" : ""}" aria-selected="${tab === "stores"}" data-cat-tab="stores">
          <span>Negozi</span><span class="seg-count tnum">${storesList.length}</span>
        </button>
        <button type="button" role="tab" class="seg-btn${tab === "categories" ? " active" : ""}" aria-selected="${tab === "categories"}" data-cat-tab="categories">
          <span>Reparti</span><span class="seg-count tnum">${cats.length}</span>
        </button>
        <button type="button" role="tab" class="seg-btn${tab === "products" ? " active" : ""}" aria-selected="${tab === "products"}" data-cat-tab="products">
          <span>Articoli</span><span class="seg-count tnum${prodCountFmt.isCompact ? " is-compact" : ""}">${prodCountFmt.text}</span>
        </button>
      </div>
      <div id="catalogTabBody"></div>
    </div>
  `;

  const host = $("#catalogTabBody");
  let tabRenderSeq = 0;

  const renderActiveTab = async (targetTab) => {
    state.activeBulkSelectCancel = null;
    const seq = ++tabRenderSeq;
    if (targetTab === "products") await renderProductsSection(host, preloaded, () => seq === tabRenderSeq);
    else if (targetTab === "stores") await renderStoresSection(host, preloaded);
    else await renderCategoriesSection(host, preloaded);
  };

  const tabBtns = [...document.querySelectorAll("[data-cat-tab]")];
  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.catTab;
      if (next === state.catalogTab) return;
      state.catalogTab = next;
      tabBtns.forEach((b) => {
        const isAct = b === btn;
        b.classList.toggle("active", isAct);
        b.setAttribute("aria-selected", String(isAct));
      });
      renderActiveTab(next);
    });
  });

  await renderActiveTab(tab);
}
