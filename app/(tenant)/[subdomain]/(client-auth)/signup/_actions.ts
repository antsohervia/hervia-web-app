"use server";

import { createSupabaseServer } from "@/lib/supabase/server";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { getTenantBySubdomain, type TenantDetail } from "@/lib/tenants/repo";
import { touchClientLastLogin } from "@/lib/clients/repo";
import { isTeamAccount } from "@/lib/auth/account-kind";
import { buildTenantAuthCallbackUrl } from "@/lib/auth/callback-url";
import { normalizePhone } from "@/lib/sms/phone";
import {
  ClientSignupSchema,
  ClientSignupVerifyPhoneSchema,
  type ClientSignupState,
  type ClientSignupVerifyPhoneState,
  type ClientSignupResendState,
} from "@/lib/validations/client-auth";

const UNAVAILABLE_ERROR = "Service indisponible. Réessayez plus tard.";
const SIGNUP_FAILED_ERROR = "Inscription impossible. Réessayez plus tard.";
const RATE_LIMIT_ERROR = "Trop de demandes. Réessayez dans quelques instants.";

type Tenant = TenantDetail;
type Profile = { fullName: string; company: string | null };

/**
 * Inscription d'un client final dans l'espace d'un transitaire.
 *
 * Un seul formulaire : nom, « téléphone ou email », mot de passe, société
 * facultative. La preuve demandée dépend de l'identifiant :
 * - numéro → code par WhatsApp ou SMS (`signupWithPhone`), validé à l'étape
 *   suivante par `clientSignupVerifyPhoneAction` ;
 * - email → lien de confirmation par email (`signupWithEmail`), validé par
 *   `/auth/callback`, qui active la fiche client.
 *
 * `auth.users.email` et `auth.users.phone` sont uniques sur toute la
 * plateforme : un identifiant déjà connu (souvent un client d'un autre
 * transitaire) ne donne jamais un second compte, c'est le compte existant qui
 * est rattaché à cet espace une fois sa propriété prouvée. Un compte d'équipe
 * (admin ou membre, de cet espace ou d'un autre) peut lui aussi devenir client.
 */
export async function clientSignupAction(
  _prev: ClientSignupState | undefined,
  formData: FormData,
): Promise<ClientSignupState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const parsed = ClientSignupSchema.safeParse({
    fullName: formData.get("fullName"),
    identifier: formData.get("identifier"),
    password: formData.get("password"),
    confirm: formData.get("confirm"),
    company: formData.get("company") ?? undefined,
    cgu: formData.get("cgu"),
  });
  if (!parsed.success) {
    const tree = parsed.error.flatten();
    return { errors: tree.fieldErrors as ClientSignupState["errors"] };
  }
  const { identifier, password, ...profile } = parsed.data;

  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status !== "active") {
    return { errors: { _form: ["Espace indisponible."] } };
  }

  return identifier.kind === "phone"
    ? signupWithPhone(tenant, subdomain, identifier.phone, password, profile)
    : signupWithEmail(tenant, subdomain, identifier.email, password, profile);
}

/* -------------------------------------------------------------------------- */
/* Téléphone : code par WhatsApp ou SMS                                        */
/* -------------------------------------------------------------------------- */

/**
 * Étape 1 par téléphone : prépare le compte et envoie le code.
 *
 * Rien n'est écrit dans `clients` ici : la fiche n'est créée qu'à l'étape 2,
 * une fois le numéro prouvé, pour qu'un numéro saisi par un tiers n'apparaisse
 * pas dans la liste des clients du transitaire.
 *
 * - Numéro inconnu : le compte Auth est créé NON confirmé, avec le mot de
 *   passe choisi. Il reste inutilisable tant que le code n'est pas validé.
 * - Numéro connu : rien n'est modifié avant la preuve. Si ce numéro est déjà
 *   confirmé (`existing`), l'étape 2 prévient que le mot de passe choisi
 *   deviendra celui du compte.
 */
