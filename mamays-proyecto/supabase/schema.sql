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
-- v4.0: cumpleaños (para saludar y regalar monedas en su día)
alter table public.profiles add column if not exists birth_date date;
alter table public.profiles drop constraint if exists birth_date_valida;
alter table public.profiles add constraint birth_date_valida check (birth_date is null or birth_date between date '1920-01-01' and date '2015-12-31');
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
-- v4.0: ingredientes con íconos (arroz, papa, pollo…) y lo que aporta el platito (gramos por porción)
alter table public.dishes add column if not exists ingredient_icons text[] not null default '{}';
alter table public.dishes add column if not exists nutrition jsonb not null default '{}'::jsonb;
create or replace function public.nutricion_valida(n jsonb) returns boolean
language sql immutable set search_path = public as $$
  select jsonb_typeof(n) = 'object' and coalesce(bool_and(
           (k in ('proteinas','carbohidratos','fibra','grasas','calorias') and jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric between 0 and 2000)
           or (k in ('vitaminas','minerales') and jsonb_typeof(v) = 'boolean')
         ), true)
  from jsonb_each(case when jsonb_typeof(n) = 'object' then n else '{}'::jsonb end) as e(k, v)
$$;
alter table public.dishes drop constraint if exists nutricion_valida;
alter table public.dishes add constraint nutricion_valida check (public.nutricion_valida(nutrition));
alter table public.dishes drop constraint if exists iconos_validos;
alter table public.dishes add constraint iconos_validos check (cardinality(ingredient_icons) <= 24);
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
  v_q        record;      -- v5.0: delivery por distancia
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

  -- v5.0: DELIVERY AUTOMÁTICO por distancia (tabla de tarifas de MAMAYS). Si hay ubicación de entrega,
  -- manda la distancia (cotización de la ruta real o, si no hay, cálculo del servidor); si no, el costo del plato.
  if v_mode = 'delivery' then
    select * into v_q from public.costo_delivery_pedido(v_mamita.id, v_dlat, v_dlng, nullif(p->>'cotizacion','')::uuid);
    if v_q.fuera then raise exception 'FUERA_DE_ZONA'; end if;
    if v_q.costo is not null then
      v_deliv := v_q.costo;
      update public.orders set delivery_km = v_q.km where id = v_order;
    end if;
  end if;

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
              || jsonb_build_object('mamita_id', v_g->'mamita_id', 'items', v_g->'items', 'cotizacion', v_g->'cotizacion')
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
-- Horario de entrega elegido por la mamita en los platitos del pedido, en texto: " (11:30 a. m. – 3:00 p. m.)"
create or replace function public.hora_es(p text) returns text
language sql immutable set search_path = public as $$
  select case when p !~ '^\d{1,2}:\d{2}$' then '' else
    (case when split_part(p, ':', 1)::int % 12 = 0 then 12 else split_part(p, ':', 1)::int % 12 end)::text || ':' || split_part(p, ':', 2)
    || case when split_part(p, ':', 1)::int >= 12 then ' p. m.' else ' a. m.' end end;
$$;
create or replace function public.ventana_entrega_pedido(p_order uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select ' (' || public.hora_es(min(d.available_from)) || ' – ' || public.hora_es(max(d.available_to)) || ')'
    from public.order_items i join public.dishes d on d.id = i.dish_id where i.order_id = p_order having count(*) > 0), '');
$$;
revoke all on function public.ventana_entrega_pedido(uuid) from public, anon, authenticated;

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
    -- v5.0: el comensal puede cancelar mientras la mamita aún no empezó a cocinar
    ok := v.status in ('reservado','enviado','aceptado') and p_status = 'cancelado';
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
    when 'en_camino'  then 'Tu pedido de ' || v.mamita_name || ' ya salió. Llega dentro de su horario de entrega' || public.ventana_entrega_pedido(p_order) || '.'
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
    if v.status in ('enviado','aceptado') then
      perform public.notify(v.mamita_id, 'Pedido cancelado', v.comensal_name || ' canceló el pedido ' || v.code || '.'
        || case when v.status = 'aceptado' then ' Aún no lo empezabas a cocinar. Si ya te pagó, devuélvele el pago, por favor.' else '' end, p_order);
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
  if new.email ~* '^(mamayspuno|mamays2005)\+cel9[0-9]{8}@gmail\.com$' and coalesce(new.raw_user_meta_data->>'role', '') = 'mamita' then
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
    select id into v_uid from public.profiles where lower(email) like '%+cel' || v_cel || '@%' limit 1;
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
  return jsonb_build_object('nombre', r.full_name, 'rol', r.role, 'ingresa_con', case when r.email like '%+cel%' then 'celular' else r.email end);
end $$;
revoke execute on function public.admin_restablecer_clave(text, text) from public, anon;
grant execute on function public.admin_restablecer_clave(text, text) to authenticated;

-- =====================================================================
-- v3.4 · También quedan guardadas las interacciones de la CUENTA en public.interactions:
--   inicio_sesion, recuperacion_pedida (se envió el código al correo), clave_cambiada
--   (por el código o por el admin) y correo_confirmado. Nunca se guarda la contraseña ni el código.
--   Si algo fallara al registrar, NO se bloquea el inicio de sesión (exception → null).
-- =====================================================================
create or replace function public.log_cuenta()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_quien uuid := auth.uid();
begin
  begin
    if new.last_sign_in_at is distinct from old.last_sign_in_at and new.last_sign_in_at is not null then
      insert into public.interactions(user_id, tipo, ref_id) values (new.id, 'inicio_sesion', null);
    end if;
    if new.recovery_sent_at is distinct from old.recovery_sent_at and new.recovery_sent_at is not null then
      insert into public.interactions(user_id, tipo, ref_id) values (new.id, 'recuperacion_pedida', null);
    end if;
    if new.encrypted_password is distinct from old.encrypted_password then
      insert into public.interactions(user_id, tipo, ref_id, detalle) values (new.id, 'clave_cambiada', null,
        jsonb_build_object('por', case when v_quien is not null and v_quien <> new.id then 'administrador' else 'la_misma_persona' end));
    end if;
    if new.email_confirmed_at is not null and old.email_confirmed_at is null then
      insert into public.interactions(user_id, tipo, ref_id) values (new.id, 'correo_confirmado', null);
    end if;
  exception when others then null;
  end;
  return new;
end $$;
revoke execute on function public.log_cuenta() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'recovery_sent_at') then
    execute 'drop trigger if exists log_cuenta on auth.users';
    execute 'create trigger log_cuenta after update on auth.users for each row execute function public.log_cuenta()';
  end if;
end $$;

-- =====================================================================
-- v3.4 · Vista para LEER las interacciones fácil en Table Editor:
--   nombre de la persona, su rol, qué hizo (en español) y la hora de Perú.
--   security_invoker + sin permisos para la API: solo se ve desde el panel de Supabase.
-- =====================================================================
create or replace view public.interacciones_legibles with (security_invoker = true) as
select i.id,
  to_char(i.created_at at time zone 'America/Lima', 'DD/MM/YYYY HH24:MI') as fecha_peru,
  coalesce(nullif(trim(p.full_name), ''), '(sin nombre)') as persona,
  case p.role when 'mamita' then 'Mamita' when 'comensal' then 'Comensal' when 'admin' then 'Administrador' else '—' end as rol,
  case i.tipo
    when 'abrir_app' then 'Abrió la app'
    when 'inicio_sesion' then 'Inició sesión'
    when 'recuperacion_pedida' then 'Pidió código para recuperar su contraseña'
    when 'clave_cambiada' then 'Cambió su contraseña' || case when i.detalle->>'por' = 'administrador' then ' (la puso el administrador)' else ' (con el código)' end
    when 'clave_restablecida' then 'Administrador puso una contraseña nueva a otra cuenta'
    when 'correo_confirmado' then 'Su cuenta quedó confirmada'
    when 'ver_bienvenida' then 'Vio el video de bienvenida'
    when 'terminar_guia' then 'Terminó la guía de bienvenida'
    when 'ver_plato' then 'Vio un plato'
    when 'ver_mamita' then 'Vio el perfil de una mamita'
    when 'ver_mapa' then 'Abrió el mapa'
    when 'ver_ruta' then 'Vio la ruta a una mamita'
    when 'ver_3d' then 'Vio el plato en 3D'
    when 'buscar' then 'Buscó un plato'
    when 'agregar_carrito' then 'Agregó un plato al carrito'
    when 'quitar_carrito' then 'Quitó un plato del carrito'
    when 'plato_publicado' then 'Publicó un plato: ' || coalesce(i.detalle->>'nombre', '')
    when 'plato_pausado' then 'Pausó un plato'
    when 'plato_activado' then 'Volvió a activar un plato'
    when 'pedido_creado' then 'Hizo un pedido ' || coalesce(i.detalle->>'codigo', '')
    when 'comentario' then 'Comentó un plato'
    when 'calificacion_dish' then 'Calificó un plato'
    when 'calificacion_mamita' then 'Calificó a una mamita'
    when 'calificacion_comensal' then 'Calificó a un comensal (tenedores)'
    when 'favorito_agregado' then 'Guardó un plato en favoritos'
    when 'favorito_quitado' then 'Quitó un plato de favoritos'
    when 'canje' then 'Canjeó un premio'
    when 'pedido_llegada' then 'Avisó que el pedido llegó'
    else case when i.tipo like 'pedido\_%' then 'Pedido pasó a: ' || replace(substr(i.tipo, 8), '_', ' ') || ' ' || coalesce(i.detalle->>'codigo', '') else i.tipo end
  end as que_hizo,
  i.tipo, i.detalle, i.user_id, i.created_at
from public.interactions i
left join public.profiles p on p.id = i.user_id;
revoke all on public.interacciones_legibles from anon, authenticated;


-- =====================================================================
-- v4.0 · Chat comensal ↔ mamita y regalo de cumpleaños
-- =====================================================================
create table if not exists public.mensajes (
  id          uuid primary key default gen_random_uuid(),
  comensal_id uuid not null references public.profiles(id) on delete cascade,
  mamita_id   uuid not null references public.profiles(id) on delete cascade,
  autor_id    uuid not null references public.profiles(id) on delete cascade,
  dish_id     uuid references public.dishes(id) on delete set null,
  body        text not null check (length(trim(body)) between 1 and 500),
  leido       boolean not null default false,
  created_at  timestamptz not null default now(),
  constraint autor_participa check (autor_id in (comensal_id, mamita_id)),
  constraint dos_personas check (comensal_id <> mamita_id)
);
create index if not exists mensajes_conv_idx on public.mensajes(comensal_id, mamita_id, created_at);
alter table public.mensajes enable row level security;
drop policy if exists mensajes_ver on public.mensajes;
create policy mensajes_ver on public.mensajes for select to authenticated
  using (auth.uid() in (comensal_id, mamita_id));
drop policy if exists mensajes_enviar on public.mensajes;
create policy mensajes_enviar on public.mensajes for insert to authenticated
  with check (autor_id = auth.uid() and auth.uid() in (comensal_id, mamita_id) and not leido);
revoke update, delete on public.mensajes from anon, authenticated;
grant select, insert on public.mensajes to authenticated;

-- Valida los roles (un comensal habla con una mamita) y avisa a quien recibe
create or replace function public.mensaje_nuevo() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_para uuid; v_de text;
begin
  if (select role from public.profiles where id = new.comensal_id) is distinct from 'comensal'
     or (select role from public.profiles where id = new.mamita_id) is distinct from 'mamita' then
    raise exception 'CHAT_INVALIDO';
  end if;
  new.body := trim(new.body);
  new.created_at := now();
  v_para := case when new.autor_id = new.comensal_id then new.mamita_id else new.comensal_id end;
  select full_name into v_de from public.profiles where id = new.autor_id;
  -- un solo aviso mientras haya mensajes sin leer de esa persona
  if not exists (select 1 from public.mensajes m where m.autor_id = new.autor_id and m.comensal_id = new.comensal_id and m.mamita_id = new.mamita_id and not m.leido) then
    insert into public.notifications(user_id, title, body, kind)
    values (v_para, 'Nuevo mensaje de ' || coalesce(v_de, 'MAMAYS'), left(new.body, 120), 'mensaje');
  end if;
  return new;
end $$;
drop trigger if exists mensaje_nuevo on public.mensajes;
create trigger mensaje_nuevo before insert on public.mensajes for each row execute function public.mensaje_nuevo();

-- Lista de conversaciones con el nombre de la otra persona (los perfiles son privados)
create or replace function public.mis_conversaciones()
returns table (otro_id uuid, otro_nombre text, otro_avatar text, ultimo text, ultimo_at timestamptz, sin_leer int)
language sql stable security definer set search_path = public as $$
  with mias as (
    select case when m.comensal_id = auth.uid() then m.mamita_id else m.comensal_id end as otro, m.*
    from public.mensajes m where auth.uid() in (m.comensal_id, m.mamita_id)
  )
  select o.otro, p.full_name, coalesce(p.avatar_url, ''),
         (select x.body from mias x where x.otro = o.otro order by x.created_at desc limit 1),
         max(o.created_at),
         count(*) filter (where not o.leido and o.autor_id <> auth.uid())::int
  from mias o join public.profiles p on p.id = o.otro
  group by o.otro, p.full_name, p.avatar_url
  order by max(o.created_at) desc
$$;

create or replace function public.marcar_leidos(p_otro uuid) returns void
language sql security definer set search_path = public as $$
  update public.mensajes set leido = true
  where not leido and autor_id = p_otro and auth.uid() in (comensal_id, mamita_id) and p_otro in (comensal_id, mamita_id)
$$;

-- Cumpleaños: 20 monedas y un saludo, una vez al año (hora de Perú)
alter table public.points_ledger drop constraint if exists points_ledger_reason_check;
alter table public.points_ledger add constraint points_ledger_reason_check
  check (reason in ('compra','primera_compra','venta','resena','cinco_estrellas','canje','ranking','devolucion','cumpleanos'));
create unique index if not exists points_unico_cumple on public.points_ledger(user_id, detail) where reason = 'cumpleanos';
create or replace function public.regalo_cumpleanos() returns boolean
language plpgsql security definer set search_path = public as $$
declare v_b date; v_hoy date := public.lima_today(); v_nombre text;
begin
  select birth_date, split_part(full_name, ' ', 1) into v_b, v_nombre from public.profiles where id = auth.uid();
  if v_b is null or to_char(v_b, 'MM-DD') <> to_char(v_hoy, 'MM-DD') then return false; end if;
  insert into public.points_ledger(user_id, delta, reason, detail) values (auth.uid(), 20, 'cumpleanos', extract(year from v_hoy)::text)
  on conflict do nothing;
  if not found then return true; end if;
  insert into public.notifications(user_id, title, body, kind)
  values (auth.uid(), '¡Feliz cumpleaños, ' || v_nombre || '! 🎂', 'MAMAYS te regala 20 monedas para celebrar contigo ❤️', 'cumpleanos');
  return true;
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.mis_conversaciones()', 'public.marcar_leidos(uuid)', 'public.regalo_cumpleanos()'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  execute 'revoke execute on function public.mensaje_nuevo() from public, anon, authenticated';
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mensajes') then
      execute 'alter publication supabase_realtime add table public.mensajes';
    end if;
  end if;
end $$;

