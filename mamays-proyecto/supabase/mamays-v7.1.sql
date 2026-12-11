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
