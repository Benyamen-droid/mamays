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
