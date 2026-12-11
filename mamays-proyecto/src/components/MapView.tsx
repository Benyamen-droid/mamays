import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { capaBase } from '../lib/mapaBase'
import 'leaflet/dist/leaflet.css'
import type { DishView, MamitaPublic } from '../lib/types'
import { PUNO_CENTER, ZONA_COORDS } from '../lib/constants'
import { openMapsSearch } from '../lib/maps'
import { soles } from '../lib/format'
import { nivel } from './Cocina'
import { dishFallbackArt } from './ui'
import { respaldoRemoto } from '../data/realPhotos'

export type ModoMapa = 'mamitas' | 'platos' | 'favoritos'

const SVGNS = 'http://www.w3.org/2000/svg'
/** Marcador de mamita: una ollita de barro con vapor y la inicial; el borde toma el color de su calificación */
function iconoOlla(mm: MamitaPublic) {
  const color = mm.rating != null ? nivel(mm.rating).color : '#8A6A5E'
  const root = document.createElement('div'); root.className = 'mk-cuerpo'
  root.innerHTML = `<svg xmlns="${SVGNS}" viewBox="0 0 56 64" width="46" height="52" aria-hidden="true">
    <g fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".95">
      <path class="mk-vapor" d="M20 15c-4-4 4-6 0-11"/><path class="mk-vapor" style="animation-delay:.6s" d="M28 14c-4-4 4-6 0-12"/><path class="mk-vapor" style="animation-delay:1.2s" d="M36 15c-4-4 4-6 0-11"/>
    </g>
    <path d="M28 62 L21 50 h14 Z" fill="${color}"/>
    <path d="M9 24 C6 34 10 51 28 52 C46 51 50 34 47 24 Z" fill="#B4532E" stroke="${color}" stroke-width="3"/>
    <path d="M9 30 C2 29 2 38 9 37 M47 30 C54 29 54 38 47 37" fill="none" stroke="#7A321C" stroke-width="3" stroke-linecap="round"/>
    <ellipse cx="28" cy="24" rx="21" ry="5.5" fill="#7A321C" stroke="${color}" stroke-width="3"/>
    <ellipse cx="28" cy="24.5" rx="16" ry="3" fill="#F4B54C"/>
    <text x="28" y="44" text-anchor="middle" font-family="Poppins,Arial,sans-serif" font-weight="800" font-size="15" fill="#fff"></text>
  </svg>`
  root.querySelector('text')!.textContent = (mm.full_name.trim()[0] || 'M').toUpperCase()
  const w = document.createElement('div'); w.append(root)
  return L.divIcon({ className: 'mk-olla', html: w, iconSize: [46, 52], iconAnchor: [23, 52], popupAnchor: [0, -46] })
}

/** Marcador de plato: un platito con la foto del plato, cubiertos y el precio; los favoritos llevan corazón */
function iconoPlato(d: DishView, fav: boolean) {
  const color = fav ? '#D80062' : d.rating != null ? nivel(d.rating).color : '#4A3238'
  const root = document.createElement('div'); root.className = 'mk-cuerpo'; root.style.setProperty('--c', color)
  const aro = document.createElement('div'); aro.className = 'mk-plato-aro'
  const img = document.createElement('img'); img.alt = ''; img.referrerPolicy = 'no-referrer'
  img.src = d.photos[0] || dishFallbackArt(d.name)
  const remota = d.photos[0] ? respaldoRemoto(d.photos[0]) : null
  img.onerror = () => { if (remota && img.src !== remota && !img.dataset.r) { img.dataset.r = '1'; img.src = remota } else { img.onerror = null; img.src = dishFallbackArt(d.name) } }
  aro.append(img)
  const tenedor = document.createElement('span'); tenedor.className = 'mk-cubiertos'; tenedor.style.left = '-9px'; tenedor.textContent = '🍴'
  const precio = document.createElement('span'); precio.className = 'mk-precio'; precio.textContent = `${fav ? '❤ ' : ''}${soles(d.price)}`
  const pico = document.createElement('div'); pico.className = 'mk-plato-pico'
  root.append(pico, aro, tenedor, precio)
  const w = document.createElement('div'); w.append(root)
  return L.divIcon({ className: 'mk-plato', html: w, iconSize: [52, 62], iconAnchor: [26, 60], popupAnchor: [0, -54] })
}

const posMamita = (mm: MamitaPublic, i: number): [number, number] => {
  const base = mm.lat != null && mm.lng != null ? [mm.lat, mm.lng] : ZONA_COORDS[mm.zone] ?? PUNO_CENTER
  return [base[0] + (i % 3) * 0.0004, base[1] - (i % 2) * 0.0004]
}

/**
 * Mapa (OpenStreetMap, sin API key) con marcadores de cocina:
 * · “Mamitas”: ollitas de barro humeando en la ZONA pública de cada mamita (nunca su dirección exacta).
 * · “Platos” / “Mis favoritos”: platitos con la foto del plato alrededor de la cocina de su mamita.
 */
