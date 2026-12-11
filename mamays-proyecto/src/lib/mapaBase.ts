import L from 'leaflet'

/**
 * Capa de fondo de los mapas de MAMAYS.
 *
 * Los servidores de OpenStreetMap exigen que la página envíe su dirección (Referer); cuando la app se abre
 * como archivo (.html descargado) o desde algunas WebView no la envía y OSM responde con mosaicos
 * «403 Access blocked». Por eso usamos primero el mapa de calles de Esri (no pide esa cabecera) y si un
 * proveedor falla varias veces pasamos solo al siguiente.
 * v7.1: se quitó CARTO: ahora exige clave y pinta «API KEY REQUIRED» sobre el mapa (sin dar error).
 */
const PROVEEDORES: { url: string; attribution: string; subdomains?: string; maxZoom: number }[] = [
  {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: '© Esri · © OpenStreetMap',
    maxZoom: 19,
  },
  {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
  },
]

/* v7.3 · Vista «Satélite» (más real): foto satelital de Esri + calles y nombres encima (híbrido).
   La elección se recuerda en todos los mapas de la app. */
export type ModoMapa = 'calles' | 'satelite'
const KEY_MODO = 'mamays-mapa-modo'
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services'
export const modoMapa = (): ModoMapa => { try { return localStorage.getItem(KEY_MODO) === 'calles' ? 'calles' : 'satelite' } catch { return 'satelite' } }
const guardarModo = (m: ModoMapa) => { try { localStorage.setItem(KEY_MODO, m) } catch { /* */ } }
const oyentes = new Set<(m: ModoMapa) => void>()

function capaSatelite(maxZoom: number) {
  return L.layerGroup([
    L.tileLayer(`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, { maxZoom, maxNativeZoom: 18, attribution: '© Esri, Maxar, Earthstar Geographics' }),
    L.tileLayer(`${ESRI}/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}`, { maxZoom, maxNativeZoom: 18, opacity: 0.9 }),
    L.tileLayer(`${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, { maxZoom, maxNativeZoom: 18 }),
  ])
}

/** Botones «Calles / Satélite» dentro del mapa */
function selectorModo(mapa: L.Map, actual: () => ModoMapa, cambiar: (m: ModoMapa) => void) {
  const Ctl = L.Control.extend({
    onAdd() {
      const d = L.DomUtil.create('div', 'mapa-modo')
      d.setAttribute('role', 'radiogroup'); d.setAttribute('aria-label', 'Tipo de mapa'); d.dataset.testid = 'mapa-modo'
      const pintar = () => {
        d.innerHTML = ''
        for (const [m, t] of [['calles', '🗺️ Calles'], ['satelite', '🛰️ Satélite']] as const) {
          const b = L.DomUtil.create('button', actual() === m ? 'activo' : '', d) as HTMLButtonElement
          b.type = 'button'; b.textContent = t; b.dataset.testid = `mapa-${m}`
          b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(actual() === m))
          L.DomEvent.on(b, 'click', (e) => { L.DomEvent.stop(e); cambiar(m); pintar() })
        }
      }
      pintar()
      L.DomEvent.disableClickPropagation(d)
      ;(d as unknown as { _pintar: () => void })._pintar = pintar
      return d
    },
  })
  const c = new Ctl({ position: 'topright' })
  c.addTo(mapa)
  return () => (c.getContainer() as unknown as { _pintar?: () => void })?._pintar?.()
}

export function capaBase(mapa: L.Map, opciones: { maxZoom?: number; selector?: boolean } = {}) {
  let i = 0
  let errores = 0
  let capa: L.TileLayer
  let sat: L.LayerGroup | null = null
  let modo = modoMapa()
  const maxZ = opciones.maxZoom ?? 19
  const poner = () => {
    const p = PROVEEDORES[i]
    capa = L.tileLayer(p.url, { maxZoom: Math.min(maxZ, p.maxZoom), attribution: p.attribution, subdomains: p.subdomains ?? 'abc' })
    errores = 0
    capa.on('tileerror', () => {
      // el mapa ya se cerró (cambio de pantalla): no tocar nada
      if (!mapa.getContainer()?.isConnected || !mapa.hasLayer(capa)) return
      errores += 1
      if (errores >= 4 && i < PROVEEDORES.length - 1) {
        mapa.removeLayer(capa)
        i += 1
        poner()
      }
    })
    if (modo === 'calles') { capa.addTo(mapa); capa.bringToBack() }
  }
  const aplicar = (m: ModoMapa) => {
    modo = m
    mapa.getContainer()?.setAttribute('data-modo-mapa', m)
    if (m === 'satelite') {
      if (mapa.hasLayer(capa)) mapa.removeLayer(capa)
      sat = sat ?? capaSatelite(maxZ)
      if (!mapa.hasLayer(sat)) sat.addTo(mapa)
      sat.eachLayer((l) => (l as L.TileLayer).bringToBack?.())
    } else {
      if (sat && mapa.hasLayer(sat)) mapa.removeLayer(sat)
      if (!mapa.hasLayer(capa)) { capa.addTo(mapa); capa.bringToBack() }
    }
  }
  poner()
  aplicar(modo)
  let repintar: (() => void) | null = null
  const oir = (m: ModoMapa) => { if (m !== modo && mapa.getContainer()?.isConnected) { aplicar(m); repintar?.() } }
  oyentes.add(oir)
  mapa.on('unload', () => oyentes.delete(oir))
  if (opciones.selector !== false) repintar = selectorModo(mapa, () => modo, (m) => { guardarModo(m); for (const f of oyentes) f(m); aplicar(m) })
  return () => capa
}