async function signupWithPhone(
  tenant: Tenant,
  subdomain: string,
  phone: string,
  password: string,
  profile: Profile,
): Promise<ClientSignupState> {
  const admin = createSupabaseAdmin();

  // Une fiche `pending_activation` (ancien parcours) est reprise à l'étape 2.
  const { data: existingClient } = await admin
    .from("clients")
    .select("id, status")
    .eq("tenant_id", tenant.id)
    .eq("phone", phone)
    .maybeSingle();
  if (existingClient && existingClient.status !== "pending_activation") {
    return {
      errors: {
        identifier: [
          "Un compte existe déjà avec ce numéro dans cet espace. Connectez-vous.",
        ],
      },
    };
  }

  const { data: existingUserId, error: lookupError } = await admin.rpc(
    "get_user_id_by_phone",
    { p_phone: phone },
  );
  // Une panne de la recherche ne doit pas être confondue avec « numéro
  // inconnu » : on tenterait de créer un compte voué à l'échec.
  if (lookupError) {
    console.error("[client-signup-phone] get_user_id_by_phone", {
      error: lookupError.message,
    });
    return { errors: { _form: [UNAVAILABLE_ERROR] } };
  }

  let existing = false;
  if (existingUserId) {
    const { data: found, error: getErr } = await admin.auth.admin.getUserById(
      existingUserId as string,
    );
    if (getErr || !found.user) {
      console.error("[client-signup-phone] getUserById", {
        error: getErr?.message,
      });
      return { errors: { _form: [UNAVAILABLE_ERROR] } };
    }
    existing = Boolean(found.user.phone_confirmed_at);
  } else {
    const { error: createErr } = await admin.auth.admin.createUser({
      phone,
      password,
      // Confirmé par le code, à l'étape 2.
      phone_confirm: false,
      user_metadata: {
        full_name: profile.fullName,
        tenant_subdomain: subdomain,
      },
    });
    if (createErr) {
      console.error("[client-signup-phone] createUser", {
        error: createErr.message,
      });
      return { errors: { _form: [SIGNUP_FAILED_ERROR] } };
    }
  }

  const sendError = await sendPhoneCode(phone);
  if (sendError) return { errors: { _form: [sendError] } };

  return { codeSent: { phone, existing }, profile };
}

/**
 * Envoie un code (WhatsApp, sinon SMS : choix fait par le hook d'envoi) au
 * numéro d'un compte existant. `null` en cas de succès.
 */
async function sendPhoneCode(phone: string): Promise<string | null> {
  const supabase = await createSupabaseServer();
  const { error } = await supabase.auth.signInWithOtp({
    phone,
    options: { shouldCreateUser: false },
  });
  if (!error) return null;
  console.error("[client-signup-phone] signInWithOtp", {
    error: error.message,
  });
  return error.status === 429 ? RATE_LIMIT_ERROR : SIGNUP_FAILED_ERROR;
}

/**
 * Inscription par téléphone, étape 2 : validation du code.
 *
 * Le code prouve la possession du numéro : on pose alors le mot de passe
 * choisi à l'étape 1 (déjà en place pour un compte neuf ; pour un compte
 * existant, c'est l'équivalent d'une réinitialisation par code, déjà permise),
 * puis on crée ou active la fiche client de cet espace.
 */
