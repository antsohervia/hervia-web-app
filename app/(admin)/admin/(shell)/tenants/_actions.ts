"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import {
  requirePlatformAdmin,
  requireSuperAdmin,
  requireAdminRole,
} from "@/lib/auth/dal";
import { setImpersonation, clearImpersonation, getImpersonation } from "@/lib/auth/impersonation";
import { env, isProduction } from "@/lib/env";
import { logAudit } from "@/lib/audit/log";
import { sendTenantInvitationEmail } from "@/lib/email/send";
import { isClientAccount } from "@/lib/auth/account-kind";
import {
  CreateTenantSchema,
  DEFAULT_TENANT_COUNTRY,
  DEFAULT_TENANT_CURRENCY,
  DeleteTenantSchema,
  SuspendTenantSchema,
  UpdateTenantSchema,
  suggestSubdomains,
  type CreateTenantState,
  type DeleteTenantState,
  type SuspendTenantState,
  type UpdateTenantState,
} from "@/lib/validations/tenant";

function tenantOrigin(subdomain: string): string {
  return isProduction()
    ? `https://${subdomain}.${env.appDomain}`
    : `http://${subdomain}.${env.devHost}`;
}

type ProvisionedAdmin =
  | {
      userId: string;
      /** Compte déjà inscrit (autre espace, client…) rattaché tel quel. */
      existing: boolean;
      /** Admin par email : lien d'accès (invitation ou lien magique). */
      invitationLink?: string;
    }
  | {
      error: string;
      /** Champ du formulaire en cause, quand l'erreur porte sur la saisie. */
      field?: "adminEmail" | "adminPhone";
    };

const CLIENT_ACCOUNT_ERROR = {
  adminEmail:
    "Cet email appartient à un compte client. Utilisez une autre adresse pour l'administrateur.",
} as const;

/**
 * Administrateur entreprise désigné par email.
 *
 * Un même compte peut administrer plusieurs espaces : l'appartenance vit dans
 * `tenant_members`, rien dans les politiques RLS ne lit `app_metadata`. Un
 * compte existant est donc rattaché, pas recréé — `generateLink({type:
 * "invite"})` refuse d'ailleurs les comptes existants, d'où le lien magique
 * (le callback tenant vérifie les deux types).
 *
 * Un compte CLIENT n'est en revanche jamais rattaché : client et équipe sont
 * des entités indépendantes (cf. `lib/auth/account-kind.ts`).
 *
 * `app_metadata` d'un compte existant n'est jamais touché : il peut porter un
 * rôle plateforme (super_admin…) qu'un `role: entreprise_admin` écraserait.
 */
async function provisionAdminByEmail(args: {
  email: string;
  tenantId: string;
  tenantName: string;
  subdomain: string;
}): Promise<ProvisionedAdmin> {
  const { email, tenantId, tenantName, subdomain } = args;
  const admin = createSupabaseAdmin();
  const redirectTo = `${tenantOrigin(subdomain)}/auth/callback`;

  const { data: existingId, error: lookupErr } = await admin.rpc(
    "get_user_id_by_email",
    { p_email: email },
  );
  if (lookupErr) return { error: lookupErr.message };

  if (existingId) {
    const { data: found, error: getErr } = await admin.auth.admin.getUserById(
      existingId as string,
    );
    if (getErr || !found?.user) {
      return { error: getErr?.message ?? "Compte introuvable" };
    }
    const user = found.user;

    if (await isClientAccount(user.id)) {
      return { error: CLIENT_ACCOUNT_ERROR.adminEmail, field: "adminEmail" };
    }

    // `intended_role` (qui mène à /admin/setup) seulement si le compte n'a
    // encore aucun moyen de connexion, sinon son mot de passe serait écrasé.
    const metadata: Record<string, unknown> = {
      ...(user.user_metadata ?? {}),
      tenant_id: tenantId,
      tenant_name: tenantName,
    };
    if (!user.email_confirmed_at) metadata.intended_role = "entreprise_admin";
    await admin.auth.admin.updateUserById(user.id, { user_metadata: metadata });

    const { data: linkData, error: linkErr } =
      await admin.auth.admin.generateLink({
        type: "magiclink",
        email,
        options: { redirectTo },
      });
    if (linkErr || !linkData?.properties?.hashed_token) {
      return { error: `Échec de l'invitation: ${linkErr?.message ?? "inconnu"}` };
    }
    return {
      userId: user.id,
      existing: true,
      invitationLink: `${redirectTo}?token_hash=${linkData.properties.hashed_token}&type=magiclink`,
    };
  }

  const inviteMetadata = {
    tenant_id: tenantId,
    intended_role: "entreprise_admin",
    tenant_name: tenantName,
  };
  const { data: linkData, error: invErr } =
    await admin.auth.admin.generateLink({
      type: "invite",
      email,
      options: { redirectTo, data: inviteMetadata },
    });
  if (invErr || !linkData?.user || !linkData.properties?.hashed_token) {
    return { error: `Échec de l'invitation: ${invErr?.message ?? "inconnu"}` };
  }

  await admin.auth.admin.updateUserById(linkData.user.id, {
    user_metadata: inviteMetadata,
    app_metadata: { role: "entreprise_admin", tenant_id: tenantId },
  });

  // action_link passe par le serveur Supabase et redirige selon la config PKCE
  // (code sans verifier ou fragments de hash), les deux échouent dans le callback.
  // On construit le lien directement avec hashed_token pour que verifyOtp()
  // soit appelé sans détour via Supabase.
  return {
    userId: linkData.user.id,
    existing: false,
    invitationLink: `${redirectTo}?token_hash=${linkData.properties.hashed_token}&type=invite`,
  };
}

