-- Archivage définitif : un colis archivé n'est plus traitable et n'est plus
-- rattaché ni à un statut ni à un mode de transport (ils peuvent alors être
-- supprimés s'ils ne sont plus utilisés). Son historique reste consultable
-- grâce à des instantanés (snapshots) des libellés.

-- ============================================================
-- 1. Instantanés dans l'historique (parcel_events)
-- ============================================================
alter table public.parcel_events
  add column if not exists status_label              text,
  add column if not exists status_color              text,
  add column if not exists status_label_translations jsonb;

create or replace function public.snapshot_parcel_event_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status_id is not null and new.status_label is null then
    select s.label, s.color, coalesce(s.label_translations, '{}'::jsonb)
      into new.status_label, new.status_color, new.status_label_translations
      from public.parcel_statuses s
     where s.id = new.status_id;
  end if;
  return new;
end;
$$;

drop trigger if exists parcel_events_snapshot_status on public.parcel_events;
create trigger parcel_events_snapshot_status
  before insert on public.parcel_events
  for each row execute function public.snapshot_parcel_event_status();

update public.parcel_events e
   set status_label              = s.label,
       status_color              = s.color,
       status_label_translations = coalesce(s.label_translations, '{}'::jsonb)
  from public.parcel_statuses s
 where s.id = e.status_id
   and e.status_label is null;

-- ============================================================
-- 2. Instantanés sur le colis archivé
-- ============================================================
alter table public.parcels
  add column if not exists archived_status         jsonb,
  add column if not exists archived_transport_mode jsonb;

comment on column public.parcels.archived_status is
  'Statut au moment de l''archivage : {label, color, type, label_translations}.';
comment on column public.parcels.archived_transport_mode is
  'Mode de transport au moment de l''archivage : {label, label_translations}.';

-- ============================================================
-- 3. Plus de rattachement inverse : l'ancien garde-fou côté statut disparaît
-- ============================================================
drop trigger if exists parcel_statuses_final_if_archived on public.parcel_statuses;
drop function if exists public.enforce_status_final_if_archived();

-- ============================================================
-- 4. Données existantes : détacher les colis déjà archivés
--    (avant de poser le nouvel invariant)
-- ============================================================
drop trigger if exists parcels_archive_final on public.parcels;

update public.parcels p
   set archived_status = (
         select jsonb_build_object(
                  'label', s.label,
                  'color', s.color,
                  'type', s.type,
                  'label_translations', coalesce(s.label_translations, '{}'::jsonb))
           from public.parcel_statuses s
          where s.id = p.status_id),
       archived_transport_mode = (
         select jsonb_build_object(
                  'label', m.label,
                  'label_translations', coalesce(m.label_translations, '{}'::jsonb))
           from public.transport_modes m
          where m.id = p.transport_mode_id),
       status_id = null,
       transport_mode_id = null
 where p.archived_at is not null
   and (p.status_id is not null or p.transport_mode_id is not null);

-- ============================================================
-- 5. Invariants : archivé ⇒ détaché, et irréversible
-- ============================================================
create or replace function public.enforce_parcel_archive_final()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and old.archived_at is not null
     and new.archived_at is null then
    raise exception 'L''archivage d''un colis est définitif'
      using errcode = 'check_violation';
  end if;
  if new.archived_at is not null
     and (new.status_id is not null or new.transport_mode_id is not null) then
    raise exception 'Un colis archivé n''est plus rattaché à un statut ni à un mode de transport'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger parcels_archive_final
  before insert or update of archived_at, status_id, transport_mode_id
  on public.parcels
  for each row execute function public.enforce_parcel_archive_final();

-- Aucun nouvel évènement sur un colis archivé.
create or replace function public.forbid_events_on_archived_parcel()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.parcels p
     where p.id = new.parcel_id and p.archived_at is not null
  ) then
    raise exception 'Colis archivé : plus aucun traitement possible'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists parcel_events_forbid_archived on public.parcel_events;
create trigger parcel_events_forbid_archived
  before insert on public.parcel_events
  for each row execute function public.forbid_events_on_archived_parcel();

-- ============================================================
-- 6. Archivage atomique
-- ============================================================
create or replace function public.archive_parcel(
  p_tenant_id uuid,
  p_parcel_id uuid,
  p_actor_id  uuid
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_parcel public.parcels%rowtype;
  v_status public.parcel_statuses%rowtype;
  v_mode   public.transport_modes%rowtype;
begin
  select * into v_parcel
    from public.parcels
   where id = p_parcel_id and tenant_id = p_tenant_id
   for update;
  if not found then
    raise exception 'Colis introuvable' using errcode = 'no_data_found';
  end if;
  if v_parcel.archived_at is not null then
    raise exception 'Colis déjà archivé' using errcode = 'check_violation';
  end if;

  select * into v_status
    from public.parcel_statuses
   where id = v_parcel.status_id;
  if not found or v_status.type <> 'final' then
    raise exception 'Seuls les colis en statut final peuvent être archivés'
      using errcode = 'check_violation';
  end if;

  select * into v_mode
    from public.transport_modes
   where id = v_parcel.transport_mode_id;

  update public.parcels
     set archived_at = now(),
         archived_by = p_actor_id,
         archived_status = jsonb_build_object(
           'label', v_status.label,
           'color', v_status.color,
           'type', v_status.type,
           'label_translations', coalesce(v_status.label_translations, '{}'::jsonb)),
         archived_transport_mode = case
           when v_mode.id is null then null
           else jsonb_build_object(
             'label', v_mode.label,
             'label_translations', coalesce(v_mode.label_translations, '{}'::jsonb))
         end,
         status_id = null,
         transport_mode_id = null
   where id = p_parcel_id;
end;
$$;

-- Appelée uniquement côté serveur (client service_role), cf. migration
-- 20260901100000 pour le pattern revoke/grant.
revoke all on function public.archive_parcel(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.archive_parcel(uuid, uuid, uuid) to service_role;
