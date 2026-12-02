// Stato applicativo condiviso in memoria (v. 1.94)
import { CART_CELEBRATION_DATA_URI } from "./data.js";

export const state = {
  CART_CELEBRATION_IMG: CART_CELEBRATION_DATA_URI,
  db: undefined,
  page: "list",
  catalogTab: "categories", // "categories" | "stores" | "products"
  archiveTab: "receipts",
  selectedStore: "all",
  selectedStores: ["all"],
  selectedCategory: "all",
  editingProductId: null,
  productReturnPage: "catalog",
  productReturnCategoryId: null,
  productReturnFn: null,
  productFormOpts: null,
  manageStoreId: null,
  detailCategoryId: null,
  detailReceiptId: null,
  detailReceiptState: null,
  archiveWizardReturnPage: "list",
  archiveWizardCancelFn: null,
  routeStoreId: null,
  routeDragId: null,
  celebrationShownFor: "",
  listSearch: "",
  currentModal: null,
  currentModalKeep: false,
  activeConfirmOverlayDismiss: null,
  toastTimer: null,
  toastDismissTimer: null,
  undoTimer: null,
  pageStack: [],
  filterOutsideHandler: null,
  addItemViewState: { store: "all", cat: "all", query: "", scrollTop: 0 },
  productsView: { q: "", cat: "all", store: "all" },
  catState: null,
  catDetailQuery: "",
  catsSearchQuery: "",
  storesSearchQuery: "",
  storesSelectedFilter: "all",
  archiveFilters: {
    storeFilter: "all",
    searchField: "receipt",
    searchQuery: "",
    dateFilter: { mode: "all", month: "", from: "", to: "", day: "" }
  },
  statsFilters: {
    period: "month", // "month" | "quarter" | "year" | "all"
    storeKey: "all",
    queryProductId: "",
    queryProductSearch: ""
  },
  catScrollY: 0,
  listScrollY: 0,
  restoreListScroll: false,
  activeModalViewportCleanup: null,
  activeModalCloseTimer: null,
  ghostClickShieldCleanup: null,
  pendingScrollTop: false,
  topBtnTimer: null
};
