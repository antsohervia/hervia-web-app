import * as z from "zod";
import { PhoneSchema } from "@/lib/validations/phone";
import {
  PasswordLoginSchema,
  parseLoginIdentifier,
} from "@/lib/validations/login-identifier";

const passwordRule = z
  .string()
  .min(8, "Au moins 8 caractères")
  .max(72, "72 caractères maximum")
  .regex(/[0-9]/, "Au moins un chiffre")
  .regex(/[A-Za-z]/, "Au moins une lettre");

/**
 * Login client par mot de passe : un champ unique « email ou téléphone ».
 *
 * (L'autre voie de login est le code reçu par WhatsApp ou SMS, cf.
 * `clientOtpVerifyAction`.) La détection, partagée avec le login admin, est
 * faite par le schéma pour que l'action serveur reçoive une valeur déjà
 * canonique : un email trimmé, ou un numéro E.164.
 */
export const ClientLoginSchema = PasswordLoginSchema;

export type ClientLoginInput = z.infer<typeof ClientLoginSchema>;
export type ClientLoginState = {
  error?: string;
  redirectTo?: string;
};

const fullNameRule = z
  .string()
  .trim()
  .min(2, "Nom requis")
  .max(120, "120 caractères maximum");

const companyRule = z
  .string()
  .trim()
  .max(120, "120 caractères maximum")
  .optional()
  .or(z.literal(""))
  .transform((v) => (v ? v : null));

const codeRule = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Code à 6 chiffres attendu");

/**
 * Inscription client : nom, identifiant unique « téléphone ou email », mot de
 * passe, société facultative.
 *
 * L'identifiant est détecté comme au login (`parseLoginIdentifier`) : l'action
 * serveur reçoit un email trimmé ou un numéro E.164, et choisit la preuve
 * demandée en conséquence — code par WhatsApp/SMS pour un numéro, lien de
 * confirmation pour un email.
 */
export const ClientSignupSchema = z
  .object({
    fullName: fullNameRule,
    identifier: z.string().trim().min(1, "Téléphone ou email requis"),
    password: passwordRule,
    confirm: z.string(),
    company: companyRule,
    cgu: z.union([z.literal("on"), z.literal("true")]),
  })
  .refine((d) => d.password === d.confirm, {
    message: "Les mots de passe ne correspondent pas",
    path: ["confirm"],
  })
  .transform((d, ctx) => {
    const identifier = parseLoginIdentifier(d.identifier);
    if (!identifier) {
      ctx.addIssue({
        code: "custom",
        message: "Saisissez un numéro de téléphone ou un email valide",
        path: ["identifier"],
      });
      return z.NEVER;
    }
    return {
      fullName: d.fullName,
      password: d.password,
      company: d.company,
      identifier,
    };
  });

export type ClientSignupInput = z.infer<typeof ClientSignupSchema>;

export type ClientSignupState = {
  errors?: Partial<
    Record<
      | "fullName"
      | "identifier"
      | "password"
      | "confirm"
      | "company"
      | "cgu"
      | "_form",
      string[]
    >
  >;
  /** Compte rattaché et connecté tout de suite : destination. */
  redirectTo?: string;
  /** Numéro : un code a été envoyé, l'étape suivante le demande. */
  codeSent?: { phone: string; existing: boolean };
  /** Email : le lien de confirmation a été envoyé à cette adresse. */
  linkSent?: { email: string };
  /**
   * Identité saisie, reportée à l'étape du code : c'est elle qui alimente la
   * fiche client, créée seulement une fois le numéro prouvé.
   */
  profile?: { fullName: string; company: string | null };
};

/**
 * Inscription par téléphone, étape 2 : le code reçu.
 *
 * Le mot de passe est renvoyé par le navigateur (il ne quitte pas l'appareil
 * du visiteur entre les deux étapes) : il est posé une fois le numéro prouvé,
 * ce qui ne donne rien de plus que la réinitialisation par code.
 */
export const ClientSignupVerifyPhoneSchema = z.object({
  phone: PhoneSchema,
  code: codeRule,
  password: passwordRule,
  fullName: fullNameRule,
  company: companyRule,
});

export type ClientSignupVerifyPhoneState = {
  errors?: Partial<Record<"code" | "_form", string[]>>;
  redirectTo?: string;
};

/** Renvoi du code ou du lien de confirmation, depuis l'écran d'attente. */
export type ClientSignupResendState = {
  error?: string;
  /** Horodatage du dernier envoi, pour relancer le compte à rebours. */
  sentAt?: number;
};

/** Confirmation d'un code reçu par SMS, sans changement de mot de passe. */
export const ClientPhoneConfirmSchema = z.object({
  phone: PhoneSchema,
  code: codeRule,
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
