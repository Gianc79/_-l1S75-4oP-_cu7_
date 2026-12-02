// Costanti statiche, unità di misura, palette colori, icone SVG uniformi e guida v. 1.97

export const CART_CELEBRATION_DATA_URI = "./CarrelloSpesa.webp";
export const APP_NAME = "SpesaSuMisura";
export const APP_VERSION = "1.97";
export const MAX_SAVED_LISTS = 10;
export const DB_NAME = "spesaSuMisuraDB";
export const DB_VERSION = 3;

export const stores = [
  "categories",
  "products",
  "stores",
  "storeCategoryRoutes",
  "productStores",
  "productPrices",
  "shoppingLists",
  "shoppingListItems",
  "settings",
  "tombstones",
  "meta",
  "savedLists",
  "archivedReceipts"
];

export const PROD_NAME_MAX = 25;
export const PROD_BRAND_MAX = 20;
export const PROD_WEIGHT_UNITS = ["kg", "g"];
export const PROD_VOLUME_UNITS = ["lt", "cl", "ml"];
export const PROD_LENGTH_UNITS = ["m", "cm"];
export const PROD_CONFEZIONE_UNITS = ["kg", "g", "m", "cm", "lt", "cl", "ml", "pz"];
export const PROD_SFUSO_UNITS = ["kg", "lt", "m", "pz"];
export const DEFAULT_SETTINGS = { id: "main", defaultStoreId: null, currency: "EUR" };

// Set di icone lineari uniformi (stroke 1.9-2.1, stile coerente in tutta l'app)
export const ICONS = {
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  plusCircle: '<svg class="btn-plus-ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9.2"/><path d="M12 8v8M8 12h8"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  undo: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5v5h5"/><path d="M5.2 14a7 7 0 1 0 1.8-7.3L4 10"/></svg>',
  closeCircle: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9.2"/><path d="M8.8 8.8l6.4 6.4M15.2 8.8l-6.4 6.4"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6.8h15"/><path d="M9.3 6.8V5.1A1.6 1.6 0 0 1 10.9 3.5h2.2a1.6 1.6 0 0 1 1.6 1.6v1.7"/><path d="M6.4 6.8l.9 12.1a1.8 1.8 0 0 0 1.8 1.6h5.8a1.8 1.8 0 0 0 1.8-1.6l.9-12.1"/><path d="M10 10.6v6.2M14 10.6v6.2"/></svg>',
  pencil: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4.2L19.5 8.7a2.1 2.1 0 0 0-3-3L5.2 17 4 20z"/><path d="M14.5 7.5l3 3"/></svg>',
  replace: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 7.7A7 7 0 0 1 19 12"/><path d="M16.4 9.7L19 12.4L21.6 9.7"/><path d="M17.5 16.3A7 7 0 0 1 5 12"/><path d="M2.4 14.3L5 11.6L7.6 14.3"/></svg>',
  filterClear: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5h14l-5.5 6.8v6.2l-3 1.8v-8L3 4.5z"/><path d="M15.5 14.5l5 5M20.5 14.5l-5 5"/></svg>',
  tipBulb: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.8 10.6c.7.6 1.3 1.5 1.5 2.4h4.6c.2-.9.8-1.8 1.5-2.4A6 6 0 0 0 12 3Z"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 3 14.9 8.9 21.4 9.8 16.7 14.4 17.8 20.8 12 17.8 6.2 20.8 7.3 14.4 2.6 9.8 9.1 8.9 12 3"/></svg>',
  starFilled: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><polygon points="12 3 14.9 8.9 21.4 9.8 16.7 14.4 17.8 20.8 12 17.8 6.2 20.8 7.3 14.4 2.6 9.8 9.1 8.9 12 3"/></svg>',
  palette: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a9 9 0 0 0 0 18c1.1 0 1.8-.7 1.8-1.6 0-.5-.2-.9-.4-1.2-.2-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16.5A4.5 4.5 0 0 0 21 11c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="11" r="1.2" fill="currentColor" stroke="none"/><circle cx="10.2" cy="7.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="14.5" cy="7.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="17.2" cy="11" r="1.2" fill="currentColor" stroke="none"/></svg>',
  copy: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="8" width="11.5" height="13" rx="2"/><path d="M5.5 16a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2H13a2 2 0 0 1 2 2"/></svg>',
  grip: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/></svg>',
  chevronRight: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
  chevronDown: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2.5 2.5 0 0 1 2.5-2.5h13A2.5 2.5 0 0 1 21 7v2.5H3V7Z" fill="currentColor" fill-opacity="0.16" stroke="none"/><rect x="3" y="4.5" width="18" height="17" rx="2.5"/><path d="M3 9.5h18M8 2.3v4.2M16 2.3v4.2"/><rect x="6.3" y="12" width="2.6" height="2.4" rx="0.6" fill="currentColor" stroke="none"/><rect x="10.7" y="12" width="2.6" height="2.4" rx="0.6" fill="currentColor" stroke="none"/><rect x="15.1" y="12" width="2.6" height="2.4" rx="0.6" fill="currentColor" stroke="none"/><rect x="6.3" y="16.1" width="2.6" height="2.4" rx="0.6" fill="currentColor" stroke="none"/><rect x="10.7" y="16.1" width="2.6" height="2.4" rx="0.6" fill="currentColor" stroke="none"/><rect x="15.1" y="16.1" width="2.6" height="2.4" rx="0.6" fill="currentColor" stroke="none"/></svg>',
  receipt: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4L6 21V3Z"/><path d="M9 8.5h6M9 12.5h6M9 16.5h3.5"/></svg>',
  chart: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16"/><rect x="6" y="12" width="3" height="8" rx="1"/><rect x="11" y="7" width="3" height="13" rx="1"/><rect x="16" y="4" width="3" height="16" rx="1"/></svg>',
  store: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h18l-2-5H5L3 9Z"/><path d="M5 9v11h14V9"/><path d="M9 20v-6h6v6"/></svg>',
  tag: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3h8l9.5 9.5a1.5 1.5 0 0 1 0 2.1l-5.9 5.9a1.5 1.5 0 0 1-2.1 0L3 11z"/><circle cx="7.5" cy="7.5" r="1.4"/></svg>',
  box: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8.5L12 3 3 8.5V15.5L12 21l9-5.5V8.5Z"/><path d="M3 8.5L12 14l9-5.5M12 14v7"/></svg>',
  folder: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6.5A2 2 0 0 1 5 4.5h4.6l2 2.4H19a2 2 0 0 1 2 2v8.6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-11Z"/></svg>',
  download: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7.5 10.5L12 15l4.5-4.5"/><path d="M4 17.5v1.5A2 2 0 0 0 6 21h12a2 2 0 0 0 2-2v-1.5"/></svg>',
  upload: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M7.5 7.5L12 3l4.5 4.5"/><path d="M4 17.5v1.5A2 2 0 0 0 6 21h12a2 2 0 0 0 2-2v-1.5"/></svg>',
  book: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22.5v-17Z"/><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/></svg>',
  info: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.2"/><path d="M12 11v5"/><circle cx="12" cy="7.8" r="1" fill="currentColor" stroke="none"/></svg>',
  logout: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
  listCheck: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="m7.5 9 1.5 1.5L11.5 8M13.5 9h3.5M7.5 15l1.5 1.5L11.5 14M13.5 15h3.5"/></svg>',
  dots: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>',
  cart: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1.4" fill="currentColor" stroke="none"/><circle cx="17.5" cy="20" r="1.4" fill="currentColor" stroke="none"/><path d="M2.5 4h2.8l2.2 10.6a1.4 1.4 0 0 0 1.4 1.1h8.8a1.4 1.4 0 0 0 1.35-1.05L20.8 8H6.3"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>'
};