export async function clientSignupVerifyPhoneAction(
  _prev: ClientSignupVerifyPhoneState | undefined,
  formData: FormData,
): Promise<ClientSignupVerifyPhoneState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const parsed = ClientSignupVerifyPhoneSchema.safeParse({
    phone: formData.get("phone"),
    code: formData.get("code"),
    password: formData.get("password"),
    fullName: formData.get("fullName"),
    company: formData.get("company") ?? undefined,
  });
  if (!parsed.success) {
    const tree = parsed.error.flatten();
    if (tree.fieldErrors.code) return { errors: { code: tree.fieldErrors.code } };
    // Les autres champs sont reportés de l'étape 1 : une erreur ici signifie
    // un formulaire altéré, on recommence.
    return { errors: { _form: ["Session d'inscription invalide. Recommencez."] } };
  }
  const data = parsed.data;

  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status !== "active") {
    return { errors: { _form: ["Espace indisponible."] } };
  }

  const supabase = await createSupabaseServer();
  const { data: verified, error } = await supabase.auth.verifyOtp({
    phone: data.phone,
    token: data.code,
    type: "sms",
  });
  if (error || !verified.user) {
    return { errors: { code: ["Code invalide ou expiré"] } };
  }
  const userId = verified.user.id;

  const { error: pwdErr } = await supabase.auth.updateUser({
    password: data.password,
  });
  // `same_password` : compte neuf, le mot de passe est déjà le bon.
  if (pwdErr && pwdErr.code !== "same_password") {
    // Non bloquant : le numéro est prouvé, le client pourra redéfinir son mot
    // de passe par code depuis « mot de passe oublié ».
    console.error("[client-signup-phone] updateUser", {
      error: pwdErr.message,
    });
  }

  const admin = createSupabaseAdmin();
  const { data: client } = await admin
    .from("clients")
    .select("id, status")
    .eq("tenant_id", tenant.id)
    .eq("user_id", userId)
    .maybeSingle();

  if (client?.status === "disabled") {
    await supabase.auth.signOut({ scope: "local" });
    return {
      errors: {
        _form: [
          `Votre compte est temporairement désactivé. Contactez ${tenant.name} pour plus d'informations.`,
        ],
      },
    };
  }

  let clientId: string;
  if (client) {
    const { error: updateErr } = await admin
      .from("clients")
      .update({
        status: "active",
        full_name: data.fullName,
        company: data.company,
      })
      .eq("id", client.id as string);
    if (updateErr) {
      console.error("[client-signup-phone] update client", {
        error: updateErr.message,
      });
    }
    clientId = client.id as string;
  } else {
    const { data: inserted, error: insertErr } = await admin
      .from("clients")
      .insert({
        tenant_id: tenant.id,
        user_id: userId,
        full_name: data.fullName,
        company: data.company,
        phone: data.phone,
        email: null,
        status: "active",
        // Sans email, pas de notification email possible.
        email_notifications_enabled: false,
      })
      .select("id")
      .single();
    if (insertErr || !inserted) {
      console.error("[client-signup-phone] insert client", {
        error: insertErr?.message,
      });
      await supabase.auth.signOut({ scope: "local" });
      return { errors: { _form: [SIGNUP_FAILED_ERROR] } };
    }
    clientId = inserted.id as string;
  }

  await touchClientLastLogin(clientId);
  return { redirectTo: "/" };
}

/* -------------------------------------------------------------------------- */
/* Email : lien de confirmation                                                */
/* -------------------------------------------------------------------------- */

/**
 * Inscription par email.
 *
 * - Email inconnu : `signUp` crée le compte non confirmé et Supabase envoie le
 *   lien de confirmation (via le Send Email Hook, aux couleurs du tenant). La
 *   fiche client est posée en `pending_activation` ; `/auth/callback` l'active
 *   au clic sur le lien.
 * - Compte existant et confirmé (client d'un autre transitaire) : le mot de
 *   passe saisi doit être le sien, ce qui prouve la propriété du compte ; il
 *   est alors rattaché et connecté tout de suite.
 * - Compte existant jamais confirmé : personne n'a encore prouvé posséder cet
 *   email, on reprend l'inscription avec le nouveau mot de passe et on renvoie
 *   le lien. Seul le titulaire de la boîte mail pourra l'activer.
 */
