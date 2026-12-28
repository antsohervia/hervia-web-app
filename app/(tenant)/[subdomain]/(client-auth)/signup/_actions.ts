"use server";

import { createSupabaseServer } from "@/lib/supabase/server";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { getTenantBySubdomain } from "@/lib/tenants/repo";
import { touchClientLastLogin } from "@/lib/clients/repo";
import { isTeamAccount } from "@/lib/auth/account-kind";
import {
  ClientSignupSchema,
  ClientPhoneSignupSchema,
  ClientPhoneActivateSchema,
  type ClientSignupState,
  type ClientPhoneSignupState,
  type ClientPhoneActivateState,
} from "@/lib/validations/client-auth";

/**
 * Email ou numéro déjà pris par un compte d'équipe (admin ou membre d'un
 * espace) : il ne peut pas servir de compte client.
 */
const TEAM_ACCOUNT_ERROR =
  "Cet identifiant est utilisé par un compte d'administration. Utilisez un autre email ou numéro pour votre compte client.";

/**
 * Auto-inscription par email : le compte est ouvert et connecté tout de suite,
 * sans lien de confirmation.
 *
 * L'email est donc marqué confirmé côté Auth (sinon la connexion par mot de
 * passe serait refusée), et c'est `clients.email_verified = false` qui garde
 * la trace qu'il n'a jamais été prouvé — affiché au client et au transitaire.
 *
 * Si l'email est déjà connu de la plateforme (client d'un autre transitaire),
 * on ne crée pas de second compte : le mot de passe saisi doit être celui du
 * compte existant, qui est alors rattaché à cet espace. Un compte d'équipe
 * (membre de n'importe quel espace) n'est jamais rattaché comme client :
 * client et équipe sont des entités indépendantes (`lib/auth/account-kind.ts`).
 */
