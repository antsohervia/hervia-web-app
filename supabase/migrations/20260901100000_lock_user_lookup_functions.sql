-- Durcissement des fonctions de résolution « identifiant -> user_id ».
--
-- `get_user_id_by_phone` et `get_user_id_by_email` sont `security definer` et
-- lisent `auth.users`. Créées avec les grants par défaut, elles restent
-- exécutables par PUBLIC — donc par `anon` via PostgREST
-- (`/rest/v1/rpc/get_user_id_by_phone`) : n'importe qui peut tester un numéro
-- ou un email et savoir s'il correspond à un compte de la plateforme.
--
-- Cet oracle annule le soin pris côté application, où les actions de login,
-- d'inscription et de mot de passe oublié répondent volontairement de manière
-- constante pour ne pas révéler l'existence d'un compte.
--
-- Ces fonctions ne sont appelées que côté serveur, via `createSupabaseAdmin()`
-- (service_role) : login/inscription/forgot-password client et admin, et
-- lib/auth/phone-verification.ts. Aucun appel depuis le navigateur, le revoke
-- est donc sans impact fonctionnel.
--
-- `from public` est indispensable : l'ACL constatée contient `=X/postgres`,
-- c'est-à-dire le grant à PUBLIC dont `anon` hérite. Ne révoquer que `anon` et
-- `authenticated` laisserait les fonctions appelables.

revoke all on function public.get_user_id_by_phone(text)
  from public, anon, authenticated;

revoke all on function public.get_user_id_by_email(extensions.citext)
  from public, anon, authenticated;

grant execute on function public.get_user_id_by_phone(text) to service_role;
grant execute on function public.get_user_id_by_email(extensions.citext) to service_role;
