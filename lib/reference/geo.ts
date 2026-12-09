/**
 * Référentiels pays (ISO 3166-1 alpha-2) et devises (ISO 4217, restreintes
 * à SUPPORTED_CURRENCIES).
 *
 * Source : données CLDR/ICU embarquées dans le runtime (Intl). Aucune API
 * tierce, aucune clé : la liste suit la version d'ICU de Node. Exposé côté
 * client via /api/reference/countries et /api/reference/currencies.
 * Module isomorphe : utilisable aussi bien dans les server actions (validation)
 * que dans le navigateur.
 */

export type ReferenceLocale = "fr" | "en" | "zh";

export type CountryOption = { code: string; name: string };
export type CurrencyOption = { code: string; name: string; symbol: string };

const SUPPORTED: readonly ReferenceLocale[] = ["fr", "en", "zh"];

export function toReferenceLocale(value: unknown): ReferenceLocale {
  return SUPPORTED.includes(value as ReferenceLocale)
    ? (value as ReferenceLocale)
    : "fr";
}

/**
 * Codes région connus d'ICU qui ne sont pas des pays ISO 3166-1 courants :
 * codes historiques (DD, SU, YU…), réservations exceptionnelles (AC, EA, IC…),
 * groupements (EU, UN…) et pseudo-régions (XA, XB, ZZ).
 */
const NON_COUNTRY_REGIONS = new Set([
  "AC", "AN", "BU", "CP", "CQ", "CS", "DD", "DG", "DY", "EA", "EU", "EZ",
  "FX", "HV", "IC", "NH", "QO", "RH", "SU", "TA", "TP", "UK", "UN", "VD",
  "XA", "XB", "YD", "YU", "ZR", "ZZ",
]);

/**
 * Devises proposées aux tenants : Ariary, Euro, Dollar US, Yuan.
 * Ordre conservé dans les listes déroulantes.
 */
export const SUPPORTED_CURRENCIES = ["MGA", "EUR", "USD", "CNY"] as const;

let countryCodes: string[] | null = null;

function allCountryCodes(): string[] {
  if (countryCodes) return countryCodes;
  const dn = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
  const codes: string[] = [];
  for (let a = 65; a <= 90; a++) {
    for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      if (!NON_COUNTRY_REGIONS.has(code) && dn.of(code)) codes.push(code);
    }
  }
  countryCodes = codes;
  return codes;
}

function allCurrencyCodes(): readonly string[] {
  return SUPPORTED_CURRENCIES;
}

const countryCache = new Map<ReferenceLocale, CountryOption[]>();
const currencyCache = new Map<ReferenceLocale, CurrencyOption[]>();

export function listCountries(locale: ReferenceLocale): CountryOption[] {
  const cached = countryCache.get(locale);
  if (cached) return cached;
  const dn = new Intl.DisplayNames([locale], { type: "region" });
  const collator = new Intl.Collator(locale);
  const list = allCountryCodes()
    .map((code) => ({ code, name: dn.of(code) ?? code }))
    .sort((x, y) => collator.compare(x.name, y.name));
  countryCache.set(locale, list);
  return list;
}

function currencySymbol(code: string, locale: ReferenceLocale): string {
  try {
    const part = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
    })
      .formatToParts(0)
      .find((p) => p.type === "currency");
    return part?.value ?? code;
  } catch {
    return code;
  }
}

export function listCurrencies(locale: ReferenceLocale): CurrencyOption[] {
  const cached = currencyCache.get(locale);
  if (cached) return cached;
  const dn = new Intl.DisplayNames([locale], { type: "currency" });
  const list = allCurrencyCodes().map((code) => ({
    code,
    name: dn.of(code) ?? code,
    symbol: currencySymbol(code, locale),
  }));
  currencyCache.set(locale, list);
  return list;
}

export function isKnownCountry(code: string): boolean {
  return allCountryCodes().includes(code);
}

export function isKnownCurrency(code: string): boolean {
  return allCurrencyCodes().includes(code);
}