export async function clientSignupAction(
  _prev: ClientSignupState | undefined,
  formData: FormData,
): Promise<ClientSignupState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const parsed = ClientSignupSchema.safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirm: formData.get("confirm"),
    phone: formData.get("phone"),
    company: formData.get("company"),
    cgu: formData.get("cgu"),
  });
  if (!parsed.success) {
    const tree = parsed.error.flatten();
    return {
      errors: tree.fieldErrors as ClientSignupState["errors"],
    };
  }
  const data = parsed.data;

  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status !== "active") {
    return { errors: { _form: ["Espace indisponible."] } };
  }

  const admin = createSupabaseAdmin();

  // Unicité de l'email pour ce tenant (US-C1.3). Une fiche
  // `pending_activation` (ancien parcours par lien) est remplacée.
  const { data: existing } = await admin
    .from("clients")
    .select("id, status")
    .eq("tenant_id", tenant.id)
    .ilike("email", data.email)
    .maybeSingle();
  if (existing) {
    if (existing.status !== "pending_activation") {
      return {
        errors: {
          email: [
            "Un compte existe déjà avec cet email dans cet espace. Connectez-vous.",
          ],
        },
      };
    }
    await admin.from("clients").delete().eq("id", existing.id);
  }

  // Le numéro est unique par tenant (`clients_tenant_phone_uniq`) : sans ce
  // contrôle, l'insertion de la fiche échouerait après la création du compte
  // Auth, laissant un utilisateur sans fiche client.
  const { data: phoneTaken } = await admin
    .from("clients")
    .select("id")
    .eq("tenant_id", tenant.id)
    .eq("phone", data.phone)
    .maybeSingle();
  if (phoneTaken) {
    return {
      errors: {
        phone: ["Ce numéro est déjà associé à un compte de cet espace."],
      },
    };
  }

  const { data: existingUserId, error: lookupError } = await admin.rpc(
    "get_user_id_by_email",
    { p_email: data.email },
  );
  if (lookupError) {
    console.error("[client-signup] get_user_id_by_email", {
      error: lookupError.message,
    });
    return {
      errors: { _form: ["Service indisponible. Réessayez plus tard."] },
    };
  }

  const supabase = await createSupabaseServer();
  let userId: string;
  let createdUser = false;

  if (existingUserId) {
    // Compte déjà connu : le mot de passe doit être le sien. GoTrue vérifie
    // le mot de passe AVANT la confirmation de l'email : `email_not_confirmed`
    // signifie donc mot de passe correct sur un compte jamais confirmé (ancien
    // parcours par lien), qu'on confirme puisque le lien n'existe plus.
    let { error: pwdErr } = await supabase.auth.signInWithPassword({
      email: data.email,
      password: data.password,
    });
    if (pwdErr?.code === "email_not_confirmed") {
      await admin.auth.admin.updateUserById(existingUserId as string, {
        email_confirm: true,
      });
      ({ error: pwdErr } = await supabase.auth.signInWithPassword({
        email: data.email,
        password: data.password,
      }));
    }
    if (pwdErr) {
      return {
        errors: {
          password: [
            "Cet email est déjà utilisé sur la plateforme : saisissez le mot de passe de ce compte pour le rattacher à cet espace.",
          ],
        },
      };
    }

    // Vérifié après le mot de passe : un inconnu n'apprend rien sur le compte.
    if (await isTeamAccount(existingUserId as string)) {
      await supabase.auth.signOut();
      return { errors: { _form: [TEAM_ACCOUNT_ERROR] } };
    }
    userId = existingUserId as string;
  } else {
    const { data: created, error: createErr } =
      await admin.auth.admin.createUser({
        email: data.email,
        password: data.password,
        // Pas de lien de confirmation : le compte doit pouvoir se connecter
        // immédiatement. La non-vérification est portée par la fiche client.
        email_confirm: true,
        user_metadata: {
          full_name: data.fullName,
          tenant_subdomain: subdomain,
        },
      });
    if (createErr || !created.user) {
      console.error("[client-signup] createUser", {
        error: createErr?.message,
      });
      return {
        errors: { _form: ["Inscription impossible. Réessayez plus tard."] },
      };
    }
    userId = created.user.id;
    createdUser = true;
  }

  const { data: client, error: insertErr } = await admin
    .from("clients")
    .insert({
      tenant_id: tenant.id,
      user_id: userId,
      full_name: data.fullName,
      email: data.email,
      phone: data.phone,
      status: "active",
      email_verified: false,
      email_notifications_enabled: true,
    })
    .select("id")
    .single();
  if (insertErr || !client) {
    console.error("[client-signup] insert client", {
      error: insertErr?.message,
    });
    await supabase.auth.signOut();
    // Pas de compte Auth orphelin quand c'est nous qui venons de le créer.
    if (createdUser) await admin.auth.admin.deleteUser(userId);
    return {
      errors: { _form: ["Inscription impossible. Réessayez plus tard."] },
    };
  }

  if (createdUser) {
    const { error: loginErr } = await supabase.auth.signInWithPassword({
      email: data.email,
      password: data.password,
    });
    if (loginErr) {
      // Le compte existe bien : le client pourra se connecter normalement.
      console.error("[client-signup] signInWithPassword", {
        error: loginErr.message,
      });
      return { redirectTo: "/login" };
    }
  }

  await touchClientLastLogin(client.id as string);
  return { redirectTo: "/" };
}

/**
 * Inscription par numéro de téléphone, étape 1 : identité + numéro.
 *
 * Aucun mot de passe n'est demandé ici : il sera défini à l'étape 2, une fois
 * la possession du numéro prouvée par le code reçu. Le SMS n'est en revanche
 * envoyé que sur un formulaire complet, pour qu'une simple saisie de numéro ne
 * déclenche pas d'envoi facturé.
 *
 * `auth.users.phone` porte un index unique GLOBAL : un numéro déjà connu de la
 * plateforme (souvent un client d'un autre transitaire) ne peut pas donner un
 * second compte. Dans ce cas on ne crée rien et on signale `existing` : l'étape
 * 2 demandera le mot de passe EXISTANT pour rattacher ce compte à cet espace.
 */