/**
 * Administrateur entreprise désigné par numéro (E.164).
 *
 * Compte d'équipe existant : rattaché tel quel, il se connecte à ce nouvel espace avec
 * ses identifiants habituels (mot de passe ou code). Sinon le compte est créé
 * sans email ni mot de passe, numéro marqué confirmé d'office : c'est ce qui
 * autorise la connexion par code, et la possession réelle est prouvée à la
 * première connexion, le mot de passe ne pouvant être créé qu'après validation
 * d'un code reçu sur ce numéro. Pas d'`intended_role` : il pilote le parcours
 * `/admin/setup` de l'invitation par email, sans objet ici.
 *
 * Contrairement à l'email, un numéro déjà porté par un compte CLIENT est
 * accepté : le même compte devient administrateur de ce nouvel espace tout en
 * restant client ailleurs. Les accès restent étanches car chaque connexion
 * vérifie l'appartenance à l'espace visé (`lib/auth/tenant-login.ts`) ; seul
 * l'espace dont il est à la fois client et membre lui refuse `/login` au
 * profit de `/admin/login`.
 */
async function provisionAdminByPhone(args: {
  phone: string;
  tenantId: string;
  tenantName: string;
  subdomain: string;
}): Promise<ProvisionedAdmin> {
  const { phone, tenantId, tenantName, subdomain } = args;
  const admin = createSupabaseAdmin();

  const { data: existingId, error: lookupErr } = await admin.rpc(
    "get_user_id_by_phone",
    { p_phone: phone },
  );
  if (lookupErr) return { error: lookupErr.message };
  if (existingId) {
    return { userId: existingId as string, existing: true };
  }

  const { data: created, error: createErr } =
    await admin.auth.admin.createUser({
      phone,
      phone_confirm: true,
      user_metadata: {
        tenant_id: tenantId,
        tenant_name: tenantName,
        tenant_subdomain: subdomain,
      },
      app_metadata: { role: "entreprise_admin", tenant_id: tenantId },
    });
  if (createErr || !created?.user) {
    return {
      error: `Échec de la création du compte: ${createErr?.message ?? "inconnu"}`,
    };
  }
  return { userId: created.user.id, existing: false };
}

