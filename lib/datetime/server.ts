import "server-only";
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import { isValidTimeZone, TZ_COOKIE } from "./config";
import { makeDateFormatter, type DateFormatter } from "./format";
import { zonedDayEndUtc, zonedDayStartUtc } from "./zoned";

/** Fuseau IANA du navigateur du lecteur (cookie `tz`), `null` si inconnu. */
export async function getViewerTimeZone(): Promise<string | null> {
  const store = await cookies();
  const raw = store.get(TZ_COOKIE)?.value;
  const tz = raw ? decodeURIComponent(raw) : null;
  return isValidTimeZone(tz) ? tz : null;
}

/** Formateur de dates pour les Server Components (locale + fuseau du lecteur). */
export async function getDateFormatter(): Promise<DateFormatter> {
  const [locale, tz] = await Promise.all([getLocale(), getViewerTimeZone()]);
  return makeDateFormatter(locale, tz);
}

/**
 * Convertit un filtre de dates "YYYY-MM-DD" (saisi par le lecteur) en bornes
 * ISO UTC : du début du jour `from` à la fin du jour `to`, dans son fuseau.
 */
export async function getViewerDayRange(
  from?: string | null,
  to?: string | null,
): Promise<{ from?: string; to?: string }> {
  const tz = (await getViewerTimeZone()) ?? "UTC";
  return {
    from: from ? zonedDayStartUtc(from, tz) : undefined,
    to: to ? zonedDayEndUtc(to, tz) : undefined,
  };
}
