# Multi-país: estado y decisiones (actualizado el 6 de diciembre de 2026)

Resumen: el soporte multi-país está **integrado en `develop` y `main` desde el 6 de diciembre de 2026**, la base de datos de producción ya tiene la migración y el servidor corre la API con multi-país. Falta compilar y publicar la app para los usuarios (ver la sección 5). Este documento recoge qué es, cómo quedó, las decisiones tomadas y lo que sigue pendiente.

Notas históricas del diseño original (plan y pasos de publicación de octubre): estaban solo en la rama `multi-pais-api`, ya borrada. Hay una copia fuera del repositorio en `D:\Mis proyectos\respaldos-ramas\multi-pais-api-6949d13`. Son históricas; lo vigente está en este documento.

## 1. Qué es el multi-país

- Elegir país al registrarse. **Se fija y no se puede cambiar después.** Quien se mude, crea otra cuenta.
- **Venezuela** (modo `multi`) sigue igual: USD, bolívares (BCV) y USDT con tasas, equivalencias y avisos.
- **Los otros 23 países** (modo `single`) usan **una sola moneda**: sin tasas, equivalencias, campanita de tasas ni «Brecha». La lista completa está en la sección 6.
- Formato de números y símbolo por país, umbral de saldo bajo por país, métodos de pago por país, guía de primeros pasos en una moneda.
- Compatible hacia atrás: si no llega `country`, se asume Venezuela. Una app nueva contra una API vieja (y al revés) funciona.
- **Diseño del modo `single`:** la moneda base del usuario se guarda en las columnas actuales (`amount_usd`, con `currency = 'USD'` como alias interno) y `amount_ves` / `amount_binance` quedan en 0. En la app, la clave interna `usd` pasa a significar «moneda base». Así no se tocan los `CASE currency` ni el contrato de `/ledger`. **Consecuencia para quien programe:** nunca mostrar el nombre «USD» en pantalla en modo `single`; se usa el símbolo del país (`entCcyLabel`, `ccyPrefix`, `fx.money`). Las etiquetas de moneda deben ocultarse o adaptarse con `fx.single`, `<OnlyMulti>` o `ConvRows`.
- **API:** `users.country`, `users.mode`, `users.base_currency` (migración «v10», solo agrega columnas con valor por defecto), `config/countries.js`, `utils/userContext.js`, conversión por modo (`convertFor`, `toUsdFor`) y rutas de `/exchange-rates` con 403 en modo `single`.
- **App:** selector de país en el registro, `config/countries.js`, `config/paymentMethods.js`, `utils/money.js` con formato por país, perfil en `AuthContext` (`useProfile`), y los selectores y tarjetas de tasas ocultos en modo `single`.

## 2. Dónde está cada cosa

| Qué | Estado |
|---|---|
| `main` y `develop` | Con multi-país (`develop` c97213a, `main` 5a7c68f). Una sola línea de trabajo. |
| Ramas `multi-pais-api` e `integra-multi-pais` | Borradas el 6 de diciembre, local y en GitHub. Todo su contenido está en `develop` y `main`. |
| Base de datos de producción | Migración «v10» aplicada el 2 de diciembre de 2026. Los usuarios existentes quedaron como Venezuela, modo `multi`. |
| API en el servidor | Corre el código de multi-país desde el 3 de diciembre de 2026 (cambio de carpetas). `src` y `database` del servidor son idénticos a los de `main`; se conserva el panel de operaciones que solo existe allí. |
| App | **No publicada.** Los usuarios tienen la versión 1.1.0 anterior. Se probaron APK de prueba de multi-país (ver sección 4). |

## 3. Qué se adaptó al modo de una sola moneda

Todo lo que `develop` había construido pensando en tres monedas se revisó para el modo `single`:

- Moneda para mostrar los montos (Ajustes) oculta; la única moneda es la base.
- Inicio con un solo saldo, sin filas de BCV / Binance; tarjetas del resumen con símbolo y formato del país.
- Exportar a Excel con una sola columna de monto y sin tasas; el de Venezuela no cambió.
- Saldo tras cada movimiento, cantidad e ítems, cuotas, abonos y gastos planificados en la moneda local (sin selector de moneda).
- Entidades sin selector de moneda y con un solo método de comisión (ver sección 6).
- Textos por modo: Centro de ayuda, «Acerca de», primeros pasos, términos de uso (diciembre de 2026) y pantalla de carga, sin la Brecha Binance, el Pago móvil ni las tasas fuera de Venezuela.
- Estadísticas e historial: ver la sección 6 («Ingresos menos gastos»).

