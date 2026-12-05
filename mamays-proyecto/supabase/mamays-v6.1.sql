-- MAMAYS v6.1 · El aviso «ya salió» usa el horario de entrega que eligió la mamita (antes: 12:30–1:30 fijo)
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
