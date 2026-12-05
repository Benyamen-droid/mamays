/**
 * Voz y vibración para los avisos de MAMAYS.
 * · En el APK: voz del celular (TextToSpeech nativo) y vibración nativa (Haptics).
 * · En la web: speechSynthesis y navigator.vibrate (si el navegador lo permite).
 */
import { TextToSpeech } from '@capacitor-community/text-to-speech'
import { Haptics } from '@capacitor/haptics'

export const esNativo = () => !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()

/** Quita emojis y deja los montos y teléfonos fáciles de leer en voz alta */
export function textoParaVoz(texto: string) {
  return texto.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').replace(/S\/\s?(\d+)(?:\.00)?/g, '$1 soles').replace(/\+51\s?/g, '').replace(/\s+/g, ' ').trim()
}

/** Vibra con un patrón [vibra, pausa, vibra, …] en milisegundos */
export async function vibrar(patron: number[] = [400, 180, 400, 180, 600]) {
  if (esNativo()) {
    for (let i = 0; i < patron.length; i++) {
      if (i % 2 === 0) { try { await Haptics.vibrate({ duration: patron[i] }) } catch { /* */ } }
      await new Promise((r) => setTimeout(r, patron[i]))
    }
    return
  }
  try { navigator.vibrate?.(patron) } catch { /* */ }
}

function vozEspanolWeb(): SpeechSynthesisVoice | null {
  const vs = typeof speechSynthesis !== 'undefined' ? speechSynthesis.getVoices() : []
  return vs.find((v) => /es[-_]PE/i.test(v.lang)) ?? vs.find((v) => /es[-_](US|MX|419)/i.test(v.lang)) ?? vs.find((v) => /^es/i.test(v.lang)) ?? null
}

/** ¿El navegador ya dejó usar voz/vibración? (en la web, Chrome exige que la persona haya tocado la pantalla al menos una vez) */
function webPermiteAuto() {
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation
  return ua ? ua.hasBeenActive : true
}
/** Ejecuta `fn` apenas la persona toque la pantalla (una sola vez) */
function alPrimerToque(fn: () => void) {
  const go = () => { quitar(); fn() }
  const quitar = () => { for (const ev of ['pointerdown', 'keydown', 'touchstart'] as const) document.removeEventListener(ev, go, true) }
  for (const ev of ['pointerdown', 'keydown', 'touchstart'] as const) document.addEventListener(ev, go, { capture: true, once: true })
  return quitar
}

/**
 * Aviso AUTOMÁTICO: vibra y lee el texto en voz alta sin que nadie toque nada.
 * · APK: voz y vibración nativas, siempre automáticas.
 * · Web: si el navegador todavía no lo permite (nadie tocó la pantalla desde que se abrió),
 *   lo hace en el primer toque, sea donde sea.
 */
export function avisarConVozYVibracion(texto: string, opciones?: { pitch?: number; rate?: number; onHablando?: (h: boolean) => void }) {
  const hacer = async () => {
    vibrar()
    opciones?.onHablando?.(true)
    const ok = await hablarTexto(texto, opciones)
    opciones?.onHablando?.(false)
    return ok
  }
  if (esNativo() || webPermiteAuto()) {
    let quitar: (() => void) | null = null
    hacer().then((ok) => { if (!ok && !esNativo()) quitar = alPrimerToque(() => { void hacer() }) })
    return () => { quitar?.(); callar() }
  }
  const quitar = alPrimerToque(() => { void hacer() })
  return () => { quitar(); callar() }
}

/** Habla el texto. Resuelve cuando termina (o si no se puede hablar). */
export async function hablarTexto(texto: string, { pitch = 1.1, rate = 0.98 } = {}): Promise<boolean> {
  const t = textoParaVoz(texto)
  if (!t) return false
  if (esNativo()) {
    try { await TextToSpeech.stop().catch(() => {}); await TextToSpeech.speak({ text: t, lang: 'es-PE', rate, pitch, volume: 1, category: 'playback' }); return true }
    catch {
      try { await TextToSpeech.speak({ text: t, lang: 'es-ES', rate, pitch, volume: 1 }); return true } catch { return false }
    }
  }
  if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return false
  return new Promise<boolean>((res) => {
    try {
      speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(t)
      const v = vozEspanolWeb()
      if (v) u.voice = v
      u.lang = v?.lang ?? 'es-PE'; u.pitch = pitch; u.rate = rate
      const fin = setTimeout(() => res(true), Math.min(15000, 1200 + t.length * 80))
      u.onend = () => { clearTimeout(fin); res(true) }
      u.onerror = (ev) => { clearTimeout(fin); res((ev as SpeechSynthesisErrorEvent).error === 'interrupted') }
      speechSynthesis.speak(u)
    } catch { res(false) }
  })
}

export function callar() {
  if (esNativo()) { TextToSpeech.stop().catch(() => {}); return }
  try { speechSynthesis.cancel() } catch { /* */ }
}
