/**
 * OfficeIcons.tsx — Libreria unificata icone vettoriali multi-colore
 * in stile Microsoft Office 365 / Windows 11 Fluent Design (v. 1.98).
 *
 * Ogni icona usa un viewBox uniforme 24x24, forme stratificate piene,
 * gradienti lineari morbidi e riflessi/ombreggiature interne ad alto contrasto.
 * Le definizioni <defs> dei gradienti sono condivise globalmente per evitare
 * collisioni di ID e bug di rendering su container nascosti (Safari/WebView).
 */

export type OfficeIconName =
  | "plus"
  | "plusFab"
  | "plusCircle"
  | "adjAddCircle"
  | "adjDeductCircle"
  | "check"
  | "undo"
  | "closeCircle"
  | "closeX"
  | "trash"
  | "pencil"
  | "replace"
  | "filterClear"
  | "tipBulb"
  | "star"
  | "starFilled"
  | "palette"
  | "copy"
  | "grip"
  | "chevronLeft"
  | "chevronRight"
  | "chevronDown"
  | "calendar"
  | "calendar31"
  | "calendar7"
  | "receipt"
  | "chart"
  | "store"
  | "tag"
  | "brand"
  | "box"
  | "cash"
  | "folder"
  | "saveEdit"
  | "download"
  | "upload"
  | "exportFile"
  | "book"
  | "info"
  | "logout"
  | "list"
  | "listCheck"
  | "dots"
  | "dotsVertical"
  | "cart"
  | "search"
  | "scrollTop"
  | "phonePortrait";

const DEFS_ID = "office-icons-shared-defs";

/**
 * Palette gradienti lineari e luci interne Fluent Design / Office 365
 * iniettata una sola volta nel DOM (mai display:none).
 */
export const OFFICE_ICON_DEFS_SVG = `<svg id="${DEFS_ID}" class="office-icon-defs" width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute;width:0;height:0;overflow:hidden;pointer-events:none">
  <defs>
    <!-- Oro / Giallo caldo (Cartelle, Archivi, Stelle, Carrello) -->
    <linearGradient id="oi-gold-light" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFF099"/>
      <stop offset="52%" stop-color="#FFC83D"/>
      <stop offset="100%" stop-color="#F29D1F"/>
    </linearGradient>
    <linearGradient id="oi-gold" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFD95E"/>
      <stop offset="55%" stop-color="#F5A623"/>
      <stop offset="100%" stop-color="#D97706"/>
    </linearGradient>
    <linearGradient id="oi-gold-deep" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#F59E0B"/>
      <stop offset="100%" stop-color="#B45309"/>
    </linearGradient>
    <linearGradient id="oi-cream" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFFDF5"/>
      <stop offset="100%" stop-color="#FDE68A"/>
    </linearGradient>

    <!-- Verde smeraldo (Liste, Spunte, Conferme, Ripristino) -->
    <linearGradient id="oi-emerald-light" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#6EE7B7"/>
      <stop offset="55%" stop-color="#22C55E"/>
      <stop offset="100%" stop-color="#10B981"/>
    </linearGradient>
    <linearGradient id="oi-emerald" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#34D399"/>
      <stop offset="52%" stop-color="#10B981"/>
      <stop offset="100%" stop-color="#047857"/>
    </linearGradient>
    <linearGradient id="oi-emerald-deep" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#059669"/>
      <stop offset="100%" stop-color="#065F46"/>
    </linearGradient>

    <!-- Blu intenso Fluent / Azure (Azioni principali, Ripristino, Info, Salva) -->
    <linearGradient id="oi-ice" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="55%" stop-color="#E0F2FE"/>
      <stop offset="100%" stop-color="#BAE6FD"/>
    </linearGradient>
    <linearGradient id="oi-sky" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#7DD3FC"/>
      <stop offset="52%" stop-color="#29B6F6"/>
      <stop offset="100%" stop-color="#0284C7"/>
    </linearGradient>
    <linearGradient id="oi-blue" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#3BA7FF"/>
      <stop offset="52%" stop-color="#0078D4"/>
      <stop offset="100%" stop-color="#00529B"/>
    </linearGradient>
    <linearGradient id="oi-blue-deep" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1D6FD1"/>
      <stop offset="100%" stop-color="#0B3B75"/>
    </linearGradient>

    <!-- Rosso corallo pieno (Cestino, Chiudi, Esci, Intestazione Calendario) -->
    <linearGradient id="oi-coral-light" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFA3B1"/>
      <stop offset="100%" stop-color="#F43F5E"/>
    </linearGradient>
    <linearGradient id="oi-coral" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FF766B"/>
      <stop offset="52%" stop-color="#EF4444"/>
      <stop offset="100%" stop-color="#C81E1E"/>
    </linearGradient>
    <linearGradient id="oi-coral-deep" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#E11D48"/>
      <stop offset="100%" stop-color="#991B1B"/>
    </linearGradient>

    <!-- Teal & Viola (Negozio, Reparti, Guida, Grafici) -->
    <linearGradient id="oi-teal" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#5EEAD4"/>
      <stop offset="52%" stop-color="#14B8A6"/>
      <stop offset="100%" stop-color="#0F766E"/>
    </linearGradient>
    <linearGradient id="oi-violet" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#C4B5FD"/>
      <stop offset="48%" stop-color="#8B5CF6"/>
      <stop offset="100%" stop-color="#5B21B6"/>
    </linearGradient>

    <!-- Carta, Argento metallico e Riflessi interni Fluent -->
    <linearGradient id="oi-paper" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="72%" stop-color="#F8FAFC"/>
      <stop offset="100%" stop-color="#E2E8F0"/>
    </linearGradient>
    <linearGradient id="oi-silver" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#F8FAFC"/>
      <stop offset="52%" stop-color="#CBD5E1"/>
      <stop offset="100%" stop-color="#94A3B8"/>
    </linearGradient>
    <linearGradient id="oi-slate" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#94A3B8"/>
      <stop offset="100%" stop-color="#475569"/>
    </linearGradient>
    <linearGradient id="oi-gloss" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.58"/>
      <stop offset="55%" stop-color="#FFFFFF" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="oi-shade" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#0F172A" stop-opacity="0"/>
      <stop offset="100%" stop-color="#0F172A" stop-opacity="0.22"/>
    </linearGradient>
  </defs>
</svg>`;

function svgIcon(body: string, extraClass = ""): string {
  const cls = extraClass ? `office-ico ${extraClass}` : "office-ico";
  return `<svg class="${cls}" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">${body}</svg>`;
}

