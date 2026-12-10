// Costanti statiche, unità di misura, palette colori, icone SVG stile Office 365 / Fluent UI e guida v. 2.14
import { OFFICE_ICONS } from "./components/OfficeIcons.tsx";

export const CART_CELEBRATION_DATA_URI = "./CarrelloSpesa.webp";
export const APP_NAME = "SpesaSuMisura";
export const APP_VERSION = "2.14";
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

// Set unificato di icone vettoriali multi-colore stile Microsoft Office 365 / Fluent UI
export const ICONS = OFFICE_ICONS;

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
    <p>Terminata la spesa, premi <strong>Archivia</strong> per congelare i prezzi reali in uno scontrino storico, con supporto per sacchetti, buoni e detrazioni cassa. Nel dettaglio scontrino puoi aggiungere articoli (<strong>+</strong>), toccare una riga per correggerne quantità e prezzo storico, oppure <strong>tenere premuto</strong> su un articolo per selezionarne uno o più e <strong>spostarli, copiarli o rimuoverli</strong>, confermando infine con <strong>Salva</strong>.</p>
  </div>
  <div class="guide-section">
    <h3>4. STATS <span class="guide-h-sub">(Andamento, Ripartizione e Prezzi)</span></h3>
    <p>Consulta consuntivo mensile, medie mensili e settimanali con scostamento ultimi 30 giorni, quote per supermercato e reparto e il grafico dell'<strong>andamento prezzi</strong> di ogni articolo, filtrando a cascata per periodo, spese, negozi, reparti, marca e articoli.</p>
  </div>
  <div class="guide-section">
    <h3>BACKUP DEI DATI</h3>
    <p>Tocca il menu <strong>\u22EE</strong> in alto a destra per esportare o ripristinare il backup completo del database locale.</p>
  </div>
</div>`;
