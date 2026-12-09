-- Auto-inscription sans lien de confirmation : le compte est ouvert tout de
-- suite, l'adresse email saisie n'a donc pas été prouvée.
--
-- On le trace sur la fiche client (et non dans auth.users, où l'email est
-- marqué confirmé pour autoriser la connexion par mot de passe) afin que
-- l'espace client et le transitaire puissent l'afficher.
--
-- Défaut `true` : les fiches existantes et celles créées par le transitaire
-- ne changent pas de sens ; seule l'auto-inscription pose `false`.

alter table public.clients
  add column if not exists email_verified boolean not null default true;

comment on column public.clients.email_verified is
  'false = email saisi à l''auto-inscription, jamais vérifié par lien.';