-- =====================================================================
-- v4.1 · Las mamás que se registraron con CORREO también entran con su CELULAR
--        (y siguen recuperando su contraseña con el código que llega a su correo).
--        Solo la Edge Function «mamita-celular» (service_role) puede usar esta búsqueda:
--        nunca se muestra el correo de nadie en la app.
-- =====================================================================
create or replace function public.mamita_por_celular(p_cel text)
returns table (id uuid, email text)
language sql stable security definer set search_path = public, auth as $$
  select p.id, u.email::text
  from public.profiles p join auth.users u on u.id = p.id
  where p.role = 'mamita' and p_cel ~ '^9[0-9]{8}$'
    and (regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') = p_cel or u.email ~* ('\+cel' || p_cel || '@'))
$$;
revoke execute on function public.mamita_por_celular(text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.mamita_por_celular(text) to service_role';
  end if;
end $$;

-- =====================================================================
-- v4.2 · Recuperar la contraseña con un CÓDIGO POR SMS al celular de la mamita
--        Supabase envía el SMS (Auth → Sign In / Providers → Phone, con Twilio u otro proveedor).
--        Para eso, el celular de cada mamita se copia a su cuenta de Auth (auth.users.phone, formato 51XXXXXXXXX).
--        Solo se usa para mandarle el código: sigue entrando con su celular y su contraseña.
-- =====================================================================
create or replace function public.sincronizar_celular_auth() returns trigger
language plpgsql security definer set search_path = public, auth as $$
declare v_cel text := regexp_replace(coalesce(new.phone, ''), '\D', '', 'g');
begin
  if new.role <> 'mamita' or v_cel !~ '^9[0-9]{8}$' then return new; end if;
  begin
    update auth.users set phone = '51' || v_cel
    where id = new.id and phone is distinct from '51' || v_cel;
  exception when unique_violation then
    null; -- ese celular ya está en otra cuenta: no se bloquea el registro
  end;
  return new;
end $$;
revoke execute on function public.sincronizar_celular_auth() from public, anon, authenticated;
do $$ begin
  if to_regclass('auth.users') is not null then
    execute 'drop trigger if exists trg_celular_auth on public.profiles';
    execute 'create trigger trg_celular_auth after insert or update of phone, role on public.profiles for each row execute function public.sincronizar_celular_auth()';
  end if;
end $$;

-- v4.2 · Una sola cuenta de mamita por celular (ahora la mamita puede registrarse con su Gmail para recuperar,
--        pero SIEMPRE entra con su celular: dos cuentas con el mismo número no se podrían distinguir)
create unique index if not exists mamita_celular_unico on public.profiles (regexp_replace(coalesce(phone, ''), '\D', '', 'g'))
  where role = 'mamita' and coalesce(phone, '') <> '';


-- =====================================================================
-- v5.0 · Comensal: rango de edad y «eliminar» pedidos terminados de su historial
-- =====================================================================
alter table public.profiles add column if not exists rango_edad text;
alter table public.profiles drop constraint if exists rango_edad_valido;
alter table public.profiles add constraint rango_edad_valido check (rango_edad is null or rango_edad in ('18-20','21-25','26-30','31-40','41-50','51-60','61+'));
alter table public.orders add column if not exists oculto_comensal boolean not null default false;

create or replace function public.ocultar_pedido(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v public.orders%rowtype;
begin
  select * into v from public.orders where id = p_order;
  if not found or v.comensal_id is distinct from auth.uid() then raise exception 'PEDIDO_NO_EXISTE'; end if;
  if v.status not in ('entregado','cancelado','rechazado','expirado') then raise exception 'PEDIDO_EN_CURSO'; end if;
  update public.orders set oculto_comensal = true where id = p_order;
end $$;
revoke execute on function public.ocultar_pedido(uuid) from public, anon;
grant execute on function public.ocultar_pedido(uuid) to authenticated;


-- =====================================================================
-- v5.0 · DELIVERY AUTOMÁTICO POR DISTANCIA
--   1) La Edge Function «delivery» calcula la ruta real (Google Maps si hay API key; si no, OSRM/OpenStreetMap, gratis)
--      y guarda una COTIZACIÓN (válida 30 min) que el pedido usa tal cual: lo que el comensal ve es lo que paga.
--   2) Sin cotización, el servidor calcula la distancia por su cuenta (línea recta × 1,35 por las calles).
--   La distancia se mide desde la zona pública de la mamita (nunca se revela su casa).
-- =====================================================================
alter table public.app_config add column if not exists tarifa_delivery jsonb not null
  default '[{"hasta_km":1.5,"costo":3},{"hasta_km":3,"costo":4},{"hasta_km":5,"costo":5},{"hasta_km":8,"costo":7},{"hasta_km":12,"costo":9}]'::jsonb;
alter table public.orders add column if not exists delivery_km numeric(6,2);

create table if not exists public.cotizaciones_delivery (
  id          uuid primary key default gen_random_uuid(),
  comensal_id uuid not null references public.profiles(id) on delete cascade,
  mamita_id   uuid not null references public.profiles(id) on delete cascade,
  lat double precision not null, lng double precision not null,
  km numeric(6,2) not null, costo numeric(6,2), fuente text not null check (fuente in ('google','osrm','aprox')),
  created_at  timestamptz not null default now()
);
alter table public.cotizaciones_delivery enable row level security;
drop policy if exists cotizaciones_propias on public.cotizaciones_delivery;
create policy cotizaciones_propias on public.cotizaciones_delivery for select to authenticated using (comensal_id = auth.uid());
revoke insert, update, delete on public.cotizaciones_delivery from anon, authenticated;

create or replace function public.tarifa_delivery(p_km numeric) returns numeric
language sql stable security definer set search_path = public as $$
  select (t->>'costo')::numeric
  from public.app_config c, jsonb_array_elements(c.tarifa_delivery) t
  where c.id = 1 and p_km <= (t->>'hasta_km')::numeric
  order by (t->>'hasta_km')::numeric limit 1
$$;

create or replace function public.km_aprox(a_lat double precision, a_lng double precision, b_lat double precision, b_lng double precision)
returns numeric language sql immutable as $$
  select round((2 * 6371 * asin(sqrt(power(sin(radians(b_lat - a_lat) / 2), 2)
         + cos(radians(a_lat)) * cos(radians(b_lat)) * power(sin(radians(b_lng - a_lng) / 2), 2))) * 1.35)::numeric, 1)
$$;

create or replace function public.costo_delivery_pedido(p_mamita uuid, p_lat double precision, p_lng double precision, p_cot uuid default null)
returns table (km numeric, costo numeric, fuente text, fuera boolean)
language plpgsql stable security definer set search_path = public as $$
declare c public.cotizaciones_delivery%rowtype; m public.profiles%rowtype; v_km numeric;
begin
  if p_cot is not null then
    select * into c from public.cotizaciones_delivery
     where id = p_cot and comensal_id = auth.uid() and mamita_id = p_mamita and created_at > now() - interval '30 minutes'
       and (p_lat is null or (abs(lat - p_lat) < 0.0006 and abs(lng - p_lng) < 0.0006));
    if found then return query select c.km, c.costo, c.fuente, c.costo is null; return; end if;
  end if;
  select * into m from public.profiles where id = p_mamita;
  if p_lat is null or p_lng is null or m.lat is null or m.lng is null then
    return query select null::numeric, null::numeric, null::text, false; return;
  end if;
  v_km := public.km_aprox(m.lat, m.lng, p_lat, p_lng);
  return query select v_km, public.tarifa_delivery(v_km), 'aprox'::text, public.tarifa_delivery(v_km) is null;
end $$;

create or replace function public.admin_set_tarifa_delivery(p_tabla jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare t jsonb; v_prev numeric := 0;
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  if jsonb_typeof(p_tabla) <> 'array' or jsonb_array_length(p_tabla) not between 1 and 10 then raise exception 'TARIFA_INVALIDA'; end if;
  for t in select * from jsonb_array_elements(p_tabla) loop
    if (t->>'hasta_km')::numeric <= v_prev or (t->>'hasta_km')::numeric > 50 or (t->>'costo')::numeric < 0 or (t->>'costo')::numeric > 50 then raise exception 'TARIFA_INVALIDA'; end if;
    v_prev := (t->>'hasta_km')::numeric;
  end loop;
  update public.app_config set tarifa_delivery = p_tabla where id = 1;
end $$;

create or replace function public.tarifa_delivery_tabla() returns jsonb
language sql stable security definer set search_path = public as $$ select tarifa_delivery from public.app_config where id = 1 $$;

do $$
declare f text;
begin
  foreach f in array array['public.costo_delivery_pedido(uuid, double precision, double precision, uuid)', 'public.admin_set_tarifa_delivery(jsonb)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  execute 'revoke execute on function public.tarifa_delivery(numeric) from public, anon, authenticated';
  execute 'grant execute on function public.tarifa_delivery_tabla() to anon, authenticated';
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.tarifa_delivery(numeric) to service_role';
    execute 'grant insert, select on public.cotizaciones_delivery to service_role';
  end if;
end $$;

-- =====================================================================
-- v5.0 · PEDIDOS PARA EVENTOS (cumpleaños, reunión de trabajo, graduación, otro)
--   1) El comensal arma su evento en 3 pasos y elige a UNA mamita y sus platitos (cantidad por plato).
--   2) La mamita acepta o rechaza.   3) Recién al aceptar, el comensal paga el TOTAL una sola vez
--      (platos + delivery/movilidad por distancia) y la mamita confirma el pago.
--   La comisión de MAMAYS es la misma: monto fijo por plato.
-- =====================================================================
create table if not exists public.eventos (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique default ('EVT-' || upper(substr(md5(random()::text), 1, 6))),
  comensal_id   uuid not null references public.profiles(id) on delete cascade,
  comensal_name text not null default '',
  mamita_id     uuid not null references public.profiles(id) on delete cascade,
  mamita_name   text not null default '',
  tipo          text not null check (tipo in ('cumpleanos','trabajo','graduacion','otro')),
  tipo_otro     text not null default '' check (length(tipo_otro) <= 60),
  personas      int  not null check (personas between 5 and 200),
  servicio      text not null check (servicio in ('cocinera','preparada')),
  menu          jsonb not null default '[]'::jsonb,   -- [{dish_id, name, unit_price, qty, photo}]
  fecha         date not null,
  hora          text not null check (hora ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  zona          text not null default '',
  direccion     text not null check (length(trim(direccion)) between 5 and 200),
  telefono      text not null check (telefono ~ '^9[0-9]{8}$'),
  notas         text not null default '' check (length(notas) <= 500),
  lat double precision, lng double precision,
  km            numeric(6,2),
  subtotal      numeric(10,2) not null default 0,
  delivery_cost numeric(10,2) not null default 0,
  comision      numeric(10,2) not null default 0,
  total         numeric(10,2) not null default 0,
  status        text not null default 'solicitado' check (status in ('solicitado','aceptado','pago_enviado','pagado','rechazado','cancelado','realizado')),
  motivo        text not null default '',
  payment_method text not null default '' check (payment_method in ('','yape_manual','plin_manual','efectivo')),
  voucher_url   text not null default '',
  paid_at       timestamptz,
  history       jsonb not null default '[]'::jsonb,
  created_at    timestamptz not null default now()
);
create index if not exists eventos_comensal_idx on public.eventos(comensal_id, created_at desc);
create index if not exists eventos_mamita_idx on public.eventos(mamita_id, created_at desc);
alter table public.eventos enable row level security;
drop policy if exists eventos_ver on public.eventos;
create policy eventos_ver on public.eventos for select to authenticated
  using (auth.uid() in (comensal_id, mamita_id) or public.es_admin());
revoke insert, update, delete on public.eventos from anon, authenticated;
grant select on public.eventos to authenticated;

create or replace function public.crear_evento(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); v_me public.profiles%rowtype; v_m public.profiles%rowtype;
  v_menu jsonb := '[]'::jsonb; v_it jsonb; v_d public.dishes%rowtype; v_qty int; v_sub numeric := 0; v_n int := 0;
  v_fecha date := (p->>'fecha')::date; v_hoy date := (public.ahora() at time zone 'America/Lima')::date;
  v_lat double precision := nullif(p->>'lat','')::double precision; v_lng double precision := nullif(p->>'lng','')::double precision;
  v_q record; v_deliv numeric := 0; v_km numeric; v_id uuid; v_personas int := (p->>'personas')::int;
begin
  select * into v_me from public.profiles where id = v_uid;
  if v_me.role is distinct from 'comensal' then raise exception 'SOLO_COMENSALES'; end if;
  select * into v_m from public.profiles where id = (p->>'mamita_id')::uuid and role = 'mamita';
  if not found then raise exception 'MAMITA_NO_EXISTE'; end if;
  if v_fecha is null or v_fecha < v_hoy + 1 or v_fecha > v_hoy + 90 then raise exception 'FECHA_EVENTO_INVALIDA'; end if;
  if jsonb_typeof(p->'menu') <> 'array' or jsonb_array_length(p->'menu') = 0 then raise exception 'EVENTO_SIN_MENU'; end if;
  for v_it in select * from jsonb_array_elements(p->'menu') loop
    select * into v_d from public.dishes where id = (v_it->>'dish_id')::uuid;
    if not found or v_d.mamita_id <> v_m.id then raise exception 'PLATOS_DE_OTRA_MAMITA'; end if;
    v_qty := (v_it->>'qty')::int;
    if v_qty is null or v_qty < 1 or v_qty > 300 then raise exception 'CANTIDAD_INVALIDA'; end if;
    v_menu := v_menu || jsonb_build_object('dish_id', v_d.id, 'name', v_d.name, 'unit_price', v_d.price, 'qty', v_qty, 'photo', coalesce(v_d.photos[1], ''));
    v_sub := v_sub + v_d.price * v_qty; v_n := v_n + v_qty;
  end loop;
  if v_n < v_personas then raise exception 'PLATOS_INSUFICIENTES'; end if;
  -- delivery (comida preparada) o movilidad (cocinera a domicilio): misma tabla por distancia
  select * into v_q from public.costo_delivery_pedido(v_m.id, v_lat, v_lng, nullif(p->>'cotizacion','')::uuid);
  if v_q.fuera then raise exception 'FUERA_DE_ZONA'; end if;
  v_deliv := coalesce(v_q.costo, 0); v_km := v_q.km;
  insert into public.eventos(comensal_id, comensal_name, mamita_id, mamita_name, tipo, tipo_otro, personas, servicio, menu, fecha, hora, zona, direccion, telefono, notas,
                             lat, lng, km, subtotal, delivery_cost, comision, total, history)
  values (v_uid, v_me.full_name, v_m.id, v_m.full_name, p->>'tipo', coalesce(p->>'tipo_otro',''), v_personas, p->>'servicio', v_menu, v_fecha, p->>'hora',
          coalesce(p->>'zona',''), trim(p->>'direccion'), regexp_replace(coalesce(p->>'telefono',''), '\D', '', 'g'), coalesce(p->>'notas',''),
          v_lat, v_lng, v_km, v_sub, v_deliv, least(v_sub, public.comision_plato() * v_n), v_sub + v_deliv,
          jsonb_build_array(jsonb_build_object('status','solicitado','at',now())))
  returning id into v_id;
  perform public.notify(v_m.id, '🎉 ¡Te piden para un evento!', v_me.full_name || ' quiere ' || v_n || ' platitos para el ' || to_char(v_fecha, 'DD/MM') || '. Revísalo y acepta si puedes.', null, 'evento');
  return v_id;
end $$;

-- mamita: aceptar / rechazar / confirmar pago / realizado · comensal: cancelar / enviar pago
create or replace function public.evento_estado(p_id uuid, p_status text, p_extra jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v public.eventos%rowtype; ok boolean := false; v_msg text;
begin
  select * into v from public.eventos where id = p_id for update;
  if not found then raise exception 'EVENTO_NO_EXISTE'; end if;
  if v.mamita_id = auth.uid() then
    ok := (v.status = 'solicitado' and p_status in ('aceptado','rechazado'))
       or (v.status in ('aceptado','pago_enviado') and p_status = 'pagado')
       or (v.status = 'pagado' and p_status = 'realizado');
  elsif v.comensal_id = auth.uid() then
    ok := (v.status in ('solicitado','aceptado') and p_status = 'cancelado')
       or (v.status = 'aceptado' and p_status = 'pago_enviado');
  end if;
  if not ok then raise exception 'TRANSICION_NO_PERMITIDA'; end if;
  if p_status = 'pago_enviado' then
    if coalesce(p_extra->>'payment_method','') not in ('yape_manual','plin_manual') or length(coalesce(p_extra->>'voucher','')) < 5 then raise exception 'FALTA_CONSTANCIA'; end if;
  end if;
  update public.eventos set status = p_status,
         motivo = case when p_status in ('rechazado','cancelado') then left(coalesce(p_extra->>'motivo',''), 200) else motivo end,
         payment_method = case when p_status = 'pago_enviado' then p_extra->>'payment_method' else payment_method end,
         voucher_url = case when p_status = 'pago_enviado' then p_extra->>'voucher' else voucher_url end,
         paid_at = case when p_status = 'pagado' then now() else paid_at end,
         history = history || jsonb_build_array(jsonb_build_object('status', p_status, 'at', now()))
   where id = p_id;
  v_msg := case p_status
    when 'aceptado' then '¡' || v.mamita_name || ' aceptó tu evento! Ya puedes pagar el total: S/ ' || to_char(v.total, 'FM999990.00') || '.'
    when 'rechazado' then v.mamita_name || ' no podrá atender tu evento esta vez. ' || coalesce(p_extra->>'motivo','')
    when 'pagado' then 'La mamita confirmó tu pago. ¡Tu evento está asegurado! 🎉'
    when 'realizado' then '¡Gracias por celebrar con MAMAYS! ❤️'
    else null end;
  if p_status in ('cancelado','pago_enviado') then
    perform public.notify(v.mamita_id, case when p_status = 'cancelado' then 'Evento cancelado' else '💸 Te enviaron el pago de un evento' end,
      v.comensal_name || case when p_status = 'cancelado' then ' canceló el evento ' else ' envió la constancia del evento ' end || v.code || '.', null, 'evento');
  elsif v_msg is not null then
    perform public.notify(v.comensal_id, '🎉 Tu evento ' || v.code, v_msg, null, 'evento');
  end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.crear_evento(jsonb)', 'public.evento_estado(uuid, text, jsonb)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'eventos') then
      execute 'alter publication supabase_realtime add table public.eventos';
    end if;
  end if;
end $$;

-- =====================================================================
-- v6.0 · SUPERVISOR MAMAYS + ALTA DE MAMITAS (video → perfil → revisión → aprobación)
-- =====================================================================
-- Estado de la cuenta:
--   mamita:   en_registro (recién creada, completa su perfil) → en_revision → activa | observada (debe corregir) | suspendida
--   comensal: activa | suspendida
-- Las cuentas que ya existían quedan ACTIVAS (default).
alter table public.profiles add column if not exists estado_cuenta text not null default 'activa';
alter table public.profiles add column if not exists revision_nota text not null default '';
alter table public.profiles add column if not exists registro_enviado_at timestamptz;
alter table public.profiles add column if not exists aprobada_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_estado_cuenta') then
    alter table public.profiles add constraint profiles_estado_cuenta check (estado_cuenta in ('en_registro','en_revision','activa','observada','suspendida'));
  end if;
end $$;

-- Nadie cambia su propio estado de cuenta desde la app (solo con las funciones del servidor)
create or replace function public.protect_profile_fields()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.role  := old.role;
    new.email := old.email;
    new.estado_cuenta := old.estado_cuenta;
    new.revision_nota := old.revision_nota;
    new.registro_enviado_at := old.registro_enviado_at;
    new.aprobada_at := old.aprobada_at;
  end if;
  new.id := old.id;
  return new;
end $$;

-- La mamá nueva empieza «en registro» (video + perfil); el comensal, activo
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_mamita boolean := m->>'role' = 'mamita';
begin
  insert into public.profiles (
    id, role, full_name, email, phone, zone, address,
    allergies, other_allergies, preferences, avoid_foods,
    public_zone_label, bio, home_description, show_home, yape_name, yape_phone, estado_cuenta
  ) values (
    new.id,
    case when v_mamita then 'mamita' else 'comensal' end,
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
    coalesce(m->>'yape_phone',''),
    case when v_mamita then 'en_registro' else 'activa' end
  )
  on conflict (id) do nothing;
  return new;
end $$;

-- Historial de acciones del supervisor (quién cambió qué y cuándo)
create table if not exists public.admin_log (
  id           bigint generated always as identity primary key,
  admin_id     uuid references public.profiles(id) on delete set null,
  admin_nombre text not null default '',
  accion       text not null,
  objetivo     text not null default '',
  detalle      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index if not exists admin_log_fecha_idx on public.admin_log(created_at desc);
alter table public.admin_log enable row level security;
drop policy if exists admin_log_ver on public.admin_log;
create policy admin_log_ver on public.admin_log for select to authenticated using (public.es_admin());

create or replace function public.log_admin(p_accion text, p_objetivo text, p_detalle jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.admin_log(admin_id, admin_nombre, accion, objetivo, detalle)
  values (auth.uid(), coalesce((select full_name from public.profiles where id = auth.uid()), ''), p_accion, coalesce(p_objetivo, ''), coalesce(p_detalle, '{}'::jsonb));
$$;
revoke all on function public.log_admin(text,text,jsonb) from public, anon, authenticated;

-- Cualquier cambio de configuración (comisión, tarifas, cierre, contacto, monedas) queda registrado solo
create or replace function public.log_config() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_cambios jsonb;
begin
  select coalesce(jsonb_object_agg(n.key, jsonb_build_object('antes', o.value, 'ahora', n.value)), '{}'::jsonb) into v_cambios
    from jsonb_each(to_jsonb(new)) n join jsonb_each(to_jsonb(old)) o using (key) where n.value is distinct from o.value;
  if v_cambios <> '{}'::jsonb then perform public.log_admin('config', 'Configuración de MAMAYS', v_cambios); end if;
  return new;
end $$;
drop trigger if exists trg_log_config on public.app_config;
create trigger trg_log_config after update on public.app_config for each row execute function public.log_config();

-- Regla de monedas configurable (S/ 1 gastado = N monedas) y bono de primera compra
alter table public.app_config add column if not exists monedas_por_sol numeric(5,2) not null default 1;
alter table public.app_config add column if not exists bono_primera_compra int not null default 20;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'app_config_monedas') then
    alter table public.app_config add constraint app_config_monedas check (monedas_por_sol between 0 and 10 and bono_primera_compra between 0 and 500);
  end if;
end $$;

create or replace function public.abonar_monedas_pedido(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v public.orders%rowtype; c int; m numeric; pts int;
        v_tasa numeric := coalesce((select monedas_por_sol from public.app_config where id = 1), 1);
        v_bono int := coalesce((select bono_primera_compra from public.app_config where id = 1), 20);
begin
  select * into v from public.orders where id = p_order and status = 'entregado';
  if not found then return; end if;

  select count(*) into c from public.orders where comensal_id = v.comensal_id and status = 'entregado' and id <> v.id;
  m := (public.nivel_de('comensal', c)->>'mult')::numeric;
  pts := floor(v.total * v_tasa * m)::int;
  if pts > 0 then
    insert into public.points_ledger(user_id, delta, reason, detail, order_id)
    values (v.comensal_id, pts, 'compra', 'Pedido ' || v.code, v.id) on conflict do nothing;
    if found then
      perform public.notify(v.comensal_id, '🪙 +' || pts || ' monedas Mamays', 'Ganaste ' || pts || ' monedas por tu pedido ' || v.code || '. ¡Canjéalas por premios!', v.id);
    end if;
  end if;
  if c = 0 and v_bono > 0 then
    insert into public.points_ledger(user_id, delta, reason, detail, order_id)
    values (v.comensal_id, v_bono, 'primera_compra', 'Bono de primera compra', v.id) on conflict do nothing;
  end if;

  select count(*) into c from public.orders where mamita_id = v.mamita_id and status = 'entregado' and id <> v.id;
  m := (public.nivel_de('mamita', c)->>'mult')::numeric;
  pts := floor(v.subtotal * v_tasa * m)::int;
  if pts > 0 then
    insert into public.points_ledger(user_id, delta, reason, detail, order_id)
    values (v.mamita_id, pts, 'venta', 'Venta ' || v.code, v.id) on conflict do nothing;
    if found then
      perform public.notify(v.mamita_id, '🪙 +' || pts || ' monedas Mamays', 'Ganaste ' || pts || ' monedas por tu venta ' || v.code || '.', v.id);
    end if;
  end if;
end $$;
revoke all on function public.abonar_monedas_pedido(uuid) from public, anon, authenticated;

-- Platitos: el supervisor puede ocultarlos o destacarlos (la mamita no puede cambiar esas marcas)
alter table public.dishes add column if not exists oculto_admin boolean not null default false;
alter table public.dishes add column if not exists destacado boolean not null default false;
alter table public.dishes add column if not exists oculto_nota text not null default '';
create or replace function public.protect_dish_fields() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then new.oculto_admin := false; new.destacado := false; new.oculto_nota := '';
    else new.oculto_admin := old.oculto_admin; new.destacado := old.destacado; new.oculto_nota := old.oculto_nota; end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_protect_dish on public.dishes;
create trigger trg_protect_dish before insert or update on public.dishes for each row execute function public.protect_dish_fields();

-- Solo una mamita ACTIVA (aprobada) publica platitos
drop policy if exists "platos: la mamita crea los suyos" on public.dishes;
create policy "platos: la mamita crea los suyos" on public.dishes for insert
  with check (
    mamita_id = auth.uid()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'mamita' and p.estado_cuenta = 'activa')
  );

-- Reseñas: el supervisor puede ocultarlas; cualquiera puede reportarlas (no se borran solas)
alter table public.reviews add column if not exists oculta boolean not null default false;
alter table public.reviews add column if not exists reportada boolean not null default false;
alter table public.reviews add column if not exists motivo_reporte text not null default '';
drop policy if exists "reseñas: todos pueden leer" on public.reviews;
create policy "reseñas: todos pueden leer" on public.reviews for select using (not oculta or author_id = auth.uid() or public.es_admin());

-- Vistas públicas: el catálogo solo muestra mamitas activas; los platitos traen sus marcas del supervisor
drop view if exists public.dishes_view;
create view public.dishes_view as
select
  d.*,
  c.sold,
  c.reserved,
  greatest(d.portions - c.sold - c.reserved, 0) as available,
  p.full_name as mamita_name,
  p.zone      as mamita_zone,
  p.estado_cuenta as mamita_estado,
  (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.kind = 'mamita' and r.mamita_id = d.mamita_id) as mamita_rating,
  (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.kind = 'dish' and r.dish_id = d.id) as rating,
  (select count(*) from public.reviews r where r.dish_id = d.id and not r.oculta)::int as review_count
from public.dishes d
join public.profiles p on p.id = d.mamita_id
cross join lateral public.dish_counts(d.id) c;

drop view if exists public.mamitas_public;
create view public.mamitas_public as
select
  p.id, p.full_name, p.zone, p.public_zone_label, p.bio,
  case when p.show_home then p.home_description else '' end as home_description,
  case when p.show_home then p.home_photos else '{}'::text[] end as home_photos,
  p.avatar_url, p.yape_name, p.yape_phone, p.plin_name, p.plin_phone, p.lat, p.lng, p.house_rules,
  (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.kind = 'mamita' and r.mamita_id = p.id) as rating,
  (select count(*) from public.reviews r where r.kind = 'mamita' and r.mamita_id = p.id)::int as rating_count,
  (select count(*) from public.dishes d where d.mamita_id = p.id and not d.paused and not d.oculto_admin)::int as dish_count
from public.profiles p
where p.role = 'mamita' and p.estado_cuenta = 'activa';
grant select on public.dishes_view, public.mamitas_public to anon, authenticated;

-- Reglas que el servidor hace cumplir aunque alguien salte la app:
--   no se pide a una mamita que no está activa, ni un platito oculto; una cuenta suspendida no pide ni comenta
create or replace function public.validar_pedido_v6() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select estado_cuenta from public.profiles where id = new.mamita_id) is distinct from 'activa' then raise exception 'MAMITA_NO_DISPONIBLE'; end if;
  if (select estado_cuenta from public.profiles where id = new.comensal_id) = 'suspendida' then raise exception 'CUENTA_SUSPENDIDA'; end if;
  return new;
end $$;
drop trigger if exists trg_validar_pedido_v6 on public.orders;
create trigger trg_validar_pedido_v6 before insert on public.orders for each row execute function public.validar_pedido_v6();
drop trigger if exists trg_validar_evento_v6 on public.eventos;
create trigger trg_validar_evento_v6 before insert on public.eventos for each row execute function public.validar_pedido_v6();

create or replace function public.validar_item_v6() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_d public.dishes%rowtype;
begin
  select * into v_d from public.dishes where id = new.dish_id;
  if found and v_d.oculto_admin then raise exception 'PLATO_PAUSADO:%', v_d.name; end if;
  return new;
end $$;
drop trigger if exists trg_validar_item_v6 on public.order_items;
create trigger trg_validar_item_v6 before insert on public.order_items for each row execute function public.validar_item_v6();

create or replace function public.validar_autor_v6() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select estado_cuenta from public.profiles where id = new.author_id) = 'suspendida' then raise exception 'CUENTA_SUSPENDIDA'; end if;
  return new;
end $$;
drop trigger if exists trg_validar_autor_v6 on public.reviews;
create trigger trg_validar_autor_v6 before insert on public.reviews for each row execute function public.validar_autor_v6();