// Alias retrocompatibili per i moduli
export const infoBtn = '<button type="button" class="info-btn" aria-label="Informazioni su questa schermata" title="Informazioni">i</button>';
export const SVG_TIP_BULB = ICONS.tipBulb;
export const SVG_FILTER_CLEAR = ICONS.filterClear;
export const SVG_CHK = ICONS.check;
export const SVG_X = ICONS.undo;
export const SVG_CIRCLE_X = ICONS.closeCircle;
export const SVG_CIRCLED_PLUS = ICONS.plusCircle;
export const SWIPE_TRASH_SVG = ICONS.trash;
export const SWIPE_REPLACE_SVG = ICONS.replace;
export const TRASH_OFFICE = ICONS.trash;
export const PENCIL_SVG = ICONS.pencil;

export const HEX_CHROMATIC_ROWS = [
  ["#003366", "#336699", "#3366CC", "#003399", "#000099", "#0000CC", "#000066"],
  ["#006666", "#006699", "#0099CC", "#0066CC", "#0033CC", "#0000FF", "#3333FF", "#333399"],
  ["#669999", "#009999", "#33CCCC", "#00CCFF", "#0099FF", "#0066FF", "#3366FF", "#3333CC", "#666699"],
  ["#339966", "#00CC99", "#00FFCC", "#00FFFF", "#33CCFF", "#3399FF", "#6699FF", "#6666FF", "#6600FF", "#6600CC"],
  ["#339933", "#00CC66", "#00FF99", "#66FFCC", "#66FFFF", "#66CCFF", "#99CCFF", "#9999FF", "#9966FF", "#9933FF", "#9900FF"],
  ["#006600", "#00CC00", "#00FF00", "#66FF99", "#99FFCC", "#CCFFFF", "#CCCCFF", "#CC99FF", "#CC66FF", "#CC33FF", "#CC00FF", "#9900CC"],
  ["#003300", "#009933", "#33CC33", "#66FF66", "#99FF99", "#CCFFCC", "#FFFFFF", "#FFCCFF", "#FF99FF", "#FF66FF", "#FF00FF", "#CC00CC", "#660066"],
  ["#336600", "#009900", "#66FF33", "#99FF66", "#CCFF99", "#FFFFCC", "#FFCCCC", "#FF99CC", "#FF66CC", "#FF33CC", "#CC0099", "#993399"],
  ["#333300", "#669900", "#99FF33", "#CCFF66", "#FFFF99", "#FFCC99", "#FF9999", "#FF6699", "#FF3399", "#CC3399", "#990099"],
  ["#666633", "#99CC00", "#CCFF33", "#FFFF66", "#FFCC66", "#FF9966", "#FF6666", "#FF0066", "#CC6699", "#993366"],
  ["#999966", "#CCCC00", "#FFFF00", "#FFCC00", "#FF9933", "#FF6600", "#FF5050", "#CC0066", "#660033"],
  ["#996633", "#CC9900", "#FF9900", "#CC6600", "#FF3300", "#FF0000", "#CC0000", "#990033"],
  ["#663300", "#996600", "#CC3300", "#993300", "#990000", "#800000", "#660000"]
];

