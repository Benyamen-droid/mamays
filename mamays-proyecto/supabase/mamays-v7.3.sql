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
