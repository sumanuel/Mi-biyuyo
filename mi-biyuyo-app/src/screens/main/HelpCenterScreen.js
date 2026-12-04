import React, { useState } from "react";
import { TouchableOpacity, View } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import { useProfile } from "../../contexts/AuthContext";
import { Screen, Header, Txt, Card, Icon } from "../../components/ui";
import { useData } from "../../contexts/DataContext";

// Párrafos y temas con `only` solo se ven en ese modo: "multi" (Venezuela) o "single" (una moneda)
const MULTI = (text) => ({ text, only: "multi" });
const SINGLE = (text) => ({ text, only: "single" });

const TOPICS = [
  {
    title: "Tasas de cambio (BCV y Binance)",
    only: "multi",
    body: [
      "El dólar (USD) es la moneda base. Mi Biyuyo necesita dos tasas: BCV (bolívares por 1 USD) y Binance P2P (bolívares por 1 USDT). Con ellas convierte todo entre USD, VES y USDT.",
      "Ve a Ajustes > Tasas de cambio. Puedes escribirlas a mano o tocar «Obtener tasas en línea» para traerlas.",
      "Activa la consulta diaria para que, a las 7:00 a. m., la app revise las tasas y te avise en la campanita. Tú decides si las actualizas.",
      "Sin tasas no puedes registrar en bolívares ni en USDT.",
      "La campanita (arriba en Inicio) también recibe anuncios del equipo de Mi Biyuyo: consejos y novedades. Se ven al abrir la app con conexión; si traen un botón, te llevan a esa pantalla. Quita los que ya no quieras con la X.",
      "En Ajustes > Apariencia, «Moneda para mostrar los montos» define en cuál moneda (USD, VES BCV o USDT) ves los montos al abrir la app: el saldo, el resumen de Inicio, las listas y las estadísticas. En cada pantalla puedes cambiarla un momento con los botones de moneda; al volver a abrir la app vuelve a la que elegiste en Ajustes.",
    ],
  },
  {
    title: "Entidades y saldos",
    body: [
      "Una entidad es el lugar donde está tu dinero: efectivo, un banco, una billetera digital, etc. Se crean en Entidades > Nueva entidad.",
      MULTI(
        "Elige su moneda (USD, VES o USDT) y su saldo inicial. El saldo inicial se registra como el primer movimiento de la entidad.",
      ),
      SINGLE(
        "Escribe su saldo inicial. El saldo inicial se registra como el primer movimiento de la entidad.",
      ),
      "«Sumar a Mi saldo» decide si el saldo de esa entidad cuenta en tu saldo total. Si lo desmarcas, la entidad sigue funcionando pero no suma.",
      "Con «Transferir» mueves dinero entre entidades, con comisión opcional. También puedes definir una alerta de saldo bajo.",
      MULTI(
        "Los «Datos de pago» de una entidad (por ejemplo, tu Pago móvil) están en un acordeón que empieza cerrado: tócalo para verlos. «Compartir datos de pago» genera una imagen con un código QR y los datos, lista para enviarla por WhatsApp u otra app.",
      ),
      SINGLE(
        "Los «Datos de pago» de una entidad (por ejemplo, tu cuenta bancaria) están en un acordeón que empieza cerrado: tócalo para verlos. «Compartir datos de pago» genera una imagen con un código QR y los datos, lista para enviarla por WhatsApp u otra app.",
      ),
      MULTI(
        "Comisiones (Premium): abre «Comisiones» en la entidad y escribe lo que cobra. Los bancos manejan «Pago móvil» y «Transferencia»; las demás entidades (efectivo, billeteras digitales…), una comisión «Por movimiento». «Otro» sirve en todas para una comisión distinta: un porcentaje del monto, un mínimo y, si quieres, un máximo (en bancos en bolívares, «Usar los topes del BCV» llena los máximos que permite el BCV: 0,30 % con mínimo de Bs 14; tu banco puede cobrar menos). Al registrar un gasto, un pago de Por pagar o un préstamo en Por cobrar (cuando el dinero sale de esa entidad), elige el método y la app calcula la comisión (puedes cambiarla). Se descuenta del saldo de la entidad, cuenta como gasto en la categoría «Comisiones» y se borra junto con el movimiento.",
      ),
      SINGLE(
        "Comisiones (Premium): abre «Comisiones» en la entidad y escribe lo que cobra por cada movimiento: un porcentaje del monto, un mínimo y, si quieres, un máximo (en la moneda de la entidad). Al registrar un gasto, un pago de Por pagar o un préstamo en Por cobrar (cuando el dinero sale de esa entidad), la app calcula la comisión y puedes cambiarla. Se descuenta del saldo de la entidad, cuenta como gasto en la categoría «Comisiones» y se borra junto con el movimiento.",
      ),
      "Si el saldo de una entidad no coincide con lo que tienes de verdad, ábrela y toca «Ajustar saldo»: escribe el saldo real y la app registra la diferencia como un ajuste. No cuenta como ingreso ni gasto, y tus movimientos anteriores no cambian. Puedes deshacer un ajuste tocándolo en la lista de movimientos de la entidad.",
      "Si te equivocaste al crear una entidad y todavía no tiene movimientos, puedes corregir su saldo inicial desde «Editar». Cuando ya tiene movimientos, el saldo inicial queda fijo y se corrige con «Ajustar saldo».",
      "Para dejar de usar una entidad, ábrela y toca al final «Eliminar entidad» (si nunca tuvo movimientos) o «Archivar entidad» (si ya tiene). Archivada, no suma a Mi saldo ni aparece al registrar o transferir, pero su historial y tus estadísticas se conservan. Si aún tiene saldo, puedes transferirlo a otra entidad o cerrarla con un ajuste que lo deja en 0. Las archivadas están en Entidades > «Entidades archivadas», donde puedes abrirlas y restaurarlas cuando quieras.",
      "Para ordenar tus entidades, mantén presionada una, arrástrala al lugar que prefieras y suéltala. El orden se guarda en tu cuenta.",
      MULTI(
        "En Últimos movimientos y en el Historial, cada movimiento muestra debajo cuánto te quedó justo después de hacerlo: el saldo de la entidad que usaste (por ejemplo, «Banesco USD 831.30») y «Mi saldo», el total de tus entidades que suman. Así sigues cómo evoluciona tu dinero. Las transferencias muestran solo Mi saldo, y si la entidad no suma a Mi saldo, solo ves el de la entidad. Los saldos se valoran con la tasa de hoy, igual que Mi saldo, así que el más reciente coincide con lo que ves arriba. En Ajustes > Apariencia, «Saldo en los movimientos», eliges qué ver: Ambos, solo el de la Entidad, solo Mi saldo o Ninguno. Los saldos van alineados a la derecha, bajo el monto.",
      ),
      SINGLE(
        "En Últimos movimientos y en el Historial, cada movimiento muestra debajo cuánto te quedó justo después de hacerlo: el saldo de la entidad que usaste y «Mi saldo», el total de tus entidades que suman. Así sigues cómo evoluciona tu dinero. Las transferencias muestran solo Mi saldo, y si la entidad no suma a Mi saldo, solo ves el de la entidad. En Ajustes > Apariencia, «Saldo en los movimientos», eliges qué ver: Ambos, solo el de la Entidad, solo Mi saldo o Ninguno. Los saldos van alineados a la derecha, bajo el monto.",
      ),
    ],
    premium:
      "Con el plan Gratis tienes 1 entidad activa; las demás quedan en solo lectura (se ven y suman a Mi saldo, pero no reciben movimientos). Transferir, archivar y restaurar entidades son funciones Premium.",
  },
  {
    title: "Registrar ingresos y gastos",
    body: [
      MULTI(
        "Toca Registrar (+) y elige la categoría. Escribe el monto, elige la moneda del registro, la fecha y la entidad de donde sale o entra el dinero.",
      ),
      SINGLE(
        "Toca Registrar (+) y elige la categoría. Escribe el monto, la fecha y la entidad de donde sale o entra el dinero.",
      ),
      MULTI(
        "La moneda del registro empieza en VES · BCV; si lo necesitas, cámbiala a USD o USDT antes de guardar.",
      ),
      MULTI(
        "Abajo verás el equivalente en las tres monedas con la tasa del día. Esa tasa queda guardada con el movimiento.",
      ),
      "¿No encuentras la categoría que necesitas? Al final de la lista de categorías está el botón «Nueva categoría»: crea una del tipo que tengas abierto (ingreso, gasto, por cobrar o por pagar) sin salir de Registrar.",
      "Puedes adjuntar un recibo con foto o archivo.",
    ],
    premium: "Adjuntar recibos es una función Premium.",
  },
  {
    title: "Gastos planificados",
    body: [
      "¿Vas a ir al súper en unos días y ya tienes tu lista? Entra a Registrar > Gastos, toca «Gastos planificados» y crea uno: ponle el nombre que quieras (por ejemplo, «Compra del súper»), la categoría, una fecha prevista si quieres y los ítems, cada uno con cantidad y monto opcional.",
      "Cuando llegue el momento, toca «Registrar»: se abre el formulario de gasto ya relleno con el monto estimado y los ítems. Ajusta lo que haga falta (por ejemplo, los precios reales) y guarda.",
      "Un plan no afecta tu saldo hasta que lo registras, y se conserva para volver a usarlo cuantas veces quieras. Puedes tener todos los que necesites; para cambiarlo o borrarlo, tócalo en la lista.",
    ],
    premium: "Los gastos planificados son una función Premium.",
  },
  {
    title: "Mis categorías",
    body: [
      "Ve a Ajustes > Perfil > Mis categorías. Ahí ves las categorías de cada tipo (ingresos, gastos, por cobrar y por pagar): las tuyas y las predeterminadas.",
      "Toca «Nueva categoría» para crear una: se crea en el tipo que tengas abierto (la pestaña en la que estás), y solo le pones un nombre y eliges un icono. También puedes crearla desde Registrar, con el botón «Nueva categoría» del final de la lista. Las que creas son solo tuyas: puedes editarlas (nombre e icono) o eliminarlas tocándolas en la lista; el tipo no se puede cambiar.",
      "Si la categoría que eliminas tiene movimientos, la app te pide a cuál otra categoría del mismo tipo quieres pasarlos, y los mueve antes de eliminarla.",
      "El interruptor de cada categoría decide si aparece al registrar un movimiento. Es solo para ver lo que realmente usas: una categoría oculta con movimientos se sigue mostrando en el historial, las estadísticas y los detalles. Las predeterminadas no se pueden editar ni eliminar, pero sí ocultar.",
    ],
    premium:
      "Crear, editar y usar categorías propias es Premium. Si vuelves al plan Gratis no se borran, pero dejan de poder elegirse al registrar; ocultar o mostrar las predeterminadas sigue libre.",
  },
  {
    title: "Ordenar tus categorías",
    body: [
      "En Registrar puedes poner las categorías en el orden que prefieras, para tener a mano las que más usas.",
      "Mantén presionada una categoría un instante, arrástrala al lugar que quieras y suéltala. Las demás se acomodan solas, y si la lista es larga se desplaza cuando llegas al borde de la pantalla.",
      "Las categorías que ocultaste en «Mis categorías» no aparecen aquí. Cada tipo (gastos, ingresos, por cobrar y por pagar) tiene su propio orden. Se guarda en tu cuenta, así que lo conservas si cambias de teléfono.",
    ],
  },
  {
    title: "Por cobrar y por pagar",
    body: [
      "Por cobrar es lo que te deben (por ejemplo, un préstamo que hiciste). Por pagar es lo que tú debes.",
      "Escribe la persona y el vencimiento (7, 15, 30 días o sin fecha). En Por pagar, «¿Recibiste el dinero?» es Sí si fue un préstamo que entró a una entidad, y No para servicios, cuotas o compras a crédito.",
      "Cuándo cuenta como gasto o ingreso: si en «Por pagar» respondes No a «¿Recibiste el dinero?» (una compra o servicio a crédito), cada pago que hagas cuenta como gasto en la fecha del pago, con la categoría de la deuda. Igual en «Por cobrar» cuando todavía no entregaste dinero: cada cobro cuenta como ingreso. Los préstamos con dinero no cuentan: devolverlos o cobrarlos no es gasto ni ingreso, solo mueve el saldo de tus entidades.",
      "Para cobrar o pagar de a poco, abre la deuda y toca «Registrar cobro» o «Registrar pago». Cuando se salda pasa a la pestaña Canceladas.",
      "Si te equivocas en un cobro o un pago, abre la deuda y toca «Eliminar» junto a ese abono en el «Historial de abonos». Es irreversible, pero la deuda recupera ese saldo pendiente (si estaba saldada vuelve a Pendientes) y el dinero vuelve a la entidad con la que lo registraste. Después puedes registrarlo de nuevo con el monto correcto.",
      "En una deuda por cuotas, cada abono del historial indica a qué cuota corresponde: «Cuota 1 de 3», «Cuotas 1 a 2 de 3», «abono a la cuota 2» si solo cubre una parte, o «completa la cuota 2» si termina de pagar una que ya tenía abono.",
      "Toca una deuda de la lista (Pendientes o Canceladas) para ver su detalle sin editarla: «Datos de la deuda» muestra quién te debe o a quién le debes, la descripción, la categoría, la fecha de registro, el vencimiento y la entidad; más abajo, el saldo, las cuotas y el historial de abonos.",
      "Además de 7, 15 o 30 días, puedes elegir una fecha de vencimiento en el calendario («Elegir fecha»).",
      "Si el comercio cobra en cuotas, elige 3, 6, 9 o 12 cuotas: se reparte el monto en partes iguales, una cada 15 días desde la fecha de la primera cuota. Si pagaste una inicial, escríbela en «Inicial (opcional)»: se registra hoy como un abono (sale de la entidad que elijas) y las cuotas se reparten solo sobre el resto. En el detalle de la deuda ves cada cuota; tus pagos las van cubriendo en orden y el vencimiento que se muestra es el de la próxima cuota.",
      MULTI(
        "Al registrar un pago de una deuda en cuotas, en «Cuotas a pagar» eliges cuántas pagar: 1 cuota, 2, 3… o todas. El monto se llena solo con lo que falta de esas cuotas (y se recalcula si cambias la moneda). Si ya habías abonado algo a la siguiente cuota, se paga lo que falta. También puedes escribir el monto que quieras, o usar «Saldo total» y «Mitad».",
      ),
      SINGLE(
        "Al registrar un pago de una deuda en cuotas, en «Cuotas a pagar» eliges cuántas pagar: 1 cuota, 2, 3… o todas. El monto se llena solo con lo que falta de esas cuotas. Si ya habías abonado algo a la siguiente cuota, se paga lo que falta. También puedes escribir el monto que quieras, o usar «Saldo total» y «Mitad».",
      ),
    ],
    premium:
      "Registrar por cobrar y por pagar, y sus abonos, es una función Premium. Si vuelves al plan Gratis tus deudas se siguen viendo, pero no se pueden registrar abonos ni crear nuevas.",
  },
  {
    title: "Detalle de las compras",
    body: [
      "En un gasto abre «Detalle de la compra» y agrega los ítems: queso, harina, café… Es opcional, pero muy útil.",
      "Cada ítem lleva su nombre, la cantidad (empieza en 1; puedes poner 2, 0,5, 1,25…) y el costo unitario, que es opcional. El subtotal de cada línea es cantidad × costo, y abajo ves cuánto llevas detallado frente al total del gasto: la suma de los ítems no puede pasar del total. Si no pones costo, el ítem queda solo como una cantidad comprada y el total del gasto no cambia.",
      "Con eso, en Estadísticas > Ítems más comprados (ordenados del que más compras al que menos) ves qué compras más y en qué fechas compraste cada cosa, además de la cantidad total del período: por ejemplo, si compraste jamón 2, 3 y 1 vez, aparece «Cantidad total: 6». Las compras a crédito o en cuotas (Por pagar) también cuentan: sus ítems salen en la fecha de la compra, por su monto completo. Los ítems sin cantidad (por ejemplo, los registrados antes de existir esta casilla) cuentan como 1.",
      "Las compras de un ítem que no tienen monto se estiman con el último precio por unidad que tenga (monto ÷ cantidad de su compra más reciente con monto). Cuando el total de un ítem incluye estimados lo ves con «≈» delante, igual en la lista, en «Ver todos» y en el detalle del ítem (donde esas compras salen marcadas como «Estimado»). Si el ítem nunca tuvo monto, dice «Sin monto». Estas estimaciones solo sirven para esa lista: tus gastos y categorías usan únicamente lo que registraste.",
      "No te preocupes por cómo escribes cada ítem: «Jamón», «jamon» y «jamones» cuentan como el mismo (se ignoran mayúsculas, tildes y el plural). Se muestra con la forma que más has usado. Las búsquedas del Historial funcionan igual.",
    ],
    premium: "El detalle de la compra y «Ítems más comprados» son funciones Premium.",
  },
  {
    title: "Estadísticas e historial",
    body: [
      "Toca «Filtros» (arriba en Inicio, Estadísticas, Historial, Por cobrar y Por pagar, Ítems más comprados y en los movimientos de cada entidad) para elegir el período: Últimos 30 días, Este mes, Mes anterior, Mes específico o Desde / Hasta. Lo que elijas se usa en toda la app, y arriba de cada pantalla ves qué período estás mirando. Exportar a Excel tiene su propio selector de fechas.",
      "En Estadísticas verás ingresos, gastos, categorías con más gasto e ítems más comprados del período. Los pagos de deudas a crédito cuentan como gasto en la fecha en que pagas, y los cobros de ventas a crédito como ingreso; los préstamos con dinero no.",
      "Toca una categoría de «Gastos por categoría» o «Ingresos por fuente» para ver todos sus movimientos del período; desde ahí puedes abrir cualquiera.",
      "«Situación actual» (distribución del saldo y deudas) siempre muestra cómo estás hoy, sin importar el período.",
      "En el Historial filtras por tipo y buscas por ítem, categoría o persona, dentro del período elegido.",
    ],
    premium:
      "En el plan Gratis ves Ingresos menos gastos, Mi saldo hoy, el Ahorro / Brecha Binance y la Distribución del saldo, y solo puedes elegir Últimos 30 días o Este mes. Mes anterior, Mes específico, Desde / Hasta y el resto de las estadísticas son Premium.",
    premiumSingle:
      "En el plan Gratis ves Ingresos menos gastos, Mi saldo hoy, el Ahorro y la Distribución del saldo, y solo puedes elegir Últimos 30 días o Este mes. Mes anterior, Mes específico, Desde / Hasta y el resto de las estadísticas son Premium.",
  },
  {
    title: "Editar o eliminar un movimiento",
    body: [
      MULTI(
        "Abre un movimiento y toca «Editar movimiento». Se conservan las tasas del día en que lo registraste.",
      ),
      SINGLE("Abre un movimiento y toca «Editar movimiento»."),
      MULTI(
        "En una deuda que ya tiene abonos no se puede cambiar la moneda ni bajar el monto por debajo de lo abonado.",
      ),
      SINGLE(
        "En una deuda que ya tiene abonos no se puede bajar el monto por debajo de lo abonado.",
      ),
      "Al eliminar un movimiento, los saldos de las entidades se recalculan. La app te avisa antes, porque eliminar es irreversible.",
      "Para eliminar una cuenta por cobrar o por pagar, ábrela y toca «Eliminar cuenta por cobrar» (o «por pagar») al final del detalle. Se elimina junto con todos sus abonos, y los saldos de tus entidades quedan como si esa deuda nunca se hubiera registrado: se devuelve el dinero que salió o entró al registrarla y con cada abono.",
    ],
  },
  {
    title: "Recibos pendientes",
    body: [
      "Si tienes prisa, toca «Foto de recibo» en Accesos clave de Inicio: se abre la cámara y la foto queda guardada. Si quieres, escribe una descripción (por ejemplo «almuerzo con Pedro»); también puedes guardarla sin escribir nada.",
      "Cuando tengas tiempo, toca «Tienes N recibos pendientes» en Inicio (o mantén presionado «Foto de recibo»). Ahí ves cada foto con su fecha y hora, puedes ampliarla (pellizca con dos dedos para acercar, arrástrala para moverla y toca dos veces para ampliar o volver al tamaño original), cambiar su descripción y tocar «Registrar gasto»: eliges la categoría, completas el monto y, al guardar el gasto, el recibo sale de pendientes. Con Premium la foto se adjunta además como recibo del gasto.",
      "Para quitar uno sin registrarlo, toca «Eliminar». Las fotos se guardan solo en este teléfono (hasta 50), no se suben al servidor y se pierden si desinstalas la app o cambias de teléfono. Esta función es gratis.",
    ],
  },
  {
    title: "Exportar a Excel",
    body: [
      "Ve a Ajustes > Sistema > Exportar a Excel. Elige el período (Este mes, Mes anterior, Últimos 3 meses, fechas a tu gusto o «Todo el historial») y toca «Exportar a Excel».",
      MULTI(
        "Se genera un archivo .xlsx con varias hojas: Resumen (totales del período y tasas de hoy), Movimientos (ingresos, gastos, por cobrar y por pagar, con el monto en USD, VES y USDT), Abonos, Transferencias, Comisiones, Ajustes (correcciones de saldo), Ítems (con su cantidad y monto) y Entidades (los saldos de hoy).",
      ),
      SINGLE(
        "Se genera un archivo .xlsx con varias hojas: Resumen (totales del período), Movimientos (ingresos, gastos, por cobrar y por pagar), Abonos, Transferencias, Comisiones, Ajustes (correcciones de saldo), Ítems (con su cantidad y monto) y Entidades (los saldos de hoy).",
      ),
      "Al terminar, el teléfono te deja guardarlo (Archivos, Drive), abrirlo con Excel o enviarlo por WhatsApp o correo. Los montos son números, así que puedes sumarlos, filtrarlos y hacer tus propios cuadros en Excel. En el Resumen, los ingresos y gastos incluyen los pagos y cobros de deudas a crédito.",
    ],
    premium: "Exportar a Excel es una función Premium.",
  },
  {
    title: "Planes: Gratis y Premium",
    plans: true,
    body: [
      "Al crear tu cuenta tienes una prueba con todas las funciones Premium. En Inicio ves cuántos días te quedan, y en Ajustes > Mi plan ves qué incluye cada plan y sus precios.",
      MULTI(
        "El plan Gratis incluye 1 entidad, registrar ingresos y gastos, y en Estadísticas Ingresos menos gastos, Mi saldo hoy, el Ahorro / Brecha Binance y la Distribución del saldo. El historial y las estadísticas se ven por Últimos 30 días o Este mes.",
      ),
      SINGLE(
        "El plan Gratis incluye 1 entidad, registrar ingresos y gastos, y en Estadísticas Ingresos menos gastos, Mi saldo hoy, el Ahorro y la Distribución del saldo. El historial y las estadísticas se ven por Últimos 30 días o Este mes.",
      ),
      "Premium agrega más de una entidad y transferencias, por cobrar y por pagar con abonos y cuotas, gastos planificados, categorías propias, detalle de la compra con recibos, estadísticas completas, cualquier mes o rango de fechas (Mes anterior, Mes específico y Desde / Hasta) y exportar a Excel. Los movimientos de hace más de 30 días se siguen guardando y sumando a tus saldos; se consultan con Premium.",
      MULTI(
        "Para activar o renovar Premium, ve a Ajustes > Mi plan > Activar Premium: elige el plan y cómo pagar (Pago móvil, Zinli o PayPal), haz el pago con los datos que te mostramos, y toca «Ya pagué» con la referencia y, si quieres, una captura del comprobante. Revisaremos tu pago y te avisaremos; mientras tanto lo ves «En revisión» en Mi plan. Si tienes un código de canje, escríbelo en «¿Tienes un código?».",
      ),
      SINGLE(
        "Para activar o renovar Premium, ve a Ajustes > Mi plan > Activar Premium: elige el plan y paga por Binance Pay o PayPal (el precio es en dólares), haz el pago con los datos que te mostramos, y toca «Ya pagué» con la referencia y, si quieres, una captura del comprobante. Revisaremos tu pago y te avisaremos; mientras tanto lo ves «En revisión» en Mi plan. Si tienes un código de canje, escríbelo en «¿Tienes un código?».",
      ),
      "Junto a tu nombre en Inicio verás una corona dorada si tienes Premium; durante la prueba aparece solo con contorno y la palabra «Prueba».",
      "Los términos de uso, la privacidad y la política de reembolsos están en Ajustes > Acerca de.",
      "Si tu prueba termina, no se borra nada: lo que no incluye el plan Gratis se sigue viendo, pero no se puede registrar de nuevo. Las entidades adicionales quedan en solo lectura y tus categorías propias dejan de poder elegirse al registrar. Al activar Premium todo vuelve a funcionar.",
    ],
  },
  {
    title: "Seguridad de tu cuenta",
    body: [
      "Al registrarte confirmas tu correo con un código de 6 dígitos.",
      "En Ajustes > Seguridad puedes activar el desbloqueo con huella o Face ID (si tu teléfono lo permite). Después podrás entrar con un toque desde el inicio de sesión.",
      "Si sales a otra app (por ejemplo WhatsApp) o usas la cámara y vuelves en menos de 10 minutos, entras directo, sin que te pida la huella. Si pasan más de 10 minutos fuera de la app, al volver te la pide, y al desbloquear sigues en la misma pantalla y con lo que ya habías escrito. Al abrir la app desde cero siempre se pide.",
      "El ojito junto a Mi saldo oculta los montos cuando alguien mira tu pantalla.",
    ],
  },
  {
    title: "¿Por qué Mi saldo cambia si cambian las tasas?",
    only: "multi",
    body: [
      "Los movimientos conservan la tasa del día en que los registraste, pero Mi saldo, tus entidades en VES o USDT y lo que está pendiente por cobrar o pagar se valoran con la tasa de hoy. Por eso pueden cambiar cuando se actualizan las tasas.",
    ],
  },
  {
    title: "¿Por qué una entidad aparece en negativo?",
    body: [
      "Porque registraste gastos o pagos desde esa entidad por más de lo que tenía. Revisa si falta un ingreso, un saldo inicial o una transferencia hacia ella.",
    ],
  },
];

