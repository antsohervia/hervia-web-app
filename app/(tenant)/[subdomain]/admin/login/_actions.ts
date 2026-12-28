"use server";

import { createSupabaseServer } from "@/lib/supabase/server";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { getTenantBySubdomain } from "@/lib/tenants/repo";
import { setRememberCookie, clearRememberCookie } from "@/lib/auth/remember-me";
import { checkTenantMemberAccess } from "@/lib/auth/tenant-login";
import { normalizePhone } from "@/lib/sms/phone";
import { PasswordLoginSchema } from "@/lib/validations/login-identifier";

/**
 * Connexion à l'espace d'administration d'un tenant.
 *
 * Le membre s'identifie par email OU par numéro de téléphone vérifié
 * (`auth.users.phone`, rattaché depuis les réglages) :
 *
 * - email → mot de passe (`loginAction`) ;
 * - numéro → `identifyAdminPhoneAction` envoie aussitôt un code :
 *   - compte avec mot de passe → le code ouvre la session
 *     (`verifyAdminOtpAction`, renvoi par `requestAdminOtpAction`). Le mot de
 *     passe n'est proposé qu'en secours, si la connexion par code échoue ;
 *   - compte sans mot de passe → la validation du code ouvre la session et
 *     mène à la création du mot de passe
 *     (`verifyAdminPasswordCreationOtpAction`).
 *
 * Toutes les voies passent par la même garde d'appartenance
 * (`checkTenantMemberAccess`).
 */

// `redirectTo` est consommé côté client via window.location pour forcer une
// hard-navigation. Une `redirect()` côté serveur depuis une server action
// déclenche une soft-navigation RSC qui ignore le rewrite du proxy → 404.
export type LoginState = { error?: string; redirectTo?: string };

/**
 * Ne distingue ni identifiant inconnu, ni mot de passe faux, ni compte hors de
 * cet espace ; neutre sur la nature de l'identifiant (email ou numéro).
 */
const GENERIC_LOGIN_ERROR = "Identifiant ou mot de passe incorrect";
const SERVICE_UNAVAILABLE =
  "Service indisponible. Réessayez dans quelques instants.";
const TOO_MANY_REQUESTS = "Trop de demandes. Réessayez dans quelques instants.";

/** Destination après validation du code de première connexion par numéro. */
const CREATE_PASSWORD_PATH = "/admin/reset-password?mode=create";

export async function loginAction(
  _prev: LoginState | undefined,
  formData: FormData,
): Promise<LoginState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const rememberMe = formData.get("remember") === "on";
  const parsed = PasswordLoginSchema.safeParse({
    identifier: formData.get("identifier"),
    password: formData.get("password"),
  });
  if (!subdomain || !parsed.success) {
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

  const denied = await checkTenantMemberAccess(data.user.id, tenant.id);
  if (denied) {
    await supabase.auth.signOut();
    return denied;
  }

  return { redirectTo: "/admin" };
}

/**
 * Membre de l'espace portant ce numéro. `userId: null` couvre « numéro
 * inconnu » comme « compte hors de cet espace ».
 */
async function findTenantMemberByPhone(
  phone: string,
  tenantId: string,
): Promise<{ userId: string | null } | { error: string }> {
  const admin = createSupabaseAdmin();
  const { data: userId, error } = await admin.rpc("get_user_id_by_phone", {
    p_phone: phone,
  });
  // Une panne de la recherche (fonction absente, base injoignable) ne doit pas
  // être confondue avec « numéro inconnu » : sans ça l'UI annoncerait un envoi
  // qui n'a jamais eu lieu.
  if (error) {
    console.error("[admin-login] get_user_id_by_phone", {
      error: error.message,
    });
    return { error: SERVICE_UNAVAILABLE };
  }
  if (!userId) return { userId: null };

  const denied = await checkTenantMemberAccess(userId as string, tenantId);
  return { userId: denied ? null : (userId as string) };
}

/** `null` si la vérification a échoué. */
async function userHasPassword(userId: string): Promise<boolean | null> {
  const admin = createSupabaseAdmin();
  const { data, error } = await admin.rpc("user_has_password", {
    p_user_id: userId,
  });
  if (error) {
    console.error("[admin-login] user_has_password", { error: error.message });
    return null;
  }
  return data === true;
}

/** Déclenche l'envoi du code (WhatsApp, sinon SMS) via le hook Supabase. */
async function sendLoginCode(
  phone: string,
  subdomain: string,
): Promise<"sent" | "rate_limited" | "failed"> {
  // Le subdomain reste posé dans user_metadata, comme pour les autres flux
  // (le hook email s'en sert pour le branding).
  const supabase = await createSupabaseServer();
  const { error } = await supabase.auth.signInWithOtp({
    phone,
    options: {
      shouldCreateUser: false,
      data: { tenant_subdomain: subdomain },
    },
  });
  if (!error) return "sent";
  console.error("[admin-login] signInWithOtp", { error: error.message });
  return error.status === 429 ? "rate_limited" : "failed";
}

