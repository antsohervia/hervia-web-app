-- =====================================================================
-- Données de démonstration — tenant `ma-tenant`
-- =====================================================================
-- Contexte simulé : transitaire Chine / France / Dubaï → Madagascar
-- (aérien via Ivato, maritime via Toamasina), devise du tenant (MGA).
--
-- Contenu :
--   • 7 statuts de suivi (créés seulement s'ils n'existent pas, par code)
--   • 25 clients aux noms malgaches (emails @yopmail.com, numéros +261)
--   • 60 colis répartis sur tout le parcours, avec historique complet :
--       3 ajoutés par le client (en attente de réponse),
--       2 annulés (dont 1 archivé), 12 livrés (dont 5 archivés),
--       8 reçus (dont 2 sans client), 16 en transit, 6 arrivés,
--       6 en dédouanement, 7 disponibles au retrait
--
-- Idempotent : relancer le script supprime puis recrée les données démo
-- (clients de la liste ci-dessous, leurs colis, et les colis AIR/MAR
-- sans client). Les autres données du tenant ne sont pas touchées.
--
-- Le trigger de notification (`parcel_events_notify`) est désactivé le
-- temps du remplissage : aucun email ni notification in-app n'est émis
-- pour l'historique fabriqué. Il est réactivé en fin de transaction (et
-- tout est annulé en cas d'erreur).
--
-- Seul RAKOTOMALALA Hery a un compte Auth et peut se connecter à l'espace
-- client (hery.rakotomalala@yopmail.com / Hervia-Demo-2026). Les autres
-- clients (`user_id` null) n'apparaissent que côté admin.
--
-- À exécuter avec le rôle `postgres` (SQL Editor Supabase ou psql).
-- =====================================================================

begin;

alter table public.parcel_events disable trigger parcel_events_notify;

-- ---------------------------------------------------------------------
-- 1. Statuts de suivi
-- ---------------------------------------------------------------------
insert into public.parcel_statuses
  (tenant_id, code, label, kind, type, color, position, label_translations)
select t.id, s.code, s.label, s.kind::public.parcel_status_kind,
       s.type::public.parcel_status_type, s.color, s.position, s.tr::jsonb
  from public.tenants t
 cross join (values
   ('received',         'Reçu à l''entrepôt',   'pending',    'intermediate', '#3B82F6', 10, '{"en":"Received at warehouse","zh":"已入库"}'),
   ('in_transit',       'En transit',           'in_transit', 'intermediate', '#F59E0B', 20, '{"en":"In transit","zh":"运输中"}'),
   ('arrived',          'Arrivé à Madagascar',  'in_transit', 'intermediate', '#8B5CF6', 40, '{"en":"Arrived in Madagascar","zh":"已到达马达加斯加"}'),
   ('customs',          'En dédouanement',      'in_transit', 'intermediate', '#EC4899', 50, '{"en":"Customs clearance","zh":"清关中"}'),
   ('ready_for_pickup', 'Disponible au retrait','in_transit', 'intermediate', '#14B8A6', 60, '{"en":"Ready for pickup","zh":"可取件"}'),
   ('delivered',        'Livré',                'delivered',  'final',        '#10B981', 70, '{"en":"Delivered","zh":"已送达"}'),
   ('cancelled',        'Annulé',               'cancelled',  'final',        '#EF4444', 80, '{"en":"Cancelled","zh":"已取消"}')
 ) as s(code, label, kind, type, color, position, tr)
 where t.subdomain = 'ma-tenant'
   and t.status <> 'deleted'
on conflict (tenant_id, code) do nothing;

-- ---------------------------------------------------------------------
-- 2. Clients (noms malgaches)
-- ---------------------------------------------------------------------
create temp table _demo_clients (
  idx       int primary key,
  full_name text not null,
  email     text not null,
  phone     text not null,
  status    text not null
) on commit drop;