export async function clientPhoneSignupAction(
  _prev: ClientPhoneSignupState | undefined,
  formData: FormData,
): Promise<ClientPhoneSignupState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const parsed = ClientPhoneSignupSchema.safeParse({
    fullName: formData.get("fullName"),
    phone: formData.get("phone"),
    email: formData.get("email") ?? undefined,
    company: formData.get("company"),
    cgu: formData.get("cgu"),
  });
  if (!parsed.success) {
    const tree = parsed.error.flatten();
    return { errors: tree.fieldErrors as ClientPhoneSignupState["errors"] };
  }
  const data = parsed.data;

  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status !== "active") {
    return { errors: { _form: ["Espace indisponible."] } };
  }

  const admin = createSupabaseAdmin();

  // Déjà client de CE tenant avec ce numéro ? On reste générique.
  const { data: existingClient } = await admin
    .from("clients")
    .select("id")
    .eq("tenant_id", tenant.id)
    .eq("phone", data.phone)
    .maybeSingle();
  if (existingClient) {
    return { sent: true, phone: data.phone };
  }

  const { data: existingUserId, error: lookupError } = await admin.rpc(
    "get_user_id_by_phone",
    { p_phone: data.phone },
  );
  // Une panne de la recherche ne doit pas être confondue avec « numéro
  // inconnu » : sans ça on tenterait de créer un compte voué à l'échec.
  if (lookupError) {
    console.error("[client-signup-phone] get_user_id_by_phone", {
      error: lookupError.message,
    });
    return {
      errors: { _form: ["Service indisponible. Réessayez plus tard."] },
    };
  }

  const supabase = await createSupabaseServer();

  if (existingUserId) {
    // Compte existant : on n'en crée pas un second et on n'écrit rien tant
    // que le mot de passe n'a pas prouvé la propriété du compte (étape 2).
    // Un code est tout de même envoyé : le rattachement exige les deux.
    const { error } = await supabase.auth.signInWithOtp({
      phone: data.phone,
      options: { shouldCreateUser: false },
    });
    if (error) {
      console.error("[client-signup-phone] signInWithOtp existant", {
        error: error.message,
      });
      if (error.status === 429) {
        return {
          errors: {
            _form: ["Trop de demandes. Réessayez dans quelques instants."],
          },
        };
      }
    }
    return {
      sent: true,
      phone: data.phone,
      existing: true,
      profile: {
        fullName: data.fullName,
        email: data.email,
        company: data.company,
      },
    };
  }

  // Nouveau compte, créé SANS mot de passe : `shouldCreateUser` crée
  // l'utilisateur et déclenche le SMS via le hook. Le mot de passe sera posé
  // à l'étape 2 par `updateUser`, une fois le numéro confirmé.
  const { error: otpErr } = await supabase.auth.signInWithOtp({
    phone: data.phone,
    options: {
      shouldCreateUser: true,
      data: {
        full_name: data.fullName,
        tenant_subdomain: subdomain,
      },
    },
  });
  if (otpErr) {
    console.error("[client-signup-phone] signInWithOtp", {
      error: otpErr.message,
    });
    if (otpErr.status === 429) {
      return {
        errors: {
          _form: ["Trop de demandes. Réessayez dans quelques instants."],
        },
      };
    }
    return {
      errors: { _form: ["Inscription impossible. Réessayez plus tard."] },
    };
  }

  // `signInWithOtp` a créé l'utilisateur (non confirmé) : on peut déjà poser
  // la ligne client, en `pending_activation` — `checkTenantClientAccess`
  // refuse le login tant que le code n'a pas été validé.
  const { data: userId, error: idErr } = await admin.rpc(
    "get_user_id_by_phone",
    { p_phone: data.phone },
  );
  if (idErr || !userId) {
    // Le compte existe côté Auth mais on n'a pas pu le résoudre : l'étape 2
    // recréera la ligne à partir des champs reportés dans le formulaire.
    console.error("[client-signup-phone] résolution du compte créé", {
      error: idErr?.message,
    });
  } else {
    await admin.from("clients").insert({
      tenant_id: tenant.id,
      user_id: userId as string,
      full_name: data.fullName,
      email: data.email,
      phone: data.phone,
      status: "pending_activation",
      email_notifications_enabled: data.email !== null,
    });
  }

  return {
    sent: true,
    phone: data.phone,
    profile: {
      fullName: data.fullName,
      email: data.email,
      company: data.company,
    },
  };
}