export const OFFICE_ICONS: Record<OfficeIconName, string> = {
  /** + Aggiungi (blu intenso Fluent stratificato con croce bianca) */
  plus: svgIcon(`
    <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" fill="url(#oi-blue)" stroke="#FFFFFF" stroke-opacity="0.82" stroke-width="0.85"/>
    <path d="M4.5 7.5C4.5 5.2 6.2 3.5 8.5 3.5H15.5C17.8 3.5 19.5 5.2 19.5 7.5V10.5H4.5V7.5Z" fill="url(#oi-gloss)"/>
    <path d="M12 7.2V16.8M7.2 12H16.8" stroke="#003E73" stroke-opacity="0.32" stroke-width="3.2" stroke-linecap="round" transform="translate(0 0.7)"/>
    <path d="M12 7.2V16.8M7.2 12H16.8" stroke="#FFFFFF" stroke-width="2.7" stroke-linecap="round"/>
  `),

  /** + FAB flottante (brillante bianco/azzurro ghiaccio con profondità su cerchio blu) */
  plusFab: svgIcon(`
    <circle cx="12" cy="12" r="10.2" fill="url(#oi-sky)" fill-opacity="0.24" stroke="#BAE6FD" stroke-opacity="0.55" stroke-width="0.8"/>
    <path d="M12 5.8V18.2M5.8 12H18.2" stroke="#0B3560" stroke-opacity="0.38" stroke-width="3.6" stroke-linecap="round" transform="translate(0 0.9)"/>
    <path d="M12 5.8V18.2M5.8 12H18.2" stroke="url(#oi-ice)" stroke-width="3.1" stroke-linecap="round"/>
    <circle cx="12" cy="12" r="1.4" fill="#FFFFFF"/>
  `),

  /** + in cerchio smeraldo brillante per pulsanti primari "Nuovo..." */
  plusCircle: svgIcon(`
    <circle cx="12" cy="12" r="9.8" fill="url(#oi-emerald)" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="0.9"/>
    <path d="M4.8 10.6C5.6 6.8 8.5 4.2 12 4.2C15.5 4.2 18.4 6.8 19.2 10.6C16.8 11.4 14.5 11.8 12 11.8C9.5 11.8 7.2 11.4 4.8 10.6Z" fill="url(#oi-gloss)"/>
    <path d="M12 7.6V16.4M7.6 12H16.4" stroke="#065F46" stroke-opacity="0.35" stroke-width="2.9" stroke-linecap="round" transform="translate(0 0.65)"/>
    <path d="M12 7.6V16.4M7.6 12H16.4" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round"/>
  `, "btn-plus-ico"),

  /** + in cerchio rosso corallo per tab Aggiunte */
  adjAddCircle: svgIcon(`
    <circle cx="12" cy="12" r="9.8" fill="url(#oi-coral)" stroke="#FFFFFF" stroke-opacity="0.88" stroke-width="0.9"/>
    <path d="M4.8 10.6C5.6 6.8 8.5 4.2 12 4.2C15.5 4.2 18.4 6.8 19.2 10.6C16.8 11.4 14.5 11.8 12 11.8C9.5 11.8 7.2 11.4 4.8 10.6Z" fill="url(#oi-gloss)"/>
    <path d="M12 7.6V16.4M7.6 12H16.4" stroke="#7F1D1D" stroke-opacity="0.35" stroke-width="2.9" stroke-linecap="round" transform="translate(0 0.65)"/>
    <path d="M12 7.6V16.4M7.6 12H16.4" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round"/>
  `),

  /** − in cerchio verde smeraldo per tab Detrazioni */
  adjDeductCircle: svgIcon(`
    <circle cx="12" cy="12" r="9.8" fill="url(#oi-emerald)" stroke="#FFFFFF" stroke-opacity="0.88" stroke-width="0.9"/>
    <path d="M4.8 10.6C5.6 6.8 8.5 4.2 12 4.2C15.5 4.2 18.4 6.8 19.2 10.6C16.8 11.4 14.5 11.8 12 11.8C9.5 11.8 7.2 11.4 4.8 10.6Z" fill="url(#oi-gloss)"/>
    <path d="M7.6 12H16.4" stroke="#065F46" stroke-opacity="0.35" stroke-width="2.9" stroke-linecap="round" transform="translate(0 0.65)"/>
    <path d="M7.6 12H16.4" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round"/>
  `),

  /** Spunta verde smeraldo Fluent con riflesso e segno bianco nitido */
  check: svgIcon(`
    <rect x="2.2" y="2.2" width="19.6" height="19.6" rx="6" fill="url(#oi-emerald)" stroke="#047857" stroke-width="0.75"/>
    <path d="M3.8 7.5C3.8 5.2 5.5 3.6 7.8 3.6H16.2C18.5 3.6 20.2 5.2 20.2 7.5V11.2H3.8V7.5Z" fill="url(#oi-gloss)"/>
    <path d="M6.8 12.6L10.3 16.1L17.4 8.6" stroke="#064E3B" stroke-opacity="0.34" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 0.7)"/>
    <path d="M6.8 12.6L10.3 16.1L17.4 8.6" stroke="#FFFFFF" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"/>
  `),

  /** Ripristina / Annulla (freccia curva blu intenso stratificata) */
  undo: svgIcon(`
    <circle cx="12" cy="12" r="9.8" fill="url(#oi-ice)" stroke="#93C5FD" stroke-width="0.75"/>
    <path d="M8.5 7.8H13.4C16.2 7.8 18.2 9.8 18.2 12.5C18.2 15.2 16.2 17.2 13.4 17.2H9.6" stroke="url(#oi-blue)" stroke-width="2.7" stroke-linecap="round"/>
    <path d="M9.6 4.8L5.3 8.1L9.6 11.4V4.8Z" fill="url(#oi-blue-deep)"/>
    <path d="M9.6 4.8L5.3 8.1L9.6 8.1V4.8Z" fill="url(#oi-sky)"/>
  `),

  /** Cerchio chiudi rosso corallo con X bianca */
  closeCircle: svgIcon(`
    <circle cx="12" cy="12" r="9.8" fill="url(#oi-coral)" stroke="#B91C1C" stroke-width="0.7"/>
    <path d="M5 10.4C5.8 6.8 8.6 4.2 12 4.2C15.4 4.2 18.2 6.8 19 10.4H5Z" fill="url(#oi-gloss)"/>
    <path d="M8.6 8.6L15.4 15.4M15.4 8.6L8.6 15.4" stroke="#7F1D1D" stroke-opacity="0.32" stroke-width="2.8" stroke-linecap="round" transform="translate(0 0.6)"/>
    <path d="M8.6 8.6L15.4 15.4M15.4 8.6L8.6 15.4" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round"/>
  `),

  /** Mini X annulla input (rosso corallo compatto ad alto contrasto) */
  closeX: svgIcon(`
    <circle cx="12" cy="12" r="9.8" fill="url(#oi-coral)" stroke="#FFFFFF" stroke-width="1"/>
    <path d="M8.5 8.5L15.5 15.5M15.5 8.5L8.5 15.5" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round"/>
  `),

  /** Cestino rosso corallo pieno con coperchio, dettagli bianchi e bordo nitido */
  trash: svgIcon(`
    <path d="M9.2 4.6C9.2 3.4 10.1 2.5 11.3 2.5H12.7C13.9 2.5 14.8 3.4 14.8 4.6V5.8H9.2V4.6Z" fill="url(#oi-coral-deep)" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="0.65"/>
    <path d="M5.4 7.2H18.6L17.5 19.3C17.4 20.6 16.3 21.5 15 21.5H9C7.7 21.5 6.6 20.6 6.5 19.3L5.4 7.2Z" fill="url(#oi-coral)" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="0.7"/>
    <path d="M5.7 7.6H18.3L17.9 12.2H6.1L5.7 7.6Z" fill="url(#oi-gloss)"/>
    <rect x="3.5" y="4.8" width="17" height="2.9" rx="1.4" fill="url(#oi-coral-deep)" stroke="#FFFFFF" stroke-opacity="0.9" stroke-width="0.65"/>
    <rect x="8.8" y="10.2" width="1.75" height="8.2" rx="0.88" fill="#FFFFFF" fill-opacity="0.95"/>
    <rect x="11.12" y="10.2" width="1.75" height="8.2" rx="0.88" fill="#FFFFFF" fill-opacity="0.95"/>
    <rect x="13.45" y="10.2" width="1.75" height="8.2" rx="0.88" fill="#FFFFFF" fill-opacity="0.95"/>
  `),

  /** Matita Office stile Fluent (oro caldo, gomma corallo, ghiera argento) */
  pencil: svgIcon(`
    <path d="M4.2 19.8L5.3 15.1L9 18.8L4.2 19.8Z" fill="url(#oi-cream)" stroke="#B45309" stroke-width="0.5"/>
    <path d="M4.2 19.8L4.9 17.1L6.9 19.1L4.2 19.8Z" fill="#1E293B"/>
    <path d="M5.3 15.1L14.5 5.9L18.2 9.6L9 18.8L5.3 15.1Z" fill="url(#oi-gold)" stroke="#B45309" stroke-width="0.55" stroke-linejoin="round"/>
    <path d="M5.3 15.1L14.5 5.9L16.4 7.8L7.2 17L5.3 15.1Z" fill="url(#oi-gold-light)"/>
    <path d="M13.9 6.5L15.6 4.8L19.3 8.5L17.6 10.2L13.9 6.5Z" fill="url(#oi-silver)" stroke="#64748B" stroke-width="0.45"/>
    <path d="M15.6 4.8L17.1 3.3C17.9 2.5 19.2 2.5 20 3.3L20.8 4.1C21.6 4.9 21.6 6.2 20.8 7L19.3 8.5L15.6 4.8Z" fill="url(#oi-coral-light)" stroke="#BE123C" stroke-width="0.55"/>
  `),

  /** Sostituisci (doppie frecce circolari blu intenso + smeraldo/teal con profilo nitido) */
  replace: svgIcon(`
    <path d="M5.2 10.6C5.9 6.9 9.1 4.2 13 4.2C15.9 4.2 18.4 5.7 19.8 8.1L21.5 6.4V11.8H16.1L17.9 10C16.9 8.1 15 6.8 12.8 6.8C10.2 6.8 8.1 8.5 7.5 10.9L5.2 10.6Z" fill="url(#oi-blue)" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="0.65" stroke-linejoin="round"/>
    <path d="M18.8 13.4C18.1 17.1 14.9 19.8 11 19.8C8.1 19.8 5.6 18.3 4.2 15.9L2.5 17.6V12.2H7.9L6.1 14C7.1 15.9 9 17.2 11.2 17.2C13.8 17.2 15.9 15.5 16.5 13.1L18.8 13.4Z" fill="url(#oi-emerald)" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="0.65" stroke-linejoin="round"/>
  `),

  /** Azzera filtri (imbuto blu Fluent + badge rosso corallo con X bianca) */
  filterClear: svgIcon(`
    <path d="M3.2 4.8C2.9 4.4 3.2 3.8 3.7 3.8H18.3C18.8 3.8 19.1 4.4 18.8 4.8L13.1 11.7V18.2C13.1 18.5 12.9 18.8 12.6 19L9.8 20.4C9.3 20.6 8.8 20.3 8.8 19.8V11.7L3.2 4.8Z" fill="url(#oi-blue)" stroke="#004C8C" stroke-width="0.65" stroke-linejoin="round"/>
    <rect x="3" y="3.5" width="16" height="2.4" rx="1.2" fill="url(#oi-sky)" stroke="#00529B" stroke-width="0.5"/>
    <circle cx="17.3" cy="17.3" r="4.6" fill="url(#oi-coral)" stroke="#FFFFFF" stroke-width="1"/>
    <path d="M15.6 15.6L19 19M19 15.6L15.6 19" stroke="#FFFFFF" stroke-width="1.75" stroke-linecap="round"/>
  `),

  /** Lampadina suggerimento (oro luminoso + base metallica) */
  tipBulb: svgIcon(`
    <path d="M12 2.4C8.1 2.4 5 5.5 5 9.4C5 11.8 6.2 13.9 8.1 15.1C8.6 15.4 8.9 16 9 16.6H15C15.1 16 15.4 15.4 15.9 15.1C17.8 13.9 19 11.8 19 9.4C19 5.5 15.9 2.4 12 2.4Z" fill="url(#oi-gold-light)" stroke="#D97706" stroke-width="0.65"/>
    <ellipse cx="10.2" cy="7.2" rx="2.5" ry="3.2" fill="url(#oi-gloss)" transform="rotate(-22 10.2 7.2)"/>
    <path d="M10.4 11.4C10.8 10.2 11.3 9.7 12 9.7C12.7 9.7 13.2 10.2 13.6 11.4" stroke="#B45309" stroke-width="1.2" stroke-linecap="round"/>
    <rect x="8.8" y="16.5" width="6.4" height="2.6" rx="1" fill="url(#oi-silver)" stroke="#64748B" stroke-width="0.55"/>
    <path d="M9.8 19.2H14.2L13.6 21C13.4 21.4 13 21.6 12.6 21.6H11.4C11 21.6 10.6 21.4 10.4 21L9.8 19.2Z" fill="url(#oi-slate)"/>
  `),

  /** Stella argento Fluent (negozio non predefinito) */
  star: svgIcon(`
    <path d="M12 2.7L14.8 8.3L21 9.2L16.5 13.6L17.6 19.8L12 16.9L6.4 19.8L7.5 13.6L3 9.2L9.2 8.3L12 2.7Z" fill="url(#oi-silver)" stroke="#64748B" stroke-width="0.8" stroke-linejoin="round"/>
    <path d="M12 2.7L14.8 8.3L21 9.2L12 11.8V2.7Z" fill="url(#oi-paper)" fill-opacity="0.55"/>
  `),

  /** Stella oro caldo pieno Fluent (negozio predefinito) */
  starFilled: svgIcon(`
    <path d="M12 2.5L14.9 8.3L21.3 9.2L16.6 13.7L17.7 20.1L12 17.1L6.3 20.1L7.4 13.7L2.7 9.2L9.1 8.3L12 2.5Z" fill="url(#oi-gold)" stroke="#B45309" stroke-width="0.7" stroke-linejoin="round"/>
    <path d="M12 2.5L9.1 8.3L2.7 9.2L12 11.7V2.5Z" fill="url(#oi-gold-light)"/>
    <path d="M12 2.5L14.9 8.3L21.3 9.2L12 11.7V2.5Z" fill="url(#oi-gloss)"/>
  `),

  /** Tavolozza colori negozio (avorio definito con 4 colori vivaci ad alto contrasto) */
  palette: svgIcon(`
    <path d="M12 2.6C6.7 2.6 2.5 6.8 2.5 12C2.5 17.2 6.7 21.4 12 21.4C13.5 21.4 14.4 20.4 14.4 19.2C14.4 18.6 14.1 18 13.8 17.6C13.5 17.2 13.4 16.8 13.4 16.4C13.4 15.3 14.3 14.4 15.4 14.4H17.2C19.8 14.4 21.6 12.5 21.6 10.2C21.6 5.9 17.3 2.6 12 2.6Z" fill="url(#oi-paper)" stroke="#334155" stroke-width="0.85"/>
    <circle cx="7.4" cy="11.2" r="1.9" fill="url(#oi-coral)"/>
    <circle cx="10.2" cy="7.2" r="1.9" fill="url(#oi-gold)"/>
    <circle cx="14.9" cy="7.2" r="1.9" fill="url(#oi-emerald)"/>
    <circle cx="17.5" cy="10.8" r="1.9" fill="url(#oi-blue)"/>
    <circle cx="9.6" cy="16.4" r="1.4" fill="url(#oi-violet)"/>
  `),

  /** Copia (fogli stratificati blu Office + carta azzurrina) */
  copy: svgIcon(`
    <rect x="3.5" y="2.6" width="11.6" height="14.2" rx="2.4" fill="url(#oi-blue)" stroke="#004C8C" stroke-width="0.65"/>
    <rect x="8.8" y="6.8" width="11.7" height="14.5" rx="2.4" fill="url(#oi-paper)" stroke="#0284C7" stroke-width="0.85"/>
    <rect x="8.8" y="6.8" width="11.7" height="3.8" rx="2" fill="url(#oi-sky)"/>
    <rect x="11.2" y="13" width="6.9" height="1.5" rx="0.75" fill="#0078D4"/>
    <rect x="11.2" y="16" width="5.1" height="1.5" rx="0.75" fill="#38BDF8"/>
  `),

  /** Maniglia drag & drop (6 sfere 3D blu-ardesia) */
  grip: svgIcon(`
    <circle cx="8.8" cy="5.8" r="2.1" fill="url(#oi-blue)"/>
    <circle cx="15.2" cy="5.8" r="2.1" fill="url(#oi-blue)"/>
    <circle cx="8.8" cy="12" r="2.1" fill="url(#oi-blue)"/>
    <circle cx="15.2" cy="12" r="2.1" fill="url(#oi-blue)"/>
    <circle cx="8.8" cy="18.2" r="2.1" fill="url(#oi-blue)"/>
    <circle cx="15.2" cy="18.2" r="2.1" fill="url(#oi-blue)"/>
    <circle cx="8.2" cy="5.2" r="0.65" fill="#E0F2FE"/>
    <circle cx="14.6" cy="5.2" r="0.65" fill="#E0F2FE"/>
    <circle cx="8.2" cy="11.4" r="0.65" fill="#E0F2FE"/>
    <circle cx="14.6" cy="11.4" r="0.65" fill="#E0F2FE"/>
    <circle cx="8.2" cy="17.6" r="0.65" fill="#E0F2FE"/>
    <circle cx="14.6" cy="17.6" r="0.65" fill="#E0F2FE"/>
  `),

  /** Freccia indietro header (bianco ghiaccio/azzurro brillante su barra blu) */
  chevronLeft: svgIcon(`
    <circle cx="12" cy="12" r="9.6" fill="url(#oi-sky)" fill-opacity="0.28" stroke="#BAE6FD" stroke-opacity="0.65" stroke-width="0.8"/>
    <path d="M14.2 6.8L8.8 12L14.2 17.2" stroke="#0B3560" stroke-opacity="0.35" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 0.7)"/>
    <path d="M14.2 6.8L8.8 12L14.2 17.2" stroke="url(#oi-ice)" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
  `),

  /** Freccia destra (pillola direzionale azzurra/blu Fluent) */
  chevronRight: svgIcon(`
    <circle cx="12" cy="12" r="8.8" fill="url(#oi-ice)" stroke="#93C5FD" stroke-width="0.75"/>
    <path d="M10.4 8L14.6 12L10.4 16" stroke="url(#oi-blue)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
  `),

  /** Freccia giù dropdown / espandi (badge azzurro + chevron blu intenso) */
  chevronDown: svgIcon(`
    <circle cx="12" cy="12" r="8.8" fill="url(#oi-ice)" stroke="#93C5FD" stroke-width="0.75"/>
    <path d="M8 10.3L12 14.5L16 10.3" stroke="url(#oi-blue)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
  `),

  /** Calendario stile Outlook Fluent (barra corallo + foglio bianco + caselle blu/smeraldo) */
  calendar: svgIcon(`
    <rect x="2.6" y="4.2" width="18.8" height="17.2" rx="3" fill="url(#oi-paper)" stroke="#94A3B8" stroke-width="0.75"/>
    <path d="M2.6 7.2C2.6 5.5 3.9 4.2 5.6 4.2H18.4C20.1 4.2 21.4 5.5 21.4 7.2V9.6H2.6V7.2Z" fill="url(#oi-coral)"/>
    <path d="M3.2 6.8C3.2 5.7 4.1 4.8 5.2 4.8H18.8C19.9 4.8 20.8 5.7 20.8 6.8V7.6H3.2V6.8Z" fill="url(#oi-gloss)"/>
    <rect x="6.7" y="2.1" width="2.2" height="4.2" rx="1.1" fill="url(#oi-silver)" stroke="#475569" stroke-width="0.5"/>
    <rect x="15.1" y="2.1" width="2.2" height="4.2" rx="1.1" fill="url(#oi-silver)" stroke="#475569" stroke-width="0.5"/>
    <rect x="5.4" y="11.6" width="3.2" height="2.9" rx="0.8" fill="url(#oi-blue)"/>
    <rect x="10.4" y="11.6" width="3.2" height="2.9" rx="0.8" fill="url(#oi-sky)"/>
    <rect x="15.4" y="11.6" width="3.2" height="2.9" rx="0.8" fill="url(#oi-emerald)"/>
    <rect x="5.4" y="16" width="3.2" height="2.9" rx="0.8" fill="url(#oi-sky)"/>
    <rect x="10.4" y="16" width="3.2" height="2.9" rx="0.8" fill="url(#oi-blue)"/>
    <rect x="15.4" y="16" width="3.2" height="2.9" rx="0.8" fill="url(#oi-gold)"/>
  `),

  /** Calendario giornaliero a strappo — 31 (Mensile) */
  calendar31: svgIcon(`
    <path d="M16.8 21.6H19C20.4 21.6 21.5 20.5 21.5 19.1V17L16.8 21.6Z" fill="#CBD5E1"/>
    <path d="M5 3.8H19C20.4 3.8 21.5 4.9 21.5 6.3V17L16.9 21.6H5C3.6 21.6 2.5 20.5 2.5 19.1V6.3C2.5 4.9 3.6 3.8 5 3.8Z" fill="url(#oi-paper)" stroke="#64748B" stroke-width="0.85" stroke-linejoin="round"/>
    <path d="M2.5 6.3C2.5 4.9 3.6 3.8 5 3.8H19C20.4 3.8 21.5 4.9 21.5 6.3V9.1H2.5V6.3Z" fill="url(#oi-coral)"/>
    <path d="M3.1 6.1C3.1 5.1 3.9 4.4 4.9 4.4H19.1C20.1 4.4 20.9 5.1 20.9 6.1V7H3.1V6.1Z" fill="url(#oi-gloss)"/>
    <line x1="3.4" y1="9.1" x2="20.6" y2="9.1" stroke="#991B1B" stroke-width="0.65" stroke-dasharray="1.4 1.3" stroke-opacity="0.55"/>
    <rect x="6.5" y="1.7" width="2.2" height="4.1" rx="1.1" fill="url(#oi-silver)" stroke="#475569" stroke-width="0.55"/>
    <rect x="15.3" y="1.7" width="2.2" height="4.1" rx="1.1" fill="url(#oi-silver)" stroke="#475569" stroke-width="0.55"/>
    <path d="M6.4 12.1H10.2C11 12.1 11.4 12.6 11.4 13.4C11.4 14.3 10.7 15 9.6 15.1H8M9.6 15.1C10.9 15.2 11.6 16 11.6 17C11.6 18.2 10.7 18.9 9.2 18.9H6.3" stroke="#0F2E4F" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M13.7 13.5L15.4 12.1V18.9" stroke="#0F2E4F" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M16.9 21.6V18.3C16.9 17.6 17.5 17 18.2 17H21.5L16.9 21.6Z" fill="url(#oi-silver)" stroke="#64748B" stroke-width="0.7" stroke-linejoin="round"/>
  `),

  /** Calendario giornaliero a strappo — 7 (Settimanale) */
  calendar7: svgIcon(`
    <path d="M16.8 21.6H19C20.4 21.6 21.5 20.5 21.5 19.1V17L16.8 21.6Z" fill="#CBD5E1"/>
    <path d="M5 3.8H19C20.4 3.8 21.5 4.9 21.5 6.3V17L16.9 21.6H5C3.6 21.6 2.5 20.5 2.5 19.1V6.3C2.5 4.9 3.6 3.8 5 3.8Z" fill="url(#oi-paper)" stroke="#64748B" stroke-width="0.85" stroke-linejoin="round"/>
    <path d="M2.5 6.3C2.5 4.9 3.6 3.8 5 3.8H19C20.4 3.8 21.5 4.9 21.5 6.3V9.1H2.5V6.3Z" fill="url(#oi-coral)"/>
    <path d="M3.1 6.1C3.1 5.1 3.9 4.4 4.9 4.4H19.1C20.1 4.4 20.9 5.1 20.9 6.1V7H3.1V6.1Z" fill="url(#oi-gloss)"/>
    <line x1="3.4" y1="9.1" x2="20.6" y2="9.1" stroke="#991B1B" stroke-width="0.65" stroke-dasharray="1.4 1.3" stroke-opacity="0.55"/>
    <rect x="6.5" y="1.7" width="2.2" height="4.1" rx="1.1" fill="url(#oi-silver)" stroke="#475569" stroke-width="0.55"/>
    <rect x="15.3" y="1.7" width="2.2" height="4.1" rx="1.1" fill="url(#oi-silver)" stroke="#475569" stroke-width="0.55"/>
    <path d="M8.2 12.1H15.4L11.1 18.9" stroke="#0F2E4F" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M16.9 21.6V18.3C16.9 17.6 17.5 17 18.2 17H21.5L16.9 21.6Z" fill="url(#oi-silver)" stroke="#64748B" stroke-width="0.7" stroke-linejoin="round"/>
  `),

  /** Scontrino / Archivio spese (oro caldo dietro + scontrino avorio con intestazione oro e righe blu/verde) */
  receipt: svgIcon(`
    <rect x="3.2" y="3.4" width="14.2" height="17.2" rx="2.6" fill="url(#oi-gold)" stroke="#B45309" stroke-width="0.65"/>
    <path d="M6.4 2.6H19.4C20.2 2.6 20.8 3.2 20.8 4V20.6L18.4 19.1L16 20.6L13.6 19.1L11.2 20.6L8.8 19.1L6.4 20.6V2.6Z" fill="url(#oi-paper)" stroke="#D97706" stroke-width="0.7" stroke-linejoin="round"/>
    <rect x="6.8" y="3" width="13.6" height="3.6" rx="1" fill="url(#oi-gold-light)"/>
    <rect x="8.8" y="8.8" width="9.2" height="1.7" rx="0.85" fill="url(#oi-blue)"/>
    <rect x="8.8" y="12.1" width="7.4" height="1.7" rx="0.85" fill="url(#oi-sky)"/>
    <rect x="8.8" y="15.3" width="4.8" height="1.8" rx="0.9" fill="url(#oi-emerald)"/>
    <circle cx="17.2" cy="16.1" r="1.6" fill="url(#oi-emerald)"/>
  `),

  /** Statistiche / Grafico colonne stile Excel Fluent (azzurro, smeraldo, oro) */
  chart: svgIcon(`
    <rect x="2.4" y="18.6" width="19.2" height="2.8" rx="1.4" fill="url(#oi-silver)" stroke="#475569" stroke-width="0.55"/>
    <rect x="4.1" y="11.4" width="4.2" height="7.6" rx="1.3" fill="url(#oi-sky)" stroke="#0369A1" stroke-width="0.6"/>
    <rect x="9.9" y="7" width="4.2" height="12" rx="1.3" fill="url(#oi-emerald)" stroke="#047857" stroke-width="0.6"/>
    <rect x="15.7" y="3.4" width="4.2" height="15.6" rx="1.3" fill="url(#oi-gold)" stroke="#B45309" stroke-width="0.6"/>
    <rect x="4.6" y="11.9" width="1.4" height="5.8" rx="0.6" fill="url(#oi-gloss)"/>
    <rect x="10.4" y="7.5" width="1.4" height="9.8" rx="0.6" fill="url(#oi-gloss)"/>
    <rect x="16.2" y="3.9" width="1.4" height="13.2" rx="0.6" fill="url(#oi-gloss)"/>
  `),

  /** Negozio / Catalogo (tendone corallo-azzurro + facciata avorio + vetrina oro + porta blu) */
  store: svgIcon(`
    <rect x="3.8" y="9.2" width="16.4" height="11.8" rx="2" fill="url(#oi-paper)" stroke="#64748B" stroke-width="0.7"/>
    <rect x="5.8" y="12.2" width="4.8" height="4.4" rx="1" fill="url(#oi-gold-light)" stroke="#D97706" stroke-width="0.55"/>
    <path d="M12.6 13.1C12.6 12.4 13.2 11.8 13.9 11.8H16.9C17.6 11.8 18.2 12.4 18.2 13.1V21H12.6V13.1Z" fill="url(#oi-blue)" stroke="#004C8C" stroke-width="0.6"/>
    <circle cx="16.7" cy="16.6" r="0.75" fill="#FFD95E"/>
    <path d="M2.6 9.5L4.4 4.1C4.7 3.4 5.3 3 6 3H18C18.7 3 19.3 3.4 19.6 4.1L21.4 9.5C21.6 10.2 21 11 20.2 11H3.8C3 11 2.4 10.2 2.6 9.5Z" fill="url(#oi-coral)" stroke="#991B1B" stroke-width="0.6"/>
    <path d="M7.5 3H11.5L10.8 11H6.3L7.5 3Z" fill="url(#oi-ice)"/>
    <path d="M14.5 3H18L19.4 11H15.5L14.5 3Z" fill="url(#oi-sky)"/>
  `),

  /** Etichetta reparto (teal brillante con anello bianco e laccio oro) */
  tag: svgIcon(`
    <path d="M3.2 4.6C3.2 3.8 3.8 3.2 4.6 3.2H10.8C11.3 3.2 11.8 3.4 12.2 3.8L20.4 12C21.2 12.8 21.2 14 20.4 14.8L14.8 20.4C14 21.2 12.8 21.2 12 20.4L3.8 12.2C3.4 11.8 3.2 11.3 3.2 10.8V4.6Z" fill="url(#oi-teal)" stroke="#0F766E" stroke-width="0.7"/>
    <path d="M4.2 4.2H10.6L18.5 12.1L16.2 14.4L4.2 4.2Z" fill="url(#oi-gloss)"/>
    <circle cx="7.6" cy="7.6" r="1.9" fill="#FFFFFF" stroke="#0F766E" stroke-width="0.6"/>
  `),

  /** Marca / Sigillo badge (viola Fluent con stella oro) */
  brand: svgIcon(`
    <path d="M8.5 14.2L6.8 21.2L12 18.8L17.2 21.2L15.5 14.2" fill="url(#oi-gold)" stroke="#B45309" stroke-width="0.6" stroke-linejoin="round"/>
    <circle cx="12" cy="9.5" r="6.4" fill="url(#oi-violet)" stroke="#5B21B6" stroke-width="0.7"/>
    <path d="M7.2 6.8C8.3 4.8 10.1 3.7 12 3.7C13.9 3.7 15.7 4.8 16.8 6.8H7.2Z" fill="url(#oi-gloss)"/>
    <path d="M12 6.2L13 8.3L15.3 8.6L13.6 10.2L14 12.4L12 11.3L10 12.4L10.4 10.2L8.7 8.6L11 8.3L12 6.2Z" fill="url(#oi-gold-light)" stroke="#B45309" stroke-width="0.45" stroke-linejoin="round"/>
  `),

  /** Pacco / Articolo 3D isometrico (oro caldo stratificato + nastro azzurro) */
  box: svgIcon(`
    <path d="M12 2.6L20.6 7.4L12 12.2L3.4 7.4L12 2.6Z" fill="url(#oi-gold-light)" stroke="#B45309" stroke-width="0.6" stroke-linejoin="round"/>
    <path d="M3.4 7.4L12 12.2V21.4L3.4 16.6V7.4Z" fill="url(#oi-gold)" stroke="#B45309" stroke-width="0.6" stroke-linejoin="round"/>
    <path d="M20.6 7.4L12 12.2V21.4L20.6 16.6V7.4Z" fill="url(#oi-gold-deep)" stroke="#92400E" stroke-width="0.6" stroke-linejoin="round"/>
    <path d="M7.6 5.1L16.3 9.8V13.4L14 14.7V11.1L5.4 6.3L7.6 5.1Z" fill="url(#oi-sky)" stroke="#0369A1" stroke-width="0.45"/>
  `),

  /** Voci di cassa / Aggiunte e Detrazioni (banconota smeraldo + moneta oro Fluent) */
  cash: svgIcon(`
    <rect x="2.4" y="4.8" width="17.2" height="11.4" rx="2.4" fill="url(#oi-emerald)" stroke="#047857" stroke-width="0.7"/>
    <path d="M3.2 6.8C3.2 5.9 3.9 5.3 4.8 5.3H17.2C18.1 5.3 18.8 5.9 18.8 6.8V9.4H3.2V6.8Z" fill="url(#oi-gloss)"/>
    <rect x="4.6" y="7" width="12.8" height="7" rx="1.2" fill="none" stroke="#D1FAE5" stroke-opacity="0.72" stroke-width="0.85"/>
    <circle cx="11" cy="10.5" r="2.2" fill="#ECFDF5" fill-opacity="0.9"/>
    <circle cx="17.2" cy="16.2" r="4.6" fill="url(#oi-gold)" stroke="#B45309" stroke-width="0.7"/>
    <circle cx="17.2" cy="16.2" r="3" fill="url(#oi-gold-light)"/>
    <path d="M15.8 15.2H18.6M17.2 13.8V16.6M15.8 18H18.6" stroke="#92400E" stroke-width="1.15" stroke-linecap="round"/>
  `),

  /** Cartella archivio / liste salvate (oro/giallo caldo stratificato Windows 11) */
  folder: svgIcon(`
    <path d="M2.6 6.2C2.6 4.8 3.7 3.7 5.1 3.7H9.6C10.3 3.7 11 4.1 11.4 4.7L12.5 6.3H18.9C20.3 6.3 21.4 7.4 21.4 8.8V17.8C21.4 19.2 20.3 20.3 18.9 20.3H5.1C3.7 20.3 2.6 19.2 2.6 17.8V6.2Z" fill="url(#oi-gold-deep)" stroke="#B45309" stroke-width="0.65"/>
    <rect x="4.8" y="6.8" width="14.4" height="4.4" rx="1.2" fill="url(#oi-paper)"/>
    <path d="M2.6 10.1C2.6 9 3.5 8.2 4.6 8.2H19.4C20.5 8.2 21.4 9 21.4 10.1V17.9C21.4 19.3 20.3 20.3 18.9 20.3H5.1C3.7 20.3 2.6 19.3 2.6 17.9V10.1Z" fill="url(#oi-gold-light)" stroke="#D97706" stroke-width="0.65"/>
    <path d="M3.2 10.2C3.2 9.4 3.9 8.8 4.7 8.8H19.3C20.1 8.8 20.8 9.4 20.8 10.2V12.4H3.2V10.2Z" fill="url(#oi-gloss)"/>
  `),

  /** Salva lista (floppy blu Office + etichetta bianca + mini matita oro) */
  saveEdit: svgIcon(`
    <path d="M3.2 5C3.2 3.8 4.2 2.8 5.4 2.8H15.5L19.4 6.7V18.4C19.4 19.6 18.4 20.6 17.2 20.6H5.4C4.2 20.6 3.2 19.6 3.2 18.4V5Z" fill="url(#oi-blue)" stroke="#004C8C" stroke-width="0.7" stroke-linejoin="round"/>
    <rect x="6.4" y="3.1" width="7.4" height="5.2" rx="1" fill="url(#oi-silver)" stroke="#475569" stroke-width="0.5"/>
    <rect x="11.2" y="4" width="1.6" height="3.3" rx="0.5" fill="#00529B"/>
    <rect x="6.2" y="12.2" width="10.2" height="8.1" rx="1.2" fill="url(#oi-paper)" stroke="#0284C7" stroke-width="0.5"/>
    <rect x="7.8" y="14.2" width="6.2" height="1.3" rx="0.65" fill="#38BDF8"/>
    <path d="M13.5 21.1L14.2 17.9L19.1 13C19.7 12.4 20.6 12.4 21.2 13L21.5 13.3C22.1 13.9 22.1 14.8 21.5 15.4L16.6 20.3L13.5 21.1Z" fill="url(#oi-gold)" stroke="#92400E" stroke-width="0.6" stroke-linejoin="round"/>
  `),

  /** Esporta backup (freccia blu intenso in vaschetta azzurra) */
  download: svgIcon(`
    <path d="M3.2 15.6C3.2 14.9 3.8 14.3 4.5 14.3H6.4V17.4H17.6V14.3H19.5C20.2 14.3 20.8 14.9 20.8 15.6V18.8C20.8 20.1 19.7 21.2 18.4 21.2H5.6C4.3 21.2 3.2 20.1 3.2 18.8V15.6Z" fill="url(#oi-sky)" stroke="#0369A1" stroke-width="0.65"/>
    <path d="M9.6 3.2C9.6 2.7 10 2.3 10.5 2.3H13.5C14 2.3 14.4 2.7 14.4 3.2V10.1H17.2C17.8 10.1 18.1 10.8 17.7 11.3L12.6 16.5C12.3 16.8 11.7 16.8 11.4 16.5L6.3 11.3C5.9 10.8 6.2 10.1 6.8 10.1H9.6V3.2Z" fill="url(#oi-blue)" stroke="#004C8C" stroke-width="0.65" stroke-linejoin="round"/>
    <rect x="10.4" y="3.2" width="1.6" height="6.8" rx="0.8" fill="url(#oi-gloss)"/>
  `),

  /** Ripristina backup (freccia verde smeraldo che sale dalla vaschetta blu) */
  upload: svgIcon(`
    <path d="M3.2 15.6C3.2 14.9 3.8 14.3 4.5 14.3H6.4V17.4H17.6V14.3H19.5C20.2 14.3 20.8 14.9 20.8 15.6V18.8C20.8 20.1 19.7 21.2 18.4 21.2H5.6C4.3 21.2 3.2 20.1 3.2 18.8V15.6Z" fill="url(#oi-blue)" stroke="#004C8C" stroke-width="0.65"/>
    <path d="M11.4 2.8C11.7 2.5 12.3 2.5 12.6 2.8L17.7 8C18.1 8.5 17.8 9.2 17.2 9.2H14.4V15.5C14.4 16 14 16.4 13.5 16.4H10.5C10 16.4 9.6 16 9.6 15.5V9.2H6.8C6.2 9.2 5.9 8.5 6.3 8L11.4 2.8Z" fill="url(#oi-emerald)" stroke="#047857" stroke-width="0.65" stroke-linejoin="round"/>
    <rect x="10.4" y="8.8" width="1.6" height="6.4" rx="0.8" fill="url(#oi-gloss)"/>
  `),

  /** Esporta archivio (foglio documento tabellare blu/smeraldo + freccia uscente) */
  exportFile: svgIcon(`
    <path d="M3.4 4.4C3.4 3.2 4.4 2.3 5.6 2.3H13.4L17.6 6.5V19.6C17.6 20.8 16.6 21.7 15.4 21.7H5.6C4.4 21.7 3.4 20.8 3.4 19.6V4.4Z" fill="url(#oi-paper)" stroke="#0284C7" stroke-width="0.8" stroke-linejoin="round"/>
    <path d="M13.2 2.3L17.6 6.7H14.4C13.7 6.7 13.2 6.2 13.2 5.5V2.3Z" fill="url(#oi-sky)"/>
    <rect x="5.6" y="7.8" width="7.2" height="1.9" rx="0.95" fill="url(#oi-blue)"/>
    <rect x="5.6" y="11.2" width="5.4" height="1.7" rx="0.85" fill="url(#oi-sky)"/>
    <rect x="5.6" y="14.4" width="6.4" height="1.7" rx="0.85" fill="url(#oi-emerald-light)"/>
    <circle cx="16.8" cy="16.4" r="4.9" fill="url(#oi-emerald)" stroke="#FFFFFF" stroke-width="1"/>
    <path d="M14.7 16.4H18.8M17 14.5L19 16.4L17 18.3" stroke="#FFFFFF" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>
  `),

  /** Guida all'uso (libro viola stile OneNote + pagine bianche + segnalibro oro) */
  book: svgIcon(`
    <path d="M4.2 4.8C4.2 3.4 5.3 2.4 6.7 2.4H18.8C19.6 2.4 20.2 3 20.2 3.8V18.4C20.2 19.2 19.6 19.8 18.8 19.8H6.5C5.2 19.8 4.2 18.8 4.2 17.5V4.8Z" fill="url(#oi-violet)" stroke="#4C1D95" stroke-width="0.7"/>
    <path d="M4.2 17.8C4.2 16.5 5.3 15.6 6.6 15.6H20.2V19.6C20.2 20.6 19.4 21.4 18.4 21.4H6.6C5.3 21.4 4.2 20.3 4.2 19V17.8Z" fill="url(#oi-paper)" stroke="#6D28D9" stroke-width="0.7"/>
    <path d="M13.5 2.4H16.8V9.4L15.15 8L13.5 9.4V2.4Z" fill="url(#oi-gold)" stroke="#B45309" stroke-width="0.45"/>
    <rect x="7" y="6.8" width="4.8" height="1.5" rx="0.75" fill="#EDE9FE"/>
    <rect x="7" y="9.8" width="5.8" height="1.5" rx="0.75" fill="#DDD6FE"/>
    <line x1="6.8" y1="18.5" x2="18.4" y2="18.5" stroke="#CBD5E1" stroke-width="1.1" stroke-linecap="round"/>
  `),

  /** Informazioni (sfera blu intenso Fluent con 'i' bianca nitida) */
  info: svgIcon(`
    <circle cx="12" cy="12" r="9.8" fill="url(#oi-blue)" stroke="#004C8C" stroke-width="0.75"/>
    <path d="M5 10.4C5.8 6.8 8.6 4.2 12 4.2C15.4 4.2 18.2 6.8 19 10.4H5Z" fill="url(#oi-gloss)"/>
    <circle cx="12" cy="7.6" r="1.45" fill="#FFFFFF"/>
    <rect x="10.7" y="10.6" width="2.6" height="6.8" rx="1.3" fill="#FFFFFF"/>
  `),

  /** Esci dall'app (porta chiara ad alto contrasto + freccia rosso corallo piena) */
  logout: svgIcon(`
    <path d="M4.6 3.2H12.2C13.3 3.2 14.2 4.1 14.2 5.2V18.8C14.2 19.9 13.3 20.8 12.2 20.8H4.6C3.5 20.8 2.6 19.9 2.6 18.8V5.2C2.6 4.1 3.5 3.2 4.6 3.2Z" fill="url(#oi-ice)" stroke="#0284C7" stroke-width="0.7"/>
    <rect x="5" y="5.4" width="6.8" height="13.2" rx="1.2" fill="url(#oi-blue-deep)" fill-opacity="0.2"/>
    <path d="M15.8 7.5L21.3 12L15.8 16.5V13.8H9.2C8.4 13.8 7.8 13.2 7.8 12.4V11.6C7.8 10.8 8.4 10.2 9.2 10.2H15.8V7.5Z" fill="url(#oi-coral)" stroke="#FFFFFF" stroke-width="0.85" stroke-linejoin="round"/>
  `),

  /** Elenco / lista (scheda chiara con 3 righe puntate blu, azzurro e smeraldo) */
  list: svgIcon(`
    <rect x="2.6" y="3.2" width="18.8" height="17.6" rx="3.4" fill="url(#oi-paper)" stroke="#94A3B8" stroke-width="0.75"/>
    <circle cx="6.8" cy="8.1" r="1.55" fill="url(#oi-blue)"/>
    <rect x="10" y="7" width="8.6" height="2.2" rx="1.1" fill="url(#oi-blue)"/>
    <circle cx="6.8" cy="12" r="1.55" fill="url(#oi-sky)"/>
    <rect x="10" y="10.9" width="8.6" height="2.2" rx="1.1" fill="url(#oi-sky)"/>
    <circle cx="6.8" cy="15.9" r="1.55" fill="url(#oi-emerald)"/>
    <rect x="10" y="14.8" width="6.8" height="2.2" rx="1.1" fill="url(#oi-emerald)"/>
  `),

  /** Lista della spesa (scheda verde smeraldo + foglio bianco + spunte smeraldo + clip oro) */
  listCheck: svgIcon(`
    <rect x="3.2" y="3.2" width="17.6" height="18.6" rx="3.2" fill="url(#oi-emerald)" stroke="#065F46" stroke-width="0.7"/>
    <rect x="5.4" y="5.6" width="13.2" height="14" rx="1.8" fill="url(#oi-paper)"/>
    <rect x="8.2" y="1.9" width="7.6" height="3.2" rx="1.4" fill="url(#oi-gold)" stroke="#B45309" stroke-width="0.55"/>
    <circle cx="8.4" cy="10.1" r="1.85" fill="url(#oi-emerald)"/>
    <path d="M7.5 10.1L8.15 10.75L9.45 9.35" stroke="#FFFFFF" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="11.4" y="9.3" width="5.4" height="1.6" rx="0.8" fill="url(#oi-blue)"/>
    <circle cx="8.4" cy="15.3" r="1.85" fill="url(#oi-emerald)"/>
    <path d="M7.5 15.3L8.15 15.95L9.45 14.55" stroke="#FFFFFF" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="11.4" y="14.5" width="4.4" height="1.6" rx="0.8" fill="url(#oi-sky)"/>
  `),

  /** Altre opzioni orizzontali (3 sfere blu Fluent con riflesso) */
  dots: svgIcon(`
    <circle cx="5.4" cy="12" r="2.4" fill="url(#oi-blue)" stroke="#004C8C" stroke-width="0.5"/>
    <circle cx="12" cy="12" r="2.4" fill="url(#oi-sky)" stroke="#0369A1" stroke-width="0.5"/>
    <circle cx="18.6" cy="12" r="2.4" fill="url(#oi-blue)" stroke="#004C8C" stroke-width="0.5"/>
    <circle cx="4.7" cy="11.2" r="0.7" fill="#FFFFFF" fill-opacity="0.8"/>
    <circle cx="11.3" cy="11.2" r="0.7" fill="#FFFFFF" fill-opacity="0.85"/>
    <circle cx="17.9" cy="11.2" r="0.7" fill="#FFFFFF" fill-opacity="0.8"/>
  `),

  /** Menu utilità verticale header (3 sfere luminose bianco-oro ad alto contrasto su blu) */
  dotsVertical: svgIcon(`
    <circle cx="12" cy="5.2" r="2.3" fill="url(#oi-ice)" stroke="#7DD3FC" stroke-width="0.55"/>
    <circle cx="12" cy="12" r="2.3" fill="url(#oi-gold-light)" stroke="#F59E0B" stroke-width="0.55"/>
    <circle cx="12" cy="18.8" r="2.3" fill="url(#oi-ice)" stroke="#7DD3FC" stroke-width="0.55"/>
    <circle cx="11.3" cy="4.5" r="0.65" fill="#FFFFFF"/>
    <circle cx="11.3" cy="11.3" r="0.65" fill="#FFFFFF"/>
    <circle cx="11.3" cy="18.1" r="0.65" fill="#FFFFFF"/>
  `),

  /** Carrello contatore spesa (oro caldo pieno con dettagli bianchi e ruote azzurre) */
  cart: svgIcon(`
    <path d="M2.2 4.3H4.7C5.3 4.3 5.8 4.7 5.9 5.3L7.8 14.6C8 15.5 8.8 16.1 9.7 16.1H17.8C18.6 16.1 19.4 15.5 19.6 14.7L21.3 8.1C21.5 7.4 20.9 6.7 20.2 6.7H6.2" stroke="url(#oi-ice)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M6.4 7.1H20.4L18.9 14.5C18.7 15.1 18.2 15.5 17.5 15.5H9.6C8.9 15.5 8.3 15 8.1 14.3L6.4 7.1Z" fill="url(#oi-gold-light)" stroke="#D97706" stroke-width="0.55"/>
    <path d="M7 7.6H19.8L19.2 10.6H7.7L7 7.6Z" fill="url(#oi-gloss)"/>
    <circle cx="9.6" cy="19.6" r="2" fill="url(#oi-sky)" stroke="#FFFFFF" stroke-width="0.7"/>
    <circle cx="17.2" cy="19.6" r="2" fill="url(#oi-sky)" stroke="#FFFFFF" stroke-width="0.7"/>
  `),

  /** Ricerca (lente azzurra lucida con riflesso e manico blu profondo) */
  search: svgIcon(`
    <path d="M15.4 15.4L20.6 20.6" stroke="url(#oi-blue-deep)" stroke-width="3.2" stroke-linecap="round"/>
    <circle cx="10.6" cy="10.6" r="7.4" fill="url(#oi-blue)"/>
    <circle cx="10.6" cy="10.6" r="5.3" fill="url(#oi-ice)"/>
    <path d="M7.6 8.3C8.4 7.1 9.8 6.4 11.4 6.6" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round"/>
  `),

  /** Torna in cima (freccia blu intenso verso barra azzurra superiore) */
  scrollTop: svgIcon(`
    <rect x="4" y="3.2" width="16" height="3" rx="1.5" fill="url(#oi-sky)" stroke="#0369A1" stroke-width="0.55"/>
    <path d="M11.3 7.6C11.7 7.2 12.3 7.2 12.7 7.6L18.2 13.1C18.7 13.6 18.3 14.4 17.6 14.4H14.5V20C14.5 20.6 14 21 13.5 21H10.5C10 21 9.5 20.6 9.5 20V14.4H6.4C5.7 14.4 5.3 13.6 5.8 13.1L11.3 7.6Z" fill="url(#oi-blue)" stroke="#004C8C" stroke-width="0.65" stroke-linejoin="round"/>
    <rect x="10.4" y="13.4" width="1.5" height="6.4" rx="0.75" fill="url(#oi-gloss)"/>
  `),

  /** Smartphone verticale (overlay blocco orientamento) */
  phonePortrait: svgIcon(`
    <rect x="5.4" y="2.2" width="13.2" height="19.6" rx="3" fill="url(#oi-silver)" stroke="#FFFFFF" stroke-width="0.8"/>
    <rect x="7" y="4.2" width="10" height="14.2" rx="1.3" fill="url(#oi-sky)"/>
    <rect x="8.3" y="6" width="7.4" height="3.2" rx="0.9" fill="url(#oi-gold-light)"/>
    <rect x="8.3" y="10.4" width="7.4" height="2" rx="0.8" fill="#FFFFFF" fill-opacity="0.88"/>
    <rect x="8.3" y="13.4" width="5.2" height="2" rx="0.8" fill="#E0F2FE"/>
    <rect x="9.8" y="19.6" width="4.4" height="1.1" rx="0.55" fill="#1E293B"/>
  `)
};

