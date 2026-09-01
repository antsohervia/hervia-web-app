import * as z from "zod";
import { normalizePhone } from "@/lib/sms/phone";

/**
 * Schéma partagé pour les numéros de téléphone saisis dans l'application.
 *
 * Les trois schémas historiques (client-auth, profile, client-admin) se
 * contentaient d'une longueur maximale, avec des limites divergentes. Le login
 * par OTP impose une forme canonique : on valide donc via `normalizePhone`.
 */

/** Numéro obligatoire, normalisé en E.164. */
export const PhoneSchema = z
  .string()
  .trim()
  .transform((v) => normalizePhone(v))
  .refine((v): v is string => v !== null, {
    message: "Numéro de téléphone invalide",
  });

/**
 * Numéro facultatif : une saisie vide donne `null`, une saisie non vide doit
 * être un numéro valide.
 */
export const OptionalPhoneSchema = z
  .string()
  .trim()
  .max(40, "40 caractères maximum")
  .optional()
  // Une saisie vide est acceptée (null) ; une saisie non vide doit être
  // normalisable, sinon on remonte une erreur au lieu de l'effacer en silence.
  .superRefine((v, ctx) => {
    if (v && normalizePhone(v) === null) {
      ctx.addIssue({
        code: "custom",
        message: "Numéro de téléphone invalide",
      });
    }
  })
  .transform((v) => (v ? normalizePhone(v) : null));

/**
 * Variante tolérante pour les champs décoratifs existants (profil, fiche
 * client) : accepte une saisie libre mais la normalise quand c'est possible,
 * sans rejeter les numéros hors périmètre déjà en base.
 */
export const LooseOptionalPhoneSchema = z
  .string()
  .trim()
  .max(40, "40 caractères maximum")
  .optional()
  .transform((v) => {
    if (!v) return null;
    return normalizePhone(v) ?? v;
  });
