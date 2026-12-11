/* v6.0 · Banners del inicio (los crea el supervisor) */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../data'
import type { Banner } from '../lib/types'

export function BannerVista({ b, onClick }: { b: Pick<Banner, 'titulo' | 'texto' | 'imagen' | 'boton'>; onClick?: () => void }) {
  return (
    <div className="relative flex min-h-[132px] items-center overflow-hidden rounded-[24px] p-4 text-white" style={{ background: 'linear-gradient(135deg,#F0418F,#D80062 60%,#A8004C)' }} data-testid="banner">
      <div className="relative z-[1] max-w-[62%]">
        <b className="block font-serif text-[20px] leading-tight">{b.titulo || 'Título del banner'}</b>
        {b.texto && <p className="mt-1 text-[12.5px] text-white/90">{b.texto}</p>}
        <button onClick={onClick} className="mt-2 rounded-full bg-white px-4 py-1.5 text-[13px] font-extrabold text-guinda">{b.boton || 'Ver platitos'}</button>
      </div>
      {b.imagen ? <img src={b.imagen} alt="" className="absolute -right-4 top-1/2 h-36 w-36 -translate-y-1/2 rounded-full border-4 border-white/40 object-cover" />
        : <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[76px]" aria-hidden>🍲</span>}
    </div>
  )
}

const RUTA: Record<Banner['destino'], string> = { platos: '/comensal', eventos: '/comensal/eventos/nuevo', monedas: '/comensal/monedas', favoritos: '/comensal/favoritos' }
/** Carrusel de banners activos para el inicio del comensal */
export function BannersInicio() {
  const [bs, setBs] = useState<Banner[]>([])
  const nav = useNavigate()
  useEffect(() => { api.bannersActivos('comensal').then(setBs).catch(() => {}) }, [])
  if (!bs.length) return null
  return (
    <div className="no-scrollbar -mx-5 mb-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5" aria-label="Promociones de MAMAYS" data-testid="banners-inicio">
      {bs.map((b) => (
        <div key={b.id} className="w-[88%] shrink-0 snap-center">
          <BannerVista b={b} onClick={() => { if (b.destino === 'platos') document.getElementById('lista-platitos')?.scrollIntoView({ behavior: 'smooth' }); else nav(RUTA[b.destino]) }} />
        </div>
      ))}
    </div>
  )
}