-- La mamita envía su registro para la ÚNICA revisión inicial
create or replace function public.enviar_registro_mamita() returns text
language plpgsql security definer set search_path = public as $$
declare v public.profiles%rowtype; v_falta text := ''; a record;
begin
  select * into v from public.profiles where id = auth.uid() for update;
  if v.role is distinct from 'mamita' then raise exception 'SOLO_MAMITAS'; end if;
  if v.estado_cuenta not in ('en_registro','observada') then raise exception 'REGISTRO_YA_ENVIADO'; end if;
  if length(trim(v.full_name)) < 5 then v_falta := 'nombre';
  elsif coalesce(v.avatar_url,'') = '' then v_falta := 'foto';
  elsif v.birth_date is null then v_falta := 'fecha_nacimiento';
  elsif v.birth_date > (public.lima_today() - interval '18 years')::date then raise exception 'MAMITA_MENOR_DE_EDAD';
  elsif v.birth_date < (public.lima_today() - interval '100 years')::date then v_falta := 'fecha_nacimiento';
  elsif coalesce(v.zone,'') = '' then v_falta := 'zona';
  elsif length(trim(coalesce(v.bio,''))) < 20 then v_falta := 'presentacion';
  elsif coalesce(v.yape_phone,'') !~ '^9\d{8}$' and coalesce(v.plin_phone,'') !~ '^9\d{8}$' then v_falta := 'cobro';
  elsif greatest(length(trim(coalesce(v.yape_name,''))), length(trim(coalesce(v.plin_name,'')))) < 3 then v_falta := 'titular';
  elsif length(trim(coalesce(v.home_description,''))) < 10 then v_falta := 'cocina';
  end if;
  if v_falta <> '' then raise exception 'REGISTRO_INCOMPLETO:%', v_falta; end if;
  update public.profiles set estado_cuenta = 'en_revision', registro_enviado_at = now(), revision_nota = '' where id = v.id;
  for a in select id from public.profiles where role = 'admin' loop
    perform public.notify(a.id, '👩‍🍳 Nueva mamita por revisar', v.full_name || ' envió su registro. Revísalo en «Mamitas → Pendientes».', null, 'admin_revision');
  end loop;
  return 'en_revision';
end $$;

-- Supervisor: cambiar el estado de una cuenta (aprobar, pedir correcciones, suspender, reactivar)
create or replace function public.admin_cuenta_estado(p_id uuid, p_estado text, p_nota text default '') returns void
language plpgsql security definer set search_path = public as $$
declare v public.profiles%rowtype; v_nota text := left(trim(coalesce(p_nota,'')), 300);
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  select * into v from public.profiles where id = p_id for update;
  if not found or v.role = 'admin' then raise exception 'CUENTA_NO_EXISTE'; end if;
  if p_estado not in ('activa','observada','suspendida') or (v.role = 'comensal' and p_estado = 'observada') then raise exception 'ESTADO_INVALIDO'; end if;
  if p_estado in ('observada','suspendida') and length(v_nota) < 5 then raise exception 'FALTA_MOTIVO'; end if;
  if p_estado = 'activa' and v.role = 'mamita' and v.estado_cuenta = 'en_registro' then raise exception 'REGISTRO_SIN_ENVIAR'; end if;
  update public.profiles set estado_cuenta = p_estado, revision_nota = case when p_estado = 'activa' then '' else v_nota end,
         aprobada_at = case when p_estado = 'activa' and aprobada_at is null and v.role = 'mamita' then now() else aprobada_at end
   where id = p_id;
  perform public.log_admin(case p_estado when 'activa' then case when v.estado_cuenta in ('en_revision','observada') then 'aprobar_mamita' else 'reactivar_cuenta' end
                                         when 'observada' then 'pedir_correcciones' else 'suspender_cuenta' end,
                           v.full_name || ' (' || v.role || ')', jsonb_build_object('antes', v.estado_cuenta, 'ahora', p_estado, 'nota', v_nota));
  if p_estado = 'activa' and v.role = 'mamita' and v.estado_cuenta in ('en_revision','observada') then
    perform public.notify(p_id, '🎉 ¡Ya eres parte de MAMAYS!', 'Tu cuenta está activa. Publica tu primer platito 🍲', null, 'cuenta_aprobada');
  elsif p_estado = 'activa' then
    perform public.notify(p_id, 'Tu cuenta está activa otra vez', '¡Qué bueno tenerte de vuelta!', null, 'cuenta_activa');
  elsif p_estado = 'observada' then
    perform public.notify(p_id, '✏️ Falta un detallito en tu registro', v_nota, null, 'cuenta_observada');
  else
    perform public.notify(p_id, 'Tu cuenta fue suspendida', v_nota || ' Si crees que es un error, escríbenos.', null, 'cuenta_suspendida');
  end if;
end $$;

-- Supervisor: ocultar / mostrar / destacar / eliminar platitos
create or replace function public.admin_plato(p_id uuid, p_accion text, p_nota text default '') returns void
language plpgsql security definer set search_path = public as $$
declare v public.dishes%rowtype; v_nota text := left(trim(coalesce(p_nota,'')), 200);
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  select * into v from public.dishes where id = p_id for update;
  if not found then raise exception 'PLATO_NO_EXISTE'; end if;
  if p_accion = 'ocultar' then
    if length(v_nota) < 5 then raise exception 'FALTA_MOTIVO'; end if;
    update public.dishes set oculto_admin = true, oculto_nota = v_nota, destacado = false where id = p_id;
    perform public.notify(v.mamita_id, 'MAMAYS ocultó tu platito «' || v.name || '»', v_nota, null, 'plato_oculto');
  elsif p_accion = 'mostrar' then
    update public.dishes set oculto_admin = false, oculto_nota = '' where id = p_id;
    perform public.notify(v.mamita_id, 'Tu platito «' || v.name || '» ya se ve otra vez', '¡A cocinar! 🍲', null, 'plato_visible');
  elsif p_accion = 'destacar' then
    if v.oculto_admin then raise exception 'PLATO_OCULTO'; end if;
    update public.dishes set destacado = true where id = p_id;
    perform public.notify(v.mamita_id, '⭐ ¡Tu platito «' || v.name || '» está destacado!', 'Ahora aparece en «Destacados» del inicio.', null, 'plato_destacado');
  elsif p_accion = 'quitar_destacado' then
    update public.dishes set destacado = false where id = p_id;
  elsif p_accion = 'eliminar' then
    if exists (select 1 from public.order_items where dish_id = p_id) then raise exception 'PLATO_CON_PEDIDOS'; end if;
    delete from public.dishes where id = p_id;
  else raise exception 'ACCION_INVALIDA'; end if;
  perform public.log_admin('plato_' || p_accion, v.name || ' · ' || coalesce((select full_name from public.profiles where id = v.mamita_id), ''), jsonb_build_object('nota', v_nota));
end $$;

-- Reportar una reseña (cualquier usuario) y moderarla (supervisor)
create or replace function public.reportar_resena(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'NO_AUTENTICADO'; end if;
  if length(trim(coalesce(p_motivo,''))) < 3 then raise exception 'FALTA_MOTIVO'; end if;
  update public.reviews set reportada = true, motivo_reporte = left(trim(p_motivo), 200) where id = p_id and not oculta;
  if not found then raise exception 'RESENA_NO_EXISTE'; end if;
end $$;

create or replace function public.admin_resena(p_id uuid, p_accion text) returns void
language plpgsql security definer set search_path = public as $$
declare v public.reviews%rowtype;
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  select * into v from public.reviews where id = p_id for update;
  if not found then raise exception 'RESENA_NO_EXISTE'; end if;
  if p_accion = 'ocultar' then update public.reviews set oculta = true, reportada = false where id = p_id;
  elsif p_accion = 'mostrar' then update public.reviews set oculta = false where id = p_id;
  elsif p_accion = 'descartar' then update public.reviews set reportada = false, motivo_reporte = '' where id = p_id;
  else raise exception 'ACCION_INVALIDA'; end if;
  perform public.log_admin('resena_' || p_accion, v.author_name || ': «' || left(v.body, 60) || '»', jsonb_build_object('motivo', v.motivo_reporte));
end $$;

-- Banners y promociones del inicio
create table if not exists public.banners (
  id         uuid primary key default gen_random_uuid(),
  titulo     text not null check (length(titulo) between 3 and 70),
  texto      text not null default '' check (length(texto) <= 140),
  imagen     text not null default '',
  boton      text not null default 'Ver platitos' check (length(boton) <= 24),
  destino    text not null default 'platos' check (destino in ('platos','eventos','monedas','favoritos')),
  publico    text not null default 'comensal' check (publico in ('comensal','mamita')),
  activo     boolean not null default true,
  orden      int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.banners enable row level security;
drop policy if exists banners_ver on public.banners;
create policy banners_ver on public.banners for select using (activo or public.es_admin());
insert into public.banners(titulo, texto, boton, destino, orden)
select 'Hoy se come rico, como en casa ❤️', 'Platitos caseros de las mamitas de Puno, recién hechos.', 'Ver platitos', 'platos', 1
where not exists (select 1 from public.banners);

create or replace function public.admin_guardar_banner(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := nullif(p->>'id','')::uuid;
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  if v_id is null then
    insert into public.banners(titulo, texto, imagen, boton, destino, publico, activo, orden)
    values (trim(p->>'titulo'), trim(coalesce(p->>'texto','')), coalesce(p->>'imagen',''), coalesce(nullif(trim(p->>'boton'),''), 'Ver platitos'),
            coalesce(p->>'destino','platos'), coalesce(p->>'publico','comensal'), coalesce((p->>'activo')::boolean, true), coalesce((p->>'orden')::int, 0))
    returning id into v_id;
  else
    update public.banners set titulo = trim(p->>'titulo'), texto = trim(coalesce(p->>'texto','')), imagen = coalesce(p->>'imagen',''),
           boton = coalesce(nullif(trim(p->>'boton'),''), 'Ver platitos'), destino = coalesce(p->>'destino','platos'), publico = coalesce(p->>'publico','comensal'),
           activo = coalesce((p->>'activo')::boolean, true), orden = coalesce((p->>'orden')::int, 0)
     where id = v_id;
    if not found then raise exception 'BANNER_NO_EXISTE'; end if;
  end if;
  perform public.log_admin('banner_guardar', trim(p->>'titulo'), p - 'imagen');
  return v_id;
end $$;

create or replace function public.admin_borrar_banner(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_t text;
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  delete from public.banners where id = p_id returning titulo into v_t;
  if v_t is null then raise exception 'BANNER_NO_EXISTE'; end if;
  perform public.log_admin('banner_borrar', v_t, '{}'::jsonb);
end $$;

-- Premios de monedas (crear, editar, activar/desactivar) y regla de monedas
drop policy if exists "premios: todos los ven" on public.rewards;
create policy "premios: todos los ven" on public.rewards for select using (active or public.es_admin());
create or replace function public.admin_guardar_premio(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare v_id text := coalesce(nullif(trim(p->>'id'),''), 'p' || substr(md5(random()::text), 1, 8));
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  if length(trim(coalesce(p->>'name',''))) < 3 or coalesce((p->>'cost')::int, 0) < 1 or coalesce((p->>'cost')::int, 0) > 10000 then raise exception 'PREMIO_INVALIDO'; end if;
  if coalesce(p->>'kind','') not in ('descuento','delivery_gratis','obsequio') or coalesce(p->>'role','') not in ('comensal','mamita') then raise exception 'PREMIO_INVALIDO'; end if;
  if p->>'kind' = 'descuento' and not (coalesce((p->>'value')::numeric, 0) between 1 and 50) then raise exception 'PREMIO_INVALIDO'; end if;
  insert into public.rewards(id, role, name, description, cost, kind, value, active, sort)
  values (v_id, p->>'role', trim(p->>'name'), trim(coalesce(p->>'description','')), (p->>'cost')::int, p->>'kind',
          case when p->>'kind' = 'descuento' then (p->>'value')::numeric else 0 end, coalesce((p->>'active')::boolean, true), coalesce((p->>'sort')::int, 9))
  on conflict (id) do update set role = excluded.role, name = excluded.name, description = excluded.description, cost = excluded.cost,
     kind = excluded.kind, value = excluded.value, active = excluded.active, sort = excluded.sort;
  perform public.log_admin('premio_guardar', trim(p->>'name'), p);
  return v_id;
end $$;

create or replace function public.admin_set_monedas(p_por_sol numeric, p_bono int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  if not (p_por_sol between 0 and 10) or not (p_bono between 0 and 500) then raise exception 'REGLA_MONEDAS_INVALIDA'; end if;
  update public.app_config set monedas_por_sol = p_por_sol, bono_primera_compra = p_bono where id = 1;
end $$;

-- Avisos masivos del supervisor (a comensales, a mamitas o a todos)
create or replace function public.admin_enviar_aviso(p_publico text, p_titulo text, p_cuerpo text) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  if p_publico not in ('comensal','mamita','todos') then raise exception 'PUBLICO_INVALIDO'; end if;
  if length(trim(coalesce(p_titulo,''))) < 3 or length(p_titulo) > 80 or length(coalesce(p_cuerpo,'')) > 300 then raise exception 'AVISO_INVALIDO'; end if;
  insert into public.notifications(user_id, title, body, kind)
  select id, '📢 ' || trim(p_titulo), trim(coalesce(p_cuerpo,'')), 'aviso_mamays' from public.profiles
   where role in ('comensal','mamita') and (p_publico = 'todos' or role = p_publico) and estado_cuenta <> 'suspendida';
  get diagnostics n = row_count;
  perform public.log_admin('aviso_enviar', trim(p_titulo), jsonb_build_object('publico', p_publico, 'personas', n, 'texto', p_cuerpo));
  return n;
end $$;

-- Todo lo que necesita el panel del supervisor (solo admin)
create or replace function public.admin_supervisor() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  return jsonb_build_object(
    'mamitas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'full_name', p.full_name, 'email', p.email, 'phone', p.phone, 'zone', p.zone, 'avatar_url', p.avatar_url,
        'birth_date', p.birth_date, 'bio', p.bio, 'home_description', p.home_description, 'home_photos', to_jsonb(p.home_photos), 'house_rules', to_jsonb(p.house_rules),
        'public_zone_label', p.public_zone_label, 'address', p.address,
        'yape_name', p.yape_name, 'yape_phone', p.yape_phone, 'plin_name', p.plin_name, 'plin_phone', p.plin_phone,
        'estado_cuenta', p.estado_cuenta, 'revision_nota', p.revision_nota, 'registro_enviado_at', p.registro_enviado_at, 'aprobada_at', p.aprobada_at,
        'created_at', p.created_at, 'lat', p.lat, 'lng', p.lng,
        'rating', (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.kind = 'mamita' and r.mamita_id = p.id),
        'rating_count', (select count(*) from public.reviews r where r.kind = 'mamita' and r.mamita_id = p.id),
        'platos', (select count(*) from public.dishes d where d.mamita_id = p.id and not d.oculto_admin),
        'pedidos', (select count(*) from public.orders o where o.mamita_id = p.id and o.status not in ('reservado','expirado')),
        'ventas', (select coalesce(sum(o.subtotal), 0) from public.orders o where o.mamita_id = p.id and o.status = 'entregado')
      ) order by p.created_at desc) from public.profiles p where p.role = 'mamita'), '[]'::jsonb),
    'comensales', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'full_name', p.full_name, 'email', p.email, 'phone', p.phone, 'zone', p.zone, 'address', p.address,
        'rango_edad', p.rango_edad, 'allergies', to_jsonb(p.allergies), 'estado_cuenta', p.estado_cuenta, 'revision_nota', p.revision_nota, 'created_at', p.created_at,
        'pedidos', (select count(*) from public.orders o where o.comensal_id = p.id and o.status = 'entregado'),
        'cancelados', (select count(*) from public.orders o where o.comensal_id = p.id and o.status in ('cancelado','rechazado')),
        'gastado', (select coalesce(sum(o.total), 0) from public.orders o where o.comensal_id = p.id and o.status = 'entregado'),
        'favoritos', (select count(*) from public.favorites f where f.user_id = p.id),
        'monedas', (select coalesce(sum(l.delta), 0) from public.points_ledger l where l.user_id = p.id)
      ) order by p.created_at desc) from public.profiles p where p.role = 'comensal'), '[]'::jsonb),
    'platos', coalesce((select jsonb_agg(jsonb_build_object(
        'id', d.id, 'name', d.name, 'mamita_id', d.mamita_id, 'mamita_name', p.full_name, 'price', d.price, 'photo', coalesce(d.photos[1], ''),
        'category', d.category, 'paused', d.paused, 'oculto_admin', d.oculto_admin, 'oculto_nota', d.oculto_nota, 'destacado', d.destacado, 'created_at', d.created_at,
        'rating', (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.kind = 'dish' and r.dish_id = d.id),
        'vendidos', (select coalesce(sum(i.qty), 0) from public.order_items i join public.orders o on o.id = i.order_id where i.dish_id = d.id and o.status = 'entregado')
      ) order by d.created_at desc) from public.dishes d join public.profiles p on p.id = d.mamita_id), '[]'::jsonb),
    'resenas', coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
        select jsonb_build_object('id', r.id, 'kind', r.kind, 'rating', r.rating, 'body', r.body, 'reply', r.reply, 'author_name', r.author_name,
          'mamita_name', p.full_name, 'dish_name', d.name, 'verified', r.verified, 'oculta', r.oculta, 'reportada', r.reportada,
          'motivo_reporte', r.motivo_reporte, 'created_at', r.created_at) x
          from public.reviews r join public.profiles p on p.id = r.mamita_id left join public.dishes d on d.id = r.dish_id
         where coalesce(r.moderacion, 'aprobado') = 'aprobado'
         order by r.reportada desc, r.created_at desc limit 300) t), '[]'::jsonb),
    'banners', coalesce((select jsonb_agg(to_jsonb(b) order by b.orden, b.created_at) from public.banners b), '[]'::jsonb),
    'premios', coalesce((select jsonb_agg(to_jsonb(w) order by w.role, w.sort) from public.rewards w), '[]'::jsonb),
    'monedas', (select jsonb_build_object('por_sol', monedas_por_sol, 'bono_primera', bono_primera_compra) from public.app_config where id = 1),
    'log', coalesce((select jsonb_agg(to_jsonb(l) order by l.created_at desc) from (select * from public.admin_log order by created_at desc limit 200) l), '[]'::jsonb)
  );
end $$;

-- Pedidos del panel con todo el detalle (delivery, pago, ubicación, historial)
create or replace function public.admin_pedidos_detalle(p_desde timestamptz, p_hasta timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', o.id, 'delivery_km', o.delivery_km, 'delivery_address', o.delivery_address, 'delivery_lat', o.delivery_lat, 'delivery_lng', o.delivery_lng,
    'receiver_name', o.receiver_name, 'receiver_phone', o.receiver_phone, 'paid_at', o.paid_at, 'payment_id', o.payment_id,
    'voucher', o.voucher_url <> '', 'history', o.history, 'notes', o.notes, 'pickup_lat', o.pickup_lat, 'pickup_lng', o.pickup_lng,
    'mamita_lat', m.lat, 'mamita_lng', m.lng, 'aviso_salida_at', o.aviso_salida_at, 'llegada_at', o.llegada_at
  )) from public.orders o join public.profiles m on m.id = o.mamita_id where o.created_at >= p_desde and o.created_at < p_hasta), '[]'::jsonb);
end $$;

-- Banners activos para el inicio
create or replace function public.banners_activos(p_publico text default 'comensal') returns setof public.banners
language sql stable security definer set search_path = public as $$
  select * from public.banners where activo and publico = p_publico order by orden, created_at;
$$;

-- el restablecimiento de contraseñas también queda en el historial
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
    select id into v_uid from public.profiles where lower(email) like '%+cel' || v_cel || '@%' limit 1;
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
  perform public.log_admin('restablecer_clave', (select full_name || ' (' || role || ')' from public.profiles where id = v_uid), '{}'::jsonb);
  select full_name, role, email into r from public.profiles where id = v_uid;
  return jsonb_build_object('nombre', r.full_name, 'rol', r.role, 'ingresa_con', case when r.email like '%+cel%' then 'celular' else r.email end);
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.enviar_registro_mamita()', 'public.admin_cuenta_estado(uuid, text, text)', 'public.admin_plato(uuid, text, text)',
    'public.reportar_resena(uuid, text)', 'public.admin_resena(uuid, text)', 'public.admin_guardar_banner(jsonb)', 'public.admin_borrar_banner(uuid)',
    'public.admin_guardar_premio(jsonb)', 'public.admin_set_monedas(numeric, int)', 'public.admin_enviar_aviso(text, text, text)',
    'public.admin_supervisor()', 'public.admin_pedidos_detalle(timestamptz, timestamptz)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  grant execute on function public.banners_activos(text) to anon, authenticated;
  -- las políticas que leen visitantes sin sesión (reseñas, banners) preguntan si es admin: responde «no»
  grant execute on function public.es_admin() to anon, authenticated;
end $$;


-- =====================================================================
-- MAMAYS v7.0
--  · Pedidos abiertos todo el tiempo (sin cierre de las 10:00).
--  · Pagos: TODOS al número de MAMAYS (+51 982 377 173, cuenta Plin; también desde Yape), con captura y código.
--  · Delivery con aliados (Nodo Delivery / DeliBoy) y tarifa por zona.
--  · La mamita ya no registra número de cobro.
--  · Comisión: MAMAYS retiene el 15 % del precio de los platitos; la mamá recibe el 85 %.
--  · El delivery del aliado se paga DIRECTO al número del aliado (fuera del pago a MAMAYS).
--  · Rol REPARTIDOR ALIADO: toma pedidos «Listo para recoger», marca «Recogí» y «Entregué» (hora + ubicación).
--  reglas_v7 = true activa estas reglas (las pruebas antiguas la ponen en false).
-- =====================================================================
alter table public.app_config add column if not exists reglas_v7 boolean not null default true;
update public.app_config set cierre_modo = 'abierto' where id = 1 and cierre_modo <> 'abierto';

create or replace function public.pedidos_abiertos()
returns boolean language sql stable security definer set search_path = public as $$
  select case when coalesce(c.reglas_v7, true) then true
              else case c.cierre_modo
                     when 'abierto' then true
                     when 'cerrado' then false
                     else (public.ahora() at time zone c.zona_horaria)::time < c.hora_cierre
                   end end
    from public.app_config c where c.id = 1
$$;

alter table public.orders  add column if not exists codigo_pago text not null default '';
alter table public.eventos add column if not exists codigo_pago text not null default '';
alter table public.orders  add column if not exists delivery_aliado text not null default '';
alter table public.orders  add column if not exists delivery_zona text not null default '';
alter table public.orders  add column if not exists delivery_zona_detectada text not null default '';
-- v7: el comensal le paga el delivery DIRECTO al aliado (a su número), aparte del pago a MAMAYS
alter table public.orders  add column if not exists delivery_pago_directo boolean not null default false;

-- v7: el cupón «Delivery gratis» ahora devuelve el costo del delivery como descuento en los platitos
update public.rewards set description = 'MAMAYS te devuelve el costo del delivery como descuento en tus platitos (el delivery se paga al aliado).'
 where id = 'delivery' and description = 'No pagas el delivery en tu próximo pedido.';

-- v7: COMISIÓN = 15 % del precio de los platitos (MAMAYS retiene el 15 %, la mamá recibe el 85 %).
-- El delivery no entra en el 15 % ni en el abono a la mamá. Lo ajusta el admin con admin_set_comision (%).
update public.app_config set comision_pct = 15 where id = 1 and reglas_v7 and comision_pct = 2;
create or replace function public.comision_v7() returns trigger
language plpgsql set search_path = public as $$
declare v_pct numeric; v7 boolean;
begin
  select comision_pct, coalesce(reglas_v7, true) into v_pct, v7 from public.app_config where id = 1;
  if not v7 or new.comision is null then return new; end if;
  if tg_op = 'UPDATE' then
    if new.comision is not distinct from old.comision and new.subtotal is not distinct from old.subtotal then return new; end if;
  end if;
  new.comision := round(new.subtotal * coalesce(v_pct, 15) / 100, 2);
  return new;
