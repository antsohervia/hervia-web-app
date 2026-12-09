"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import {
  assertNotImpersonatingTenant,
  requireTenantAdmin,
} from "@/lib/auth/tenant-dal";
import { logTenantAudit } from "@/lib/parcels/audit";
import {
  CreateStatusSchema,
  UpdateStatusSchema,
  type StatusFormState,
} from "@/lib/validations/parcel-status";
import { codeFromLabel, uniqueCode } from "@/lib/utils";
import { cookies } from "next/headers";
import { autoTranslateLabel } from "@/lib/i18n/auto-translate";
import { updateStatusLabelTranslations } from "@/lib/parcels/repo";
import { isValidLocale, defaultLocale } from "@/lib/i18n/config";

const MIN_STATUSES = 2;

export async function createStatusAction(
  _prev: StatusFormState | undefined,
  formData: FormData,
): Promise<StatusFormState> {
  const subdomain = String(formData.get("subdomain") ?? "");
  const session = await requireTenantAdmin(subdomain);
  assertNotImpersonatingTenant(session);

  const parsed = CreateStatusSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const tree = parsed.error.flatten();
    return { errors: tree.fieldErrors as StatusFormState["errors"] };
  }

  const admin = createSupabaseAdmin();

  const { data: maxRow } = await admin
    .from("parcel_statuses")
    .select("position")
    .eq("tenant_id", session.tenant.id)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const nextPosition = ((maxRow?.position as number | undefined) ?? 0) + 10;

  // Code technique interne généré depuis le libellé, suffixé si déjà pris.
  const baseCode = codeFromLabel(parsed.data.label, "status");
  const { data: taken } = await admin
    .from("parcel_statuses")
    .select("code")
    .eq("tenant_id", session.tenant.id)
    .like("code", `${baseCode}%`);
  const code = uniqueCode(baseCode, (taken ?? []).map((r) => r.code as string));

  const { data: created, error } = await admin.from("parcel_statuses").insert({
    tenant_id: session.tenant.id,
    code,
    label: parsed.data.label,
    color: parsed.data.color,
    icon: parsed.data.icon || null,
    description: parsed.data.description || null,
    type: parsed.data.type,
    position: nextPosition,
    kind: "custom",
  }).select("id").single();
  if (error) return { errors: { _form: [error.message] } };

  await logTenantAudit(admin, session, "tenant.status.create", {
    code,
    label: parsed.data.label,
    type: parsed.data.type,
  });

  const cookieStore = await cookies();
  const rawLocale = cookieStore.get("NEXT_LOCALE")?.value;
  const sourceLocale = isValidLocale(rawLocale) ? rawLocale : defaultLocale;

  if (created?.id) {
    autoTranslateLabel(parsed.data.label, sourceLocale).then((translations) => {
      if (Object.keys(translations).length > 0) {
        updateStatusLabelTranslations(
          session.tenant.id,
          created.id as string,
          translations as Record<string, string>,
        ).catch(() => {});
      }
    }).catch(() => {});
  }

  revalidatePath(`/${subdomain}/admin/statuts`);
  return { ok: true };
}

