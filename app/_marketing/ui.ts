/** Classes partagées par les sections de la landing. */

export const CONTAINER = "mx-auto w-full max-w-7xl px-5 sm:px-8";

const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mk-signal";

export const BUTTON_PRIMARY = `inline-flex min-h-12 items-center justify-center rounded-lg bg-mk-signal px-6 text-base font-semibold text-white transition-colors hover:bg-mk-signal-hover ${FOCUS}`;

export const BUTTON_SECONDARY = `inline-flex min-h-12 items-center justify-center rounded-lg border border-mk-ink/25 px-6 text-base font-semibold text-mk-ink transition-colors hover:border-mk-ink ${FOCUS}`;

export const LINK_FOCUS = FOCUS;

/** Couleurs par défaut des statuts dans l'application, dans l'ordre du parcours. */
export const STATUS_COLORS = [
  "#3B82F6", // Reçu à l'entrepôt
  "#F59E0B", // En transit
  "#8B5CF6", // Arrivé à destination
  "#EC4899", // En dédouanement
  "#14B8A6", // Disponible au retrait
  "#10B981", // Livré
] as const;

export const CONTACT_EMAIL = "contact@hervia.co";

export function demoHref(subject: string): string {
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}`;
}
