/* =====================================================================
   v7.0 · ALTA DE LA MAMITA (sin espera)
   Una sola pantalla: sus datos para ingresar + su perfil → «❤️ Crear mi cuenta» → video → tarjetas → su panel.
   ===================================================================== */
import { useEffect, useRef, useState } from 'react'
import { CampoClaveNueva, errorClave, guardarEnNavegador } from '../../components/CampoClave'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Camera, CheckCircle2, ChefHat, Clock3, HeartHandshake, Home, KeyRound, PlayCircle, ShieldAlert } from 'lucide-react'
import { api, mensajeError } from '../../data'
import { useAuth, useToast } from '../../context/AppContext'
import { ZONAS } from '../../lib/constants'
import { celularValido, comprimirImagen, correoDeCelular, emailValido, primerNombre } from '../../lib/format'
import { Avatar, Button, Field, Logo, Screen } from '../../components/ui'
import { OllaCriolla } from '../../components/Cocina'
import type { Profile } from '../../lib/types'

const hoyLima = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' })
const edad = (fecha: string) => { const h = hoyLima(); let a = Number(h.slice(0, 4)) - Number(fecha.slice(0, 4)); if (h.slice(5) < fecha.slice(5)) a--; return a }

function Seccion({ n, icono, titulo, sub, children }: { n: number; icono: React.ReactNode; titulo: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="tarjeta p-4" aria-labelledby={`sec-${n}`}>
      <div className="mb-3 flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-guinda text-white">{icono}</span>
        <div><h2 id={`sec-${n}`} className="font-serif text-[19px] font-bold leading-tight">{n}. {titulo}</h2>{sub && <p className="text-[12.5px] text-gris">{sub}</p>}</div>
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  )
}

/* ------------------------- v7.0 · REGISTRO DE LA MAMITA EN UNA SOLA PANTALLA -------------------------
   Sin franja de pasos, sin «Revisión» y sin datos de pago:
   1. Tus datos importantes (celular, contraseña, correo para recuperar) · 2. Tu foto y tu nombre
   3. Tu presentación · 4. Tu cocina → «❤️ Crear mi cuenta» → video (empieza solo) → tarjetas → Comenzar.
   Las fotos se guardan en el celular hasta tocar «Crear mi cuenta» y recién ahí se suben. */
type FotoLocal = { file: File; url: string }

