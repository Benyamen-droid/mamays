import { useId } from 'react'
import fotoOlla from '../assets/olla-real.jpg'

/* Olla de barro REAL hirviendo: foto de una olla con su guiso + efectos encima
   - el caldo se mueve (la misma foto, recortada al caldo, con un filtro de ondas animado)
   - burbujas que suben y revientan sobre el caldo
   - vapor suave que sube y se desvanece
   El caldo de la foto ocupa una elipse con centro (47 %, 51 %) y radios (41 %, 22.5 %). */
const BURBUJAS: [number, number, number, number][] = [
  // x %, y %, tamaño px, retraso s
  [22, 50, 13, 0], [33, 41, 9, 0.6], [46, 56, 15, 1.1], [58, 44, 10, 0.3], [67, 55, 12, 1.6], [75, 46, 9, 0.9],
  [28, 60, 10, 1.9], [52, 37, 8, 2.3], [40, 48, 11, 1.4], [63, 62, 9, 0.5], [16, 45, 8, 2.0], [81, 52, 8, 1.2],
  [48, 64, 9, 2.6], [35, 34, 7, 1.7],
]
const VAPOR: [number, number, number, number][] = [
  // x %, ancho %, duración s, retraso s
  [22, 36, 5.2, 0], [44, 42, 6.0, 1.3], [62, 38, 5.5, 2.4], [34, 30, 6.4, 3.1], [56, 34, 5.8, 0.7], [72, 28, 6.2, 3.8],
]

export function OllaReal({ className = '' }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  return (
    <div className={`olla-real relative aspect-[900/864] w-full overflow-hidden rounded-[30px] ${className}`} role="img" aria-label="Olla de barro con guiso hirviendo">
      <img src={fotoOlla} alt="" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
      {/* caldo que hierve: la misma foto, solo el caldo, con ondas */}
      <img src={fotoOlla} alt="" aria-hidden draggable={false} className="absolute inset-0 h-full w-full object-cover"
        style={{ filter: `url(#hervor-${id})`, clipPath: 'ellipse(40% 21% at 47% 51%)' }} />
      {/* brillo caliente del caldo */}
      <div aria-hidden className="olla-real-brillo absolute" style={{ left: '12%', top: '34%', width: '70%', height: '32%' }} />
      {/* burbujas */}
      {BURBUJAS.map(([x, y, t, r], k) => (
        <span key={k} aria-hidden className="olla-real-burbuja absolute rounded-full"
          style={{ left: `${x}%`, top: `${y}%`, width: t, height: t, animationDelay: `${r}s`, animationDuration: `${1.8 + (k % 4) * 0.35}s` }} />
      ))}
      {/* vapor */}
      {VAPOR.map(([x, w, d, r], k) => (
        <span key={k} aria-hidden className="olla-real-vapor absolute rounded-full"
          style={{ left: `${x - w / 2}%`, top: '18%', width: `${w}%`, height: '38%', animationDuration: `${d}s`, animationDelay: `${r}s` }} />
      ))}
      <svg width="0" height="0" className="absolute" aria-hidden>
        <filter id={`hervor-${id}`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.011 0.028" numOctaves="2" seed="4">
            <animate attributeName="baseFrequency" dur="3.2s" values="0.011 0.028;0.014 0.034;0.011 0.028" repeatCount="indefinite" />
          </feTurbulence>
          <feDisplacementMap in="SourceGraphic" scale="7" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
    </div>
  )
}
