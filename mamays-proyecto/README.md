# MAMAYS 2.9 · comida casera hecha con amor

App móvil que conecta **comensales de Puno** con **mamitas** que cocinan en casa.
Hecha con React + Vite + Tailwind, **Supabase** como backend y **Capacitor** para generar el APK de Android.

> **Sin configurar nada funciona en MODO DEMO:** trae 4 mamitas y 10 platos de ejemplo, y todo se guarda **solo en ese teléfono**.
> Por eso, en modo demo, lo que publica una mamita en su celular **no** lo ve un comensal en otro celular.
> Para que todo se comparta y quede guardado en la nube, haz el **Paso 0 (Supabase)**.
> Cuentas de prueba del modo demo (contraseña `demo123`): `comensal@demo.pe`, `juana@demo.pe`, `teodora@demo.pe`, `marta@demo.pe`, `elena@demo.pe` y el administrador `admin@demo.pe` (entra por “Acceso para el administrador”). Ya no se muestran dentro de la app.

---

## Paso 0 · Conectar Supabase (para que todo se guarde y se comparta entre celulares)

> ✅ **Ya está hecho (30/11/2026):** proyecto **mamays** (`gposkpugmxckposljevd`, São Paulo) con todo `schema.sql` cargado, y `public/config.js` ya tiene la URL y la *anon key*. Solo falta, en el panel de Supabase, **Authentication → Sign In / Providers → Email → desactivar “Confirm email”** (sin eso, el correo de confirmación gratuito de Supabase casi nunca llega). Los pasos de abajo quedan como referencia por si algún día creas otro proyecto.
>
> `npm run build:nube` arma la app conectada a Supabase en un solo archivo HTML (`dist-nube/index.html`) para abrirla en la PC.

Con Supabase, **todo** queda guardado en la nube y lo ven todos los celulares al instante: los platos que publica una mamita, los pedidos, los comentarios y respuestas, las calificaciones, las monedas y los canjes.

1. Crea una cuenta gratis en **supabase.com** → **New project** (región: *South America (São Paulo)*).
2. Ve a **SQL Editor → New query**, pega todo el contenido de `supabase/schema.sql` y pulsa **Run**. Crea las tablas, la seguridad (RLS), las funciones de pedidos y los espacios para fotos.
3. *(Recomendado para pruebas)* **Authentication → Sign In / Providers → Email**: desactiva **Confirm email**, así las cuentas nuevas entran de inmediato. Si lo dejas activo, la app muestra “Revisa tu correo”.
4. **Project Settings → API**: copia la **Project URL** y la **anon public key**.
5. Pégalas en `public/config.js`. Desde GitHub: entra a `mamays-proyecto/public/config.js` → ícono del **lápiz** (Edit) → pega los dos valores → **Commit changes**. GitHub compila un APK nuevo que ya usa la nube:

```js
window.MAMAYS_CONFIG = {
  supabaseUrl: 'https://xxxxxxxx.supabase.co',
  supabaseAnonKey: 'eyJhbGciOi...',
}
```

> La *anon key* es pública por diseño: la protegen las políticas RLS. **Nunca** pongas ahí la *service_role key*.

6. **Crear el administrador:** regístrate en la app como comensal con tu correo y luego, en el SQL Editor, ejecuta:

```sql
update public.profiles set role = 'admin' where email = 'tu-correo@ejemplo.com';
```

Entra con “Acceso para el administrador” (abajo en la pantalla de bienvenida). Nadie puede hacerse administrador desde la app.

7. *(Opcional)* **Premio mensual del ranking automático:** en el SQL Editor ejecuta una vez:

```sql
create extension if not exists pg_cron;
select cron.schedule('mamays-premio-ranking', '5 5 1 * *',   -- día 1, 00:05 hora de Lima
  $$select public.premiar_ranking_mes(((now() at time zone 'America/Lima') - interval '1 month')::date)$$);
```

---

## Paso 0.5 · Pagos en línea con Mercado Pago (Yape con código de aprobación + tarjeta con 3-D Secure)

MAMAYS cobra con la **API de Mercado Pago Perú**, que admite **Yape** (celular + código de aprobación de 6 dígitos) y **tarjetas** con verificación **3-D Secure** del banco.

> Sin configurarlo, el **modo demo** simula ambos flujos para que puedas probarlos (no se cobra nada). Con Supabase pero sin Mercado Pago, la app ofrece "Yape a la mamita con constancia" y efectivo.

1. Crea tu cuenta en **mercadopago.com.pe** y entra a **Tus integraciones → Crear aplicación** (tipo: pagos online / Checkout API).
2. En **Credenciales de prueba** copia:
   - **Public Key** (`TEST-...`) → pégala en `public/config.js` como `mercadoPagoPublicKey`.
   - **Access Token** (`TEST-...`) → **nunca** va en la app: guárdalo en **Supabase → Edge Functions → Secrets** con el nombre `MP_ACCESS_TOKEN`.
3. Crea la función de cobro en **Supabase → Edge Functions → Deploy a new function → Via Editor**, con el nombre **`pagar`**, y pega el contenido de `supabase/functions/pagar/index.ts`. Con la CLI: `supabase functions deploy pagar`.
4. Vuelve a ejecutar `supabase/schema.sql` (agrega las columnas y funciones de pago; no borra datos).

**Datos de prueba de Mercado Pago:**

| Medio | Datos | Resultado |
|---|---|---|
| Yape | celular `111111111`, código `123456` | aprobado |
| Yape | celular `111111112`, código `123456` | rechazado (pide autorizar) |
| Tarjeta 3-D Secure | Mastercard `5483 9281 6457 4623`, CVV `123`, vence `11/30` | pide verificación → **Confirm** → aprobado |
| Tarjeta 3-D Secure | Mastercard `5361 9568 0611 7557`, CVV `123`, vence `11/30` | verificación fallida |

En el **modo demo**: Yape acepta cualquier celular y código (`000000` simula un código vencido); la tarjeta de prueba es `4009 1753 3280 6176` y el banco simulado te muestra el código de verificación en pantalla.

**Cobrar de verdad:** cambia a las credenciales de **producción** (`APP_USR-...`) después de activarlas en Mercado Pago. El dinero llega a la cuenta de Mercado Pago de MAMAYS; Mercado Pago cobra una comisión por venta y tú liquidas a cada mamita (o, más adelante, usas su modelo *Marketplace* para dividir el pago automáticamente). Si una mamita rechaza un pedido ya pagado, la devolución se hace desde Mercado Pago.

**Seguridad:** el monto lo toma el servidor desde la base de datos (no del celular); los datos de la tarjeta viajan en campos seguros directo a Mercado Pago (MAMAYS nunca los ve); y solo la función del servidor puede marcar un pedido como pagado.

---

## Alternativa A · GitHub compila el APK (sin instalar nada) ⭐

1. Crea un repositorio en **github.com** (puede ser privado).
2. **Add file → Upload files**: arrastra **todo el contenido** de esta carpeta, incluida `.github` (son menos de 100 archivos) → **Commit changes**.
   - En Windows, la carpeta `.github` se ve normal. En Mac, pulsa `Cmd + Shift + .` para ver los archivos ocultos.
3. Ve a la pestaña **Actions**: el flujo **“Compilar APK”** arranca solo y tarda unos 6 a 10 minutos.
4. Cuando aparezca ✅, ve a **Releases** (columna derecha del repositorio) → descarga **MAMAYS.apk** desde el celular.
5. Ábrelo en Android. Si te lo bloquea, permite **“Instalar apps desconocidas”** para tu navegador o tu gestor de archivos.

Cada vez que subas un cambio, GitHub genera un APK nuevo (versión `2.6.<número de compilación>`).

> **Firma fija de pruebas:** desde la 2.3 todos los APK se firman con la misma llave (`resources/signing/mamays-pruebas.keystore`), así que **cada versión nueva se instala encima de la anterior sin desinstalar**.
> Solo la primera vez que pases de la 2.2 a la 2.3 tienes que desinstalar la versión vieja.
> Esa llave es pública y solo sirve para pruebas. Para publicar en Play Store, crea tu propia llave privada y **no** la subas al repositorio.

## Alternativa B · Android Studio en tu PC

Requisitos: **Node.js 20 o superior**, **Android Studio** (incluye Java y el SDK de Android).

```bash
npm install
npm run android:prepare     # compila la web, crea android/, copia íconos y sincroniza
npm run android:open        # abre el proyecto en Android Studio
```

En Android Studio: **Build → Build App Bundle(s) / APK(s) → Build APK(s)**.
El APK queda en `android/app/build/outputs/apk/debug/app-debug.apk`. También puedes conectar tu celular por USB y pulsar ▶ Run.

Desde la terminal, sin abrir Android Studio: `cd android && ./gradlew assembleDebug` (en Windows: `gradlew.bat assembleDebug`).

## Alternativa C · App web instalable (PWA)

Se abre con un enlace y se instala desde Chrome, sin APK.

- **GitHub Pages:** en el mismo repositorio de la alternativa A, ve a **Settings → Pages → Source: GitHub Actions**. El flujo **“Publicar app web”** la publica en `https://TU-USUARIO.github.io/TU-REPO/`.
- **Netlify Drop:** ejecuta `npm install && npm run build` y arrastra la carpeta `dist` a **app.netlify.com/drop**. También puedes arrastrar la carpeta del zip `mamays-web` que viene ya compilada.

En el celular: abre el enlace en **Chrome → ⋮ → Instalar app** (o *Agregar a pantalla principal*). Funciona a pantalla completa y abre aunque no haya señal.
Para cambiar Supabase sin recompilar, edita `config.js` dentro de la carpeta publicada.

---

## Novedades 7.6 / 7.5