export async function updateStatusAction(
  _prev: StatusFormState | undefined,
  formData: FormData,
): Promise<StatusFormState> {
  const subdomain = String(formData.get("subdomain") ?? "");
  const session = await requireTenantAdmin(subdomain);
  assertNotImpersonatingTenant(session);

  const parsed = UpdateStatusSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const tree = parsed.error.flatten();
    return { errors: tree.fieldErrors as StatusFormState["errors"] };
  }

  const admin = createSupabaseAdmin();

  const { data: target } = await admin
    .from("parcel_statuses")
    .select("system_code, type")
    .eq("tenant_id", session.tenant.id)
    .eq("id", parsed.data.id)
    .maybeSingle();
  if (!target) return { errors: { _form: ["Statut introuvable"] } };

  // Statut système : on autorise le rename du label/couleur/icône mais on
  // verrouille le type pour préserver le contrat système. Le code technique
  // n'est jamais modifié après création.
  const isSystem = (target.system_code as string | null) != null;

  const update: Record<string, unknown> = {
    label: parsed.data.label,
    color: parsed.data.color,
    icon: parsed.data.icon || null,
    description: parsed.data.description || null,
  };
  if (!isSystem) {
    update.type = parsed.data.type;
  }

  const { error } = await admin
    .from("parcel_statuses")
    .update(update)
    .eq("tenant_id", session.tenant.id)
    .eq("id", parsed.data.id);

  if (error) return { errors: { _form: [error.message] } };

  await logTenantAudit(admin, session, "tenant.status.update", {
    id: parsed.data.id,
    label: parsed.data.label,
  });

  const cookieStore2 = await cookies();
  const rawLocale2 = cookieStore2.get("NEXT_LOCALE")?.value;
  const sourceLocale2 = isValidLocale(rawLocale2) ? rawLocale2 : defaultLocale;

  autoTranslateLabel(parsed.data.label, sourceLocale2).then((translations) => {
    if (Object.keys(translations).length > 0) {
      updateStatusLabelTranslations(
        session.tenant.id,
        parsed.data.id,
        translations as Record<string, string>,
      ).catch(() => {});
    }
  }).catch(() => {});

  revalidatePath(`/${subdomain}/admin/statuts`);
  return { ok: true };
}

export async function deleteStatusAction(formData: FormData): Promise<void> {
  const subdomain = String(formData.get("subdomain") ?? "");
  const id = String(formData.get("id") ?? "");
  const session = await requireTenantAdmin(subdomain);
  assertNotImpersonatingTenant(session);

  const admin = createSupabaseAdmin();

  const { data: target } = await admin
    .from("parcel_statuses")
    .select("system_code")
    .eq("tenant_id", session.tenant.id)
    .eq("id", id)
    .maybeSingle();
  if (!target) throw new Error("Statut introuvable");
  if ((target.system_code as string | null) != null) {
    throw new Error("Statut système — non supprimable");
  }

  const { count: total } = await admin
    .from("parcel_statuses")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", session.tenant.id);

  if ((total ?? 0) <= MIN_STATUSES) {
    throw new Error(
      `Au moins ${MIN_STATUSES} statuts doivent rester actifs`,
    );
  }

  const { count: usage } = await admin
    .from("parcels")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", session.tenant.id)
    .eq("status_id", id);

  if ((usage ?? 0) > 0) {
    throw new Error(
      `Statut utilisé par ${usage} colis. Réaffectez-les avant suppression.`,
    );
  }

  const { error } = await admin
    .from("parcel_statuses")
    .delete()
    .eq("tenant_id", session.tenant.id)
    .eq("id", id);
  if (error) throw new Error(error.message);

  await logTenantAudit(admin, session, "tenant.status.delete", { id });

  revalidatePath(`/${subdomain}/admin/statuts`);
}

export async function reorderStatusesAction(formData: FormData): Promise<void> {
  const subdomain = String(formData.get("subdomain") ?? "");
  const orderRaw = String(formData.get("order") ?? "");
  const session = await requireTenantAdmin(subdomain);
  assertNotImpersonatingTenant(session);

  const admin = createSupabaseAdmin();

  // « En attente de réponse » reste toujours en tête (position figée à 0 par
  // trigger) : on l'exclut de l'ordre soumis.
  const { data: pinned } = await admin
    .from("parcel_statuses")
    .select("id")
    .eq("tenant_id", session.tenant.id)
    .eq("system_code", "pending_client_response")
    .maybeSingle();
  const ids = orderRaw
    .split(",")
    .filter(Boolean)
    .filter((id) => id !== pinned?.id);
  if (ids.length === 0) return;

  for (let i = 0; i < ids.length; i++) {
    await admin
      .from("parcel_statuses")
      .update({ position: (i + 1) * 10 })
      .eq("tenant_id", session.tenant.id)
      .eq("id", ids[i]);
  }

  await logTenantAudit(admin, session, "tenant.status.reorder", {
    order: ids,
  });

  revalidatePath(`/${subdomain}/admin/statuts`);
}
