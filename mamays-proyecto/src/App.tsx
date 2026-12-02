import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { HashRouter, MemoryRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { api, llegoParaRecuperar } from './data'
import { AppProvider, useAuth } from './context/AppContext'
import { AvisoCierre, CierreProvider, NotisCierre, useCierre } from './context/Cierre'
import { avisarCerradoAhora, programarAvisosCierre } from './lib/notificaciones'
import { AvisosEnPantalla } from './components/AvisosEnPantalla'
import { inicioDe, type Role } from './lib/types'
import { Loading } from './components/ui'
import { Splash, debeMostrarPortada } from './components/Splash'
import { MAMAYS_CORAL } from './components/Brand'
import { AuthChoice, ForgotPassword, Login, NuevaContrasena, Register, Welcome } from './pages/auth/AuthPages'
import { ComensalHome, DishDetail, MamitaPublicPage } from './pages/comensal/Catalog'
import { CartPage, ConfirmedPage, PayPage } from './pages/comensal/Checkout'
import { ComensalProfile, MyOrders, OrderDetail } from './pages/comensal/Account'
import { NotificationsPage } from './pages/Notifications'
import { MonedasPage } from './pages/Monedas'
import { AdminPanel } from './pages/admin/AdminPanel'
import { DishForm, MamitaHome, MamitaOrders, MamitaProfile, MamitaSales, MyDishes } from './pages/mamita/MamitaPages'
import { MamitaGuide } from './pages/mamita/MamitaHelp'
import { BienvenidaMama } from './pages/mamita/Bienvenida'

/** Solo deja pasar a usuarios con sesión y el rol correcto */
function Guard({ role, children }: { role: Role; children: ReactNode }) {
  const { profile, loading } = useAuth()
  const { pathname } = useLocation()
  if (loading) return <Loading text="Abriendo tu espacio…" />
  if (!profile) return <Navigate to={role === 'admin' ? '/ingresar/admin' : `/acceso/${role}`} replace />
  if (profile.role !== role) return <Navigate to={inicioDe(profile.role)} replace />
  // v3.0: la mamá nueva ve primero su video y su guía de bienvenida (solo mamás; los comensales nunca)
  if (role === 'mamita' && profile.bienvenida_vista === false && pathname !== '/mamita/bienvenida') return <Navigate to="/mamita/bienvenida" replace />
  return <>{children}</>
}

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

/** Aviso “Pedidos cerrados” solo para el comensal con sesión, después de la hora de cierre */
function AvisoComensal() {
  const { profile } = useAuth()
  const { pathname } = useLocation()
  const c = useCierre()
  const esComensal = profile?.role === 'comensal'
  // notificaciones del celular (APK): 30 min antes, al cierre y al abrir la app después del cierre
  useEffect(() => { if (esComensal && c.listo) programarAvisosCierre({ modo: c.modo, hora: c.horaCierre, offset: c.offset }) }, [esComensal, c.listo, c.modo, c.horaCierre]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (esComensal && c.listo && !c.abierto && c.modo !== 'abierto') avisarCerradoAhora(c.horaCierre, c.offset) }, [esComensal, c.listo, c.abierto]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!esComensal || !pathname.startsWith('/comensal')) return null
  return <><NotisCierre /><AvisoCierre /></>
}

