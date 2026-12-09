import * as z from "zod";

const numericOptional = z
  .union([z.literal(""), z.coerce.number().positive()])
  .transform((v) => (v === "" ? null : v))
  .optional();

const isValidInstant = (v: string) => !Number.isNaN(Date.parse(v));

const stringOptional = z
  .string()
  .trim()
  .max(200)
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null));

export const CreateParcelSchema = z.object({
  reference: z
    .string()
    .trim()
    .toUpperCase()
    .min(1, "Référence requise")
    .max(50, "50 caractères maximum")
    .regex(/^[A-Z0-9_-]+$/, "Lettres, chiffres, tirets, underscores"),
  transportModeId: z
    .string()
    .uuid("Mode de transport invalide")
    .optional()
    .or(z.literal(""))
    .transform((v) => (v ? v : null)),
  statusId: z.string().uuid("Statut requis"),
  // Instant ISO UTC calculé côté navigateur (ZonedDateInput).
  shippedAt: z
    .string()
    .trim()
    .min(1, "Date d'expédition requise")
    .refine(isValidInstant, "Date invalide"),
  description: stringOptional,
  weightKg: numericOptional,
  volumeM3: numericOptional,
  estimatedPrice: numericOptional,
});

export type CreateParcelInput = z.infer<typeof CreateParcelSchema>;
export type CreateParcelState = {
  errors?: Partial<Record<keyof CreateParcelInput, string[]>> & {
    _form?: string[];
  };
  ok?: boolean;
  parcelId?: string;
};

export const UpdateParcelSchema = z.object({
  parcelId: z.uuid(),
  transportModeId: z
    .string()
    .uuid("Mode de transport invalide")
    .optional()
    .or(z.literal(""))
    .transform((v) => (v ? v : null)),
  description: stringOptional,
  shippedAt: z
    .string()
    .trim()
    .refine((v) => !v || isValidInstant(v), "Date invalide")
    .optional()
    .or(z.literal(""))
    .transform((v) => (v ? v : null)),
});

// Mise à jour ciblée des mesures (poids, volume, estimation) depuis la fiche
// colis, sans toucher aux autres champs.
export const UpdateParcelMeasuresSchema = z.object({
  parcelId: z.uuid(),
  weightKg: numericOptional,
  volumeM3: numericOptional,
  estimatedPrice: numericOptional,
});

export type UpdateParcelMeasuresInput = z.infer<
  typeof UpdateParcelMeasuresSchema
>;
export type UpdateParcelMeasuresState = {
  errors?: Partial<Record<keyof UpdateParcelMeasuresInput, string[]>> & {
    _form?: string[];
  };
  ok?: boolean;
};

export type UpdateParcelInput = z.infer<typeof UpdateParcelSchema>;
export type UpdateParcelState = {
  errors?: Partial<Record<keyof UpdateParcelInput, string[]>> & {
    _form?: string[];
  };
  ok?: boolean;
};

export const ChangeStatusSchema = z.object({
  parcelId: z.uuid(),
  statusId: z.uuid(),
  comment: z
    .string()
    .trim()
    .max(500, "500 caractères maximum")
    .optional()
    .or(z.literal(""))
    .transform((v) => (v ? v : null)),
  // Instant ISO UTC calculé côté navigateur (ZonedDateInput).
  occurredAt: z
    .string()
    .trim()
    .refine((v) => !v || isValidInstant(v), "Date invalide")
    .optional()
    .or(z.literal(""))
    .transform((v) => (v ? v : null)),
  forceFinalReopen: z
    .union([z.literal("on"), z.literal("")])
    .optional(),
});

export type ChangeStatusInput = z.infer<typeof ChangeStatusSchema>;
export type ChangeStatusState = {
  errors?: Partial<Record<keyof ChangeStatusInput, string[]>> & {
    _form?: string[];
  };
  ok?: boolean;
};

export const ArchiveParcelSchema = z.object({
  parcelId: z.uuid(),
});

export type ArchiveParcelState = {
  errors?: { _form?: string[] };
  ok?: boolean;
};

export const AddParcelByTrackingSchema = z.object({
  reference: z
    .string()
    .trim()
    .toUpperCase()
    .min(1, "Numéro de tracking requis")
    .max(50, "50 caractères maximum")
    .regex(/^[A-Z0-9_-]+$/, "Lettres, chiffres, tirets, underscores"),
  transportModeId: z.uuid("Mode de transport invalide"),
});

export type AddParcelByTrackingInput = z.infer<typeof AddParcelByTrackingSchema>;
export type AddParcelByTrackingOutcome =
  | "created"
  | "linked"
  | "already_linked";
export type AddParcelByTrackingState = {
  errors?: Partial<Record<keyof AddParcelByTrackingInput, string[]>> & {
    _form?: string[];
  };
  ok?: boolean;
  parcelId?: string;
  outcome?: AddParcelByTrackingOutcome;
};

export type ScanResult = {
  ok: boolean;
  reference: string;
  clientName?: string | null;
  created?: boolean;
  errorType?: "already_at_status" | "is_final" | "is_archived" | "error";
  errorMessage?: string;
};
