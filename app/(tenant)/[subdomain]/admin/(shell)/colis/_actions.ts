"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import {
  assertNotImpersonatingTenant,
  requireTenantSession,
} from "@/lib/auth/tenant-dal";
import { logTenantAudit } from "@/lib/parcels/audit";
import {
  ChangeStatusSchema,
  CreateParcelSchema,
  ArchiveParcelSchema,
  UpdateParcelMeasuresSchema,
  UpdateParcelSchema,
  type ChangeStatusState,
  type CreateParcelState,
  type ArchiveParcelState,
  type ScanResult,
  type UpdateParcelMeasuresState,
  type UpdateParcelState,
} from "@/lib/validations/parcel";

export async function createParcelAction(
  _prev: CreateParcelState | undefined,
  formData: FormData,
): Promise<CreateParcelState> {
  const subdomain = String(formData.get("subdomain") ?? "");
  const session = await requireTenantSession(subdomain);
  assertNotImpersonatingTenant(session);

  const parsed = CreateParcelSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const tree = parsed.error.flatten();
    return { errors: tree.fieldErrors as CreateParcelState["errors"] };
  }
  const data = parsed.data;

  const admin = createSupabaseAdmin();

  const { data: existing } = await admin
    .from("parcels")
    .select("id")
    .eq("tenant_id", session.tenant.id)
    .eq("reference", data.reference)
    .maybeSingle();
  if (existing) {
    return { errors: { reference: ["Référence déjà utilisée pour cet espace"] } };
  }

  const { data: status } = await admin
    .from("parcel_statuses")
    .select("id")
    .eq("tenant_id", session.tenant.id)
    .eq("id", data.statusId)
    .maybeSingle();
  if (!status) return { errors: { statusId: ["Statut introuvable"] } };

  if (data.transportModeId) {
    const { data: mode } = await admin
      .from("transport_modes")
      .select("id")
      .eq("tenant_id", session.tenant.id)
      .eq("id", data.transportModeId)
      .maybeSingle();
    if (!mode) {
      return { errors: { transportModeId: ["Mode de transport introuvable"] } };
    }
  }

  const { data: parcel, error } = await admin
    .from("parcels")
    .insert({
      tenant_id: session.tenant.id,
      reference: data.reference,
      status_id: data.statusId,
      transport_mode_id: data.transportModeId,
      description: data.description,
      weight_kg: data.weightKg,
      volume_m3: data.volumeM3,
      estimated_price: data.estimatedPrice,
      currency: session.tenant.default_currency,
      shipped_at: new Date(data.shippedAt).toISOString(),
    })
    .select("id")
    .single();
  if (error || !parcel) {
    return { errors: { _form: [error?.message ?? "Échec de la création"] } };
  }

  await admin.from("parcel_events").insert({
    tenant_id: session.tenant.id,
    parcel_id: parcel.id,
    status_id: data.statusId,
    comment: "Création du colis",
    occurred_at: new Date().toISOString(),
    actor_id: session.userId === "impersonation" ? null : session.userId,
    actor_email: session.email,
  });

  await logTenantAudit(admin, session, "tenant.parcel.create", {
    parcel_id: parcel.id,
    reference: data.reference,
    transport_mode_id: data.transportModeId,
  });

  revalidatePath(`/${subdomain}/admin/colis`);
  redirect(`/admin/colis/${parcel.id}`);
}

