-- Connexion admin par téléphone : savoir si le compte a déjà un mot de passe.
--
-- Un membre qui saisit son numéro sur /admin/login est orienté selon ce
-- critère : avec mot de passe, on le lui demande ; sans (administrateur créé par
-- téléphone à la création du tenant, ou compte Google avec numéro rattaché
-- depuis les réglages), on lui envoie un code pour qu'il en crée un.
--
-- `auth.users.encrypted_password` n'est exposé ni par PostgREST ni par l'API
-- admin de Supabase Auth (les identités ne le reflètent pas de façon fiable) :
-- on expose donc ce seul booléen via une fonction `security definer`, sur le
-- modèle de `get_user_id_by_phone`, et réservée au service_role (cf.
-- 20260901100000_lock_user_lookup_functions.sql pour la raison du revoke).

create or replace function public.user_has_password(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select coalesce(encrypted_password, '') <> ''
      from auth.users
      where id = p_user_id
    ),
    false
  );
$$;

comment on function public.user_has_password(uuid) is
  'Vrai si le compte auth.users a un mot de passe défini. Réservée au service_role.';

revoke all on function public.user_has_password(uuid)
  from public, anon, authenticated;

grant execute on function public.user_has_password(uuid) to service_role;