end $$;
drop trigger if exists orders_comision_v7 on public.orders;
create trigger orders_comision_v7 before insert or update of comision, subtotal on public.orders
  for each row execute function public.comision_v7();
drop trigger if exists eventos_comision_v7 on public.eventos;
create trigger eventos_comision_v7 before insert or update of comision, subtotal on public.eventos
  for each row execute function public.comision_v7();

-- Tarifario de los aliados de delivery por zona (S/). null = ese aliado no llega a esa zona.
--  Nodo Delivery: Naranja 7 · Verde 8 · Azul 9 · Amarilla 10
--  DeliBoy:       base urbana 8 (Naranja/Verde) · zonas altas 10 (Azul/Amarilla) · muy alejadas 20
create or replace function public.tarifa_aliado(p_aliado text, p_zona text) returns numeric
language sql immutable set search_path = public as $$
  select (case p_aliado
    when 'nodo' then case p_zona when 'naranja' then 7 when 'verde' then 8 when 'azul' then 9 when 'amarilla' then 10 end
    when 'deliboy' then case p_zona when 'naranja' then 8 when 'verde' then 8 when 'azul' then 10 when 'amarilla' then 10 when 'muy_alejada' then 20 end
  end)::numeric
$$;
grant execute on function public.tarifa_aliado(text, text) to anon, authenticated;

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
  v_q        record;      -- v5.0: delivery por distancia
  v7         boolean := coalesce((select reglas_v7 from public.app_config where id = 1), true);
  v_aliado   text := coalesce(p->>'aliado', '');
  v_zona     text := coalesce(p->>'zona', '');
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
  -- v7.0: todos los pagos llegan al único número de MAMAYS, y solo por Plin
  if v7 and v_pay <> 'plin_manual' then raise exception 'PAGO_SOLO_PLIN_MAMAYS'; end if;
  -- v7.0: el delivery lo hace un aliado (Nodo Delivery o DeliBoy) y se cobra según la zona
  if v7 and v_mode = 'delivery' then
    if v_aliado not in ('nodo','deliboy') then raise exception 'ELIGE_ALIADO_DELIVERY'; end if;
    if v_zona not in ('naranja','verde','azul','amarilla','muy_alejada') then raise exception 'ELIGE_ZONA_DELIVERY'; end if;
    if public.tarifa_aliado(v_aliado, v_zona) is null then raise exception 'ALIADO_SIN_COBERTURA'; end if;
  end if;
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

  -- v5.0: DELIVERY AUTOMÁTICO por distancia (tabla de tarifas de MAMAYS). Si hay ubicación de entrega,
  -- manda la distancia (cotización de la ruta real o, si no hay, cálculo del servidor); si no, el costo del plato.
  if v7 and v_mode = 'delivery' then
    v_deliv := public.tarifa_aliado(v_aliado, v_zona);
    update public.orders set delivery_aliado = v_aliado, delivery_zona = v_zona,
           delivery_zona_detectada = case when coalesce(p->>'zona_detectada','') in ('naranja','verde','azul','amarilla','muy_alejada','') then coalesce(p->>'zona_detectada','') else '' end
     where id = v_order;
  elsif v_mode = 'delivery' then
    select * into v_q from public.costo_delivery_pedido(v_mamita.id, v_dlat, v_dlng, nullif(p->>'cotizacion','')::uuid);
    if v_q.fuera then raise exception 'FUERA_DE_ZONA'; end if;
    if v_q.costo is not null then
      v_deliv := v_q.costo;
      update public.orders set delivery_km = v_q.km where id = v_order;
    end if;
  end if;

  -- Cupón de monedas Mamays (descuento o delivery gratis)
  if nullif(p->>'coupon','') is not null then
    select * into v_cup from public.redemptions where id = (p->>'coupon')::uuid and user_id = v_uid for update;
    if not found or v_cup.status <> 'activo' or v_cup.kind not in ('descuento','delivery_gratis') then raise exception 'CUPON_INVALIDO'; end if;
    if v_cup.kind = 'delivery_gratis' then
      if v_mode <> 'delivery' then raise exception 'CUPON_SOLO_DELIVERY'; end if;
      -- v7: el delivery se paga directo al aliado; MAMAYS devuelve ese monto como descuento en los platitos
      v_desc := case when v7 then least(v_deliv, v_sub) else v_deliv end;
    else
      v_desc := least(v_cup.value, v_sub);
    end if;
    update public.redemptions set status = 'usado', order_id = v_order, used_at = now() where id = v_cup.id;
  end if;

  if v_mode = 'en_casa' then
    update public.orders set house_rules = v_mamita.house_rules where id = v_order;
  end if;

  -- v7: el delivery del aliado se paga DIRECTO al aliado (no entra al pago a MAMAYS, ni al 15 %, ni al abono de la mamá)
  update public.orders set subtotal = v_sub, delivery_cost = v_deliv, discount = v_desc,
         coupon_id = case when v_desc > 0 or v_cup.id is not null then v_cup.id end,
         delivery_pago_directo = (v7 and v_mode = 'delivery'),
         -- v7: tramo de distancia (1: hasta 2 km · 2: de 2 a 4 km · 3: más de 4 km · 4: muy alejada) y tarifa del aliado, en columnas aparte
         tramo = case when v7 and v_mode = 'delivery' then case v_zona when 'naranja' then 1 when 'verde' then 2 when 'azul' then 3 when 'amarilla' then 3 when 'muy_alejada' then 4 end end,
         tarifa_delivery = case when v7 and v_mode = 'delivery' then v_deliv else 0 end,
         total = v_sub - v_desc + case when v7 and v_mode = 'delivery' then 0 else v_deliv end
   where id = v_order;

  if v_status = 'enviado' then
    perform public.notify(v_mamita.id, '¡Nuevo pedido!', v_me.full_name || ' pidió (' || v_code || '), pago en efectivo.', v_order);
  end if;

  return v_order;
end $$;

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
  -- v7.0: con el pago único a MAMAYS, un solo Plin sirve para los pedidos de varias mamitas
  if v_n > 1 and p->>'payment_method' in ('yape_manual','plin_manual')
     and not coalesce((select reglas_v7 from public.app_config where id = 1), true) then raise exception 'YAPE_MANUAL_UNA_MAMITA'; end if;

  v_gid := case when v_n > 1 then gen_random_uuid() end;
  perform set_config('mamays.grupo', coalesce(v_gid::text, ''), true);
  for v_g in select * from jsonb_array_elements(v_groups) loop
    v_id := public.place_order((p - 'groups' - 'coupon')
              || jsonb_build_object('mamita_id', v_g->'mamita_id', 'items', v_g->'items', 'cotizacion', v_g->'cotizacion')
              || case when v_i = 0 and nullif(p->>'coupon','') is not null then jsonb_build_object('coupon', p->'coupon') else '{}'::jsonb end);
    v_ids := v_ids || to_jsonb(v_id::text);
    v_i := v_i + 1;
  end loop;
  perform set_config('mamays.grupo', '', true);
  return v_ids;
end $$;

drop function if exists public.submit_voucher(uuid, text);
create or replace function public.submit_voucher(p_order uuid, p_voucher text, p_codigo text default '')
returns void language plpgsql security definer set search_path = public as $$
declare v public.orders%rowtype;
  v7 boolean := coalesce((select reglas_v7 from public.app_config where id = 1), true);
  v_cod text := upper(regexp_replace(coalesce(p_codigo,''), '[^A-Za-z0-9]', '', 'g'));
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
  -- v7.0: además de la captura, el código de verificación/operación que muestra la constancia
  if v7 and length(v_cod) not between 3 and 20 then raise exception 'FALTA_CODIGO_PAGO'; end if;

  update public.orders
     set voucher_url = p_voucher, codigo_pago = v_cod, status = 'enviado', reserved_until = null,
         history = history || jsonb_build_array(jsonb_build_object('status','enviado','at',now()))
   where id = p_order;

  perform public.notify(v.mamita_id, '¡Nuevo pedido!',
    v.comensal_name || case when v7 then ' pagó a MAMAYS (Yape/Plin)' else ' pagó con ' || case when v.payment_method = 'plin_manual' then 'Plin' else 'Yape' end end
      || ' S/ ' || to_char(v.total,'FM9990.00') || ' (' || v.code || ')'
      || case when v_cod <> '' then '. Código de operación: ' || v_cod else '' end || '. Revisa la constancia.', p_order);
end $$;

grant execute on function public.submit_voucher(uuid, text, text) to authenticated;
revoke execute on function public.submit_voucher(uuid, text, text) from public, anon;

create or replace function public.evento_estado(p_id uuid, p_status text, p_extra jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v public.eventos%rowtype; ok boolean := false; v_msg text;
  v7 boolean := coalesce((select reglas_v7 from public.app_config where id = 1), true);
  v_cod text := upper(regexp_replace(coalesce(p_extra->>'codigo',''), '[^A-Za-z0-9]', '', 'g'));
begin
  select * into v from public.eventos where id = p_id for update;
  if not found then raise exception 'EVENTO_NO_EXISTE'; end if;
  if v.mamita_id = auth.uid() then
    ok := (v.status = 'solicitado' and p_status in ('aceptado','rechazado'))
       or (v.status in ('aceptado','pago_enviado') and p_status = 'pagado')
       or (v.status = 'pagado' and p_status = 'realizado');
  elsif v.comensal_id = auth.uid() then
    ok := (v.status in ('solicitado','aceptado') and p_status = 'cancelado')
       or (v.status = 'aceptado' and p_status = 'pago_enviado');
  end if;
  if not ok then raise exception 'TRANSICION_NO_PERMITIDA'; end if;
  if p_status = 'pago_enviado' then
    if coalesce(p_extra->>'payment_method','') not in ('yape_manual','plin_manual') or length(coalesce(p_extra->>'voucher','')) < 5 then raise exception 'FALTA_CONSTANCIA'; end if;
    if v7 and p_extra->>'payment_method' <> 'plin_manual' then raise exception 'PAGO_SOLO_PLIN_MAMAYS'; end if;
    if v7 and length(v_cod) not between 3 and 20 then raise exception 'FALTA_CODIGO_PAGO'; end if;
  end if;
  update public.eventos set status = p_status,
         motivo = case when p_status in ('rechazado','cancelado') then left(coalesce(p_extra->>'motivo',''), 200) else motivo end,
         payment_method = case when p_status = 'pago_enviado' then p_extra->>'payment_method' else payment_method end,
         voucher_url = case when p_status = 'pago_enviado' then p_extra->>'voucher' else voucher_url end,
         codigo_pago = case when p_status = 'pago_enviado' then v_cod else codigo_pago end,
         paid_at = case when p_status = 'pagado' then now() else paid_at end,
         history = history || jsonb_build_array(jsonb_build_object('status', p_status, 'at', now()))
   where id = p_id;
  v_msg := case p_status
    when 'aceptado' then '¡' || v.mamita_name || ' aceptó tu evento! Ya puedes pagar el total: S/ ' || to_char(v.total, 'FM999990.00') || '.'
    when 'rechazado' then v.mamita_name || ' no podrá atender tu evento esta vez. ' || coalesce(p_extra->>'motivo','')
    when 'pagado' then 'La mamita confirmó tu pago. ¡Tu evento está asegurado! 🎉'
    when 'realizado' then '¡Gracias por celebrar con MAMAYS! ❤️'
    else null end;
  if p_status in ('cancelado','pago_enviado') then
    perform public.notify(v.mamita_id, case when p_status = 'cancelado' then 'Evento cancelado' else '💸 Te enviaron el pago de un evento' end,
      v.comensal_name || case when p_status = 'cancelado' then ' canceló el evento ' else ' envió la constancia del evento ' end || v.code || '.', null, 'evento');
  elsif v_msg is not null then
    perform public.notify(v.comensal_id, '🎉 Tu evento ' || v.code, v_msg, null, 'evento');
  end if;
end $$;

create or replace function public.enviar_registro_mamita() returns text
language plpgsql security definer set search_path = public as $$
declare v public.profiles%rowtype; v_falta text := ''; a record;
  v7 boolean := coalesce((select reglas_v7 from public.app_config where id = 1), true);
begin
  select * into v from public.profiles where id = auth.uid() for update;
  if v.role is distinct from 'mamita' then raise exception 'SOLO_MAMITAS'; end if;
  if v.estado_cuenta not in ('en_registro','observada') then raise exception 'REGISTRO_YA_ENVIADO'; end if;
  if length(trim(v.full_name)) < 5 then v_falta := 'nombre';
  -- v7: la foto es opcional (no bloquea la creación de la cuenta)
  elsif not v7 and coalesce(v.avatar_url,'') = '' then v_falta := 'foto';
  elsif v.birth_date is null then v_falta := 'fecha_nacimiento';
  elsif v.birth_date > (public.lima_today() - interval '18 years')::date then raise exception 'MAMITA_MENOR_DE_EDAD';
  elsif v.birth_date < (public.lima_today() - interval '100 years')::date then v_falta := 'fecha_nacimiento';
  elsif coalesce(v.zone,'') = '' then v_falta := 'zona';
  elsif length(trim(coalesce(v.bio,''))) < 20 then v_falta := 'presentacion';
  -- v7.0: la mamita ya no registra un número de cobro: todos los pagos llegan al Plin de MAMAYS
  elsif not v7 and coalesce(v.yape_phone,'') !~ '^9\d{8}$' and coalesce(v.plin_phone,'') !~ '^9\d{8}$' then v_falta := 'cobro';
  elsif not v7 and greatest(length(trim(coalesce(v.yape_name,''))), length(trim(coalesce(v.plin_name,'')))) < 3 then v_falta := 'titular';
  elsif length(trim(coalesce(v.home_description,''))) < 10 then v_falta := 'cocina';
  end if;
  if v_falta <> '' then raise exception 'REGISTRO_INCOMPLETO:%', v_falta; end if;
  -- v7: sin espera — la cuenta queda ACTIVA al crearla; el equipo la ve y puede suspenderla si hace falta
  if v7 then
    update public.profiles set estado_cuenta = 'activa', registro_enviado_at = now(), aprobada_at = now(), revision_nota = '' where id = v.id;
    for a in select id from public.profiles where role = 'admin' loop
      perform public.notify(a.id, '👩‍🍳 Nueva mamita en MAMAYS', v.full_name || ' creó su cuenta. Puedes ver su perfil en «Mamitas».', null, 'admin_revision');
    end loop;
    return 'activa';
  end if;
  update public.profiles set estado_cuenta = 'en_revision', registro_enviado_at = now(), revision_nota = '' where id = v.id;
  for a in select id from public.profiles where role = 'admin' loop
    perform public.notify(a.id, '👩‍🍳 Nueva mamita por revisar', v.full_name || ' envió su registro. Revísalo en «Mamitas → Pendientes».', null, 'admin_revision');
  end loop;
  return 'en_revision';
end $$;

-- v7.0: el supervisor ve el código de verificación del Plin y el aliado/zona del delivery
create or replace function public.admin_pedidos_detalle(p_desde timestamptz, p_hasta timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', o.id, 'delivery_km', o.delivery_km, 'delivery_address', o.delivery_address, 'delivery_lat', o.delivery_lat, 'delivery_lng', o.delivery_lng,
    'receiver_name', o.receiver_name, 'receiver_phone', o.receiver_phone, 'paid_at', o.paid_at, 'payment_id', o.payment_id,
    'voucher', o.voucher_url <> '', 'history', o.history, 'notes', o.notes, 'pickup_lat', o.pickup_lat, 'pickup_lng', o.pickup_lng,
    'mamita_lat', m.lat, 'mamita_lng', m.lng, 'aviso_salida_at', o.aviso_salida_at, 'llegada_at', o.llegada_at,
    'codigo_pago', o.codigo_pago, 'delivery_aliado', o.delivery_aliado, 'delivery_zona', o.delivery_zona, 'delivery_zona_detectada', o.delivery_zona_detectada
  )) from public.orders o join public.profiles m on m.id = o.mamita_id where o.created_at >= p_desde and o.created_at < p_hasta), '[]'::jsonb);
end $$;

-- v7.0 · uso diario de la asistente «Ollita IA» (lo cuenta la Edge Function con la service_role)
create table if not exists public.ollita_uso (
  user_id uuid not null references public.profiles(id) on delete cascade,
  dia date not null,
  n int not null default 0,
  primary key (user_id, dia)
);
alter table public.ollita_uso enable row level security;
create or replace function public.ollita_contar_uso(p_user uuid, p_dia date) returns int
language sql security definer set search_path = public as $$
  insert into public.ollita_uso(user_id, dia, n) values (p_user, p_dia, 1)
  on conflict (user_id, dia) do update set n = public.ollita_uso.n + 1
  returning n;
$$;
revoke all on function public.ollita_contar_uso(uuid, date) from public, anon, authenticated;
grant execute on function public.ollita_contar_uso(uuid, date) to service_role;


-- =====================================================================
-- v7.0 · ROL REPARTIDOR ALIADO
--  · Se registra con su celular (elige su aliado: Nodo Delivery o DeliBoy) y el supervisor lo aprueba.
--  · Ve los pedidos «Listo para recoger» de SU aliado. «Tomar pedido» lo asigna (nadie más lo ve).
--  · Al tomarlo se libera la dirección y el teléfono del comensal mientras el pedido esté activo.
--  · «Recogí» → En camino (hora + ubicación; aviso de salida una sola vez).
--  · «Entregué» → Entregado (hora + ubicación; habilita la calificación). Solo después de «Recogí».
--  · «Reportar problema» alerta al equipo.
--  · La tarifa del delivery (tarifa_delivery) NO entra al 15 % de MAMAYS ni al 85 % de la mamá.
-- =====================================================================
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('comensal','mamita','admin','repartidor'));
alter table public.profiles add column if not exists aliado text not null default '';
alter table public.profiles add column if not exists placa text not null default '';

alter table public.orders add column if not exists repartidor_id     uuid references public.profiles(id) on delete set null;
alter table public.orders add column if not exists repartidor_nombre text not null default '';
alter table public.orders add column if not exists tomado_at         timestamptz;
alter table public.orders add column if not exists hora_recojo       timestamptz;
alter table public.orders add column if not exists ubicacion_recojo  jsonb;
alter table public.orders add column if not exists hora_entrega      timestamptz;
alter table public.orders add column if not exists ubicacion_entrega jsonb;
alter table public.orders add column if not exists tramo             smallint;
alter table public.orders add column if not exists tarifa_delivery   numeric(6,2) not null default 0;
create index if not exists orders_listos_aliado on public.orders (delivery_aliado, status) where repartidor_id is null;
create index if not exists orders_repartidor on public.orders (repartidor_id, status);

create table if not exists public.reportes_reparto (
  id            bigint generated always as identity primary key,
  order_id      uuid not null references public.orders(id) on delete cascade,
  repartidor_id uuid references public.profiles(id) on delete set null,
  motivo        text not null check (motivo in ('no_responde','direccion_incorrecta','no_esta_listo','otro')),
  nota          text not null default '',
  resuelto      boolean not null default false,
  created_at    timestamptz not null default now()
);
alter table public.reportes_reparto enable row level security;
drop policy if exists reportes_reparto_admin on public.reportes_reparto;
create policy reportes_reparto_admin on public.reportes_reparto for select to authenticated using (public.es_admin());

-- Los números con los que entran los repartidores: el de cada servicio aliado
create or replace function public.numeros_repartidor() returns text[] language sql immutable as $$
  select array['924666206', '994323818']
$$;
create or replace function public.aliado_de_numero(p_cel text) returns text language sql immutable as $$
  select case right(regexp_replace(coalesce(p_cel,''), '\D', '', 'g'), 9) when '924666206' then 'nodo' when '994323818' then 'deliboy' else '' end
$$;
create unique index if not exists profiles_repartidor_celular_unico on public.profiles (phone) where role = 'repartidor';

-- Alta: el repartidor se registra con rol «repartidor» y su aliado; queda «en revisión» hasta que el supervisor lo apruebe
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_role text := case when m->>'role' in ('mamita','repartidor') then m->>'role' else 'comensal' end;
  v_cel text := right(regexp_replace(coalesce(m->>'phone',''), '\D', '', 'g'), 9);
begin
  -- v7.0: el repartidor entra con el número de su servicio (Nodo Delivery o DeliBoy); otro número no puede ser repartidor
  if v_role = 'repartidor' and v_cel not in (select unnest(public.numeros_repartidor())) then raise exception 'REPARTIDOR_NUMERO_NO_AUTORIZADO'; end if;
  insert into public.profiles (
    id, role, full_name, email, phone, zone, address,
    allergies, other_allergies, preferences, avoid_foods,
    public_zone_label, bio, home_description, show_home, yape_name, yape_phone, estado_cuenta, aliado, placa
  ) values (
    new.id, v_role,
    coalesce(m->>'full_name',''), coalesce(new.email,''), case when v_role = 'repartidor' then v_cel else coalesce(m->>'phone','') end, coalesce(m->>'zone',''), coalesce(m->>'address',''),
    coalesce(array(select jsonb_array_elements_text(coalesce(m->'allergies','[]'::jsonb))), '{}'),
    coalesce(m->>'other_allergies',''), coalesce(m->>'preferences',''), coalesce(m->>'avoid_foods',''),
    coalesce(m->>'public_zone_label',''), coalesce(m->>'bio',''), coalesce(m->>'home_description',''),
    coalesce((m->>'show_home')::boolean, false), coalesce(m->>'yape_name',''), coalesce(m->>'yape_phone',''),
    case v_role when 'mamita' then 'en_registro' when 'repartidor' then 'en_revision' else 'activa' end,
    '',  -- el repartidor elige su servicio después de ingresar
    case when v_role = 'repartidor' then left(upper(trim(coalesce(m->>'placa',''))), 10) else '' end
  )
  on conflict (id) do nothing;
  return new;
end $$;

-- Nadie cambia su propio rol ni su aliado desde el perfil
create or replace function public.proteger_rol_aliado() returns trigger
language plpgsql set search_path = public as $$
begin
  -- (desde el editor SQL del equipo, sin sesión, sí se puede)
  if current_user in ('authenticated','anon') and not public.es_admin() and (new.role is distinct from old.role or new.aliado is distinct from old.aliado) then
    new.role := old.role; new.aliado := old.aliado;
  end if;
  return new;
end $$;
drop trigger if exists profiles_proteger_rol_aliado on public.profiles;
create trigger profiles_proteger_rol_aliado before update on public.profiles for each row execute function public.proteger_rol_aliado();