function FormularioMamita({ nueva }: { nueva: boolean }) {
  const { profile, setProfile } = useAuth()
  const { toast } = useToast()
  const nav = useNavigate()
  const p = profile
  const [f, setF] = useState({
    phone: p?.phone ?? '', password: '', email: '',
    full_name: p?.full_name ?? '', birth_date: p?.birth_date ?? '',
    zone: p?.zone || 'Puno Centro', public_zone_label: p?.public_zone_label ?? '', address: p?.address ?? '', bio: p?.bio ?? '',
    home_description: p?.home_description ?? '', show_home: p?.show_home ?? false,
  })
  const [avatar, setAvatar] = useState<FotoLocal | null>(null)
  const [cocina, setCocina] = useState<FotoLocal[]>([])
  const [aceptaDatos, setAceptaDatos] = useState(!nueva)
  const [errs, setErrs] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const fotoRef = useRef<HTMLInputElement>(null)
  const cocinaRef = useRef<HTMLInputElement>(null)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))
  useEffect(() => { if (!nueva && p?.estado_cuenta === 'en_revision') nav('/mamita/estado', { replace: true }) }, [nueva, p?.estado_cuenta, nav])
  useEffect(() => () => { if (avatar) URL.revokeObjectURL(avatar.url) }, [avatar])

  function elegirFoto(file?: File) {
    if (!file || !file.type.startsWith('image/')) return
    setAvatar({ file, url: URL.createObjectURL(file) })
    if (fotoRef.current) fotoRef.current.value = ''
  }
  function agregarCocina(files: FileList | null) {
    const xs = Array.from(files ?? []).filter((x) => x.type.startsWith('image/')).slice(0, 3 - cocina.length)
    setCocina((c) => [...c, ...xs.map((file) => ({ file, url: URL.createObjectURL(file) }))])
    if (cocinaRef.current) cocinaRef.current.value = ''
  }

  function validar() {
    const e: Record<string, string> = {}
    if (nueva) {
      if (!celularValido(f.phone)) e.phone = 'Escribe tu celular de 9 dígitos (empieza en 9).'
      if (errorClave(f.password)) e.password = errorClave(f.password)
      if (f.email.trim() && !emailValido(f.email)) e.email = 'Revisa tu correo (ej. maria@gmail.com) o déjalo vacío.'
    }
    if (f.full_name.trim().split(/\s+/).length < 2) e.full_name = 'Escribe tu nombre y apellido.'
    if (!f.birth_date) e.birth_date = 'Escribe tu fecha de nacimiento.'
    else if (edad(f.birth_date) < 18) e.birth_date = 'Para vender en MAMAYS debes tener 18 años o más.'
    else if (edad(f.birth_date) > 100) e.birth_date = 'Revisa tu fecha de nacimiento.'
    if (f.address.trim().length < 5) e.address = 'Escribe tu dirección (nunca se muestra en tu perfil).'
    if (f.bio.trim().length < 20) e.bio = 'Cuéntanos un poquito más (al menos 20 letras).'
    if (f.home_description.trim().length < 10) e.home_description = 'Cuéntanos cómo es tu cocina (al menos 10 letras).'
    if (!aceptaDatos) e.acepta = 'Para crear tu cuenta, acepta el tratamiento de tus datos.'
    setErrs(e)
    return Object.keys(e).length === 0
  }

  async function crear() {
    if (!validar()) { toast('Te falta completar algunos datos', 'error'); return }
    setBusy(true)
    let cuentaCreada = !nueva
    try {
      if (nueva) {
        // su celular es su número para ingresar; si deja su correo, el código para recuperar la contraseña le llega ahí
        const acceso = f.email.trim() ? f.email.trim().toLowerCase() : correoDeCelular(f.phone)
        const r = await api.signUp({
          role: 'mamita', email: acceso, password: f.password,
          profile: { full_name: f.full_name.trim(), phone: f.phone.replace(/\D/g, ''), zone: f.zone, address: f.address.trim(), public_zone_label: f.public_zone_label.trim(),
            bio: f.bio.trim(), home_description: f.home_description.trim(), show_home: f.show_home },
        })
        if (r.needsConfirmation) r.profile = await api.signIn(acceso, f.password)
        cuentaCreada = true
        // en la página web, el navegador ofrece guardar su celular y contraseña
        guardarEnNavegador(f.phone.replace(/\D/g, ''), f.password, f.full_name.trim())
      }
      const avatar_url = avatar ? await api.uploadImage('avatar', await comprimirImagen(avatar.file, 600, 0.8)) : (p?.avatar_url ?? '')
      const subidas: string[] = []
      for (const x of cocina) subidas.push(await api.uploadImage('home', await comprimirImagen(x.file, 1400, 0.85)))
      await api.updateProfile({
        full_name: f.full_name.trim(), birth_date: f.birth_date, zone: f.zone, public_zone_label: f.public_zone_label.trim(), address: f.address.trim(),
        bio: f.bio.trim(), home_description: f.home_description.trim(), show_home: f.show_home, avatar_url,
        home_photos: [...(p?.home_photos ?? []), ...subidas].slice(0, 3), onboarded: true,
        ...(nueva ? { phone: f.phone.replace(/\D/g, '') } : {}),
      } as Partial<Profile>)
      await api.enviarRegistroMamita()
      const yo = await api.currentProfile()
      // v7: no hubo revisión: no se le muestra la pantalla de «¡Ya te aprobamos!»
      try { if (yo) localStorage.setItem(`mamays-aprobada-vista-${yo.id}`, '1') } catch { /* */ }
      setProfile(yo)
      // sin espera: directo al video de bienvenida y sus tarjetas
      nav(yo?.bienvenida_vista ? '/mamita' : '/mamita/bienvenida', { replace: true })
    } catch (e) {
      const m = mensajeError(e)
      if (nueva && !cuentaCreada) {
        toast(/ya existe una cuenta|database error saving new user|mamita_celular_unico/i.test(m + String(e))
          ? (f.email.trim() && /ya existe una cuenta/i.test(m) ? 'Ese correo ya tiene una cuenta en MAMAYS. Usa otro o déjalo vacío.' : 'Ese celular ya tiene una cuenta. Ingresa con tu celular y tu contraseña.')
          : m, 'error')
      } else {
        // la cuenta ya existe: termina de completar tus datos en tu registro
        toast(m, 'error')
        setProfile(await api.currentProfile().catch(() => null))
        if (nueva) nav('/mamita/registro', { replace: true })
      }
    } finally { setBusy(false) }
  }

  const n = (k: number) => (nueva ? k : k - 1)
  return (
    <Screen nav={false}>
      <div className="mb-4 flex items-center justify-between">
        {nueva ? <Link to="/acceso/mamita" className="text-[15px] font-bold text-guinda">‹ Volver</Link> : <span />}
        <Logo small />
      </div>

      {p?.estado_cuenta === 'observada' && p.revision_nota && (
        <div className="mb-4 flex gap-3 rounded-2xl border border-[#F5C26B] bg-[#FFF6E0] p-3 text-[13.5px] text-[#6B4A00]" role="alert" data-testid="nota-revision">
          <ShieldAlert className="mt-0.5 shrink-0" size={20} /><span><b className="block">Falta un detallito:</b>{p.revision_nota}</span>
        </div>
      )}

      <div className="space-y-4" data-testid="registro-mamita">
        {nueva && (
          <Seccion n={1} icono={<KeyRound size={19} />} titulo="Tus datos importantes" sub="Usarás estos datos para ingresar a MAMAYS.">
            <Field label="Número de celular" error={errs.phone} hint="Este será tu número para ingresar a MAMAYS.">
              <input className="field-input" inputMode="tel" autoComplete="tel" placeholder="Ej. 987 654 321" value={f.phone} onChange={(e) => set('phone', e.target.value)} data-testid="mama-celular" />
            </Field>
            <CampoClaveNueva value={f.password} onChange={(v) => set('password', v)} error={errs.password} usuario={f.phone.replace(/\D/g, '')} />
            <Field label="Correo electrónico para recuperar tu contraseña" optional error={errs.email} hint="Si olvidas tu contraseña, te enviamos un código a este correo.">
              <input className="field-input" type="email" inputMode="email" autoComplete="email" placeholder="Ej. maria@gmail.com" value={f.email} onChange={(e) => set('email', e.target.value)} data-testid="mama-correo" />
            </Field>
          </Seccion>
        )}

        <Seccion n={n(2)} icono={<Camera size={19} />} titulo="Tu foto y tu nombre" sub="Así te conocerán los comensales.">
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => fotoRef.current?.click()} className="relative shrink-0" aria-label="Elegir mi foto" data-testid="subir-foto">
              {avatar || p?.avatar_url ? <Avatar name={f.full_name} url={avatar?.url ?? p?.avatar_url ?? ''} size={92} /> : <span className="grid h-[92px] w-[92px] place-items-center rounded-full border-2 border-dashed border-guinda/50 bg-guinda-50 text-guinda"><Camera size={30} /></span>}
              <span className="absolute -bottom-1 -right-1 grid h-9 w-9 place-items-center rounded-full border-[3px] border-white bg-guinda text-white"><Camera size={16} /></span>
            </button>
            <input ref={fotoRef} type="file" accept="image/*" hidden onChange={(e) => elegirFoto(e.target.files?.[0])} data-testid="foto-input" />
            <p className="text-[13px] text-gris">{avatar || p?.avatar_url ? '¡Qué bonita foto! Tócala para cambiarla.' : 'Toca el círculo y elige una foto donde se vea tu carita (puedes ponerla después).'}</p>
          </div>
          <Field label="Nombres y apellidos" error={errs.full_name}><input className="field-input" autoComplete="name" value={f.full_name} onChange={(e) => set('full_name', e.target.value)} data-testid="mama-nombre" /></Field>
          <Field label="Fecha de nacimiento" error={errs.birth_date} hint="Para vender en MAMAYS debes tener 18 años o más. En tu cumpleaños te regalamos monedas 🎂">
            <input type="date" className="field-input" value={f.birth_date} max={hoyLima()} onChange={(e) => set('birth_date', e.target.value)} data-testid="mama-nacimiento" />
          </Field>
        </Seccion>

        <Seccion n={n(3)} icono={<HeartHandshake size={19} />} titulo="Tu presentación" sub="Unas palabras con cariño sobre ti y tu sazón.">
          <Field label="Zona" hint="Se muestra solo tu zona, nunca tu dirección exacta.">
            <select className="field-input" value={f.zone} onChange={(e) => set('zone', e.target.value)} data-testid="mama-zona">{ZONAS.map((z) => <option key={z}>{z}</option>)}</select>
          </Field>
          <Field label="Referencia de tu zona" optional hint="Ej. «A dos cuadras del mercado Bellavista»"><input className="field-input" value={f.public_zone_label} onChange={(e) => set('public_zone_label', e.target.value)} data-testid="mama-referencia" /></Field>
          <Field label="Tu dirección (privada)" error={errs.address} hint="Nunca se muestra en tu perfil. Solo la ve el repartidor que recoge tu pedido o el comensal que va a comer a tu casa, con su pedido ya aceptado.">
            <input className="field-input" autoComplete="street-address" value={f.address} onChange={(e) => set('address', e.target.value)} data-testid="mama-direccion" />
          </Field>
          <Field label="Preséntate" error={errs.bio}>
            <textarea className="field-input min-h-24" maxLength={400} value={f.bio} onChange={(e) => set('bio', e.target.value)} placeholder="Ej. Cocino chairo y trucha frita como me enseñó mi mamá en Chucuito." data-testid="mama-presentacion" />
          </Field>
        </Seccion>

        <Seccion n={n(4)} icono={<Home size={19} />} titulo="Tu cocina" sub="Cuéntanos dónde preparas tus platitos.">
          <Field label="¿Cómo es tu cocina?" error={errs.home_description}>
            <textarea className="field-input min-h-20" maxLength={400} value={f.home_description} onChange={(e) => set('home_description', e.target.value)} placeholder="Ej. Cocina limpia con fogón a gas y mesa para 4." data-testid="mama-cocina" />
          </Field>
          <Field label="Fotos de tu cocina" optional>
            <div className="flex flex-wrap gap-2">
              {[...(p?.home_photos ?? []).map((url) => ({ url, file: null as File | null })), ...cocina].slice(0, 3).map((x, k) => (
                <div key={k} className="relative h-20 w-20 overflow-hidden rounded-2xl border border-borde">
                  <img src={x.url} alt={`Foto de tu cocina ${k + 1}`} className="h-full w-full object-cover" />
                  {x.file && <button type="button" onClick={() => setCocina((c) => c.filter((y) => y.url !== x.url))} aria-label="Quitar foto" className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/60 text-[13px] text-white">✕</button>}
                </div>
              ))}
              {(p?.home_photos?.length ?? 0) + cocina.length < 3 && (
                <button type="button" onClick={() => cocinaRef.current?.click()} className="grid h-20 w-20 place-items-center rounded-2xl border-2 border-dashed border-guinda/40 bg-guinda-50 text-guinda" aria-label="Agregar foto de tu cocina"><Camera size={24} /></button>
              )}
            </div>
            <input ref={cocinaRef} type="file" accept="image/*" multiple hidden onChange={(e) => agregarCocina(e.target.files)} data-testid="cocina-input" />
          </Field>
          <label className="flex items-start gap-3 text-[13.5px]">
            <input type="checkbox" className="mt-0.5 h-5 w-5 accent-[#D80062]" checked={f.show_home} onChange={(e) => set('show_home', e.target.checked)} />
            <span>Mostrar las fotos de mi cocina en mi perfil público</span>
          </label>
        </Seccion>
      </div>

      <div className="sticky bottom-0 -mx-5 mt-5 bg-gradient-to-t from-white via-white to-white/0 px-5 pb-5 pt-6">
        {nueva && (
          <div className="mb-3">
            <label className={`flex items-start gap-3 rounded-[16px] border-[1.5px] bg-white p-3 text-[14.5px] text-tinta ${errs.acepta && !aceptaDatos ? 'border-[#E04848]' : 'border-borde'}`}>
              <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#D80062]" checked={aceptaDatos} onChange={(e) => setAceptaDatos(e.target.checked)} data-testid="acepta-datos" />
              <span>Acepto el tratamiento de mis datos para usar MAMAYS.</span>
            </label>
            {errs.acepta && !aceptaDatos && <p className="mt-1 text-[12.5px] font-semibold text-[#b42323]" role="alert">{errs.acepta}</p>}
          </div>
        )}
        <Button onClick={crear} loading={busy} data-testid="crear-cuenta-mamita">{nueva ? '❤️ Crear mi cuenta' : '❤️ Guardar y comenzar'}</Button>
        <p className="mt-2 text-center text-[12px] text-gris">Tu dirección y tus datos de contacto solo los ve el equipo de MAMAYS.</p>
      </div>
    </Screen>
  )
}