insert into _demo_clients (idx, full_name, email, phone, status) values
  ( 1, 'RAKOTOMALALA Hery',         'hery.rakotomalala@yopmail.com',         '+261341205487', 'active'),
  ( 2, 'RANDRIAMAMPIONONA Fanja',   'fanja.randriamampionona@yopmail.com',   '+261320847163', 'active'),
  ( 3, 'RAZAFINDRAKOTO Tiana',      'tiana.razafindrakoto@yopmail.com',      '+261336512094', 'active'),
  ( 4, 'ANDRIANARISOA Mialy',       'mialy.andrianarisoa@yopmail.com',       '+261347730218', 'active'),
  ( 5, 'RASOANAIVO Voahangy',       'voahangy.rasoanaivo@yopmail.com',       '+261381194652', 'active'),
  ( 6, 'RABEMANANJARA Toky',        'toky.rabemananjara@yopmail.com',        '+261325568031', 'active'),
  ( 7, 'RATSIMBAZAFY Lova',         'lova.ratsimbazafy@yopmail.com',         '+261342281975', 'active'),
  ( 8, 'ANDRIAMIHAJA Haingo',       'haingo.andriamihaja@yopmail.com',       '+261330675342', 'active'),
  ( 9, 'RAKOTONDRABE Fetra',        'fetra.rakotondrabe@yopmail.com',        '+261349916820', 'active'),
  (10, 'RAHARIMALALA Nirina',       'nirina.raharimalala@yopmail.com',       '+261324408716', 'active'),
  (11, 'RAMANANTSOA Tojo',          'tojo.ramanantsoa@yopmail.com',          '+261385523469', 'active'),
  (12, 'RAZANAKOTO Onja',           'onja.razanakoto@yopmail.com',           '+261341867203', 'active'),
  (13, 'RAJAONARISON Mamy',         'mamy.rajaonarison@yopmail.com',         '+261337049158', 'active'),
  (14, 'RANDRIANARIVELO Sitraka',   'sitraka.randrianarivelo@yopmail.com',   '+261328195637', 'active'),
  (15, 'RASOLOFONIRINA Fitiavana',  'fitiavana.rasolofonirina@yopmail.com',  '+261346632981', 'active'),
  (16, 'RAKOTOARISOA Njaka',        'njaka.rakotoarisoa@yopmail.com',        '+261382740516', 'active'),
  (17, 'RAVELOJAONA Hasina',        'hasina.ravelojaona@yopmail.com',        '+261321956048', 'active'),
  (18, 'ANDRIANJAFY Tsiory',        'tsiory.andrianjafy@yopmail.com',        '+261348503127', 'active'),
  (19, 'RAZAFIMAHATRATRA Miora',    'miora.razafimahatratra@yopmail.com',    '+261334287690', 'active'),
  (20, 'RABEARIVELO Ny Aina',       'nyaina.rabearivelo@yopmail.com',        '+261340762835', 'active'),
  (21, 'RAMAROSON Tahina',          'tahina.ramaroson@yopmail.com',          '+261326318574', 'active'),
  (22, 'RAFANOMEZANTSOA Volana',    'volana.rafanomezantsoa@yopmail.com',    '+261387045912', 'pending_activation'),
  (23, 'RASAMIMANANA Zo',           'zo.rasamimanana@yopmail.com',           '+261343579204', 'disabled'),
  (24, 'RANAIVOSON Herizo',         'herizo.ranaivoson@yopmail.com',         '+261331850467', 'pending_activation'),
  (25, 'RAKOTOVAO Faniry',          'faniry.rakotovao@yopmail.com',          '+261329627381', 'pending_activation');

-- Nettoyage d'un précédent passage (colis d'abord : historique en cascade)
delete from public.parcels p
 using public.tenants t
 where t.subdomain = 'ma-tenant' and t.status <> 'deleted'
   and p.tenant_id = t.id
   and (
     p.client_id in (
       select c.id from public.clients c
         join _demo_clients d on lower(c.email::text) = d.email
        where c.tenant_id = t.id
     )
     or (p.client_id is null and p.reference ~ '^(AIR|MAR)[0-9]{4}-[0-9]{4}$')
   );

