import L from 'leaflet'

/**
 * Capa de fondo de los mapas de MAMAYS.
 *
 * Los servidores de OpenStreetMap exigen que la página envíe su dirección (Referer); cuando la app se abre
 * como archivo (.html descargado) o desde algunas WebView no la envía y OSM responde con mosaicos
 * «403 Access blocked». Por eso usamos primero CARTO (mapa claro basado en datos de OpenStreetMap), que no
 * pide esa cabecera, y si un proveedor falla varias veces pasamos solo al siguiente.
 */
const PROVEEDORES: { url: string; attribution: string; subdomains?: string; maxZoom: number }[] = [
  {
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · © <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: 'abcd',
    maxZoom: 19,
  },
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

export function capaBase(mapa: L.Map, opciones: { maxZoom?: number } = {}) {
  let i = 0
  let errores = 0
  let capa: L.TileLayer
  const poner = () => {
    const p = PROVEEDORES[i]
    capa = L.tileLayer(p.url, { maxZoom: Math.min(opciones.maxZoom ?? p.maxZoom, p.maxZoom), attribution: p.attribution, subdomains: p.subdomains ?? 'abc' })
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
    capa.addTo(mapa)
    capa.bringToBack()
  }
  poner()
  return () => capa
}
