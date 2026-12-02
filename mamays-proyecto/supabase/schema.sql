-- =====================================================================
--  MAMAYS · Esquema de base de datos para Supabase
--  Pégalo completo en: Supabase → SQL Editor → New query → Run
--  Es idempotente: puedes volver a ejecutarlo sin perder datos.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. PERFILES (comensales y mamitas)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id                uuid primary key references auth.users(id) on delete cascade,
  role              text not null check (role in ('comensal','mamita')),
  full_name         text not null default '',
  email             text not null default '',
  phone             text not null default '',
  zone              text not null default '',
  address           text not null default '',          -- privada
  allergies         text[] not null default '{}',
  other_allergies   text not null default '',
  preferences       text not null default '',
  avoid_foods       text not null default '',
  public_zone_label text not null default '',
  bio               text not null default '',
  home_description  text not null default '',
  show_home         boolean not null default false,
  home_photos       text[] not null default '{}',
  avatar_url        text not null default '',
  yape_name         text not null default '',
  yape_phone        text not null default '',
  lat               double precision,
  lng               double precision,
  created_at        timestamptz not null default now()
);

-- Ubicación EXACTA de la cocina (privada): solo se comparte en un pedido aceptado de recojo / comer en el hogar.
-- (lat/lng públicos son solo la zona aproximada)
alter table public.profiles add column if not exists home_lat double precision;
alter table public.profiles add column if not exists home_lng double precision;

-- Coordenadas válidas dentro del Perú (o vacías)
create or replace function public.coords_validas(la double precision, ln double precision)
returns boolean language sql immutable as $$
  select (la is null and ln is null) or (la between -18.6 and 0.1 and ln between -81.5 and -68.5)
$$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_home_coords') then
    alter table public.profiles add constraint profiles_home_coords check (public.coords_validas(home_lat, home_lng));
  end if;
end $$;

-- Normas de la casa de la mamita (para comer en su hogar). Las define y edita ella; el comensal las acepta.
alter table public.profiles add column if not exists house_rules text[] not null default '{}';
alter table public.profiles add column if not exists plin_name  text not null default '';
alter table public.profiles add column if not exists plin_phone text not null default '';
create or replace function public.normas_validas(r text[])
returns boolean language sql immutable as $$
  select coalesce(array_length(r, 1), 0) <= 12
     and not exists (select 1 from unnest(r) x where length(trim(x)) < 3 or length(x) > 120)
$$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_house_rules') then
    alter table public.profiles add constraint profiles_house_rules check (public.normas_validas(house_rules));
  end if;
end $$;

-- onboarded: las cuentas que ya existían no ven la bienvenida; las nuevas sí
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='onboarded') then
    alter table public.profiles add column onboarded boolean not null default true;
    alter table public.profiles alter column onboarded set default false;
  end if;
end $$;

-- v3.0: bienvenida de la mamá (video + guía) y datos de Plin
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'bienvenida_vista') then
    alter table public.profiles add column bienvenida_vista boolean not null default false;
    -- las mamitas que ya usaban la app no vuelven a ver la bienvenida automática (pueden verla desde su perfil)
    update public.profiles set bienvenida_vista = true where role = 'mamita' and onboarded;
  end if;
end $$;

alter table public.profiles enable row level security;

drop policy if exists "perfil: leer el propio" on public.profiles;
create policy "perfil: leer el propio" on public.profiles
  for select using (id = auth.uid());

drop policy if exists "perfil: editar el propio" on public.profiles;
create policy "perfil: editar el propio" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- Rol administrador (panel de ventas). NO se puede elegir al registrarse: se asigna con SQL (ver README).
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('comensal','mamita','admin'));

-- Nadie puede cambiarse de rol ni de correo editando su perfil desde la app
-- (solo el dueño del proyecto, desde el SQL Editor, puede asignar el rol admin)
create or replace function public.protect_profile_fields()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.role  := old.role;
    new.email := old.email;
  end if;
  new.id := old.id;
  return new;
end $$;

drop trigger if exists trg_protect_profile on public.profiles;
create trigger trg_protect_profile before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- ¿El usuario actual es administrador? (se usa en políticas de seguridad)
create or replace function public.es_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

-- Crea el perfil automáticamente al registrarse (datos enviados en signUp → options.data)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (
    id, role, full_name, email, phone, zone, address,
    allergies, other_allergies, preferences, avoid_foods,
    public_zone_label, bio, home_description, show_home, yape_name, yape_phone
  ) values (
    new.id,
    case when m->>'role' = 'mamita' then 'mamita' else 'comensal' end,
    coalesce(m->>'full_name',''),
    coalesce(new.email,''),
    coalesce(m->>'phone',''),
    coalesce(m->>'zone',''),
    coalesce(m->>'address',''),
    coalesce(array(select jsonb_array_elements_text(coalesce(m->'allergies','[]'::jsonb))), '{}'),
    coalesce(m->>'other_allergies',''),
    coalesce(m->>'preferences',''),
    coalesce(m->>'avoid_foods',''),
    coalesce(m->>'public_zone_label',''),
    coalesce(m->>'bio',''),
    coalesce(m->>'home_description',''),
    coalesce((m->>'show_home')::boolean, false),
    coalesce(m->>'yape_name',''),
    coalesce(m->>'yape_phone','')
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 2. PLATOS
-- ---------------------------------------------------------------------
create table if not exists public.dishes (
  id             uuid primary key default gen_random_uuid(),
  mamita_id      uuid not null references public.profiles(id) on delete cascade,
  name           text not null check (length(trim(name)) between 2 and 80),
  description    text not null default '',
  category       text not null default 'Tradicional',
  price          numeric(8,2) not null check (price > 0 and price <= 500),
  portions       int not null default 0 check (portions between 0 and 500),
  ingredients    text not null check (length(trim(ingredients)) >= 3),
  allergens      text[] not null default '{}',
  tags           text[] not null default '{}',
  delivery_mode  text not null default 'ambos' check (delivery_mode in ('delivery','recojo','ambos')),
  delivery_cost  numeric(6,2) check (delivery_cost is null or delivery_cost >= 0),
  available_from text not null default '11:30',
  available_to   text not null default '15:00',
  conservation   text not null default '',
  photos         text[] not null default '{}',
  paused         boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  -- si hay delivery, el costo es obligatorio
  constraint delivery_cost_si_hay_delivery
    check (delivery_mode = 'recojo' or delivery_cost is not null)
);

create index if not exists dishes_mamita_idx on public.dishes(mamita_id);

-- Extras / acompañamientos que la mamita ofrece con el plato: [{"id":"x1","name":"Gelatina","price":2}]
create or replace function public.extras_validos(e jsonb) returns boolean
language sql immutable as $$
  select jsonb_typeof(e) = 'array' and jsonb_array_length(e) <= 10 and coalesce(bool_and(
           jsonb_typeof(x) = 'object'
           and length(coalesce(x->>'id','')) between 1 and 40
           and length(trim(coalesce(x->>'name',''))) between 2 and 40
           and (x->>'price') ~ '^[0-9]+(\.[0-9]{1,2})?$' and (x->>'price')::numeric <= 50
         ), true)
  from jsonb_array_elements(case when jsonb_typeof(e) = 'array' then e else '[]'::jsonb end) x
$$;
alter table public.dishes add column if not exists extras  jsonb   not null default '[]'::jsonb;
alter table public.dishes add column if not exists dine_in boolean not null default false;  -- recibe comensales en su hogar
alter table public.dishes drop constraint if exists extras_validos;
alter table public.dishes add constraint extras_validos check (public.extras_validos(extras));

alter table public.dishes enable row level security;

drop policy if exists "platos: todos pueden ver" on public.dishes;
create policy "platos: todos pueden ver" on public.dishes for select using (true);

drop policy if exists "platos: la mamita crea los suyos" on public.dishes;
create policy "platos: la mamita crea los suyos" on public.dishes for insert
  with check (
    mamita_id = auth.uid()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'mamita')
  );

drop policy if exists "platos: la mamita edita los suyos" on public.dishes;
create policy "platos: la mamita edita los suyos" on public.dishes for update
  using (mamita_id = auth.uid()) with check (mamita_id = auth.uid());

drop policy if exists "platos: la mamita borra los suyos" on public.dishes;
create policy "platos: la mamita borra los suyos" on public.dishes for delete
  using (mamita_id = auth.uid());

-- ---------------------------------------------------------------------
-- 3. PEDIDOS
-- ---------------------------------------------------------------------
create table if not exists public.orders (
  id               uuid primary key default gen_random_uuid(),
  code             text not null unique,
  comensal_id      uuid not null references public.profiles(id) on delete cascade,
  comensal_name    text not null default '',
  mamita_id        uuid not null references public.profiles(id) on delete cascade,
  mamita_name      text not null default '',
  status           text not null check (status in
                    ('reservado','enviado','aceptado','preparando','listo','en_camino',
                     'entregado','rechazado','cancelado','expirado')),
  mode             text not null,
  payment_method   text not null,
  subtotal         numeric(8,2) not null,
  delivery_cost    numeric(6,2) not null default 0,
  total            numeric(8,2) not null,
  delivery_address text not null default '',
  receiver_name    text not null default '',
  receiver_phone   text not null default '',
  payer_name       text not null default '',
  notes            text not null default '',
  voucher_url      text not null default '',
  reserved_until   timestamptz,
  history          jsonb not null default '[]'::jsonb,
  rating           int check (rating between 1 and 5),
  review           text not null default '',
  created_at       timestamptz not null default now()
);

-- Dirección de recojo: se copia al pedido solo cuando la mamita lo acepta
alter table public.orders add column if not exists pickup_address text not null default '';
-- Punto de entrega (si el comensal compartió su ubicación) y punto exacto de recojo (se revela al aceptar)
alter table public.orders add column if not exists delivery_lat double precision;
alter table public.orders add column if not exists delivery_lng double precision;
alter table public.orders add column if not exists pickup_lat double precision;
alter table public.orders add column if not exists pickup_lng double precision;
-- Aviso “tu almuerzo ya salió” (una sola vez por pedido)
alter table public.orders add column if not exists aviso_salida_at timestamptz;
-- v2.9: aviso de llegada a la dirección (solo después de la salida)
alter table public.orders add column if not exists llegada_at timestamptz;
-- Pedido de varias mamitas a la vez: un pedido por mamita, mismo grupo y un solo pago
alter table public.orders add column if not exists group_id uuid;
create index if not exists orders_group_idx on public.orders(group_id) where group_id is not null;
-- Comisión de MAMAYS (mínimo 2 %) guardada al entregar: si luego cambia el %, los pedidos pasados no cambian
alter table public.orders add column if not exists comision numeric(10,2);
-- Cupón de premio (monedas Mamays): el descuento lo asume MAMAYS
alter table public.orders add column if not exists discount numeric(10,2) not null default 0;
alter table public.orders add column if not exists coupon_id uuid;
-- Normas de la casa que el comensal aceptó (copia al momento de pedir “comer en el hogar”)
alter table public.orders add column if not exists house_rules text[] not null default '{}';