- **Página web horizontal (PC):** menú fijo a la izquierda, barra superior con el nombre de la sección y contenido a lo ancho (platitos en 3–4 columnas, listas en 2 columnas, detalle del platito con la foto fija). En el celular se ve igual que antes.
- **Contraseñas:** botón «Usar una contraseña sugerida» (ej. «Olla-Rica-4827») y criterios en vivo: 8 o más caracteres, una mayúscula, una minúscula y un número (registro de comensal, mamita y repartidor, y al recuperar la contraseña).
- **Guardar la contraseña en el navegador:** campos con `autocomplete="username"` / `current-password` / `new-password` y `navigator.credentials.store` al ingresar o crear la cuenta, para que Chrome / Google ofrezca «¿Guardar la contraseña?».
- **Registro de la mamita:** casilla obligatoria «Acepto el tratamiento de mis datos para usar MAMAYS».
- **Perfil de la mamita:** «Mi presentación» y «Agrega tu video» en una sola tarjeta.
- **Mapas en PC:** más altos (ruta en vivo, zonas, navegación del repartidor).

## Novedades 7.3

- **Pagos recibidos (repartidor):** en «Mi cuenta», cada constancia de pago del delivery que manda un comensal llega sola, **agrupada por fecha** (Hoy / 7 días / 30 días), con quién pagó, monto, código, hora y la captura. Función `repartidor_pagos(p_dias)`.
- **Ruta en vivo para el comensal:** al marcar «Recogí», al comensal se le abre sola la pantalla de su pedido con el mapa **EN VIVO**: por dónde ya pasó el repartidor (fucsia, con su GPS real guardado en `orders.recorrido`) y lo que le falta **por las calles** (azul). «Recorrido» y «Faltan» salen del GPS y de la ruta real.
- **Mapas más reales:** vista **Satélite** (foto + calles + nombres) por defecto en todos los mapas, con el botón «Calles / Satélite». El mapa de zonas tiene la etiqueta y el precio de cada tramo.
- **Waze y Google Maps automáticos:** en el APK se abre la app de Waze / Google Maps ya navegando; se recuerda la que eligió el repartidor y se abre sola al **tomar** (hacia la cocina) y al **recoger** (hacia el comensal).
- **Ubicación:** si MAMAYS no tiene permiso o el GPS está apagado, un botón lleva **directo a los ajustes del celular** (plugin `capacitor-native-settings`). Abierta como archivo (content://) se explica que hay que abrirla desde el enlace https o el APK.
- **Inicio más limpio:** se quitaron el anuncio «Menú del día · Hoy se come rico», el banner de ejemplo, los anuncios de «Feliz Navidad» y «Pide otra vez»; «Ver platitos» va antes del buscador.
- SQL: `supabase/mamays-v7.3.sql`.

## Novedades 7.2 · Resultados de la prueba real (Sprint 6)

- **Alerta de las 11:30 a. m.:** aparece **solo** entre las 11:30:00 y las 11:31:59 (hora de Perú), **solo** a mamitas y comensales (nunca a la administradora ni a los repartidores). La voz la lee sola y el celular vibra. A la mamita le pregunta: «🟢 Seguir recibiendo pedidos» / «🔴 Cerrar mis pedidos de hoy». Ya no hay botón para enviarla a otra hora.
- **La mamita cierra sus pedidos de hoy** desde su inicio (o desde la alerta). Sus platitos se ven «CERRADO HOY» y no entran pedidos; al día siguiente se abren solos.
- **Pedido sin actualizar por el repartidor:** «Ya me entregaron el pedido» (comensal) lo cierra como «Entregado»; la administradora también puede marcarlo desde el detalle del pedido. Si después el repartidor toca «Entregué», solo se guarda su ubicación.
- **Generar confianza:** video de presentación de la mamita (enlace de YouTube, TikTok o Facebook) y «💛 Testimonios» (calificaciones aprobadas de 4 o 5 ollitas) en su perfil.
- **Demo del repartidor:** en la demo, DeliBoy (994323818 / deliboy994) y Nodo (924666206 / nodo924) encuentran pedidos de ejemplo, pueden crear más y **simular el recorrido** en el mapa.
- Base de datos: `supabase/mamays-v7.2.sql`.

## Novedades 7.1 · Reclamos de comensales

- **Comensal → Mis pedidos:** debajo de cada pedido ✅ Entregado aparece «⚠️ Reportar un problema con mi pedido».
  Elige 🕐 Llegó tarde · 🥶 Llegó frío · 📦 Llegó incompleto · ❓ Otro problema, escribe un comentario corto (obligatorio solo en «Otro»), agrega una foto si quiere y toca **ENVIAR REPORTE** → «💛 ¡Recibimos tu reporte! Te responderemos hoy antes de las 6:00 p. m.». No se pide número de pedido, nombre, mamita ni fecha: salen del pedido. Un reporte por pedido; después ve su estado y la respuesta de MAMAYS.
- **Perfil → 🛟 Ayuda y soporte → 📄 Política de atención de reclamos** (bloques 1–6 y «💛 Nuestro compromiso»).
- **Administrador → Reclamos** («Reclamos de comensales»): indicadores Pendientes / Respondidos / Cerrados / Total, flujo visual, filtros por estado y problema, búsqueda, tabla en computadora/tablet y tarjetas en celular. En el detalle: «Atención del reclamo» con la respuesta al cliente, la solución ofrecida (Disculpa y revisión · Beneficio para próximo pedido · Devolución parcial · Devolución total · Otra) y la fecha y hora de respuesta registrada sola. «✅ Marcar como cerrado» solo después de responder. Al admin le llega «⚠️ Nuevo reclamo» y al comensal la respuesta y el cierre.
- Base de datos: tabla `reclamos` y funciones `comensal_reportar_problema`, `admin_reclamos`, `admin_responder_reclamo`, `admin_cerrar_reclamo` (en `supabase/mamays-v7.1.sql`).

## Novedades 7.1 · Pago del delivery al repartidor, GPS en vivo y entrega confirmada por los tres

> Base de datos: ejecuta `supabase/mamays-v7.1.sql` en el SQL Editor (o pide «aplica la 7.1»).

- **Constancia del delivery directo al repartidor:** en su pedido, el comensal ve el número del aliado, le paga el delivery por Yape/Plin y adjunta **captura + código** → al repartidor le llega **«💸 ¡Te llegó el pago del delivery!»** y en «En ruta» ve **«Te pagaron el delivery»** con el código y **«Ver constancia»**. Si pagó antes de que alguien tome el pedido, el aviso le llega al tomarlo («💸 Delivery ya pagado» en la tarjeta).
- **GPS en vivo:** el repartidor toca **«Activar mi GPS»** (queda recordado). Desde que toma el pedido manda su ubicación (cada 10 s o al moverse 25 m): la **mamá** ve a cuánto está de su cocina y, en camino, **mamá y comensal** ven **«A 950 m · llega en ~5 min · 📡 GPS en vivo»** con el mapa (recorrido y faltante reales).
- **Llegada con vibración:** a ~**100 m** del destino el GPS marca la llegada solo (o el repartidor toca **«Llegué»**) → **«📍 ¡Tu pedido llegó!»** al comensal y **«📍 El repartidor llegó»** a la mamá, con **vibración fuerte**.
- **Entrega confirmada por los tres:** el comensal toca **«🙋 Ya me entregaron el pedido»** (avisa a la mamá y al repartidor); el repartidor toca **«Entregué»** (avisa a los dos); la mamá, al recibir ese aviso, toca **«✅ Pedido entregado»** (avisa al comensal). El pedido queda en «Activos» de la mamá hasta que confirme.
- **Historial:** el comensal ve en su pedido **Llegó · Entregado por el repartidor · Confirmado por la mamita · Recibido por ti** (con horas) y en «Mis pedidos» **«🛵 Entregado por … · confirmado por la mamita ✓ 3/3»**. El historial del repartidor muestra pago y confirmaciones.
- **Mapas:** se quitó CARTO (ahora pide clave y mostraba «API KEY REQUIRED»); se usa el mapa de calles de Esri con respaldo de OpenStreetMap.
- **Navegación real del repartidor** (pantalla «En ruta»): mapa con su ícono 🛵 que **se mueve con el GPS del celular** (y su rastro), la **ruta por las calles** con **OSRM + OpenStreetMap** desde donde está hasta la cocina (antes de «Recogí») o hasta el comensal, con **distancia y tiempo**; se recalcula si se sale de la ruta. Botón **«Centrar en mí»**. Botones **«Google Maps»** y **«Waze»** con las coordenadas exactas del destino (navegación por voz).
- **Foto de evidencia de la entrega:** en «En ruta» el repartidor toca **«Tomar foto»** (abre la cámara). La foto le llega al **comensal**, a la **mamita** y al **administrador** con **día y hora** («📸 Foto de entrega · … el 05/12/2026 a las 12:55 p. m.»). El comensal y la mamita la ven en su pedido; el administrador tiene el **«📸 Registro de fotos de entrega»** en «Repartidores» (pedido, repartidor, fecha, hora, dirección y confirmaciones).

### ¿Dónde va la API Key de los mapas?

**No necesitas ninguna.** La ruta por calles usa **OSRM con OpenStreetMap**, que es gratuito y sin clave; Google Maps y Waze se abren con un enlace (tampoco piden clave).
- Si algún día montas tu **propio servidor OSRM**, pega su dirección en **`public/config.js`, en la línea `rutasUrl: '',`** (por ejemplo `rutasUrl: 'https://osrm.midominio.pe/route/v1/driving',`).
- No usamos la Directions API de Google: no se puede llamar directo desde la app (Google la bloquea para apps web) y sus condiciones no permiten dibujar sus rutas en otro mapa.

### Permisos de ubicación y cámara

- **Android:** `npm run android:prepare` agrega solo al `AndroidManifest.xml` los permisos `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` y `CAMERA` (lo mismo hace GitHub al compilar el APK). La primera vez, el celular pregunta «¿Permitir que MAMAYS acceda a la ubicación?» → **Mientras se usa la app**.
- **iPhone (iOS, en una Mac con Xcode):** `npm run ios:prepare` crea la carpeta `ios/` y agrega a `ios/App/App/Info.plist` los textos `NSLocationWhenInUseUsageDescription`, `NSCameraUsageDescription` y `NSPhotoLibraryUsageDescription`. Luego `npx cap open ios` → elige tu equipo en *Signing* → *Run*.
- El GPS funciona **con la app abierta** (no en segundo plano): el repartidor debe dejar MAMAYS abierta mientras reparte (puede usar Google Maps/Waze en pantalla dividida).

## Novedades 7.0 · Pedidos todo el día, pago único a MAMAYS, delivery con aliados y Navidad

- **Pedidos abiertos todo el día.** Ya no hay cierre a las 10:00.
- **Alerta de las 11:30 a. m.** Mamitas, comensales y administración ven en la app el aviso «¡Revisa tus pedidos!». Al aparecer, **el celular vibra** y **una voz lee el aviso** (con un botón «Escuchar el aviso» para repetirlo). En la APK también llega como notificación del celular con vibración, aunque la app esté cerrada; al tocarla se abre la app en tus pedidos y la voz lee el aviso.
- **Un solo número de pago:** +51 982 377 173 (Zorayda Paola Flores), con su QR. Es una cuenta Plin, y **también se puede pagar desde Yape** (Yape permite enviar a números Plin) o desde la app del banco. El comensal adjunta la **captura** y escribe el **código de operación**. Las mamitas ya no registran números de pago.
- **El camino del dinero:** el comensal paga los platitos por Yape o Plin a la cuenta MAMAYS → MAMAYS **retiene el 15 %** → la **mamá recibe el 85 %** del precio. El admin puede ajustar el porcentaje (2 % a 30 %).
- **Delivery pagado aparte, directo al aliado:** el carrito y la pantalla de pago muestran «Paga S/ X directo a Nodo Delivery / DeliBoy» con su número (copiar / llamar). Ese monto no entra al pago a MAMAYS, ni al 15 %, ni al abono a la mamá. El cupón «Delivery gratis» ahora se devuelve como descuento en los platitos.
- **Stock por plato.** La mamita elige cuántos platos ofrece (atajos 5/10/15/20/30).
- **Delivery con aliados:** Nodo Delivery (+51 924 666 206, desde las 9:00) y DeliBoy (+51 994 323 818, 24 h). Mapa con zonas, zona detectada automáticamente (el comensal puede cambiarla) y tarifa según el tramo. Trabajan con todas las mamitas.
- **Platos en 3D más nítidos:** texturas de hasta 2048 px con enfoque, iluminación de estudio y sombras más finas.
- **Temática navideña en toda la app:** nieve, guirnalda de luces con botitas, bastones y dulces, chullo navideño en tu foto, gorro de Papá Noel en el logo, adornos colgantes en cada cabecera, barra inferior de caramelo, Papá Noel que se asoma a saludar, portada navideña. Se activa sola del 1 de diciembre al 6 de enero. La nieve se puede quitar.
- **«Mis platitos publicados» en el perfil de la mamita:** al tocarlo se despliegan ahí mismo todos sus platitos (foto, precio, estado y stock); cada uno abre su edición.
- **Rol REPARTIDOR ALIADO** (nuevo): entra **solo con el número de su servicio**, uno por servicio: Nodo Delivery **924 666 206** y DeliBoy **994 323 818** (cualquier otro número es rechazado, también en la base de datos). Cada uno tiene su propia contraseña; en la demo: DeliBoy `deliboy994` y Nodo `nodo924`. Al ingresar **elige su servicio** (Nodo o DeliBoy; solo puede elegir el que corresponde a su número) y luego ve **6 tarjetas tipo TikTok con todo lo que tiene que hacer**, terminando en «✨ Comenzar». Menú de 4 pestañas: **Pedidos** (listos para recoger y en preparación, con zona, hora límite 12:30–1:30, tramo, tarifa y ruta previa; «Tomar pedido» sin duplicados), **En ruta** (mapa, «Abrir en Maps», **Recogí** y **Entregué** con hora y ubicación, «Reportar problema»), **Historial** (a tiempo o no) y **Mi cuenta** (tarifas y puntualidad). Comensal, mamá y repartidor ven el MISMO estado del pedido; en camino, el mapa muestra lo recorrido y lo que falta.
- **Comer en casa de la mamá**: «Listo, te esperamos» con botón **Cómo llegar**; la mamá marca «Entregado (ya le serví)»; sin repartidor ni tarifa. Cada pedido guarda `tipo_entrega` (delivery / casa / recojo).
- **Aviso de las 11:30 con voz y vibración automáticas** también para el comensal.
- **Registro de la mamita en UNA pantalla, sin revisión ni espera:** 1) *Tus datos importantes* (celular = su acceso, contraseña, correo opcional para recuperar), 2) *Tu foto y tu nombre* (foto opcional, fecha de nacimiento: 18 años o más), 3) *Tu presentación* (zona general, referencia, dirección privada solo para el repartidor/«Cómo llegar»), 4) *Tu cocina* (fotos opcionales y si se muestran). Sin datos de pago. Botón «❤️ Crear mi cuenta» → la cuenta queda **activa de una vez** (el supervisor recibe «👩‍🍳 Nueva mamita en MAMAYS» y puede suspenderla si hace falta).
- **Video de bienvenida automático:** empieza solo y pasa solo por sus 6 pasos (marcándolos ✓). Al terminar, si no se acuerda de algo, toca ese paso y se repite solo ese. Luego las **tarjetas en carrusel vertical como TikTok** (con puntitos) y, al final, «🍲 Ir a mi cocina», que la lleva directo a su cocina con su menú (Inicio, Pedidos, Ventas, Mi perfil). *Nota:* algunos celulares no dejan que un video empiece con sonido sin un toque; en ese caso empieza en silencio y aparece «🔊 Toca para escuchar».
- **Ollita IA para las mamitas:** botón siempre visible con una ollita animada (mueve los ojitos, parpadea y habla). Responde con IA si se configura `ANTHROPIC_API_KEY` en Supabase (función `ollita-ia`). Sin clave, usa respuestas guardadas.
- **Base de datos:** `supabase/mamays-v7.0.sql` (la regla nueva se controla con `app_config.reglas_v7`).