delete from public.clients c
 using public.tenants t, _demo_clients d
 where t.subdomain = 'ma-tenant' and t.status <> 'deleted'
   and c.tenant_id = t.id
   and lower(c.email::text) = d.email;

insert into public.clients
  (tenant_id, full_name, email, phone, status, email_verified,
   email_notifications_enabled, last_login_at, created_at)
select t.id, d.full_name, d.email, d.phone, d.status, true,
       d.idx <> 9,                                   -- un client désinscrit des emails
       case when d.status = 'active'
            then now() - ((d.idx * 7) % 19) * interval '1 day'
                       - ((d.idx * 37) % 23) * interval '1 hour'
       end,
       now() - (220 - d.idx * 4) * interval '1 day'
  from public.tenants t
 cross join _demo_clients d
 where t.subdomain = 'ma-tenant' and t.status <> 'deleted';

-- Préférence explicite pour le client désinscrit (modèle opt-out)
insert into public.notification_preferences (client_id, channel, event_type, enabled)
select c.id, 'email', '*', false
  from public.clients c
  join public.tenants t on t.id = c.tenant_id
 where t.subdomain = 'ma-tenant' and t.status <> 'deleted'
   and c.email_notifications_enabled = false
   and lower(c.email::text) in (select email from _demo_clients)
on conflict (client_id, channel, event_type) do nothing;

-- Compte de connexion à l'espace client pour RAKOTOMALALA Hery (client n°1,
-- celui qui porte le plus de colis). Même schéma que supabase/seed.sql.
--   Email        : hery.rakotomalala@yopmail.com
--   Mot de passe : Hervia-Demo-2026
-- ⚠️ Démo uniquement.
do $$
declare
  v_email    text := 'hery.rakotomalala@yopmail.com';
  v_password text := 'Hervia-Demo-2026';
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
      jsonb_build_object('full_name', 'RAKOTOMALALA Hery'),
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
  else
    -- Réinitialise le mot de passe à chaque passage
    update auth.users
       set encrypted_password = extensions.crypt(v_password, extensions.gen_salt('bf')),
           email_confirmed_at = coalesce(email_confirmed_at, now()),
           updated_at = now()
     where id = v_user_id;
  end if;

  update public.clients c
     set user_id = v_user_id,
         status = 'active'
    from public.tenants t
   where t.id = c.tenant_id
     and t.subdomain = 'ma-tenant' and t.status <> 'deleted'
     and lower(c.email::text) = v_email;
end $$;

