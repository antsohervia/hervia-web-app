import { DATE_PLACEHOLDER } from "./config";

export type DateInput = string | number | Date;

export type DateFormatter = {
  /** Fuseau du lecteur, `null` tant qu'il n'est pas connu. */
  timeZone: string | null;
  /**
   * Instant (timestamptz) affiché dans le fuseau du lecteur.
   * Renvoie `DATE_PLACEHOLDER` tant que ce fuseau est inconnu.
   */
  instant: (value: DateInput, opts?: Intl.DateTimeFormatOptions) => string;
  /**
   * Date calendaire (colonne `date`, ex. livraison estimée) : formatée en UTC
   * pour que le jour affiché soit le même partout dans le monde.
   */
  calendar: (value: DateInput, opts?: Intl.DateTimeFormatOptions) => string;
};

export const DATE_SHORT: Intl.DateTimeFormatOptions = { dateStyle: "short" };
export const DATETIME_SHORT: Intl.DateTimeFormatOptions = {
  dateStyle: "short",
  timeStyle: "short",
};
/** Avec les secondes (journaux d'audit). */
export const DATETIME_SECONDS: Intl.DateTimeFormatOptions = {
  dateStyle: "short",
  timeStyle: "medium",
};

const cache = new Map<string, Intl.DateTimeFormat>();

function getFormat(
  locale: string,
  opts: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(opts)}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, opts);
    cache.set(key, f);
  }
  return f;
}

function toDate(value: DateInput): Date {
  return value instanceof Date ? value : new Date(value);
}

export function makeDateFormatter(
  locale: string,
  timeZone: string | null,
): DateFormatter {
  return {
    timeZone,
    instant(value, opts = DATETIME_SHORT) {
      if (!timeZone) return DATE_PLACEHOLDER;
      const d = toDate(value);
      if (Number.isNaN(d.getTime())) return DATE_PLACEHOLDER;
      return getFormat(locale, { ...opts, timeZone }).format(d);
    },
    calendar(value, opts = DATE_SHORT) {
      const d = toDate(value);
      if (Number.isNaN(d.getTime())) return DATE_PLACEHOLDER;
      return getFormat(locale, { ...opts, timeZone: "UTC" }).format(d);
    },
  };
}