## Novedades 6.3 · Ventas más simples y perfil sin «Historial»

- **Mis ventas (mamita):**
  - Debajo de «Lo que vas ganando» están los botones Hoy, 7 días y 30 días, dentro de la cabecera.
  - Luego vienen el gráfico «Últimos 7 días» y «Tus platos más vendidos».
  - Se quitaron los cuadros «Ventas de hoy / MAMAYS / Para ti» y el detalle «lo que te queda».
- **Perfil del comensal:** se quitaron la pestaña «Historial» y el cuadro «Historial de compras» de «Sobre mí». Quedan «Sobre mí» y «Mis datos». El historial completo sigue en «Mis pedidos».

---

## Novedades 6.2 · Video de bienvenida real (sin dibujos ni voz artificial)

- **Video animado eliminado:** se quitaron la señora dibujada, las escenas animadas y la voz de computadora.
- **Ahora se usa el video real de MAMAYS, con su audio original.** La app elige cómo mostrarlo, en este orden:
  1. **Video dentro de la app.** Si existe `src/assets/video/bienvenida.mp4`, se reproduce ahí mismo, paso a paso (se detiene en cada uno de los 6 pasos con su cartilla). Funciona sin internet, en el APK, en la web y en el `.html` abierto desde WhatsApp. En el `.html`, el video queda incrustado.
  2. **YouTube.** Si no hay mp4 y la app está en la web o en el APK (https), usa el reproductor de YouTube, también paso a paso.
  3. **Portada.** Si YouTube no deja reproducir (archivo `.html` abierto en el celular → «Error 153», o sin internet), muestra la portada del video con «Ver el video en YouTube», que se abre en la app de YouTube con su audio. Después aparece «✨ Comenzar».
- Si YouTube no responde en 12 s, la app pasa sola a la portada.
- **El video real ya va dentro de la app:** `src/assets/video/bienvenida.mp4`, de 1:45 y 4,2 MB (640×360). Se quitaron los segundos finales de CapCut. La portada (`portada.jpg`) es la foto de las mamitas.
- Las 6 cartillas siguen las partes del video:

  | Paso | Cartilla | Empieza |
  |---|---|---|
  | 1 | ¡Hola, querida! | 0:00 |
  | 2 | Lo que ganas | 0:20 |
  | 3 | No estás sola | 0:36 |
  | 4 | Tus comensales | 0:48 |
  | 5 | Tus compromisos | 1:14 |
  | 6 | Todo en tu guía | 1:29 |
  | — | Despedida «Bienvenida a casa» | 1:37 |

  Los tiempos están en `VIDEO_BIENVENIDA_PASOS` (`src/lib/constants.ts`). Si cambias el video, actualiza esos 7 números.

---

## Novedades 6.1 · Mapa, horario de entrega y video de YouTube