-- Repartidor activo que llama (o error)
create or replace function public.repartidor_yo() returns public.profiles
language plpgsql stable security definer set search_path = public as $$
declare v public.profiles%rowtype;
begin
  select * into v from public.profiles where id = auth.uid();
  if not found or v.role <> 'repartidor' then raise exception 'SOLO_REPARTIDOR'; end if;
  if v.estado_cuenta <> 'activa' then raise exception 'REPARTIDOR_NO_ACTIVO'; end if;
  return v;
end $$;
revoke all on function public.repartidor_yo() from public, anon;

-- Seudónimo de la mamá para el repartidor: «Mamá Juana M.»
create or replace function public.seudonimo_mamita(p_nombre text) returns text language sql immutable as $$
  select 'Mamá ' || split_part(trim(p_nombre), ' ', 1)
         || case when split_part(trim(p_nombre), ' ', 2) <> '' then ' ' || left(split_part(trim(p_nombre), ' ', 2), 1) || '.' else '' end
$$;

-- ¿Entregado a tiempo? (entre 12:30 y 1:30 p. m., hora de Perú)
create or replace function public.entrega_a_tiempo(p_hora timestamptz) returns boolean language sql immutable as $$
  select p_hora is not null and (p_hora at time zone 'America/Lima')::time between time '12:30' and time '13:30'
$$;

-- PESTAÑA 1 · Pedidos listos de MI aliado que nadie tomó (sin teléfono ni dirección del comensal)
create or replace function public.repartidor_pedidos_listos() returns jsonb
language plpgsql security definer set search_path = public as $$
declare yo public.profiles;
begin
  yo := public.repartidor_yo();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id, 'code', o.code, 'estado', o.status, 'puede_tomar', o.status = 'listo',
      'mamita', public.seudonimo_mamita(o.mamita_name),
      'zona_recojo', coalesce(nullif(m.public_zone_label, ''), m.zone),
      'zona_comensal', o.delivery_zona, 'zona_comensal_texto', coalesce(nullif(c.zone, ''), ''),
      'tramo', o.tramo, 'tarifa', o.tarifa_delivery, 'hora_limite', '12:30 a 1:30 p. m.',
      'platos', (select coalesce(sum(qty), 0) from public.order_items where order_id = o.id),
      'listo_at', o.hora_listo,
      -- RUTA PREVIA (aproximada: sin la dirección exacta del comensal hasta tomar el pedido)
      'km', public.km_aprox(coalesce(m.home_lat, m.lat), coalesce(m.home_lng, m.lng), o.delivery_lat, o.delivery_lng),
      'cocina_aprox', case when coalesce(m.home_lat, m.lat) is not null then jsonb_build_object('lat', round(coalesce(m.home_lat, m.lat)::numeric, 3), 'lng', round(coalesce(m.home_lng, m.lng)::numeric, 3)) end,
      'destino_aprox', case when o.delivery_lat is not null then jsonb_build_object('lat', round(o.delivery_lat::numeric, 2), 'lng', round(o.delivery_lng::numeric, 2)) end
    ) order by (o.status = 'listo') desc, o.created_at)
    from public.orders o join public.profiles m on m.id = o.mamita_id left join public.profiles c on c.id = o.comensal_id
    where o.status in ('aceptado','preparando','listo') and o.mode = 'delivery' and o.repartidor_id is null and o.delivery_aliado = yo.aliado
  ), '[]'::jsonb);
end $$;

-- «Tomar pedido»: lo asigna a este repartidor (solo uno a la vez; nadie más lo ve)
create or replace function public.repartidor_tomar(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare yo public.profiles; v public.orders%rowtype;
begin
  yo := public.repartidor_yo();
  if exists (select 1 from public.orders where repartidor_id = yo.id and status in ('listo','en_camino')) then raise exception 'YA_TIENES_PEDIDO'; end if;
  select * into v from public.orders where id = p_order for update;
  if not found then raise exception 'PEDIDO_NO_EXISTE'; end if;
  if v.repartidor_id is not null then raise exception 'PEDIDO_YA_TOMADO'; end if;
  if v.status <> 'listo' or v.mode <> 'delivery' or v.delivery_aliado <> yo.aliado then raise exception 'PEDIDO_NO_DISPONIBLE'; end if;
  update public.orders set repartidor_id = yo.id, repartidor_nombre = yo.full_name, tomado_at = now() where id = p_order;
  perform public.notify(v.mamita_id, '🛵 Un repartidor va por tu pedido', yo.full_name || ' (' || case yo.aliado when 'nodo' then 'Nodo Delivery' else 'DeliBoy' end || ') recogerá el pedido ' || v.code || '.', p_order, 'repartidor_tomo');
end $$;

-- PESTAÑA 2 · Mi pedido en ruta: aquí sí van la dirección y el teléfono del comensal (solo mientras esté activo)
create or replace function public.repartidor_mi_ruta() returns jsonb
language plpgsql security definer set search_path = public as $$
declare yo public.profiles;
begin
  yo := public.repartidor_yo();
  return (
    select jsonb_build_object(
      'id', o.id, 'code', o.code, 'status', o.status, 'mamita', public.seudonimo_mamita(o.mamita_name),
      'mamita_direccion', m.address, 'mamita_telefono', m.phone, 'zona_recojo', coalesce(nullif(m.public_zone_label, ''), m.zone),
      'cocina_lat', coalesce(m.home_lat, m.lat), 'cocina_lng', coalesce(m.home_lng, m.lng),
      'comensal', split_part(o.receiver_name, ' ', 1), 'comensal_telefono', o.receiver_phone, 'comensal_direccion', o.delivery_address,
      'comensal_lat', o.delivery_lat, 'comensal_lng', o.delivery_lng, 'zona_comensal', o.delivery_zona, 'notas', o.notes,
      'tramo', o.tramo, 'tarifa', o.tarifa_delivery, 'tomado_at', o.tomado_at, 'hora_recojo', o.hora_recojo,
      'platos', (select coalesce(sum(qty), 0) from public.order_items where order_id = o.id))
    from public.orders o join public.profiles m on m.id = o.mamita_id
    where o.repartidor_id = yo.id and o.status in ('listo','en_camino')
    order by o.tomado_at desc limit 1);
end $$;

-- Ubicación válida {lat, lng} (o null si el celular no la dio)
create or replace function public.ubicacion_json(p_lat double precision, p_lng double precision) returns jsonb language sql immutable as $$
  select case when p_lat between -90 and 90 and p_lng between -180 and 180 then jsonb_build_object('lat', round(p_lat::numeric, 6), 'lng', round(p_lng::numeric, 6)) end
$$;

-- «Recogí»: hora + ubicación, En camino, aviso de salida al comensal (una sola vez)
create or replace function public.repartidor_recogi(p_order uuid, p_lat double precision default null, p_lng double precision default null) returns void
language plpgsql security definer set search_path = public as $$
declare yo public.profiles; v public.orders%rowtype;
begin
  yo := public.repartidor_yo();
  select * into v from public.orders where id = p_order for update;
  if not found or v.repartidor_id is distinct from yo.id then raise exception 'NO_ES_TU_PEDIDO'; end if;
  if v.status <> 'listo' then raise exception 'TRANSICION_NO_PERMITIDA'; end if;
  update public.orders set status = 'en_camino', hora_recojo = now(), ubicacion_recojo = public.ubicacion_json(p_lat, p_lng),
         history = history || jsonb_build_array(jsonb_build_object('status', 'en_camino', 'at', now(), 'reason', 'Recogido por ' || yo.full_name)),
         aviso_salida_at = coalesce(aviso_salida_at, now())
   where id = p_order;
  if v.aviso_salida_at is null then
    perform public.notify(v.comensal_id, '🛵 ¡Tu pedido ya salió! · ' || v.code,
      yo.full_name || ' (' || case yo.aliado when 'nodo' then 'Nodo Delivery' else 'DeliBoy' end || ') ya recogió tu pedido de ' || v.mamita_name || '. Llega dentro de su horario de entrega' || public.ventana_entrega_pedido(p_order) || '.',
      p_order, 'estado_en_camino');
    perform public.notify(v.mamita_id, '🛵 El repartidor recogió el pedido', yo.full_name || ' ya va en camino con el pedido ' || v.code || '.', p_order, 'repartidor_recogio');
  end if;
end $$;

-- «Entregué»: hora + ubicación, Entregado (comisión 15 %, monedas y calificación). Solo después de «Recogí».
create or replace function public.repartidor_entregue(p_order uuid, p_lat double precision default null, p_lng double precision default null) returns void
language plpgsql security definer set search_path = public as $$
declare yo public.profiles; v public.orders%rowtype;
begin
  yo := public.repartidor_yo();
  select * into v from public.orders where id = p_order for update;
  if not found or v.repartidor_id is distinct from yo.id then raise exception 'NO_ES_TU_PEDIDO'; end if;
  if v.status <> 'en_camino' or v.hora_recojo is null then raise exception 'PRIMERO_RECOGI'; end if;
  update public.orders set status = 'entregado', hora_entrega = now(), ubicacion_entrega = public.ubicacion_json(p_lat, p_lng),
         history = history || jsonb_build_array(jsonb_build_object('status', 'entregado', 'at', now(), 'reason', 'Entregado por ' || yo.full_name)),
         comision = round(subtotal * coalesce((select comision_pct from public.app_config where id = 1), 15) / 100, 2)
   where id = p_order;
  perform public.abonar_monedas_pedido(p_order);
  perform public.notify(v.comensal_id, '🎉 ¡Pedido entregado! · ' || v.code, '¡Buen provecho! Cuéntanos qué tal estuvo: califica a ' || v.mamita_name || '.', p_order, 'estado_entregado');
  perform public.notify(v.mamita_id, '✅ Pedido entregado', yo.full_name || ' entregó el pedido ' || v.code || '.', p_order, 'repartidor_entrego');
end $$;

-- La mamita ya no marca «En camino» / «Entregado» cuando un repartidor tomó el pedido
create or replace function public.solo_repartidor_mueve() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.repartidor_id is not null and new.status is distinct from old.status and new.status in ('en_camino','entregado')
     and auth.uid() is distinct from new.repartidor_id and not public.es_admin() and auth.uid() is not null then
    raise exception 'LO_LLEVA_EL_REPARTIDOR';
  end if;
  return new;
end $$;
drop trigger if exists orders_solo_repartidor_mueve on public.orders;
create trigger orders_solo_repartidor_mueve before update of status on public.orders for each row execute function public.solo_repartidor_mueve();

-- Cuando la mamita marca «Listo para recoger» un delivery de aliado: aviso a los repartidores activos de ese aliado
create or replace function public.avisar_repartidores() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  -- al confirmarse (aceptado): «Pedido con delivery en camino a prepararse» (aún no se puede recoger)
  if new.status = 'aceptado' and old.status is distinct from 'aceptado' and new.mode = 'delivery' and new.delivery_aliado <> '' then
    for r in select id from public.profiles where role = 'repartidor' and estado_cuenta = 'activa' and aliado = new.delivery_aliado loop
      perform public.notify(r.id, '🍳 Pedido con delivery en camino a prepararse', new.code || ' · ' || public.seudonimo_mamita(new.mamita_name) || ' · aún no se puede recoger', new.id, 'pedido_preparandose');
    end loop;
  end if;
  if new.status = 'listo' and old.status is distinct from 'listo' and new.mode = 'delivery' and new.delivery_aliado <> '' and new.repartidor_id is null then
    for r in select id from public.profiles where role = 'repartidor' and estado_cuenta = 'activa' and aliado = new.delivery_aliado loop
      perform public.notify(r.id, '📦 Pedido listo para recoger', new.code || ' · ' || public.seudonimo_mamita(new.mamita_name) || ' · tarifa S/ ' || to_char(new.tarifa_delivery, 'FM990.00'), new.id, 'pedido_listo');
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists orders_avisar_repartidores on public.orders;
create trigger orders_avisar_repartidores after update of status on public.orders for each row execute function public.avisar_repartidores();

-- «Reportar problema»: alerta al equipo
create or replace function public.repartidor_reportar(p_order uuid, p_motivo text, p_nota text default '') returns void
language plpgsql security definer set search_path = public as $$
declare yo public.profiles; v public.orders%rowtype; r record;
begin
  yo := public.repartidor_yo();
  select * into v from public.orders where id = p_order;
  if not found or v.repartidor_id is distinct from yo.id then raise exception 'NO_ES_TU_PEDIDO'; end if;
  if p_motivo not in ('no_responde','direccion_incorrecta','no_esta_listo','otro') then raise exception 'MOTIVO_INVALIDO'; end if;
  insert into public.reportes_reparto(order_id, repartidor_id, motivo, nota) values (p_order, yo.id, p_motivo, left(trim(coalesce(p_nota,'')), 300));
  for r in select id from public.profiles where role = 'admin' loop
    perform public.notify(r.id, '⚠️ Problema en un delivery · ' || v.code,
      yo.full_name || ': ' || case p_motivo when 'no_responde' then 'el comensal no responde' when 'direccion_incorrecta' then 'la dirección es incorrecta' when 'no_esta_listo' then 'el pedido no está listo' else 'otro problema' end
      || coalesce(nullif(' · ' || left(trim(coalesce(p_nota,'')), 120), ' · '), ''), p_order, 'reporte_reparto');
  end loop;
end $$;

-- PESTAÑA 3 · Historial (día y semana): hora de recojo, de entrega, tarifa y si fue a tiempo
create or replace function public.repartidor_historial(p_dias int default 7) returns jsonb
language plpgsql security definer set search_path = public as $$
declare yo public.profiles;
begin
  yo := public.repartidor_yo();
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', o.id, 'code', o.code, 'mamita', public.seudonimo_mamita(o.mamita_name), 'zona_comensal', o.delivery_zona,
             'hora_recojo', o.hora_recojo, 'hora_entrega', o.hora_entrega, 'tarifa', o.tarifa_delivery, 'tramo', o.tramo,
             'a_tiempo', public.entrega_a_tiempo(o.hora_entrega)) order by o.hora_entrega desc)
    from public.orders o
    where o.repartidor_id = yo.id and o.status = 'entregado' and o.hora_entrega >= now() - make_interval(days => greatest(1, least(coalesce(p_dias, 7), 60)))
  ), '[]'::jsonb);
end $$;

-- PESTAÑA 4 · Mi cuenta: total de tarifas y puntualidad
create or replace function public.repartidor_resumen() returns jsonb
language plpgsql security definer set search_path = public as $$
declare yo public.profiles;
begin
  yo := public.repartidor_yo();
  return (select jsonb_build_object('entregas', count(*), 'total_tarifas', coalesce(sum(o.tarifa_delivery), 0),
            'a_tiempo', count(*) filter (where public.entrega_a_tiempo(o.hora_entrega)),
            'puntualidad', case when count(*) = 0 then null else round(100.0 * count(*) filter (where public.entrega_a_tiempo(o.hora_entrega)) / count(*)) end)
          from public.orders o where o.repartidor_id = yo.id and o.status = 'entregado');
end $$;

-- Supervisor: repartidores (aprobar / suspender) con sus números, y los reportes
create or replace function public.admin_repartidores() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  return jsonb_build_object(
    'repartidores', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'phone', p.phone, 'aliado', p.aliado, 'placa', p.placa,
        'estado_cuenta', p.estado_cuenta, 'created_at', p.created_at,
        'entregas', (select count(*) from public.orders o where o.repartidor_id = p.id and o.status = 'entregado'),
        'a_tiempo', (select count(*) from public.orders o where o.repartidor_id = p.id and o.status = 'entregado' and public.entrega_a_tiempo(o.hora_entrega)),
        'tarifas', (select coalesce(sum(o.tarifa_delivery), 0) from public.orders o where o.repartidor_id = p.id and o.status = 'entregado'),
        'activo', (select o.code from public.orders o where o.repartidor_id = p.id and o.status in ('listo','en_camino') limit 1)
      ) order by p.created_at desc) from public.profiles p where p.role = 'repartidor'), '[]'::jsonb),
    'reportes', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'code', o.code, 'motivo', r.motivo, 'nota', r.nota, 'resuelto', r.resuelto,
        'repartidor', coalesce(p.full_name, ''), 'created_at', r.created_at) order by r.created_at desc)
      from public.reportes_reparto r join public.orders o on o.id = r.order_id left join public.profiles p on p.id = r.repartidor_id), '[]'::jsonb),
    'entregas_aliados', (select count(*) from public.orders where status = 'entregado' and hora_entrega is not null),
    'entregas_a_tiempo', (select count(*) from public.orders where status = 'entregado' and public.entrega_a_tiempo(hora_entrega)));
end $$;

create or replace function public.admin_repartidor_estado(p_id uuid, p_estado text, p_nota text default '') returns void
language plpgsql security definer set search_path = public as $$
declare v public.profiles%rowtype; v_nota text := left(trim(coalesce(p_nota,'')), 300);
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  select * into v from public.profiles where id = p_id and role = 'repartidor' for update;
  if not found then raise exception 'CUENTA_NO_EXISTE'; end if;
  if p_estado not in ('activa','suspendida') then raise exception 'ESTADO_INVALIDO'; end if;
  if p_estado = 'suspendida' and length(v_nota) < 5 then raise exception 'FALTA_MOTIVO'; end if;
  update public.profiles set estado_cuenta = p_estado, revision_nota = case when p_estado = 'activa' then '' else v_nota end where id = p_id;
  perform public.log_admin(case when p_estado = 'activa' then 'aprobar_repartidor' else 'suspender_cuenta' end, v.full_name || ' (repartidor)',
                           jsonb_build_object('antes', v.estado_cuenta, 'ahora', p_estado, 'nota', v_nota));
  perform public.notify(p_id, case when p_estado = 'activa' then '🛵 ¡Tu cuenta de repartidor está activa!' else 'Tu cuenta fue suspendida' end,
                        case when p_estado = 'activa' then 'Ya puedes tomar pedidos listos para recoger.' else v_nota end, null, 'cuenta_' || p_estado);
end $$;

