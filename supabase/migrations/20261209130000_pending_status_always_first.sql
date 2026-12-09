-- Le statut système « En attente de réponse » (pending_client_response) est
-- toujours le premier statut d'un tenant, quel que soit le réordonnancement.
--
-- Les statuts sont triés par `position` partout (admin, timeline client,
-- emails) et les autres statuts ont des positions ≥ 10 : on fige donc la
-- sienne à 0, par trigger pour que ce soit vrai quel que soit le chemin
-- d'écriture.

create or replace function public.pin_pending_status_first()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.system_code = 'pending_client_response' then
    new.position := 0;
  end if;
  return new;
end;
$$;

drop trigger if exists parcel_statuses_pin_pending_first on public.parcel_statuses;
create trigger parcel_statuses_pin_pending_first
  before insert or update of position, system_code on public.parcel_statuses
  for each row execute function public.pin_pending_status_first();

-- Données existantes (un tenant a pu le déplacer via le réordonnancement).
update public.parcel_statuses
   set position = 0
 where system_code = 'pending_client_response';