- **Mapa sin «403 Access blocked»:** los mapas usan los mosaicos de CARTO (datos de OpenStreetMap). Si un proveedor no responde, el mapa cambia solo a Esri y luego a OpenStreetMap. Antes salía bloqueado al abrir la app como archivo `.html` o desde algunas WebView, porque OpenStreetMap exige la cabecera Referer.
- **Horario de entrega:** la mamita ya no pone el horario de pedidos, que lo fija MAMAYS. En cada platito elige su **horario de entrega**. Ese horario se ve en:
  - el detalle del plato: «Horario de entrega: 11:30 a. m. – 3:00 p. m.», sin el antiguo «Puedes pedir, pero confirma con la mamita»;
  - la tarjeta del plato;
  - su perfil: «horario de entrega».
- **Aviso «ya salió»:** dice «Llega dentro de su horario de entrega (…)» con el horario de la mamita, en vez del fijo de 12:30 a 1:30 p. m. Requiere `supabase/mamays-v6.1.sql`.
- **Video de bienvenida desde YouTube, paso a paso:**
  - Se reproduce el video `m7S5BgL7g-w` con el reproductor de YouTube.
  - Se detiene al terminar cada uno de los 6 pasos y muestra su cartilla, con «Siguiente paso ▶» y «Otra vez».
  - Las 6 cartillas se marcan ✓ y se pueden tocar para volver a un paso.
  - Para fijar el segundo exacto de cada paso, edita `VIDEO_BIENVENIDA_PASOS` en `src/lib/constants.ts`.
  - Sin internet, o si la app se abre como archivo, se muestra el video animado de la app con un enlace a YouTube.
- **Sin rango de edad:** el comensal ya no elige rango de edad (ni en el registro, ni en «Mis datos», ni en el aviso del inicio). La columna se queda en la base, sin uso.

---

## Novedades 6.0 · Supervisor MAMAYS y alta de mamitas con revisión

### Alta de la mamita: cuenta → video → perfil → revisión → aprobación
1. **Crea su cuenta** (nombre, celular, contraseña).
2. **Video de bienvenida** dentro de la app (44 s, sin internet). Tiene 6 pasos: tú cocinas, lo publicas, recibes
   pedidos, MAMAYS ayuda con la entrega, recibes tu parte y haces crecer tu cocina. Lleva música cálida generada en el
   celular y una voz opcional que lee cada escena. Al terminar aparece **«✨ Comenzar»**.
3. **«Cuéntanos un poquito de ti, mamita ❤️»**: foto, nombre, fecha de nacimiento (mayor de edad), zona,
   presentación, Yape/Plin y su cocina.
4. **🟡 En revisión**: se revisa **una sola vez**. El supervisor puede aprobar, pedir correcciones (con motivo) o
   suspender.
5. **🎉 «¡Ya eres parte de MAMAYS!»** → «Publica tu primer platito 🍲».

Hasta ser aprobada, la mamita no aparece en el catálogo, no publica platitos y no recibe pedidos. El servidor hace
cumplir esto aunque alguien salte la app. **Las mamitas que ya existían quedan activas.**

### Panel del supervisor (`/admin`)
En el celular tiene barra inferior (Inicio · Mamitas · Pedidos · Pagos · Reportes · Más). En PC tiene barra lateral.

| Sección | Qué hace |
|---|---|
| Inicio | Mamitas activas, pedidos y ventas de hoy, deliverys activos, comisión, pendientes, gráficos y «🔔 Requiere tu atención» |
| Mamitas | Filtros, tarjetas, revisar registro, aprobar / pedir correcciones / suspender, menú, pedidos y desempeño |
| Platitos | Buscar, destacar ⭐ (aparecen en «Destacados» del inicio), ocultar con motivo, eliminar si no tiene pedidos |
| Pedidos | Todos los pedidos con estado, detalle completo, historial e incidencias |
| Delivery | Activos, retrasados, mapa general, zonas de cobertura y tarifas por km |
| Pagos | Resumen financiero y el reparto de cada venta (platito, comisión, mamita, delivery, total) |
| Clientes | Buscar, ficha (pedidos, gastado, favoritos, monedas), suspender / reactivar |
| Monedas | Regla «S/ 1 = N monedas», bono de primera compra, crear/editar/activar recompensas |
| Reseñas | Reportadas, negativas y ocultas; ocultar o dejar. Nunca se borran solas |
| Banners | Banners del inicio con vista previa, imagen y destino |
| Avisos | Notificaciones masivas a clientes, mamitas o todos (con plantillas) |
| Reportes | Ventas por semana, mamitas y platitos mejor valorados, zonas, y el análisis completo de antes |
| Configuración | Comisión, tarifas, horario de pedidos, contacto, métodos de pago, zonas, categorías e ingredientes |
| Historial | Quién hizo cada cambio y cuándo (no se puede borrar) |

Los cambios de dinero o datos sensibles (comisión, tarifas, monedas, premios, suspensiones, avisos masivos,
eliminar) piden **confirmación** y quedan en el **historial**. El panel de análisis anterior sigue en `/admin/ventas`.

**Base de datos:** ejecuta `supabase/mamays-v6.0.sql` en Supabase → SQL Editor, o el `schema.sql` completo.

## Novedades 5.1 · La cocina de la mamita, más clara

- **Pedidos:** cada tarjeta muestra quién pide y qué platitos; la dirección, quién recibe, el pago y los montos
  (**Precio · Delivery · Total**) van dentro del botón **«Detallitos del pedido»**. Debajo: Rechazar / Aceptar.
- **Mis ventas:** Hoy / 7 días / 30 días son botones (el elegido en fucsia con letra blanca) y cambian el resumen
  «lo que te queda». **Gráfico de barras verticales** de los platos más vendidos, con su foto. Se quitó la lista
  de pedidos entregados.
- **Mi desempeño** en 4 botones: **Mi calificación** (barras por cada ollita), **Mis mejores platitos** (barras con
  foto y tenedores), **Mis caseritos** (podio de los 3 que más compran) y **Lo que opinan de mí** (sazón y platitos).
- **Ingredientes propios:** si no está en la galería, la mamita lo escribe («kion, sillao») y MAMAYS le pone su
  ícono (o uno con su inicial). El comensal lo ve igual que los demás. Si el ingrediente trae un alérgeno
  (sillao → Soya, camarón → Mariscos…), se marca solo y la mamita puede corregirlo.
- **Formulario del plato:** botones de entrega en fucsia con ícono blanco; «recojo» ahora se llama
  **«Comer en casa de mamita»** (funciona igual). Los extras llevan su ícono.

## Novedades 5.0 · Fucsia, eventos y delivery automático por distancia

- **Nuevo color MAMAYS fucsia `#D80062`** en toda la app, el logo, los íconos y la pantalla de inicio.
- **Detalle del plato:** alérgenos en círculos bajo la foto (con aviso si choca con tus alergias), y tres cajitas
  «Lo que lleva · Lo que te aporta · Lo que dicen» (ingredientes, nutrición y comentarios). Extras con ícono que se
  sombrean al elegirlos. Ollitas (mamita) y tenedores (plato) más realistas.
- **Carrito:** cada plato en su tarjeta fucsia con «Lo que lleva»; el **delivery se calcula solo por distancia**
  (ruta por calles) y el total se actualiza al escribir la dirección. Un solo pago por todo.
- **Comensal:** rango de edad al registrarse (se ve en su cuenta), cancelar un pedido mientras no se cocine
  (incluso ya aceptado) y quitar pedidos terminados del historial.
- **«Comer en casa de mamita»** (antes «comer en el hogar»). La mamita publica su platito sobre una **mesita de madera**.
- **Eventos** (cumpleaños, reuniones, graduaciones…) en 3 pasos: tipo y personas → eliges a tu mamita y los platitos
  (mínimo uno por invitado) → fecha, lugar y servicio. La mamita acepta y recién ahí pagas el total con Yape/Plin.
- **Admin:** tabla de tarifas de delivery por km (Resumen → «Delivery por distancia»).

### ¿Cómo se calcula el delivery?
La función `delivery` (Supabase → Edge Functions) mide la ruta entre la **zona pública** de la mamita (nunca su casa)
y la dirección del comensal: GPS si lo compartió, o la dirección escrita convertida a coordenadas.

- **Gratis por defecto:** OpenStreetMap (Nominatim para direcciones + OSRM para rutas).
- **Opcional, más preciso:** Google Maps. Crea una clave con *Geocoding API* y *Distance Matrix API* y guárdala en
  Supabase → Edge Functions → Secrets como `GOOGLE_MAPS_API_KEY`. No va en la app.
- Si ningún servicio responde, se usa la distancia en línea recta × 1,35. Más allá del último tramo: «fuera de zona».
- El precio queda guardado en una cotización de 30 minutos, y el servidor cobra exactamente ese monto.

**Sobre el «split» del pago:** el comensal paga **una sola vez** (platos + delivery). Hoy ese pago llega a la mamita
(Yape/Plin o Mercado Pago) y MAMAYS cobra su comisión por plato como siempre. Para repartir el dinero **automáticamente**
entre mamita, repartidor y MAMAYS en el mismo cobro hace falta **Mercado Pago Marketplace** (split payments), que pide
una cuenta de vendedor verificada para cada mamita.

## Novedades 4.2 · Código de recuperación por SMS al celular de la mamita

- En «¿Olvidaste tu contraseña?» la mamita escribe su **celular** y le llega un **código por SMS**; con él **elige ella misma** su nueva contraseña (el administrador nunca la conoce).
- Supabase envía el SMS con el proveedor que configures en **Authentication → Sign In / Providers → Phone** (por ejemplo Twilio).
- El celular de cada mamita se copia a su cuenta de Auth (`auth.users.phone`) con el trigger `trg_celular_auth` (sección v4.2 de `schema.sql`).
- Si todavía no hay proveedor de SMS, la app usa lo anterior: código a su correo (si se registró con correo) o ayuda por WhatsApp.
- **Registro de mamita con Gmail opcional** («Tu Gmail (para recuperar tu contraseña)»): igual entra con su celular, y el código de recuperación le llega gratis a su Gmail.
- Índice `mamita_celular_unico`: una sola cuenta de mamita por celular.

