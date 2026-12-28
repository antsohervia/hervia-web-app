import * as z from "zod";
import { isKnownCurrency } from "@/lib/reference/geo";
import { PhoneSchema } from "@/lib/validations/phone";

export const RESERVED_SUBDOMAINS = [
  "www",
  "api",
  "admin",
  "app",
  "mail",
  "support",
] as const;

export const SUBDOMAIN_RX = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;

export const SUSPENSION_REASONS = [
  "impaye",
  "fraude",
  "demande_client",
  "maintenance",
  "autre",
] as const;

export const SUSPENSION_REASON_LABELS: Record<
  (typeof SUSPENSION_REASONS)[number],
  string
> = {
  impaye: "Impayé",
  fraude: "Fraude",
  demande_client: "Demande client",
  maintenance: "Maintenance",
  autre: "Autre",
};

/**
 * Devise posée à la création du tenant. Le choix définitif appartient à
 * l'administrateur du tenant (Réglages → Entreprise), pas au super-admin.
 */
export const DEFAULT_TENANT_CURRENCY = "EUR";

/**
 * Pays posé à la création (colonne `tenants.country` NOT NULL). Il n'est plus
 * saisi par le super-admin.
 */
export const DEFAULT_TENANT_COUNTRY = "FR";

export const CurrencyCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Code devise ISO sur 3 lettres")
  .refine(isKnownCurrency, "Devise inconnue");

const CreateTenantBaseSchema = z.object({
  name: z.string().trim().min(2, "Au moins 2 caractères").max(80),
  subdomain: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Au moins 3 caractères")
    .max(40, "40 caractères maximum")
    .regex(
      SUBDOMAIN_RX,
      "Lettres minuscules, chiffres et tirets uniquement",
    )
    .refine(
      (s) => !(RESERVED_SUBDOMAINS as readonly string[]).includes(s),
      "Ce sous-domaine est réservé",
    ),
});

/**
 * Moyen d'identification de l'administrateur entreprise créé avec le tenant :
 * - `email` : invitation par lien (72 h), le mot de passe est choisi sur
 *   `/admin/setup` ;
 * - `phone` : compte créé avec ce numéro, sans mot de passe ni email. À sa
 *   première connexion sur `/admin/login`, il reçoit un code (WhatsApp, sinon
 *   SMS) pour créer son mot de passe, ou continue à se connecter par code.
 *
 * Dans les deux cas, un compte déjà inscrit avec cet email ou ce numéro est
 * rattaché au nouvel espace : un même compte peut diriger plusieurs espaces.
 */
export const TENANT_ADMIN_CONTACTS = ["email", "phone"] as const;
export type TenantAdminContact = (typeof TENANT_ADMIN_CONTACTS)[number];

export const CreateTenantSchema = z.discriminatedUnion("adminContact", [
  CreateTenantBaseSchema.extend({
    adminContact: z.literal("email"),
    adminEmail: z.email("Email invalide"),
  }),
  CreateTenantBaseSchema.extend({
    adminContact: z.literal("phone"),
    adminPhone: PhoneSchema,
  }),
]);

export type CreateTenantInput = z.infer<typeof CreateTenantSchema>;
type CreateTenantField =
  | "name"
  | "subdomain"
  | "adminContact"
  | "adminEmail"
  | "adminPhone";

export const SuspendTenantSchema = z.object({
  tenantId: z.uuid(),
  reason: z.enum(SUSPENSION_REASONS),
  note: z.string().max(2000).optional().or(z.literal("")),
  message: z.string().max(2000).optional().or(z.literal("")),
});

export type SuspendTenantInput = z.infer<typeof SuspendTenantSchema>;

export const DeleteTenantSchema = z.object({
  tenantId: z.uuid(),
  confirmedSubdomain: z.string().trim().toLowerCase(),
});

export type DeleteTenantInput = z.infer<typeof DeleteTenantSchema>;

export const UpdateTenantSchema = z.object({
  tenantId: z.uuid(),
  name: z.string().trim().min(2, "Au moins 2 caractères").max(80),
  // Absent pour un administrateur créé par téléphone (pas d'email) : le
  // formulaire n'affiche alors pas le champ.
  adminEmail: z.email("Email invalide").optional(),
});

export type UpdateTenantInput = z.infer<typeof UpdateTenantSchema>;

/** Réglage côté tenant (espace admin entreprise). */
export const UpdateTenantCurrencySchema = z.object({
  defaultCurrency: CurrencyCodeSchema,
});

export type UpdateTenantCurrencyState = {
  errors?: { defaultCurrency?: string[]; _form?: string[] };
  ok?: boolean;
};

export type CreateTenantState = {
  errors?: Partial<Record<CreateTenantField, string[]>> & {
    _form?: string[];
  };
  suggestions?: string[];
  /** Admin par email : lien d'invitation, aussi envoyé par email. */
  invitationLink?: string;
  /** Admin par téléphone : page de connexion à lui transmettre. */
  loginUrl?: string;
  /** Admin par téléphone : numéro E.164 du compte. */
  adminPhone?: string;
  /**
   * L'email ou le numéro appartenait déjà à un compte (qui dirige un autre
   * espace, par exemple) : ce compte a été rattaché au nouvel espace.
   */
  existingAccount?: boolean;
  tenantId?: string;
  ok?: boolean;
};

export type SuspendTenantState = {
  errors?: Partial<Record<keyof SuspendTenantInput, string[]>> & {
    _form?: string[];
  };
  ok?: boolean;
};

export type DeleteTenantState = {
  errors?: Partial<Record<keyof DeleteTenantInput, string[]>> & {
    _form?: string[];
  };
  ok?: boolean;
};

export type UpdateTenantState = {
  errors?: Partial<Record<keyof UpdateTenantInput, string[]>> & {
    _form?: string[];
  };
  ok?: boolean;
};

export function suggestSubdomains(taken: string): string[] {
  const base = taken.replace(/-+$/, "");
  const year = new Date().getFullYear();
  return [`${base}-1`, `${base}-co`, `${base}-app`, `${base}-${year}`].filter(
    (s) =>
      SUBDOMAIN_RX.test(s) &&
      !(RESERVED_SUBDOMAINS as readonly string[]).includes(s),
  );
}