function Root() {
  const { loading } = useAuth()
  const [portada, setPortada] = useState(debeMostrarPortada)
  const fin = useCallback(() => setPortada(false), [])
  if (loading) return portada ? <Splash onDone={fin} /> : <div className="grid min-h-full place-items-center" style={{ background: MAMAYS_CORAL }}><Loading text="" /></div>
  return (
    <>
    {portada && <Splash onDone={fin} />}
    {!portada && <AvisoComensal />}
    {!portada && <AvisosEnPantalla />}
    <ScrollToTop />
    <EscuchaRecuperacion />
    <Routes>
      <Route path="/" element={<Welcome />} />
      <Route path="/acceso/:rol" element={<AuthChoice />} />
      <Route path="/ingresar/:rol" element={<Login />} />
      <Route path="/registro/:rol" element={<Register />} />
      <Route path="/recuperar" element={<ForgotPassword />} />
      <Route path="/nueva-clave" element={<NuevaContrasena />} />

      <Route path="/comensal" element={<Guard role="comensal"><ComensalHome /></Guard>} />
      <Route path="/comensal/plato/:id" element={<Guard role="comensal"><DishDetail /></Guard>} />
      <Route path="/comensal/mamita/:id" element={<Guard role="comensal"><MamitaPublicPage /></Guard>} />
      <Route path="/comensal/carrito" element={<Guard role="comensal"><CartPage /></Guard>} />
      <Route path="/comensal/pago/:id" element={<Guard role="comensal"><PayPage /></Guard>} />
      <Route path="/comensal/confirmado/:id" element={<Guard role="comensal"><ConfirmedPage /></Guard>} />
      <Route path="/comensal/pedidos" element={<Guard role="comensal"><MyOrders /></Guard>} />
      <Route path="/comensal/pedidos/:id" element={<Guard role="comensal"><OrderDetail /></Guard>} />
      <Route path="/comensal/avisos" element={<Guard role="comensal"><NotificationsPage /></Guard>} />
      <Route path="/comensal/perfil" element={<Guard role="comensal"><ComensalProfile /></Guard>} />
      <Route path="/comensal/monedas" element={<Guard role="comensal"><MonedasPage /></Guard>} />
      <Route path="/mamita/monedas" element={<Guard role="mamita"><MonedasPage /></Guard>} />
      <Route path="/admin" element={<Guard role="admin"><AdminPanel /></Guard>} />

      <Route path="/mamita" element={<Guard role="mamita"><MamitaHome /></Guard>} />
      <Route path="/mamita/platos" element={<Guard role="mamita"><MyDishes /></Guard>} />
      <Route path="/mamita/platos/nuevo" element={<Guard role="mamita"><DishForm /></Guard>} />
      <Route path="/mamita/platos/:id" element={<Guard role="mamita"><DishForm /></Guard>} />
      <Route path="/mamita/pedidos" element={<Guard role="mamita"><MamitaOrders /></Guard>} />
      <Route path="/mamita/ventas" element={<Guard role="mamita"><MamitaSales /></Guard>} />
      <Route path="/mamita/perfil" element={<Guard role="mamita"><MamitaProfile /></Guard>} />
      <Route path="/mamita/avisos" element={<Guard role="mamita"><NotificationsPage /></Guard>} />
      <Route path="/mamita/bienvenida" element={<Guard role="mamita"><BienvenidaMama /></Guard>} />
      <Route path="/mamita/guia" element={<Guard role="mamita"><MamitaGuide /></Guard>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  )
}

/** Si la persona abrió el enlace «restablecer contraseña» del correo, la llevamos a crear su nueva contraseña */
function EscuchaRecuperacion() {
  const nav = useNavigate()
  useEffect(() => {
    // se espera a que Supabase lea la sesión del enlace antes de cambiar de pantalla
    if (llegoParaRecuperar) api.currentProfile().catch(() => null).finally(() => nav('/nueva-clave', { replace: true }))
    const a = api as unknown as { alRecuperar?: (cb: () => void) => () => void }
    return a.alRecuperar?.(() => nav('/nueva-clave', { replace: true }))
  }, [nav])
  return null
}

// En la demo embebida (una sola página) la navegación vive en memoria
const Router = import.meta.env.VITE_MEMORY_ROUTER ? MemoryRouter : HashRouter

export default function App() {
  return (
    <Router>
      <AppProvider>
        <CierreProvider>
          <div className="app-shell cocina-fondo"><Root /></div>
        </CierreProvider>
      </AppProvider>
    </Router>
  )
}