## Novedades 4.1 · Todas las mamás entran con su celular

Las mamás que se registraron **con su correo** (antes de que existiera el ingreso por celular) ahora también entran escribiendo **su celular** y su contraseña, y siguen **recuperando su contraseña con el código que llega a su correo**.

- Nueva Edge Function **`mamita-celular`** (`supabase/functions/mamita-celular`): busca la cuenta por el celular en el servidor y nunca muestra el correo completo (solo una pista: `c••••@gmail.com`).
- Nueva función SQL `mamita_por_celular` (solo la puede usar el servidor, `service_role`).
- Mamás con cuenta solo de celular: siguen recibiendo ayuda por WhatsApp («Ayudar a entrar» en el panel del administrador).

## Novedades 4.0 · MAMAYS rediseñada: «El toque de casa fuera de casa»

**Mismo coral, nueva cara.** Toda la app usa fondo coral arriba + tarjetas blancas, botones grandes en 3 niveles (coral, coral claro y blanco con borde coral) y chips en vez de listas.

**Comensal**
- Inicio: saludo cálido, buscador «Busca tu platillo favorito...», banner con foto de comida casera y vapor, categorías, filtros como chips (Zona ▾, Mamita ▾, Valoración ▾, Cerca de mí, Mis favoritos) y **«Pide otra vez»**.
- Platito: foto grande sobre fondo coral, «Preparado por Mamita …», **ingredientes con íconos** (🍚 🥔 🍗 🥕…), **«Lo que aporta este platito»** (💪 24 g · 🌿 6 g…) y la guía «Conoce lo que lleva tu platito».
- **Hablar con la mamita**: chat con burbujas, en tiempo real, también desde la **ollita asistente** (esquina inferior derecha) antes de pagar.
- «Mis favoritos ❤️» (platitos y mamitas), perfil con tarjetas, dirección como tarjeta, alergias en coral claro con check, «Tus monedas» con progreso por recompensa, seguimiento **Confirmado → En cocina → En camino → Entregado** y pantalla «¡Pedido realizado!».
- Las mamitas se valoran siempre con **ollitas** 🫕 (tenedores solo para platos y comensales).

**Mamita**
- Inicio: «Hola, mamita … ❤️», tarjeta **«Tu cocina hoy»**, banner para publicar y 6 botones grandes (publicar, pedidos, ventas, desempeño, monedas, perfil). Barra: Inicio · Pedidos · Ventas · Mi perfil.
- **«Publica tu platito»** por pasos: foto, nombre y precio (ves al instante «MAMAYS S/ 3 · para ti S/ 12»), **¿Qué lleva tu platito?** con íconos, información nutricional, disponibilidad.
- **Mis ventas transparente**: Ventas · MAMAYS · Para ti, y en cada pedido «Venta / Comisión / Tu ingreso».
- Perfil por pestañas: Mi perfil · Desempeño (ollitas y «Lo que dicen de ti») · Mi casa (normas).
- **Cumpleaños**: al registrarse se pide la fecha («Queremos celebrar contigo ❤️»); en su día recibe saludo y **20 monedas** (una vez al año).

**Base de datos (Supabase, ya aplicada):** `dishes.ingredient_icons`, `dishes.nutrition`, `profiles.birth_date`, tabla `mensajes` (RLS: solo el comensal y la mamita de esa charla), funciones `mis_conversaciones`, `marcar_leidos`, `regalo_cumpleanos`.

**Pagos:** el comensal paga **una sola vez** el total. Con Yape/Plin/efectivo le paga directo a la mamita y la comisión fija (S/ 3 por plato) queda registrada para MAMAYS; nunca se le pide al comensal hacer dos transferencias. Para que el dinero se reparta solo (split automático) hace falta el modo *marketplace* de Mercado Pago, que requiere que cada mamita conecte su cuenta.

## Novedades 3.5 · diseño nuevo, pestaña «Mejores» y olla real

- **Inicio del comensal rediseñado** (mismos colores): cabecera coral con tu zona, saludo y buscador; banner «Menú del día»; categorías en burbujas con íconos del mismo estilo; tarjetas de plato con foto grande, insignias (Quedan N, Delivery gratis, Tu alergia…) y un solo tenedor con la nota.
- **Pestaña «Mejores»** en la barra de abajo: podio de las 3 mamitas con más ollitas y lista de platitos mejor calificados. Ya no se repite en «Mi perfil».
- **Portada con olla de barro real** (foto) con caldo que hierve, burbujas y vapor animados.
- **Recuperar contraseña:** si escribes la misma contraseña que ya tenías, Supabase responde «same_password»; ahora la app lo acepta y te deja entrar. Si pides el código dos veces seguidas, verás «espera N segundos» (Supabase permite 1 cada 60 s). Si en Supabase activaste «Requisitos de contraseña», la nueva debe tener minúscula, mayúscula y número.

## Novedades 3.4 · todo queda registrado (también la cuenta)

- **SMTP propio configurado** (Gmail del equipo): el código para recuperar la contraseña llega a cualquier correo. `config.js → recuperarPorCorreo: true`.
- **Nuevas interacciones guardadas** en `public.interactions` (Supabase → Table Editor): `inicio_sesion`, `recuperacion_pedida`, `clave_cambiada` (con `detalle.por` = `la_misma_persona` o `administrador`), `correo_confirmado` y `clave_restablecida` (la hace el admin). Nunca se guarda la contraseña ni el código.

## Novedades 3.3 · el admin ayuda a entrar

- **Panel del administrador → «Ayudar a entrar (olvidó su contraseña)»:** escribe el celular de la mamá (o el correo del comensal) y una contraseña nueva; la cuenta queda lista y confirmada. No depende del correo.
- **Ojo con el plan gratis de Supabase:** solo envía unos **2 correos por hora** (confirmaciones y recuperaciones). Por eso hay que **apagar «Confirm email»** y usar la ayuda del admin para las contraseñas olvidadas. Para enviar más correos: Authentication → Emails → SMTP Settings con un Gmail y su «contraseña de aplicación».
- **WhatsApp de MAMAYS:** es el número que el admin escribe en «Contacto para las mamás». La app no envía mensajes ni códigos por WhatsApp: la mamá escribe a ese número y una persona del equipo le pone una contraseña nueva desde el panel.

## Recuperar contraseña (v3.2.1)

La app ahora usa un **código de 6 números** que llega al correo: la persona lo escribe en «¿Olvidaste tu contraseña?» junto con su nueva contraseña. Funciona en el APK, en la web y en el archivo HTML.

**Una sola vez, en Supabase:** Authentication → Emails → Templates → **Reset password** → reemplaza el contenido por:

```html
<h2>MAMAYS · Recupera tu contraseña</h2>
<p>Tu código es:</p>
<p style="font-size:30px;font-weight:bold;letter-spacing:6px">{{ .Token }}</p>
<p>Escríbelo en la app, en «¿Olvidaste tu contraseña?». Vence en 1 hora.</p>
<p>Si no pediste cambiar tu contraseña, ignora este correo.</p>
```

El enlace del correo (en vez del código) solo funciona si en Supabase → Authentication → URL Configuration la **Site URL** es tu web publicada (ej. `https://mamays-puno.netlify.app`) y la misma dirección está en `public/config.js → webUrl`.

## Novedades 3.2 · la mamá se registra con su celular

- **Mamás:** se registran e ingresan con **celular + contraseña** (sin correo). Por dentro, Supabase usa un correo interno `mamays2005+cel<celular>@gmail.com` (se cambia en `public/config.js → correoMamas`); esas cuentas quedan confirmadas al instante.
- **Comensales y administrador:** siguen con **correo + contraseña**.
- **Administrador:** nadie puede registrarse como admin desde la app. Se crea una cuenta normal (de comensal) con el correo del admin y luego, en Supabase → SQL Editor: `update public.profiles set role = 'admin' where email = 'correo@del-admin';`
- **¿Olvidó su contraseña una mamá?** Al escribir su celular en «¿Olvidaste tu contraseña?», la app le indica escribir al WhatsApp del equipo. El equipo le pone una nueva en SQL Editor: `update auth.users set encrypted_password = crypt('NuevaClave123', gen_salt('bf')) where email = 'mamays2005+cel951234567@gmail.com';`

## Novedades 3.1 · logo oficial y olla de barro hirviendo

- **Logo oficial actualizado** (plato con cubiertos + "Mamays" + "El toque de casa fuera de casa"), vectorizado desde la imagen del logo: se ve nítido en la cabecera, la portada, el ícono del APK, el splash de Android y el ícono de la app web.
- **Nueva olla de la portada:** olla de barro con su tapa al costado y un guiso de pollo, papa, zanahoria, arvejas y culantro que **hierve** (burbujas que revientan, vapor que sube y el guiso que se mueve), servida sobre un aguayo con arroz, salsa criolla y limón.

> ⚠️ **Para que lo que haces en un celular se vea en otro celular o en la PC**, la app debe estar conectada a Supabase (Paso 0). Con `config.js` vacío la app está en **modo demo** y cada equipo guarda sus datos por separado (lo avisa la franja *“MODO DEMO · los datos se guardan solo en este dispositivo”*).

## Novedades 3.0 · bienvenida de la mamá, Plin y comisión fija

