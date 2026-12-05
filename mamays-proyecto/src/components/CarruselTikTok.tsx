/* v7.0 · Tarjetas en carrusel VERTICAL, como TikTok: se desliza hacia arriba, una tarjeta por pantalla,
   con puntitos a la derecha que muestran en cuál vas. Lo usan la bienvenida de la mamá y la del repartidor. */
import { useCallback, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'

export interface TarjetaTikTok { emoji: string; titulo: string; grafico?: ReactNode; cuerpo: ReactNode }

export function CarruselTikTok({ tarjetas, testid = 'guia-carrusel' }: { tarjetas: TarjetaTikTok[]; testid?: string }) {
  const pista = useRef<HTMLDivElement>(null)
  const [i, setI] = useState(0)
  const total = tarjetas.length
  const ir = useCallback((n: number) => {
    const el = pista.current; if (!el) return
    const k = Math.max(0, Math.min(total - 1, n))
    el.scrollTo({ top: k * el.clientHeight, behavior: 'smooth' })
    setI(k)
  }, [total])
  const alDeslizar = () => {
    const el = pista.current; if (!el || !el.clientHeight) return
    setI(Math.round(el.scrollTop / el.clientHeight))
  }

  return (
    <div className="relative flex flex-1 flex-col pb-4" data-testid={testid}>
      <div className="px-5 pt-1 text-center text-xs font-bold text-white/85" data-testid="guia-contador">{i + 1} de {total}</div>
      <div className="relative mt-2 flex-1">
        <div ref={pista} onScroll={alDeslizar} className="no-scrollbar absolute inset-0 snap-y snap-mandatory overflow-y-auto overscroll-contain" style={{ scrollbarWidth: 'none' }}>
          {tarjetas.map((t, k) => (
            <section key={k} className="flex h-full w-full snap-start snap-always items-stretch py-1.5 pl-5 pr-11" aria-roledescription="tarjeta" aria-label={`${k + 1} de ${total}: ${t.titulo}`} data-testid={`tarjeta-${k + 1}`}>
              <div className="flex w-full flex-col overflow-y-auto rounded-[30px] bg-white px-5 pb-5 pt-5 text-tinta shadow-2xl">
                <div className="flex items-center justify-center gap-2">
                  <span className="text-[28px] leading-none" aria-hidden>{t.emoji}</span>
                  <h2 className="font-serif text-[25px] font-bold leading-tight text-guinda">{t.titulo}</h2>
                </div>
                <div className="flex flex-1 flex-col justify-center gap-6 py-2">
                  {t.grafico && <div key={k === i ? 'on' : 'off'} className="flex min-h-[130px] items-center justify-center">{Math.abs(k - i) <= 1 ? t.grafico : null}</div>}
                  <div className="flex flex-col gap-2.5">{t.cuerpo}</div>
                </div>
              </div>
            </section>
          ))}
        </div>
        {/* puntitos verticales, como en TikTok */}
        <div className="absolute right-3 top-1/2 flex -translate-y-1/2 flex-col items-center gap-1.5" role="tablist" aria-label={`Tarjeta ${i + 1} de ${total}`} data-testid="guia-puntos">
          {tarjetas.map((t, k) => (
            <button key={k} role="tab" aria-selected={k === i} aria-label={`Ir a la tarjeta ${k + 1}: ${t.titulo}`} onClick={() => ir(k)}
              className={`w-2.5 rounded-full transition-all ${k === i ? 'h-8 bg-white' : k < i ? 'h-2.5 bg-white/80' : 'h-2.5 bg-white/35'}`} />
          ))}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between px-5">
        <button onClick={() => ir(i - 1)} disabled={i === 0} aria-label="Tarjeta anterior" className="grid h-12 w-12 place-items-center rounded-full bg-white/20 disabled:opacity-0"><ChevronUp size={24} /></button>
        <span className="text-sm font-semibold text-white/85">{i < total - 1 ? 'Desliza hacia arriba 👆' : ''}</span>
        <button onClick={() => ir(i + 1)} disabled={i === total - 1} aria-label="Siguiente tarjeta" data-testid="guia-siguiente" className="grid h-12 w-12 place-items-center rounded-full bg-white text-guinda shadow-lg disabled:opacity-0"><ChevronDown size={24} /></button>
      </div>
    </div>
  )
}
