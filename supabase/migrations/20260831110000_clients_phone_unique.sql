-- Inscription par téléphone : le numéro devient un identifiant du client au
-- sein d'un tenant, au même titre que l'email.
--
-- On reprend exactement la forme de `clients_tenant_email_uniq`
-- (20260509100000_client_space.sql) : index UNIQUE PARTIEL, pour que les
-- nombreux clients sans numéro ne se bloquent pas entre eux.
--
-- Sert aussi de support d'index à la recherche par numéro faite à
-- l'inscription et au login (aucun index n'existait sur cette colonne).

create unique index if not exists clients_tenant_phone_uniq
  on public.clients (tenant_id, phone)
  where phone is not null and phone <> '';

comment on index public.clients_tenant_phone_uniq is
  'Un numéro de téléphone identifie au plus un client par tenant.';
