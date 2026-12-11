/*
 * CONFIGURACIÓN DE MAMAYS
 * ------------------------------------------------------------------
 * Pega aquí los datos de tu proyecto de Supabase
 * (supabase.com → tu proyecto → Project Settings → API).
 *
 * Si los dejas vacíos, la app funciona en MODO DEMO: todo se guarda
 * solo en el teléfono/navegador y trae mamitas y platos de ejemplo.
 *
 * La "anon key" es pública por diseño (la protegen las políticas RLS
 * de supabase/schema.sql). NUNCA pongas aquí la "service_role key".
 */
window.MAMAYS_CONFIG = {
  // Proyecto de Supabase "mamays" (región São Paulo), creado el 30/11/2026
  supabaseUrl: 'https://gposkpugmxckposljevd.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdwb3NrcHVnbXhja3Bvc2xqZXZkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwNDcyNjEsImV4cCI6MjExMTYyMzI2MX0.KW2lH6MhnOVlIOsKs-DZgaBhTBo_ySRPPMolYm8EkqA',

  // PAGOS EN LÍNEA (Yape con código de aprobación y tarjeta con 3-D Secure)
  // Mercado Pago → Tus integraciones → tu aplicación → Credenciales → "Public Key"
  // (TEST-... para pruebas, APP_USR-... para cobrar de verdad).
  // El "Access Token" NO va aquí: va como secreto MP_ACCESS_TOKEN en Supabase.
  // Si lo dejas vacío (y hay Supabase), se ofrece "Yape a la mamita con constancia" y efectivo.
  // ¿Recuperar contraseña por correo? Solo pon true cuando configures un servidor de correo propio (SMTP) en Supabase.
  // Con false, la app le pide a la persona escribir al WhatsApp de MAMAYS y el admin le pone una clave nueva.
  recuperarPorCorreo: true,
  // Dirección de la web publicada (ej. https://mamays-puno.netlify.app). El enlace «restablecer contraseña»
  // del correo lleva aquí. Vacío = usa la «Site URL» de Supabase. (El CÓDIGO del correo funciona siempre.)
  webUrl: '',
  // Las mamás ingresan con su CELULAR: su cuenta usa este correo del equipo + "+cel<número>" (no se le envía nada).
  correoMamas: 'mamayspuno@gmail.com',
  mercadoPagoPublicKey: '',
  // NAVEGACIÓN DEL REPARTIDOR (ruta real por calles, distancia y tiempo): usa OSRM + OpenStreetMap,
  // que es GRATIS y NO necesita API Key. Déjalo vacío. Solo si montas tu propio servidor OSRM,
  // pon aquí su dirección (ej. 'https://osrm.midominio.pe/route/v1/driving').
  rutasUrl: '',
}
