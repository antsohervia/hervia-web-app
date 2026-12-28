import "server-only";
import { createSupabaseAdmin } from "@/lib/supabase/admin";

/**
 * Comptes client et comptes d'équipe sont des entités indépendantes.
 *
 * Un même compte peut diriger plusieurs espaces (équipe), ou être client de
 * plusieurs transitaires (client), mais en principe pas les deux. Comme
 * `auth.users.email` et `auth.users.phone` sont uniques sur toute la
 * plateforme, un email ou un numéro déjà pris par l'une des deux familles ne
 * peut pas servir à l'autre : ces gardes le refusent à chaque rattachement
 * d'un compte existant (admin par email à la création ou au changement d'admin,
 * invitation de membre, inscription client).
 *
 * Exception : l'administrateur désigné par TÉLÉPHONE à la création d'un tenant
 * peut être un compte client existant (cf. `provisionAdminByPhone`).
 */

/** Le compte est client d'au moins un espace (table `clients`). */
export async function isClientAccount(userId: string): Promise<boolean> {
  const admin = createSupabaseAdmin();
  const { data, error } = await admin
    .from("clients")
    .select("id")
    .eq("user_id", userId)
    .limit(1);
  if (error) throw new Error(error.message);
  return (data?.length ?? 0) > 0;
}

/** Le compte est membre de l'équipe d'au moins un espace (`tenant_members`). */
export async function isTeamAccount(userId: string): Promise<boolean> {
  const admin = createSupabaseAdmin();
  const { data, error } = await admin
    .from("tenant_members")
    .select("id")
    .eq("user_id", userId)
    .limit(1);
  if (error) throw new Error(error.message);
  return (data?.length ?? 0) > 0;
}
