import "server-only";
import { createSupabaseAdmin } from "@/lib/supabase/admin";

/**
 * Comptes client et comptes d'équipe.
 *
 * Un même compte peut diriger plusieurs espaces (équipe), ou être client de
 * plusieurs transitaires (client). Comme `auth.users.email` et
 * `auth.users.phone` sont uniques sur toute la plateforme, un compte déjà pris
 * par une famille est rattaché tel quel à l'autre, dans les deux sens :
 * - équipe → client : un membre (de n'importe quel espace, le sien compris)
 *   peut s'inscrire comme client ;
 * - client → équipe : un client peut être désigné administrateur (par email ou
 *   téléphone) ou invité comme membre.
 * Dans un même espace, l'espace client et /admin partagent alors la session :
 * chaque garde ne regarde que sa propre table (`clients` ou `tenant_members`).
 */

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