-- ---------------------------------------------------------------------
-- 3. Colis + historique
-- ---------------------------------------------------------------------
do $$
declare
  v_tenant       uuid;
  v_actor_id     uuid;
  v_actor_email  text;
  v_air_mode     uuid;
  v_sea_mode     uuid;
  v_pending      uuid;
  v_cancelled    uuid;
  v_flow         text[] := array['received', 'in_transit', 'arrived', 'customs', 'ready_for_pickup', 'delivered'];
  v_status_ids   uuid[];
  v_clients      uuid[];
  v_client_mails text[];
  v_nb_clients   int;

  -- Durée (jours) pour atteindre l'étape j depuis l'étape j-1
  v_air_dur      numeric[] := array[0, 1.5, 5, 2, 1, 2];
  v_sea_dur      numeric[] := array[0, 6, 38, 5, 2, 3];

  v_air_comments text[] := array[
    'Colis réceptionné à notre entrepôt de %origin%',
    'Embarqué sur le vol à destination d''Ivato (TNR)',
    'Arrivé à l''aéroport d''Ivato, Antananarivo',
    'Déclaration déposée auprès de la douane d''Ivato',
    'Disponible à l''agence d''Ankorondrano, retrait du lundi au samedi',
    'Remis au client contre signature'
  ];
  v_sea_comments text[] := array[
    'Réceptionné à l''entrepôt de %origin%, en attente de consolidation',
    'Conteneur embarqué à destination du port de Toamasina',
    'Navire arrivé au port de Toamasina, conteneur déchargé',
    'Dédouanement en cours au port de Toamasina',
    'Acheminé à Antananarivo, disponible à l''agence d''Ankorondrano',
    'Livré au domicile du client'
  ];
  v_air_items    text[] := array[
    'Smartphones Xiaomi (x3)', 'Vêtements femme, lot de 25 pièces',
    'Chaussures de sport (12 paires)', 'Cosmétiques et soins capillaires',
    'Accessoires téléphone (coques, chargeurs)', 'Ordinateur portable Lenovo',
    'Montres connectées (x10)', 'Perruques et extensions',
    'Pièces détachées moto', 'Jouets enfants',
    'Écouteurs Bluetooth (x20)', 'Sacs à main (lot de 15)',
    'Lunettes de soleil (lot de 30)', 'Parfums (coffret de 12)'
  ];
  v_sea_items    text[] := array[
    'Panneaux solaires 300 W (x6)', 'Groupe électrogène 5 kVA',
    'Mobilier de salon', 'Réfrigérateur double porte',
    'Moto 125 cm³ en pièces', 'Carrelage 60×60 (24 m²)',
    'Machines à coudre industrielles (x2)', 'Matériel de quincaillerie',
    'Pneus 4x4 (x8)', 'Matériel de cuisine professionnelle',
    'Climatiseurs split (x3)', 'Ballots de friperie (x4)'
  ];

  i              int;
  j              int;
  k              int;
  v_target       text;
  v_is_air       boolean;
  v_dur          numeric[];
  v_comments     text[];
  v_origin       text;
  v_times        timestamptz[];
  v_cancel_at    timestamptz;
  v_dwell        double precision;
  v_t            timestamptz;
  v_client       uuid;
  v_parcel       uuid;
  v_ref          text;
  v_desc         text;
  v_weight       numeric;
  v_volume       numeric;
  v_price        numeric;
  v_comment      text;
  v_seq_air      int := 0;
  v_seq_sea      int := 0;
  v_r            double precision;
