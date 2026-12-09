-- Bootstrap du super admin plateforme (idempotent).
-- 1. Crée l'utilisateur dans auth.users (+ identité email) s'il n'existe pas.
-- 2. Lui attribue le rôle super_admin dans raw_app_meta_data.
--
-- ⚠️ Dev uniquement : changer le mot de passe avant tout usage hors local.

do $$
declare
  v_email    text := 'antso@hervia.co';
  v_password text := 'Mendrika19621120';
  v_user_id  uuid;
begin
  select id into v_user_id from auth.users where email = v_email;

  if v_user_id is null then
    v_user_id := gen_random_uuid();

    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at,
      -- GoTrue plante au login si ces colonnes sont NULL
      confirmation_token, recovery_token, email_change, email_change_token_new
    ) values (
      '00000000-0000-0000-0000-000000000000', v_user_id, 'authenticated', 'authenticated',
      v_email, extensions.crypt(v_password, extensions.gen_salt('bf')),
      now(),
      jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
      '{}'::jsonb,
      now(), now(),
      '', '', '', ''
    );

    insert into auth.identities (
      id, user_id, provider_id, provider, identity_data,
      last_sign_in_at, created_at, updated_at
    ) values (
      gen_random_uuid(), v_user_id, v_user_id::text, 'email',
      jsonb_build_object('sub', v_user_id::text, 'email', v_email, 'email_verified', true),
      now(), now(), now()
    );
  end if;

  update auth.users
  set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
    || '{"role": "super_admin", "disabled": false}'::jsonb,
      updated_at = now()
  where id = v_user_id;
end $$;
