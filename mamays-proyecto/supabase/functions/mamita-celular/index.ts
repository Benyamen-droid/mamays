// =====================================================================
//  MAMAYS · Edge Function "mamita-celular"
//  Las mamás entran con su CELULAR aunque se hayan registrado con su correo,
//  y recuperan su contraseña con el código que llega a SU correo.
//
//  acciones (POST JSON):
//    { accion: 'ingresar',  celular, clave }   → sesión si la contraseña es correcta
//    { accion: 'recuperar', celular }          → envía el código a su correo (o indica WhatsApp)
//    { accion: 'verificar', celular, codigo }  → sesión de recuperación para poner la nueva contraseña
//
//  El correo de la mamita NUNCA se devuelve completo (solo una pista: c••••@gmail.com).
//  SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY los pone Supabase automáticamente.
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
const publico = () => createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })

const esSintetico = (email: string) => /\+cel9\d{8}@/i.test(email)
const pista = (email: string) => {
  const [u, d] = email.split('@')
  return `${u.slice(0, 1)}${'•'.repeat(Math.max(3, Math.min(6, u.length - 1)))}@${d}`
}

async function buscar(cel: string) {
  const { data, error } = await admin.rpc('mamita_por_celular', { p_cel: cel })
  if (error) throw new Error('No pudimos revisar tu celular. Inténtalo en un momento.')
  const filas = (data ?? []) as { id: string; email: string }[]
  // si tiene cuenta de celular y además una antigua de correo, se prefiere la de correo (la que recupera por código)
  const reales = filas.filter((f) => !esSintetico(f.email))
  return reales.length ? reales : filas
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)
  let body: Record<string, unknown>
  try { body = await req.json() } catch { return json({ error: 'Datos incompletos.' }, 400) }
  const cel = String(body.celular ?? '').replace(/\D/g, '').replace(/^51(?=9\d{8}$)/, '')
  if (!/^9\d{8}$/.test(cel)) return json({ error: 'Escribe tu celular de 9 dígitos (empieza en 9).' }, 400)

  try {
    const filas = await buscar(cel)
    if (filas.length > 1) return json({ error: 'VARIAS_CUENTAS' }, 409)
    const cuenta = filas[0]

    if (body.accion === 'ingresar') {
      const clave = String(body.clave ?? '')
      if (!cuenta || !clave) return json({ error: 'Invalid login credentials' }, 400)
      const { data, error } = await publico().auth.signInWithPassword({ email: cuenta.email, password: clave })
      if (error || !data.session) return json({ error: error?.message ?? 'Invalid login credentials' }, error?.status ?? 400)
      return json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token })
    }

    if (body.accion === 'recuperar') {
      if (!cuenta) return json({ modo: 'no_existe' })
      if (esSintetico(cuenta.email)) return json({ modo: 'whatsapp' })
      const { error } = await publico().auth.resetPasswordForEmail(cuenta.email)
      if (error) return json({ error: error.message }, error.status ?? 400)
      return json({ modo: 'correo', pista: pista(cuenta.email) })
    }

    if (body.accion === 'verificar') {
      const codigo = String(body.codigo ?? '').replace(/\D/g, '')
      if (!cuenta || esSintetico(cuenta.email) || !/^\d{6,8}$/.test(codigo)) return json({ error: 'CODIGO_INVALIDO' }, 400)
      const { data, error } = await publico().auth.verifyOtp({ email: cuenta.email, token: codigo, type: 'recovery' })
      if (error || !data.session) return json({ error: 'CODIGO_INVALIDO' }, 400)
      return json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token })
    }

    return json({ error: 'Acción desconocida.' }, 400)
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Error inesperado' }, 500)
  }
})
