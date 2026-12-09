-- Dates : stockées en UTC, affichées dans le fuseau du navigateur de chaque
-- utilisateur. Le fuseau par tenant n'a donc plus de sens (un même tenant a
-- des utilisateurs partout dans le monde) : on le supprime.
alter table public.tenants
  drop column if exists timezone;

-- Fuseau IANA du navigateur du client, détecté automatiquement à chaque
-- connexion (aucun réglage). Sert uniquement aux emails, qui ne sont pas lus
-- dans un navigateur. NULL = inconnu → heures affichées en UTC.
alter table public.clients
  add column if not exists timezone text;
