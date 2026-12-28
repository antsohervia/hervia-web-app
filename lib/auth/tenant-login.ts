import "server-only";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { touchClientLastLogin } from "@/lib/clients/repo";

/**
 * Gardes d'appartenance appliquées APRÈS une authentification réussie, quelle
 * que soit la méthode (mot de passe ou code WhatsApp/SMS).
 *
 * Factorisées ici parce qu'elles doivent rester strictement identiques entre
 * les deux voies d'entrée : un compte qui ne peut pas se connecter par mot de
 * passe ne doit pas pouvoir se connecter par code.
 */

/** `null` = accès accordé ; sinon le message d'erreur à afficher. */
export type GuardFailure = { error: string };

/**
 * L'utilisateur doit être membre de l'espace (table `tenant_members`).
 * Utilisé par `/admin/login`.
 */
export async function checkTenantMemberAccess(
  userId: string,
  tenantId: string,
): Promise<GuardFailure | null> {
  const admin = createSupabaseAdmin();
  const { data: member } = await admin
    .from("tenant_members")
    .select("role")
    .eq("tenant_id", tenantId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!member) return { error: "Compte non rattaché à cet espace" };
  return null;
}

/**
 * L'utilisateur doit être un client de l'espace. Un membre de l'équipe peut
 * l'être aussi (il s'est inscrit comme client) ; sans fiche client, il est
 * renvoyé vers `/admin/login`. Met à jour `last_login_at` quand l'accès est
 * accordé. Utilisé par `/login`.
 *
 * `genericError` est renvoyé pour « pas un client » afin de ne pas révéler
 * l'existence du compte ; le message dépend donc de la voie d'entrée.
 */
export async function checkTenantClientAccess(
  userId: string,
  tenantId: string,
  tenantName: string,
  genericError: string,
): Promise<GuardFailure | null> {
  const admin = createSupabaseAdmin();

  const { data: client } = await admin
    .from("clients")
    .select("id, status")
    .eq("tenant_id", tenantId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!client) {
    const { data: member } = await admin
      .from("tenant_members")
      .select("user_id")
      .eq("tenant_id", tenantId)
      .eq("user_id", userId)
      .maybeSingle();
    if (member) {
      return {
        error:
          "Ce compte appartient à l'équipe de l'espace. Connectez-vous via /admin/login, ou créez un compte client.",
      };
    }
    return { error: genericError };
  }

  if (client.status === "disabled") {
    return {
      error: `Votre compte est temporairement désactivé. Contactez ${tenantName} pour plus d'informations.`,
    };
  }

  if (client.status === "pending_activation") {
    return {
      error:
        "Votre compte n'est pas encore activé. Vérifiez votre email pour le lien d'activation.",
    };
  }

  await touchClientLastLogin(client.id as string);
  return null;
}
