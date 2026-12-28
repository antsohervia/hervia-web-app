import "server-only";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { getViewerTimeZone } from "@/lib/datetime/server";
import type { ParcelStatusType } from "@/lib/validations/parcel-status";
import {
  effectiveStatus,
  effectiveTransportMode,
  getFinalStatusIds,
  localizedLabel,
} from "@/lib/parcels/repo";

/**
 * Filtres « en cours » / « terminés » côté client. Un colis archivé n'a plus
 * de statut (détaché) mais compte parmi les terminés.
 */
function finalOrFilter(finalIds: string[]): string {
  return finalIds.length > 0
    ? `archived_at.not.is.null,status_id.in.(${finalIds.join(",")})`
    : "archived_at.not.is.null";
}
function notFinalIdsFilter(finalIds: string[]): string {
  return `(${finalIds.join(",")})`;
}

export type ClientRecord = {
  id: string;
  tenant_id: string;
  user_id: string | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  status: "active" | "disabled" | "pending_activation";
  /** false = email saisi à l'auto-inscription, jamais vérifié. */
  email_verified: boolean;
  email_notifications_enabled: boolean;
  created_at: string;
};

export type ClientListRow = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  status: "active" | "disabled" | "pending_activation";
  email_verified: boolean;
  user_id: string | null;
  parcel_count: number;
  created_at: string;
};

export type ListClientsParams = {
  search?: string;
  status?: string;
  page?: number;
  pageSize?: number;
};

export type ListClientsResult = {
  rows: ClientListRow[];
  total: number;
  page: number;
  pageSize: number;
};