async function signupWithEmail(
  tenant: Tenant,
  subdomain: string,
  email: string,
  password: string,
  profile: Profile,
): Promise<ClientSignupState> {
  const admin = createSupabaseAdmin();

  const { data: existingClient } = await admin
    .from("clients")
    .select("id, status")
    .eq("tenant_id", tenant.id)
    .ilike("email", email)
    .maybeSingle();
  if (existingClient && existingClient.status !== "pending_activation") {
    return {
      errors: {
        identifier: [
          "Un compte existe déjà avec cet email dans cet espace. Connectez-vous.",
        ],
      },
    };
  }

  const { data: existingUserId, error: lookupError } = await admin.rpc(
    "get_user_id_by_email",
    { p_email: email },
  );
  if (lookupError) {
    console.error("[client-signup-email] get_user_id_by_email", {
      error: lookupError.message,
    });
    return { errors: { _form: [UNAVAILABLE_ERROR] } };
  }

  const redirectTo = buildTenantAuthCallbackUrl(subdomain, "/");
  const metadata = { full_name: profile.fullName, tenant_subdomain: subdomain };
  const supabase = await createSupabaseServer();
  let userId: string;

  if (existingUserId) {
    userId = existingUserId as string;
    const { data: found, error: getErr } =
      await admin.auth.admin.getUserById(userId);
    if (getErr || !found.user) {
      console.error("[client-signup-email] getUserById", {
        error: getErr?.message,
      });
      return { errors: { _form: [UNAVAILABLE_ERROR] } };
    }

    if (found.user.email_confirmed_at) {
      return attachConfirmedEmailAccount(
        tenant,
        userId,
        email,
        password,
        profile,
        existingClient?.id as string | undefined,
      );
    }

    // Jamais confirmé. Un numéro déjà prouvé, ou une place dans une équipe
    // (invitation pas encore acceptée), en font un vrai compte : on ne touche
    // pas à son mot de passe sans le connaître. GoTrue vérifie le mot de
    // passe AVANT la confirmation : `email_not_confirmed` = mot de passe
    // correct.
    if (found.user.phone_confirmed_at || (await isTeamAccount(userId))) {
      const { error: pwdErr } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (pwdErr?.code !== "email_not_confirmed") {
        if (!pwdErr) await supabase.auth.signOut({ scope: "local" });
        return {
          errors: {
            password: [
              "Cet email est déjà associé à un compte : saisissez le mot de passe de ce compte.",
            ],
          },
        };
      }
    } else {
      const { error: updErr } = await admin.auth.admin.updateUserById(userId, {
        password,
        user_metadata: { ...found.user.user_metadata, ...metadata },
      });
      if (updErr) {
        console.error("[client-signup-email] updateUserById", {
          error: updErr.message,
        });
        return { errors: { _form: [SIGNUP_FAILED_ERROR] } };
      }
    }

    const { error: resendErr } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: redirectTo },
    });
    if (resendErr) {
      console.error("[client-signup-email] resend", {
        error: resendErr.message,
      });
      if (resendErr.status === 429) {
        return { errors: { _form: [RATE_LIMIT_ERROR] } };
      }
      return { errors: { _form: [SIGNUP_FAILED_ERROR] } };
    }
  } else {
    const { data: signup, error: signupErr } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: redirectTo, data: metadata },
    });
    if (signupErr || !signup.user) {
      console.error("[client-signup-email] signUp", {
        error: signupErr?.message,
      });
      if (signupErr?.status === 429) {
        return { errors: { _form: [RATE_LIMIT_ERROR] } };
      }
      return { errors: { _form: [SIGNUP_FAILED_ERROR] } };
    }
    userId = signup.user.id;

    // Confirmation d'email désactivée côté projet : session ouverte d'office.
    // On ne laisse pas pour autant un compte sans fiche.
    if (signup.session) {
      return attachConfirmedEmailAccount(
        tenant,
        userId,
        email,
        password,
        profile,
        existingClient?.id as string | undefined,
        { alreadySignedIn: true, emailVerified: false },
      );
    }
  }

  // Fiche en attente : `/auth/callback` l'active au clic sur le lien.
  const pendingRow = {
    user_id: userId,
    full_name: profile.fullName,
    company: profile.company,
    email,
    status: "pending_activation",
    email_verified: false,
    email_notifications_enabled: true,
  };
  const { error: rowErr } = existingClient
    ? await admin
        .from("clients")
        .update(pendingRow)
        .eq("id", existingClient.id as string)
    : await admin
        .from("clients")
        .insert({ tenant_id: tenant.id, ...pendingRow });
  if (rowErr) {
    // Le lien est parti mais la fiche manque : le callback refuserait
    // l'accès. On le signale plutôt que d'annoncer un email qui mène nulle part.
    console.error("[client-signup-email] fiche client", {
      error: rowErr.message,
    });
    return { errors: { _form: [SIGNUP_FAILED_ERROR] } };
  }

  return { linkSent: { email } };
}

/**
 * Rattache à cet espace un compte dont l'email est déjà confirmé, après avoir
 * vérifié son mot de passe (sauf si la session vient d'être ouverte par
 * `signUp`), et connecte le client.
 */
