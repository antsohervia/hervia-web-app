import "server-only";
import { createSupabaseServer } from "@/lib/supabase/server";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { normalizePhone } from "@/lib/sms/phone";

/**
 * Rattachement d'un numéro vérifié à un compte existant.
 *
 * Le numéro décoratif de `user_metadata.phone` ne sert qu'à l'affichage ; seul
 * `auth.users.phone` (unique sur toute la plateforme) permet le login par OTP.
 * On passe donc par `updateUser({ phone })` puis `verifyOtp({ type:
 * "phone_change" })`, qui est le seul chemin qui marque le numéro comme
 * confirmé.
 */

export type PhoneVerificationState = {
  error?: string;
  /** Le code a été envoyé, l'UI doit passer à l'étape de saisie. */
  sent?: boolean;
  phone?: string;
  ok?: boolean;
};

/** Étape 1 : demande le rattachement, ce qui déclenche l'envoi du code. */
export async function startPhoneAttachment(
  rawPhone: string,
  subdomain: string,
): Promise<PhoneVerificationState> {
  const phone = normalizePhone(rawPhone);
  if (!phone) return { error: "Numéro de téléphone invalide" };

  // L'unicité globale de `auth.users.phone` ferait échouer l'update avec un
  // message peu clair : on détecte le cas avant pour expliquer la situation.
  const admin = createSupabaseAdmin();
  const { data: existingUserId } = await admin.rpc("get_user_id_by_phone", {
    p_phone: phone,
  });

  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Session expirée" };

  if (existingUserId && existingUserId !== user.id) {
    return {
      error: "Ce numéro est déjà rattaché à un autre compte.",
    };
  }

  // Le subdomain est posé dans user_metadata comme dans les autres flux (le
  // hook email s'en sert pour le branding ; le message OTP, lui, ne l'est pas).
  await admin.auth.admin.updateUserById(user.id, {
    user_metadata: {
      ...(user.user_metadata ?? {}),
      tenant_subdomain: subdomain,
    },
  });

  // Déclenche l'envoi du code (WhatsApp, sinon SMS) via le hook.
  const { error } = await supabase.auth.updateUser({ phone });
  if (error) {
    if (error.status === 429) {
      return { error: "Trop de demandes. Réessayez dans quelques instants." };
    }
    return { error: error.message };
  }

  return { sent: true, phone };
}

/** Étape 2 : confirme le code reçu et marque le numéro comme vérifié. */
export async function confirmPhoneAttachment(
  rawPhone: string,
  token: string,
): Promise<PhoneVerificationState> {
  const phone = normalizePhone(rawPhone);
  if (!phone || !token) return { error: "Code invalide" };

  const supabase = await createSupabaseServer();
  const { error } = await supabase.auth.verifyOtp({
    phone,
    token,
    type: "phone_change",
  });
  if (error) {
    return { error: "Code invalide ou expiré", sent: true, phone };
  }

  return { ok: true, phone };
}
