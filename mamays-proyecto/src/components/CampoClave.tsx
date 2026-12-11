/* v7.6 · Contraseñas seguras y fáciles:
   · «Usar una contraseña sugerida»: crea una contraseña fuerte y fácil de leer (ej. «Olla-Rica-4827»).
   · Si prefieren crear la suya, ven en vivo los criterios: 8 o más caracteres, una mayúscula, una minúscula y un número.
   · Funciona con los gestores de contraseñas (Chrome / Google ofrece guardarla) gracias a autocomplete="new-password". */
import { useId, useState } from 'react'
import { Check, Copy, Eye, EyeOff, KeyRound, RefreshCw } from 'lucide-react'

export const CRITERIOS_CLAVE: { id: string; t: string; ok: (c: string) => boolean }[] = [
  { id: 'largo', t: 'Al menos 8 caracteres', ok: (c) => c.length >= 8 },
  { id: 'mayus', t: 'Una letra MAYÚSCULA', ok: (c) => /[A-ZÁÉÍÓÚÑ]/.test(c) },
  { id: 'minus', t: 'Una letra minúscula', ok: (c) => /[a-záéíóúñ]/.test(c) },
  { id: 'numero', t: 'Un número', ok: (c) => /\d/.test(c) },
]
/** '' si la contraseña cumple todo; si no, qué le falta */
export function errorClave(c: string) {
  const falta = CRITERIOS_CLAVE.filter((k) => !k.ok(c)).map((k) => k.t.toLowerCase())
  return falta.length ? `A tu contraseña le falta: ${falta.join(', ')}.` : ''
}

const PALABRAS = ['Olla', 'Chairo', 'Quinua', 'Papa', 'Choclo', 'Rocoto', 'Titicaca', 'Sabor', 'Fogon', 'Huatia', 'Cancha', 'Trucha', 'Kispina', 'Mazamorra', 'Paico', 'Muna']
const ADJ = ['Rica', 'Casera', 'Calientita', 'Sabrosa', 'Dulce', 'Feliz', 'Andina', 'Linda', 'Fresca', 'Grande']
function azar(n: number) {
  try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n } catch { return Math.floor(Math.random() * n) }
}
/** contraseña sugerida: fuerte pero fácil de leer y dictar por teléfono */
export function claveSugerida() {
  const num = String(1000 + azar(9000))
  return `${PALABRAS[azar(PALABRAS.length)]}-${ADJ[azar(ADJ.length)]}-${num}`
}

export function CampoClaveNueva({ value, onChange, error, label = 'Contraseña', usuario, testid, grande = false }: {
  value: string; onChange: (v: string) => void; error?: string; label?: string
  /** celular o correo con el que entrará: ayuda a que el navegador guarde bien la contraseña */
  usuario?: string
  testid?: string
  grande?: boolean
}) {
  const id = useId()
  const [ver, setVer] = useState(false)
  const [sugerida, setSugerida] = useState('')
  const [copiado, setCopiado] = useState(false)
  const usar = () => { const c = claveSugerida(); setSugerida(c); onChange(c); setVer(true); setCopiado(false) }
  const copiar = async () => { try { await navigator.clipboard.writeText(value); setCopiado(true); setTimeout(() => setCopiado(false), 2000) } catch { /* sin portapapeles */ } }
  const usandoSugerida = !!sugerida && value === sugerida
  const cumple = CRITERIOS_CLAVE.map((k) => ({ ...k, si: k.ok(value) }))
  return (
    <div data-testid={testid ?? 'campo-clave'}>
      {/* usuario oculto: así Chrome/Google guardan la contraseña con el celular o correo correcto */}
      {usuario != null && <input type="text" name="username" autoComplete="username" value={usuario} readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />}
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-bold text-tinta">{label}</label>
      <div className="relative">
        <input id={id} name="new-password" className={`field-input pr-24 ${grande ? '!text-[17px]' : ''} ${usandoSugerida ? 'font-mono tracking-wide' : ''}`} type={ver ? 'text' : 'password'}
          autoComplete="new-password" value={value} onChange={(e) => { onChange(e.target.value); setSugerida('') }} aria-invalid={!!error} aria-describedby={`${id}-criterios`} data-testid="clave-nueva" />
        <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
          {value && <button type="button" onClick={copiar} aria-label="Copiar contraseña" className="grid h-9 w-9 place-items-center rounded-full text-gris hover:bg-crema">{copiado ? <Check size={17} className="text-ok" /> : <Copy size={17} />}</button>}
          <button type="button" onClick={() => setVer(!ver)} aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'} className="grid h-9 w-9 place-items-center rounded-full text-gris hover:bg-crema">{ver ? <EyeOff size={18} /> : <Eye size={18} />}</button>
        </div>
      </div>
      <button type="button" onClick={usar} className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-guinda-50 px-3.5 py-2 text-[13.5px] font-extrabold text-guinda" data-testid="usar-clave-sugerida">
        {usandoSugerida ? <><RefreshCw size={15} /> Sugerir otra</> : <><KeyRound size={15} /> Usar una contraseña sugerida</>}
      </button>
      {usandoSugerida && <p className="mt-1.5 rounded-xl bg-[#E6F7EE] px-3 py-2 text-[12.5px] text-[#1d6b41]" data-testid="aviso-sugerida">✅ Te sugerimos <b className="font-mono">{sugerida}</b>. Anótala o deja que tu celular / navegador la guarde.</p>}
      <ul id={`${id}-criterios`} className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1" aria-label="Tu contraseña debe tener" data-testid="criterios-clave">
        {cumple.map((k) => (
          <li key={k.id} className={`flex items-center gap-1.5 text-[12.5px] font-semibold ${k.si ? 'text-[#1d6b41]' : 'text-gris'}`} data-ok={k.si ? 'si' : 'no'}>
            <span className={`grid h-4 w-4 shrink-0 place-items-center rounded-full text-[10px] ${k.si ? 'bg-[#1F9A4E] text-white' : 'border border-gris/50'}`} aria-hidden>{k.si ? '✓' : ''}</span>
            {k.t}<span className="sr-only">{k.si ? ' (cumple)' : ' (falta)'}</span>
          </li>
        ))}
      </ul>
      {error && <p className="mt-1.5 text-[12.5px] font-semibold text-[#b42323]" role="alert">{error}</p>}
    </div>
  )
}

/** v7.6 · Después de entrar o crear la cuenta en la PÁGINA WEB: le pide al navegador que ofrezca guardar la contraseña */
export async function guardarEnNavegador(usuario: string, clave: string, nombre?: string) {
  try {
    const W = window as unknown as { PasswordCredential?: new (d: { id: string; password: string; name?: string }) => Credential }
    if (!W.PasswordCredential || !navigator.credentials?.store || !usuario || !clave) return
    await navigator.credentials.store(new W.PasswordCredential({ id: usuario, password: clave, name: nombre }))
  } catch { /* el navegador no lo permite: no pasa nada */ }
}
