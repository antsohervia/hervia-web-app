-- Login par OTP SMS : résoudre un compte à partir de son numéro de téléphone.
--
-- `auth.users` n'est pas lisible depuis PostgREST ; on expose une fonction
-- `security definer` restreinte à la seule correspondance numéro -> id, sur le
-- modèle de `public.get_user_id_by_email` (20260507100700_helpers.sql).
--
-- Le numéro attendu est au format E.164 SANS le `+` : c'est ainsi que Supabase
-- Auth stocke `auth.users.phone` (ex. `261340000000`). La normalisation est
-- faite côté application par `normalizePhone` (lib/sms/phone.ts).

create or replace function public.get_user_id_by_phone(p_phone text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id
  from auth.users
  where phone = ltrim(p_phone, '+')
    and phone is not null
    and phone <> ''
  limit 1;
$$;

comment on function public.get_user_id_by_phone(text) is
  'Retourne l''id du compte auth.users portant ce numéro (E.164, avec ou sans +), ou null.';
