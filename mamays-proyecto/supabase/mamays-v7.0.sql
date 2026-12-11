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

