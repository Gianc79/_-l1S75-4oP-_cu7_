// Router centrale v. 1.93: gestisce le 4 viste principali (Lista, Catalogo, Archivio, Stats) e le 5 sottopagine
import { state } from "./state.js";
import { $ } from "./calculations.js";
import { updateFloatingAddButton, updateNav, updateScrollTopButton } from "./ui.js";
import { renderList } from "./shoppingList.js";
import { renderCatalog } from "./catalog.js";
import { renderArchive, renderArchiveWizard, renderReceiptDetail } from "./archive.js";
import { renderStats } from "./stats.js";
import { renderStoreDetail } from "./stores.js";
import { renderCategoryDetail } from "./categories.js";
import { renderProductForm } from "./products.js";

export async function render() {
  updateNav();
  updateFloatingAddButton();

  const footer = $("#listFooter");
  if (footer) footer.classList.toggle("hidden", state.page !== "list");

  const page = state.page || "list";
  if (page === "list") await renderList();
  else if (page === "catalog") await renderCatalog();
  else if (page === "archive") await renderArchive();
  else if (page === "stats") await renderStats();
  else if (page === "storeDetail") await renderStoreDetail(state.manageStoreId);
  else if (page === "categoryDetail") await renderCategoryDetail(state.detailCategoryId);
  else if (page === "productForm") await renderProductForm();
  else if (page === "receiptDetail") await renderReceiptDetail(state.detailReceiptId);
  else if (page === "archiveWizard") await renderArchiveWizard();
  else {
    state.page = "list";
    await renderList();
  }

  if (state.pendingScrollTop) {
    state.pendingScrollTop = false;
    window.scrollTo({ top: 0, behavior: "auto" });
  }
  updateScrollTopButton();
}