/** Restituisce l'HTML SVG di un'icona Office, con eventuale classe aggiuntiva */
export function getOfficeIcon(name: OfficeIconName, extraClass = ""): string {
  const raw = OFFICE_ICONS[name];
  if (!extraClass) return raw;
  return raw.replace('class="office-ico', `class="office-ico ${extraClass}`);
}

/** Assicura che i gradienti SVG condivisi siano montati una sola volta nel body */
export function ensureOfficeIconDefs(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(DEFS_ID)) return;
  const wrap = document.createElement("div");
  wrap.innerHTML = OFFICE_ICON_DEFS_SVG;
  const svg = wrap.firstElementChild;
  if (svg && document.body) {
    document.body.insertBefore(svg, document.body.firstChild);
  }
}

/**
 * Popola automaticamente tutti i contenitori statici in index.html
 * contrassegnati con [data-office-icon="..."] utilizzando questa libreria.
 */
export function mountStaticOfficeIcons(root: ParentNode = document): void {
  ensureOfficeIconDefs();
  if (!root || typeof root.querySelectorAll !== "function") return;
  root.querySelectorAll<HTMLElement>("[data-office-icon]").forEach((el) => {
    const iconName = el.dataset.officeIcon as OfficeIconName | undefined;
    if (!iconName || !OFFICE_ICONS[iconName]) return;
    const extraCls = el.dataset.officeClass || "";
    el.innerHTML = getOfficeIcon(iconName, extraCls);
  });
}