## 4. Pruebas hechas

- **API (base local):** `npm run test:multipais` (48 comprobaciones: registro con y sin país, país fijo, `/exchange-rates` 403 en `single`, entidades, gastos, ingresos, por cobrar con cuotas y abonos, transferencias con comisión, planificados, ítems y `/ledger`, en Colombia y Venezuela), `npm run test:cobro` (cobro de Premium por modo), `npm run test:comisiones` y `npm run test:anuncios`. Se niegan a correr contra producción.
- **App:** `npm run check:countries` (236 comprobaciones: países y monedas iguales a los de la API y formato y lectura de montos de los 24 países), revisión visual en web con Colombia, Chile, Portugal y Venezuela.
- **Teléfono:** el APK de multi-país se probó en Venezuela y, contra el servidor real, por una persona en Portugal (registro con código por correo, euros, entidades, gastos, Estadísticas).
- **Lo que esa prueba encontró (ya corregido):**
  - En un Wi-Fi concreto la app daba «Network Error» aunque el navegador sí conectaba: no era del servidor; ahora la app muestra «No pudimos conectar. Revisa tu conexión o prueba con otra red.» (también en Venezuela).
  - «Ajustar saldo», «Archivar entidad» y «Entidades archivadas» mostraban «USD» (el alias interno): ahora el símbolo del país.
  - Estadísticas mostraba un balance negativo cuando solo había saldo inicial y gastos (ver sección 6).
- **Pendiente de probar:** formato al escribir con el teclado del teléfono en todos los países (`1.500.000,50`, `12,5`, `12.5`), Chile (sin decimales) y Paraguay en pantalla, y los métodos de pago de cada país con alguien de allí.

## 5. Pendientes para publicar

1. **Respaldo de la base de producción.** No se hizo antes de la migración «v10»; hacerlo como práctica antes de cualquier cambio de base.
2. **Cargar el dato de cobro `binance_pay`** en /admin > Datos de cobro (el Binance Pay ID). PayPal ya existe. Sin él, fuera de Venezuela solo aparece PayPal en «Activar Premium».
3. **Compilar el APK desde `main`** con una versión nueva (hoy 1.1.0 en `package.json` y `app.json`) y entregarlo a los usuarios. El APK de producción anterior (21 de noviembre) no trae las mejoras posteriores: el aviso de conexión, Estadísticas e historial nuevos y la sesión vencida.
4. **Limpiar producción** (solo con orden expresa): las cuentas de prueba creadas durante la prueba de Portugal, y en el servidor las carpetas `src_anterior`, `database_anterior`, `test_anterior`, `src_main` y `database_main`.
5. **Revisar los términos** (`docs/TERMINOS-Y-REEMBOLSOS.md`, texto en `utils/legalText.js`) con un asesor antes de empezar a cobrar.
6. Cuando haya que desplegar la API otra vez: seguir el procedimiento por cambio de carpetas (ver `D:\Mis proyectos\despliegue-api-pendiente\LEEME.txt`), sin tocar el `.env` ni perder el panel de operaciones. **Ningún `.env` se sube nunca.**

## 6. Decisiones y alcance

**Países (decisión del 31 de octubre de 2026):** Sudamérica, Centroamérica, Estados Unidos, Portugal y España, más México y República Dominicana. Venezuela sigue en modo `multi`; los otros 23 en modo `single` (una moneda).

| Región | Países (moneda) |
|---|---|
| Sudamérica | Argentina (ARS), Bolivia (BOB), Brasil (BRL), Chile (CLP, sin decimales), Colombia (COP), Ecuador (USD), Guyana (GYD), Paraguay (PYG, sin decimales), Perú (PEN), Surinam (SRD), Uruguay (UYU) y **Venezuela (multi)** |
| Centroamérica | Belice (BZD), Costa Rica (CRC), El Salvador (USD), Guatemala (GTQ), Honduras (HNL), Nicaragua (NIO), Panamá (USD) |
| Norteamérica y Caribe | México (MXN), República Dominicana (DOP) |
| Otros | Estados Unidos (USD), Portugal (EUR), España (EUR) |

Otros países del Caribe (Cuba, Puerto Rico, Haití, etc.) quedan fuera por ahora.

