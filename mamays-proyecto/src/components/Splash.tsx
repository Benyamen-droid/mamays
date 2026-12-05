import { useEffect, useState } from 'react'
import { MAMAYS_CORAL, MamaysLogo } from './Brand'
import { Baston, Bota, Dulce, GorroNavidad, GuirnaldaNavidad, PapaNoel, esNavidad } from './Navidad'
import { OllaReal } from './OllaReal'

const KEY = 'mamays-portada-vista'

/** ¿Hay que mostrar la portada? Una vez por apertura de la app */
export function debeMostrarPortada() {
  try { return sessionStorage.getItem(KEY) !== '1' } catch { return true }
}

/**
 * Portada de la app: 1) el logo de Mamays, 2) una olla criolla de barro hirviendo en su fogón
 * y 3) la pantalla para elegir “Soy comensal” o “Soy mamita”. Tocar la pantalla la salta.
 */
export function Splash({ onDone, ms = 2000, msOlla = 2300 }: { onDone: () => void; ms?: number; msOlla?: number }) {
  const [fase, setFase] = useState<'logo' | 'olla'>('logo')
  const [saliendo, setSaliendo] = useState(false)
  useEffect(() => {
    try { sessionStorage.setItem(KEY, '1') } catch { /* sin almacenamiento */ }
    const t0 = setTimeout(() => setFase('olla'), ms)
    const t1 = setTimeout(() => setSaliendo(true), ms + msOlla)
    const t2 = setTimeout(onDone, ms + msOlla + 450)
    return () => { clearTimeout(t0); clearTimeout(t1); clearTimeout(t2) }
  }, [ms, msOlla, onDone])
  const navidad = esNavidad()
  const saltar = () => { setSaliendo(true); setTimeout(onDone, 300) }
  return (
    <div onClick={saltar} role="img" aria-label="Mamays, el toque de casa fuera de casa" data-testid="portada"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden transition-opacity duration-500 ${saliendo ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
      style={{ background: MAMAYS_CORAL }}>
      {fase === 'logo' ? (
        <div className="portada-logo relative w-[82vw] max-w-[380px]">
          <MamaysLogo className="h-auto w-full drop-shadow-[0_6px_18px_rgba(120,10,20,0.18)]" />
          {navidad && <GorroNavidad className="absolute -left-[4%] -top-[22%] w-[26%] -rotate-[18deg] drop-shadow-lg" />}
        </div>
      ) : (
        <div className="portada-logo flex flex-col items-center px-8 text-center text-white" data-testid="portada-olla">
          <div className="w-[84vw] max-w-[380px]"><OllaReal /></div>
          <p className="mt-4 font-serif text-[26px] font-bold leading-tight">Hirviendo el almuerzo de hoy…</p>
          <p className="mt-1 text-[15px] text-white/90">{navidad ? 'Sazón de mamá, en esta Navidad 🎄' : 'Sazón de mamá, como en casa 🍲'}</p>
        </div>
      )}
      {navidad && <div className="pointer-events-none absolute inset-x-0 top-0" aria-hidden><GuirnaldaNavidad /></div>}
      {navidad && <div className="pointer-events-none absolute bottom-[110px] flex items-end gap-3 opacity-95" aria-hidden><Bota className="h-12 w-10" /><PapaNoel className="h-16 w-16" /><Baston className="h-12 w-6" /><Dulce className="h-6 w-12" /></div>}
      <div className="absolute bottom-[max(56px,env(safe-area-inset-bottom))] flex gap-2" aria-hidden>
        {[0, 1, 2].map((i) => <span key={i} className="portada-punto h-2 w-2 rounded-full bg-white/85" style={{ animationDelay: `${i * 160}ms` }} />)}
      </div>
    </div>
  )
}