/** /registro/mamita — la mamita crea su cuenta y su perfil en una sola pantalla */
export function RegistroMamitaNueva() {
  const { profile } = useAuth()
  if (profile) return <Navigate to={profile.role === 'mamita' ? '/mamita' : '/'} replace />
  return <FormularioMamita nueva />
}

/** /mamita/registro — cuenta ya creada que aún no completó su perfil */
export function RegistroMamita() {
  return <FormularioMamita nueva={false} />
}

/* ------------------------- Estado: en revisión / aprobada / suspendida ------------------------- */
export function EstadoMamita() {
  const { profile, refresh } = useAuth()
  const nav = useNavigate()
  const p = profile!
  const estado = p.estado_cuenta ?? 'activa'
  // se actualiza solo: apenas el supervisor aprueba, la pantalla cambia
  useEffect(() => {
    if (estado !== 'en_revision') return
    const id = window.setInterval(() => { void refresh() }, 8000)
    const alVolver = () => { if (document.visibilityState === 'visible') void refresh() }
    document.addEventListener('visibilitychange', alVolver)
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', alVolver) }
  }, [estado, refresh])
  useEffect(() => { if (estado === 'en_registro' || estado === 'observada') nav('/mamita/registro', { replace: true }) }, [estado, nav])

  if (estado === 'activa') {
    const marcar = () => { try { localStorage.setItem(`mamays-aprobada-vista-${p.id}`, '1') } catch { /* */ } }
    return (
      <div className="bienvenida-fondo flex min-h-dvh flex-col items-center px-6 pb-10 pt-12 text-center text-white safe-top" data-testid="mamita-aprobada">
        <div className="text-[64px] leading-none" aria-hidden>🎉</div>
        <h1 className="mt-4 font-serif text-[34px] font-bold leading-tight">¡Ya eres parte de MAMAYS!</h1>
        <p className="mt-2 text-[17px] text-white/90">Tu cuenta está activa, {primerNombre(p.full_name)}.</p>
        <OllaCriolla className="my-8 h-36 w-36 drop-shadow-2xl" />
        <div className="mt-auto w-full space-y-3">
          <Link to="/mamita/platos/nuevo" onClick={marcar} className="block w-full rounded-full bg-white py-4 text-[19px] font-extrabold text-guinda shadow-xl" data-testid="primer-platito">Publica tu primer platito 🍲</Link>
          <Link to="/mamita" onClick={marcar} className="block py-2 text-[14px] font-bold text-white/90 underline">Ir a mi cocina</Link>
        </div>
      </div>
    )
  }
  if (estado === 'suspendida') {
    return (
      <Screen nav={false}>
        <div className="mt-10 text-center" data-testid="mamita-suspendida">
          <ShieldAlert className="mx-auto text-[#C62828]" size={56} />
          <h1 className="mt-3 font-serif text-[28px] font-bold">Tu cuenta está suspendida</h1>
          {p.revision_nota && <p className="mx-auto mt-2 max-w-sm rounded-2xl bg-crema-200 p-3 text-[14px]">{p.revision_nota}</p>}
          <p className="mt-3 text-[14px] text-gris">Si crees que es un error, escríbenos desde tu guía. Te ayudaremos.</p>
          <Link to="/mamita/guia" className="mt-6 inline-block font-bold text-guinda underline">Ver cómo contactar a MAMAYS</Link>
        </div>
      </Screen>
    )
  }
  return (
    <Screen nav={false}>
      <div className="-mx-5 -mt-5 rounded-b-[32px] bg-gradient-to-br from-coral to-guinda px-5 pb-8 pt-8 text-center text-white" data-testid="mamita-en-revision">
        <div className="text-[52px] leading-none" aria-hidden>❤️</div>
        <h1 className="mt-3 font-serif text-[30px] font-bold leading-tight">¡Listo, mamita!</h1>
        <p className="mx-auto mt-2 max-w-sm text-[16px] text-white/95">Revisaremos tu registro <b>una sola vez</b>. Cuando tu cuenta sea aprobada, podrás publicar tus platitos y comenzar a recibir pedidos.</p>
        <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-[15px] font-extrabold text-[#9A6A00]" data-testid="estado-revision">🟡 Estado: En revisión</span>
      </div>
      <ol className="mt-6 space-y-3" aria-label="Avance de tu registro">
        {[
          { ok: true, t: 'Creaste tu cuenta', icono: <CheckCircle2 size={20} /> },
          { ok: true, t: 'Viste el video de bienvenida', icono: <PlayCircle size={20} /> },
          { ok: true, t: 'Enviaste tu perfil', icono: <ChefHat size={20} /> },
          { ok: false, t: 'El equipo de MAMAYS lo está revisando', icono: <Clock3 size={20} />, actual: true },
          { ok: false, t: 'Publicas tu primer platito 🍲', icono: <ChefHat size={20} /> },
        ].map((x) => (
          <li key={x.t} className={`flex items-center gap-3 rounded-2xl border p-3 text-[14.5px] ${x.actual ? 'border-[#F5C26B] bg-[#FFF6E0] font-bold' : x.ok ? 'border-borde bg-white' : 'border-borde bg-white text-gris'}`}>
            <span className={`grid h-9 w-9 place-items-center rounded-full ${x.ok ? 'bg-[#e8f5ee] text-ok' : x.actual ? 'bg-white text-[#9A6A00]' : 'bg-crema-200 text-gris'}`}>{x.icono}</span>{x.t}
          </li>
        ))}
      </ol>
      <p className="mt-5 text-center text-[13px] text-gris">Te avisaremos con una notificación. Mientras tanto, puedes repasar tu guía.</p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Link to="/mamita/bienvenida?ver=1" className="rounded-2xl border border-borde bg-white py-3 text-center text-[14px] font-bold text-guinda">🎬 Ver el video</Link>
        <Link to="/mamita/guia" className="rounded-2xl border border-borde bg-white py-3 text-center text-[14px] font-bold text-guinda">📖 Mi guía</Link>
      </div>
    </Screen>
  )
}
