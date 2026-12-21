import { Injectable, computed, signal } from '@angular/core';

const CURRENCY_KEY = 'fbt1-currency';

export interface CurrencyOption {
  code: string;
  name: string;
}

/** Currencies offered in the picker (ISO 4217 codes). */
export const CURRENCIES: CurrencyOption[] = [
  { code: 'INR', name: 'Indian Rupee' },
  { code: 'EUR', name: 'Euro' },
  { code: 'USD', name: 'US Dollar' },
  { code: 'GBP', name: 'British Pound' },
  { code: 'AED', name: 'UAE Dirham' },
  { code: 'SAR', name: 'Saudi Riyal' },
  { code: 'QAR', name: 'Qatari Riyal' },
  { code: 'KWD', name: 'Kuwaiti Dinar' },
  { code: 'BHD', name: 'Bahraini Dinar' },
  { code: 'OMR', name: 'Omani Rial' },
  { code: 'CAD', name: 'Canadian Dollar' },
  { code: 'AUD', name: 'Australian Dollar' },
  { code: 'NZD', name: 'New Zealand Dollar' },
  { code: 'SGD', name: 'Singapore Dollar' },
  { code: 'MYR', name: 'Malaysian Ringgit' },
  { code: 'HKD', name: 'Hong Kong Dollar' },
  { code: 'CHF', name: 'Swiss Franc' },
  { code: 'SEK', name: 'Swedish Krona' },
  { code: 'NOK', name: 'Norwegian Krone' },
  { code: 'DKK', name: 'Danish Krone' },
  { code: 'PLN', name: 'Polish Złoty' },
  { code: 'CZK', name: 'Czech Koruna' },
  { code: 'HUF', name: 'Hungarian Forint' },
  { code: 'TRY', name: 'Turkish Lira' },
  { code: 'JPY', name: 'Japanese Yen' },
  { code: 'CNY', name: 'Chinese Yuan' },
  { code: 'KRW', name: 'South Korean Won' },
  { code: 'THB', name: 'Thai Baht' },
  { code: 'IDR', name: 'Indonesian Rupiah' },
  { code: 'PHP', name: 'Philippine Peso' },
  { code: 'PKR', name: 'Pakistani Rupee' },
  { code: 'BDT', name: 'Bangladeshi Taka' },
  { code: 'LKR', name: 'Sri Lankan Rupee' },
  { code: 'NPR', name: 'Nepalese Rupee' },
  { code: 'ZAR', name: 'South African Rand' },
  { code: 'NGN', name: 'Nigerian Naira' },
  { code: 'KES', name: 'Kenyan Shilling' },
  { code: 'EGP', name: 'Egyptian Pound' },
  { code: 'BRL', name: 'Brazilian Real' },
  { code: 'MXN', name: 'Mexican Peso' },
];

const EUROZONE = ['AT', 'BE', 'HR', 'CY', 'EE', 'FI', 'FR', 'DE', 'GR', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PT', 'SK', 'SI', 'ES'];

/** Country (region) code → currency, for picking a sensible default. */
const REGION_CURRENCY: Record<string, string> = {
  ...Object.fromEntries(EUROZONE.map((r) => [r, 'EUR'])),
  IN: 'INR', US: 'USD', GB: 'GBP', AE: 'AED', SA: 'SAR', QA: 'QAR', KW: 'KWD', BH: 'BHD', OM: 'OMR',
  CA: 'CAD', AU: 'AUD', NZ: 'NZD', SG: 'SGD', MY: 'MYR', HK: 'HKD', CH: 'CHF', SE: 'SEK', NO: 'NOK',
  DK: 'DKK', PL: 'PLN', CZ: 'CZK', HU: 'HUF', TR: 'TRY', JP: 'JPY', CN: 'CNY', KR: 'KRW', TH: 'THB',
  ID: 'IDR', PH: 'PHP', PK: 'PKR', BD: 'BDT', LK: 'LKR', NP: 'NPR', ZA: 'ZAR', NG: 'NGN', KE: 'KES',
  EG: 'EGP', BR: 'BRL', MX: 'MXN',
};

function browserLocale(): string {
  try {
    return navigator.language || 'en';
  } catch {
    return 'en';
  }
}

/** Currency for the phone's region, e.g. "en-IN" → INR. Falls back to EUR. */
export function detectCurrency(locale = browserLocale()): string {
  try {
    const region = new Intl.Locale(locale).maximize().region;
    if (region && REGION_CURRENCY[region]) return REGION_CURRENCY[region];
  } catch {
    // Unknown locale: use the fallback.
  }
  return 'EUR';
}

function loadCurrency(): string {
  try {
    const saved = localStorage.getItem(CURRENCY_KEY);
    if (saved && CURRENCIES.some((c) => c.code === saved)) return saved;
    // People who used the app before this setting existed entered euros: keep showing €.
    if (Object.keys(JSON.parse(localStorage.getItem('fbt1') || '{}')).length) return 'EUR';
  } catch {
    // Storage unavailable: fall through to detection.
  }
  return detectCurrency();
}

/** The currency the user picked, and how to show amounts in it. */
@Injectable({ providedIn: 'root' })
export class CurrencyService {
  private readonly locale = browserLocale();
  private readonly own = signal(loadCurrency());
  /** The family's currency, while sharing. */
  readonly shared = signal<string | null>(null);
  readonly code = computed(() => this.shared() ?? this.own());

  private readonly fmt = computed(() => this.formatter({}));
  private readonly fmtWhole = computed(() => this.formatter({ maximumFractionDigits: 0, minimumFractionDigits: 0 }));
  private readonly fmtPdf = computed(() => {
    // The PDF's built-in font has no ₹, ₺, ₩ … so use the code ("INR 1,234.00") for those.
    const sample = this.fmt().format(1);
    return /[^\u0000-\u00ff€]/.test(sample.replace(/[\u202f\u00a0]/g, ' '))
      ? this.formatter({ currencyDisplay: 'code' })
      : this.fmt();
  });

  /** Just the symbol, e.g. "₹" or "€". */
  readonly symbol = computed(
    () => this.fmt().formatToParts(0).find((p) => p.type === 'currency')?.value ?? this.code(),
  );

  /** e.g. ₹1,234.50 / 1.234,50 € — in the user's own number style. */
  format(n: number): string {
    return this.fmt().format(n);
  }

  /** Rounded, for tight spaces like the middle of the pie chart. */
  formatWhole(n: number): string {
    return this.fmtWhole().format(n);
  }

  /** Same as format(), but only with characters the PDF font can draw. */
  formatPdf(n: number): string {
    return this.fmtPdf().format(n).replace(/[\u202f\u00a0]/g, ' ');
  }

  set(code: string): void {
    if (!CURRENCIES.some((c) => c.code === code)) return;
    try {
      localStorage.setItem(CURRENCY_KEY, code);
    } catch (err) {
      console.warn('Storage error', err);
    }
    this.own.set(code);
  }

  private formatter(extra: Intl.NumberFormatOptions): Intl.NumberFormat {
    const opts: Intl.NumberFormatOptions = { style: 'currency', currency: this.code(), ...extra };
    try {
      return new Intl.NumberFormat(this.locale, opts);
    } catch {
      return new Intl.NumberFormat('en', opts);
    }
  }
}
