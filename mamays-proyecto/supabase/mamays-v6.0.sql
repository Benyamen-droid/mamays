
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
