// =====================================================================
//  MAMAYS · Edge Function "ollita-ia" — la asistente IA de las mamitas.
//  POST { pregunta, historial?: {rol:'mamita'|'ollita', texto}[], hechos?: string[] }
//  → { respuesta } con la IA de Anthropic (Claude).
//  Necesita el secreto ANTHROPIC_API_KEY (Supabase → Edge Functions → Secrets).
//  Sin la clave responde 503 { error: 'SIN_CLAVE' } y la app usa sus respuestas guardadas.
//  Solo para cuentas de mamita o supervisor, máximo 80 preguntas por día cada una.
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const URL_ = Deno.env.get('SUPABASE_URL')!
const admin = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const LIMITE_DIA = 80
const MODELO = Deno.env.get('OLLITA_MODELO') ?? 'claude-haiku-5-5'

const SISTEMA = (nombre: string, hechos: string[]) => `Eres «Ollita», la asistente de la app MAMAYS: una ollita de barro alegre y cariñosa.
Hablas con ${nombre ? `la mamita ${nombre}` : 'una mamita'} de Puno (Perú) que vende platitos caseros en la app.
Reglas:
- Responde SIEMPRE en español sencillo y cálido, como una amiga. Trátala de «mamita». Usa frases cortas.
- Máximo 90 palabras. Sin listas largas ni tecnicismos. Puedes usar 1 emoji.
- Sobre la app, usa SOLO estos hechos; si no lo sabes, dilo y sugiere escribir al equipo MAMAYS por WhatsApp («Necesito ayuda»):
${hechos.map((h) => `  • ${h}`).join('\n')}
- También puedes ayudar con dudas de cocina, porciones, higiene, presentación y atención al cliente.
- No inventes precios, números ni reglas que no estén arriba. No pidas contraseñas ni datos bancarios.
- Si preguntan algo peligroso o que no tiene que ver con cocinar o vender, responde amablemente que no puedes ayudar con eso.`

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)
  const clave = Deno.env.get('ANTHROPIC_API_KEY')
  if (!clave) return json({ error: 'SIN_CLAVE' }, 503)

  // quién pregunta (con su sesión)
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: u } = await admin.auth.getUser(token)
  if (!u?.user) return json({ error: 'NO_AUTENTICADO' }, 401)
  const { data: perfil } = await admin.from('profiles').select('role, full_name').eq('id', u.user.id).maybeSingle()
  if (!perfil || !['mamita', 'admin'].includes(perfil.role)) return json({ error: 'SOLO_MAMITAS' }, 403)

  let body: { pregunta?: string; historial?: { rol: string; texto: string }[]; hechos?: string[] }
  try { body = await req.json() } catch { return json({ error: 'Datos incompletos.' }, 400) }
  const pregunta = String(body.pregunta ?? '').trim().slice(0, 600)
  if (pregunta.length < 2) return json({ error: 'PREGUNTA_VACIA' }, 400)
  const hechos = (Array.isArray(body.hechos) ? body.hechos : []).map(String).slice(0, 20).map((h) => h.slice(0, 500))

  // límite diario por persona
  const dia = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10)
  const { data: n, error: eUso } = await admin.rpc('ollita_contar_uso', { p_user: u.user.id, p_dia: dia })
  if (!eUso && typeof n === 'number' && n > LIMITE_DIA) return json({ error: 'LIMITE_DIARIO' }, 429)

  const historial = (Array.isArray(body.historial) ? body.historial : []).slice(-8)
    .filter((m) => m && typeof m.texto === 'string' && m.texto.trim())
    .map((m) => ({ role: m.rol === 'mamita' ? 'user' : 'assistant', content: m.texto.slice(0, 800) }))
  // la conversación debe empezar con la mamita y alternar
  while (historial.length && historial[0].role !== 'user') historial.shift()
  const mensajes: { role: string; content: string }[] = []
  for (const m of [...historial, { role: 'user', content: pregunta }]) {
    if (mensajes.length && mensajes[mensajes.length - 1].role === m.role) mensajes[mensajes.length - 1].content += '\n' + m.content
    else mensajes.push(m)
  }

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': clave, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODELO, max_tokens: 350, system: SISTEMA(String(perfil.full_name ?? '').split(' ')[0], hechos), messages: mensajes }),
    })
    if (!r.ok) return json({ error: 'IA_NO_DISPONIBLE', detalle: r.status }, 502)
    const d = await r.json() as { content?: { type: string; text?: string }[] }
    const respuesta = (d.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('').trim()
    if (!respuesta) return json({ error: 'IA_NO_DISPONIBLE' }, 502)
    return json({ respuesta })
  } catch {
    return json({ error: 'IA_NO_DISPONIBLE' }, 502)
  }
})