export async function updateParcelAction(
  _prev: UpdateParcelState | undefined,
  formData: FormData,
): Promise<UpdateParcelState> {
  const subdomain = String(formData.get("subdomain") ?? "");
  const session = await requireTenantSession(subdomain);
  assertNotImpersonatingTenant(session);

  const parsed = UpdateParcelSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const tree = parsed.error.flatten();
    return { errors: tree.fieldErrors as UpdateParcelState["errors"] };
  }
  const data = parsed.data;

  const admin = createSupabaseAdmin();

  const { data: existing } = await admin
    .from("parcels")
    .select("id, archived_at")
    .eq("tenant_id", session.tenant.id)
    .eq("id", data.parcelId)
    .maybeSingle();
  if (!existing) return { errors: { _form: ["Colis introuvable"] } };
  if (existing.archived_at) {
    return { errors: { _form: ["Colis archivé : lecture seule"] } };
  }

  if (data.transportModeId) {
    const { data: mode } = await admin
      .from("transport_modes")
      .select("id")
      .eq("tenant_id", session.tenant.id)
      .eq("id", data.transportModeId)
      .maybeSingle();
    if (!mode) {
      return { errors: { transportModeId: ["Mode de transport introuvable"] } };
    }
  }

  const { error } = await admin
    .from("parcels")
    .update({
      transport_mode_id: data.transportModeId,
      description: data.description,
      shipped_at: data.shippedAt
        ? new Date(data.shippedAt).toISOString()
        : null,
    })
    .eq("tenant_id", session.tenant.id)
    .eq("id", data.parcelId);
  if (error) return { errors: { _form: [error.message] } };

  await logTenantAudit(admin, session, "tenant.parcel.update", {
    parcel_id: data.parcelId,
  });

  revalidatePath(`/${subdomain}/admin/colis`);
  revalidatePath(`/${subdomain}/admin/colis/${data.parcelId}`);
  return { ok: true };
}

export async function updateParcelMeasuresAction(
  _prev: UpdateParcelMeasuresState | undefined,
  formData: FormData,
): Promise<UpdateParcelMeasuresState> {
  const subdomain = String(formData.get("subdomain") ?? "");
  const session = await requireTenantSession(subdomain);
  assertNotImpersonatingTenant(session);

  const parsed = UpdateParcelMeasuresSchema.safeParse(
    Object.fromEntries(formData),
  );
  if (!parsed.success) {
    const tree = parsed.error.flatten();
    return { errors: tree.fieldErrors as UpdateParcelMeasuresState["errors"] };
  }
  const data = parsed.data;

  const admin = createSupabaseAdmin();

  const { data: existing } = await admin
    .from("parcels")
    .select("id, archived_at")
    .eq("tenant_id", session.tenant.id)
    .eq("id", data.parcelId)
    .maybeSingle();
  if (!existing) return { errors: { _form: ["Colis introuvable"] } };
  if (existing.archived_at) {
    return { errors: { _form: ["Colis archivé : lecture seule"] } };
  }

  const { error } = await admin
    .from("parcels")
    .update({
      weight_kg: data.weightKg,
      volume_m3: data.volumeM3,
      estimated_price: data.estimatedPrice,
    })
    .eq("tenant_id", session.tenant.id)
    .eq("id", data.parcelId);
  if (error) return { errors: { _form: [error.message] } };

  await logTenantAudit(admin, session, "tenant.parcel.update", {
    parcel_id: data.parcelId,
    weight_kg: data.weightKg,
    volume_m3: data.volumeM3,
    estimated_price: data.estimatedPrice,
  });

  revalidatePath(`/${subdomain}/admin/colis`);
  revalidatePath(`/${subdomain}/admin/colis/${data.parcelId}`);
  return { ok: true };
}