create or replace function public.admin_reporte_resuelto(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  update public.reportes_reparto set resuelto = true where id = p_id;
end $$;

revoke all on function public.repartidor_pedidos_listos() from public, anon;
revoke all on function public.repartidor_tomar(uuid) from public, anon;
revoke all on function public.repartidor_mi_ruta() from public, anon;
revoke all on function public.repartidor_recogi(uuid, double precision, double precision) from public, anon;
revoke all on function public.repartidor_entregue(uuid, double precision, double precision) from public, anon;
revoke all on function public.repartidor_reportar(uuid, text, text) from public, anon;
revoke all on function public.repartidor_historial(int) from public, anon;
revoke all on function public.repartidor_resumen() from public, anon;
revoke all on function public.admin_repartidores() from public, anon;
revoke all on function public.admin_repartidor_estado(uuid, text, text) from public, anon;
revoke all on function public.admin_reporte_resuelto(bigint) from public, anon;
grant execute on function public.repartidor_pedidos_listos() to authenticated;
grant execute on function public.repartidor_tomar(uuid) to authenticated;
grant execute on function public.repartidor_mi_ruta() to authenticated;
grant execute on function public.repartidor_recogi(uuid, double precision, double precision) to authenticated;
grant execute on function public.repartidor_entregue(uuid, double precision, double precision) to authenticated;
grant execute on function public.repartidor_reportar(uuid, text, text) to authenticated;
grant execute on function public.repartidor_historial(int) to authenticated;
grant execute on function public.repartidor_resumen() to authenticated;
grant execute on function public.admin_repartidores() to authenticated;
grant execute on function public.admin_repartidor_estado(uuid, text, text) to authenticated;
grant execute on function public.admin_reporte_resuelto(bigint) to authenticated;

-- =====================================================================
-- v7.0 · FLUJO «COMER EN CASA DE LA MAMÁ» (sin delivery) y tipo de entrega
--  · tipo_entrega = 'delivery' | 'casa' | 'recojo' (se calcula solo desde la modalidad; nunca se desincroniza)
--  · Sin repartidor, ni tramo, ni tarifa_delivery (0). No aparece en la app del repartidor.
--  · Estados: Recibido → En preparación → «Listo, te esperamos» → Entregado (lo marca la MAMÁ al servirle).
--  · hora_entrega se guarda sola al pasar a «Entregado» (también cuando la entrega la marca la mamá).
-- =====================================================================
alter table public.orders add column if not exists tipo_entrega text
  generated always as (case mode when 'delivery' then 'delivery' when 'en_casa' then 'casa' else 'recojo' end) stored;

create or replace function public.hora_entrega_auto() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'entregado' and old.status is distinct from 'entregado' and new.hora_entrega is null then
    new.hora_entrega := now();
  end if;
  if new.mode <> 'delivery' then
    new.tramo := null; new.tarifa_delivery := 0; new.repartidor_id := null;
  end if;
  return new;
end $$;
drop trigger if exists orders_hora_entrega_auto on public.orders;
create trigger orders_hora_entrega_auto before update of status on public.orders for each row execute function public.hora_entrega_auto();


-- v7.0 · mismos estados de siempre; «Comer en casa»: «Listo, te esperamos» con «Cómo llegar» y la mamá marca «Entregado» al servir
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
    -- v5.0: el comensal puede cancelar mientras la mamita aún no empezó a cocinar
    ok := v.status in ('reservado','enviado','aceptado') and p_status = 'cancelado';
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
    when 'listo'      then case when v.mode = 'en_casa' then '¡Listo, te esperamos! ' || v.mamita_name || ' ya tiene tu mesa servida. Toca «Cómo llegar» para ir a su casa.'
                                when v.mode = 'delivery' and v.delivery_aliado <> '' then 'Tu pedido está listo, esperando repartidor 🛵. Te avisamos cuando lo recoja.'
                                when v.mode = 'delivery' then 'Tu pedido está listo y en un ratito sale hacia tu dirección 🛵'
                                else 'Tu pedido está listo para recojo.' end
    when 'en_camino'  then 'Tu pedido de ' || v.mamita_name || ' ya salió. Llega dentro de su horario de entrega' || public.ventana_entrega_pedido(p_order) || '.'
    when 'entregado'  then case when v.mode = 'en_casa' then '¡Buen provecho en casa de ' || v.mamita_name || '! Cuéntanos qué tal estuvo: ya puedes calificar.' else '¡Buen provecho! Cuéntanos qué tal estuvo.' end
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
    -- comisión de MAMAYS (con reglas v7 el disparador la pone en el 15 % de los platitos)
    update public.orders set comision = least(subtotal, round(public.comision_plato() * (select coalesce(sum(qty), 0) from public.order_items where order_id = p_order), 2)) where id = p_order;
    perform public.abonar_monedas_pedido(p_order);
  end if;

  if p_status = 'cancelado' then
    if v.status in ('enviado','aceptado') then
      perform public.notify(v.mamita_id, 'Pedido cancelado', v.comensal_name || ' canceló el pedido ' || v.code || '.'
        || case when v.status = 'aceptado' then ' Aún no lo empezabas a cocinar. Si ya te pagó, devuélvele el pago, por favor.' else '' end, p_order);
    end if;
  elsif v_msg is not null then
    perform public.notify(v.comensal_id,
      case p_status
        when 'aceptado'   then '✅ ¡Pedido aceptado! · '
        when 'preparando' then '🍲 ¡Tu almuerzo se está cocinando! · '
        when 'listo'      then case when v.mode = 'en_casa' then '🍽️ ¡Listo, te esperamos! · ' else '🔔 ¡Tu pedido está listo! · ' end
        when 'en_camino'  then '🛵 ¡Tu pedido ya salió! · '
        when 'entregado'  then '🎉 ¡Pedido entregado! · '
        when 'rechazado'  then '😔 Pedido no aceptado · '
        else '' end || v.code,
      v_msg, p_order, 'estado_' || p_status);
  end if;
end $$;


-- =====================================================================
-- v7.0 · SINCRONIZACIÓN DEL ESTADO Y RUTA EN VIVO
--  · Un solo campo «status» por pedido para comensal, mamá y repartidor.
--  · hora_listo se guarda sola al marcar «Listo para recoger».
--  · repartidor_posicion(): mientras va «En camino», la app del repartidor manda su ubicación;
--    comensal y mamá ven en el mapa el tramo recorrido y el que falta.
-- =====================================================================
alter table public.orders add column if not exists hora_listo    timestamptz;
alter table public.orders add column if not exists repartidor_lat double precision;
alter table public.orders add column if not exists repartidor_lng double precision;
alter table public.orders add column if not exists posicion_at   timestamptz;

create or replace function public.hora_listo_auto() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'listo' and old.status is distinct from 'listo' then new.hora_listo := coalesce(new.hora_listo, now()); end if;
  return new;
end $$;
drop trigger if exists orders_hora_listo_auto on public.orders;
create trigger orders_hora_listo_auto before update of status on public.orders for each row execute function public.hora_listo_auto();

drop function if exists public.repartidor_posicion(double precision, double precision);
create or replace function public.repartidor_posicion(p_lat double precision, p_lng double precision) returns void
language plpgsql security definer set search_path = public as $$
declare yo public.profiles;
begin
  yo := public.repartidor_yo();
  if public.ubicacion_json(p_lat, p_lng) is null then raise exception 'UBICACION_INVALIDA'; end if;
  update public.orders set repartidor_lat = p_lat, repartidor_lng = p_lng, posicion_at = now()
   where repartidor_id = yo.id and status = 'en_camino';
end $$;
revoke all on function public.repartidor_posicion(double precision, double precision) from public, anon;
grant execute on function public.repartidor_posicion(double precision, double precision) to authenticated;


-- =====================================================================
-- v7.0 · El repartidor entra con el número de su servicio y ELIGE su servicio (Nodo Delivery o DeliBoy).
--  · Solo se puede elegir una vez (luego, solo el equipo lo cambia).
--  · El número de Nodo solo puede elegir Nodo y el de DeliBoy solo DeliBoy.
-- =====================================================================
create or replace function public.repartidor_elegir_aliado(p_aliado text) returns text
language plpgsql security definer set search_path = public as $$
declare v public.profiles%rowtype; v_debe text;
begin
  select * into v from public.profiles where id = auth.uid() for update;
  if not found or v.role <> 'repartidor' then raise exception 'SOLO_REPARTIDOR'; end if;
  if p_aliado not in ('nodo','deliboy') then raise exception 'ALIADO_INVALIDO'; end if;
  if v.aliado <> '' then
    if v.aliado = p_aliado then return v.aliado; end if;
    raise exception 'ALIADO_YA_ELEGIDO';
  end if;
  v_debe := public.aliado_de_numero(v.phone);
  if v_debe <> '' and v_debe <> p_aliado then raise exception 'ALIADO_NO_CORRESPONDE:%', v_debe; end if;
  update public.profiles set aliado = p_aliado where id = v.id;
  return p_aliado;
end $$;
revoke all on function public.repartidor_elegir_aliado(text) from public, anon;
grant execute on function public.repartidor_elegir_aliado(text) to authenticated;


-- =====================================================================
-- MAMAYS v7.1
--  · Pago del delivery: el comensal le envía la constancia (captura + código) DIRECTO al repartidor;
--    el repartidor recibe «💸 Te llegó el pago del delivery» y ve la constancia en su pedido.
--  · GPS en vivo del repartidor (también camino a la cocina). Al llegar a ~100 m del destino (o con «Llegué»)
--    se avisa al comensal y a la mamita con vibración.
--  · Entrega confirmada por los tres: el comensal («Ya me entregaron»), el repartidor («Entregué»)
--    y la mamita («Pedido entregado»). Cada confirmación avisa a los demás.
-- =====================================================================
alter table public.orders add column if not exists delivery_voucher_url text not null default '';
alter table public.orders add column if not exists delivery_codigo_pago text not null default '';
alter table public.orders add column if not exists delivery_pagado_at   timestamptz;
alter table public.orders add column if not exists recibido_comensal_at timestamptz;
alter table public.orders add column if not exists entrega_mamita_at    timestamptz;

-- La constancia del delivery la ve también el repartidor que lleva el pedido
-- (el repartidor no lee la tabla de pedidos: lo revisa esta función)
create or replace function public.constancia_delivery_mia(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_name, '') <> '' and exists (select 1 from public.orders o where o.delivery_voucher_url = p_name and o.repartidor_id = auth.uid())
$$;
revoke all on function public.constancia_delivery_mia(text) from public, anon;
grant execute on function public.constancia_delivery_mia(text) to authenticated;
drop policy if exists "constancias: comensal y su mamita" on storage.objects;
create policy "constancias: comensal y su mamita" on storage.objects for select to authenticated
  using (
    bucket_id = 'vouchers' and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (select 1 from public.orders o where o.voucher_url = name and o.mamita_id = auth.uid())
      or public.constancia_delivery_mia(name)
    )
  );

-- Distancia en metros (línea recta)
create or replace function public.dist_m(a_lat double precision, a_lng double precision, b_lat double precision, b_lng double precision)
returns double precision language sql immutable set search_path = public as $$
  select case when a_lat is null or a_lng is null or b_lat is null or b_lng is null then null else
    2 * 6371000 * asin(sqrt(power(sin(radians(b_lat - a_lat) / 2), 2) + cos(radians(a_lat)) * cos(radians(b_lat)) * power(sin(radians(b_lng - a_lng) / 2), 2))) end
$$;

-- «Pagar el delivery»: el comensal envía la constancia al repartidor
create or replace function public.comensal_pagar_delivery(p_order uuid, p_voucher text, p_codigo text) returns void
language plpgsql security definer set search_path = public as $$
declare v public.orders%rowtype;
  v_cod text := upper(regexp_replace(coalesce(p_codigo,''), '[^A-Za-z0-9]', '', 'g'));
begin
  select * into v from public.orders where id = p_order for update;
  if not found or v.comensal_id is distinct from auth.uid() then raise exception 'PEDIDO_NO_EXISTE'; end if;
  if v.mode <> 'delivery' or coalesce(v.delivery_aliado,'') = '' then raise exception 'SIN_DELIVERY_ALIADO'; end if;
  if v.status in ('reservado','cancelado','rechazado','expirado') then raise exception 'ESTADO_INVALIDO'; end if;
  if v.delivery_pagado_at is not null then raise exception 'DELIVERY_YA_PAGADO'; end if;
  if length(coalesce(p_voucher,'')) < 5 or split_part(p_voucher, '/', 1) <> auth.uid()::text then raise exception 'FALTA_CONSTANCIA'; end if;
  if length(v_cod) not between 3 and 20 then raise exception 'FALTA_CODIGO_PAGO'; end if;
  update public.orders set delivery_voucher_url = p_voucher, delivery_codigo_pago = v_cod, delivery_pagado_at = now() where id = p_order;
  if v.repartidor_id is not null then
    perform public.notify(v.repartidor_id, '💸 ¡Te llegó el pago del delivery! · ' || v.code,
      split_part(v.comensal_name, ' ', 1) || ' te pagó S/ ' || to_char(v.tarifa_delivery, 'FM990.00') || ' por Yape/Plin. Código: ' || v_cod || '. Mira la constancia en «En ruta».',
      p_order, 'delivery_pagado');
  end if;
end $$;

-- Llegada al destino (la usan «Llegué» y el GPS): aviso con vibración al comensal y a la mamita, una sola vez
create or replace function public.marcar_llegada_reparto(p_order uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v public.orders%rowtype;
begin
  select * into v from public.orders where id = p_order for update;
  if not found or v.status <> 'en_camino' or v.llegada_at is not null then return false; end if;
  update public.orders set llegada_at = now() where id = p_order;
  perform public.notify(v.comensal_id, '📍 ¡Tu pedido llegó! · ' || v.code,
    coalesce(nullif(v.repartidor_nombre, ''), 'El repartidor') || ' ya está en tu dirección con tu almuerzo de ' || v.mamita_name || '. ¡Sal a recibirlo! Cuando lo tengas, toca «Ya me entregaron».',
    p_order, 'llegada');
  perform public.notify(v.mamita_id, '📍 El repartidor llegó donde el comensal',
    coalesce(nullif(v.repartidor_nombre, ''), 'El repartidor') || ' ya está en la dirección del pedido ' || v.code || '.', p_order, 'repartidor_llego');
  return true;
end $$;
revoke all on function public.marcar_llegada_reparto(uuid) from public, anon, authenticated;

create or replace function public.repartidor_llegue(p_order uuid, p_lat double precision default null, p_lng double precision default null) returns void
language plpgsql security definer set search_path = public as $$
declare yo public.profiles; v public.orders%rowtype;
begin
  yo := public.repartidor_yo();
  select * into v from public.orders where id = p_order;
  if not found or v.repartidor_id is distinct from yo.id then raise exception 'NO_ES_TU_PEDIDO'; end if;
  if v.status <> 'en_camino' then raise exception 'PRIMERO_RECOGI'; end if;
  if public.ubicacion_json(p_lat, p_lng) is not null then
    update public.orders set repartidor_lat = p_lat, repartidor_lng = p_lng, posicion_at = now() where id = p_order;
  end if;
  perform public.marcar_llegada_reparto(p_order);
end $$;

-- GPS en vivo: también mientras va a la cocina; a ~100 m del destino marca la llegada sola
drop function if exists public.repartidor_posicion(double precision, double precision);
create or replace function public.repartidor_posicion(p_lat double precision, p_lng double precision) returns text
language plpgsql security definer set search_path = public as $$
declare yo public.profiles; v public.orders%rowtype; v_res text := 'ok';
begin
  yo := public.repartidor_yo();
  if public.ubicacion_json(p_lat, p_lng) is null then raise exception 'UBICACION_INVALIDA'; end if;
  for v in select * from public.orders where repartidor_id = yo.id and status in ('listo','en_camino') loop
    update public.orders set repartidor_lat = p_lat, repartidor_lng = p_lng, posicion_at = now() where id = v.id;
    if v.status = 'en_camino' and v.llegada_at is null and coalesce(public.dist_m(p_lat, p_lng, v.delivery_lat, v.delivery_lng), 1e9) <= 100 then
      if public.marcar_llegada_reparto(v.id) then v_res := 'llego'; end if;
    end if;
  end loop;
  return v_res;
end $$;
revoke all on function public.repartidor_posicion(double precision, double precision) from public, anon;
grant execute on function public.repartidor_posicion(double precision, double precision) to authenticated;

-- Al tomar un pedido ya pagado, el repartidor recibe el aviso del pago
create or replace function public.repartidor_tomar(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare yo public.profiles; v public.orders%rowtype;
begin
  yo := public.repartidor_yo();
  if exists (select 1 from public.orders where repartidor_id = yo.id and status in ('listo','en_camino')) then raise exception 'YA_TIENES_PEDIDO'; end if;
  select * into v from public.orders where id = p_order for update;
  if not found then raise exception 'PEDIDO_NO_EXISTE'; end if;
  if v.repartidor_id is not null then raise exception 'PEDIDO_YA_TOMADO'; end if;
  if v.status <> 'listo' or v.mode <> 'delivery' or v.delivery_aliado <> yo.aliado then raise exception 'PEDIDO_NO_DISPONIBLE'; end if;
  update public.orders set repartidor_id = yo.id, repartidor_nombre = yo.full_name, tomado_at = now() where id = p_order;
  perform public.notify(v.mamita_id, '🛵 Un repartidor va por tu pedido', yo.full_name || ' (' || case yo.aliado when 'nodo' then 'Nodo Delivery' else 'DeliBoy' end || ') recogerá el pedido ' || v.code || '.', p_order, 'repartidor_tomo');
  if v.delivery_pagado_at is not null then
    perform public.notify(yo.id, '💸 El pago del delivery ya llegó · ' || v.code,
      'El comensal ya te pagó S/ ' || to_char(v.tarifa_delivery, 'FM990.00') || ' (código ' || v.delivery_codigo_pago || '). Mira la constancia en «En ruta».', p_order, 'delivery_pagado');
  end if;
end $$;

-- Mi ruta: + pago del delivery, llegada y confirmación del comensal
create or replace function public.repartidor_mi_ruta() returns jsonb
language plpgsql security definer set search_path = public as $$
declare yo public.profiles;
begin
  yo := public.repartidor_yo();
  return (
    select jsonb_build_object(
      'id', o.id, 'code', o.code, 'status', o.status, 'mamita', public.seudonimo_mamita(o.mamita_name),
      'mamita_direccion', m.address, 'mamita_telefono', m.phone, 'zona_recojo', coalesce(nullif(m.public_zone_label, ''), m.zone),
      'cocina_lat', coalesce(m.home_lat, m.lat), 'cocina_lng', coalesce(m.home_lng, m.lng),
      'comensal', split_part(o.receiver_name, ' ', 1), 'comensal_telefono', o.receiver_phone, 'comensal_direccion', o.delivery_address,
      'comensal_lat', o.delivery_lat, 'comensal_lng', o.delivery_lng, 'zona_comensal', o.delivery_zona, 'notas', o.notes,
      'tramo', o.tramo, 'tarifa', o.tarifa_delivery, 'tomado_at', o.tomado_at, 'hora_recojo', o.hora_recojo,
      'platos', (select coalesce(sum(qty), 0) from public.order_items where order_id = o.id),
      'delivery_pagado_at', o.delivery_pagado_at, 'delivery_codigo_pago', o.delivery_codigo_pago, 'delivery_voucher', o.delivery_voucher_url,
      'llegada_at', o.llegada_at, 'recibido_comensal_at', o.recibido_comensal_at)
    from public.orders o join public.profiles m on m.id = o.mamita_id
    where o.repartidor_id = yo.id and o.status in ('listo','en_camino')
    order by o.tomado_at desc limit 1);
end $$;

-- Pedidos listos: + si el delivery ya está pagado
create or replace function public.repartidor_pedidos_listos() returns jsonb
language plpgsql security definer set search_path = public as $$
declare yo public.profiles;
begin
  yo := public.repartidor_yo();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id, 'code', o.code, 'estado', o.status, 'puede_tomar', o.status = 'listo',
      'mamita', public.seudonimo_mamita(o.mamita_name),
      'zona_recojo', coalesce(nullif(m.public_zone_label, ''), m.zone),
      'zona_comensal', o.delivery_zona, 'zona_comensal_texto', coalesce(nullif(c.zone, ''), ''),
      'tramo', o.tramo, 'tarifa', o.tarifa_delivery, 'hora_limite', '12:30 a 1:30 p. m.',
      'platos', (select coalesce(sum(qty), 0) from public.order_items where order_id = o.id),
      'listo_at', o.hora_listo, 'delivery_pagado', o.delivery_pagado_at is not null,
      'km', public.km_aprox(coalesce(m.home_lat, m.lat), coalesce(m.home_lng, m.lng), o.delivery_lat, o.delivery_lng),
      'cocina_aprox', case when coalesce(m.home_lat, m.lat) is not null then jsonb_build_object('lat', round(coalesce(m.home_lat, m.lat)::numeric, 3), 'lng', round(coalesce(m.home_lng, m.lng)::numeric, 3)) end,
      'destino_aprox', case when o.delivery_lat is not null then jsonb_build_object('lat', round(o.delivery_lat::numeric, 2), 'lng', round(o.delivery_lng::numeric, 2)) end
    ) order by (o.status = 'listo') desc, o.created_at)
    from public.orders o join public.profiles m on m.id = o.mamita_id left join public.profiles c on c.id = o.comensal_id
    where o.status in ('aceptado','preparando','listo') and o.mode = 'delivery' and o.repartidor_id is null and o.delivery_aliado = yo.aliado
  ), '[]'::jsonb);
end $$;

-- «Entregué»: si no marcó «Llegué», la llegada queda con la misma hora; avisa al comensal y a la mamita
create or replace function public.repartidor_entregue(p_order uuid, p_lat double precision default null, p_lng double precision default null) returns void
language plpgsql security definer set search_path = public as $$
declare yo public.profiles; v public.orders%rowtype;
begin
  yo := public.repartidor_yo();
  select * into v from public.orders where id = p_order for update;
  if not found or v.repartidor_id is distinct from yo.id then raise exception 'NO_ES_TU_PEDIDO'; end if;
  if v.status <> 'en_camino' or v.hora_recojo is null then raise exception 'PRIMERO_RECOGI'; end if;
  update public.orders set status = 'entregado', hora_entrega = now(), ubicacion_entrega = public.ubicacion_json(p_lat, p_lng),
         llegada_at = coalesce(llegada_at, now()),
         history = history || jsonb_build_array(jsonb_build_object('status', 'entregado', 'at', now(), 'reason', 'Entregado por ' || yo.full_name)),
         comision = round(subtotal * coalesce((select comision_pct from public.app_config where id = 1), 15) / 100, 2)
   where id = p_order;
  perform public.abonar_monedas_pedido(p_order);
  perform public.notify(v.comensal_id, '🎉 ¡Pedido entregado! · ' || v.code,
    yo.full_name || ' marcó tu pedido como entregado. ¡Buen provecho! Cuéntanos qué tal estuvo: califica a ' || v.mamita_name || '.', p_order, 'estado_entregado');
  perform public.notify(v.mamita_id, '✅ El repartidor entregó el pedido · ' || v.code,
    yo.full_name || ' entregó el pedido ' || v.code || '. Confírmalo tocando «Pedido entregado».', p_order, 'repartidor_entrego');
end $$;

-- «Ya me entregaron el pedido» (comensal): avisa a la mamita y al repartidor
create or replace function public.comensal_confirmar_recibido(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v public.orders%rowtype;
begin
  select * into v from public.orders where id = p_order for update;
  if not found or v.comensal_id is distinct from auth.uid() then raise exception 'PEDIDO_NO_EXISTE'; end if;
  if v.mode <> 'delivery' then raise exception 'SIN_DELIVERY_ALIADO'; end if;
  if v.recibido_comensal_at is not null then raise exception 'YA_CONFIRMADO'; end if;
  if not (v.status = 'entregado' or (v.status = 'en_camino' and v.llegada_at is not null)) then raise exception 'AUN_NO_LLEGA'; end if;
  update public.orders set recibido_comensal_at = now() where id = p_order;
  perform public.notify(v.mamita_id, '🙋 ' || split_part(v.comensal_name, ' ', 1) || ' ya recibió su pedido · ' || v.code,
    'El comensal confirmó que le entregaron el pedido ' || v.code || '.', p_order, 'comensal_recibio');
  if v.repartidor_id is not null then
    perform public.notify(v.repartidor_id, '🙋 El comensal confirmó que recibió el pedido · ' || v.code,
      split_part(v.comensal_name, ' ', 1) || ' ya tiene su almuerzo.' || case when v.status = 'en_camino' then ' No olvides tocar «Entregué».' else '' end,
      p_order, 'comensal_recibio');
  end if;
end $$;

-- «Pedido entregado» (mamita), después de que el repartidor lo entregó: avisa al comensal
create or replace function public.mamita_confirmar_entrega(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v public.orders%rowtype;
begin
  select * into v from public.orders where id = p_order for update;
  if not found or v.mamita_id is distinct from auth.uid() then raise exception 'PEDIDO_NO_EXISTE'; end if;
  if v.status <> 'entregado' then raise exception 'AUN_NO_ENTREGADO'; end if;
  if v.entrega_mamita_at is not null then raise exception 'YA_CONFIRMADO'; end if;
  update public.orders set entrega_mamita_at = now() where id = p_order;
  perform public.notify(v.comensal_id, '✅ ' || split_part(v.mamita_name, ' ', 1) || ' confirmó la entrega · ' || v.code,
    'La mamita también marcó tu pedido como entregado. ¡Gracias por pedir en MAMAYS! ❤️', p_order, 'mamita_confirmo');
end $$;

-- Historial del repartidor: + confirmaciones y pago
create or replace function public.repartidor_historial(p_dias int default 7) returns jsonb
language plpgsql security definer set search_path = public as $$
declare yo public.profiles;
begin
  yo := public.repartidor_yo();
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', o.id, 'code', o.code, 'mamita', public.seudonimo_mamita(o.mamita_name), 'zona_comensal', o.delivery_zona,
             'hora_recojo', o.hora_recojo, 'hora_entrega', o.hora_entrega, 'tarifa', o.tarifa_delivery, 'tramo', o.tramo,
             'a_tiempo', public.entrega_a_tiempo(o.hora_entrega), 'pagado', o.delivery_pagado_at is not null,
             'comensal_confirmo', o.recibido_comensal_at is not null, 'mamita_confirmo', o.entrega_mamita_at is not null) order by o.hora_entrega desc)
    from public.orders o
    where o.repartidor_id = yo.id and o.status = 'entregado' and o.hora_entrega >= now() - make_interval(days => greatest(1, least(coalesce(p_dias, 7), 60)))
  ), '[]'::jsonb);
end $$;

revoke all on function public.comensal_pagar_delivery(uuid, text, text) from public, anon;
revoke all on function public.repartidor_llegue(uuid, double precision, double precision) from public, anon;
revoke all on function public.comensal_confirmar_recibido(uuid) from public, anon;
revoke all on function public.mamita_confirmar_entrega(uuid) from public, anon;
grant execute on function public.comensal_pagar_delivery(uuid, text, text) to authenticated;
grant execute on function public.repartidor_llegue(uuid, double precision, double precision) to authenticated;
grant execute on function public.comensal_confirmar_recibido(uuid) to authenticated;
grant execute on function public.mamita_confirmar_entrega(uuid) to authenticated;

-- =====================================================================
-- v7.1 · FOTO DE EVIDENCIA DE LA ENTREGA
--  · El repartidor sube una foto del pedido entregado (en camino o recién entregado).
--  · Le llega al comensal, a la mamita y al equipo (supervisores) con fecha y hora.
--  · El supervisor tiene el registro de fotos de entrega en «Repartidores».
-- =====================================================================
alter table public.orders add column if not exists foto_entrega_url text not null default '';
alter table public.orders add column if not exists foto_entrega_at  timestamptz;

