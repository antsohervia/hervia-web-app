-- Archivage des colis (remplace la suppression).
--
-- Règle métier : seul un colis dont le statut courant est de type `final`
-- (ex. Livré, Annulé) peut être archivé. Un colis archivé est masqué de la
-- liste admin par défaut mais conservé avec tout son historique ; il peut être
-- désarchivé.
--
-- Le trigger garantit l'invariant « archivé ⇒ statut final » quel que soit le
-- chemin d'écriture : on ne peut ni archiver un colis non final, ni faire
-- passer un colis archivé à un statut non final sans le désarchiver d'abord.

alter table public.parcels
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references auth.users(id) on delete set null;

comment on column public.parcels.archived_at is
  'Date d''archivage. null = colis actif. Seuls les colis en statut final peuvent être archivés.';

create index if not exists parcels_tenant_active_idx
  on public.parcels (tenant_id, created_at desc)
  where archived_at is null;

create or replace function public.enforce_parcel_archive_final()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.archived_at is not null and not exists (
    select 1
      from public.parcel_statuses s
     where s.id = new.status_id
       and s.type = 'final'
  ) then
    raise exception 'Seuls les colis en statut final peuvent être archivés'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists parcels_archive_final on public.parcels;
create trigger parcels_archive_final
  before insert or update of archived_at, status_id on public.parcels
  for each row execute function public.enforce_parcel_archive_final();

-- Même invariant côté statut : un statut final porté par des colis archivés
-- ne peut pas devenir initial/intermédiaire.
create or replace function public.enforce_status_final_if_archived()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.type = 'final' and new.type <> 'final' and exists (
    select 1
      from public.parcels p
     where p.status_id = new.id
       and p.archived_at is not null
  ) then
    raise exception 'Statut utilisé par des colis archivés : il doit rester final'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists parcel_statuses_final_if_archived on public.parcel_statuses;
create trigger parcel_statuses_final_if_archived
  before update of type on public.parcel_statuses
  for each row execute function public.enforce_status_final_if_archived();
