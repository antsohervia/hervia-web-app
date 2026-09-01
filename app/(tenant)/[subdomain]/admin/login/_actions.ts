"use server";

import { createSupabaseServer } from "@/lib/supabase/server";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { getTenantBySubdomain } from "@/lib/tenants/repo";
import { setRememberCookie, clearRememberCookie } from "@/lib/auth/remember-me";
import { checkTenantMemberAccess } from "@/lib/auth/tenant-login";
import { normalizePhone } from "@/lib/sms/phone";

// `redirectTo` est consommé côté client via window.location pour forcer une
// hard-navigation. Une `redirect()` côté serveur depuis une server action
// déclenche une soft-navigation RSC qui ignore le rewrite du proxy → 404.
export type LoginState = { error?: string; redirectTo?: string };

export async function loginAction(
  _prev: LoginState | undefined,
  formData: FormData,
): Promise<LoginState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const rememberMe = formData.get("remember") === "on";
  if (!subdomain || !email || !password) {
    return { error: "Email et mot de passe requis" };
  }

  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status !== "active") {
    return { error: "Espace indisponible" };
  }

  await setRememberCookie(rememberMe);

  const supabase = await createSupabaseServer();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (error || !data.user) {
    return { error: error?.message ?? "Identifiants invalides" };
  }

  const denied = await checkTenantMemberAccess(data.user.id, tenant.id);
  if (denied) {
    await supabase.auth.signOut();
    return denied;
  }

  return { redirectTo: "/admin" };
}

export type OtpRequestState = {
  error?: string;
  sent?: boolean;
  /** Numéro normalisé, renvoyé au client pour l'étape de vérification. */
  phone?: string;
};

/**
 * Étape 1 du login par SMS : envoi du code.
 *
 * On vérifie que le numéro correspond à un membre de CET espace avant
 * d'appeler Supabase : chaque SMS est facturé, et cela évite d'envoyer un code
 * à quelqu'un qui n'a rien à faire ici. Le retour reste identique que le
 * numéro existe ou non, pour ne pas permettre d'énumérer les numéros.
 */
export async function requestAdminOtpAction(
  _prev: OtpRequestState | undefined,
  formData: FormData,
): Promise<OtpRequestState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const phone = normalizePhone(String(formData.get("phone") ?? ""));

  if (!subdomain) return { error: "Espace indisponible" };
  if (!phone) return { error: "Numéro de téléphone invalide" };

  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status !== "active") {
    return { error: "Espace indisponible" };
  }

  // Réponse constante quel que soit le résultat de la recherche.
  const success: OtpRequestState = { sent: true, phone };

  const admin = createSupabaseAdmin();
  const { data: userId, error: lookupError } = await admin.rpc(
    "get_user_id_by_phone",
    { p_phone: phone },
  );
  // Une panne de la recherche (fonction absente, base injoignable) ne doit pas
  // être confondue avec « numéro inconnu » : sans ça l'UI annoncerait un envoi
  // qui n'a jamais eu lieu.
  if (lookupError) {
    console.error("[admin-login] get_user_id_by_phone", {
      error: lookupError.message,
    });
    return { error: "Service indisponible. Réessayez dans quelques instants." };
  }
  if (!userId) return success;

  const denied = await checkTenantMemberAccess(userId as string, tenant.id);
  if (denied) return success;

  // Le subdomain sert au branding du SMS côté hook (/api/auth/send-sms).
  const supabase = await createSupabaseServer();
  const { error } = await supabase.auth.signInWithOtp({
    phone,
    options: {
      shouldCreateUser: false,
      data: { tenant_subdomain: subdomain },
    },
  });
  if (error) {
    console.error("[admin-login] signInWithOtp", { error: error.message });
    // Rate limit Supabase : le signaler, sinon rester générique.
    if (error.status === 429) {
      return { error: "Trop de demandes. Réessayez dans quelques instants." };
    }
  }

  return success;
}

/** Étape 2 du login par SMS : vérification du code. */
export async function verifyAdminOtpAction(
  _prev: LoginState | undefined,
  formData: FormData,
): Promise<LoginState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const phone = normalizePhone(String(formData.get("phone") ?? ""));
  const token = String(formData.get("code") ?? "").trim();
  const rememberMe = formData.get("remember") === "on";

  if (!subdomain || !phone || !token) {
    return { error: "Code invalide" };
  }

  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status !== "active") {
    return { error: "Espace indisponible" };
  }

  await setRememberCookie(rememberMe);

  const supabase = await createSupabaseServer();
  const { data, error } = await supabase.auth.verifyOtp({
    phone,
    token,
    type: "sms",
  });
  if (error || !data.user) {
    return { error: "Code invalide ou expiré" };
  }

  const denied = await checkTenantMemberAccess(data.user.id, tenant.id);
  if (denied) {
    await supabase.auth.signOut();
    return denied;
  }

  return { redirectTo: "/admin" };
}

export type LogoutState = { redirectTo?: string };

export async function logoutAction(
  _prev: LogoutState | undefined,
  _formData: FormData,
): Promise<LogoutState> {
  const supabase = await createSupabaseServer();
  await supabase.auth.signOut();
  await clearRememberCookie();
  return { redirectTo: "/admin/login" };
}