/**
 * Inscription par téléphone, étape 2 : code reçu + définition du mot de passe.
 *
 * Deux cas se rejoignent ici :
 * - nouveau compte : le code validé, on POSE le mot de passe choisi ;
 * - numéro déjà connu : le mot de passe saisi est celui du compte existant,
 *   on le VÉRIFIE avant de rattacher ce compte à l'espace du tenant.
 */
export async function clientPhoneActivateAction(
  _prev: ClientPhoneActivateState | undefined,
  formData: FormData,
): Promise<ClientPhoneActivateState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const isExisting = formData.get("existing") === "1";
  const parsed = ClientPhoneActivateSchema.safeParse({
    phone: formData.get("phone"),
    code: formData.get("code"),
    password: formData.get("password"),
    confirm: formData.get("confirm"),
    fullName: formData.get("fullName") ?? undefined,
    email: formData.get("email") ?? undefined,
  });
  if (!parsed.success) {
    const tree = parsed.error.flatten();
    return { errors: tree.fieldErrors as ClientPhoneActivateState["errors"] };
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

  const admin = createSupabaseAdmin();
  const userId = verified.user.id;

  // Compte d'équipe : jamais rattaché comme client (cf. inscription email).
  // Contrôlé ici pour les deux branches, le drapeau `existing` venant du
  // formulaire ; le numéro vient d'être prouvé, le message ne révèle rien à un
  // tiers.
  if (await isTeamAccount(userId)) {
    await supabase.auth.signOut();
    return { errors: { _form: [TEAM_ACCOUNT_ERROR] } };
  }

  if (isExisting) {
    // Le numéro est prouvé, reste à prouver que le compte est bien le sien.
    const { error: pwdErr } = await supabase.auth.signInWithPassword({
      phone: data.phone,
      password: data.password,
    });
    if (pwdErr) {
      await supabase.auth.signOut();
      return {
        errors: {
          password: [
            "Mot de passe incorrect pour le compte associé à ce numéro.",
          ],
        },
      };
    }
  } else {
    // Nouveau compte : c'est ici que le mot de passe est défini.
    const { error: pwdErr } = await supabase.auth.updateUser({
      password: data.password,
    });
    if (pwdErr) {
      console.error("[client-signup-phone] updateUser", {
        error: pwdErr.message,
      });
      return {
        errors: {
          password: ["Impossible d'enregistrer le mot de passe. Réessayez."],
        },
      };
    }
  }

  const { data: client } = await admin
    .from("clients")
    .select("id, status")
    .eq("tenant_id", tenant.id)
    .eq("user_id", userId)
    .maybeSingle();

  if (!client) {
    // Rattachement : la ligne client n'est créée qu'une fois le numéro ET le
    // mot de passe vérifiés.
    const { error: insertErr } = await admin.from("clients").insert({
      tenant_id: tenant.id,
      user_id: userId,
      full_name:
        data.fullName ??
        (verified.user.user_metadata?.full_name as string | undefined) ??
        "Client",
      email: data.email,
      phone: data.phone,
      status: "active",
      email_notifications_enabled: data.email !== null,
    });
    if (insertErr) {
      console.error("[client-signup-phone] insert client", {
        error: insertErr.message,
      });
      await supabase.auth.signOut();
      return {
        errors: { _form: ["Inscription impossible. Réessayez plus tard."] },
      };
    }
    return { redirectTo: "/" };
  }

  if (client.status === "disabled") {
    await supabase.auth.signOut();
    return {
      errors: {
        _form: [
          `Votre compte est temporairement désactivé. Contactez ${tenant.name} pour plus d'informations.`,
        ],
      },
    };
  }

  if (client.status === "pending_activation") {
    await admin
      .from("clients")
      .update({ status: "active" })
      .eq("id", client.id as string);
  }

  return { redirectTo: "/" };
}
