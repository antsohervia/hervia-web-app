"use server";

import { createSupabaseServer } from "@/lib/supabase/server";
import { getTenantBySubdomain } from "@/lib/tenants/repo";
import { setRememberCookie, clearRememberCookie } from "@/lib/auth/remember-me";
import { checkTenantClientAccess } from "@/lib/auth/tenant-login";
import {
  ClientLoginSchema,
  type ClientLoginState,
} from "@/lib/validations/client-auth";

/**
 * Message générique : ne distingue ni identifiant inconnu, ni mot de passe
 * faux, ni compte hors de cet espace. Neutre sur la nature de l'identifiant,
 * puisque le formulaire accepte indifféremment un email ou un numéro.
 */
const GENERIC_LOGIN_ERROR = "Identifiant ou mot de passe incorrect";

/**
 * Login client : email OU téléphone, avec mot de passe dans les deux cas.
 *
 * Le SMS ne sert pas à se connecter — uniquement à confirmer un numéro à
 * l'inscription et à réinitialiser un mot de passe oublié. Une seule voie
 * d'authentification, donc une seule garde d'appartenance : impossible que
 * les contrôles divergent entre les deux formes d'identifiant.
 */
export async function clientLoginAction(
  _prev: ClientLoginState | undefined,
  formData: FormData,
): Promise<ClientLoginState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const rememberMe = formData.get("remember") === "on";

  const parsed = ClientLoginSchema.safeParse({
    identifier: formData.get("identifier"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: GENERIC_LOGIN_ERROR };
  }

  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status !== "active") {
    return { error: "Espace indisponible" };
  }

  await setRememberCookie(rememberMe);

  // Supabase accepte `email` ou `phone` comme identifiant du grant password ;
  // le numéro a déjà été normalisé en E.164 par le schéma.
  const credentials =
    parsed.data.kind === "email"
      ? { email: parsed.data.email, password: parsed.data.password }
      : { phone: parsed.data.phone, password: parsed.data.password };

  const supabase = await createSupabaseServer();
  const { data, error } = await supabase.auth.signInWithPassword(credentials);
  if (error || !data.user) {
    return { error: GENERIC_LOGIN_ERROR };
  }

  const denied = await checkTenantClientAccess(
    data.user.id,
    tenant.id,
    tenant.name,
    GENERIC_LOGIN_ERROR,
  );
  if (denied) {
    await supabase.auth.signOut();
    return denied;
  }

  return { redirectTo: "/" };
}

export type ClientLogoutState = { redirectTo?: string };

export async function clientLogoutAction(
  _prev: ClientLogoutState | undefined,
  _formData: FormData,
): Promise<ClientLogoutState> {
  const supabase = await createSupabaseServer();
  await supabase.auth.signOut();
  await clearRememberCookie();
  return { redirectTo: "/login" };
}