| Qué | Cómo funciona |
|---|---|
| **Bienvenida (solo mamás)** | Al terminar de registrarse, la mamá ve el **video de bienvenida** (se reproduce solo; si el celular bloquea el autoplay, empieza al tocar ▶). El botón **«Continuar»** aparece cuando el video termina (si YouTube no carga, queda siempre visible con un enlace al video). |
| **Guía en 9 tarjetas** | Carrusel deslizable (como TikTok/Instagram), una idea por tarjeta, letra grande, gráficos animados y puntitos de avance. **«Empezar»** guarda `bienvenida_vista = verdadero` y la lleva al inicio. |
| **Siguientes sesiones** | Si `bienvenida_vista` es verdadero ya no aparece, en ningún celular ni computadora (el dato vive en su cuenta de Supabase). |
| **Volver a verla** | Opción fija **«Bienvenida y tu guía»** en su perfil (junto a su foto) y en el inicio: abre el video y luego las tarjetas. Los comensales nunca la ven. |
| **Contacto editable** | WhatsApp, horario de atención y nombre de contacto los llena el administrador en su panel. Mientras un dato esté vacío, esa línea no se muestra. |
| **Comisión fija** | MAMAYS cobra **S/ 3 por plato** (el comensal paga S/ 15 y la mamá recibe S/ 12). El administrador puede cambiar el monto; cada pedido conserva la comisión de su fecha. |
| **Plin** | Nueva forma de pago «Plin a la mamita»: el comensal plinea al número de la mamá, sube la captura y ella verifica antes de aceptar. La mamá registra su Plin en su perfil. |

**Campos nuevos en la base de datos**

| Tabla | Campo | Tipo | Para qué |
|---|---|---|---|
| `profiles` | `bienvenida_vista` | `boolean` (por defecto `false`) | La mamá ya vio la bienvenida |
| `profiles` | `plin_name` | `text` | Titular de Plin |
| `profiles` | `plin_phone` | `text` | Número de Plin |
| `app_config` | `comision_plato` | `numeric(6,2)` (por defecto `3`) | Comisión fija por plato |
| `app_config` | `contacto_whatsapp` | `text` | WhatsApp de MAMAYS |
| `app_config` | `contacto_horario` | `text` | Días y horas de atención |
| `app_config` | `contacto_nombre` | `text` | Persona del equipo |
| `orders` | `payment_method` | admite `plin_manual` | Pago con Plin y constancia |

Se cargan solos al volver a ejecutar `supabase/schema.sql` en el SQL Editor (no borra datos).

## Novedades 2.9 · seguimiento del delivery y avisos en pantalla

| Pedido | Cómo quedó |
|---|---|
| **Delivery con repartidor** | Al elegir *Delivery* aparece una escena animada del **repartidor en moto** (ruedas que giran, pista y nubes en movimiento) con **a qué distancia** viaja el almuerzo y cuánto tarda en moto. |
| **¿Dónde está mi pedido?** | En el seguimiento hay un **mapa** con la cocina (ollita), tu casa y una **moto que avanza por la ruta** desde que el pedido sale; muestra **cuántos km le faltan**, en cuántos minutos llega y el % del camino. La posición es estimada con la ruta y la hora de salida. |
| **Seguimiento con íconos animados** | Cada etapa tiene su dibujo a todo color y en movimiento: comanda con lápiz (enviado), sello verde con chispitas (aceptado), **ollita cocinándose** con fuego y burbujas (en preparación), plato con campana que se levanta (listo), moto con ruedas girando (en camino), casita con pin que rebota (llegó) y bolsa con corazón y confeti (entregado). Las etapas que faltan se ven apagadas y la actual late. |
| **El delivery pasa por “listo”** | Ahora es: aceptado → en preparación → **listo** → salió → **llegó** → entregado. |
| **Avisos en la pantalla del celular** | Cuando el pedido está **en preparación**, **listo**, **sale**, **llega** y se **entrega**, al comensal le aparece el aviso en la pantalla: en el APK como **notificación del sistema** y dentro de la app bajando desde arriba con su ícono animado (tocarlo abre el pedido). |
| **Aviso de salida al instante** | Al marcar el pedido como **salido** en el perfil de la mamita, el comensal recibe **inmediatamente** el aviso de salida (medido: ~0,3 s), sin recargar. Con Supabase usa **Realtime** (`schema.sql` agrega `notifications` y `orders` a la publicación `supabase_realtime`); en la demo, cada pestaña tiene su propia sesión y se avisan entre sí al momento. |
| **Registro en «Mis pedidos»** | Al abrir un pedido (en curso o finalizado) aparece **“Registro de salida y llegada”**, con la hora y el mensaje de cada aviso tal como lo recibió el comensal. Los avisos quedan guardados aunque cierre y vuelva a abrir su sesión, y cada uno baja en la pantalla una sola vez. |
| **Aviso de llegada** | La mamita (o su repartidor) toca **“📍 Ya llegué a la dirección”** y el comensal recibe *“📍 ¡Tu pedido llegó!”* con su dirección. **Solo se puede después de la salida** y una sola vez (lo valida la base de datos: `avisar_llegada`). |
| **Historial de avisos ilustrado** | Agrupado por día (*Hoy*, *Ayer*…), cada aviso con su dibujo de color, la hora, el código del pedido, una **barrita del camino del pedido** que marca en qué etapa iba y “Ver mi pedido”. Cada aviso guarda su tipo en la base de datos (`notifications.kind`). |

> Las notificaciones del sistema llegan mientras la app está abierta o en segundo plano. Para que lleguen con la app **cerrada del todo** hace falta un servicio de *push* (Firebase Cloud Messaging); se puede agregar más adelante.

## Novedades 2.8 · más sabor y más color

| Pedido | Cómo quedó |
|---|---|
| **Fotos reales de los platos** | Las 10 fotos de ejemplo son **fotos reales** (Wikimedia Commons, licencias libres) y ahora van **dentro de la app**: al compilar, `scripts/descargar-fotos.mjs` las baja a `public/fotos/` (GitHub Actions tiene internet), así se ven aunque el celular no tenga datos. Si la foto no está, se carga de internet y, como último recurso, se muestra una ilustración. En la versión con Supabase, cada mamita sube la foto real de su plato. |
| **Platos en tenedores** | Los **platos** se califican en **tenedores** y las **mamitas** en **ollitas** (los comensales también reciben tenedores de las mamitas). El color sigue el nivel: rojo bajo, ámbar medio, verde alto. |
| **Diseño más creativo** | Letra redondeada y divertida (Baloo 2) y títulos “a mano” (Caveat); **franja de aguayo puneño**; cada plato **servido en su plato** sobre mantel a cuadros con tenedor y cuchillo; portada del menú con los platos del día y **stickers** (ají, choclo, papa, cubiertos, cuchara de palo, gorro de chef, hierbabuena); categorías con dibujos; navegación con íconos de cocina; bienvenida con platos reales flotando. |
| **No se puede pagar después de las 10:00** | A las 10:00 (hora de Perú) las reservas que no se pagaron **se liberan solas** y la pantalla de pago muestra *“Ya no se puede pagar… no se hizo ningún cobro”*: no aparece ni el Yape con código, ni la constancia, ni la tarjeta. Solo termina un pago que **ya estaba en curso** antes de las 10:00 (la verificación del banco). En **modo demo** la hora viene de internet (Google / servidor de hora) y, sin internet, la app recuerda la hora más avanzada que vio: **atrasar el reloj del celular no sirve**. Con Supabase decide el servidor. |
| **Aviso del cierre en la pantalla del celular** | En el **APK** llegan **notificaciones del sistema** (barra de notificaciones y pantalla bloqueada): *“⏰ ¡Quedan 30 minutos para pedir!”* a las 9:30, *“🔒 Pedidos cerrados por hoy”* a las 10:00 y, si el comensal abre la app después, al instante. Se programan con la hora del **servidor** y se ajustan solas si el administrador cambia el modo o la hora. Dentro de la app, el aviso baja desde arriba como notificación del celular, y el aviso grande trae la olla con el letrero **CERRADO**, el reloj y fotos del menú. La primera vez, Android pide permiso para mostrar notificaciones: hay que tocar **Permitir**. |

## Novedades 2.7 · más cocina