export async function listClients(
  tenantId: string,
  params: ListClientsParams = {},
): Promise<ListClientsResult> {
  const admin = createSupabaseAdmin();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.max(1, Math.min(100, params.pageSize ?? 25));

  let query = admin
    .from("clients")
    .select(
      "id, full_name, email, phone, status, email_verified, user_id, created_at",
      {
      count: "exact",
    })
    .eq("tenant_id", tenantId);

  if (params.search) {
    const like = `%${params.search.replace(/[%_]/g, "")}%`;
    query = query.or(`full_name.ilike.${like},email.ilike.${like}`);
  }
  if (params.status) {
    query = query.eq("status", params.status);
  }

  query = query
    .order("created_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);

  const { data, count, error } = await query;
  if (error) throw new Error(error.message);

  const clientIds = (data ?? []).map((r) => r.id as string);

  let countsByClient: Record<string, number> = {};
  if (clientIds.length > 0) {
    const { data: parcelsData } = await admin
      .from("parcels")
      .select("client_id")
      .eq("tenant_id", tenantId)
      .in("client_id", clientIds);
    for (const p of parcelsData ?? []) {
      const cid = p.client_id as string;
      countsByClient[cid] = (countsByClient[cid] ?? 0) + 1;
    }
  }

  const rows: ClientListRow[] = (data ?? []).map((r) => ({
    id: r.id as string,
    full_name: r.full_name as string,
    email: (r.email as string | null) ?? null,
    phone: (r.phone as string | null) ?? null,
    status: r.status as ClientListRow["status"],
    // Défaut `true` côté base : seule l'auto-inscription pose `false`.
    email_verified: r.email_verified !== false,
    user_id: (r.user_id as string | null) ?? null,
    parcel_count: countsByClient[r.id as string] ?? 0,
    created_at: r.created_at as string,
  }));

  return { rows, total: count ?? 0, page, pageSize };
}

export async function createClientAdmin(
  tenantId: string,
  input: { full_name: string; email: string; phone: string | null },
): Promise<{ id: string }> {
  const admin = createSupabaseAdmin();
  const { data, error } = await admin
    .from("clients")
    .insert({
      tenant_id: tenantId,
      full_name: input.full_name,
      email: input.email,
      phone: input.phone,
      status: "pending_activation",
      email_notifications_enabled: true,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { id: data.id as string };
}

export async function getClientByUserAndTenant(
  userId: string,
  tenantId: string,
): Promise<ClientRecord | null> {
  const admin = createSupabaseAdmin();
  const { data } = await admin
    .from("clients")
    .select(
      "id, tenant_id, user_id, full_name, email, phone, status, email_verified, email_notifications_enabled, created_at",
    )
    .eq("tenant_id", tenantId)
    .eq("user_id", userId)
    .maybeSingle();
  return (data as ClientRecord | null) ?? null;
}

export async function getClientById(
  clientId: string,
): Promise<ClientRecord | null> {
  const admin = createSupabaseAdmin();
  const { data } = await admin
    .from("clients")
    .select(
      "id, tenant_id, user_id, full_name, email, phone, status, email_verified, email_notifications_enabled, created_at",
    )
    .eq("id", clientId)
    .maybeSingle();
  return (data as ClientRecord | null) ?? null;
}

export async function getClientByEmailAndTenant(
  email: string,
  tenantId: string,
): Promise<ClientRecord | null> {
  const admin = createSupabaseAdmin();
  const { data } = await admin
    .from("clients")
    .select(
      "id, tenant_id, user_id, full_name, email, phone, status, email_verified, email_notifications_enabled, created_at",
    )
    .eq("tenant_id", tenantId)
    .ilike("email", email)
    .maybeSingle();
  return (data as ClientRecord | null) ?? null;
}

export type ClientParcelRow = {
  id: string;
  reference: string;
  description: string | null;
  status_id: string | null;
  status_label: string | null;
  status_color: string | null;
  status_type: ParcelStatusType | null;
  destination_country: string | null;
  estimated_delivery_at: string | null;
  shipped_at: string | null;
  transport_mode_label: string | null;
  created_at: string;
  updated_at: string;
};

export type ListClientParcelsParams = {
  search?: string;
  statusType?: "all" | "active" | "final";
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
};

export type ListClientParcelsResult = {
  rows: ClientParcelRow[];
  total: number;
  page: number;
  pageSize: number;
};

export async function listClientParcels(
  clientId: string,
  tenantId: string,
  params: ListClientParcelsParams & { locale?: string } = {},
): Promise<ListClientParcelsResult> {
  const admin = createSupabaseAdmin();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.max(1, Math.min(100, params.pageSize ?? 20));

  let query = admin
    .from("parcels")
    .select(
      `id, reference, description, status_id, destination_country,
       estimated_delivery_at, shipped_at, created_at, updated_at,
       archived_status, archived_transport_mode,
       parcel_statuses(label, label_translations, color, type),
       transport_modes(label, label_translations)`,
      { count: "exact" },
    )
    .eq("tenant_id", tenantId)
    .eq("client_id", clientId);

  const finalIds =
    params.statusType === "active" || params.statusType === "final"
      ? await getFinalStatusIds(tenantId)
      : [];

  if (params.search) {
    const like = `%${params.search.replace(/[%_]/g, "")}%`;
    query = query.or(`reference.ilike.${like},description.ilike.${like}`);
  }
  if (params.statusType === "active") {
    query = query.is("archived_at", null).not("status_id", "is", null);
    if (finalIds.length > 0) {
      query = query.not("status_id", "in", notFinalIdsFilter(finalIds));
    }
  } else if (params.statusType === "final") {
    query = query.or(finalOrFilter(finalIds));
  }
  if (params.dateFrom) query = query.gte("created_at", params.dateFrom);
  if (params.dateTo) query = query.lte("created_at", params.dateTo);

  query = query
    .order("updated_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);

  const { data, count, error } = await query;
  if (error) throw new Error(error.message);

  const locale = params.locale;
  const rows: ClientParcelRow[] = (data ?? []).map((r) => {
    const status = effectiveStatus(r);
    const statusLabel = localizedLabel(status, locale);
    const modeLabel = localizedLabel(effectiveTransportMode(r), locale);
    return {
      id: r.id as string,
      reference: r.reference as string,
      description: (r.description as string | null) ?? null,
      status_id: (r.status_id as string | null) ?? null,
      status_label: statusLabel,
      status_color: status?.color ?? null,
      status_type: status?.type ?? null,
      destination_country: (r.destination_country as string | null) ?? null,
      estimated_delivery_at:
        (r.estimated_delivery_at as string | null) ?? null,
      shipped_at: (r.shipped_at as string | null) ?? null,
      transport_mode_label: modeLabel,
      created_at: r.created_at as string,
      updated_at: r.updated_at as string,
    };
  });

  return { rows, total: count ?? 0, page, pageSize };
}

export type ClientParcelStats = {
  total: number;
  active: number;
  final: number;
};

export async function getClientParcelStats(
  clientId: string,
  tenantId: string,
): Promise<ClientParcelStats> {
  const admin = createSupabaseAdmin();
  const finalIds = await getFinalStatusIds(tenantId);
  const activeBase = admin
    .from("parcels")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .eq("client_id", clientId)
    .is("archived_at", null)
    .not("status_id", "is", null);
  const activeQuery =
    finalIds.length > 0
      ? activeBase.not("status_id", "in", notFinalIdsFilter(finalIds))
      : activeBase;
  const [totalRes, activeRes, finalRes] = await Promise.all([
    admin
      .from("parcels")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("client_id", clientId),
    activeQuery,
    admin
      .from("parcels")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("client_id", clientId)
      .or(finalOrFilter(finalIds)),
  ]);
  return {
    total: totalRes.count ?? 0,
    active: activeRes.count ?? 0,
    final: finalRes.count ?? 0,
  };
}

export type ClientParcelDetail = {
  id: string;
  reference: string;
  description: string | null;
  status_id: string | null;
  /** Statut courant, ou instantané d'archivage si le colis est archivé. */
  status_label: string | null;
  status_color: string | null;
  status_type: ParcelStatusType | null;
  archived_at: string | null;
  estimated_price: number | null;
  currency: string | null;
  origin_country: string | null;
  destination_country: string | null;
  shipped_at: string | null;
  estimated_delivery_at: string | null;
  transport_mode_label: string | null;
  created_at: string;
  updated_at: string;
};

export async function getClientParcelDetail(
  parcelId: string,
  clientId: string,
  tenantId: string,
  locale?: string,
): Promise<ClientParcelDetail | null> {
  const admin = createSupabaseAdmin();
  const { data } = await admin
    .from("parcels")
    .select(
      `id, reference, description, status_id, estimated_price, currency,
       origin_country, destination_country, shipped_at, estimated_delivery_at,
       created_at, updated_at,
       archived_at, archived_status, archived_transport_mode,
       parcel_statuses(label, label_translations, color, type),
       transport_modes(label, label_translations)`,
    )
    .eq("tenant_id", tenantId)
    .eq("client_id", clientId)
    .eq("id", parcelId)
    .maybeSingle();
  if (!data) return null;
  const status = effectiveStatus(data);
  const modeLabel = localizedLabel(effectiveTransportMode(data), locale);
  return {
    id: data.id as string,
    reference: data.reference as string,
    description: (data.description as string | null) ?? null,
    status_id: (data.status_id as string | null) ?? null,
    status_label: localizedLabel(status, locale),
    status_color: status?.color ?? null,
    status_type: status?.type ?? null,
    archived_at: (data.archived_at as string | null) ?? null,
    estimated_price: (data.estimated_price as number | null) ?? null,
    currency: (data.currency as string | null) ?? null,
    origin_country: (data.origin_country as string | null) ?? null,
    destination_country: (data.destination_country as string | null) ?? null,
    shipped_at: (data.shipped_at as string | null) ?? null,
    estimated_delivery_at:
      (data.estimated_delivery_at as string | null) ?? null,
    transport_mode_label: modeLabel,
    created_at: data.created_at as string,
    updated_at: data.updated_at as string,
  };
}

export async function setClientEmailPreference(
  clientId: string,
  enabled: boolean,
): Promise<void> {
  const admin = createSupabaseAdmin();
  const { error } = await admin
    .from("clients")
    .update({ email_notifications_enabled: enabled })
    .eq("id", clientId);
  if (error) throw new Error(error.message);
}

/**
 * Met à jour `last_login_at` et mémorise le fuseau du navigateur (cookie
 * `tz`) pour formater les heures dans les emails. Appelé uniquement dans un
 * contexte de requête (server action / route handler).
 */
export async function touchClientLastLogin(clientId: string): Promise<void> {
  const admin = createSupabaseAdmin();
  const timeZone = await getViewerTimeZone();
  await admin
    .from("clients")
    .update({
      last_login_at: new Date().toISOString(),
      ...(timeZone ? { timezone: timeZone } : {}),
    })
    .eq("id", clientId);
}

export async function createClientFromOAuth(
  tenantId: string,
  userId: string,
  fullName: string,
  email: string,
): Promise<{ id: string }> {
  const admin = createSupabaseAdmin();
  const { data, error } = await admin
    .from("clients")
    .insert({
      tenant_id: tenantId,
      user_id: userId,
      full_name: fullName,
      email,
      status: "active",
      email_notifications_enabled: true,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { id: data.id as string };
}

export async function linkClientToUser(
  clientId: string,
  userId: string,
): Promise<void> {
  const admin = createSupabaseAdmin();
  const { error } = await admin
    .from("clients")
    .update({ user_id: userId, status: "active" })
    .eq("id", clientId);
  if (error) throw new Error(error.message);
}

export async function activateClient(clientId: string): Promise<void> {
  const admin = createSupabaseAdmin();
  const { error } = await admin
    .from("clients")
    // Appelé par /auth/callback après la vérification d'un lien reçu par
    // email : l'adresse est désormais prouvée.
    .update({ status: "active", email_verified: true })
    .eq("id", clientId);
  if (error) throw new Error(error.message);
}

export type TenantParcelLookup = {
  id: string;
  client_id: string | null;
  status_id: string | null;
  transport_mode_id: string | null;
  archived_at: string | null;
};

export async function findTenantParcelByReference(
  tenantId: string,
  reference: string,
): Promise<TenantParcelLookup | null> {
  const admin = createSupabaseAdmin();
  const { data } = await admin
    .from("parcels")
    .select("id, client_id, status_id, transport_mode_id, archived_at")
    .eq("tenant_id", tenantId)
    .eq("reference", reference)
    .maybeSingle();
  if (!data) return null;
  return {
    id: data.id as string,
    client_id: (data.client_id as string | null) ?? null,
    status_id: (data.status_id as string | null) ?? null,
    transport_mode_id: (data.transport_mode_id as string | null) ?? null,
    archived_at: (data.archived_at as string | null) ?? null,
  };
}

export async function linkParcelToClient(
  parcelId: string,
  clientId: string,
  opts: { transportModeIdIfNull?: string } = {},
): Promise<void> {
  const admin = createSupabaseAdmin();
  const update: Record<string, unknown> = { client_id: clientId };
  if (opts.transportModeIdIfNull) {
    update.transport_mode_id = opts.transportModeIdIfNull;
  }
  const { error } = await admin
    .from("parcels")
    .update(update)
    .eq("id", parcelId);
  if (error) throw new Error(error.message);
}

export async function getPendingClientResponseStatusId(
  tenantId: string,
): Promise<string> {
  const admin = createSupabaseAdmin();
  const { data, error } = await admin
    .from("parcel_statuses")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("system_code", "pending_client_response")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) {
    throw new Error(
      'Statut système "En attente de réponse" introuvable. Contactez le support.',
    );
  }
  return data.id as string;
}

export async function createClientInitiatedParcel(input: {
  tenantId: string;
  clientId: string;
  reference: string;
  transportModeId: string;
  pendingStatusId: string;
}): Promise<{ id: string }> {
  const admin = createSupabaseAdmin();
  const { data, error } = await admin
    .from("parcels")
    .insert({
      tenant_id: input.tenantId,
      client_id: input.clientId,
      reference: input.reference,
      transport_mode_id: input.transportModeId,
      status_id: input.pendingStatusId,
      is_client_initiated: true,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { id: data.id as string };
}