export async function changeParcelStatusAction(
  _prev: ChangeStatusState | undefined,
  formData: FormData,
): Promise<ChangeStatusState> {
  const subdomain = String(formData.get("subdomain") ?? "");
  const session = await requireTenantSession(subdomain);
  assertNotImpersonatingTenant(session);

  const parsed = ChangeStatusSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const tree = parsed.error.flatten();
    return { errors: tree.fieldErrors as ChangeStatusState["errors"] };
  }
  const data = parsed.data;

  const admin = createSupabaseAdmin();

  const { data: parcel } = await admin
    .from("parcels")
    .select("id, status_id, archived_at, parcel_statuses(type)")
    .eq("tenant_id", session.tenant.id)
    .eq("id", data.parcelId)
    .maybeSingle();
  if (!parcel) return { errors: { _form: ["Colis introuvable"] } };
  if (parcel.archived_at) {
    return {
      errors: {
        _form: ["Colis archivé : plus aucun traitement possible."],
      },
    };
  }

  const ps = parcel.parcel_statuses;
  const currentStatus = (Array.isArray(ps) ? ps[0] : ps) as
    | { type: string }
    | null
    | undefined;
  const isFinal = currentStatus?.type === "final";
  if (isFinal && data.forceFinalReopen !== "on") {
    return {
      errors: {
        _form: [
          "Ce colis est clôturé. Cochez la case pour confirmer la réouverture.",
        ],
      },
    };
  }
  if (isFinal && session.role !== "entreprise_admin") {
    return {
      errors: {
        _form: ["Seul un administrateur peut rouvrir un colis clôturé"],
      },
    };
  }

  const { data: nextStatus } = await admin
    .from("parcel_statuses")
    .select("id, label, type")
    .eq("tenant_id", session.tenant.id)
    .eq("id", data.statusId)
    .maybeSingle();
  if (!nextStatus) return { errors: { statusId: ["Statut introuvable"] } };

  const occurredAt = data.occurredAt
    ? new Date(data.occurredAt).toISOString()
    : new Date().toISOString();

  const { error: updErr } = await admin
    .from("parcels")
    .update({ status_id: data.statusId })
    .eq("tenant_id", session.tenant.id)
    .eq("id", data.parcelId);
  if (updErr) return { errors: { _form: [updErr.message] } };

  await admin.from("parcel_events").insert({
    tenant_id: session.tenant.id,
    parcel_id: data.parcelId,
    status_id: data.statusId,
    comment: data.comment,
    occurred_at: occurredAt,
    actor_id: session.userId === "impersonation" ? null : session.userId,
    actor_email: session.email,
  });

  await logTenantAudit(admin, session, "tenant.parcel.status_change", {
    parcel_id: data.parcelId,
    status_id: data.statusId,
    reopen: isFinal,
  });

  // Notifications (US-C4) : déclenchées par le trigger Postgres
  // AFTER INSERT ON parcel_events → /api/notifications/dispatch (ADR-0001).

  revalidatePath(`/${subdomain}/admin/colis`);
  revalidatePath(`/${subdomain}/admin/colis/${data.parcelId}`);
  return { ok: true };
}

/**
 * Archivage définitif d'un colis. Règle métier : seul un colis en statut
 * `final` (ex. Livré, Annulé) peut être archivé. Le colis devient alors non
 * traitable et est détaché de son statut et de son mode de transport (qui
 * peuvent ensuite être supprimés) ; l'historique reste consultable grâce aux
 * instantanés de libellés. Tout est fait atomiquement par `archive_parcel`.
 */
export async function archiveParcelAction(
  _prev: ArchiveParcelState | undefined,
  formData: FormData,
): Promise<ArchiveParcelState> {
  const subdomain = String(formData.get("subdomain") ?? "");
  const session = await requireTenantSession(subdomain);
  assertNotImpersonatingTenant(session);

  if (session.role !== "entreprise_admin") {
    return {
      errors: { _form: ["Seul un administrateur peut archiver un colis"] },
    };
  }

  const parsed = ArchiveParcelSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: { _form: ["Colis invalide"] } };
  const { parcelId } = parsed.data;

  const admin = createSupabaseAdmin();

  const { data: parcel } = await admin
    .from("parcels")
    .select("reference")
    .eq("tenant_id", session.tenant.id)
    .eq("id", parcelId)
    .maybeSingle();
  if (!parcel) return { errors: { _form: ["Colis introuvable"] } };

  const { error } = await admin.rpc("archive_parcel", {
    p_tenant_id: session.tenant.id,
    p_parcel_id: parcelId,
    p_actor_id: session.userId === "impersonation" ? null : session.userId,
  });
  if (error) {
    // check_violation : statut non final ou colis déjà archivé (message SQL).
    return { errors: { _form: [error.message] } };
  }

  await logTenantAudit(admin, session, "tenant.parcel.archive", {
    parcel_id: parcelId,
    reference: parcel.reference,
  });

  revalidatePath(`/${subdomain}/admin/colis`);
  revalidatePath(`/${subdomain}/admin/colis/${parcelId}`);
  return { ok: true };
}