| Pedido | Cómo quedó |
|---|---|
| **Olla criolla en la portada** | Después del logo aparece una **olla de barro hirviendo** en su fogón (vapor, fuego, burbujas y cuchara de palo moviéndose) y luego “Soy comensal / Soy mamita”. |
| **Diseño de cocina** | Fondo con dibujitos de cocina, **pizarra del “Menú del día”** (como en las picanterías), cargador con la olla hirviendo y estados vacíos con vapor. |
| **Ollitas y tenedores** | Mamitas y platos se califican en **ollitas**; las mamitas califican a los comensales en **tenedores**. El color cambia según el nivel: **bajo (rojo, menos de 2,5)**, **medio (ámbar)** y **alto (verde, 4 o más)**. |
| **Corazón de favoritos** | Al tocarlo **late y suelta chispitas**. |
| **Mapa** | Cada mamita es una **ollita humeante** (el borde toma el color de sus ollitas). Pestañas **Platos** y **Favoritos**: la comida aparece como **platitos con la foto del plato** y su precio. *Esto es en el mapa de la app; Google Maps (la app externa) no permite cambiar sus marcadores.* |
| **Foto referencial** | Debajo de cada foto: “📷 Foto referencial · nombre del plato”. |
| **Yape con constancia** | Además del código de aprobación, la pestaña **“Subir constancia”**: yapeas a la mamita, subes la captura y ella valida el pago (con varias mamitas, una constancia por cada una). |
| **Cierre de pedidos a las 10:00 (hora de Perú)** | Vuelve el cierre, **con la hora del servidor (America/Lima, UTC−5)**: cambiar la hora del celular no sirve. Antes de las 10:00 se ve cuánto falta; a las 10:00:00 el botón de pago se desactiva solo y aparece el aviso; al entrar después de las 10:00 sale **“Pedidos cerrados. Vuelve mañana antes de las 10:00 a. m.”** (antes de esa hora no aparece). Se puede seguir mirando el menú, pero sin botones para agregar. Un pago que empezó a las 09:59:58 y lo confirma la pasarela a las 10:00:02 **se completa** sin perder el pedido. |
| **Habilitar / deshabilitar el cierre** | Panel del administrador → **Horario de pedidos**: *Automático* (se cierra solo a la hora elegida), *Siempre abierto* o *Cerrar ahora*, y cambiar la hora. Se guarda en la tabla `app_config`. |
| **Comer en casa de la mamita** | Cada mamita escribe sus **“Normas de mi casa”** en su perfil (no ensuciar, no tocar, lavarse las manos…; hasta 12, con sugerencias) y las cambia cuando quiera. El comensal que elige “Comer en el hogar” las ve en el carrito y en los términos que acepta; quedan guardadas en el pedido. |
| **Perfil del comensal** | Pestañas *Sobre mí · Historial · Mis datos*. **Historial de pedidos** completo con filtros, resumen y **“Volver a pedir”**; secciones **Mamitas mejor calificadas** y **Platitos mejor calificados**; y su reputación en tenedores. |
| **Mamita: “Mi desempeño”** | Calificación total en ollitas con su nivel, reparto de 5 a 1 ollitas, cuántas calificaciones, % con 4 o 5, pedidos entregados, comensales y sus platos con más ollitas. En sus pedidos ve los tenedores de cada comensal y lo califica al entregar. |
| **Base de datos de interacciones** | Tabla `interactions`: se guarda **todo** lo que pasa (pedidos y cada cambio de estado, calificaciones, comentarios, favoritos, platos publicados o pausados, canjes —con disparadores en la base— y, desde la app, ver plato, buscar, agregar al carrito, ver mapa, ruta, 3D y abrir la app). El administrador ve el resumen por tipo. Diagrama: `docs/diagrama-er.png`. |

### Cómo crear la base de datos y manejar el cierre (Supabase)

Yo no puedo crear tu proyecto de Supabase (necesita tu cuenta). Pero **`supabase/schema.sql` crea todo**: tablas, seguridad (RLS), funciones, disparadores y la configuración del cierre. Haz el **Paso 0** y pega el archivo completo en *SQL Editor → Run* (si ya tenías una versión anterior, también: actualiza sin borrar datos).

Además del panel del administrador, puedes cambiar el cierre desde el SQL Editor:

```sql
update public.app_config set cierre_modo = 'cerrado';                         -- cerrar ahora
update public.app_config set cierre_modo = 'abierto';                         -- sin restricción
update public.app_config set cierre_modo = 'automatico', hora_cierre = '10:00'; -- automático a las 10:00 (hora de Perú)
select public.estado_pedidos();                                               -- ver la hora oficial y si está abierto
select tipo, count(*) from public.interactions group by tipo order by 2 desc; -- interacciones guardadas
```

> En **modo demo** no hay servidor: la hora sale del celular (convertida a hora de Perú). La protección contra cambiar la hora del teléfono funciona con Supabase, donde decide el servidor (`place_order`, `submit_voucher` y la función `pagar`).

## Novedades 2.6