begin
  select id into v_tenant
    from public.tenants
   where subdomain = 'ma-tenant' and status <> 'deleted';
  if v_tenant is null then
    raise exception 'Tenant ma-tenant introuvable';
  end if;

  select tm.user_id, u.email
    into v_actor_id, v_actor_email
    from public.tenant_members tm
    join auth.users u on u.id = tm.user_id
   where tm.tenant_id = v_tenant
   order by (tm.role = 'entreprise_admin') desc, tm.created_at
   limit 1;

  select id into v_air_mode from public.transport_modes where tenant_id = v_tenant and code = 'aerien';
  select id into v_sea_mode from public.transport_modes where tenant_id = v_tenant and code = 'maritime';
  if v_air_mode is null or v_sea_mode is null then
    raise exception 'Modes de transport aerien/maritime introuvables pour ma-tenant';
  end if;

  select id into v_pending
    from public.parcel_statuses
   where tenant_id = v_tenant and system_code = 'pending_client_response';
  select id into v_cancelled
    from public.parcel_statuses
   where tenant_id = v_tenant and code = 'cancelled';

  v_status_ids := array(
    select s.id
      from unnest(v_flow) with ordinality as f(code, ord)
      join public.parcel_statuses s on s.tenant_id = v_tenant and s.code = f.code
     order by f.ord
  );
  if coalesce(array_length(v_status_ids, 1), 0) <> 6 or v_pending is null or v_cancelled is null then
    raise exception 'Statuts de suivi incomplets pour ma-tenant';
  end if;

  -- Clients pouvant porter des colis (hors compte désactivé), du plus au
  -- moins actif : la distribution ci-dessous favorise les premiers.
  select array_agg(c.id order by d.idx), array_agg(c.email::text order by d.idx)
    into v_clients, v_client_mails
    from public.clients c
    join _demo_clients d on lower(c.email::text) = d.email
   where c.tenant_id = v_tenant
     and c.status <> 'disabled';
  v_nb_clients := array_length(v_clients, 1);

  perform setseed(0.2612);  -- jeu de données reproductible

  for i in 1..60 loop
    v_target := case
      when i <=  3 then 'pending'
      when i <=  5 then 'cancelled'
      when i <= 17 then 'delivered'
      when i <= 25 then 'received'
      when i <= 41 then 'in_transit'
      when i <= 47 then 'arrived'
      when i <= 53 then 'customs'
      else              'ready_for_pickup'
    end;

    j := 1 + least(floor(power(random(), 1.7) * v_nb_clients)::int, v_nb_clients - 1);
    v_client := v_clients[j];
    if i in (24, 25) then
      v_client := null;  -- colis reçus pas encore rattachés à un client
    end if;

    -- -----------------------------------------------------------------
    -- Colis ajouté par le client via son numéro de suivi
    -- -----------------------------------------------------------------
    if v_target = 'pending' then
      v_ref := (array['YT', 'LP', 'SF'])[1 + floor(random() * 3)::int]
               || lpad(floor(random() * 1e12)::bigint::text, 12, '0');
      v_t := now() - (2 + random() * 60) * interval '1 hour';

      insert into public.parcels
        (tenant_id, client_id, reference, status_id, is_client_initiated,
         created_at, updated_at)
      values
        (v_tenant, v_client, v_ref, v_pending, true, v_t, v_t)
      returning id into v_parcel;

      insert into public.parcel_events
        (tenant_id, parcel_id, status_id, comment, occurred_at, actor_email, created_at)
      values
        (v_tenant, v_parcel, v_pending, 'Numéro de suivi ajouté par le client',
         v_t, v_client_mails[j], v_t);
      continue;
    end if;

    -- -----------------------------------------------------------------
    -- Colis enregistré par le transitaire
    -- -----------------------------------------------------------------
    v_is_air    := random() < 0.62;
    v_dur       := case when v_is_air then v_air_dur else v_sea_dur end;
    v_comments  := case when v_is_air then v_air_comments else v_sea_comments end;
    v_times     := array_fill(null::timestamptz, array[6]);
    v_cancel_at := null;

    v_r := random();
    v_origin := case
      when v_is_air and v_r < 0.60 then 'Guangzhou'
      when v_is_air and v_r < 0.85 then 'Paris'
      when v_is_air                then 'Dubaï'
      when v_r < 0.55              then 'Guangzhou'
      when v_r < 0.80              then 'Yiwu'
      else                              'Marseille'
    end;

    if v_target = 'cancelled' then
      k := 1;
      v_times[1]  := now() - (12 + random() * 40) * interval '1 day';
      v_cancel_at := v_times[1] + (1 + random() * 3) * interval '1 day';
    else
      k := array_position(v_flow, v_target);
      v_dwell := case
        when v_target = 'delivered' and i <= 10 then 35 + random() * 40  -- anciens : archivés
        when v_target = 'delivered'             then 0.5 + random() * 25
        when v_target = 'in_transit' and not v_is_air then 2 + random() * 30
        when v_target = 'in_transit'            then 0.2 + random() * 3
        when v_target = 'ready_for_pickup'      then 0.2 + random() * 5
        else                                         0.1 + random() * 3
      end;
      v_times[k] := now() - v_dwell * interval '1 day';
      for j in reverse k..2 loop
        v_times[j - 1] := v_times[j]
                          - (v_dur[j] * (0.75 + random() * 0.5)) * interval '1 day'
                          - random() * interval '6 hours';
      end loop;
    end if;

    if v_is_air then
      v_seq_air := v_seq_air + 1;
      v_ref    := 'AIR' || to_char(v_times[1], 'YYMM') || '-' || lpad((140 + v_seq_air * 3)::text, 4, '0');
      v_desc   := v_air_items[1 + floor(random() * array_length(v_air_items, 1))::int];
      v_weight := round((0.4 + power(random(), 1.8) * 24)::numeric, 2);
      v_volume := case when random() < 0.5 then round(v_weight * 0.006, 3) end;
      v_price  := greatest(round(v_weight * 68000 / 1000) * 1000, 15000);
    else
      v_seq_sea := v_seq_sea + 1;
      v_ref    := 'MAR' || to_char(v_times[1], 'YYMM') || '-' || lpad((30 + v_seq_sea * 2)::text, 4, '0');
      v_desc   := v_sea_items[1 + floor(random() * array_length(v_sea_items, 1))::int];
      v_volume := round((0.08 + power(random(), 1.5) * 2.4)::numeric, 3);
      v_weight := round(v_volume * (90 + random() * 160)::numeric, 1);
      v_price  := greatest(round(v_volume * 1650000 / 1000) * 1000, 150000);
    end if;
    if v_volume = 0 then v_volume := null; end if;

    insert into public.parcels
      (tenant_id, client_id, reference, status_id, transport_mode_id,
       description, weight_kg, volume_m3, estimated_price,
       shipped_at, estimated_delivery_at, is_client_initiated,
       created_at, updated_at)
    values
      (v_tenant, v_client, v_ref,
       case when v_target = 'cancelled' then v_cancelled else v_status_ids[k] end,
       case when v_is_air then v_air_mode else v_sea_mode end,
       v_desc, v_weight, v_volume, v_price,
       v_times[1],
       (v_times[1] + case when v_is_air then interval '12 days' else interval '55 days' end)::date,
       false,
       v_times[1], coalesce(v_cancel_at, v_times[k]))
    returning id into v_parcel;

    -- Historique : une étape par statut franchi
    for j in 1..k loop
      v_comment := case
        when j = 1 or random() < 0.8 then replace(v_comments[j], '%origin%', v_origin)
      end;
      insert into public.parcel_events
        (tenant_id, parcel_id, status_id, comment, occurred_at, actor_id, actor_email, created_at)
      values
        (v_tenant, v_parcel, v_status_ids[j], v_comment, v_times[j], v_actor_id, v_actor_email, v_times[j]);
    end loop;

    if v_cancel_at is not null then
      insert into public.parcel_events
        (tenant_id, parcel_id, status_id, comment, occurred_at, actor_id, actor_email, created_at)
      values
        (v_tenant, v_parcel, v_cancelled, 'Annulé à la demande du client',
         v_cancel_at, v_actor_id, v_actor_email, v_cancel_at);
    end if;

    -- Archivage (définitif) des anciens colis livrés et d'un annulé,
    -- avec les instantanés attendus par l'application.
    if (v_target = 'delivered' and i <= 10) or i = 4 then
      update public.parcels p
         set archived_at = least(coalesce(v_cancel_at, v_times[k]) + interval '7 days',
                                 now() - interval '2 hours'),
             archived_by = v_actor_id,
             archived_status = (
               select jsonb_build_object(
                        'label', s.label,
                        'color', s.color,
                        'type', s.type,
                        'label_translations', coalesce(s.label_translations, '{}'::jsonb))
                 from public.parcel_statuses s
                where s.id = p.status_id),
             archived_transport_mode = (
               select jsonb_build_object(
                        'label', m.label,
                        'label_translations', coalesce(m.label_translations, '{}'::jsonb))
                 from public.transport_modes m
                where m.id = p.transport_mode_id),
             status_id = null,
             transport_mode_id = null
       where p.id = v_parcel;
    end if;
  end loop;
end $$;

alter table public.parcel_events enable trigger parcel_events_notify;

commit;

-- ---------------------------------------------------------------------
-- Contrôle
-- ---------------------------------------------------------------------
select coalesce(s.label, p.archived_status->>'label') as statut,
       count(*)                                       as colis,
       count(*) filter (where p.archived_at is not null) as archives
  from public.parcels p
  join public.tenants t on t.id = p.tenant_id
  left join public.parcel_statuses s on s.id = p.status_id
 where t.subdomain = 'ma-tenant' and t.status <> 'deleted'
 group by 1
 order by 2 desc;