export async function createTenantAction(
  _prev: CreateTenantState | undefined,
  formData: FormData,
): Promise<CreateTenantState> {
  const session = await requireSuperAdmin();
  const parsed = CreateTenantSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const tree = parsed.error.flatten();
    return { errors: tree.fieldErrors as CreateTenantState["errors"] };
  }
  const input = parsed.data;
  const { name, subdomain } = input;
  const country = DEFAULT_TENANT_COUNTRY;
  const defaultCurrency = DEFAULT_TENANT_CURRENCY;
  const admin = createSupabaseAdmin();

  const { data: avail, error: availErr } = await admin.rpc(
    "is_subdomain_available",
    { p_subdomain: subdomain },
  );
  if (availErr) return { errors: { _form: [availErr.message] } };
  if (!avail) {
    const candidates = suggestSubdomains(subdomain);
    const checks = await Promise.all(
      candidates.map((c) =>
        admin.rpc("is_subdomain_available", { p_subdomain: c }),
      ),
    );
    const suggestions = candidates.filter((_, i) => checks[i]?.data === true);
    return {
      errors: { subdomain: ["Sous-domaine indisponible"] },
      suggestions,
    };
  }

  const { data: tenant, error: tErr } = await admin
    .from("tenants")
    .insert({
      name,
      subdomain,
      country,
      default_currency: defaultCurrency,
    })
    .select("id, subdomain")
    .single();
  if (tErr || !tenant) {
    return { errors: { _form: [tErr?.message ?? "Échec création tenant"] } };
  }

  const target = { tenantId: tenant.id, tenantName: name, subdomain };
  const provisioned =
    input.adminContact === "email"
      ? await provisionAdminByEmail({ ...target, email: input.adminEmail })
      : await provisionAdminByPhone({ ...target, phone: input.adminPhone });

  if ("error" in provisioned) {
    await admin.from("tenants").delete().eq("id", tenant.id);
    return {
      errors: { [provisioned.field ?? "_form"]: [provisioned.error] },
    };
  }

  await admin.from("tenant_members").insert({
    tenant_id: tenant.id,
    user_id: provisioned.userId,
    role: "entreprise_admin",
    invited_by: session.user.id,
  });

  await admin.from("audit_logs").insert({
    actor_id: session.user.id,
    actor_email: session.user.email,
    action: "tenant.create",
    tenant_id: tenant.id,
    payload: {
      name,
      subdomain,
      adminContact: input.adminContact,
      ...(input.adminContact === "email"
        ? { adminEmail: input.adminEmail }
        : { adminPhone: input.adminPhone }),
      adminExistingAccount: provisioned.existing,
      country,
      defaultCurrency,
    },
  });

  revalidatePath("/admin/tenants");
  revalidatePath("/admin/dashboard");

  if (input.adminContact === "email") {
    if (provisioned.invitationLink) {
      await sendTenantInvitationEmail({
        toEmail: input.adminEmail,
        tenantName: name,
        invitationLink: provisioned.invitationLink,
      });
    }
    return {
      invitationLink: provisioned.invitationLink,
      existingAccount: provisioned.existing,
      tenantId: tenant.id,
    };
  }

  // Aucun message envoyé : le seul gabarit WhatsApp/SMS disponible est celui
  // du code OTP. Le super-admin transmet lui-même le lien de connexion.
  return {
    loginUrl: `${tenantOrigin(subdomain)}/admin/login`,
    adminPhone: input.adminPhone,
    existingAccount: provisioned.existing,
    tenantId: tenant.id,
  };
}

export async function suspendTenantAction(
  _prev: SuspendTenantState | undefined,
  formData: FormData,
): Promise<SuspendTenantState> {
  const session = await requireSuperAdmin();
  const parsed = SuspendTenantSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const tree = parsed.error.flatten();
    return { errors: tree.fieldErrors as SuspendTenantState["errors"] };
  }

  const admin = createSupabaseAdmin();
  const { error } = await admin
    .from("tenants")
    .update({
      status: "suspended",
      suspension_reason: parsed.data.reason,
      suspension_note: parsed.data.note?.trim() || null,
      suspension_message: parsed.data.message?.trim() || null,
      suspended_at: new Date().toISOString(),
      suspended_by: session.user.id,
    })
    .eq("id", parsed.data.tenantId)
    .eq("status", "active");

  if (error) return { errors: { _form: [error.message] } };

  const { data: members } = await admin
    .from("tenant_members")
    .select("user_id")
    .eq("tenant_id", parsed.data.tenantId)
    .eq("role", "entreprise_admin");

  await admin.from("audit_logs").insert({
    actor_id: session.user.id,
    actor_email: session.user.email,
    action: "tenant.suspend",
    tenant_id: parsed.data.tenantId,
    payload: {
      reason: parsed.data.reason,
      note: parsed.data.note ?? null,
      notified_user_ids: members?.map((m) => m.user_id) ?? [],
    },
  });

  revalidatePath("/admin/tenants");
  revalidatePath(`/admin/tenants/${parsed.data.tenantId}`);
  return { ok: true };
}