export const HEX_GRAY_ROWS = [
  ["#EFEFEF", "#CFCFCF", "#AFAFAF", "#8F8F8F", "#707070", "#505050", "#303030", "#101010"],
  ["#FFFFFF", "#DFDFDF", "#BFBFBF", "#9F9F9F", "#808080", "#606060", "#404040", "#202020", "#000000"]
];

export const GUIDE_HTML = `<div class="guide-text">
  <div class="guide-hero">
    <div class="guide-welcome">BENVENUTO IN <strong>SpesaSuMisura</strong></div>
    <p class="guide-lead">Il gestionale per la tua spesa quotidiana, pensato per l'uso rapido con una mano tra le corsie del supermercato.</p>
  </div>
  <div class="guide-section">
    <h3>1. LISTA <span class="guide-h-sub">(In corsia senza sorprese)</span></h3>
    <p>Appena apri l'app sei subito nella tua lista della spesa, con gli articoli raggruppati per negozio e ordinati secondo il percorso reparti. Durante la spesa:</p>
    <ul class="guide-bullets">
      <li><strong>Spunta a sinistra</strong> per mettere subito l'articolo nel carrello.</li>
      <li><strong>Tocca una riga</strong> per aggiornare quantità reale, prezzo di listino (aggiorna automaticamente il catalogo) o prezzo scontato/offerta gratuita, oppure per <strong>modificare l'anagrafica</strong> o <strong>sostituire</strong> l'articolo al volo.</li>
      <li><strong>Scorri a destra</strong> per rimuovere un articolo (con Annulla), <strong>a sinistra</strong> per sostituirlo.</li>
      <li><strong>Aggiungi un nuovo articolo</strong> anche se non esiste ancora nel catalogo: cercandolo puoi crearlo e aggiungerlo in un passaggio.</li>
    </ul>
  </div>
  <div class="guide-section">
    <h3>2. CATALOGO <span class="guide-h-sub">(Reparti, Negozi, Articoli)</span></h3>
    <p>Tutta la tua anagrafica è riunita in un unico hub con tre schede:</p>
    <ul class="guide-bullets">
      <li><strong>Reparti:</strong> crea le categorie che usi davvero e abbina gli articoli.</li>
      <li><strong>Negozi:</strong> crea i punti vendita, personalizzane i colori, scegli il predefinito e ordina i reparti trascinandoli secondo il tuo percorso reale.</li>
      <li><strong>Articoli:</strong> compila nome, marca, reparto, imballo (Confezione o Sfuso), contenuto netto, numero di pezzi e prezzi unitari per ogni negozio.</li>
    </ul>
  </div>
  <div class="guide-section">
    <h3>3. ARCHIVIO <span class="guide-h-sub">(Scontrini salvati)</span></h3>
    <p>Terminata la spesa, premi <strong>Archivia</strong> per congelare i prezzi reali in uno scontrino storico immutabile, con supporto per sacchetti, buoni e detrazioni cassa.</p>
  </div>
  <div class="guide-section">
    <h3>4. STATS <span class="guide-h-sub">(Analisi e storico prezzi)</span></h3>
    <p>Analizza la spesa per periodo, negozio e reparto e consulta la <strong>Query storico prezzi</strong> per confrontare l'andamento del prezzo di ogni articolo tra i vari negozi.</p>
  </div>
  <div class="guide-section">
    <h3>BACKUP DEI DATI</h3>
    <p>Tocca il menu <strong>\u22EE</strong> in alto a destra per esportare o ripristinare il backup completo del database locale.</p>
  </div>
</div>`;