export async function scanStatusAction(
  reference: string,
  statusId: string,
  transportModeId: string | null,
  subdomain: string,
): Promise<ScanResult> {
  try {
    const session = await requireTenantSession(subdomain);
    assertNotImpersonatingTenant(session);

    const admin = createSupabaseAdmin();

    const [{ data: parcel }, { data: nextStatus }] = await Promise.all([
      admin
        .from("parcels")
        .select(
          "id, reference, status_id, archived_at, parcel_statuses(type), clients(full_name)",
        )
        .eq("tenant_id", session.tenant.id)
        .eq("reference", reference)
        .maybeSingle(),
      admin
        .from("parcel_statuses")
        .select("id")
        .eq("tenant_id", session.tenant.id)
        .eq("id", statusId)
        .maybeSingle(),
    ]);

    if (!nextStatus) {
      return { ok: false, reference, errorType: "error", errorMessage: "Statut cible introuvable" };
    }

    const occurredAt = new Date().toISOString();

    // Colis introuvable → création automatique avec le statut du lot
    if (!parcel) {
      const { data: created, error: createErr } = await admin
        .from("parcels")
        .insert({
          tenant_id: session.tenant.id,
          reference,
          status_id: statusId,
          transport_mode_id: transportModeId ?? null,
          shipped_at: occurredAt,
        })
        .select("id")
        .single();

      if (createErr || !created) {
        return { ok: false, reference, errorType: "error", errorMessage: createErr?.message ?? "Échec de la création" };
      }

      await admin.from("parcel_events").insert({
        tenant_id: session.tenant.id,
        parcel_id: created.id,
        status_id: statusId,
        comment: "Créé par scan en lot",
        occurred_at: occurredAt,
        actor_id: session.userId === "impersonation" ? null : session.userId,
        actor_email: session.email,
      });

      void logTenantAudit(admin, session, "tenant.parcel.create", {
        parcel_id: created.id,
        reference,
        scan: true,
      });

      revalidatePath(`/${subdomain}/admin/colis`);
      return { ok: true, reference, clientName: null, created: true };
    }

    // Colis trouvé → changement de statut
    if (parcel.archived_at) {
      return { ok: false, reference, errorType: "is_archived" };
    }
    if (parcel.status_id === statusId) {
      return { ok: false, reference, errorType: "already_at_status" };
    }

    const ps = parcel.parcel_statuses;
    const currentStatus = (Array.isArray(ps) ? ps[0] : ps) as
      | { type: string }
      | null
      | undefined;
    if (currentStatus?.type === "final") {
      return { ok: false, reference, errorType: "is_final" };
    }

    const update: Record<string, unknown> = { status_id: statusId };
    if (transportModeId) update.transport_mode_id = transportModeId;

    const { error: updErr } = await admin
      .from("parcels")
      .update(update)
      .eq("tenant_id", session.tenant.id)
      .eq("id", parcel.id);
    if (updErr) {
      return { ok: false, reference, errorType: "error", errorMessage: updErr.message };
    }

    await admin.from("parcel_events").insert({
      tenant_id: session.tenant.id,
      parcel_id: parcel.id,
      status_id: statusId,
      comment: null,
      occurred_at: occurredAt,
      actor_id: session.userId === "impersonation" ? null : session.userId,
      actor_email: session.email,
    });

    void logTenantAudit(admin, session, "tenant.parcel.status_change", {
      parcel_id: parcel.id,
      status_id: statusId,
      scan: true,
    });

    // Notifications déclenchées par le trigger Postgres (ADR-0001).

    revalidatePath(`/${subdomain}/admin/colis`);

    const clientRaw = parcel.clients as
      | { full_name: string | null }
      | { full_name: string | null }[]
      | null;
    const clientName = Array.isArray(clientRaw)
      ? (clientRaw[0]?.full_name ?? null)
      : (clientRaw?.full_name ?? null);
    return { ok: true, reference, clientName };
  } catch (e) {
    // Re-throw Next.js redirect/notFound — they carry a `digest` field
    if (e != null && typeof e === "object" && "digest" in e) throw e;
    return { ok: false, reference, errorType: "error", errorMessage: "Erreur inattendue" };
  }
}
