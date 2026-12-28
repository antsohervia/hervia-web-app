"use server";

import { createSupabaseServer } from "@/lib/supabase/server";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { getTenantBySubdomain } from "@/lib/tenants/repo";
import { buildTenantAuthCallbackUrl } from "@/lib/auth/callback-url";
import {
  ClientForgotPasswordSchema,
  ClientPhoneConfirmSchema,
  type ClientForgotPasswordState,
  type ClientLoginState,
} from "@/lib/validations/client-auth";
import { normalizePhone } from "@/lib/sms/phone";

export async function clientForgotPasswordAction(
  _prev: ClientForgotPasswordState | undefined,
  formData: FormData,
): Promise<ClientForgotPasswordState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const parsed = ClientForgotPasswordSchema.safeParse({
    email: formData.get("email"),
  });
  if (!parsed.success) {
    const tree = parsed.error.flatten();
    return {
      errors: tree.fieldErrors as ClientForgotPasswordState["errors"],
    };
  }

  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status !== "active") {
    return { errors: { _form: ["Espace indisponible."] } };
  }

  const admin = createSupabaseAdmin();

  // L'envoi n'a lieu que si l'email correspond à un client *de ce tenant*.
  // On reste générique côté UI dans tous les cas (US-C1.2).
  const { data: client } = await admin
    .from("clients")
    .select("id, user_id")
    .eq("tenant_id", tenant.id)
    .ilike("email", parsed.data.email)
    .maybeSingle();

  if (client && client.user_id) {
    const supabase = await createSupabaseServer();
    const redirectTo = buildTenantAuthCallbackUrl(
      subdomain,
      "/reset-password",
    );
    await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo,
    });
  }

  return { ok: true };
}

export type ClientPhoneResetState = {
  error?: string;
  sent?: boolean;
  phone?: string;
};

/**
 * Envoi d'un code par téléphone (WhatsApp, sinon SMS) — étape 1 de la
 * réinitialisation, indispensable pour les clients inscrits par téléphone sans
 * email. Réutilisé tel quel par le login par code (`clientOtpRequestAction`).
 *
 * Le code n'est envoyé qu'à un client actif de CET espace (chaque message est
 * facturé), et la réponse est constante pour ne pas révéler l'existence du
 * compte.
 */
export async function clientPhoneResetRequestAction(
  _prev: ClientPhoneResetState | undefined,
  formData: FormData,
): Promise<ClientPhoneResetState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const phone = normalizePhone(String(formData.get("phone") ?? ""));

  if (!subdomain) return { error: "Espace indisponible" };
  if (!phone) return { error: "Numéro de téléphone invalide" };

  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status !== "active") {
    return { error: "Espace indisponible" };
  }

  const success: ClientPhoneResetState = { sent: true, phone };

  const admin = createSupabaseAdmin();
  const { data: userId, error: lookupError } = await admin.rpc(
    "get_user_id_by_phone",
    { p_phone: phone },
  );
  // Distinguer une panne de la recherche d'un numéro simplement inconnu.
  if (lookupError) {
    console.error("[client-forgot-phone] get_user_id_by_phone", {
      error: lookupError.message,
    });
    return { error: "Service indisponible. Réessayez dans quelques instants." };
  }
  if (!userId) return success;

  const { data: client } = await admin
    .from("clients")
    .select("id, status")
    .eq("tenant_id", tenant.id)
    .eq("user_id", userId as string)
    .maybeSingle();
  if (!client || client.status !== "active") return success;

  const supabase = await createSupabaseServer();
  const { error } = await supabase.auth.signInWithOtp({
    phone,
    options: {
      shouldCreateUser: false,
      data: { tenant_subdomain: subdomain },
    },
  });
  if (error) {
    console.error("[client-forgot-phone] signInWithOtp", {
      error: error.message,
    });
    if (error.status === 429) {
      return { error: "Trop de demandes. Réessayez dans quelques instants." };
    }
  }

  return success;
}

/**
 * Réinitialisation par téléphone (étape 2) : la vérification du code ouvre une
 * session, ce qui permet à `/reset-password` (qui exige simplement un
 * utilisateur authentifié) de définir le nouveau mot de passe.
 */
export async function clientPhoneResetVerifyAction(
  _prev: ClientLoginState | undefined,
  formData: FormData,
): Promise<ClientLoginState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const parsed = ClientPhoneConfirmSchema.safeParse({
    phone: formData.get("phone"),
    code: formData.get("code"),
  });
  if (!parsed.success) return { error: "Code invalide" };

  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status !== "active") {
    return { error: "Espace indisponible" };
  }

  const supabase = await createSupabaseServer();
  const { data, error } = await supabase.auth.verifyOtp({
    phone: parsed.data.phone,
    token: parsed.data.code,
    type: "sms",
  });
  if (error || !data.user) return { error: "Code invalide ou expiré" };

  const admin = createSupabaseAdmin();
  const { data: client } = await admin
    .from("clients")
    .select("id, status")
    .eq("tenant_id", tenant.id)
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (!client || client.status !== "active") {
    await supabase.auth.signOut();
    return { error: "Code invalide ou expiré" };
  }

  return { redirectTo: "/reset-password" };
}
