// Hub Catalogo unificato: Articoli | Negozi | Reparti
import { state } from "./state.js";
import { $ } from "./calculations.js";
import { getAll } from "./storage.js";
import { updateHeader } from "./ui.js";
import { renderProductsSection } from "./products.js";
import { renderStoresSection } from "./stores.js";
import { renderCategoriesSection } from "./categories.js";

export async function renderCatalog() {
  updateHeader();
  const [prods, storesList, cats] = await Promise.all([
    getAll("products"),
    getAll("stores"),
    getAll("categories")
  ]);

  const tab = ["categories", "stores", "products"].includes(state.catalogTab) ? state.catalogTab : "categories";
  state.catalogTab = tab;

  const sortedCats = [...cats].sort((a, b) => a.name.localeCompare(b.name, "it", { sensitivity: "base" }));
  const sortedStores = [...storesList].sort((a, b) => a.name.localeCompare(b.name, "it", { sensitivity: "base" }));
  const sortedProds = [...prods].sort((a, b) => a.name.localeCompare(b.name, "it", { sensitivity: "base" }));
  const preloaded = { products: sortedProds, storesList: sortedStores, cats: sortedCats };

  $("#appMain").innerHTML = `
    <div class="hub-page">
      <div class="seg-control catalog-seg-control" role="tablist" aria-label="Sezioni del catalogo">
        <button type="button" role="tab" class="seg-btn${tab === "categories" ? " active" : ""}" aria-selected="${tab === "categories"}" data-cat-tab="categories">
          <span>Reparti</span><span class="seg-count tnum">${cats.length}</span>
        </button>
        <button type="button" role="tab" class="seg-btn${tab === "stores" ? " active" : ""}" aria-selected="${tab === "stores"}" data-cat-tab="stores">
          <span>Negozi</span><span class="seg-count tnum">${storesList.length}</span>
        </button>
        <button type="button" role="tab" class="seg-btn${tab === "products" ? " active" : ""}" aria-selected="${tab === "products"}" data-cat-tab="products">
          <span>Articoli</span><span class="seg-count tnum">${prods.length}</span>
        </button>
      </div>
      <div id="catalogTabBody"></div>
    </div>
  `;

  const host = $("#catalogTabBody");
  let tabRenderSeq = 0;

  const renderActiveTab = async (targetTab) => {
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