/** Centro de ayuda: temas desplegables. */
export default function HelpCenterScreen({ navigation }) {
  const { colors } = useTheme();
  const { single } = useProfile();
  const [open, setOpen] = useState(0);
  const mode = single ? "single" : "multi";
  const { plan } = useData();
  // El tema de planes solo aparece cuando los planes están activos en el servidor
  const topics = TOPICS.filter(
    (t) => (!t.only || t.only === mode) && (!t.plans || plan.enabled),
  );

  return (
    <Screen data={false} contentStyle={{ gap: 10, paddingTop: 16 }}>
      <Header title="Centro de ayuda" onBack={() => navigation.goBack()} />
      <Txt style={{ fontSize: 13, color: colors.textSecondary }}>
        Toca un tema para ver cómo funciona.
      </Txt>
      {topics.map((t, i) => {
        const isOpen = open === i;
        return (
          <Card key={t.title} pad={0}>
            <TouchableOpacity
              onPress={() => setOpen(isOpen ? -1 : i)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                minHeight: 52,
                paddingHorizontal: 16,
                paddingVertical: 10,
              }}
            >
              <Txt style={{ flex: 1, fontSize: 14, fontWeight: "700" }}>
                {t.title}
              </Txt>
              <View
                style={{ transform: [{ rotate: isOpen ? "90deg" : "0deg" }] }}
              >
                <Icon
                  name="chevronRight"
                  size={18}
                  color={colors.textSecondary}
                  stroke={2}
                />
              </View>
            </TouchableOpacity>
            {isOpen ? (
              <View
                style={{ gap: 10, paddingHorizontal: 16, paddingBottom: 14 }}
              >
                {t.body
                  .filter((p) => typeof p === "string" || p.only === mode)
                  .map((p) => (typeof p === "string" ? p : p.text))
                  .map((p) => (
                    <Txt
                      key={p}
                      style={{
                        fontSize: 13,
                        lineHeight: 19,
                        color: colors.textSecondary,
                      }}
                    >
                      {p}
                    </Txt>
                  ))}
                {t.premium && plan.enabled ? (
                  <Txt
                    style={{
                      fontSize: 13,
                      lineHeight: 19,
                      fontWeight: "700",
                      color: colors.text,
                    }}
                  >
                    {(single && t.premiumSingle) || t.premium}
                  </Txt>
                ) : null}
              </View>
            ) : null}
          </Card>
        );
      })}
    </Screen>
  );
}
