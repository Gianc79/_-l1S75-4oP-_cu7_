// Stato applicativo condiviso in memoria (v. 1.94)
import { CART_CELEBRATION_DATA_URI } from "./data.js";

export const state = {
  CART_CELEBRATION_IMG: CART_CELEBRATION_DATA_URI,
  db: undefined,
  page: "list",
  catalogTab: "stores", // "stores" | "categories" | "products"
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
  detailReceiptDraft: null,
  detailReceiptLeaveGuard: null,
  receiptPickerViewState: { store: "all", cat: "all", query: "" },
  archiveWizardReturnPage: "list",
  archiveWizardCancelFn: null,
  pendingArchiveQueue: null,
  routeStoreId: null,
  routeDragId: null,
  celebrationShownFor: "",
  listSearch: "",
  currentModal: null,
  currentModalKeep: false,
  activeConfirmOverlayDismiss: null,
  activeBulkSelectCancel: null,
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
    dateFilter: { mode: "all", month: "", from: "", to: "", day: "" },
    receiptNames: [],
    storeKeys: [],
    categoryKeys: [],
    brandKeys: [],
    productKeys: [],
    adjustmentKeys: []
  },
  statsFilters: {
    tab: "overview", // "overview" | "breakdown" | "prices"
    dateFilter: { mode: "all", month: "", from: "", to: "", day: "" },
    receiptNames: [],
    storeKeys: [],
    categoryKeys: [],
    brandKeys: [],
    productKeys: [],
    adjustmentKeys: [],
    monthlyView: "chart", // "chart" | "list"
    summaryPeriod: "monthly", // "monthly" | "weekly"
    selectedMonthKey: "",
    selectedWeekKey: "",
    storeSortMetric: "spent", // "spent" | "count" | "items"
    deptSortMetric: "spent", // "spent" | "count" | "items"
    showAllCats: false,
    priceRespectFilters: false,
    priceListTab: "top", // "top" | "favorites"
    queryProductId: "",
    queryProductSearch: "",
    selectedPricePointIdx: -1
  },
  catScrollY: 0,
  listScrollY: 0,
  restoreListScroll: false,
  archiveScrollY: 0,
  restoreArchiveScroll: false,
  activeModalViewportCleanup: null,
  activeModalCloseTimer: null,
  ghostClickShieldCleanup: null,
  pendingScrollTop: false,
  topBtnTimer: null
};
