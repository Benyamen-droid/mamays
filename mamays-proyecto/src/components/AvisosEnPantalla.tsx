import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth, useNotifications } from '../context/AppContext'
import { NotiCelular } from '../context/Cierre'
import { notificarSistema } from '../lib/notificaciones'
import { vibrar } from '../lib/vozVibracion'
import type { AppNotification } from '../lib/types'
import { COLOR_ETAPA, IconoEtapa, etapaDeAviso } from './Etapas'

export const tituloLimpio = (t: string) => t.replace(/\s*·\s*MAM-\d+\s*$/, '')

// Cada aviso se muestra en pantalla UNA sola vez en este celular (aunque se actualice la pantalla o se vuelva a entrar)
const KEY_MOSTRADOS = 'mamays-avisos-mostrados'
const mostrados = (): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(KEY_MOSTRADOS) || '[]')) } catch { return new Set() } }
const marcarMostrado = (id: string) => { try { const s = [...mostrados(), id].slice(-300); localStorage.setItem(KEY_MOSTRADOS, JSON.stringify(s)) } catch { /* */ } }

/**
 * Cuando llega un aviso nuevo (pedido aceptado, en preparación, listo, salió, llegó…), aparece en la
 * PANTALLA del celular: como notificación del sistema en el APK y, dentro de la app, bajando desde arriba
 * con su ícono animado. Tocarlo abre el pedido.
 */
export function AvisosEnPantalla() {
  const { items, cargado } = useNotifications()
  const { profile } = useAuth()
  const nav = useNavigate()
  const vistos = useRef<Set<string> | null>(null)
  const [cola, setCola] = useState<AppNotification[]>([])
  useEffect(() => { if (!profile) { vistos.current = null; setCola([]) } }, [profile])
  useEffect(() => {
    if (!profile || !cargado) return
    if (vistos.current === null) {
      // al abrir la app: se muestra el último aviso sin leer de los últimos 10 minutos; el resto ya no se repite
      vistos.current = new Set(items.map((n) => n.id))
      const ya = mostrados()
      const ultimo = items.find((n) => !n.read && !ya.has(n.id) && Date.now() - new Date(n.created_at).getTime() < 10 * 60_000)
      if (ultimo) setCola([ultimo])
      return
    }
    const ya = mostrados()
    const nuevos = items.filter((n) => !vistos.current!.has(n.id) && !ya.has(n.id) && !n.read && Date.now() - new Date(n.created_at).getTime() < 10 * 60_000)
    items.forEach((n) => vistos.current!.add(n.id))
    if (!nuevos.length) return
    nuevos.forEach((n) => { marcarMostrado(n.id); notificarSistema({ id: n.id, title: tituloLimpio(n.title), body: n.body }) })
    // v7.0: avisos importantes del reparto vibran (repartidor: pedido listo; comensal/mamá: salió, entregado)
    // v7.1: la LLEGADA del pedido vibra fuerte (comensal y mamá); el pago del delivery y las confirmaciones también vibran
    if (nuevos.some((n) => ['llegada', 'repartidor_llego'].includes(n.kind ?? ''))) vibrar([500, 150, 500, 150, 800])
    else if (nuevos.some((n) => ['pedido_listo', 'pedido_preparandose', 'estado_en_camino', 'repartidor_recogio', 'estado_entregado', 'repartidor_entrego', 'estado_listo', 'delivery_pagado', 'comensal_recibio', 'mamita_confirmo', 'foto_entrega'].includes(n.kind ?? ''))) vibrar([220, 100, 220])
    setCola([nuevos[0]]) // el aviso más nuevo aparece al instante (reemplaza al anterior)
    // v7.3 · el repartidor marcó «Recogí»: al comensal se le abre SOLA la ruta en vivo del delivery
    const salio = profile.role === 'comensal' ? nuevos.find((x) => x.kind === 'estado_en_camino' && x.order_id) : null
    if (salio && !location.hash.includes(`/comensal/pedidos/${salio.order_id}`)) nav(`/comensal/pedidos/${salio.order_id}?ruta=1`)
  }, [items, cargado, profile])
  const cerrar = useCallback(() => setCola((c) => c.slice(1)), [])
  const n = cola[0]
  useEffect(() => { if (n) marcarMostrado(n.id) }, [n])
  if (!n) return null
  const e = etapaDeAviso(n)
  const abrir = () => {
    if (!n.order_id) return
    nav(profile?.role === 'mamita' ? `/mamita/pedidos?o=${n.order_id}` : profile?.role === 'repartidor' ? '/repartidor' : profile?.role === 'admin' ? (n.kind === 'foto_entrega' ? '/admin?s=repartidores' : n.kind === 'reclamo_nuevo' ? '/admin?s=reclamos' : n.kind === 'resena_pendiente' ? '/admin?s=resenas' : '/admin?s=delivery') : `/comensal/pedidos/${n.order_id}`)
  }
  return <NotiCelular key={n.id} testid="noti-pedido" titulo={tituloLimpio(n.title)} texto={n.body} onClose={cerrar} onOpen={abrir}
    icono={<IconoEtapa tipo={e} size={46} />} fondo={COLOR_ETAPA[e]} />
}
