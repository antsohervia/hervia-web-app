import * as z from "zod";
import { PhoneSchema, OptionalPhoneSchema } from "@/lib/validations/phone";
import { normalizePhone } from "@/lib/sms/phone";

const passwordRule = z
  .string()
  .min(8, "Au moins 8 caractères")
  .max(72, "72 caractères maximum")
  .regex(/[0-9]/, "Au moins un chiffre")
  .regex(/[A-Za-z]/, "Au moins une lettre");

/**
 * Login client : un champ unique « email ou téléphone ».
 *
 * Le mot de passe est le seul facteur, quelle que soit la forme de
 * l'identifiant — l'OTP SMS ne sert qu'à confirmer un numéro à l'inscription
 * et à réinitialiser un mot de passe oublié. La détection est faite ici pour
 * que l'action serveur reçoive une valeur déjà canonique : un email trimmé,
 * ou un numéro E.164.
 */
export const ClientLoginSchema = z
  .object({
    identifier: z.string().trim().min(1, "Identifiant requis"),
    password: z.string().min(1, "Mot de passe requis"),
  })
  .transform((d, ctx) => {
    // L'arobase tranche en premier : un email ne peut pas être un numéro.
    if (d.identifier.includes("@")) {
      const email = z.string().email().safeParse(d.identifier);
      if (email.success) {
        return {
          kind: "email" as const,
          email: email.data,
          password: d.password,
        };
      }
    } else {
      const phone = normalizePhone(d.identifier);
      if (phone) {
        return { kind: "phone" as const, phone, password: d.password };
      }
    }
    ctx.addIssue({ code: "custom", message: "Identifiant invalide" });
    return z.NEVER;
  });

export type ClientLoginInput = z.infer<typeof ClientLoginSchema>;
export type ClientLoginState = {
  error?: string;
  redirectTo?: string;
};

export const ClientSignupSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Nom requis")
      .max(120, "120 caractères maximum"),
    email: z.string().trim().email("Email invalide"),
    password: passwordRule,
    confirm: z.string(),
    role: z.enum(["importer", "exporter"]),
    // Normalisé en E.164 : c'est ce qui rend `clients.phone` cohérent avec
    // l'index unique par tenant et avec la recherche par numéro.
    phone: OptionalPhoneSchema,
    company: z
      .string()
      .trim()
      .max(120, "120 caractères maximum")
      .optional()
      .or(z.literal(""))
      .transform((v) => (v ? v : null)),
    cgu: z.union([z.literal("on"), z.literal("true")]),
  })
  .refine((d) => d.password === d.confirm, {
    message: "Les mots de passe ne correspondent pas",
    path: ["confirm"],
  });

export type ClientSignupInput = z.infer<typeof ClientSignupSchema>;
export type ClientSignupState = {
  errors?: Partial<
    Record<
      | "fullName"
      | "email"
      | "password"
      | "confirm"
      | "role"
      | "phone"
      | "company"
      | "cgu"
      | "_form",
      string[]
    >
  >;
  ok?: boolean;
};

/**
 * Inscription par numéro de téléphone, étape 1 : identité et numéro.
 *
 * Pas de mot de passe ici : il n'est défini qu'après validation du code reçu
 * par SMS (cf. `ClientPhoneActivateSchema`). Le SMS n'est en revanche envoyé
 * que sur un formulaire complet, pour qu'une simple saisie de numéro ne
 * déclenche pas d'envoi facturé.
 *
 * L'email est facultatif : sans lui le client ne reçoit pas les notifications
 * email et ne peut pas utiliser « mot de passe oublié » par email, ce que
 * l'UI signale explicitement.
 */
export const ClientPhoneSignupSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Nom requis")
    .max(120, "120 caractères maximum"),
  phone: PhoneSchema,
  // Email facultatif : vide -> null, sinon il doit être valide.
  email: z
    .union([z.literal(""), z.string().trim().email("Email invalide")])
    .optional()
    .transform((v) => (v ? v : null)),
  role: z.enum(["importer", "exporter"]),
  company: z
    .string()
    .trim()
    .max(120, "120 caractères maximum")
    .optional()
    .or(z.literal(""))
    .transform((v) => (v ? v : null)),
  cgu: z.union([z.literal("on"), z.literal("true")]),
});

export type ClientPhoneSignupInput = z.infer<typeof ClientPhoneSignupSchema>;

export type ClientPhoneSignupState = {
  errors?: Partial<
    Record<
      | "fullName"
      | "phone"
      | "email"
      | "role"
      | "company"
      | "cgu"
      | "_form",
      string[]
    >
  >;
  /** Un code de confirmation a été envoyé par SMS. */
  sent?: boolean;
  phone?: string;
  /**
   * Le numéro appartient déjà à un compte de la plateforme (souvent : client
   * d'un autre transitaire). L'étape 2 demandera alors le mot de passe
   * EXISTANT de ce compte pour le rattacher à cet espace, et non un nouveau.
   */
  existing?: boolean;
  /**
   * Identité saisie à l'étape 1, reportée dans le formulaire de l'étape 2 :
   * c'est elle qui alimente la fiche client au moment du rattachement, sans
   * redemander au visiteur ce qu'il vient de saisir.
   */
  profile?: {
    fullName: string;
    email: string | null;
    company: string | null;
  };
};

/**
 * Inscription par téléphone, étape 2 : code reçu + mot de passe.
 *
 * C'est ici que le mot de passe est défini, une fois la possession du numéro
 * prouvée par le code.
 */
export const ClientPhoneActivateSchema = z
  .object({
    phone: PhoneSchema,
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Code à 6 chiffres attendu"),
    password: passwordRule,
    confirm: z.string(),
    // Reportés depuis l'étape 1 (champs cachés) : ils ne servent qu'à créer
    // la fiche client si elle n'existe pas encore.
    fullName: z
      .string()
      .trim()
      .max(120, "120 caractères maximum")
      .optional()
      .transform((v) => (v ? v : null)),
    email: z
      .union([z.literal(""), z.string().trim().email("Email invalide")])
      .optional()
      .transform((v) => (v ? v : null)),
  })
  .refine((d) => d.password === d.confirm, {
    message: "Les mots de passe ne correspondent pas",
    path: ["confirm"],
  });

export type ClientPhoneActivateInput = z.infer<
  typeof ClientPhoneActivateSchema
>;

export type ClientPhoneActivateState = {
  errors?: Partial<
    Record<"code" | "password" | "confirm" | "_form", string[]>
  >;
  redirectTo?: string;
};

/** Confirmation d'un code reçu par SMS, sans changement de mot de passe. */
export const ClientPhoneConfirmSchema = z.object({
  phone: PhoneSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Code à 6 chiffres attendu"),
});

export const ClientForgotPasswordSchema = z.object({
  email: z.string().trim().email("Email invalide"),
});

export type ClientForgotPasswordState = {
  errors?: Partial<Record<"email" | "_form", string[]>>;
  ok?: boolean;
};

export const ClientResetPasswordSchema = z
  .object({
    password: passwordRule,
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, {
    message: "Les mots de passe ne correspondent pas",
    path: ["confirm"],
  });

export type ClientResetPasswordState = {
  errors?: Partial<Record<"password" | "confirm" | "_form", string[]>>;
  redirectTo?: string;
};