-- Pagos en línea (Mercado Pago): Yape con código de aprobación y tarjeta con 3-D Secure
--   yape        → Yape en línea (celular + código de aprobación)
--   tarjeta     → tarjeta de crédito/débito con verificación 3-D Secure
--   yape_manual → Yape directo a la mamita + captura de constancia
--   efectivo    → se paga al recibir
alter table public.orders add column if not exists payment_id     text not null default '';
alter table public.orders add column if not exists payment_detail text not null default '';
alter table public.orders add column if not exists paid_at        timestamptz;
-- Comer en el hogar de la mamita: comensales y aceptación de términos de seguridad y convivencia
alter table public.orders add column if not exists guests            int not null default 1;
alter table public.orders add column if not exists terms_accepted_at timestamptz;
alter table public.orders add column if not exists terms_version     text not null default '';
alter table public.orders drop constraint if exists orders_mode_check;
alter table public.orders add constraint orders_mode_check check (mode in ('delivery','recojo','en_casa'));
alter table public.orders drop constraint if exists orders_guests_check;
alter table public.orders add constraint orders_guests_check check (guests between 1 and 6);
alter table public.orders drop constraint if exists terminos_si_come_en_casa;
alter table public.orders add constraint terminos_si_come_en_casa check (mode <> 'en_casa' or terms_accepted_at is not null);

alter table public.orders drop constraint if exists orders_payment_method_check;
update public.orders set payment_method = 'yape_manual' where payment_method = 'yape' and voucher_url <> '' and payment_id = '';
alter table public.orders add constraint orders_payment_method_check
  check (payment_method in ('yape','tarjeta','yape_manual','plin_manual','efectivo'));

create index if not exists orders_comensal_idx on public.orders(comensal_id, created_at desc);
create index if not exists orders_mamita_idx   on public.orders(mamita_id, created_at desc);

create table if not exists public.order_items (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders(id) on delete cascade,
  dish_id    uuid references public.dishes(id) on delete set null,
  dish_name  text not null,
  unit_price numeric(8,2) not null,
  qty        int not null check (qty between 1 and 20),
  photo      text not null default ''
);

alter table public.order_items add column if not exists extras       jsonb not null default '[]'::jsonb;
alter table public.order_items add column if not exists extras_total numeric(8,2) not null default 0;

create index if not exists order_items_order_idx on public.order_items(order_id);
create index if not exists order_items_dish_idx  on public.order_items(dish_id);

alter table public.orders      enable row level security;
alter table public.order_items enable row level security;

-- Solo lectura directa: comensal y mamita ven sus pedidos. Crear y cambiar estados va por funciones (RPC).
drop policy if exists "pedidos: ver los míos" on public.orders;
create policy "pedidos: ver los míos" on public.orders for select
  using (comensal_id = auth.uid() or mamita_id = auth.uid());

drop policy if exists "items: ver los de mis pedidos" on public.order_items;
create policy "items: ver los de mis pedidos" on public.order_items for select
  using (exists (select 1 from public.orders o
                 where o.id = order_id and (o.comensal_id = auth.uid() or o.mamita_id = auth.uid())));

-- ---------------------------------------------------------------------
-- 4. NOTIFICACIONES Y FAVORITOS
-- ---------------------------------------------------------------------
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  title      text not null,
  body       text not null default '',
  order_id   uuid references public.orders(id) on delete cascade,
  read       boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications(user_id, created_at desc);
-- v2.9: tipo de aviso (para mostrarlo con su ícono): estado_aceptado, estado_preparando, estado_listo, estado_en_camino, llegada, estado_entregado…
alter table public.notifications add column if not exists kind text not null default '';