| Pedido | Cómo quedó |
|---|---|
| **Colores del logo** | Toda la app usa el **coral de Mamays** (#FE504F en fondos y portada; #D33434 en botones y textos, con contraste AA sobre blanco). El encabezado muestra el logo, y el ícono de Android y de la app web es el plato del logo sobre coral. |
| **Sin horario de cierre** *(en 2.7 volvió, configurable)* | Se quitó la restricción de las 10:00 a. m. (en la app, el servidor y el pago): se puede pedir a cualquier hora. El aviso de salida “llegará entre 12:30 y 1:30 p. m.” se mantiene. |
| **Perfil del comensal: “Sobre mí”** | Descripción automática a partir de sus pedidos: plato favorito, tipo de comida que más pide, horario, cómo recibe, cómo paga, mamita favorita y alergias. Además: pedidos recibidos, total gastado, gasto promedio, calificación promedio, top 3 de platos, gustos por categoría, alergias (y cuántos platos de hoy las tienen) e historial de compras. |
| **Administrador** | Panel de ventas: **cuánto recibe MAMAYS** (comisión configurable, **mínimo 2 %**, guardada en cada pedido), ventas por día con los **3 días más altos y más bajos**, por día de la semana, por **hora** y franja, **tipos de platos** y top platos, **comensales que más piden** y **tipos de comensales** (por frecuencia, horario, gusto, modalidad, alergias y zona), ventas y comisión por **mamita**, medios de pago y modalidades, hallazgos en palabras simples y descarga en **CSV** (Excel). Periodos de 7, 30, 90 días o 1 año. |
| **Mamitas** | En “Mis ventas” ven la comisión de MAMAYS y **cuánto reciben**. |

## Novedades 2.5

| Pedido | Cómo quedó |
|---|---|
| **Portada** | Al abrir la app aparece el logo de **Mamays** (“El toque de casa fuera de casa”) unos segundos y luego se elige **Soy comensal / Soy mamita**. El splash nativo de Android también usa el logo. |
| ~~**1 · Cierre a las 10:00 a. m.**~~ *(quitado en 2.6)* | Antes de las 10:00 se pide normal; desde las 10:00 (hora de **Lima**, tomada del **servidor**) no se confirma ningún pedido: *“Pedidos cerrados. Vuelve mañana antes de las 10:00 a. m.”* Bloqueado en el catálogo, el detalle, el carrito y el pago. Si el carrito estaba lleno y pasan las 10:00, al confirmar se rechaza en el servidor. |
| **3 · Aviso de salida** | Al marcar **“Salió para delivery”** (estado `en_camino`, sin estados nuevos) el comensal recibe: *“Tu almuerzo de [mamita] ya salió. Llegará entre 12:30 y 1:30 p. m.”*. Se envía **una sola vez**, se suma a los avisos que ya existían y queda visible en **Mis pedidos**, el detalle y el inicio. |
| **6 · Monedas Mamays** | Comensal: 1 moneda por S/ 1 pagado, +20 primera compra, +5 por calificar. Mamita: 1 por S/ 1 vendido, +10 por cada ★5. **Niveles** que multiplican (×1,25 y ×1,5), **ranking del mes** (top 3: +100, +60, +30) y **canje** por descuentos, delivery gratis u obsequios. Los cupones se usan en el carrito y los valida el servidor. |
| **7 · Varios platos a la vez** | Botón **+** en cada plato del menú (sin entrar uno por uno), barra **“Ver carrito”** y carrito con platos de **varias mamitas**: se crea un pedido por cocina, **todo o nada**, con **un solo pago** (Yape o tarjeta). |
| **Guardar interacciones** | En modo demo los datos ya **no se borran** al actualizar la app (se migran). Para que lo publicado por una mamita lo vea otro comensal en otro celular: **Paso 0 (Supabase)**. |

> **¿Ya tenías Supabase?** Vuelve a ejecutar `supabase/schema.sql` completo: agrega el cierre, el grupo de pedidos, los cupones y las monedas sin borrar datos.

## Novedades 2.4 · Ruta y tiempo de llegada

| Dónde | Qué ve |
|---|---|
| **Menú del día** | Botón **“Cerca de mí”**: ordena los platos del más cercano al más lejano y cada tarjeta muestra la distancia y los minutos a pie. |
| **Plato y perfil de la mamita** | Tarjeta **“¿A cuánto está?”**: tiempo y distancia **caminando** y en **mototaxi o auto**, la ruta dibujada en el mapa y el botón **“Ir con Google Maps”**. Antes de un pedido, solo hasta la **zona** de la mamita. |
| **Seguimiento (recojo / comer en el hogar)** | Cuando la mamita acepta, la ruta va al **punto exacto de su cocina**. |
| **Carrito (delivery)** | **“Compartir mi ubicación para el delivery”** (opcional): la mamita recibe el punto exacto. |
| **Pedidos de la mamita** | **“Ver ruta y tiempo de llegada”** al domicilio del comensal, desde su cocina. |
| **Perfil de la mamita** | **“Ubicación exacta de tu cocina (privada)”**: se marca con el GPS estando en la cocina. |

- Las rutas se calculan por calles con **OpenStreetMap (OSRM)**, sin API key y gratis. Para Puno se ajustan: a pie ×1,15 por la altura; en auto ×1,3 + 2 min por el tráfico y la espera del mototaxi.
- Si no hay conexión con el servidor de rutas, la app estima el tiempo en línea recta y lo avisa. **Google Maps** siempre da el tráfico en vivo.
- **Privacidad:** la ubicación del comensal no se guarda (salvo que la comparta para un delivery). La ubicación exacta de la mamita solo llega al comensal **cuando ella acepta** su pedido.
- El APK pide el permiso de **Ubicación** la primera vez que tocas “Usar mi ubicación”.

## Novedades 2.3 (Sprint 4 · Producción)

| # | Pedido | Cómo quedó |
|---|---|---|
| 1 | Google Maps | Botones **“Ver zona en Google Maps”** (plato y perfil de la mamita), **“Cómo llegar”** cuando la mamita acepta un recojo y **“Ruta en Google Maps”** para que la mamita llegue al delivery. En el APK abre la app de Google Maps. |
| 2 | Calificar plato y mamá | Tras recibir el pedido, el comensal califica **a la mamita y a cada plato** (★1 a ★5 + reseña). Solo con compra entregada: aparece como **“Compra verificada”**. |
| 3 | Bienvenida para mamás nuevas | 4 pantallas al registrarse (cómo funciona, seguridad, foto de perfil) y una lista de **“Primeros pasos”** en su inicio. |
| 4 | Guía de uso para mamás | **Guía paso a paso** (publicar, porciones, pedidos, cobros, comensales en casa, reseñas, perfil y consejos). Está en el inicio y en el perfil. |
| 5 | Ocultar aviso de modo prueba | Se eliminaron los recuadros “MODO PRUEBA”. En la demo, el código 3-D Secure llega como **notificación SMS**. |
| 6 | Platos en 3D | **Visor 3D** (three.js): la foto del plato servida en un plato de cerámica, con relieve. Se gira con el dedo y se acerca pellizcando. |
| 7 | Extras por plato | La mamita agrega **extras con precio** (gelatina, mazamorra, ensalada, chicha… hasta 10). El comensal los marca y se suman al total. El servidor los valida. |
| 8 | Alérgenos al pedir | Alerta al **abrir** un plato con tus alérgenos y aviso de alérgenos al **agregar** cualquier plato que los tenga. En el carrito, resumen **“Alérgenos de tu pedido”**. |
| 9 | Comer en el hogar | Nueva modalidad, activable por plato. El comensal indica cuántas personas van (1 a 6) y **debe aceptar los términos de seguridad y convivencia**. El servidor rechaza el pedido sin aceptación. La dirección se revela al aceptar. |
| + | Toda la tarde | Horarios rápidos: Almuerzo, **Toda la tarde (12:00–18:30)**, Lonche, Cena y Todo el día. |
| + | Foto de la mamá | Botón de **cámara sobre la foto** en el perfil: se cambia al instante, también en modo edición. |
| + | Comentarios por plato | Sección **Comentarios** en cada plato: preguntas abiertas a todos y calificaciones verificadas. La mamita **responde** desde “Lo que dicen de ti”. |

> **¿Ya tenías Supabase configurado?** Vuelve a ejecutar `supabase/schema.sql` completo en el SQL Editor: es seguro repetirlo y agrega las tablas y columnas nuevas sin borrar datos.

## Mejoras respecto al prototipo de Figma Make

| Carencia detectada | Solución en MAMAYS 2.1 |
|---|---|
| Registro largo (Caso 3 del informe) | Solo datos esenciales; gustos y presentación van en una sección **opcional** plegable |
| No hay compra para otra persona (Caso 5) | Opción **“Es para otra persona”**: quién recibe y su celular; la mamita ve quién paga y quién recibe |
| No se ve el horario de entrega (Caso 5) | **Horario** por plato en la tarjeta y en el detalle, con aviso si ya terminó |
| Costaba encontrar el seguimiento (Caso 3) | **Botón flotante “Ver mi pedido”** en Inicio mientras haya un pedido activo |
| Overlay “AGOTADO” mal ubicado | Cubre toda la foto; los agotados pasan al final de la lista |
| Se podía publicar sin ingredientes | **Ingredientes y foto obligatorios**; costo de delivery obligatorio, con decimales y sin negativos |
| Alergias solo informativas | Se **ocultan los platos con tus alérgenos** (desactivable), con alerta roja en la tarjeta, el detalle y el carrito |
| Faltaba “Olvidé mi contraseña” | Recuperación por correo |
| El notch tapaba el logo | Márgenes de *safe area* |
| Sin datos de Yape de la mamita | La mamita registra titular y número; el comensal los ve con botón **Copiar** |
| Dirección del recojo | Se revela al comensal **solo cuando la mamita acepta** el pedido |
| Reserva de 15 min solo visual | Reserva real en el servidor: bloquea el stock, vence sola y **nadie puede comprar la misma última porción** |
| Sin rechazo ni cancelación | La mamita puede **rechazar con motivo** y el comensal puede **cancelar** antes de que lo acepten |
| Sin valoraciones reales | El comensal valora de ★1 a ★5 tras la entrega; se promedia por plato y por mamita |
| Ventas sin detalle | **Mis ventas**: hoy, 7 y 30 días, gráfico semanal y platos más pedidos |
| Pago solo con captura de Yape | **Yape en línea** (celular + código de aprobación) y **tarjeta con 3-D Secure** vía Mercado Pago |
| Alergias fáciles de pasar por alto | **Alerta inmediata** al abrir un plato con tus alérgenos y confirmación obligatoria para agregarlo |
| Imágenes de ejemplo dibujadas | **Fotos reales** de platos andinos (Wikimedia Commons, con créditos); en producción, cada mamita sube las suyas |

## Seguridad (Supabase)

- **RLS en todas las tablas.** Nadie lee el perfil privado de otra persona: la dirección, el correo y el celular de las mamitas no se exponen.
- **Los pedidos solo se crean y cambian por funciones del servidor** (`place_order`, `submit_voucher`, `set_order_status`, `submit_reviews`, `add_comment`, `reply_review`). El precio y el delivery se calculan en el servidor, no en el celular.
- **Las constancias de Yape van en un bucket privado:** solo las ven el comensal y la mamita de ese pedido, mediante enlaces temporales.
- **Bloqueo de fila al pedir:** el stock no se puede sobrevender.
- **Reseñas a prueba de trampas:** solo califica quien recibió su pedido (una vez por pedido y plato); máximo 10 comentarios por día; solo la mamita dueña puede responder.
- **Extras y “comer en el hogar” validados en el servidor:** precio del extra tomado de la base de datos; sin términos aceptados el pedido se rechaza.

## Estructura

```
public/config.js            ← datos de Supabase (vacío = modo demo)
supabase/schema.sql         ← base de datos completa (ejecutar 1 vez)
src/data/                   ← API común: supabaseApi.ts (nube) y localApi.ts (demo)
src/components/payments.tsx ← Yape (celular + código), tarjeta y verificación 3-D Secure
src/components/Dish3D.tsx   ← visor 3D de platos (three.js)
src/components/reviews.tsx  ← estrellas, comentarios y respuestas
src/pages/mamita/MamitaHelp.tsx ← bienvenida y guía de uso para mamás
src/lib/maps.ts             ← enlaces a Google Maps
src/lib/route.ts            ← GPS, ruta por calles (OSRM) y tiempo estimado
src/components/RouteCard.tsx ← tarjeta “¿A cuánto está?” con mapa
src/pages/Monedas.tsx       ← monedas, niveles, premios y ranking
src/components/Brand.tsx    ← logo de Mamays (vectorizado)
src/pages/admin/AdminPanel.tsx ← panel de ventas del administrador
src/lib/analitica.ts        ← cálculos del panel (ventas, comisión, tipos de comensales…)
src/pages/comensal/PerfilResumen.tsx ← “Sobre mí” del comensal
supabase/functions/pagar/   ← función del servidor que cobra con Mercado Pago
src/pages/auth|comensal|mamita
src/components/             ← UI reutilizable (DishCard, timeline, mapa…)
scripts/android-prepare.mjs ← crea y configura el proyecto Android
.github/workflows/          ← compilar APK y publicar la web
resources/android/          ← íconos y splash de la app
resources/signing/          ← llave de PRUEBAS para firmar el APK (fija)
```

## Verificación realizada

- `schema.sql` probado en **PostgreSQL real (PGlite)** con un entorno tipo Supabase: **176 pruebas OK**, entre ellas RLS, validaciones, reserva y vencimiento, pagos en línea (solo el servidor puede confirmarlos, sin dobles cobros) y protección contra sobreventa, reseñas solo con compra verificada, extras con precio del servidor y términos obligatorios para comer en el hogar, la ubicación exacta de la cocina solo se revela al aceptar, el cierre de las 10:00 con la hora del servidor (09:59:59 pasa, 10:00:00 se bloquea, un pago iniciado 09:59:58 y confirmado 10:00:02 se completa, y cambiar la hora del celular no sirve), los modos automático/abierto/cerrado que solo cambia el administrador, las normas de la casa, los tenedores, la constancia de Yape, la tabla de interacciones, que nadie puede hacerse administrador ni ver el panel sin serlo, la comisión fija de S/ 3 por plato (y que los pedidos antiguos conservan la suya), el contacto del equipo, la bienvenida de la mamá, el pago con Plin, el aviso de salida único, los pedidos de varias mamitas (todo o nada, un solo pago) y las monedas (nadie puede regalarse monedas ni usar cupones ajenos).
- La función `pagar` pasa la verificación de tipos de **Deno** (el entorno de Supabase Edge Functions).
- Recorridos completos en **Chromium móvil** (390×844): **37 + 23 + 35 + 18 + 29 + 31 + 53 + 19 + 40 pasos OK**, sin errores de consola (registro, alertas de alergia, extras, visor 3D, Google Maps, comentarios, comer en el hogar con términos, Yape con código, tarjeta con 3-D Secure por SMS, calificaciones con respuesta, bienvenida y guía de la mamá nueva, “Cerca de mí”, ruta y tiempo a pie y en auto, delivery con ubicación y ruta exacta al aceptar, portada, cierre 9:59/10:01, varios platos de 3 mamitas con un solo pago, monedas, canje y cupón, aviso “ya salió” en Mis pedidos, migración de datos, colores del logo, perfil “Sobre mí” y panel del administrador con comisión; y en 2.7: olla de la portada, ollitas con color por nivel, corazón animado, mapa con ollitas y platitos, foto referencial, Yape con constancia, normas de la casa, historial con “Volver a pedir”, mejor calificados, desempeño de la mamita, tenedores, carrito que se bloquea solo a las 10:00 y el administrador habilitando/deshabilitando el cierre). Además, ninguna pantalla se desborda a lo ancho en celulares de 360 px.
- La conexión real con Mercado Pago no se pudo probar desde aquí (sin acceso a internet externo): pruébala con las credenciales y datos de prueba de la tabla de arriba.
- El proyecto Android se genera con Capacitor 7 (SDK 35). El APK se compila con la alternativa A o la B.
