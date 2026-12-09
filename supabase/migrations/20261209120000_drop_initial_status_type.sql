-- Un statut de colis n'a que deux types : intermédiaire ou final.
-- Le type `initial` disparaît : les statuts existants qui le portaient
-- (ex. « Reçu ») deviennent intermédiaires.
--
-- Postgres ne sait pas retirer une valeur d'un enum : on recrée le type.

update public.parcel_statuses
   set type = 'intermediate'
 where type = 'initial';

-- Le trigger `before update of type` (migration d'archivage) dépend de la
-- colonne : on le retire le temps de changer son type, puis on le recrée.
drop trigger if exists parcel_statuses_final_if_archived on public.parcel_statuses;

alter type public.parcel_status_type rename to parcel_status_type_old;

create type public.parcel_status_type as enum ('intermediate', 'final');

alter table public.parcel_statuses
  alter column type drop default,
  alter column type type public.parcel_status_type
    using type::text::public.parcel_status_type,
  alter column type set default 'intermediate';

drop type public.parcel_status_type_old;

create trigger parcel_statuses_final_if_archived
  before update of type on public.parcel_statuses
  for each row execute function public.enforce_status_final_if_archived();

-- Seed des futurs tenants : « Reçu » passe en intermédiaire.
create or replace function public.seed_default_parcel_statuses()
returns trigger
language plpgsql
as $$
begin
  insert into public.parcel_statuses
    (tenant_id, code, label, kind, type, color, position, system_code) values
    (new.id, 'pending_client_response', 'En attente de réponse', 'pending',    'intermediate', '#9CA3AF',  5, 'pending_client_response'),
    (new.id, 'received',                'Reçu',                 'pending',    'intermediate', '#3B82F6', 10, null),
    (new.id, 'in_transit',              'En transit',           'in_transit', 'intermediate', '#F59E0B', 20, null),
    (new.id, 'out_for_delivery',        'En livraison',         'in_transit', 'intermediate', '#F59E0B', 30, null),
    (new.id, 'delivered',               'Livré',                'delivered',  'final',        '#10B981', 40, null),
    (new.id, 'cancelled',               'Annulé',               'cancelled',  'final',        '#EF4444', 50, null);

  insert into public.transport_modes (tenant_id, code, label, position) values
    (new.id, 'maritime', 'Maritime', 10),
    (new.id, 'aerien',   'Aérien',   20),
    (new.id, 'routier',  'Routier',  30);

  return new;
end;
$$;
