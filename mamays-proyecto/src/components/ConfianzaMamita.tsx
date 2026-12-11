/* =====================================================================
   v7.2 · Resultados de la prueba real (Sprint 6)
   · «Generar confianza antes de vender»: video de presentación de la mamita y testimonios de comensales
   · «Gestionar disponibilidad y cierre de pedidos»: la mamita cierra sus pedidos de hoy o sigue recibiendo
   ===================================================================== */
import { useState } from 'react'
import { BadgeCheck, PlayCircle } from 'lucide-react'
import { api, mensajeError } from '../data'
import { useAuth, useToast } from '../context/AppContext'
import type { Review } from '../lib/types'
import { Avatar } from './ui'
import { Ollitas } from './Cocina'

/** id de un video de YouTube (youtu.be/…, youtube.com/watch?v=…, /shorts/…) */
export function idYoutube(url: string) {
  const m = url.trim().match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/))([\w-]{6,})/i)
  return m?.[1] ?? null
}
export function videoValido(url: string) {
  const u = url.trim()
  return u === '' || /^https:\/\/(www\.|m\.|vm\.|vt\.)?(youtube\.com|youtu\.be|tiktok\.com|facebook\.com|fb\.watch)\//i.test(u)
}
const fuente = (url: string) => /tiktok/i.test(url) ? 'TikTok' : /facebook|fb\.watch/i.test(url) ? 'Facebook' : 'YouTube'

/** Video de presentación: YouTube se ve dentro de la app; TikTok y Facebook se abren en su app */
export function VideoPresentacion({ url, nombre }: { url?: string; nombre: string }) {
  if (!url?.trim()) return null
  const id = idYoutube(url)
  return (
    <section className="tarjeta mt-4 overflow-hidden" data-testid="video-presentacion">
      <p className="px-4 pt-4 text-[12px] font-extrabold uppercase tracking-wider text-guinda">🎥 Conoce a {nombre}</p>
      {id ? (
        <div className="mt-3 aspect-video w-full bg-black">
          <iframe className="h-full w-full" src={`https://www.youtube-nocookie.com/embed/${id}?rel=0`} title={`Video de presentación de ${nombre}`}
            allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowFullScreen loading="lazy" />
        </div>
      ) : (
        <a href={url} target="_blank" rel="noopener noreferrer" className="m-4 flex items-center gap-3 rounded-2xl bg-guinda-50 p-4 font-bold text-guinda" data-testid="abrir-video">
          <PlayCircle size={34} /> <span className="flex-1">Ver su video de presentación en {fuente(url)}</span>
        </a>
      )}
      <p className="px-4 pb-4 pt-2 text-[13px] text-gris">Mira quién cocina tu almuerzo y cómo lo prepara.</p>
    </section>
  )
}

/** Testimonios: calificaciones APROBADAS de 4 o 5 ollitas, con comentario, de compras verificadas */
export function Testimonios({ reviews, nombre }: { reviews: Review[]; nombre: string }) {
  const lista = reviews
    .filter((r) => r.kind === 'mamita' && (r.moderacion ?? 'aprobado') === 'aprobado' && !r.oculta && (r.rating ?? 0) >= 4 && r.body.trim().length >= 8)
    .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.created_at.localeCompare(a.created_at))
    .slice(0, 6)
  if (!lista.length) return null
  return (
    <section className="mt-6" data-testid="testimonios">
      <h2 className="font-serif text-2xl font-bold">💛 Testimonios</h2>
      <p className="text-[13px] text-gris">Comensales que ya probaron la sazón de {nombre}.</p>
      <div className="-mx-5 mt-3 flex snap-x gap-3 overflow-x-auto px-5 pb-2">
        {lista.map((r) => (
          <figure key={r.id} className="tarjeta w-[260px] shrink-0 snap-start p-4" data-testid="testimonio">
            <Ollitas value={r.rating} size={16} />
            <blockquote className="mt-2 line-clamp-5 text-[15px] leading-snug text-tinta">“{r.body}”</blockquote>
            <figcaption className="mt-3 flex items-center gap-2">
              <Avatar name={r.author_name} size={30} />
              <span className="min-w-0 flex-1 truncate text-[13px] font-bold">{r.author_name.split(' ')[0]}</span>
              {r.verified && <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-ok"><BadgeCheck size={13} /> Compra verificada</span>}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  )
}

/** Mamita · «¿Sigues recibiendo pedidos hoy?» — se reabre sola al día siguiente */
export function CierrePedidosMamita() {
  const { profile, refresh } = useAuth()
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const cerrado = profile?.pedidos_cerrados_dia === hoy
  async function cambiar(cerrar: boolean) {
    setBusy(true)
    try { await api.mamitaCerrarPedidos(cerrar); await refresh(); toast(cerrar ? '🔴 Cerraste tus pedidos de hoy. Mañana se abren solos.' : '🟢 ¡Listo! Sigues recibiendo pedidos') }
    catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
  }
  return (
    <div className={`mb-4 rounded-[22px] border-2 p-4 ${cerrado ? 'border-[#F2B3AE] bg-[#FFF3F2]' : 'border-[#F6B8D5] bg-[#FDEBF4]'}`} data-testid="cierre-pedidos-mamita" data-estado={cerrado ? 'cerrado' : 'abierto'}>
      <p className="text-[17px] font-extrabold text-tinta">{cerrado ? '🔴 Pedidos cerrados por hoy' : '🟢 Estás recibiendo pedidos'}</p>
      <p className="mt-0.5 text-[13.5px] text-cafe">{cerrado ? 'Los comensales ven tus platitos como «Cerrado hoy». Mañana se abren solos.' : 'Si ya no te alcanza el tiempo o las porciones, cierra tus pedidos de hoy.'}</p>
      {cerrado
        ? <button disabled={busy} onClick={() => cambiar(false)} className="mt-3 w-full rounded-full bg-[#1D9A5B] py-3 text-[16px] font-extrabold text-white disabled:opacity-60" data-testid="seguir-recibiendo">🟢 Seguir recibiendo pedidos</button>
        : <button disabled={busy} onClick={() => cambiar(true)} className="mt-3 w-full rounded-full bg-guinda py-3 text-[16px] font-extrabold text-white shadow-[0_10px_20px_-10px_rgb(216_0_98/0.8)] disabled:opacity-60" data-testid="cerrar-pedidos-hoy">Cerrar mis pedidos de hoy</button>}
    </div>
  )
}