alter table public.notifications enable row level security;
drop policy if exists "avisos: ver los míos" on public.notifications;
create policy "avisos: ver los míos" on public.notifications for select using (user_id = auth.uid());
drop policy if exists "avisos: marcar leídos" on public.notifications;
create policy "avisos: marcar leídos" on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.favorites (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  dish_id    uuid not null references public.dishes(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, dish_id)
);
alter table public.favorites enable row level security;
drop policy if exists "favoritos: los míos" on public.favorites;
create policy "favoritos: los míos" on public.favorites for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- 4b. RESEÑAS Y COMENTARIOS
--   dish    → calificación del plato (compra verificada)
--   mamita  → calificación de la mamá cocinera (compra verificada)
--   comment → comentario libre en un plato (cualquier comensal)
-- ---------------------------------------------------------------------
create table if not exists public.reviews (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('dish','mamita','comment')),
  dish_id     uuid references public.dishes(id) on delete cascade,
  mamita_id   uuid not null references public.profiles(id) on delete cascade,
  order_id    uuid references public.orders(id) on delete set null,
  author_id   uuid not null references public.profiles(id) on delete cascade,
  author_name text not null default '',
  rating      int check (rating between 1 and 5),
  body        text not null default '' check (length(body) <= 500),
  verified    boolean not null default false,
  reply       text not null default '' check (length(reply) <= 500),
  replied_at  timestamptz,
  created_at  timestamptz not null default now(),
  constraint rating_segun_tipo check ((kind = 'comment' and rating is null) or (kind <> 'comment' and rating is not null)),
  constraint plato_segun_tipo  check ((kind = 'mamita' and dish_id is null) or (kind <> 'mamita' and dish_id is not null))
);
create index if not exists reviews_dish_idx   on public.reviews(dish_id, created_at desc);
create index if not exists reviews_mamita_idx on public.reviews(mamita_id, created_at desc);
create unique index if not exists reviews_una_por_pedido
  on public.reviews(order_id, kind, coalesce(dish_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where kind <> 'comment';

alter table public.reviews enable row level security;

-- ---------------------------------------------------------------------
-- MONEDAS MAMAYS (gamificación): se ganan comprando (comensal) y vendiendo (mamita)
-- y se canjean por descuentos u obsequios. Solo el servidor las abona o descuenta.
-- ---------------------------------------------------------------------
create table if not exists public.points_ledger (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  delta      int  not null,
  reason     text not null check (reason in ('compra','primera_compra','venta','resena','cinco_estrellas','canje','ranking','devolucion')),
  detail     text not null default '',
  order_id   uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists points_user_idx on public.points_ledger(user_id, created_at desc);
-- cada motivo se abona UNA vez por pedido (aunque se reintente)
create unique index if not exists points_unico_por_pedido on public.points_ledger(user_id, reason, order_id) where order_id is not null;
create unique index if not exists points_unico_ranking on public.points_ledger(user_id, detail) where reason = 'ranking';
alter table public.points_ledger enable row level security;
drop policy if exists "monedas: veo las mías" on public.points_ledger;
create policy "monedas: veo las mías" on public.points_ledger for select using (user_id = auth.uid());

create table if not exists public.rewards (
  id          text primary key,
  role        text not null check (role in ('comensal','mamita')),
  name        text not null,
  description text not null default '',
  cost        int  not null check (cost > 0),
  kind        text not null check (kind in ('descuento','delivery_gratis','obsequio')),
  value       numeric(10,2) not null default 0,
  active      boolean not null default true,
  sort        int not null default 0
);
alter table public.rewards enable row level security;
drop policy if exists "premios: todos los ven" on public.rewards;
create policy "premios: todos los ven" on public.rewards for select using (active);
insert into public.rewards(id, role, name, description, cost, kind, value, sort) values
  ('dcto3',    'comensal', 'S/ 3 de descuento',            'Cupón para tu próximo pedido. Lo asume MAMAYS: la mamita cobra completo.', 120, 'descuento', 3, 1),
  ('delivery', 'comensal', 'Delivery gratis',              'No pagas el delivery en tu próximo pedido.',                               90, 'delivery_gratis', 0, 2),
  ('dcto5',    'comensal', 'S/ 5 de descuento',            'Cupón para tu próximo pedido.',                                            190, 'descuento', 5, 3),
  ('tomatodo', 'comensal', 'Tomatodo MAMAYS',              'Obsequio: te contactamos para entregártelo en Puno.',                      400, 'obsequio', 0, 4),
  ('tapers',   'mamita',   'Kit de 50 tápers biodegradables', 'Obsequio para tus deliveries. Te lo llevamos a tu cocina.',             300, 'obsequio', 0, 1),
  ('mandil',   'mamita',   'Mandil MAMAYS bordado',        'Con tu nombre bordado.',                                                   450, 'obsequio', 0, 2),
  ('bolsa',    'mamita',   'Bolsa térmica para delivery',  'Mantiene tus platos calientes hasta 2 horas.',                             600, 'obsequio', 0, 3)
on conflict (id) do nothing;

create table if not exists public.redemptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  reward_id   text not null references public.rewards(id),
  reward_name text not null,
  kind        text not null,
  value       numeric(10,2) not null default 0,
  cost        int  not null,
  code        text not null unique,
  status      text not null default 'activo' check (status in ('activo','usado','pendiente_entrega','entregado')),
  order_id    uuid references public.orders(id) on delete set null,
  created_at  timestamptz not null default now(),
  used_at     timestamptz
);
create index if not exists redemptions_user_idx on public.redemptions(user_id, created_at desc);
alter table public.redemptions enable row level security;
drop policy if exists "canjes: veo los míos" on public.redemptions;
create policy "canjes: veo los míos" on public.redemptions for select using (user_id = auth.uid());
drop policy if exists "reseñas: todos pueden leer" on public.reviews;
create policy "reseñas: todos pueden leer" on public.reviews for select using (true);
drop policy if exists "comentarios: borrar los míos" on public.reviews;
create policy "comentarios: borrar los míos" on public.reviews for delete using (author_id = auth.uid() and kind = 'comment');
-- crear y responder solo mediante funciones (ver más abajo)

-- ---------------------------------------------------------------------
-- 5. STOCK DEL DÍA (hora de Lima) Y VISTAS PÚBLICAS
-- ---------------------------------------------------------------------
create or replace function public.lima_today() returns date
language sql stable as $$ select (now() at time zone 'America/Lima')::date $$;

-- Porciones vendidas y reservadas HOY de un plato (las reservas vencidas no cuentan)
create or replace function public.dish_counts(p_dish uuid, out sold int, out reserved int)
language sql stable security definer set search_path = public as $$
  select
    coalesce(sum(oi.qty) filter (where o.status <> 'reservado'), 0)::int,
    coalesce(sum(oi.qty) filter (where o.status = 'reservado'), 0)::int
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where oi.dish_id = p_dish
    and o.status not in ('rechazado','cancelado','expirado')
    and not (o.status = 'reservado' and o.reserved_until < now())
    and (o.created_at at time zone 'America/Lima')::date = public.lima_today()
$$;

drop view if exists public.dishes_view;
create view public.dishes_view as
select
  d.*,
  c.sold,
  c.reserved,
  greatest(d.portions - c.sold - c.reserved, 0) as available,
  p.full_name as mamita_name,
  p.zone      as mamita_zone,
  (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.kind = 'mamita' and r.mamita_id = d.mamita_id) as mamita_rating,
  (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.kind = 'dish' and r.dish_id = d.id) as rating,
  (select count(*) from public.reviews r where r.dish_id = d.id)::int as review_count
from public.dishes d
join public.profiles p on p.id = d.mamita_id
cross join lateral public.dish_counts(d.id) c;

-- Datos públicos de las mamitas (nunca expone la dirección privada ni el correo)
drop view if exists public.mamitas_public;
create view public.mamitas_public as
select
  p.id, p.full_name, p.zone, p.public_zone_label, p.bio,
  case when p.show_home then p.home_description else '' end as home_description,
  case when p.show_home then p.home_photos else '{}'::text[] end as home_photos,
  p.avatar_url, p.yape_name, p.yape_phone, p.plin_name, p.plin_phone, p.lat, p.lng, p.house_rules,
  (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.kind = 'mamita' and r.mamita_id = p.id) as rating,
  (select count(*) from public.reviews r where r.kind = 'mamita' and r.mamita_id = p.id)::int as rating_count,
  (select count(*) from public.dishes d where d.mamita_id = p.id and not d.paused)::int as dish_count
from public.profiles p
where p.role = 'mamita';

grant select on public.dishes_view, public.mamitas_public to anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. FUNCIONES DE PEDIDOS (toda la lógica sensible vive en el servidor)
-- ---------------------------------------------------------------------
drop function if exists public.notify(uuid,text,text,uuid);
create or replace function public.notify(p_user uuid, p_title text, p_body text, p_order uuid, p_kind text default '')
returns void language sql security definer set search_path = public as $$
  insert into public.notifications(user_id, title, body, order_id, kind) values (p_user, p_title, p_body, p_order, coalesce(p_kind, ''));
$$;
revoke all on function public.notify(uuid,text,text,uuid,text) from public, anon, authenticated;

create or replace function public.expire_reservations()
returns void language sql security definer set search_path = public as $$
  -- las reservas vencidas liberan la porción y devuelven el cupón usado
  with vencidos as (
    update public.orders
       set status = 'expirado',
           history = history || jsonb_build_array(jsonb_build_object('status','expirado','at',now()))
     where status = 'reservado' and reserved_until < now()
    returning coupon_id
  )
  update public.redemptions set status = 'activo', order_id = null, used_at = null
   where id in (select coupon_id from vencidos where coupon_id is not null);
$$;

-- Hora actual del servidor (Lima se calcula con 'America/Lima'). Las pruebas la reemplazan para simular fechas.
create or replace function public.ahora()
returns timestamptz language sql stable as $$ select now() $$;

-- (Las funciones del cierre de pedidos están más abajo, junto a app_config: el administrador lo configura)

-- Crea el pedido, valida stock con bloqueo de fila y reserva 15 min si el pago es Yape
create or replace function public.place_order(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid      uuid := auth.uid();
  v_me       public.profiles%rowtype;
  v_mamita   public.profiles%rowtype;
  v_mode     text := p->>'mode';
  v_pay      text := p->>'payment_method';
  v_item     jsonb;
  v_dish     public.dishes%rowtype;
  v_qty      int;
  v_avail    int;
  v_sub      numeric := 0;
  v_deliv    numeric := 0;
  v_code     text;
  v_order    uuid;
  v_status   text;
  v_now      timestamptz := now();
  v_guests   int := coalesce((p->>'guests')::int, 1);
  v_dlat     double precision := nullif(p->>'delivery_lat','')::double precision;
  v_dlng     double precision := nullif(p->>'delivery_lng','')::double precision;
  v_ext      jsonb;
  v_ext_tot  numeric;
  v_ext_id   text;
  v_found    jsonb;
  v_group    uuid := nullif(current_setting('mamays.grupo', true), '')::uuid;  -- solo lo pone place_orders
  v_cup      public.redemptions%rowtype;
  v_desc     numeric := 0;
begin
  if v_uid is null then raise exception 'NO_AUTENTICADO'; end if;
  select * into v_me from public.profiles where id = v_uid;
  if v_me.role is distinct from 'comensal' then raise exception 'SOLO_COMENSALES'; end if;
  -- Cierre de pedidos (hora del SERVIDOR en zona Perú): la hora del celular no cuenta
  if not public.pedidos_abiertos() then raise exception 'PEDIDOS_CERRADOS'; end if;

  select * into v_mamita from public.profiles where id = (p->>'mamita_id')::uuid and role = 'mamita';
  if not found then raise exception 'MAMITA_NO_EXISTE'; end if;

  if v_mode not in ('delivery','recojo','en_casa') then raise exception 'MODALIDAD_INVALIDA'; end if;
  if v_mode = 'en_casa' then
    if coalesce((p->>'terms_accepted')::boolean, false) is not true then raise exception 'TERMINOS_REQUERIDOS'; end if;
    if v_guests not between 1 and 6 then raise exception 'COMENSALES_INVALIDOS'; end if;
  else
    v_guests := 1;
  end if;
  if v_pay  not in ('yape','tarjeta','yape_manual','plin_manual','efectivo') then raise exception 'PAGO_INVALIDO'; end if;
  if v_mode = 'delivery' and length(trim(coalesce(p->>'delivery_address',''))) < 5 then
    raise exception 'FALTA_DIRECCION';
  end if;
  if jsonb_array_length(coalesce(p->'items','[]'::jsonb)) = 0 then raise exception 'CARRITO_VACIO'; end if;

  perform public.expire_reservations();

  -- código único
  loop
    v_code := 'MAM-' || (1000000 + floor(random() * 8999999))::int::text;
    exit when not exists (select 1 from public.orders where code = v_code);
  end loop;

  -- Todo pago previo (Yape, tarjeta o constancia) reserva la porción 15 minutos; el efectivo va directo
  v_status := case when v_pay = 'efectivo' then 'enviado' else 'reservado' end;

  if (v_dlat is null) <> (v_dlng is null) or not public.coords_validas(v_dlat, v_dlng) then
    raise exception 'UBICACION_INVALIDA';
  end if;

  insert into public.orders (code, comensal_id, comensal_name, mamita_id, mamita_name, status, mode,
                             payment_method, subtotal, delivery_cost, total, delivery_address,
                             receiver_name, receiver_phone, payer_name, notes, reserved_until, history,
                             guests, terms_accepted_at, terms_version, delivery_lat, delivery_lng, group_id)
  values (v_code, v_uid, v_me.full_name, v_mamita.id, v_mamita.full_name, v_status, v_mode, v_pay,
          0, 0, 0,
          case when v_mode = 'delivery' then trim(p->>'delivery_address') else '' end,
          coalesce(nullif(trim(p->>'receiver_name'),''), v_me.full_name),
          coalesce(nullif(trim(p->>'receiver_phone'),''), v_me.phone),
          coalesce(nullif(trim(p->>'payer_name'),''), v_me.full_name),
          left(coalesce(p->>'notes',''), 300),
          case when v_pay <> 'efectivo' then v_now + interval '15 minutes' end,
          jsonb_build_array(jsonb_build_object('status', v_status, 'at', v_now)),
          v_guests,
          case when v_mode = 'en_casa' then v_now end,
          case when v_mode = 'en_casa' then left(coalesce(p->>'terms_version', 'v1'), 20) else '' end,
          case when v_mode = 'delivery' then v_dlat end,
          case when v_mode = 'delivery' then v_dlng end,
          v_group)
  returning id into v_order;

  for v_item in select * from jsonb_array_elements(p->'items') loop
    v_qty := (v_item->>'qty')::int;
    if v_qty is null or v_qty < 1 or v_qty > 20 then raise exception 'CANTIDAD_INVALIDA'; end if;

    -- Bloquea el plato: dos pedidos simultáneos no pueden llevarse la misma porción
    select * into v_dish from public.dishes where id = (v_item->>'dish_id')::uuid for update;
    if not found then raise exception 'PLATO_NO_EXISTE'; end if;
    if v_dish.mamita_id <> v_mamita.id then raise exception 'PLATOS_DE_OTRA_MAMITA'; end if;
    if v_dish.paused then raise exception 'PLATO_PAUSADO:%', v_dish.name; end if;
    if v_mode = 'delivery' and v_dish.delivery_mode = 'recojo' then
      raise exception 'SOLO_RECOJO:%', v_dish.name; end if;
    if v_mode = 'recojo' and v_dish.delivery_mode = 'delivery' then
      raise exception 'SOLO_DELIVERY:%', v_dish.name; end if;
    if v_mode = 'en_casa' and not v_dish.dine_in then
      raise exception 'SIN_COMER_EN_CASA:%', v_dish.name; end if;

    -- Extras elegidos: se validan contra los que ofrece la mamita y el precio sale de la base de datos
    v_ext := '[]'::jsonb; v_ext_tot := 0;
    for v_ext_id in select jsonb_array_elements_text(coalesce(v_item->'extras', '[]'::jsonb)) loop
      select x into v_found from jsonb_array_elements(v_dish.extras) x where x->>'id' = v_ext_id;
      if v_found is null then raise exception 'EXTRA_INVALIDO:%', v_dish.name; end if;
      if v_ext @> jsonb_build_array(jsonb_build_object('id', v_ext_id)) then continue; end if;
      v_ext := v_ext || jsonb_build_array(jsonb_build_object('id', v_ext_id, 'name', v_found->>'name', 'price', (v_found->>'price')::numeric));
      v_ext_tot := v_ext_tot + (v_found->>'price')::numeric;
    end loop;

    select v_dish.portions - c.sold - c.reserved into v_avail from public.dish_counts(v_dish.id) c;
    if v_qty > v_avail then raise exception 'SIN_STOCK:%', v_dish.name; end if;

    insert into public.order_items(order_id, dish_id, dish_name, unit_price, qty, photo, extras, extras_total)
    values (v_order, v_dish.id, v_dish.name, v_dish.price, v_qty, coalesce(v_dish.photos[1], ''), v_ext, v_ext_tot);

    v_sub := v_sub + (v_dish.price + v_ext_tot) * v_qty;
    if v_mode = 'delivery' then v_deliv := greatest(v_deliv, coalesce(v_dish.delivery_cost, 0)); end if;
  end loop;

  -- Cupón de monedas Mamays (descuento o delivery gratis)
  if nullif(p->>'coupon','') is not null then
    select * into v_cup from public.redemptions where id = (p->>'coupon')::uuid and user_id = v_uid for update;
    if not found or v_cup.status <> 'activo' or v_cup.kind not in ('descuento','delivery_gratis') then raise exception 'CUPON_INVALIDO'; end if;
    if v_cup.kind = 'delivery_gratis' then
      if v_mode <> 'delivery' then raise exception 'CUPON_SOLO_DELIVERY'; end if;
      v_desc := v_deliv;
    else
      v_desc := least(v_cup.value, v_sub);
    end if;
    update public.redemptions set status = 'usado', order_id = v_order, used_at = now() where id = v_cup.id;
  end if;

  if v_mode = 'en_casa' then
    update public.orders set house_rules = v_mamita.house_rules where id = v_order;
  end if;

  update public.orders set subtotal = v_sub, delivery_cost = v_deliv, discount = v_desc,
         coupon_id = case when v_desc > 0 or v_cup.id is not null then v_cup.id end,
         total = v_sub + v_deliv - v_desc
   where id = v_order;

  if v_status = 'enviado' then
    perform public.notify(v_mamita.id, '¡Nuevo pedido!', v_me.full_name || ' pidió (' || v_code || '), pago en efectivo.', v_order);
  end if;

  return v_order;
end $$;

-- Pedido de varios platos de VARIAS mamitas en un solo paso: crea un pedido por mamita
-- (mismo grupo y un solo pago). Si uno falla (stock, cierre…), no se crea ninguno.
create or replace function public.place_orders(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_groups jsonb := coalesce(p->'groups', '[]'::jsonb);
  v_n      int   := jsonb_array_length(coalesce(p->'groups', '[]'::jsonb));
  v_gid    uuid;
  v_g      jsonb;
  v_i      int := 0;
  v_ids    jsonb := '[]'::jsonb;
  v_id     uuid;
begin
  if v_n = 0 then raise exception 'CARRITO_VACIO'; end if;
  if v_n > 5 then raise exception 'DEMASIADAS_MAMITAS'; end if;
  if (select count(distinct g->>'mamita_id') from jsonb_array_elements(v_groups) g) <> v_n then raise exception 'MAMITA_REPETIDA'; end if;
  if v_n > 1 and p->>'mode' = 'en_casa' then raise exception 'EN_CASA_UNA_MAMITA'; end if;
  if v_n > 1 and p->>'payment_method' in ('yape_manual','plin_manual') then raise exception 'YAPE_MANUAL_UNA_MAMITA'; end if;

  v_gid := case when v_n > 1 then gen_random_uuid() end;
  perform set_config('mamays.grupo', coalesce(v_gid::text, ''), true);
  for v_g in select * from jsonb_array_elements(v_groups) loop
    v_id := public.place_order((p - 'groups' - 'coupon')
              || jsonb_build_object('mamita_id', v_g->'mamita_id', 'items', v_g->'items')
              || case when v_i = 0 and nullif(p->>'coupon','') is not null then jsonb_build_object('coupon', p->'coupon') else '{}'::jsonb end);
    v_ids := v_ids || to_jsonb(v_id::text);
    v_i := v_i + 1;
  end loop;
  perform set_config('mamays.grupo', '', true);
  return v_ids;
end $$;

-- El comensal adjunta la constancia de Yape dentro de los 15 minutos
create or replace function public.submit_voucher(p_order uuid, p_voucher text)
returns void language plpgsql security definer set search_path = public as $$
declare v public.orders%rowtype;
begin
  select * into v from public.orders where id = p_order for update;
  if not found or v.comensal_id <> auth.uid() then raise exception 'PEDIDO_NO_EXISTE'; end if;
  if v.status <> 'reservado' or v.payment_method not in ('yape_manual','plin_manual') then raise exception 'ESTADO_INVALIDO'; end if;
  if not public.pedidos_abiertos() then raise exception 'PEDIDOS_CERRADOS'; end if;

  if v.reserved_until < now() then
    update public.orders set status = 'expirado',
      history = history || jsonb_build_array(jsonb_build_object('status','expirado','at',now()))
     where id = p_order;
    raise exception 'RESERVA_VENCIDA';
  end if;
  if length(coalesce(p_voucher,'')) < 5 then raise exception 'FALTA_CONSTANCIA'; end if;

  update public.orders
     set voucher_url = p_voucher, status = 'enviado', reserved_until = null,
         history = history || jsonb_build_array(jsonb_build_object('status','enviado','at',now()))
   where id = p_order;

  perform public.notify(v.mamita_id, '¡Nuevo pedido!',
    v.comensal_name || ' pagó con ' || case when v.payment_method = 'plin_manual' then 'Plin' else 'Yape' end || ' S/ ' || to_char(v.total,'FM9990.00') || ' (' || v.code || '). Revisa la constancia.', p_order);
end $$;

-- Cambios de estado: la mamita avanza/rechaza; el comensal puede cancelar antes de que lo acepten
create or replace function public.set_order_status(p_order uuid, p_status text, p_reason text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  v  public.orders%rowtype;
  ok boolean := false;
  v_msg text;
begin
  select * into v from public.orders where id = p_order for update;
  if not found then raise exception 'PEDIDO_NO_EXISTE'; end if;

  if v.mamita_id = auth.uid() then
    ok := (v.status = 'enviado'    and p_status in ('aceptado','rechazado'))
       or (v.status = 'aceptado'   and p_status in ('preparando','rechazado'))
       or (v.status = 'preparando' and (p_status = 'listo' or (v.mode = 'delivery' and p_status = 'en_camino')))
       or (v.status = 'listo' and v.mode = 'delivery' and p_status = 'en_camino')
       or (v.status = 'listo' and v.mode <> 'delivery' and p_status = 'entregado')
       or (v.status = 'en_camino' and p_status = 'entregado');
  elsif v.comensal_id = auth.uid() then
    ok := v.status in ('reservado','enviado') and p_status = 'cancelado';
  end if;

  if not ok then raise exception 'TRANSICION_NO_PERMITIDA'; end if;

  update public.orders
     set status = p_status,
         history = history || jsonb_build_array(jsonb_build_object('status',p_status,'at',now(),'reason',coalesce(p_reason,''))),
         pickup_address = case
           when p_status = 'aceptado' and v.mode in ('recojo','en_casa')
             then (select address from public.profiles where id = v.mamita_id)
           else pickup_address end,
         -- punto exacto de la cocina si la mamita lo marcó; si no, su zona aproximada
         pickup_lat = case
           when p_status = 'aceptado' and v.mode in ('recojo','en_casa')
             then (select coalesce(home_lat, lat) from public.profiles where id = v.mamita_id)
           else pickup_lat end,
         pickup_lng = case
           when p_status = 'aceptado' and v.mode in ('recojo','en_casa')
             then (select coalesce(home_lng, lng) from public.profiles where id = v.mamita_id)
           else pickup_lng end
   where id = p_order;

  v_msg := case p_status
    when 'aceptado'   then '¡La mamita aceptó tu pedido! Ya verificó tu pago.'
    when 'preparando' then 'Tu almuerzo se está preparando con mucho cariño.'
    when 'listo'      then case when v.mode = 'en_casa' then '¡Tu mesa está lista! La mamita te espera.'
                                when v.mode = 'delivery' then 'Tu pedido está listo y en un ratito sale hacia tu dirección 🛵'
                                else 'Tu pedido está listo para recojo.' end
    when 'en_camino'  then 'Tu almuerzo de ' || v.mamita_name || ' ya salió. Llegará entre 12:30 y 1:30 p. m.'
    when 'entregado'  then '¡Buen provecho! Cuéntanos qué tal estuvo.'
    when 'rechazado'  then 'La mamita no pudo aceptar tu pedido. ' || coalesce(p_reason,'')
    else null end;

  -- “Ya salió”: se avisa UNA sola vez por pedido y queda guardado en el pedido (se ve en Mis pedidos)
  if p_status = 'en_camino' then
    if v.aviso_salida_at is not null then v_msg := null; end if;
    update public.orders set aviso_salida_at = coalesce(aviso_salida_at, now()) where id = p_order;
  end if;
  -- Pedido cancelado o rechazado: el cupón vuelve a estar disponible
  if p_status in ('cancelado','rechazado') and v.coupon_id is not null then
    update public.redemptions set status = 'activo', order_id = null, used_at = null where id = v.coupon_id and status = 'usado';
  end if;
  -- Entregado: monedas para el comensal y la mamita
  if p_status = 'entregado' then
    -- comisión de MAMAYS: un monto fijo por plato (S/ 3 por defecto), nunca más que el subtotal
    update public.orders set comision = least(subtotal, round(public.comision_plato() * (select coalesce(sum(qty), 0) from public.order_items where order_id = p_order), 2)) where id = p_order;
    perform public.abonar_monedas_pedido(p_order);
  end if;

  if p_status = 'cancelado' then
    if v.status = 'enviado' then
      perform public.notify(v.mamita_id, 'Pedido cancelado', v.comensal_name || ' canceló el pedido ' || v.code || '.', p_order);
    end if;
  elsif v_msg is not null then
    perform public.notify(v.comensal_id,
      case p_status
        when 'aceptado'   then '✅ ¡Pedido aceptado! · '
        when 'preparando' then '🍲 ¡Tu almuerzo se está cocinando! · '
        when 'listo'      then case when v.mode = 'en_casa' then '🍽️ ¡Tu mesa está lista! · ' else '🔔 ¡Tu pedido está listo! · ' end
        when 'en_camino'  then '🛵 ¡Tu pedido ya salió! · '
        when 'entregado'  then '🎉 ¡Pedido entregado! · '
        when 'rechazado'  then '😔 Pedido no aceptado · '
        else '' end || v.code,
      v_msg, p_order, 'estado_' || p_status);
  end if;
end $$;

-- Aviso de LLEGADA: la mamita (o su repartidor) avisa que el pedido llegó a la dirección del comensal.
-- Solo es posible después de la salida (estado “en camino”) y una sola vez por pedido.
create or replace function public.avisar_llegada(p_order uuid)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare v public.orders%rowtype;
begin
  select * into v from public.orders where id = p_order for update;
  if not found or v.mamita_id is distinct from auth.uid() then raise exception 'PEDIDO_NO_EXISTE'; end if;
  if v.mode <> 'delivery' or v.status <> 'en_camino' or v.aviso_salida_at is null then raise exception 'AUN_NO_SALE'; end if;
  if v.llegada_at is not null then raise exception 'YA_AVISADO'; end if;
  update public.orders set llegada_at = now() where id = p_order;
  perform public.notify(v.comensal_id, '📍 ¡Tu pedido llegó! · ' || v.code,
    'El almuerzo de ' || v.mamita_name || ' ya está en tu dirección' || case when v.delivery_address <> '' then ' (' || v.delivery_address || ')' else '' end || '. ¡Sal a recibirlo! 🍲',
    p_order, 'llegada');
  insert into public.interactions(user_id, tipo, ref_id, detalle) values (auth.uid(), 'pedido_llegada', p_order::text, jsonb_build_object('codigo', v.code));
  return now();
end $$;
revoke all on function public.avisar_llegada(uuid) from public, anon;

-- Tiempo real (Supabase Realtime): los avisos y los cambios de los pedidos llegan AL INSTANTE a la app
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
      execute 'alter publication supabase_realtime add table public.notifications';
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders') then
      execute 'alter publication supabase_realtime add table public.orders';
    end if;
  end if;
end $$;
grant execute on function public.avisar_llegada(uuid) to authenticated;

-- ===== Pagos en línea: SOLO las llama la Edge Function "pagar" con la service_role key =====
-- Guarda el intento de pago y alarga la reserva mientras el comensal completa la verificación
create or replace function public.register_payment_attempt(p_order uuid, p_payment_id text, p_detail text)
returns void language sql security definer set search_path = public as $$
  -- se aplica a todo el grupo (pedido de varias mamitas pagado de una vez)
  update public.orders
     set payment_id = coalesce(p_payment_id, ''), payment_detail = coalesce(p_detail, ''),
         reserved_until = greatest(coalesce(reserved_until, now()), now() + interval '10 minutes')
   where status = 'reservado'
     and (id = p_order or group_id = (select group_id from public.orders where id = p_order));
$$;

-- Pago aprobado por Mercado Pago → el pedido llega a la mamita (idempotente)
create or replace function public.confirm_online_payment(p_order uuid, p_payment_id text, p_detail text)
returns void language plpgsql security definer set search_path = public as $$
declare v_g uuid; v_id uuid;
begin
  select group_id into v_g from public.orders where id = p_order;
  if not found then raise exception 'PEDIDO_NO_EXISTE'; end if;
  -- un solo cobro confirma todos los pedidos del grupo
  for v_id in select id from public.orders where id = p_order or (v_g is not null and group_id = v_g) order by created_at loop
    perform public.confirm_online_payment_one(v_id, p_payment_id, p_detail);
  end loop;
end $$;

create or replace function public.confirm_online_payment_one(p_order uuid, p_payment_id text, p_detail text)
returns void language plpgsql security definer set search_path = public as $$
declare v public.orders%rowtype;
begin
  select * into v from public.orders where id = p_order for update;
  if not found then raise exception 'PEDIDO_NO_EXISTE'; end if;
  if v.paid_at is not null then return; end if;                       -- ya confirmado
  if v.payment_method not in ('yape','tarjeta') then raise exception 'ESTADO_INVALIDO'; end if;
  -- si el cobro se aprobó justo al vencer la reserva, igual se respeta: el dinero ya se cobró
  if v.status not in ('reservado','expirado') then raise exception 'ESTADO_INVALIDO'; end if;

  update public.orders
     set status = 'enviado', paid_at = now(), reserved_until = null,
         payment_id = p_payment_id, payment_detail = coalesce(p_detail, 'accredited'),
         history = history || jsonb_build_array(jsonb_build_object('status','enviado','at',now()))
   where id = p_order;

  perform public.notify(v.mamita_id, '¡Nuevo pedido pagado!',
    v.comensal_name || ' pagó S/ ' || to_char(v.total,'FM9990.00') || ' con ' ||
    case when v.payment_method = 'yape' then 'Yape' else 'tarjeta' end || ' (' || v.code || ').', p_order);
end $$;

revoke all on function public.register_payment_attempt(uuid,text,text) from public, anon, authenticated;
revoke all on function public.confirm_online_payment_one(uuid,text,text) from public, anon, authenticated;
revoke all on function public.confirm_online_payment(uuid,text,text)   from public, anon, authenticated;
grant execute on function public.register_payment_attempt(uuid,text,text) to service_role;
grant execute on function public.confirm_online_payment(uuid,text,text)   to service_role;

drop function if exists public.rate_order(uuid,int,text);

-- Calificación tras la entrega: la mamita (obligatorio) y cada plato del pedido
create or replace function public.submit_reviews(p_order uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v    public.orders%rowtype;
  v_r  int := (p->'mamita'->>'rating')::int;
  d    jsonb;
  v_dr int;
begin
  select * into v from public.orders where id = p_order for update;
  if not found or v.comensal_id <> auth.uid() then raise exception 'PEDIDO_NO_EXISTE'; end if;
  if v.status <> 'entregado' then raise exception 'AUN_NO_ENTREGADO'; end if;
  if v.rating is not null then raise exception 'YA_VALORADO'; end if;
  if v_r is null or v_r not between 1 and 5 then raise exception 'VALORACION_INVALIDA'; end if;

  insert into public.reviews(kind, mamita_id, order_id, author_id, author_name, rating, body, verified)
  values ('mamita', v.mamita_id, v.id, v.comensal_id, v.comensal_name, v_r, left(coalesce(p->'mamita'->>'body',''), 500), true);

  for d in select * from jsonb_array_elements(coalesce(p->'dishes', '[]'::jsonb)) loop
    v_dr := (d->>'rating')::int;
    if v_dr is null or v_dr not between 1 and 5 then raise exception 'VALORACION_INVALIDA'; end if;
    if not exists (select 1 from public.order_items i where i.order_id = v.id and i.dish_id = (d->>'dish_id')::uuid) then
      raise exception 'PLATO_NO_ESTA_EN_EL_PEDIDO';
    end if;
    insert into public.reviews(kind, dish_id, mamita_id, order_id, author_id, author_name, rating, body, verified)
    values ('dish', (d->>'dish_id')::uuid, v.mamita_id, v.id, v.comensal_id, v.comensal_name, v_dr, left(coalesce(d->>'body',''), 500), true);
  end loop;

  update public.orders set rating = v_r, review = left(coalesce(p->'mamita'->>'body',''), 400) where id = p_order;
  perform public.notify(v.mamita_id, 'Nueva calificación ★' || v_r, v.comensal_name || ' calificó su pedido ' || v.code || '.', p_order);
  -- monedas: +5 por calificar; la mamita +10 si recibió 5 estrellas
  insert into public.points_ledger(user_id, delta, reason, detail, order_id)
  values (v.comensal_id, 5, 'resena', 'Calificaste el pedido ' || v.code, v.id) on conflict do nothing;
  if v_r = 5 then
    insert into public.points_ledger(user_id, delta, reason, detail, order_id)
    values (v.mamita_id, 10, 'cinco_estrellas', '★5 en el pedido ' || v.code, v.id) on conflict do nothing;
  end if;
end $$;

-- Comentario libre en un plato (máx. 10 por día por persona)
create or replace function public.add_comment(p_dish uuid, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_me public.profiles%rowtype; v_dish public.dishes%rowtype; v_id uuid;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if v_me.role is distinct from 'comensal' then raise exception 'SOLO_COMENSALES'; end if;
  select * into v_dish from public.dishes where id = p_dish;
  if not found then raise exception 'PLATO_NO_EXISTE'; end if;
  if length(trim(coalesce(p_body,''))) < 2 then raise exception 'COMENTARIO_VACIO'; end if;
  if (select count(*) from public.reviews where author_id = v_me.id and kind = 'comment' and created_at > now() - interval '1 day') >= 10 then
    raise exception 'DEMASIADOS_COMENTARIOS';
  end if;
  insert into public.reviews(kind, dish_id, mamita_id, author_id, author_name, body, verified)
  values ('comment', v_dish.id, v_dish.mamita_id, v_me.id, v_me.full_name, left(trim(p_body), 500),
          exists (select 1 from public.orders o join public.order_items i on i.order_id = o.id
                   where o.comensal_id = v_me.id and o.status = 'entregado' and i.dish_id = v_dish.id))
  returning id into v_id;
  perform public.notify(v_dish.mamita_id, 'Nuevo comentario en ' || v_dish.name, v_me.full_name || ': ' || left(trim(p_body), 80), null);
  return v_id;
end $$;

-- La mamita responde una reseña o comentario sobre ella o sus platos
create or replace function public.reply_review(p_review uuid, p_reply text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.reviews%rowtype;
begin
  select * into r from public.reviews where id = p_review for update;
  if not found or r.mamita_id <> auth.uid() then raise exception 'RESENA_NO_EXISTE'; end if;
  update public.reviews set reply = left(trim(coalesce(p_reply,'')), 500), replied_at = now() where id = p_review;
  if length(trim(coalesce(p_reply,''))) > 0 then
    perform public.notify(r.author_id, 'La mamita respondió tu comentario', left(trim(p_reply), 120), r.order_id);
  end if;
end $$;

revoke all on function public.place_order(jsonb)                  from public, anon;
revoke all on function public.submit_voucher(uuid,text)           from public, anon;
revoke all on function public.set_order_status(uuid,text,text)    from public, anon;
revoke all on function public.submit_reviews(uuid,jsonb)          from public, anon;
revoke all on function public.add_comment(uuid,text)              from public, anon;
revoke all on function public.reply_review(uuid,text)             from public, anon;
revoke all on function public.expire_reservations()               from public, anon;
-- =====================================================================
-- CALIFICACIÓN DE COMENSALES EN TENEDORES (la mamita califica al comensal tras entregar)
-- =====================================================================
create table if not exists public.comensal_ratings (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null unique references public.orders(id) on delete cascade,
  mamita_id   uuid not null references public.profiles(id) on delete cascade,
  comensal_id uuid not null references public.profiles(id) on delete cascade,
  rating      int  not null check (rating between 1 and 5),
  body        text not null default '' check (length(body) <= 300),
  created_at  timestamptz not null default now()
);
create index if not exists comensal_ratings_idx on public.comensal_ratings(comensal_id);
alter table public.comensal_ratings enable row level security;
drop policy if exists "tenedores: el comensal y su mamita" on public.comensal_ratings;
create policy "tenedores: el comensal y su mamita" on public.comensal_ratings for select
  using (comensal_id = auth.uid() or mamita_id = auth.uid());

create or replace function public.calificar_comensal(p_order uuid, p_rating int, p_body text default '')
returns void language plpgsql security definer set search_path = public as $$
declare v public.orders%rowtype;
begin
  select * into v from public.orders where id = p_order;
  if not found or v.mamita_id <> auth.uid() then raise exception 'PEDIDO_NO_EXISTE'; end if;
  if v.status <> 'entregado' then raise exception 'AUN_NO_ENTREGADO'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'VALORACION_INVALIDA'; end if;
  if exists (select 1 from public.comensal_ratings where order_id = p_order) then raise exception 'YA_VALORADO'; end if;
  insert into public.comensal_ratings(order_id, mamita_id, comensal_id, rating, body)
  values (p_order, v.mamita_id, v.comensal_id, p_rating, left(coalesce(p_body, ''), 300));
  perform public.notify(v.comensal_id, '🍴 Te calificaron con ' || p_rating || ' tenedores',
    v.mamita_name || ' calificó tu pedido ' || v.code || '.', p_order);
end $$;

-- Reputación de comensales (promedio de tenedores): solo para el propio comensal o mamitas
create or replace function public.reputacion_comensales(p_ids uuid[])
returns table(comensal_id uuid, promedio numeric, total int)
language sql stable security definer set search_path = public as $$
  select r.comensal_id, round(avg(r.rating)::numeric, 1), count(*)::int
    from public.comensal_ratings r
   where r.comensal_id = any(p_ids)
     and (exists (select 1 from public.profiles me where me.id = auth.uid() and me.role in ('mamita','admin'))
          or r.comensal_id = auth.uid())
   group by r.comensal_id
$$;

-- =====================================================================
-- REGISTRO DE INTERACCIONES: todo lo que pasa entre comensales y mamitas queda guardado
-- (pedidos, cambios de estado, calificaciones, comentarios, favoritos, platos publicados…)
-- =====================================================================
create table if not exists public.interactions (
  id         bigint generated always as identity primary key,
  user_id    uuid references public.profiles(id) on delete set null,
  tipo       text not null check (length(tipo) between 3 and 40),
  ref_id     text,
  detalle    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists interactions_user_idx on public.interactions(user_id, created_at desc);
create index if not exists interactions_tipo_idx on public.interactions(tipo, created_at desc);
alter table public.interactions enable row level security;
drop policy if exists "interacciones: veo las mías" on public.interactions;
create policy "interacciones: veo las mías" on public.interactions for select using (user_id = auth.uid() or public.es_admin());

-- Eventos de la app (ver plato, agregar al carrito, buscar, ver mapa…). Solo tipos conocidos y con límite.
create or replace function public.registrar_interaccion(p_tipo text, p_ref text default null, p_detalle jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  if p_tipo not in ('ver_plato','agregar_carrito','quitar_carrito','buscar','ver_mapa','ver_mamita','ver_ruta','ver_3d','abrir_app','ver_bienvenida','terminar_guia') then
    raise exception 'TIPO_INVALIDO';
  end if;
  if (select count(*) from public.interactions where user_id = auth.uid() and created_at > now() - interval '1 minute') >= 60 then return; end if;
  insert into public.interactions(user_id, tipo, ref_id, detalle)
  values (auth.uid(), p_tipo, left(p_ref, 80), case when pg_column_size(p_detalle) > 2000 then '{}'::jsonb else coalesce(p_detalle, '{}'::jsonb) end);
end $$;

-- Disparadores: lo importante se guarda siempre desde el servidor (no depende de la app)
create or replace function public.log_interaccion()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'orders' then
    if tg_op = 'INSERT' then
      insert into public.interactions(user_id, tipo, ref_id, detalle) values (new.comensal_id, 'pedido_creado', new.id::text,
        jsonb_build_object('codigo', new.code, 'mamita', new.mamita_id, 'modalidad', new.mode, 'pago', new.payment_method, 'grupo', new.group_id));
    elsif new.status is distinct from old.status then
      insert into public.interactions(user_id, tipo, ref_id, detalle) values (auth.uid(), 'pedido_' || new.status, new.id::text,
        jsonb_build_object('codigo', new.code, 'antes', old.status, 'total', new.total));
    end if;
  elsif tg_table_name = 'reviews' then
    insert into public.interactions(user_id, tipo, ref_id, detalle) values (new.author_id,
      case new.kind when 'comment' then 'comentario' else 'calificacion_' || new.kind end, coalesce(new.dish_id, new.mamita_id)::text,
      jsonb_build_object('valor', new.rating, 'pedido', new.order_id));
  elsif tg_table_name = 'comensal_ratings' then
    insert into public.interactions(user_id, tipo, ref_id, detalle) values (new.mamita_id, 'calificacion_comensal', new.comensal_id::text,
      jsonb_build_object('tenedores', new.rating, 'pedido', new.order_id));
  elsif tg_table_name = 'favorites' then
    if tg_op = 'INSERT' then insert into public.interactions(user_id, tipo, ref_id) values (new.user_id, 'favorito_agregado', new.dish_id::text);
    else insert into public.interactions(user_id, tipo, ref_id) values (old.user_id, 'favorito_quitado', old.dish_id::text); end if;
  elsif tg_table_name = 'dishes' then
    if tg_op = 'INSERT' then insert into public.interactions(user_id, tipo, ref_id, detalle) values (new.mamita_id, 'plato_publicado', new.id::text, jsonb_build_object('nombre', new.name, 'precio', new.price));
    elsif new.paused is distinct from old.paused then insert into public.interactions(user_id, tipo, ref_id) values (new.mamita_id, case when new.paused then 'plato_pausado' else 'plato_activado' end, new.id::text);
    end if;
  elsif tg_table_name = 'redemptions' then
    insert into public.interactions(user_id, tipo, ref_id, detalle) values (new.user_id, 'canje', new.reward_id, jsonb_build_object('codigo', new.code));
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists trg_log_orders on public.orders;
create trigger trg_log_orders after insert or update of status on public.orders for each row execute function public.log_interaccion();
drop trigger if exists trg_log_reviews on public.reviews;
create trigger trg_log_reviews after insert on public.reviews for each row execute function public.log_interaccion();
drop trigger if exists trg_log_crat on public.comensal_ratings;
create trigger trg_log_crat after insert on public.comensal_ratings for each row execute function public.log_interaccion();
drop trigger if exists trg_log_favs on public.favorites;
create trigger trg_log_favs after insert or delete on public.favorites for each row execute function public.log_interaccion();
drop trigger if exists trg_log_dishes on public.dishes;
create trigger trg_log_dishes after insert or update of paused on public.dishes for each row execute function public.log_interaccion();
drop trigger if exists trg_log_redemptions on public.redemptions;
create trigger trg_log_redemptions after insert on public.redemptions for each row execute function public.log_interaccion();

-- Yape: además del código de aprobación, el comensal puede pagar subiendo la constancia.
-- Cambia el pedido (o todo el grupo) a “Yape con constancia” mientras sigue reservado.
create or replace function public.usar_constancia(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v public.orders%rowtype;
begin
  select * into v from public.orders where id = p_order for update;
  if not found or v.comensal_id <> auth.uid() then raise exception 'PEDIDO_NO_EXISTE'; end if;
  if v.status <> 'reservado' or v.payment_method not in ('yape','yape_manual') then raise exception 'ESTADO_INVALIDO'; end if;
  update public.orders set payment_method = 'yape_manual'
   where status = 'reservado' and comensal_id = v.comensal_id and (id = p_order or (v.group_id is not null and group_id = v.group_id));
end $$;

-- =====================================================================
-- MONEDAS MAMAYS: abonos, niveles, canjes y ranking del mes
-- =====================================================================
-- Nivel según pedidos entregados (comensal) o ventas entregadas (mamita): multiplica lo que ganas
create or replace function public.nivel_de(p_role text, p_count int)
returns jsonb language sql immutable as $$
  select case when p_role = 'mamita' then
    case when p_count >= 30 then jsonb_build_object('nombre','Mamita de oro','mult',1.5,'siguiente',null,'meta',null)
         when p_count >= 10 then jsonb_build_object('nombre','Mamita estrella','mult',1.25,'siguiente','Mamita de oro','meta',30)
         else jsonb_build_object('nombre','Mamita','mult',1,'siguiente','Mamita estrella','meta',10) end
  else
    case when p_count >= 15 then jsonb_build_object('nombre','Caserito de oro','mult',1.5,'siguiente',null,'meta',null)
         when p_count >= 5  then jsonb_build_object('nombre','Caserito frecuente','mult',1.25,'siguiente','Caserito de oro','meta',15)
         else jsonb_build_object('nombre','Caserito','mult',1,'siguiente','Caserito frecuente','meta',5) end
  end
$$;

-- Al entregar un pedido: comensal gana 1 moneda por sol pagado; la mamita, 1 por sol vendido (× su nivel)
create or replace function public.abonar_monedas_pedido(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v public.orders%rowtype; c int; m numeric; pts int;
begin
  select * into v from public.orders where id = p_order and status = 'entregado';
  if not found then return; end if;

  select count(*) into c from public.orders where comensal_id = v.comensal_id and status = 'entregado' and id <> v.id;
  m := (public.nivel_de('comensal', c)->>'mult')::numeric;
  pts := greatest(1, floor(v.total * m))::int;
  insert into public.points_ledger(user_id, delta, reason, detail, order_id)
  values (v.comensal_id, pts, 'compra', 'Pedido ' || v.code, v.id) on conflict do nothing;
  if found then
    perform public.notify(v.comensal_id, '🪙 +' || pts || ' monedas Mamays', 'Ganaste ' || pts || ' monedas por tu pedido ' || v.code || '. ¡Canjéalas por premios!', v.id);
  end if;
  if c = 0 then
    insert into public.points_ledger(user_id, delta, reason, detail, order_id)
    values (v.comensal_id, 20, 'primera_compra', 'Bono de primera compra', v.id) on conflict do nothing;
  end if;

  select count(*) into c from public.orders where mamita_id = v.mamita_id and status = 'entregado' and id <> v.id;
  m := (public.nivel_de('mamita', c)->>'mult')::numeric;
  pts := greatest(1, floor(v.subtotal * m))::int;
  insert into public.points_ledger(user_id, delta, reason, detail, order_id)
  values (v.mamita_id, pts, 'venta', 'Venta ' || v.code, v.id) on conflict do nothing;
  if found then
    perform public.notify(v.mamita_id, '🪙 +' || pts || ' monedas Mamays', 'Ganaste ' || pts || ' monedas por tu venta ' || v.code || '.', v.id);
  end if;
end $$;
revoke all on function public.abonar_monedas_pedido(uuid) from public, anon, authenticated;

-- Mi saldo, mi nivel y lo ganado este mes
create or replace function public.mis_monedas()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_me public.profiles%rowtype; c int; v_mes timestamptz;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if not found then raise exception 'NO_AUTENTICADO'; end if;
  select count(*) into c from public.orders
   where status = 'entregado' and (case when v_me.role = 'mamita' then mamita_id else comensal_id end) = v_me.id;
  v_mes := date_trunc('month', public.ahora() at time zone 'America/Lima') at time zone 'America/Lima';
  return jsonb_build_object(
    'saldo', coalesce((select sum(delta) from public.points_ledger where user_id = v_me.id), 0),
    'ganadas_mes', coalesce((select sum(delta) from public.points_ledger where user_id = v_me.id and delta > 0 and created_at >= v_mes), 0),
    'pedidos', c,
    'nivel', public.nivel_de(v_me.role, c));
end $$;

-- Canjear un premio con monedas
create or replace function public.canjear_premio(p_reward text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_me public.profiles%rowtype; r public.rewards%rowtype; v_saldo int; v_code text; v_row public.redemptions%rowtype;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if not found then raise exception 'NO_AUTENTICADO'; end if;
  select * into r from public.rewards where id = p_reward and active;
  if not found or r.role <> v_me.role then raise exception 'PREMIO_NO_EXISTE'; end if;
  perform pg_advisory_xact_lock(hashtext('monedas:' || v_me.id::text));   -- evita canjes dobles simultáneos
  select coalesce(sum(delta), 0) into v_saldo from public.points_ledger where user_id = v_me.id;
  if v_saldo < r.cost then raise exception 'SALDO_INSUFICIENTE'; end if;
  loop
    v_code := 'MMY-' || upper(substr(md5(random()::text), 1, 6));
    exit when not exists (select 1 from public.redemptions where code = v_code);
  end loop;
  insert into public.redemptions(user_id, reward_id, reward_name, kind, value, cost, code, status)
  values (v_me.id, r.id, r.name, r.kind, r.value, r.cost, v_code, case when r.kind = 'obsequio' then 'pendiente_entrega' else 'activo' end)
  returning * into v_row;
  insert into public.points_ledger(user_id, delta, reason, detail) values (v_me.id, -r.cost, 'canje', 'Canje: ' || r.name);
  perform public.notify(v_me.id, '🎁 Canjeaste: ' || r.name, case when r.kind = 'obsequio'
    then 'Código ' || v_code || '. Te contactaremos para coordinar la entrega.'
    else 'Código ' || v_code || '. Ya puedes usarlo en tu carrito.' end, null);
  return to_jsonb(v_row);
end $$;

-- Ranking del mes: comensales con más compras / mamitas con más ventas (nombre + inicial del apellido)
create or replace function public.ranking_mes(p_role text)
returns table(pos int, nombre text, pedidos int, monedas int, es_yo boolean)
language sql stable security definer set search_path = public as $$
  with mes as (select date_trunc('month', public.ahora() at time zone 'America/Lima') at time zone 'America/Lima' as ini),
  base as (
    select pr.id, pr.full_name,
           count(o.id)::int as pedidos,
           coalesce(sum(case when p_role = 'mamita' then o.subtotal else o.total end), 0) as monto
      from public.orders o
      join public.profiles pr on pr.id = case when p_role = 'mamita' then o.mamita_id else o.comensal_id end
     where o.status = 'entregado' and o.created_at >= (select ini from mes)
     group by pr.id, pr.full_name
  ),
  rk as (
    select row_number() over (order by pedidos desc, monto desc, full_name)::int as pos, *
      from base
  )
  select rk.pos,
         split_part(trim(full_name), ' ', 1) || coalesce(' ' || nullif(left(split_part(trim(full_name), ' ', 2), 1), '') || '.', ''),
         rk.pedidos,
         coalesce((select sum(delta) from public.points_ledger l, mes
                    where l.user_id = rk.id and l.delta > 0 and l.reason in ('compra','venta') and l.created_at >= mes.ini), 0)::int,
         rk.id = auth.uid()
    from rk
   where rk.pos <= 10 or rk.id = auth.uid()
   order by rk.pos
$$;

-- Premio mensual: top 3 del mes anterior (+100, +60, +30). Programar con pg_cron el día 1 (ver README).
create or replace function public.premiar_ranking_mes(p_mes date)
returns int language plpgsql security definer set search_path = public as $$
declare v_role text; r record; n int := 0; v_ini timestamptz; v_fin timestamptz;
begin
  v_ini := date_trunc('month', p_mes)::timestamp at time zone 'America/Lima';
  v_fin := (date_trunc('month', p_mes) + interval '1 month')::timestamp at time zone 'America/Lima';
  foreach v_role in array array['comensal','mamita'] loop
    for r in
      select u.id, row_number() over (order by count(*) desc, sum(case when v_role = 'mamita' then o.subtotal else o.total end) desc) as pos
        from public.orders o join public.profiles u on u.id = case when v_role = 'mamita' then o.mamita_id else o.comensal_id end
       where o.status = 'entregado' and o.created_at >= v_ini and o.created_at < v_fin
       group by u.id order by pos limit 3
    loop
      insert into public.points_ledger(user_id, delta, reason, detail)
      values (r.id, (array[100,60,30])[r.pos], 'ranking', 'Ranking ' || to_char(p_mes, 'YYYY-MM') || ' · puesto ' || r.pos)
      on conflict do nothing;
      if found then
        n := n + 1;
        perform public.notify(r.id, '🏆 ¡Puesto ' || r.pos || ' del mes!', 'Ganaste ' || (array[100,60,30])[r.pos] || ' monedas Mamays por el ranking de ' || to_char(p_mes, 'MM/YYYY') || '.', null);
      end if;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function public.premiar_ranking_mes(date) from public, anon, authenticated;
grant execute on function public.premiar_ranking_mes(date) to service_role;

-- =====================================================================
-- ADMINISTRADOR: comisión de la app y datos para el panel de ventas
-- =====================================================================
create table if not exists public.app_config (
  id           int primary key default 1 check (id = 1),
  comision_pct numeric(5,2) not null default 2 check (comision_pct >= 2 and comision_pct <= 30)
);
insert into public.app_config(id) values (1) on conflict (id) do nothing;
-- v3.0: comisión FIJA por plato (S/ 3: el comensal paga S/ 15 y S/ 12 son de la mamá) y contacto del equipo
alter table public.app_config add column if not exists comision_plato numeric(6,2) not null default 3;
alter table public.app_config add column if not exists contacto_whatsapp text not null default '';
alter table public.app_config add column if not exists contacto_horario  text not null default '';
alter table public.app_config add column if not exists contacto_nombre   text not null default '';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'app_config_comision_plato') then
    alter table public.app_config add constraint app_config_comision_plato check (comision_plato >= 0 and comision_plato <= 20);
  end if;
end $$;
alter table public.app_config enable row level security;
drop policy if exists "config: todos la leen" on public.app_config;
create policy "config: todos la leen" on public.app_config for select using (true);

-- Cierre de pedidos configurable por el administrador:
--   automatico = se cierra solo todos los días a la hora_cierre (hora de Perú)
--   abierto    = restricción desactivada (se puede pedir a cualquier hora)
--   cerrado    = cerrado ahora mismo, sin importar la hora
alter table public.app_config add column if not exists cierre_modo text not null default 'automatico';
alter table public.app_config add column if not exists hora_cierre time not null default '10:00';
alter table public.app_config add column if not exists zona_horaria text not null default 'America/Lima';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'app_config_cierre_modo') then
    alter table public.app_config add constraint app_config_cierre_modo check (cierre_modo in ('automatico','abierto','cerrado'));
  end if;
end $$;

create or replace function public.pedidos_abiertos()
returns boolean language sql stable security definer set search_path = public as $$
  select case c.cierre_modo
           when 'abierto' then true
           when 'cerrado' then false
           else (public.ahora() at time zone c.zona_horaria)::time < c.hora_cierre
         end
    from public.app_config c where c.id = 1
$$;

-- Para la app: hora oficial del servidor y si se puede pedir (el celular solo muestra; decide el servidor)
create or replace function public.estado_pedidos()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'ahora', public.ahora(),
    'hora_peru', to_char(public.ahora() at time zone c.zona_horaria, 'HH24:MI:SS'),
    'abierto', public.pedidos_abiertos(),
    'modo', c.cierre_modo,
    'hora_cierre', to_char(c.hora_cierre, 'HH24:MI'),
    'zona', c.zona_horaria)
  from public.app_config c where c.id = 1
$$;

-- El administrador habilita, deshabilita o deja en automático el cierre (y puede cambiar la hora)
create or replace function public.admin_set_cierre(p_modo text, p_hora text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  if p_modo not in ('automatico','abierto','cerrado') then raise exception 'MODO_INVALIDO'; end if;
  if p_hora is not null and p_hora !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'HORA_INVALIDA'; end if;
  update public.app_config set cierre_modo = p_modo, hora_cierre = coalesce(p_hora::time, hora_cierre) where id = 1;
  return public.estado_pedidos();
end $$;

create or replace function public.es_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

create or replace function public.comision_pct()
returns numeric language sql stable security definer set search_path = public as $$
  select comision_pct from public.app_config where id = 1
$$;

-- Cambiar la comisión (solo admin; nunca menos de 2 %)
create or replace function public.admin_set_comision(p_pct numeric)
returns numeric language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  if p_pct is null or p_pct < 2 then raise exception 'COMISION_MINIMA'; end if;
  if p_pct > 30 then raise exception 'COMISION_MAXIMA'; end if;
  update public.app_config set comision_pct = round(p_pct, 2) where id = 1;
  return round(p_pct, 2);
end $$;

create or replace function public.comision_plato()
returns numeric language sql stable security definer set search_path = public as $$
  select comision_plato from public.app_config where id = 1
$$;
-- Cambiar la comisión por plato (solo admin; de S/ 0 a S/ 20)
create or replace function public.admin_set_comision_plato(p_monto numeric)
returns numeric language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  if p_monto is null or p_monto < 0 or p_monto > 20 then raise exception 'COMISION_INVALIDA'; end if;
  update public.app_config set comision_plato = round(p_monto, 2) where id = 1;
  return round(p_monto, 2);
end $$;
-- Contacto del equipo que ven las mamás en su guía (lo llena el admin; vacío = no se muestra)
create or replace function public.admin_set_contacto(p_whatsapp text, p_horario text, p_nombre text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  if length(coalesce(p_whatsapp,'')) > 20 or length(coalesce(p_horario,'')) > 80 or length(coalesce(p_nombre,'')) > 60 then raise exception 'CONTACTO_INVALIDO'; end if;
  update public.app_config set contacto_whatsapp = trim(coalesce(p_whatsapp,'')), contacto_horario = trim(coalesce(p_horario,'')), contacto_nombre = trim(coalesce(p_nombre,'')) where id = 1;
end $$;

-- Todos los pedidos del periodo (con platos, categoría y datos del comensal) para el panel. Solo admin.
create or replace function public.admin_datos(p_desde timestamptz, p_hasta timestamptz)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_pct numeric := public.comision_pct(); v_plato numeric := public.comision_plato();
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  return jsonb_build_object(
    'comision_pct', v_pct, 'comision_plato', v_plato,
    'contacto', (select jsonb_build_object('whatsapp', contacto_whatsapp, 'horario', contacto_horario, 'nombre', contacto_nombre) from public.app_config where id = 1),
    'cierre', public.estado_pedidos(),
    'interacciones', coalesce((select jsonb_object_agg(tipo, n) from (select tipo, count(*) n from public.interactions
                                where created_at >= p_desde and created_at < p_hasta group by tipo) t), '{}'::jsonb),
    'usuarios', jsonb_build_object(
      'comensales', (select count(*) from public.profiles where role = 'comensal'),
      'mamitas',    (select count(*) from public.profiles where role = 'mamita'),
      'platos',     (select count(*) from public.dishes where not paused)),
    'pedidos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'code', o.code, 'created_at', o.created_at, 'status', o.status, 'mode', o.mode,
        'payment_method', o.payment_method, 'subtotal', o.subtotal, 'delivery_cost', o.delivery_cost,
        'discount', o.discount, 'total', o.total, 'guests', o.guests, 'rating', o.rating, 'group_id', o.group_id,
        'comision', case when o.status = 'entregado' then coalesce(o.comision, least(o.subtotal, v_plato * (select coalesce(sum(qty),0) from public.order_items where order_id = o.id))) else 0 end,
        'comensal_id', o.comensal_id, 'comensal_name', o.comensal_name, 'mamita_id', o.mamita_id, 'mamita_name', o.mamita_name,
        'comensal_zone', c.zone, 'comensal_allergies', to_jsonb(c.allergies), 'comensal_desde', c.created_at,
        'items', (select coalesce(jsonb_agg(jsonb_build_object('dish_id', i.dish_id, 'dish_name', i.dish_name, 'qty', i.qty,
                    'unit_price', i.unit_price, 'extras_total', i.extras_total, 'category', coalesce(d.category, 'Otros'))), '[]'::jsonb)
                  from public.order_items i left join public.dishes d on d.id = i.dish_id where i.order_id = o.id)
      ) order by o.created_at)
      from public.orders o left join public.profiles c on c.id = o.comensal_id
      where o.created_at >= p_desde and o.created_at < p_hasta), '[]'::jsonb)
  );
end $$;

grant execute on function public.place_order(jsonb)               to authenticated;
grant execute on function public.es_admin()                       to authenticated;
grant execute on function public.comision_pct()                   to anon, authenticated;
grant execute on function public.admin_set_comision(numeric)      to authenticated;
grant execute on function public.comision_plato()                 to anon, authenticated;
grant execute on function public.admin_set_comision_plato(numeric) to authenticated;
grant execute on function public.admin_set_contacto(text,text,text) to authenticated;
grant execute on function public.admin_datos(timestamptz,timestamptz) to authenticated;
grant execute on function public.estado_pedidos()                 to anon, authenticated;
grant execute on function public.admin_set_cierre(text,text)      to authenticated;
grant execute on function public.calificar_comensal(uuid,int,text) to authenticated;
grant execute on function public.reputacion_comensales(uuid[])    to authenticated;
grant execute on function public.registrar_interaccion(text,text,jsonb) to authenticated;
grant execute on function public.usar_constancia(uuid)            to authenticated;
grant execute on function public.place_orders(jsonb)              to authenticated;
grant execute on function public.mis_monedas()                    to authenticated;
grant execute on function public.canjear_premio(text)             to authenticated;
grant execute on function public.ranking_mes(text)                to authenticated;
grant execute on function public.submit_voucher(uuid,text)        to authenticated;
grant execute on function public.set_order_status(uuid,text,text) to authenticated;
grant execute on function public.submit_reviews(uuid,jsonb)       to authenticated;
grant execute on function public.add_comment(uuid,text)           to authenticated;
grant execute on function public.reply_review(uuid,text)          to authenticated;
grant execute on function public.expire_reservations()            to authenticated;

-- ---------------------------------------------------------------------
-- 7. ALMACENAMIENTO DE IMÁGENES
--    public-images: fotos de platos, avatar y cocina (públicas)
--    vouchers: constancias de Yape (privadas: solo comensal y su mamita)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('public-images', 'public-images', true)
  on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('vouchers', 'vouchers', false)
  on conflict (id) do nothing;

drop policy if exists "imagenes: subir a mi carpeta" on storage.objects;
create policy "imagenes: subir a mi carpeta" on storage.objects for insert to authenticated
  with check (bucket_id in ('public-images','vouchers') and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "imagenes: borrar las mías" on storage.objects;
create policy "imagenes: borrar las mías" on storage.objects for delete to authenticated
  using (bucket_id = 'public-images' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "imagenes públicas: leer" on storage.objects;
create policy "imagenes públicas: leer" on storage.objects for select
  using (bucket_id = 'public-images');

drop policy if exists "constancias: comensal y su mamita" on storage.objects;
create policy "constancias: comensal y su mamita" on storage.objects for select to authenticated
  using (
    bucket_id = 'vouchers' and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (select 1 from public.orders o where o.voucher_url = name and o.mamita_id = auth.uid())
    )
  );

-- =====================================================================
-- v3.1 · Endurecimiento de seguridad (recomendaciones del linter de Supabase)
--   - Las funciones con permisos elevados ya revisan auth.uid() / es_admin(),
--     pero además se quitan del rol "anon" (visitantes sin sesión).
--   - search_path fijo en las funciones auxiliares.
-- =====================================================================
do $$
declare f text;
begin
  foreach f in array array[
    'public.admin_datos(timestamptz,timestamptz)', 'public.admin_set_cierre(text,text)', 'public.admin_set_comision(numeric)',
    'public.admin_set_comision_plato(numeric)', 'public.admin_set_contacto(text,text,text)', 'public.calificar_comensal(uuid,int,text)',
    'public.canjear_premio(text)', 'public.mis_monedas()', 'public.place_orders(jsonb)', 'public.registrar_interaccion(text,text,jsonb)',
    'public.reputacion_comensales(uuid[])', 'public.es_admin()', 'public.ranking_mes(text)',
    'public.usar_constancia(uuid)', 'public.handle_new_user()', 'public.log_interaccion()'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
  end loop;
  -- funciones de disparadores: nadie las llama por la API
  execute 'revoke execute on function public.handle_new_user() from authenticated';
  execute 'revoke execute on function public.log_interaccion() from authenticated';
  foreach f in array array[
    'public.ahora()', 'public.coords_validas(double precision,double precision)', 'public.extras_validos(jsonb)', 'public.lima_today()',
    'public.nivel_de(text,int)', 'public.normas_validas(text[])', 'public.protect_profile_fields()'
  ] loop
    execute format('alter function %s set search_path = public', f);
  end loop;
end $$;

-- =====================================================================
-- v3.2 · Las mamás se registran con su CELULAR
--   La app crea su cuenta con un correo interno: mamays2005+cel<celular>@gmail.com
--   (se cambia en public/config.js → correoMamas). Esas cuentas quedan confirmadas
--   al instante, aunque en Supabase siga encendido "Confirm email".
-- =====================================================================
create or replace function public.confirmar_cuenta_celular()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email ~* '^mamays2005\+cel9[0-9]{8}@gmail\.com$' and coalesce(new.raw_user_meta_data->>'role', '') = 'mamita' then
    new.email_confirmed_at := coalesce(new.email_confirmed_at, now());
  end if;
  return new;
end $$;
revoke execute on function public.confirmar_cuenta_celular() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from information_schema.tables where table_schema = 'auth' and table_name = 'users') then
    execute 'drop trigger if exists confirmar_cuenta_celular on auth.users';
    execute 'create trigger confirmar_cuenta_celular before insert on auth.users for each row execute function public.confirmar_cuenta_celular()';
  end if;
end $$;

-- =====================================================================
-- v3.3 · El administrador ayuda a entrar a una mamá o comensal que olvidó su contraseña
--   (sin depender del correo: el plan gratuito de Supabase solo envía ~2 correos por hora).
--   Busca la cuenta por correo o por celular, le pone una contraseña nueva y la deja confirmada.
-- =====================================================================
create or replace function public.admin_restablecer_clave(p_dato text, p_nueva text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_dato text := lower(trim(coalesce(p_dato, ''))); v_cel text; v_uid uuid; v_n int; r record;
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  if length(coalesce(p_nueva, '')) < 6 then raise exception 'CLAVE_CORTA'; end if;
  if position('@' in v_dato) > 0 then
    select id into v_uid from public.profiles where lower(email) = v_dato;
  else
    v_cel := right(regexp_replace(v_dato, '\D', '', 'g'), 9);
    if v_cel !~ '^9[0-9]{8}$' then raise exception 'DATO_INVALIDO'; end if;
    select id into v_uid from public.profiles where lower(email) = 'mamays2005+cel' || v_cel || '@gmail.com';
    if v_uid is null then
      select count(*) into v_n from public.profiles where phone = v_cel;
      if v_n > 1 then raise exception 'VARIAS_CUENTAS'; end if;
      select id into v_uid from public.profiles where phone = v_cel;
    end if;
  end if;
  if v_uid is null then raise exception 'CUENTA_NO_EXISTE'; end if;
  update auth.users set encrypted_password = crypt(p_nueva, gen_salt('bf')),
    email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now()
  where id = v_uid;
  insert into public.interactions(user_id, tipo, ref_id) values (auth.uid(), 'clave_restablecida', v_uid::text);
  select full_name, role, email into r from public.profiles where id = v_uid;
  return jsonb_build_object('nombre', r.full_name, 'rol', r.role, 'ingresa_con', case when r.email like 'mamays2005+cel%' then 'celular' else r.email end);
end $$;
revoke execute on function public.admin_restablecer_clave(text, text) from public, anon;
grant execute on function public.admin_restablecer_clave(text, text) to authenticated;
