"use server";

import { createSupabaseServer } from "@/lib/supabase/server";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { getTenantBySubdomain } from "@/lib/tenants/repo";
import { buildTenantAuthCallbackUrl } from "@/lib/auth/callback-url";
import {
  ClientSignupSchema,
  ClientPhoneSignupSchema,
  ClientPhoneActivateSchema,
  type ClientSignupState,
  type ClientPhoneSignupState,
  type ClientPhoneActivateState,
} from "@/lib/validations/client-auth";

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
    role: formData.get("role"),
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

  // Unicité de l'email pour ce tenant (US-C1.3)
  const { data: existing } = await admin
    .from("clients")
    .select("id, status")
    .eq("tenant_id", tenant.id)
    .ilike("email", data.email)
    .maybeSingle();

  // Si un compte `pending_activation` existe depuis > 24h : on le purge et on
  // recrée. Sinon : retour générique (pas de fuite d'existence). Le client
  // existant reçoit un email d'information côté Supabase si configuré.
  if (existing) {
    if (existing.status === "pending_activation") {
      const { data: row } = await admin
        .from("clients")
        .select("created_at")
        .eq("id", existing.id)
        .maybeSingle();
      const createdAt = row?.created_at
        ? new Date(row.created_at as string)
        : null;
      const expired =
        createdAt && Date.now() - createdAt.getTime() > 24 * 3600 * 1000;
      if (expired) {
        await admin.from("clients").delete().eq("id", existing.id);
      } else {
        return { ok: true };
      }
    } else {
      return { ok: true };
    }
  }

  const supabase = await createSupabaseServer();
  const redirectTo = buildTenantAuthCallbackUrl(subdomain, "/");

  const { data: signup, error: signupErr } = await supabase.auth.signUp({
    email: data.email,
    password: data.password,
    options: {
      emailRedirectTo: redirectTo,
      data: {
        full_name: data.fullName,
        tenant_subdomain: subdomain,
        role: data.role,
      },
    },
  });
  if (signupErr || !signup.user) {
    // Cas typique : email déjà utilisé sur la plateforme (autre tenant).
    // On reste générique côté UI.
    return { ok: true };
  }

  await admin.from("clients").insert({
    tenant_id: tenant.id,
    user_id: signup.user.id,
    full_name: data.fullName,
    email: data.email,
    phone: data.phone,
    status: "pending_activation",
    email_notifications_enabled: true,
  });

  return { ok: true };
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
    role: formData.get("role"),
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
        role: data.role,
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