export function MapView({ mamitas, dishes = [], favs = [], onSelect, onSelectDish, height = 280, modoInicial = 'mamitas' }: {
  mamitas: MamitaPublic[]; dishes?: DishView[]; favs?: string[]
  onSelect?: (id: string) => void; onSelectDish?: (id: string) => void; height?: number; modoInicial?: ModoMapa
}) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const [modo, setModo] = useState<ModoMapa>(modoInicial)
  const conPlatos = dishes.length > 0

  useEffect(() => {
    if (!el.current || map.current) return
    map.current = L.map(el.current, { zoomControl: true, attributionControl: true, zoomAnimation: false, markerZoomAnimation: false }).setView(PUNO_CENTER, 14)
    capaBase(map.current, { maxZoom: 18 })
    return () => { map.current?.remove(); map.current = null }
  }, [])

  useEffect(() => {
    const m = map.current
    if (!m) return
    const layer = L.layerGroup().addTo(m)
    const pts: [number, number][] = []
    const posDe = new Map<string, [number, number]>()
    mamitas.forEach((mm, i) => posDe.set(mm.id, posMamita(mm, i)))

    if (modo === 'mamitas' || !conPlatos) {
      mamitas.forEach((mm) => {
        const pos = posDe.get(mm.id)!
        pts.push(pos)
        const box = document.createElement('div')
        const b = document.createElement('b'); b.textContent = `🍲 ${mm.full_name}`
        const z = document.createElement('div'); z.textContent = `${mm.public_zone_label || mm.zone} · ${mm.dish_count} platitos hoy`
        const r = document.createElement('div'); r.style.cssText = 'font-size:12px;margin-top:2px'
        r.textContent = mm.rating != null ? `${mm.rating.toFixed(1).replace('.', ',')} ollitas · nivel ${nivel(mm.rating).texto.toLowerCase()}` : 'Nueva · sin ollitas aún'
        const btn = document.createElement('button')
        btn.textContent = 'Abrir en Google Maps'
        btn.style.cssText = 'margin-top:6px;background:#D80062;color:#fff;border:0;border-radius:999px;padding:6px 10px;font-weight:700;font-size:12px'
        btn.onclick = () => openMapsSearch({ lat: pos[0], lng: pos[1] })
        box.append(b, z, r, btn)
        L.marker(pos, { icon: iconoOlla(mm), title: mm.full_name, alt: `Cocina de ${mm.full_name}` }).addTo(layer).bindPopup(box).on('click', () => onSelect?.(mm.id))
      })
    } else {
      const lista = dishes.filter((d) => posDe.has(d.mamita_id) && (modo === 'platos' || favs.includes(d.id)))
      const porMamita = new Map<string, number>()
      lista.forEach((d) => {
        const k = porMamita.get(d.mamita_id) ?? 0; porMamita.set(d.mamita_id, k + 1)
        const [la, ln] = posDe.get(d.mamita_id)!
        // los platos de una misma cocina se reparten en círculo alrededor de ella
        const ang = k * 2.1, rad = k === 0 ? 0 : 0.0007 + k * 0.00018
        const pos: [number, number] = [la + Math.sin(ang) * rad, ln + Math.cos(ang) * rad * 1.15]
        pts.push(pos)
        const fav = favs.includes(d.id)
        const box = document.createElement('div')
        const b = document.createElement('b'); b.textContent = d.name
        const z = document.createElement('div'); z.textContent = `${soles(d.price)} · de ${d.mamita_name}${d.available === 0 ? ' · agotado' : ''}`
        const btn = document.createElement('button')
        btn.textContent = 'Ver plato'
        btn.style.cssText = 'margin-top:6px;background:#D80062;color:#fff;border:0;border-radius:999px;padding:6px 12px;font-weight:700;font-size:12px'
        btn.onclick = () => onSelectDish?.(d.id)
        box.append(b, z, btn)
        L.marker(pos, { icon: iconoPlato(d, fav), title: d.name, alt: d.name, zIndexOffset: fav ? 500 : 0 }).addTo(layer).bindPopup(box)
      })
    }
    if (pts.length > 1) m.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 16 })
    else if (pts.length === 1) m.setView(pts[0], 15)
    return () => { layer.remove() }
  }, [mamitas, dishes, favs, modo, conPlatos, onSelect, onSelectDish])

  const vacioFav = modo === 'favoritos' && !dishes.some((d) => favs.includes(d.id))
  return (
    <div>
      {conPlatos && (
        <div className="mb-2 grid grid-cols-3 gap-1.5 rounded-2xl bg-crema-200 p-1" role="tablist" aria-label="Qué ver en el mapa">
          {([['mamitas', '🍲 Mamitas'], ['platos', '🍽️ Platos'], ['favoritos', '❤️ Favoritos']] as [ModoMapa, string][]).map(([k, t]) => (
            <button key={k} role="tab" aria-selected={modo === k} onClick={() => setModo(k)}
              className={`rounded-xl py-2 text-[12.5px] font-bold transition ${modo === k ? 'bg-white text-guinda shadow-sm' : 'text-cafe'}`}>{t}</button>
          ))}
        </div>
      )}
      <div className="relative">
        <div ref={el} style={{ height }} data-mapa-pc className="isolate relative z-0 w-full overflow-hidden rounded-[20px] border border-borde" role="region" aria-label="Mapa de mamitas y platos" data-modo={modo} />
        {vacioFav && <div className="pointer-events-none absolute inset-x-6 top-1/2 z-[5] -translate-y-1/2 rounded-2xl bg-white/95 p-3 text-center text-sm text-cafe shadow">Aún no tienes favoritos. Toca el ❤️ de un plato para verlo aquí.</div>}
      </div>
    </div>
  )
}