export async function reactivateTenantAction(formData: FormData): Promise<void> {
  const session = await requireSuperAdmin();
  const tenantId = String(formData.get("tenantId") ?? "");
  if (!tenantId) throw new Error("tenantId manquant");

  const admin = createSupabaseAdmin();
  const { error } = await admin
    .from("tenants")
    .update({
      status: "active",
      suspension_reason: null,
      suspension_note: null,
      suspension_message: null,
      suspended_at: null,
      suspended_by: null,
    })
    .eq("id", tenantId)
    .eq("status", "suspended");

  if (error) throw new Error(error.message);

  await admin.from("audit_logs").insert({
    actor_id: session.user.id,
    actor_email: session.user.email,
    action: "tenant.reactivate",
    tenant_id: tenantId,
    payload: {},
  });

  revalidatePath("/admin/tenants");
  revalidatePath(`/admin/tenants/${tenantId}`);
}

export async function deleteTenantAction(
  _prev: DeleteTenantState | undefined,
  formData: FormData,
): Promise<DeleteTenantState> {
  const session = await requireSuperAdmin();
  const parsed = DeleteTenantSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const tree = parsed.error.flatten();
    return { errors: tree.fieldErrors as DeleteTenantState["errors"] };
  }

  const admin = createSupabaseAdmin();
  const { data: tenant, error: getErr } = await admin
    .from("tenants")
    .select("id, subdomain, status")
    .eq("id", parsed.data.tenantId)
    .single();

  if (getErr || !tenant) return { errors: { _form: ["Tenant introuvable"] } };
  if (tenant.status !== "suspended") {
    return {
      errors: { _form: ["Le tenant doit être suspendu avant suppression"] },
    };
  }
  if (
    tenant.subdomain.toLowerCase() !== parsed.data.confirmedSubdomain.toLowerCase()
  ) {
    return {
      errors: {
        confirmedSubdomain: ["La saisie ne correspond pas au sous-domaine"],
      },
    };
  }

  const cookieStore = await cookies();
  if (cookieStore.get(`tenant-export-ok:${tenant.id}`)?.value !== "1") {
    return {
      errors: {
        _form: ["L'export ZIP doit être téléchargé avant suppression"],
      },
    };
  }

  await admin
    .from("tenants")
    .update({ status: "deleted", deleted_at: new Date().toISOString() })
    .eq("id", tenant.id);

  const releasedAt = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
  await admin
    .from("tenant_subdomain_quarantine")
    .upsert({
      subdomain: tenant.subdomain,
      released_at: releasedAt,
      former_tenant: tenant.id,
    });

  await admin.from("audit_logs").insert({
    actor_id: session.user.id,
    actor_email: session.user.email,
    action: "tenant.delete",
    tenant_id: tenant.id,
    payload: { quarantined_until: releasedAt },
  });

  cookieStore.delete(`tenant-export-ok:${tenant.id}`);
  revalidatePath("/admin/tenants");
  revalidatePath("/admin/dashboard");
  redirect("/admin/tenants");
}

export async function impersonateTenantAction(formData: FormData): Promise<void> {
  const session = await requireAdminRole(["super_admin", "admin_support"]);
  const tenantId = String(formData.get("tenantId") ?? "");
  if (!tenantId) throw new Error("tenantId manquant");

  const admin = createSupabaseAdmin();
  const { data: tenant } = await admin
    .from("tenants")
    .select("id, subdomain, status")
    .eq("id", tenantId)
    .single();
  if (!tenant) throw new Error("Tenant introuvable");

  await admin.from("audit_logs").insert({
    actor_id: session.user.id,
    actor_email: session.user.email,
    action: "tenant.impersonate.start",
    tenant_id: tenantId,
    payload: {},
  });

  await setImpersonation(tenantId);
  redirect(`${tenantOrigin(tenant.subdomain)}/`);
}

