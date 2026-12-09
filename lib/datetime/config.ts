/**
 * Dates : stockées en UTC (timestamptz), affichées dans le fuseau du
 * navigateur de chaque utilisateur. Le navigateur ne transmet pas son fuseau
 * dans les requêtes HTTP : un script inline (cf. `TIMEZONE_COOKIE_SCRIPT`)
 * l'écrit dans le cookie `tz`, lu ensuite par le serveur.
 */
export const TZ_COOKIE = "tz";

/** Affiché à la place d'une heure tant que le fuseau du lecteur est inconnu. */
export const DATE_PLACEHOLDER = "—";

export function isValidTimeZone(tz: string | null | undefined): tz is string {
  if (!tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Fuseau détecté par le navigateur (côté client uniquement). */
export function detectBrowserTimeZone(): string | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidTimeZone(tz) ? tz : null;
  } catch {
    return null;
  }
}

/**
 * Script inline injecté dans le <head> de toutes les pages : pose / met à
 * jour le cookie `tz` avant toute navigation vers une page contenant des dates.
 */
export const TIMEZONE_COOKIE_SCRIPT = `(function(){try{var t=Intl.DateTimeFormat().resolvedOptions().timeZone;if(!t)return;var m=document.cookie.match(/(?:^|; )${TZ_COOKIE}=([^;]*)/);if(!m||decodeURIComponent(m[1])!==t){document.cookie="${TZ_COOKIE}="+encodeURIComponent(t)+"; path=/; max-age=31536000; samesite=lax"}}catch(e){}})();`;

export function writeTimeZoneCookie(tz: string): void {
  document.cookie = `${TZ_COOKIE}=${encodeURIComponent(tz)}; path=/; max-age=31536000; samesite=lax`;
}