**Idioma:** solo español por ahora, con moneda, símbolo y formato numérico por país. Portugal y Brasil ven los textos en español; la traducción al portugués es una etapa aparte (Guyana, Surinam y Belice tienen otros idiomas oficiales, mismo caso). Las fechas van en día/mes/año para todos.

**Métodos de pago de las entidades:** `config/paymentMethods.js` tiene los de los 10 países originales y, además, Brasil (Pix), Portugal (MB WAY), Costa Rica (SINPE Móvil) y Panamá (Yappy). El resto usa un conjunto genérico (cuenta bancaria y billetera móvil). Se irán añadiendo los propios de cada país.

**Comisiones por entidad (decisión del 1 de diciembre de 2026):** Venezuela mantiene «Pago móvil» y «Transferencia» (bancos), «Por movimiento» (demás entidades) y «Otro», con los topes del BCV. Los otros 23 países usan un solo método, «Por movimiento», para todos los tipos de entidad; la API rechaza (422) cualquier otro método en modo `single`.

**Cobro de Premium (decisión del 1 de diciembre de 2026):** fuera de Venezuela se cobra por **Binance Pay o PayPal**, en USD (precio de los planes en dólares, sin bolívares ni tasa BCV). Venezuela conserva todos los métodos (Pago móvil, Zinli, PayPal, Binance Pay…). La API (`/subscription/receivers` y `/subscription/payments`) filtra por modo. Hace falta un dato de cobro con método `binance_pay` y/o `paypal` en /admin (ver la sección 5).

**Estadísticas e historial (decisión del 4 de diciembre de 2026):** el saldo inicial de una entidad **no cuenta como ingreso**. El bloque se llama «Ingresos menos gastos» (antes «Balance del período») y muestra debajo «Mi saldo hoy», que es el saldo real. Si en el período no hay ingresos, una nota lo explica y «Ahorro» muestra «—». El historial con el filtro «Todos» hace lo mismo. Consejo para quien empieza: si parte de lo que tiene es un sueldo del mes, registrarlo como ingreso y no como saldo inicial (el saldo inicial solo se puede corregir mientras la entidad no tenga movimientos).

**Otras decisiones vigentes:**

- Argentina y otros países con uso habitual del dólar (Bolivia, Uruguay, Perú…) quedan con una limitación conocida: una sola moneda por cuenta. Se evaluaría renombrar `amount_usd` a `amount_base`.
- Los avisos y textos de las tasas (vigilante diario) son de Venezuela; en modo `single` no se activan.
- La introducción previa al registro usa un texto neutro porque aún no se conoce el país.
- «Repetir cada mes» sigue oculto (`SHOW_RECURRING = false` en `MovementFormScreen.js`); la API lo soporta.
- Idea pendiente, sin implementar: notificaciones locales a 3 y 1 día del vencimiento de las deudas.

## 7. Forma de trabajo (desde la integración)

- Se trabaja como siempre: rama nueva desde `develop`, se prueba en local y se fusiona con `--no-ff` a `develop` y `main` cuando se pida. Ya no hay una rama de integración aparte.
- **Toda función nueva se construye pensando en el modo de una moneda**, y se prueba al menos con un usuario de Venezuela y uno de otro país.
- **Probar en local:**
  - API: desde una rama que no sea `develop` ni `main` se carga `.env.localdb` (en `develop` y `main` el cargador usa el `.env` de **producción**; en ese caso hay que fijar `DB_HOST` a mano). Puerto 4001 (Windows reserva el 3001). Nunca apuntar las pruebas a producción: los scripts de prueba se niegan a correr.
  - App: `.env.development.local` con la IP del PC (`http://<ip>:4001/api`) y `npx expo start`; en la web, `EXPO_PUBLIC_API_URL=http://localhost:4001/api`.
  - Usuarios de prueba, solo en local y con la API en modo desarrollo: `node database/seed_demo.js` (Venezuela, `demo@mibiyuyo.test`) y `API_URL=http://localhost:4001/api COUNTRY=BR node database/seed_demo_single.js` (otro país, `demo.<país>@mibiyuyo.test`; Colombia si no se indica). Contraseña de ambos: `Demo1234!`.
- Los cambios de base de datos se prueban primero en la base **local**; en producción solo cuando se pida expresamente («corre la migración en producción»).
- Guía de trabajo local y despliegue: [`DESARROLLO.md`](DESARROLLO.md).
