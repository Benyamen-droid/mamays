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