// Export nominali per importazioni selettive
export const OfficePlusIcon = OFFICE_ICONS.plus;
export const OfficePlusFabIcon = OFFICE_ICONS.plusFab;
export const OfficePlusCircleIcon = OFFICE_ICONS.plusCircle;
export const OfficeAdjAddCircleIcon = OFFICE_ICONS.adjAddCircle;
export const OfficeAdjDeductCircleIcon = OFFICE_ICONS.adjDeductCircle;
export const OfficeCheckIcon = OFFICE_ICONS.check;
export const OfficeUndoIcon = OFFICE_ICONS.undo;
export const OfficeCloseCircleIcon = OFFICE_ICONS.closeCircle;
export const OfficeCloseXIcon = OFFICE_ICONS.closeX;
export const OfficeTrashIcon = OFFICE_ICONS.trash;
export const OfficePencilIcon = OFFICE_ICONS.pencil;
export const OfficeReplaceIcon = OFFICE_ICONS.replace;
export const OfficeFilterClearIcon = OFFICE_ICONS.filterClear;
export const OfficeTipBulbIcon = OFFICE_ICONS.tipBulb;
export const OfficeStarIcon = OFFICE_ICONS.star;
export const OfficeStarFilledIcon = OFFICE_ICONS.starFilled;
export const OfficePaletteIcon = OFFICE_ICONS.palette;
export const OfficeCopyIcon = OFFICE_ICONS.copy;
export const OfficeGripIcon = OFFICE_ICONS.grip;
export const OfficeChevronLeftIcon = OFFICE_ICONS.chevronLeft;
export const OfficeChevronRightIcon = OFFICE_ICONS.chevronRight;
export const OfficeChevronDownIcon = OFFICE_ICONS.chevronDown;
export const OfficeCalendarIcon = OFFICE_ICONS.calendar;
export const OfficeReceiptIcon = OFFICE_ICONS.receipt;
export const OfficeChartIcon = OFFICE_ICONS.chart;
export const OfficeStoreIcon = OFFICE_ICONS.store;
export const OfficeTagIcon = OFFICE_ICONS.tag;
export const OfficeBoxIcon = OFFICE_ICONS.box;
export const OfficeFolderIcon = OFFICE_ICONS.folder;
export const OfficeSaveEditIcon = OFFICE_ICONS.saveEdit;
export const OfficeDownloadIcon = OFFICE_ICONS.download;
export const OfficeUploadIcon = OFFICE_ICONS.upload;
export const OfficeExportFileIcon = OFFICE_ICONS.exportFile;
export const OfficeBookIcon = OFFICE_ICONS.book;
export const OfficeInfoIcon = OFFICE_ICONS.info;
export const OfficeLogoutIcon = OFFICE_ICONS.logout;
export const OfficeListIcon = OFFICE_ICONS.list;
export const OfficeListCheckIcon = OFFICE_ICONS.listCheck;
export const OfficeDotsIcon = OFFICE_ICONS.dots;
export const OfficeDotsVerticalIcon = OFFICE_ICONS.dotsVertical;
export const OfficeCartIcon = OFFICE_ICONS.cart;
export const OfficeSearchIcon = OFFICE_ICONS.search;
export const OfficeScrollTopIcon = OFFICE_ICONS.scrollTop;
export const OfficePhonePortraitIcon = OFFICE_ICONS.phonePortrait;