-- La foto la ven el comensal y la mamita del pedido y el equipo (además del repartidor, que la subió desde su carpeta)
create or replace function public.foto_entrega_visible(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_name, '') <> '' and (public.es_admin() or exists (
    select 1 from public.orders o where o.foto_entrega_url = p_name and (o.comensal_id = auth.uid() or o.mamita_id = auth.uid())))
$$;
revoke all on function public.foto_entrega_visible(text) from public, anon;
grant execute on function public.foto_entrega_visible(text) to authenticated;
drop policy if exists "constancias: comensal y su mamita" on storage.objects;
create policy "constancias: comensal y su mamita" on storage.objects for select to authenticated
  using (
    bucket_id = 'vouchers' and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (select 1 from public.orders o where o.voucher_url = name and o.mamita_id = auth.uid())
      or public.constancia_delivery_mia(name)
      or public.foto_entrega_visible(name)
    )
  );

-- «05/12/2026 a las 12:55 p. m.» (hora de Perú)
create or replace function public.fecha_hora_lima(p timestamptz) returns text language sql stable set search_path = public as $$
  select to_char(p at time zone 'America/Lima', 'DD/MM/YYYY') || ' a las ' ||
         replace(replace(to_char(p at time zone 'America/Lima', 'FMHH12:MI AM'), 'AM', 'a. m.'), 'PM', 'p. m.')
$$;

create or replace function public.repartidor_foto_entrega(p_order uuid, p_foto text) returns void
language plpgsql security definer set search_path = public as $$
declare yo public.profiles; v public.orders%rowtype; v_cuando text; a record;
begin
  yo := public.repartidor_yo();
  select * into v from public.orders where id = p_order for update;
  if not found or v.repartidor_id is distinct from yo.id then raise exception 'NO_ES_TU_PEDIDO'; end if;
  if v.status not in ('en_camino','entregado') then raise exception 'PRIMERO_RECOGI'; end if;
  if v.status = 'entregado' and v.hora_entrega < public.ahora() - interval '1 day' then raise exception 'FOTO_FUERA_DE_TIEMPO'; end if;
  if length(coalesce(p_foto,'')) < 5 or split_part(p_foto, '/', 1) <> yo.id::text then raise exception 'FALTA_FOTO'; end if;
  update public.orders set foto_entrega_url = p_foto, foto_entrega_at = now() where id = p_order;
  v_cuando := public.fecha_hora_lima(now());
  perform public.notify(v.comensal_id, '📸 Foto de entrega · ' || v.code,
    yo.full_name || ' dejó tu pedido el ' || v_cuando || ' Toca para ver la foto.', p_order, 'foto_entrega');
  perform public.notify(v.mamita_id, '📸 Foto de entrega · ' || v.code,
    yo.full_name || ' entregó tu pedido ' || v.code || ' el ' || v_cuando || ' Toca para ver la foto.', p_order, 'foto_entrega');
  for a in select id from public.profiles where role = 'admin' loop
    perform public.notify(a.id, '📸 Foto de entrega · ' || v.code,
      yo.full_name || ' (' || case yo.aliado when 'nodo' then 'Nodo Delivery' else 'DeliBoy' end || ') entregó el pedido ' || v.code
      || ' de ' || v.mamita_name || ' a ' || split_part(v.comensal_name, ' ', 1) || ' el ' || v_cuando, p_order, 'foto_entrega');
  end loop;
end $$;
revoke all on function public.repartidor_foto_entrega(uuid, text) from public, anon;
grant execute on function public.repartidor_foto_entrega(uuid, text) to authenticated;

-- Mi ruta: + la foto de entrega
create or replace function public.repartidor_mi_ruta() returns jsonb
language plpgsql security definer set search_path = public as $$
declare yo public.profiles;
begin
  yo := public.repartidor_yo();
  return (
    select jsonb_build_object(
      'id', o.id, 'code', o.code, 'status', o.status, 'mamita', public.seudonimo_mamita(o.mamita_name),
      'mamita_direccion', m.address, 'mamita_telefono', m.phone, 'zona_recojo', coalesce(nullif(m.public_zone_label, ''), m.zone),
      'cocina_lat', coalesce(m.home_lat, m.lat), 'cocina_lng', coalesce(m.home_lng, m.lng),
      'comensal', split_part(o.receiver_name, ' ', 1), 'comensal_telefono', o.receiver_phone, 'comensal_direccion', o.delivery_address,
      'comensal_lat', o.delivery_lat, 'comensal_lng', o.delivery_lng, 'zona_comensal', o.delivery_zona, 'notas', o.notes,
      'tramo', o.tramo, 'tarifa', o.tarifa_delivery, 'tomado_at', o.tomado_at, 'hora_recojo', o.hora_recojo,
      'platos', (select coalesce(sum(qty), 0) from public.order_items where order_id = o.id),
      'delivery_pagado_at', o.delivery_pagado_at, 'delivery_codigo_pago', o.delivery_codigo_pago, 'delivery_voucher', o.delivery_voucher_url,
      'llegada_at', o.llegada_at, 'recibido_comensal_at', o.recibido_comensal_at,
      'foto_entrega', o.foto_entrega_url, 'foto_entrega_at', o.foto_entrega_at)
    from public.orders o join public.profiles m on m.id = o.mamita_id
    where o.repartidor_id = yo.id and o.status in ('listo','en_camino')
    order by o.tomado_at desc limit 1);
end $$;

-- Supervisor: + registro de fotos de entrega (últimos 60 días) con fecha y hora
create or replace function public.admin_repartidores() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  return jsonb_build_object(
    'repartidores', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'phone', p.phone, 'aliado', p.aliado, 'placa', p.placa,
        'estado_cuenta', p.estado_cuenta, 'created_at', p.created_at,
        'entregas', (select count(*) from public.orders o where o.repartidor_id = p.id and o.status = 'entregado'),
        'a_tiempo', (select count(*) from public.orders o where o.repartidor_id = p.id and o.status = 'entregado' and public.entrega_a_tiempo(o.hora_entrega)),
        'tarifas', (select coalesce(sum(o.tarifa_delivery), 0) from public.orders o where o.repartidor_id = p.id and o.status = 'entregado'),
        'activo', (select o.code from public.orders o where o.repartidor_id = p.id and o.status in ('listo','en_camino') limit 1)
      ) order by p.created_at desc) from public.profiles p where p.role = 'repartidor'), '[]'::jsonb),
    'reportes', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'code', o.code, 'motivo', r.motivo, 'nota', r.nota, 'resuelto', r.resuelto,
        'repartidor', coalesce(p.full_name, ''), 'created_at', r.created_at) order by r.created_at desc)
      from public.reportes_reparto r join public.orders o on o.id = r.order_id left join public.profiles p on p.id = r.repartidor_id), '[]'::jsonb),
    'fotos_entrega', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'code', o.code, 'foto', o.foto_entrega_url, 'foto_at', o.foto_entrega_at,
        'hora_entrega', o.hora_entrega, 'repartidor', o.repartidor_nombre, 'aliado', o.delivery_aliado, 'mamita', o.mamita_name,
        'comensal', o.comensal_name, 'direccion', o.delivery_address, 'recibido_comensal_at', o.recibido_comensal_at, 'entrega_mamita_at', o.entrega_mamita_at)
        order by o.foto_entrega_at desc)
      from public.orders o where o.foto_entrega_url <> '' and o.foto_entrega_at >= now() - interval '60 days'), '[]'::jsonb),
    'entregas_aliados', (select count(*) from public.orders where status = 'entregado' and hora_entrega is not null),
    'entregas_a_tiempo', (select count(*) from public.orders where status = 'entregado' and public.entrega_a_tiempo(hora_entrega)));
end $$;
revoke all on function public.admin_repartidores() from public, anon;
grant execute on function public.admin_repartidores() to authenticated;

-- =====================================================================
-- v7.1 · CALIFICACIONES CON APROBACIÓN DE LA ADMINISTRADORA
--  · Después de «Entregado» el comensal califica de 1 a 5 ollitas y deja un comentario.
--  · La calificación queda «Pendiente de aprobación»: no se publica ni cuenta en los promedios.
--  · La administradora la revisa y la aprueba o la rechaza (con motivo). Solo lo aprobado se muestra.
--  · El promedio de satisfacción se calcula con las calificaciones aprobadas.
-- =====================================================================
alter table public.reviews add column if not exists moderacion text not null default 'aprobado';
alter table public.reviews drop constraint if exists reviews_moderacion_check;
alter table public.reviews add constraint reviews_moderacion_check check (moderacion in ('pendiente','aprobado','rechazado'));
alter table public.reviews add column if not exists moderado_at timestamptz;
alter table public.reviews add column if not exists motivo_rechazo text not null default '';
create index if not exists reviews_por_moderar on public.reviews (created_at) where moderacion = 'pendiente';

-- Lo público es solo lo aprobado; el autor ve lo suyo (con su estado) y la administradora todo
drop policy if exists "reseñas: todos pueden leer" on public.reviews;
create policy "reseñas: todos pueden leer" on public.reviews for select
  using ((moderacion = 'aprobado' and not oculta) or author_id = auth.uid() or public.es_admin());

-- Promedios del catálogo y de las mamitas: solo con calificaciones aprobadas
drop view if exists public.dishes_view;
create view public.dishes_view as
select
  d.*,
  c.sold,
  c.reserved,
  greatest(d.portions - c.sold - c.reserved, 0) as available,
  p.full_name as mamita_name,
  p.zone      as mamita_zone,
  p.estado_cuenta as mamita_estado,
  (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.kind = 'mamita' and r.mamita_id = d.mamita_id and r.moderacion = 'aprobado' and not r.oculta) as mamita_rating,
  (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.kind = 'dish' and r.dish_id = d.id and r.moderacion = 'aprobado' and not r.oculta) as rating,
  (select count(*) from public.reviews r where r.dish_id = d.id and not r.oculta and r.moderacion = 'aprobado')::int as review_count
from public.dishes d
join public.profiles p on p.id = d.mamita_id
cross join lateral public.dish_counts(d.id) c;

drop view if exists public.mamitas_public;
create view public.mamitas_public as
select
  p.id, p.full_name, p.zone, p.public_zone_label, p.bio,
  case when p.show_home then p.home_description else '' end as home_description,
  case when p.show_home then p.home_photos else '{}'::text[] end as home_photos,
  p.avatar_url, p.yape_name, p.yape_phone, p.plin_name, p.plin_phone, p.lat, p.lng, p.house_rules,
  (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.kind = 'mamita' and r.mamita_id = p.id and r.moderacion = 'aprobado' and not r.oculta) as rating,
  (select count(*) from public.reviews r where r.kind = 'mamita' and r.mamita_id = p.id and r.moderacion = 'aprobado' and not r.oculta)::int as rating_count,
  (select count(*) from public.dishes d where d.mamita_id = p.id and not d.paused and not d.oculto_admin)::int as dish_count
from public.profiles p
where p.role = 'mamita' and p.estado_cuenta = 'activa';
grant select on public.dishes_view, public.mamitas_public to anon, authenticated;

-- Calificar el pedido: queda PENDIENTE DE APROBACIÓN y se avisa a la administradora
create or replace function public.submit_reviews(p_order uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v    public.orders%rowtype;
  v_r  int := (p->'mamita'->>'rating')::int;
  d    jsonb;
  v_dr int;
  a    record;
begin
  select * into v from public.orders where id = p_order for update;
  if not found or v.comensal_id <> auth.uid() then raise exception 'PEDIDO_NO_EXISTE'; end if;
  if v.status <> 'entregado' then raise exception 'AUN_NO_ENTREGADO'; end if;
  if v.rating is not null then raise exception 'YA_VALORADO'; end if;
  if v_r is null or v_r not between 1 and 5 then raise exception 'VALORACION_INVALIDA'; end if;

  insert into public.reviews(kind, mamita_id, order_id, author_id, author_name, rating, body, verified, moderacion)
  values ('mamita', v.mamita_id, v.id, v.comensal_id, v.comensal_name, v_r, left(coalesce(p->'mamita'->>'body',''), 500), true, 'pendiente');

  for d in select * from jsonb_array_elements(coalesce(p->'dishes', '[]'::jsonb)) loop
    v_dr := (d->>'rating')::int;
    if v_dr is null or v_dr not between 1 and 5 then raise exception 'VALORACION_INVALIDA'; end if;
    if not exists (select 1 from public.order_items i where i.order_id = v.id and i.dish_id = (d->>'dish_id')::uuid) then
      raise exception 'PLATO_NO_ESTA_EN_EL_PEDIDO';
    end if;
    insert into public.reviews(kind, dish_id, mamita_id, order_id, author_id, author_name, rating, body, verified, moderacion)
    values ('dish', (d->>'dish_id')::uuid, v.mamita_id, v.id, v.comensal_id, v.comensal_name, v_dr, left(coalesce(d->>'body',''), 500), true, 'pendiente');
  end loop;

  update public.orders set rating = v_r, review = left(coalesce(p->'mamita'->>'body',''), 400) where id = p_order;
  for a in select id from public.profiles where role = 'admin' loop
    perform public.notify(a.id, '🍲 Nueva calificación por aprobar · ' || v.code,
      v.comensal_name || ' calificó con ' || v_r || ' ' || case when v_r = 1 then 'ollita' else 'ollitas' end || ' a ' || v.mamita_name
      || case when length(trim(coalesce(p->'mamita'->>'body',''))) > 0 then ': «' || left(trim(p->'mamita'->>'body'), 80) || '»' else '.' end, p_order, 'resena_pendiente');
  end loop;
  -- monedas: +5 por calificar; la mamita +10 si recibió 5 estrellas
  insert into public.points_ledger(user_id, delta, reason, detail, order_id)
  values (v.comensal_id, 5, 'resena', 'Calificaste el pedido ' || v.code, v.id) on conflict do nothing;
  if v_r = 5 then
    insert into public.points_ledger(user_id, delta, reason, detail, order_id)
    values (v.mamita_id, 10, 'cinco_estrellas', '★5 en el pedido ' || v.code, v.id) on conflict do nothing;
  end if;
end $$;

-- Comentario libre en un plato: también pasa por aprobación
create or replace function public.add_comment(p_dish uuid, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_me public.profiles%rowtype; v_dish public.dishes%rowtype; v_id uuid; a record;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if v_me.role is distinct from 'comensal' then raise exception 'SOLO_COMENSALES'; end if;
  if v_me.estado_cuenta = 'suspendida' then raise exception 'CUENTA_SUSPENDIDA'; end if;
  select * into v_dish from public.dishes where id = p_dish;
  if not found then raise exception 'PLATO_NO_EXISTE'; end if;
  if length(trim(coalesce(p_body,''))) < 2 then raise exception 'COMENTARIO_VACIO'; end if;
  if (select count(*) from public.reviews where author_id = v_me.id and kind = 'comment' and created_at > now() - interval '1 day') >= 10 then
    raise exception 'DEMASIADOS_COMENTARIOS';
  end if;
  insert into public.reviews(kind, dish_id, mamita_id, author_id, author_name, body, verified, moderacion)
  values ('comment', v_dish.id, v_dish.mamita_id, v_me.id, v_me.full_name, left(trim(p_body), 500),
          exists (select 1 from public.orders o join public.order_items i on i.order_id = o.id
                   where o.comensal_id = v_me.id and o.status = 'entregado' and i.dish_id = v_dish.id), 'pendiente')
  returning id into v_id;
  for a in select id from public.profiles where role = 'admin' loop
    perform public.notify(a.id, '💬 Nuevo comentario por aprobar', v_me.full_name || ' en ' || v_dish.name || ': «' || left(trim(p_body), 80) || '»', null, 'resena_pendiente');
  end loop;
  return v_id;
end $$;

-- Aprobar o rechazar (la calificación de un pedido se revisa completa: mamita + platitos)
create or replace function public.admin_moderar_resena(p_id uuid, p_decision text, p_motivo text default '') returns void
language plpgsql security definer set search_path = public as $$
declare v public.reviews%rowtype; v_estado text; v_motivo text := left(trim(coalesce(p_motivo, '')), 200); v_dish text; v_code text;
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  if p_decision not in ('aprobar','rechazar') then raise exception 'ACCION_INVALIDA'; end if;
  select * into v from public.reviews where id = p_id for update;
  if not found then raise exception 'RESENA_NO_EXISTE'; end if;
  v_estado := case p_decision when 'aprobar' then 'aprobado' else 'rechazado' end;
  if v_estado = 'rechazado' and v_motivo = '' then v_motivo := 'No cumple las normas de la comunidad de MAMAYS.'; end if;
  update public.reviews set moderacion = v_estado, moderado_at = now(), motivo_rechazo = case when v_estado = 'rechazado' then v_motivo else '' end
   where id = p_id or (v.order_id is not null and v.kind = 'mamita' and order_id = v.order_id and kind = 'dish');
  select code into v_code from public.orders where id = v.order_id;
  select name into v_dish from public.dishes where id = v.dish_id;
  perform public.log_admin('resena_' || p_decision, v.author_name || coalesce(' · ' || v_code, '') || ': «' || left(v.body, 60) || '»',
    jsonb_build_object('estrellas', v.rating, 'motivo', v_motivo));
  if v_estado = 'aprobado' then
    perform public.notify(v.author_id, '✅ Tu comentario fue aprobado',
      case when v.rating is not null then 'Tu calificación de ' || v.rating || ' ' || case when v.rating = 1 then 'ollita' else 'ollitas' end || ' ya se ve en MAMAYS. ¡Gracias por compartir tu experiencia!'
           else 'Tu comentario ya se ve en MAMAYS. ¡Gracias por compartir tu experiencia!' end, v.order_id, 'resena_aprobada');
    perform public.notify(v.mamita_id,
      case when v.kind = 'comment' then 'Nuevo comentario en ' || coalesce(v_dish, 'tu platito') else 'Nueva calificación: ' || v.rating || ' ollitas' end,
      v.author_name || case when v.kind = 'comment' then ': ' || left(v.body, 80) else ' calificó su pedido' || coalesce(' ' || v_code, '') || '.' end, v.order_id, 'resena_publicada');
  else
    perform public.notify(v.author_id, 'Tu comentario no fue publicado', v_motivo, v.order_id, 'resena_rechazada');
  end if;
end $$;
revoke all on function public.admin_moderar_resena(uuid, text, text) from public, anon;
grant execute on function public.admin_moderar_resena(uuid, text, text) to authenticated;

-- Panel de calificaciones: pendientes, revisadas y PROMEDIO DE SATISFACCIÓN
create or replace function public.admin_calificaciones() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(x order by (x->>'moderacion' = 'pendiente') desc, x->>'created_at' desc) from (
      select jsonb_build_object('id', r.id, 'kind', r.kind, 'rating', r.rating, 'body', r.body, 'author_name', r.author_name,
        'mamita_name', m.full_name, 'dish_name', dd.name, 'order_code', o.code, 'created_at', r.created_at,
        'moderacion', r.moderacion, 'moderado_at', r.moderado_at, 'motivo_rechazo', r.motivo_rechazo,
        'platos', coalesce((select jsonb_agg(jsonb_build_object('dish_name', d2.name, 'rating', r2.rating, 'body', r2.body))
                   from public.reviews r2 join public.dishes d2 on d2.id = r2.dish_id where r.kind = 'mamita' and r2.order_id = r.order_id and r2.kind = 'dish'), '[]'::jsonb)) x
      from public.reviews r join public.profiles m on m.id = r.mamita_id
      left join public.dishes dd on dd.id = r.dish_id left join public.orders o on o.id = r.order_id
      where r.kind in ('mamita','comment')
      order by (r.moderacion = 'pendiente') desc, r.created_at desc limit 300) t), '[]'::jsonb),
    'resumen', (select jsonb_build_object(
        'promedio', round(avg(rating) filter (where moderacion = 'aprobado'), 2),
        'aprobadas', count(*) filter (where moderacion = 'aprobado'),
        'pendientes', (select count(*) from public.reviews where moderacion = 'pendiente' and kind in ('mamita','comment')),
        'rechazadas', count(*) filter (where moderacion = 'rechazado'),
        'distribucion', jsonb_build_object('1', count(*) filter (where moderacion = 'aprobado' and rating = 1), '2', count(*) filter (where moderacion = 'aprobado' and rating = 2),
          '3', count(*) filter (where moderacion = 'aprobado' and rating = 3), '4', count(*) filter (where moderacion = 'aprobado' and rating = 4),
          '5', count(*) filter (where moderacion = 'aprobado' and rating = 5)))
      from public.reviews where kind = 'mamita'));
end $$;
revoke all on function public.admin_calificaciones() from public, anon;
grant execute on function public.admin_calificaciones() to authenticated;

-- =====================================================================
-- v7.1 · ALERTA DE LAS 11:30 ENVIADA POR LA ADMINISTRADORA
--  · Sola: todos los días a las 11:30 a. m. la app la muestra a mamitas, comensales y supervisores.
--  · Además la administradora puede enviarla AHORA (para probarla en la prueba real).
-- =====================================================================
create or replace function public.admin_alerta_revisar_ahora() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  insert into public.notifications(user_id, title, body, kind)
  select id, '⏰ ¡Revisa tus pedidos!',
         case role when 'mamita' then 'Aviso de MAMAYS: revisa tus pedidos y organiza la preparación. Los pedidos siguen abiertos.'
                   else 'Aviso de MAMAYS: revisa tus pedidos. Los pedidos siguen abiertos: aún puedes pedir tu almuerzo.' end,
         'alerta_1130'
    from public.profiles where role in ('comensal','mamita') and estado_cuenta = 'activa';
  get diagnostics n = row_count;
  perform public.log_admin('alerta_1130_enviar', 'Alerta «¡Revisa tus pedidos!»', jsonb_build_object('personas', n));
  return n;
end $$;
revoke all on function public.admin_alerta_revisar_ahora() from public, anon;
grant execute on function public.admin_alerta_revisar_ahora() to authenticated;

-- =====================================================================
-- v7.1 · RECLAMOS DE COMENSALES
--  · Comensal: en «Mis pedidos», bajo un pedido «Entregado» → «⚠️ Reportar un problema con mi pedido».
--    Elige UNA opción (llegó tarde / frío / incompleto / otro), comentario corto y foto opcional.
--    NO escribe el pedido, su nombre, la mamita ni la fecha: se toman del pedido.
--  · Administrador: «Reclamos de comensales» → revisa, responde (fecha y hora automáticas),
--    registra la solución y cierra. Estados: pendiente → respondido → cerrado.
-- =====================================================================
create table if not exists public.reclamos (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders(id) on delete cascade,
  comensal_id      uuid not null references public.profiles(id) on delete cascade,
  mamita_id        uuid not null references public.profiles(id) on delete cascade,
  order_code       text not null,
  comensal_name    text not null default '',
  mamita_name      text not null default '',
  categoria        text not null check (categoria in ('tarde','frio','incompleto','otro')),
  comentario       text not null default '' check (length(comentario) <= 500),
  foto_url         text not null default '',
  estado           text not null default 'pendiente' check (estado in ('pendiente','respondido','cerrado')),
  respuesta        text not null default '' check (length(respuesta) <= 800),
  solucion         text not null default '' check (solucion in ('','disculpa','beneficio','devolucion_parcial','devolucion_total','otra')),
  solucion_detalle text not null default '' check (length(solucion_detalle) <= 300),
  respondido_at    timestamptz,
  cerrado_at       timestamptz,
  created_at       timestamptz not null default now()
);
create unique index if not exists reclamos_uno_por_pedido on public.reclamos (order_id);
create index if not exists reclamos_estado on public.reclamos (estado, created_at desc);
alter table public.reclamos enable row level security;
drop policy if exists "reclamos: el comensal ve los suyos y el equipo todos" on public.reclamos;
create policy "reclamos: el comensal ve los suyos y el equipo todos" on public.reclamos for select to authenticated
  using (comensal_id = auth.uid() or public.es_admin());
