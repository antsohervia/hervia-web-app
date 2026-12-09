import * as z from "zod";

const labelField = z
  .string()
  .trim()
  .min(1, "Libellé requis")
  .max(60, "60 caractères maximum");

// Le code technique (unique par tenant) n'est plus saisi : il est généré
// depuis le libellé à la création puis figé (cf. createTransportMode).
export const CreateTransportModeSchema = z.object({
  label: labelField,
});
export type CreateTransportModeInput = z.infer<typeof CreateTransportModeSchema>;

export const UpdateTransportModeSchema = CreateTransportModeSchema.extend({
  id: z.uuid(),
});
export type UpdateTransportModeInput = z.infer<typeof UpdateTransportModeSchema>;

export type TransportModeFormState = {
  errors?: Partial<Record<keyof CreateTransportModeInput, string[]>> & {
    _form?: string[];
  };
  ok?: boolean;
};
