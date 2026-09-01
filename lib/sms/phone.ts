/**
 * Normalisation des numéros de téléphone en E.164.
 *
 * Indispensable pour le login par OTP : `signInWithOtp` et `verifyOtp` doivent
 * viser exactement la même ligne `auth.users` (la colonne `auth.users.phone`
 * porte un index unique global), donc toute saisie doit converger vers une
 * seule forme canonique avant d'atteindre Supabase.
 *
 * Périmètre volontairement restreint à Madagascar (indicatif +261, marché
 * cible) avec tolérance des numéros déjà saisis en international. On n'ajoute
 * pas `libphonenumber-js` pour ce seul besoin.
 */

/** Indicatif pays par défaut quand la saisie est en format national. */
const DEFAULT_COUNTRY_CODE = "261";

/** Longueur du numéro national malgache, hors indicatif et hors 0 initial. */
const MG_NATIONAL_LENGTH = 9;

/**
 * Convertit une saisie utilisateur en E.164 (`+261340000000`).
 * Retourne `null` si le numéro est inexploitable.
 *
 * Accepte : `034 00 000 00`, `+261 34 00 000 00`, `261340000000`,
 * `0261340000000`, `(+261) 34-00-000-00`.
 */
export function normalizePhone(
  input: string | null | undefined,
  countryCode: string = DEFAULT_COUNTRY_CODE,
): string | null {
  if (!input) return null;

  const trimmed = input.trim();
  if (!trimmed) return null;

  // Un `+` n'a de sens qu'en tête : on mémorise sa présence avant de nettoyer.
  const hadPlus = trimmed.startsWith("+") || trimmed.startsWith("(+");
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;

  // On retire d'abord les préfixes de service internationaux (`00`, `0`) qui
  // peuvent précéder l'indicatif, puis l'indicatif lui-même s'il est présent.
  const withoutTrunk = digits.replace(/^0+/, "");
  let national: string;

  if (withoutTrunk.startsWith(countryCode)) {
    // International : `+261…`, `261…`, `00261…`, `0261…`.
    national = withoutTrunk.slice(countryCode.length).replace(/^0+/, "");
  } else if (hadPlus) {
    // Un `+` explicite avec un autre indicatif : hors périmètre.
    return null;
  } else {
    // Format national : `034…` → `34…`.
    national = withoutTrunk;
  }

  if (national.length !== MG_NATIONAL_LENGTH) return null;

  return `+${countryCode}${national}`;
}

/**
 * Formate un E.164 pour l'affichage (`+261 34 00 000 00`).
 * Retourne la valeur telle quelle si elle n'est pas au format attendu.
 */
export function formatPhoneDisplay(e164: string | null | undefined): string {
  if (!e164) return "";
  const m = /^\+(\d{3})(\d{2})(\d{2})(\d{3})(\d{2})$/.exec(e164);
  if (!m) return e164;
  return `+${m[1]} ${m[2]} ${m[3]} ${m[4]} ${m[5]}`;
}

/**
 * Masque un numéro pour les logs et les messages d'UI :
 * `+261340000000` → `+261 •• •• ••0 00`.
 */
export function maskPhone(e164: string | null | undefined): string {
  if (!e164) return "";
  if (e164.length <= 4) return e164;
  const tail = e164.slice(-2);
  const head = e164.slice(0, 4);
  return `${head}${"•".repeat(Math.max(0, e164.length - 6))}${tail}`;
}
