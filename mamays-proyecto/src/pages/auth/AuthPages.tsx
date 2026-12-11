import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { CampoClaveNueva, errorClave, guardarEnNavegador } from '../../components/CampoClave'
import { Bike, ChefHat, ChevronDown, ChevronRight, Eye, EyeOff, MailCheck, MessageSquareText, UtensilsCrossed } from 'lucide-react'
import { Aguayo, Aji, Choclo, Cubiertos, Hoja } from '../../components/Decor'
import { PHOTOS, photoUrl } from '../../data/realPhotos'
import { api, mensajeError } from '../../data'
import { useAuth, useToast } from '../../context/AppContext'
import { ALERGENOS, ZONAS } from '../../lib/constants'
import { inicioDe, type Role } from '../../lib/types'
import { celularValido, correoDeCelular, emailValido, primerNombre } from '../../lib/format'
import { ACCESOS_DEMO, entrarDemo, type AccesoDemo } from '../../lib/accesoDemo'
import { BackButton, Button, CheckGrid, DemoBanner, DishPhoto, Eyebrow, Field, Logo } from '../../components/ui'

const home = (r: Role) => inicioDe(r)
const rolOk = (r?: string): Role => (r === 'mamita' ? 'mamita' : r === 'repartidor' ? 'repartidor' : 'comensal')
/** En el inicio de sesión también existe el acceso del administrador (no tiene registro) */
const rolLogin = (r?: string): Role => (r === 'admin' ? 'admin' : rolOk(r))

/* ===================== BIENVENIDA ===================== */
export function Welcome() {
  const { profile } = useAuth()
  if (profile) return <Navigate to={home(profile.role)} replace />
  return (
    <div className="relative min-h-dvh overflow-hidden bg-gradient-to-b from-coral from-0% to-guinda to-[42%] text-white lg:bg-gradient-to-br lg:to-[70%]">
      <DemoBanner />
      <div className="pointer-events-none absolute -right-24 top-24 h-72 w-72 rounded-full border-[36px] border-white/10" />
      <div className="pointer-events-none absolute -left-16 bottom-28 h-48 w-48 rounded-full bg-white/5" />
      <div className="relative px-6 pb-10 safe-top lg:mx-auto lg:grid lg:min-h-[calc(100dvh-40px)] lg:max-w-[1240px] lg:grid-cols-[1.1fr_1fr] lg:items-center lg:gap-16 lg:px-12 lg:pb-14">
        <div className="lg:order-2">
        <div className="pt-5 lg:hidden"><Logo light /></div>

        {/* Mesa servida: platos reales de Puno y stickers de cocina */}
        <div className="relative mx-auto mt-5 h-[210px] w-full max-w-[340px] lg:mt-0 lg:origin-center lg:scale-[1.55]" aria-hidden="true">
          {[{ p: PHOTOS.chairo, w: 150, l: '50%', t: 34, z: 3 }, { p: PHOTOS.pejerrey, w: 100, l: '14%', t: 10, z: 2 }, { p: PHOTOS.olluquitoPollo, w: 96, l: '84%', t: 96, z: 2 }, { p: PHOTOS.kispinas, w: 70, l: '20%', t: 128, z: 4 }].map((x, i) => (
            <div key={i} className="plato absolute -translate-x-1/2" style={{ width: x.w, height: x.w, left: x.l, top: x.t, zIndex: x.z }}>
              <DishPhoto src={photoUrl(x.p)} alt="" className="h-full w-full rounded-full object-cover" />
            </div>
          ))}
          <Cubiertos size={46} className="flotar absolute right-[4%] top-0 z-[5]" style={{ ['--r' as string]: '10deg' }} />
          <Aji size={40} className="flotar absolute bottom-0 left-[46%] z-[5]" style={{ ['--r' as string]: '-15deg', animationDelay: '.7s' }} />
          <Choclo size={42} className="flotar absolute left-0 top-[70px] z-[5]" style={{ ['--r' as string]: '-12deg', animationDelay: '1.3s' }} />
          <Hoja size={30} className="flotar absolute right-[30%] top-[2px] z-[5]" style={{ animationDelay: '.3s' }} />
        </div>
        <p className="mt-24 hidden text-center font-serif text-[19px] italic text-white/90 lg:block">“Cada platito tiene una historia y cada sabor nos acerca a casa”.</p>
        </div>

        <div className="lg:order-1">
        <div className="hidden pb-6 lg:block"><Logo light /></div>
        <div className="mt-6 inline-flex items-center gap-2 rounded-full border border-white/50 px-4 py-1.5 text-sm font-semibold lg:mt-0">
          <span className="h-1.5 w-1.5 rounded-full bg-white" /> De Puno, con mucho cariño
        </div>
        <Eyebrow className="mt-6 !text-white/85">Bienvenidos a nuestra mesa</Eyebrow>
        <h1 className="mt-2 font-serif text-[40px] font-bold leading-[1.05] lg:text-[60px]">
          El sabor de casa,<br /><span className="text-[#FFC9C5]">más cerca de ti</span>
        </h1>
        <p className="mt-3 text-[15px] text-white/90 lg:text-[18px]">¡Qué alegría tenerte aquí! Cuéntanos, ¿cómo deseas ingresar?</p>

        <div className="mt-6 space-y-3 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
          <RoleCard to="/acceso/comensal" icon={<UtensilsCrossed size={24} />} title="Soy comensal" text="Quiero descubrir platitos caseros y disfrutar de un rico almuerzo" />
          <RoleCard to="/acceso/mamita" icon={<ChefHat size={24} />} title="Soy mamita" text="Quiero compartir mis platitos y ganar un dinerito desde casa" />
        </div>
        <Link to="/acceso/repartidor" className="mt-3 flex items-center justify-center gap-2 rounded-[18px] border border-white/50 bg-white/10 py-3 text-[14px] font-extrabold" data-testid="soy-repartidor">
          <Bike size={20} /> Soy repartidor aliado <ChevronRight size={18} />
        </Link>

        <p className="mt-8 text-center font-serif text-[15px] italic text-white/90 lg:hidden">
          “Cada platito tiene una historia y cada sabor nos acerca a casa”.
        </p>
        {api.mode === 'demo' && <AccesosDemo />}
        <Link to="/ingresar/admin" className="mt-6 block text-center text-[12px] font-semibold text-white/75 underline lg:text-left">Acceso para el administrador</Link>
        </div>
      </div>
      <Aguayo alto={14} />
    </div>
  )
}

