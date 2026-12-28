import * as z from "zod";
import { normalizePhone } from "@/lib/sms/phone";

/**
 * Identifiant de connexion saisi dans un champ unique « email ou téléphone »,
 * partagé par les logins admin tenant et client.
 *
 * Module sans dépendance serveur : le formulaire admin s'en sert aussi côté
 * navigateur pour choisir l'étape suivante (mot de passe pour un email,
 * aiguillage serveur pour un numéro).
 */
export type LoginIdentifier =
  | { kind: "email"; email: string }
  | { kind: "phone"; phone: string };

const EmailSchema = z.string().email();

/**
 * Détecte et canonicalise l'identifiant : email trimmé, ou numéro E.164.
 * Retourne `null` si la saisie n'est ni l'un ni l'autre.
 */
export function parseLoginIdentifier(
  raw: string | null | undefined,
): LoginIdentifier | null {
  const value = (raw ?? "").trim();
  if (!value) return null;

  // L'arobase tranche en premier : un email ne peut pas être un numéro.
  if (value.includes("@")) {
    const email = EmailSchema.safeParse(value);
    return email.success ? { kind: "email", email: email.data } : null;
  }

  const phone = normalizePhone(value);
  return phone ? { kind: "phone", phone } : null;
}

/** Login par mot de passe : identifiant (email ou téléphone) + mot de passe. */
export const PasswordLoginSchema = z
  .object({
    identifier: z.string().trim().min(1, "Identifiant requis"),
    password: z.string().min(1, "Mot de passe requis"),
  })
  .transform((d, ctx) => {
    const identifier = parseLoginIdentifier(d.identifier);
    if (!identifier) {
      ctx.addIssue({ code: "custom", message: "Identifiant invalide" });
      return z.NEVER;
    }
    return { ...identifier, password: d.password };
  });

export type PasswordLoginInput = z.infer<typeof PasswordLoginSchema>;
