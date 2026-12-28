"use server";

import { createSupabaseServer } from "@/lib/supabase/server";
import { getTenantBySubdomain } from "@/lib/tenants/repo";
import { setRememberCookie, clearRememberCookie } from "@/lib/auth/remember-me";
import { checkTenantClientAccess } from "@/lib/auth/tenant-login";
import {
  ClientLoginSchema,
  ClientPhoneConfirmSchema,
  type ClientLoginState,
} from "@/lib/validations/client-auth";
import {
  clientPhoneResetRequestAction,
  type ClientPhoneResetState,
} from "../forgot-password/_actions";

/**
 * Message générique : ne distingue ni identifiant inconnu, ni mot de passe
 * faux, ni compte hors de cet espace. Neutre sur la nature de l'identifiant,
 * puisque le formulaire accepte indifféremment un email ou un numéro.
 */
const GENERIC_LOGIN_ERROR = "Identifiant ou mot de passe incorrect";

/**
 * Login client par mot de passe : email, ou numéro dont la connexion par code
 * a échoué.
 *
 * Un numéro passe d'abord par le code à usage unique (WhatsApp ou SMS), cf.
 * `clientLoginIdentifyPhoneAction` / `clientOtpVerifyAction`. Les deux voies
 * passent par la même garde d'appartenance (`checkTenantClientAccess`).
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
  // GoTrue ne renvoie ce code qu'après un mot de passe CORRECT : le préciser
  // ne révèle rien à un tiers, et oriente le client vers le lien reçu.
  if (error?.code === "email_not_confirmed") {
    return {
      error:
        "Votre email n'est pas encore confirmé. Cliquez sur le lien de confirmation reçu par email.",
    };
  }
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

/**
 * Login par numéro : le code est envoyé dès la saisie du numéro dans le champ
 * « email ou téléphone » (champ `identifier`), sans passer par le mot de passe.
 */
export async function clientLoginIdentifyPhoneAction(
  prev: ClientPhoneResetState | undefined,
  formData: FormData,
): Promise<ClientPhoneResetState> {
  const data = new FormData();
  data.set("subdomain", String(formData.get("subdomain") ?? ""));
  data.set("phone", String(formData.get("identifier") ?? ""));
  return clientPhoneResetRequestAction(prev, data);
}

/**
 * Login par code : (r)envoi du code (WhatsApp, sinon SMS).
 *
 * Même règle que la réinitialisation par téléphone : le code ne part qu'à un
 * client actif de CET espace dont le numéro est vérifié, et la réponse est
 * constante pour ne pas révéler l'existence du compte.
 */
export async function clientOtpRequestAction(
  prev: ClientPhoneResetState | undefined,
  formData: FormData,
): Promise<ClientPhoneResetState> {
  return clientPhoneResetRequestAction(prev, formData);
}

/** Login par code, étape 2 : vérification du code et ouverture de session. */
export async function clientOtpVerifyAction(
  _prev: ClientLoginState | undefined,
  formData: FormData,
): Promise<ClientLoginState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const rememberMe = formData.get("remember") === "on";
  const parsed = ClientPhoneConfirmSchema.safeParse({
    phone: formData.get("phone"),
    code: formData.get("code"),
  });
  if (!parsed.success) return { error: "Code invalide" };

  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status !== "active") {
    return { error: "Espace indisponible" };
  }

  await setRememberCookie(rememberMe);

  const supabase = await createSupabaseServer();
  const { data, error } = await supabase.auth.verifyOtp({
    phone: parsed.data.phone,
    token: parsed.data.code,
    type: "sms",
  });
  if (error || !data.user) return { error: "Code invalide ou expiré" };

  const denied = await checkTenantClientAccess(
    data.user.id,
    tenant.id,
    tenant.name,
    "Code invalide ou expiré",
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
