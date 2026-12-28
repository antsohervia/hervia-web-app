-- Société (facultative) saisie par le client à l'inscription.
--
-- Le formulaire d'inscription la demandait déjà mais elle n'était stockée nulle
-- part. Texte libre : ce n'est pas une entité de la plateforme, juste
-- l'information que le client donne au transitaire.

alter table public.clients
  add column if not exists company text;

alter table public.clients
  drop constraint if exists clients_company_length;

alter table public.clients
  add constraint clients_company_length
  check (company is null or char_length(company) <= 120);

comment on column public.clients.company is
  'Société du client, facultative, saisie à l''inscription (120 caractères max).';