-- se crean y responden solo con las funciones de abajo

-- La foto del reclamo la ve el equipo (además del comensal, que la subió a su carpeta)
create or replace function public.foto_reclamo_visible(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_name, '') <> '' and public.es_admin() and exists (select 1 from public.reclamos r where r.foto_url = p_name)
$$;
revoke all on function public.foto_reclamo_visible(text) from public, anon;
grant execute on function public.foto_reclamo_visible(text) to authenticated;
drop policy if exists "constancias: comensal y su mamita" on storage.objects;
create policy "constancias: comensal y su mamita" on storage.objects for select to authenticated
  using (
    bucket_id = 'vouchers' and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (select 1 from public.orders o where o.voucher_url = name and o.mamita_id = auth.uid())
      or public.constancia_delivery_mia(name)
      or public.foto_entrega_visible(name)
      or public.foto_reclamo_visible(name)
    )
  );

create or replace function public.texto_categoria_reclamo(p text) returns text language sql immutable set search_path = public as $$
  select case p when 'tarde' then '🕐 Llegó tarde' when 'frio' then '🥶 Llegó frío' when 'incompleto' then '📦 Llegó incompleto' else '❓ Otro problema' end
$$;
create or replace function public.texto_solucion_reclamo(p text) returns text language sql immutable set search_path = public as $$
  select case p when 'disculpa' then 'Disculpa y revisión del caso' when 'beneficio' then 'Beneficio para próximo pedido'
    when 'devolucion_parcial' then 'Devolución parcial' when 'devolucion_total' then 'Devolución total' when 'otra' then 'Otra solución' else '' end
$$;

-- Comensal: «Reportar un problema con mi pedido» (los datos del pedido se toman solos)
create or replace function public.comensal_reportar_problema(p_order uuid, p_categoria text, p_comentario text default '', p_foto text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare v public.orders%rowtype; v_id uuid; a record; v_com text := left(trim(coalesce(p_comentario, '')), 500); v_foto text := coalesce(p_foto, '');
begin
  select * into v from public.orders where id = p_order;
  if not found or v.comensal_id is distinct from auth.uid() then raise exception 'PEDIDO_NO_EXISTE'; end if;
  if v.status <> 'entregado' then raise exception 'AUN_NO_ENTREGADO'; end if;
  if p_categoria not in ('tarde','frio','incompleto','otro') then raise exception 'ELIGE_PROBLEMA'; end if;
  if p_categoria = 'otro' and length(v_com) < 3 then raise exception 'FALTA_COMENTARIO'; end if;
  if v_foto <> '' and split_part(v_foto, '/', 1) <> auth.uid()::text then raise exception 'FALTA_FOTO'; end if;
  if exists (select 1 from public.reclamos where order_id = p_order) then raise exception 'RECLAMO_YA_ENVIADO'; end if;
  insert into public.reclamos(order_id, comensal_id, mamita_id, order_code, comensal_name, mamita_name, categoria, comentario, foto_url)
  values (v.id, v.comensal_id, v.mamita_id, v.code, v.comensal_name, v.mamita_name, p_categoria, v_com, v_foto)
  returning id into v_id;
  for a in select id from public.profiles where role = 'admin' loop
    perform public.notify(a.id, '⚠️ Nuevo reclamo · ' || v.code,
      v.comensal_name || ': ' || public.texto_categoria_reclamo(p_categoria) || case when v_com <> '' then ' — «' || left(v_com, 80) || '»' else '' end
      || '. Respóndele hoy antes de las 6:00 p. m.', p_order, 'reclamo_nuevo');
  end loop;
  return v_id;
end $$;

-- Administrador: responder (la fecha y hora se registran solas) y registrar la solución
create or replace function public.admin_responder_reclamo(p_id uuid, p_respuesta text, p_solucion text, p_detalle text default '') returns void
language plpgsql security definer set search_path = public as $$
declare v public.reclamos%rowtype; v_resp text := left(trim(coalesce(p_respuesta, '')), 800); v_det text := left(trim(coalesce(p_detalle, '')), 300);
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  select * into v from public.reclamos where id = p_id for update;
  if not found then raise exception 'RECLAMO_NO_EXISTE'; end if;
  if v.estado = 'cerrado' then raise exception 'RECLAMO_CERRADO'; end if;
  if length(v_resp) < 5 then raise exception 'FALTA_RESPUESTA'; end if;
  if p_solucion not in ('disculpa','beneficio','devolucion_parcial','devolucion_total','otra') then raise exception 'ELIGE_SOLUCION'; end if;
  if p_solucion = 'otra' and length(v_det) < 3 then raise exception 'FALTA_DETALLE_SOLUCION'; end if;
  update public.reclamos set estado = 'respondido', respuesta = v_resp, solucion = p_solucion, solucion_detalle = v_det, respondido_at = now() where id = p_id;
  perform public.notify(v.comensal_id, '💛 MAMAYS respondió tu reporte · ' || v.order_code,
    v_resp || ' · Solución: ' || public.texto_solucion_reclamo(p_solucion) || case when v_det <> '' then ' (' || v_det || ')' else '' end, v.order_id, 'reclamo_respuesta');
  perform public.log_admin('reclamo_responder', v.order_code || ' · ' || v.comensal_name, jsonb_build_object('solucion', p_solucion, 'respuesta', v_resp));
end $$;

create or replace function public.admin_cerrar_reclamo(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v public.reclamos%rowtype;
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  select * into v from public.reclamos where id = p_id for update;
  if not found then raise exception 'RECLAMO_NO_EXISTE'; end if;
  if v.estado = 'cerrado' then raise exception 'RECLAMO_CERRADO'; end if;
  if v.estado <> 'respondido' then raise exception 'RESPONDE_PRIMERO'; end if;
  update public.reclamos set estado = 'cerrado', cerrado_at = now() where id = p_id;
  perform public.notify(v.comensal_id, '✅ Tu reclamo fue atendido · ' || v.order_code,
    'Cerramos tu reporte. Gracias por ayudarnos a mejorar. MAMAYS: escuchamos, respondemos y mejoramos.', v.order_id, 'reclamo_cerrado');
  perform public.log_admin('reclamo_cerrar', v.order_code || ' · ' || v.comensal_name, jsonb_build_object('solucion', v.solucion));
end $$;

-- Administrador: lista con indicadores
create or replace function public.admin_reclamos() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(to_jsonb(r) order by (r.estado = 'pendiente') desc, r.created_at desc) from public.reclamos r), '[]'::jsonb),
    'resumen', (select jsonb_build_object('pendientes', count(*) filter (where estado = 'pendiente'), 'respondidos', count(*) filter (where estado = 'respondido'),
                 'cerrados', count(*) filter (where estado = 'cerrado'), 'total', count(*)) from public.reclamos));
end $$;

revoke all on function public.comensal_reportar_problema(uuid, text, text, text) from public, anon;
revoke all on function public.admin_responder_reclamo(uuid, text, text, text) from public, anon;
revoke all on function public.admin_cerrar_reclamo(uuid) from public, anon;
revoke all on function public.admin_reclamos() from public, anon;
grant execute on function public.comensal_reportar_problema(uuid, text, text, text) to authenticated;
grant execute on function public.admin_responder_reclamo(uuid, text, text, text) to authenticated;
grant execute on function public.admin_cerrar_reclamo(uuid) to authenticated;
grant execute on function public.admin_reclamos() to authenticated;

-- =====================================================================
-- MAMAYS v7.2 · resultados de la prueba real (Sprint 6)
--  · La mamita decide: «Cerrar mis pedidos de hoy» / «Seguir recibiendo» (se reabre sola al día siguiente)
--  · Si el repartidor no marcó la entrega, el pedido se cierra como «Entregado» cuando el comensal confirma
--    «Ya me entregaron» o cuando la administradora lo marca
--  · Perfil de la mamita: video de presentación (enlace) para generar confianza
--  · Avisos de calificación en ollitas; «Reseñas publicadas» solo muestra las aprobadas
-- =====================================================================
alter table public.profiles add column if not exists pedidos_cerrados_dia date;
alter table public.profiles add column if not exists video_presentacion text not null default '';

create or replace function public.hoy_lima() returns date language sql stable set search_path = public as $$
  select (public.ahora() at time zone 'America/Lima')::date
$$;

create or replace function public.mamita_cerrar_pedidos(p_cerrar boolean) returns void
language plpgsql security definer set search_path = public as $$
declare yo public.profiles;
begin
  select * into yo from public.profiles where id = auth.uid();
  if yo.role is distinct from 'mamita' then raise exception 'SOLO_MAMITAS'; end if;
  update public.profiles set pedidos_cerrados_dia = case when p_cerrar then public.hoy_lima() else null end where id = yo.id;
end $$;
revoke all on function public.mamita_cerrar_pedidos(boolean) from public, anon;
grant execute on function public.mamita_cerrar_pedidos(boolean) to authenticated;

create or replace function public.validar_cierre_mamita() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles p where p.id = new.mamita_id and p.pedidos_cerrados_dia = public.hoy_lima()) then
    raise exception 'MAMITA_CERRO_HOY';
  end if;
  return new;
end $$;
revoke all on function public.validar_cierre_mamita() from public, anon, authenticated;
drop trigger if exists orders_cierre_mamita on public.orders;
create trigger orders_cierre_mamita before insert on public.orders for each row execute function public.validar_cierre_mamita();

drop view if exists public.dishes_view;
create view public.dishes_view as
select
  d.*,
  c.sold,
  c.reserved,
  case when p.pedidos_cerrados_dia = public.hoy_lima() then 0 else greatest(d.portions - c.sold - c.reserved, 0) end as available,
  p.full_name as mamita_name,
  p.zone      as mamita_zone,
  p.estado_cuenta as mamita_estado,
  (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.kind = 'mamita' and r.mamita_id = d.mamita_id and r.moderacion = 'aprobado' and not r.oculta) as mamita_rating,
  (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.kind = 'dish' and r.dish_id = d.id and r.moderacion = 'aprobado' and not r.oculta) as rating,
  (select count(*) from public.reviews r where r.dish_id = d.id and not r.oculta and r.moderacion = 'aprobado')::int as review_count,
  (p.pedidos_cerrados_dia is not distinct from public.hoy_lima()) as mamita_cerro_hoy
from public.dishes d
join public.profiles p on p.id = d.mamita_id
cross join lateral public.dish_counts(d.id) c;

drop view if exists public.mamitas_public;
create view public.mamitas_public as
select
  p.id, p.full_name, p.zone, p.public_zone_label, p.bio,
  case when p.show_home then p.home_description else '' end as home_description,
  case when p.show_home then p.home_photos else '{}'::text[] end as home_photos,
  p.avatar_url, p.yape_name, p.yape_phone, p.plin_name, p.plin_phone, p.lat, p.lng, p.house_rules,
  (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.kind = 'mamita' and r.mamita_id = p.id and r.moderacion = 'aprobado' and not r.oculta) as rating,
  (select count(*) from public.reviews r where r.kind = 'mamita' and r.mamita_id = p.id and r.moderacion = 'aprobado' and not r.oculta)::int as rating_count,
  (select count(*) from public.dishes d where d.mamita_id = p.id and not d.paused and not d.oculto_admin)::int as dish_count,
  p.video_presentacion,
  (p.pedidos_cerrados_dia is not distinct from public.hoy_lima()) as cerro_hoy
from public.profiles p
where p.role = 'mamita' and p.estado_cuenta = 'activa';
grant select on public.dishes_view, public.mamitas_public to anon, authenticated;

-- cierre del pedido como «Entregado» cuando el repartidor no lo marcó
create or replace function public.cerrar_como_entregado(p_order uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare v public.orders%rowtype;
begin
  select * into v from public.orders where id = p_order for update;
  perform set_config('mamays.cierre_confirmado', '1', true);
  update public.orders set status = 'entregado', hora_entrega = now(), llegada_at = coalesce(llegada_at, now()),
         history = history || jsonb_build_array(jsonb_build_object('status', 'entregado', 'at', now(), 'reason', p_motivo)),
         comision = round(subtotal * coalesce((select comision_pct from public.app_config where id = 1), 15) / 100, 2)
   where id = p_order;
  perform set_config('mamays.cierre_confirmado', '', true);
  perform public.abonar_monedas_pedido(p_order);
  perform public.notify(v.mamita_id, '✅ Pedido entregado · ' || v.code, p_motivo || '. Confírmalo tocando «Pedido entregado».', p_order, 'repartidor_entrego');
  if v.repartidor_id is not null then
    perform public.notify(v.repartidor_id, '✅ El pedido ' || v.code || ' quedó como entregado', p_motivo || '. Recuerda marcar «Recogí» y «Entregué» en la app.', p_order, 'comensal_recibio');
  end if;
end $$;
revoke all on function public.cerrar_como_entregado(uuid, text) from public, anon, authenticated;

create or replace function public.comensal_confirmar_recibido(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v public.orders%rowtype;
begin
  select * into v from public.orders where id = p_order for update;
  if not found or v.comensal_id is distinct from auth.uid() then raise exception 'PEDIDO_NO_EXISTE'; end if;
  if v.mode <> 'delivery' then raise exception 'SIN_DELIVERY_ALIADO'; end if;
  if v.recibido_comensal_at is not null then raise exception 'YA_CONFIRMADO'; end if;
  if v.status not in ('listo','en_camino','entregado') then raise exception 'AUN_NO_LLEGA'; end if;
  update public.orders set recibido_comensal_at = now() where id = p_order;
  if v.status in ('listo','en_camino') then
    -- el repartidor no marcó «Entregué»: la confirmación del comensal cierra el pedido
    perform public.cerrar_como_entregado(p_order, 'Entrega confirmada por ' || split_part(v.comensal_name, ' ', 1));
    perform public.notify(v.comensal_id, '🎉 ¡Pedido entregado! · ' || v.code, 'Confirmaste que recibiste tu pedido. ¡Buen provecho! Cuéntanos qué tal estuvo.', p_order, 'estado_entregado');
  else
    perform public.notify(v.mamita_id, '🙋 ' || split_part(v.comensal_name, ' ', 1) || ' ya recibió su pedido · ' || v.code,
      'El comensal confirmó que le entregaron el pedido ' || v.code || '.', p_order, 'comensal_recibio');
    if v.repartidor_id is not null then
      perform public.notify(v.repartidor_id, '🙋 El comensal confirmó que recibió el pedido · ' || v.code,
        split_part(v.comensal_name, ' ', 1) || ' ya tiene su almuerzo.', p_order, 'comensal_recibio');
    end if;
  end if;
end $$;

create or replace function public.admin_marcar_entregado(p_order uuid, p_nota text default '') returns void
language plpgsql security definer set search_path = public as $$
declare v public.orders%rowtype; v_nota text := left(trim(coalesce(p_nota, '')), 200);
begin
  if not public.es_admin() then raise exception 'SOLO_ADMIN'; end if;
  select * into v from public.orders where id = p_order;
  if not found then raise exception 'PEDIDO_NO_EXISTE'; end if;
  if v.status not in ('listo','en_camino') then raise exception 'ESTADO_INVALIDO'; end if;
  perform public.cerrar_como_entregado(p_order, 'Marcado como entregado por la administradora' || case when v_nota <> '' then ' (' || v_nota || ')' else '' end);
  perform public.notify(v.comensal_id, '🎉 ¡Pedido entregado! · ' || v.code, 'MAMAYS registró la entrega de tu pedido. ¡Buen provecho! Cuéntanos qué tal estuvo.', p_order, 'estado_entregado');
  perform public.log_admin('pedido_marcar_entregado', v.code || ' · ' || v.mamita_name, jsonb_build_object('nota', v_nota, 'estado_anterior', v.status));
end $$;
revoke all on function public.admin_marcar_entregado(uuid, text) from public, anon;
grant execute on function public.admin_marcar_entregado(uuid, text) to authenticated;

-- v7.2 · el cierre por confirmación del comensal (o de la administradora) puede pasar el pedido a «Entregado»
create or replace function public.solo_repartidor_mueve() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.repartidor_id is not null and new.status is distinct from old.status and new.status in ('en_camino','entregado')
     and auth.uid() is distinct from new.repartidor_id and not public.es_admin() and auth.uid() is not null
     and coalesce(current_setting('mamays.cierre_confirmado', true), '') <> '1' then
    raise exception 'LO_LLEVA_EL_REPARTIDOR';
  end if;
  return new;
end $$;

-- v7.2 · si el comensal ya confirmó (y el pedido quedó «Entregado»), el «Entregué» del repartidor solo registra su ubicación
create or replace function public.repartidor_entregue(p_order uuid, p_lat double precision default null, p_lng double precision default null) returns void
language plpgsql security definer set search_path = public as $$
declare yo public.profiles; v public.orders%rowtype;
begin
  yo := public.repartidor_yo();
  select * into v from public.orders where id = p_order for update;
  if not found or v.repartidor_id is distinct from yo.id then raise exception 'NO_ES_TU_PEDIDO'; end if;
  if v.status = 'entregado' then
    update public.orders set ubicacion_entrega = coalesce(ubicacion_entrega, public.ubicacion_json(p_lat, p_lng)) where id = p_order;
    return;
  end if;
  if v.status <> 'en_camino' or v.hora_recojo is null then raise exception 'PRIMERO_RECOGI'; end if;
  update public.orders set status = 'entregado', hora_entrega = now(), ubicacion_entrega = public.ubicacion_json(p_lat, p_lng),
         llegada_at = coalesce(llegada_at, now()),
         history = history || jsonb_build_array(jsonb_build_object('status', 'entregado', 'at', now(), 'reason', 'Entregado por ' || yo.full_name)),
         comision = round(subtotal * coalesce((select comision_pct from public.app_config where id = 1), 15) / 100, 2)
   where id = p_order;
  perform public.abonar_monedas_pedido(p_order);
  perform public.notify(v.comensal_id, '🎉 ¡Pedido entregado! · ' || v.code,
    yo.full_name || ' marcó tu pedido como entregado. ¡Buen provecho! Cuéntanos qué tal estuvo: califica a ' || v.mamita_name || '.', p_order, 'estado_entregado');
  perform public.notify(v.mamita_id, '✅ El repartidor entregó el pedido · ' || v.code,
    yo.full_name || ' entregó el pedido ' || v.code || '. Confírmalo tocando «Pedido entregado».', p_order, 'repartidor_entrego');
end $$;


-- =====================================================================
-- MAMAYS v7.3
--  · Recorrido del repartidor: desde que marca «Recogí», cada posición del GPS se guarda en el pedido
--    (máx. 400 puntos, cada ~15 m) para que el comensal y la mamá vean por dónde va, sobre las calles.
--  · «Pagos recibidos»: el repartidor ve, por fecha, cada constancia de pago del delivery que le mandaron
--    los comensales (quién pagó, cuánto, código, hora y la captura).
-- =====================================================================
alter table public.orders add column if not exists recorrido jsonb not null default '[]'::jsonb;

drop function if exists public.repartidor_posicion(double precision, double precision);
create or replace function public.repartidor_posicion(p_lat double precision, p_lng double precision) returns text
language plpgsql security definer set search_path = public as $$
declare yo public.profiles; v public.orders%rowtype; v_res text := 'ok'; v_ult jsonb;
begin
  yo := public.repartidor_yo();
  if public.ubicacion_json(p_lat, p_lng) is null then raise exception 'UBICACION_INVALIDA'; end if;
  for v in select * from public.orders where repartidor_id = yo.id and status in ('listo','en_camino') loop
    update public.orders set repartidor_lat = p_lat, repartidor_lng = p_lng, posicion_at = now() where id = v.id;
    -- v7.3: ya recogido, se guarda el recorrido (un punto cada ~15 m, como máximo 400)
    if v.status = 'en_camino' then
      v_ult := v.recorrido -> -1;
      if v_ult is null or coalesce(public.dist_m(p_lat, p_lng, (v_ult->>0)::double precision, (v_ult->>1)::double precision), 1e9) >= 15 then
        update public.orders
           set recorrido = (select coalesce(jsonb_agg(e order by n), '[]'::jsonb)
                              from jsonb_array_elements(v.recorrido || jsonb_build_array(jsonb_build_array(round(p_lat::numeric, 6), round(p_lng::numeric, 6)))) with ordinality as t(e, n)
                             where n > jsonb_array_length(v.recorrido) + 1 - 400)
         where id = v.id;
      end if;
    end if;
    if v.status = 'en_camino' and v.llegada_at is null and coalesce(public.dist_m(p_lat, p_lng, v.delivery_lat, v.delivery_lng), 1e9) <= 100 then
      if public.marcar_llegada_reparto(v.id) then v_res := 'llego'; end if;
    end if;
  end loop;
  return v_res;
end $$;
revoke all on function public.repartidor_posicion(double precision, double precision) from public, anon;
grant execute on function public.repartidor_posicion(double precision, double precision) to authenticated;

-- Pagos del delivery que le llegaron al repartidor (más recientes primero; la app los agrupa por fecha)
create or replace function public.repartidor_pagos(p_dias int default 30) returns jsonb
language plpgsql security definer set search_path = public as $$
declare yo public.profiles;
begin
  yo := public.repartidor_yo();
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', o.id, 'code', o.code, 'comensal', coalesce(nullif(trim(o.receiver_name), ''), 'Comensal'),
             'monto', coalesce(o.tarifa_delivery, o.delivery_cost, 0), 'codigo', o.delivery_codigo_pago, 'pagado_at', o.delivery_pagado_at,
             'voucher', o.delivery_voucher_url, 'status', o.status, 'zona', o.delivery_zona) order by o.delivery_pagado_at desc)
    from public.orders o
    where o.repartidor_id = yo.id and o.delivery_pagado_at is not null
      and o.delivery_pagado_at >= now() - make_interval(days => greatest(1, least(coalesce(p_dias, 30), 90)))
  ), '[]'::jsonb);
end $$;
revoke all on function public.repartidor_pagos(int) from public, anon;
grant execute on function public.repartidor_pagos(int) to authenticated;

-- v7.3 · se quita el anuncio de ejemplo «Hoy se come rico, como en casa» del inicio del comensal
update public.banners set activo = false where titulo like 'Hoy se come rico, como en casa%';