export type PhoneIdentifyState = {
  error?: string;
  /**
   * `code` : un code vient d'être envoyé pour se connecter.
   * `create` : un code vient d'être envoyé pour créer le mot de passe.
   * `password` : le code n'a pas pu partir, repli sur le mot de passe.
   */
  step?: "code" | "create" | "password";
  /** Numéro normalisé, renvoyé au client pour l'étape suivante. */
  phone?: string;
  /** Explication affichée avec l'étape (ex. envoi du code impossible). */
  notice?: string;
};

/**
 * Aiguillage d'un membre qui s'identifie par son numéro : le code est envoyé
 * directement, sans passer par le mot de passe.
 *
 * Un numéro inconnu (ou hors de cet espace) reçoit la même réponse qu'un
 * compte avec mot de passe (`code`), mais aucun message n'est envoyé (chaque
 * envoi est facturé) et la vérification échoue ensuite sur « Code invalide ».
 * Seul un membre SANS mot de passe est distinguable (`create`) — compromis
 * assumé, puisque c'est précisément à lui qu'il faut faire créer un mot de
 * passe.
 */
export async function identifyAdminPhoneAction(
  _prev: PhoneIdentifyState | undefined,
  formData: FormData,
): Promise<PhoneIdentifyState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const phone = normalizePhone(String(formData.get("identifier") ?? ""));

  if (!subdomain) return { error: "Espace indisponible" };
  if (!phone) return { error: "Email ou numéro de téléphone invalide" };

  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status !== "active") {
    return { error: "Espace indisponible" };
  }

  const codeSent: PhoneIdentifyState = { step: "code", phone };

  const member = await findTenantMemberByPhone(phone, tenant.id);
  if ("error" in member) return { error: member.error };
  if (!member.userId) return codeSent;

  const hasPassword = await userHasPassword(member.userId);
  if (hasPassword === null) return { error: SERVICE_UNAVAILABLE };

  const sent = await sendLoginCode(phone, subdomain);
  if (sent !== "sent") {
    // Sans mot de passe, le code est la seule porte : il faut réessayer.
    if (!hasPassword) {
      return {
        error:
          sent === "rate_limited"
            ? TOO_MANY_REQUESTS
            : "Le code n'a pas pu être envoyé. Réessayez.",
      };
    }
    return {
      step: "password",
      phone,
      notice:
        sent === "rate_limited"
          ? "Trop de codes demandés. Connectez-vous avec votre mot de passe."
          : "Le code n'a pas pu être envoyé. Connectez-vous avec votre mot de passe.",
    };
  }

  return hasPassword ? codeSent : { step: "create", phone };
}

export type OtpRequestState = {
  error?: string;
  sent?: boolean;
  /** Numéro normalisé, renvoyé au client pour l'étape de vérification. */
  phone?: string;
};

/**
 * Renvoi du code de connexion ou de création de mot de passe (WhatsApp, sinon
 * SMS) ; le premier envoi est fait par `identifyAdminPhoneAction`.
 *
 * On vérifie que le numéro correspond à un membre de CET espace avant
 * d'appeler Supabase : chaque message est facturé, et cela évite d'envoyer un
 * code à quelqu'un qui n'a rien à faire ici. Le retour reste identique que le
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

  const member = await findTenantMemberByPhone(phone, tenant.id);
  if ("error" in member) return { error: member.error };
  if (!member.userId) return success;

  // Rate limit Supabase : le signaler, sinon rester générique.
  const sent = await sendLoginCode(phone, subdomain);
  if (sent === "rate_limited") return { error: TOO_MANY_REQUESTS };

  return success;
}

/** Vérifie le code et ouvre la session d'un membre de l'espace. */
async function verifyMemberCode(
  formData: FormData,
  redirectTo: string,
): Promise<LoginState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const phone = normalizePhone(String(formData.get("phone") ?? ""));
  const token = String(formData.get("code") ?? "").trim();
  const rememberMe = formData.get("remember") === "on";

  if (!subdomain || !phone || !/^\d{6}$/.test(token)) {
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

  return { redirectTo };
}

/** Connexion par code, étape 2 : vérification puis accès à l'espace. */
export async function verifyAdminOtpAction(
  _prev: LoginState | undefined,
  formData: FormData,
): Promise<LoginState> {
  return verifyMemberCode(formData, "/admin");
}

/**
 * Première connexion par numéro (compte sans mot de passe) : la vérification
 * ouvre la session, puis mène à la création du mot de passe.
 */
export async function verifyAdminPasswordCreationOtpAction(
  _prev: LoginState | undefined,
  formData: FormData,
): Promise<LoginState> {
  return verifyMemberCode(formData, CREATE_PASSWORD_PATH);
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