function RoleCard({ to, icon, title, text }: { to: string; icon: React.ReactNode; title: string; text: string }) {
  return (
    <Link to={to} className="rise flex items-center gap-4 rounded-[22px] bg-white p-4 text-tinta shadow-[0_10px_30px_-12px_rgb(0_0_0/0.45)] active:scale-[.99]">
      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-guinda-50 text-guinda">{icon}</span>
      <span className="flex-1">
        <span className="block text-[13px] font-extrabold uppercase tracking-[0.12em] text-guinda">{title}</span>
        <span className="mt-0.5 block text-[13px] leading-snug text-gris">{text}</span>
      </span>
      <ChevronRight className="text-cafe" size={20} />
    </Link>
  )
}

function AuthShell({ children, back }: { children: React.ReactNode; back?: string }) {
  return (
    <div className="min-h-full safe-top lg:min-h-dvh">
      <DemoBanner />
      <div className="lg:grid lg:min-h-[calc(100dvh-26px)] lg:grid-cols-[minmax(380px,0.9fr)_1.1fr]">
        {/* v7.5 · en PC: panel de marca a la izquierda */}
        <div className="relative hidden overflow-hidden bg-gradient-to-br from-coral to-guinda p-12 text-white lg:flex lg:flex-col lg:justify-between" aria-hidden="true">
          <div className="pointer-events-none absolute -right-24 top-24 h-72 w-72 rounded-full border-[36px] border-white/10" />
          <Logo light />
          <div className="relative mx-auto h-[300px] w-[300px]">
            {[{ p: PHOTOS.chairo, w: 190, l: '50%', t: 40 }, { p: PHOTOS.pejerrey, w: 120, l: '12%', t: 0 }, { p: PHOTOS.olluquitoPollo, w: 112, l: '88%', t: 150 }, { p: PHOTOS.kispinas, w: 86, l: '18%', t: 190 }].map((x, i) => (
              <div key={i} className="plato absolute -translate-x-1/2" style={{ width: x.w, height: x.w, left: x.l, top: x.t }}>
                <DishPhoto src={photoUrl(x.p)} alt="" className="h-full w-full rounded-full object-cover" />
              </div>
            ))}
          </div>
          <div>
            <p className="font-serif text-[34px] font-bold leading-tight">El sabor de casa,<br /><span className="text-[#FFC9C5]">más cerca de ti</span></p>
            <p className="mt-3 font-serif text-[16px] italic text-white/85">“Cada platito tiene una historia y cada sabor nos acerca a casa”.</p>
          </div>
        </div>
        <div className="px-6 pb-10 pt-3 lg:flex lg:items-start lg:justify-center lg:overflow-y-auto lg:px-12 lg:py-12">
          <div className="lg:w-full lg:max-w-[520px]">
            <BackButton to={back} />
            <div className="mt-3"><Logo /></div>
            <div className="mt-8">{children}</div>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ===================== ACCESO POR ROL ===================== */
export function AuthChoice() {
  const rol = rolOk(useParams().rol)
  const { profile } = useAuth()
  if (profile) return <Navigate to={home(profile.role)} replace />
  return (
    <AuthShell back="/">
      <Eyebrow>Tu espacio de {rol}</Eyebrow>
      <h1 className="mt-2 text-[36px] font-medium leading-[1.1] text-tinta">¿Cómo deseas continuar?</h1>
      <p className="mt-3 text-[16px] text-gris">Tu información quedará guardada y disponible cuando vuelvas a MAMAYS.</p>
      <div className="mt-8 space-y-3">
        <Link to={`/ingresar/${rol}`}><Button>Ya tengo una cuenta</Button></Link>
        <Link to={`/registro/${rol}`} className="block"><Button variant="secondary">Crear una cuenta</Button></Link>
      </div>
      <p className="mt-6 text-center text-xs text-gris">Tu sesión es privada e independiente del panel administrativo.</p>
    </AuthShell>
  )
}

/* ===================== INICIAR SESIÓN ===================== */
export function Login() {
  const rol = rolLogin(useParams().rol)
  const { setProfile } = useAuth()
  const { toast } = useToast()
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [show, setShow] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setErr('')
    // la mamita puede ingresar con su celular (o con el correo con el que se registró antes)
    const conCelular = (rol === 'mamita' || rol === 'repartidor') && !email.includes('@')
    if (conCelular ? !celularValido(email) : !emailValido(email)) return setErr(conCelular ? 'Escribe tu celular de 9 dígitos (empieza en 9).' : 'Escribe un correo válido.')
    setBusy(true)
    try {
      // con celular: sirve para las mamás registradas con celular Y para las que se registraron con su correo
      const p = conCelular ? await api.ingresarConCelular(email, pass) : await api.signIn(email, pass)
      setProfile(p)
      guardarEnNavegador(email.trim(), pass, p.full_name) // en la página web: «¿Guardar la contraseña?»
      toast(`¡Qué alegría tenerte de vuelta, ${primerNombre(p.full_name)}!`)
      if (p.role !== rol) toast(`Esta cuenta es de ${p.role}; te llevamos a su espacio.`, 'info')
      nav(home(p.role), { replace: true })
    } catch (e) {
      const m = mensajeError(e)
      setErr(conCelular && /incorrectos/.test(m) ? 'Celular o contraseña incorrectos.' : m)
    } finally { setBusy(false) }
  }

  return (
    <AuthShell back={rol === 'admin' ? '/' : `/acceso/${rol}`}>
      <Eyebrow>{rol === 'admin' ? 'Administrador de MAMAYS' : `Tu espacio de ${rol}`}</Eyebrow>
      <h1 className="mt-2 font-serif text-[32px] font-bold leading-tight">{rol === 'admin' ? 'Panel de ventas' : 'Hola de nuevo'}</h1>
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        {rol === 'mamita' || rol === 'repartidor' ? (
          <Field label={rol === 'repartidor' ? 'Número de tu servicio' : 'Tu celular'} hint={rol === 'repartidor' ? 'Nodo Delivery: 924 666 206 · DeliBoy: 994 323 818' : 'El número con el que te registraste'}>
            <input className="field-input" name="username" inputMode="tel" autoComplete="username" placeholder="9XX XXX XXX" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="login-celular" />
          </Field>
        ) : (
          <Field label="Correo electrónico">
            <input className="field-input" name="username" type="email" autoComplete="username" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
        )}
        <div>
          <label htmlFor="login-pass" className="mb-1.5 block text-[13px] font-bold text-tinta">Contraseña</label>
          <div className="relative">
            <input id="login-pass" name="password" className="field-input pr-12" type={show ? 'text' : 'password'} autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'} className="absolute right-3 top-1/2 -translate-y-1/2 text-gris">
              {show ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>
        {err && <p className="rounded-xl bg-[#fde8e8] px-3 py-2 text-sm font-semibold text-[#a32020]" role="alert">{err}</p>}
        <Button type="submit" loading={busy}>Ingresar</Button>
        <div className="flex justify-between text-sm">
          <Link to="/recuperar" className="font-semibold text-guinda">¿Olvidaste tu contraseña?</Link>
          {rol !== 'admin' && <Link to={`/registro/${rol}`} className="font-semibold text-cafe">Crear cuenta</Link>}
        </div>
      </form>
    </AuthShell>
  )
}

/* ===================== RECUPERAR CONTRASEÑA =====================
   1) escribe su correo → le llega un correo con un CÓDIGO (y un enlace)
   2) escribe el código y su nueva contraseña aquí mismo → entra.
   El código funciona en el APK, en la web y en el archivo HTML (el enlace solo en la web publicada). */
export function ForgotPassword() {
  const { setProfile } = useAuth()
  const { toast } = useToast()
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [celular, setCelular] = useState(false)
  const [wa, setWa] = useState('')
  const [codigo, setCodigo] = useState('')
  const [nueva, setNueva] = useState('')
  const [pistaCorreo, setPistaCorreo] = useState('')
  const [porSms, setPorSms] = useState(false)
  const esCel = !email.includes('@') && celularValido(email)
  async function submit(e: FormEvent) {
    e.preventDefault()
    // Con el correo gratuito de Supabase los mensajes solo llegan al equipo del proyecto (y ~2 por hora):
    // mientras no haya un servidor de correo propio (config.js → recuperarPorCorreo), el equipo ayuda por WhatsApp.
    const porCorreo = api.mode === 'demo' || window.MAMAYS_CONFIG?.recuperarPorCorreo === true
    const ayudaWhatsApp = () => { setCelular(true); api.contacto().then((c) => setWa(c.whatsapp)).catch(() => {}) }
    if (!porCorreo && emailValido(email)) return ayudaWhatsApp()
    // mamita con su celular: si se registró con su correo, el código le llega a SU correo;
    // si su cuenta es solo de celular, el equipo MAMAYS le ayuda por WhatsApp
    if (esCel) {
      setBusy(true); setErr('')
      try {
        // 1) código por SMS a su celular
        const sms = await api.enviarCodigoSms(email)
        if (sms === 'enviado') { setPorSms(true); setSent(true); return }
        // 2) si aún no hay servicio de SMS (o su celular no está en su cuenta): código a su correo (si tiene) o ayuda por WhatsApp
        setPorSms(false)
        if (!porCorreo) return ayudaWhatsApp()
        const r = await api.recuperarPorCelular(email)
        if (r.modo === 'whatsapp') return ayudaWhatsApp()
        if (r.modo === 'no_existe') return setErr('No encontramos una mamita con ese celular. Revisa el número.')
        setPistaCorreo(r.pista ?? ''); setSent(true)
      } catch (e) { setErr(mensajeError(e)) } finally { setBusy(false) }
      return
    }
    if (!emailValido(email)) return setErr('Escribe tu correo (o tu celular si eres mamita).')
    setBusy(true); setErr('')
    try { await api.resetPassword(email); setSent(true) } catch (e) { setErr(mensajeError(e)) } finally { setBusy(false) }
  }
  async function guardar(e: FormEvent) {
    e.preventDefault()
    setErr('')
    if (!/^\d{6,8}$/.test(codigo.replace(/\s/g, ''))) return setErr('Escribe el código de 6 números que llegó a tu correo.')
    if (errorClave(nueva)) return setErr(errorClave(nueva))
    setBusy(true)
    try {
      if (esCel && porSms) await api.verificarCodigoSms(email, codigo)
      else if (esCel) await api.verificarCodigoCelular(email, codigo)
      else await api.verificarCodigoRecuperacion(email, codigo)
      const p = await api.cambiarContrasena(nueva)
      setProfile(p)
      toast('¡Listo! Ya tienes tu nueva contraseña.')
      nav(inicioDe(p.role), { replace: true })
    } catch (e) { setErr(mensajeError(e)) } finally { setBusy(false) }
  }
  return (
    <AuthShell>
      <Eyebrow>Recuperar acceso</Eyebrow>
      <h1 className="mt-2 font-serif text-[30px] font-bold leading-tight">¿Olvidaste tu contraseña?</h1>
      {celular ? (
        <div className="mt-6 rounded-2xl bg-[#e8f5ee] p-4 text-sm text-cafe" data-testid="recuperar-celular">
          <b className="block text-base text-tinta">Te ayudamos por WhatsApp 💬</b>
          {wa
            ? <>Escribe o llama al WhatsApp de MAMAYS: <b className="text-tinta">{wa}</b>. Una persona del equipo te dará una contraseña nueva. No te llega ningún código automático.</>
            : <>Comunícate con la persona del equipo MAMAYS que te ayudó a registrarte. Ella te dará una contraseña nueva. No te llega ningún código automático.</>}
        </div>
      ) : sent ? (
        <form onSubmit={guardar} className="mt-6 space-y-4" noValidate data-testid="recuperar-codigo">
          <div className="rounded-2xl bg-[#e8f5ee] p-4 text-sm text-cafe">
            {porSms ? <><MessageSquareText className="mb-2 text-ok" /> Te enviamos un <b>SMS</b> a tu celular <b>{email.replace(/\D/g, '').slice(-9).replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3')}</b>. Escribe aquí el <b>código de 6 números</b> que te llegó.</> : <>
            <MailCheck className="mb-2 text-ok" /> Te enviamos un correo a <b>{esCel ? pistaCorreo : email}</b>{esCel ? ' (el correo con el que te registraste)' : ''}. Copia aquí el <b>código de 6 números</b> que trae.
            </>}
            {api.mode === 'demo' && <div className="mt-2">(Modo demo: el código es <b>123456</b>.)</div>}
          </div>
          <Field label={porSms ? 'Código del SMS' : 'Código del correo'}>
            <input className="field-input text-center font-mono text-2xl tracking-[0.4em]" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={codigo} onChange={(e) => setCodigo(e.target.value)} data-testid="codigo" />
          </Field>
          <CampoClaveNueva label="Nueva contraseña" value={nueva} onChange={setNueva} usuario={email} testid="nueva-clave-campo" />
          {err && <p className="rounded-xl bg-[#fde8e8] px-3 py-2 text-sm font-semibold text-[#a32020]" role="alert">{err}</p>}
          <Button type="submit" loading={busy}>Guardar nueva contraseña</Button>
          <button type="button" className="w-full text-sm font-semibold text-guinda" onClick={() => { setSent(false); setCodigo('') }}>{porSms ? '¿No llegó? Enviar otro SMS' : '¿No llegó? Enviar otro correo'}</button>
        </form>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
          <p className="text-gris">Escribe tu correo y te enviaremos un código para crear una nueva. Si eres mamita, escribe tu <b>celular</b>: el código te llega por <b>SMS</b>.</p>
          <Field label="Correo o celular" error={err}>
            <input className="field-input" type="text" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="recuperar-dato" />
          </Field>
          <Button type="submit" loading={busy}>Enviar código</Button>
        </form>
      )}
    </AuthShell>
  )
}

/* Llegó desde el ENLACE del correo (web publicada): ya tiene sesión de recuperación, solo pone la nueva contraseña */
export function NuevaContrasena() {
  const { setProfile } = useAuth()
  const { toast } = useToast()
  const nav = useNavigate()
  const [nueva, setNueva] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (errorClave(nueva)) return setErr(errorClave(nueva))
    setBusy(true); setErr('')
    try {
      const p = await api.cambiarContrasena(nueva)
      setProfile(p); toast('¡Listo! Ya tienes tu nueva contraseña.')
      nav(inicioDe(p.role), { replace: true })
    } catch (e) { setErr(mensajeError(e)) } finally { setBusy(false) }
  }
  return (
    <AuthShell>
      <Eyebrow>Recuperar acceso</Eyebrow>
      <h1 className="mt-2 font-serif text-[30px] font-bold leading-tight">Crea tu nueva contraseña</h1>
      <form onSubmit={guardar} className="mt-6 space-y-4" noValidate>
        <CampoClaveNueva label="Nueva contraseña" value={nueva} onChange={setNueva} error={err} />
        <Button type="submit" loading={busy}>Guardar y entrar</Button>
        <Link to="/recuperar" className="block text-center text-sm font-semibold text-guinda">Usar el código del correo</Link>
      </form>
    </AuthShell>
  )
}

/* ===================== REGISTRO (comensal y mamita) ===================== */
export function Register() {
  const rol = rolOk(useParams().rol)
  const { setProfile } = useAuth()
  const { toast } = useToast()
  const nav = useNavigate()
  const [f, setF] = useState({
    full_name: '', email: '', password: '', phone: '', zone: 'Puno Centro', address: '',
    allergies: [] as string[], other_allergies: '', preferences: '', avoid_foods: '',
    public_zone_label: '', bio: '', home_description: '', show_home: false, yape_name: '', yape_phone: '', birth_date: '',
  })
  const [more, setMore] = useState(false)
  const [errs, setErrs] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))

  function validate() {
    const e: Record<string, string> = {}
    if (f.full_name.trim().split(/\s+/).length < 2) e.full_name = 'Escribe tu nombre y apellido.'
    if (rol !== 'mamita' && !emailValido(f.email)) e.email = 'Correo no válido.'
    if (rol === 'mamita' && f.email.trim() && !emailValido(f.email)) e.email = 'Revisa tu Gmail (ej. maria@gmail.com) o déjalo vacío.'
    if (errorClave(f.password)) e.password = errorClave(f.password)
    if (!celularValido(f.phone)) e.phone = 'Celular de 9 dígitos que empiece en 9.'
    if (f.address.trim().length < 5) e.address = rol === 'mamita' ? 'Necesaria para coordinar recojos (no se muestra).' : 'Necesaria para tus deliverys.'
    if (rol === 'comensal' && f.allergies.length === 0) e.allergies = 'Marca tus alergias o elige “Ninguna”. Así te avisamos si un plato no es para ti.'
    if (rol === 'mamita') {
      if (f.public_zone_label.trim().length < 4) e.public_zone_label = 'Ej. “A dos cuadras del mercado Bellavista”.'
      if (f.birth_date && !(f.birth_date >= '1920-01-01' && f.birth_date <= '2010-12-31')) e.birth_date = 'Revisa tu fecha de nacimiento.'
    }
    setErrs(e)
    return Object.keys(e).length === 0
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault()
    if (!validate()) { toast('Revisa los campos marcados', 'error'); return }
    setBusy(true)
    try {
      const { password, email, birth_date, ...rest } = f
      const profile = { ...rest, phone: f.phone.replace(/\D/g, ''), yape_phone: f.yape_phone.replace(/\D/g, ''),
        allergies: f.allergies.filter((a) => a !== 'Ninguna') }
      // la mamá se registra con su celular: su cuenta usa un correo interno hecho con ese número
      // la mamita entra SIEMPRE con su celular; si deja su Gmail, el código para recuperar le llega ahí
      const acceso = rol === 'mamita' ? (email.trim() ? email.trim().toLowerCase() : correoDeCelular(f.phone)) : email
      const r = await api.signUp({ role: rol, email: acceso, password, profile })
      if (r.needsConfirmation) {
        if (rol !== 'mamita') { setConfirm(true); return }
        // si en Supabase sigue encendida la confirmación por correo, la cuenta de la mamá ya viene confirmada: ingresa directo
        r.profile = await api.signIn(acceso, password)
      }
      // v4.0: su cumpleaños (para saludarla y regalarle monedas en su día)
      if (rol === 'mamita' && birth_date && r.profile) r.profile = await api.updateProfile({ birth_date }).catch(() => r.profile)
      setProfile(r.profile)
      guardarEnNavegador(rol === 'mamita' ? f.phone.replace(/\D/g, '') : f.email, password, f.full_name)
      // la mamita nueva ya recibe su bienvenida a pantalla completa: sin toast encima
      if (rol !== 'mamita') toast(`¡Bienvenida a nuestra mesa, ${primerNombre(f.full_name)}!`)
      nav(rol === 'mamita' ? '/mamita/bienvenida' : home(rol), { replace: true })
    } catch (e) {
      const m = mensajeError(e)
      toast(rol === 'mamita' && /ya existe una cuenta|database error saving new user|mamita_celular_unico/i.test(m + String(e)) ? (f.email.trim() && /ya existe una cuenta/i.test(m) ? 'Ese Gmail ya tiene una cuenta en MAMAYS. Usa otro o déjalo vacío.' : 'Ese celular ya tiene una cuenta. Ingresa con tu celular y tu contraseña.') : m, 'error')
    } finally { setBusy(false) }
  }

  if (confirm) return (
    <AuthShell back={`/acceso/${rol}`}>
      <div className="rounded-3xl bg-[#e8f5ee] p-6 text-center">
        <MailCheck className="mx-auto mb-3 text-ok" size={40} />
        <h1 className="font-serif text-2xl font-bold">Revisa tu correo</h1>
        <p className="mt-2 text-sm text-cafe">Te enviamos un enlace a <b>{f.email}</b> para activar tu cuenta. Luego vuelve e ingresa.</p>
      </div>
      <Link to={`/ingresar/${rol}`} className="mt-5 block"><Button>Ir a ingresar</Button></Link>
    </AuthShell>
  )

  const E = (k: string) => errs[k]
  return (
    <AuthShell back={`/acceso/${rol}`}>
      <Eyebrow>Bienvenida a nuestra mesa</Eyebrow>
      <h1 className="mt-2 text-[34px] font-medium leading-[1.1]">Crea tu cuenta de {rol}</h1>
      <p className="mt-2 text-sm text-gris">Solo lo esencial. Lo demás lo completas cuando quieras desde tu perfil.</p>

      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        <Field label="Nombres y apellidos" error={E('full_name')}>
          <input className="field-input" autoComplete="name" value={f.full_name} onChange={(e) => set('full_name', e.target.value)} aria-invalid={!!E('full_name')} />
        </Field>
        {rol !== 'mamita' && (
          <Field label="Correo electrónico" error={E('email')}>
            <input className="field-input" type="email" inputMode="email" autoComplete="email" value={f.email} onChange={(e) => set('email', e.target.value)} aria-invalid={!!E('email')} />
          </Field>
        )}
        <CampoClaveNueva value={f.password} onChange={(v) => set('password', v)} error={E('password')} usuario={rol === 'mamita' ? f.phone.replace(/\D/g, '') : f.email} />
        <div className="grid grid-cols-2 gap-3">
          <Field label={rol === 'mamita' ? 'Celular (con él ingresas)' : 'Celular'} error={E('phone')}>
            <input className="field-input" inputMode="tel" autoComplete="tel" placeholder="9XX XXX XXX" value={f.phone} onChange={(e) => set('phone', e.target.value)} aria-invalid={!!E('phone')} />
          </Field>
          <Field label="Distrito o zona">
            <select className="field-input" value={f.zone} onChange={(e) => set('zone', e.target.value)}>
              {ZONAS.map((z) => <option key={z}>{z}</option>)}
            </select>
          </Field>
        </div>
        {rol === 'mamita' && (
          <Field label="Tu Gmail (para recuperar tu contraseña)" error={E('email')} optional
            hint="Si algún día olvidas tu contraseña, te llega un código a este correo y tú misma eliges una nueva. Igual entras con tu celular.">
            <input className="field-input" type="email" inputMode="email" autoComplete="email" placeholder="maria@gmail.com" value={f.email} onChange={(e) => set('email', e.target.value)} aria-invalid={!!E('email')} data-testid="gmail-mamita" />
          </Field>
        )}
        <Field label={rol === 'mamita' ? 'Dirección de referencia (privada)' : 'Dirección de entrega'} error={E('address')}
          hint={rol === 'mamita' ? 'Nunca la mostramos. Solo la ve el comensal cuando un pedido es para recojo y tú lo aceptas.' : undefined}>
          <input className="field-input" autoComplete="street-address" value={f.address} onChange={(e) => set('address', e.target.value)} aria-invalid={!!E('address')} />
        </Field>

        {rol === 'comensal' && (
          <fieldset className="rounded-[20px] border border-borde bg-white p-4">
            <legend className="px-2 text-[17px] font-semibold">Alergias e intolerancias</legend>
            <CheckGrid options={ALERGENOS} value={f.allergies} onChange={(v) => set('allergies', v)} noneLabel="Ninguna" />
            {E('allergies') && <p className="mt-2 text-xs font-semibold text-[#b42323]">{E('allergies')}</p>}
          </fieldset>
        )}

        {rol === 'mamita' && (
          <>
            <div className="rounded-[22px] bg-guinda-50 p-4" data-testid="cumple-registro">
              <div className="flex items-start gap-3">
                <span className="text-[34px] leading-none" aria-hidden>🎂</span>
                <div><b className="block font-serif text-[18px] text-tinta">Queremos celebrar contigo ❤️</b>
                  <p className="text-[13px] text-gris">Cuéntanos tu fecha de cumpleaños para poder sorprenderte en tu día.</p></div>
              </div>
              <div className="mt-3"><Field label="Fecha de nacimiento" error={E('birth_date')} optional>
                <input type="date" className="field-input" min="1920-01-01" max="2010-12-31" value={f.birth_date} onChange={(e) => set('birth_date', e.target.value)} />
              </Field></div>
            </div>
            <Field label="Zona que deseas mostrar públicamente" error={E('public_zone_label')}>
              <input className="field-input" placeholder="Ej. A dos cuadras del mercado Bellavista" value={f.public_zone_label} onChange={(e) => set('public_zone_label', e.target.value)} />
            </Field>
            <p className="rounded-[20px] border border-borde bg-crema-200 p-4 text-[13px] text-cafe" data-testid="pagos-por-mamays">💰 <b>No necesitas registrar tu Yape ni tu Plin.</b> Los comensales pagan por Yape o Plin al número de MAMAYS y MAMAYS te entrega tu parte de cada venta.</p>
          </>
        )}

        <button type="button" onClick={() => setMore(!more)} className="flex w-full items-center justify-between rounded-2xl bg-crema px-4 py-3 text-sm font-bold text-cafe" aria-expanded={more}>
          {rol === 'comensal' ? 'Más sobre tus gustos' : 'Tu presentación y tu cocina'} <span className="font-normal text-gris">opcional</span>
          <ChevronDown size={18} className={`transition ${more ? 'rotate-180' : ''}`} />
        </button>
        {more && rol === 'comensal' && (
          <div className="space-y-4">
            <Field label="Otras alergias" optional><input className="field-input" value={f.other_allergies} onChange={(e) => set('other_allergies', e.target.value)} /></Field>
            <Field label="Preferencias de comida" optional><textarea className="field-input min-h-20" value={f.preferences} onChange={(e) => set('preferences', e.target.value)} /></Field>
            <Field label="Alimentos que deseas evitar" optional><textarea className="field-input min-h-20" value={f.avoid_foods} onChange={(e) => set('avoid_foods', e.target.value)} /></Field>
          </div>
        )}
        {more && rol === 'mamita' && (
          <div className="space-y-4">
            <Field label="Presentación personal" optional><textarea className="field-input min-h-24" placeholder="Cuéntanos qué te gusta cocinar" value={f.bio} onChange={(e) => set('bio', e.target.value)} /></Field>
            <Field label="Tu cocina y ambiente" optional><textarea className="field-input min-h-24" value={f.home_description} onChange={(e) => set('home_description', e.target.value)} /></Field>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-[#D80062]" checked={f.show_home} onChange={(e) => set('show_home', e.target.checked)} />
              Deseo mostrar la descripción de mi hogar públicamente
            </label>
          </div>
        )}

        <p className="text-center text-xs text-gris">
          {rol === 'mamita' ? 'Nunca mostraremos tu dirección exacta. Podrás añadir fotos desde tu perfil.' : 'Tus datos solo se comparten con la mamita de cada pedido.'}
        </p>
        <Button type="submit" loading={busy}>Crear mi cuenta</Button>
      </form>
    </AuthShell>
  )
}

/** Solo en la DEMO: entrar con un toque como supervisor, mamita o comensal */
function AccesosDemo() {
  const { refresh } = useAuth()
  const nav = useNavigate()
  const [busy, setBusy] = useState('')
  return (
    <div className="mt-7 rounded-[22px] border border-white/40 bg-white/10 p-3" data-testid="accesos-demo">
      <p className="text-center text-[13px] font-bold">Prueba rápida (demo) · entra con un toque</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {(Object.keys(ACCESOS_DEMO) as AccesoDemo[]).map((k) => (
          <button key={k} disabled={!!busy} onClick={async () => { setBusy(k); try { const r = await entrarDemo(k); await refresh(); nav(r, { replace: true }) } finally { setBusy('') } }}
            className="flex flex-col items-center gap-1 rounded-2xl bg-white py-2.5 text-[13px] font-extrabold text-guinda disabled:opacity-60">
            <span className="text-[22px]" aria-hidden>{ACCESOS_DEMO[k].emoji}</span>{busy === k ? 'Entrando…' : ACCESOS_DEMO[k].titulo}
          </button>
        ))}
      </div>
    </div>
  )
}