export async function updateTenantAction(
  _prev: UpdateTenantState | undefined,
  formData: FormData,
): Promise<UpdateTenantState> {
  const session = await requireSuperAdmin();
  const parsed = UpdateTenantSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const tree = parsed.error.flatten();
    return { errors: tree.fieldErrors as UpdateTenantState["errors"] };
  }
  const { tenantId, name, adminEmail } = parsed.data;

  const admin = createSupabaseAdmin();
  const { data: tenant, error: getErr } = await admin
    .from("tenants")
    .select(
      "id, name, status, subdomain",
    )
    .eq("id", tenantId)
    .maybeSingle();
  if (getErr || !tenant) return { errors: { _form: ["Tenant introuvable"] } };
  if (tenant.status === "deleted") {
    return {
      errors: { _form: ["Le tenant est supprimé et ne peut plus être modifié"] },
    };
  }

  const { data: currentMember } = await admin
    .from("tenant_members")
    .select("user_id")
    .eq("tenant_id", tenantId)
    .eq("role", "entreprise_admin")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  let oldAdminEmail: string | null = null;
  if (currentMember?.user_id) {
    const { data: oldUser } = await admin.auth.admin.getUserById(
      currentMember.user_id as string,
    );
    oldAdminEmail = oldUser?.user?.email ?? null;
  }

  // `adminEmail` est absent quand l'administrateur a été créé par téléphone :
  // le formulaire ne propose alors pas de le changer.
  const emailChanged =
    !!oldAdminEmail &&
    !!adminEmail &&
    oldAdminEmail.toLowerCase() !== adminEmail.toLowerCase();

  if (emailChanged && adminEmail) {
    // Le nouvel administrateur peut déjà avoir un compte (il dirige un autre
    // espace, par exemple) : il est alors rattaché, pas recréé.
    const provisioned = await provisionAdminByEmail({
      email: adminEmail,
      tenantId,
      tenantName: name,
      subdomain: tenant.subdomain as string,
    });
    if ("error" in provisioned) {
      return {
        errors: provisioned.field
          ? { adminEmail: [provisioned.error] }
          : { _form: [provisioned.error] },
      };
    }
    if (provisioned.invitationLink) {
      await sendTenantInvitationEmail({
        toEmail: adminEmail,
        tenantName: name,
        invitationLink: provisioned.invitationLink,
      });
    }
    // Le précédent administrateur n'est pas supprimé : on transfère uniquement
    // le rôle d'administrateur principal vers le nouveau compte.
    await admin.from("tenant_members").upsert(
      {
        tenant_id: tenantId,
        user_id: provisioned.userId,
        role: "entreprise_admin",
        invited_by: session.user.id,
      },
      { onConflict: "tenant_id,user_id" },
    );
    // TODO: notifier par email l'ancien et le nouveau contact (US-A1.4)
  }

  const changes: Record<string, { from: unknown; to: unknown }> = {};
  if (tenant.name !== name) changes.name = { from: tenant.name, to: name };
  if (emailChanged)
    changes.admin_email = { from: oldAdminEmail, to: adminEmail };

  const { error: updErr } = await admin
    .from("tenants")
    .update({ name })
    .eq("id", tenantId);
  if (updErr) return { errors: { _form: [updErr.message] } };

  await logAudit({
    session,
    action: "tenant.update",
    tenantId,
    payload: { changes },
    client: admin,
  });

  revalidatePath("/admin/tenants");
  revalidatePath(`/admin/tenants/${tenantId}`);
  revalidatePath(`/admin/tenants/${tenantId}/edit`);
  return { ok: true };
}

export async function endImpersonationAction(): Promise<void> {
  const session = await requirePlatformAdmin();
  const tenantId = await getImpersonation();
  await clearImpersonation();
  if (tenantId) {
    const admin = createSupabaseAdmin();
    await admin.from("audit_logs").insert({
      actor_id: session.user.id,
      actor_email: session.user.email,
      action: "tenant.impersonate.end",
      tenant_id: tenantId,
      payload: {},
    });
  }
  redirect("/admin/tenants");
}