async function attachConfirmedEmailAccount(
  tenant: Tenant,
  userId: string,
  email: string,
  password: string,
  profile: Profile,
  pendingClientId: string | undefined,
  opts: { alreadySignedIn?: boolean; emailVerified?: boolean } = {},
): Promise<ClientSignupState> {
  const admin = createSupabaseAdmin();
  const supabase = await createSupabaseServer();

  if (!opts.alreadySignedIn) {
    const { error: pwdErr } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (pwdErr) {
      return {
        errors: {
          password: [
            "Cet email est déjà utilisé sur la plateforme : saisissez le mot de passe de ce compte pour le rattacher à cet espace.",
          ],
        },
      };
    }
  }

  // Les anciennes inscriptions confirmaient l'email sans preuve : on reprend
  // l'état « vérifié » des autres fiches de ce compte plutôt que de l'affirmer.
  let emailVerified = opts.emailVerified;
  if (emailVerified === undefined) {
    const { data: unverified } = await admin
      .from("clients")
      .select("id")
      .eq("user_id", userId)
      .eq("email_verified", false)
      .limit(1);
    emailVerified = (unverified?.length ?? 0) === 0;
  }

  const row = {
    user_id: userId,
    full_name: profile.fullName,
    company: profile.company,
    email,
    status: "active",
    email_verified: emailVerified,
    email_notifications_enabled: true,
  };
  const { data: client, error: rowErr } = pendingClientId
    ? await admin
        .from("clients")
        .update(row)
        .eq("id", pendingClientId)
        .select("id")
        .single()
    : await admin
        .from("clients")
        .insert({ tenant_id: tenant.id, ...row })
        .select("id")
        .single();
  if (rowErr || !client) {
    console.error("[client-signup-email] rattachement", {
      error: rowErr?.message,
    });
    await supabase.auth.signOut({ scope: "local" });
    return { errors: { _form: [SIGNUP_FAILED_ERROR] } };
  }

  await touchClientLastLogin(client.id as string);
  return { redirectTo: "/" };
}

/* -------------------------------------------------------------------------- */
/* Renvoi                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Renvoie le code (téléphone) ou le lien (email) depuis l'écran d'attente.
 *
 * Chaque envoi est facturé ou limité : on n'envoie qu'à une inscription
 * réellement en cours dans cet espace (compte existant, fiche pas encore
 * active). La réponse reste la même dans tous les cas.
 */
export async function clientSignupResendAction(
  _prev: ClientSignupResendState | undefined,
  formData: FormData,
): Promise<ClientSignupResendState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const rawPhone = String(formData.get("phone") ?? "");
  const email = String(formData.get("email") ?? "").trim();

  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status !== "active") {
    return { error: "Espace indisponible." };
  }

  const admin = createSupabaseAdmin();
  const done: ClientSignupResendState = { sentAt: Date.now() };

  if (rawPhone) {
    const phone = normalizePhone(rawPhone);
    if (!phone) return { error: "Numéro de téléphone invalide." };

    const { data: active } = await admin
      .from("clients")
      .select("id")
      .eq("tenant_id", tenant.id)
      .eq("phone", phone)
      .eq("status", "active")
      .maybeSingle();
    if (active) return done;

    const { data: userId } = await admin.rpc("get_user_id_by_phone", {
      p_phone: phone,
    });
    if (!userId) return done;

    const sendError = await sendPhoneCode(phone);
    return sendError ? { error: sendError } : done;
  }

  if (email) {
    const { data: pending } = await admin
      .from("clients")
      .select("id")
      .eq("tenant_id", tenant.id)
      .ilike("email", email)
      .eq("status", "pending_activation")
      .maybeSingle();
    if (!pending) return done;

    const supabase = await createSupabaseServer();
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: buildTenantAuthCallbackUrl(subdomain, "/") },
    });
    if (error) {
      console.error("[client-signup-email] resend", { error: error.message });
      if (error.status === 429) return { error: RATE_LIMIT_ERROR };
    }
    return done;
  }

  return { error: "Rien à renvoyer." };
}
