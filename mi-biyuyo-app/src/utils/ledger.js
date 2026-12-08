// Lógica de negocio del prototipo (Main.dc.html) portada a datos reales.
// Todo se guarda en USD (base); cada movimiento recuerda la moneda en que se registró.
import {
  CCY_FROM_API,
  CCY_LABEL,
  makeFx,
  nTxt,
  dlabel,
  grp,
  daysAgo,
  daysUntil,
  addDays,
  getActiveProfile,
} from "./money";
import { itemKey } from "./text";
import { methodsFor } from "../config/paymentMethods";

export const TYPE_FROM_DB = {
  income: "ingreso",
  expense: "gasto",
  loan_given: "cobrar",
  debt: "pagar",
};
export const TYPE_TO_DB = {
  ingreso: "income",
  gasto: "expense",
  cobrar: "loan_given",
  pagar: "debt",
};
export const TYPES = ["ingreso", "gasto", "cobrar", "pagar"];

export const META = {
  ingreso: {
    short: "Ingreso",
    label: "Ingreso",
    plural: "Ingresos",
    question: "¿De dónde viene tu dinero?",
    hint: "Elige la fuente del ingreso",
    formTitle: "Nuevo ingreso",
    saveLabel: "Guardar ingreso",
    savedTitle: "Ingreso guardado",
    descHint: "Ej: Quincena de septiembre",
  },
  gasto: {
    short: "Gasto",
    label: "Gasto",
    plural: "Gastos",
    question: "¿En qué gastaste?",
    hint: "Elige la categoría del gasto",
    formTitle: "Nuevo gasto",
    saveLabel: "Guardar gasto",
    savedTitle: "Gasto guardado",
    descHint: "Ej: Mercado de la semana",
  },
  cobrar: {
    short: "Por cobrar",
    label: "Por cobrar",
    plural: "Por cobrar",
    question: "¿A quién le prestaste?",
    hint: "Elige quién te debe",
    formTitle: "Nuevo por cobrar",
    saveLabel: "Guardar por cobrar",
    savedTitle: "Por cobrar guardado",
    personLabel: "¿Quién te debe?",
    cashQ: "¿Ya entregaste el dinero?",
    descHint: "Ej: Préstamo para el carro",
  },
  pagar: {
    short: "Por pagar",
    label: "Por pagar",
    plural: "Por pagar",
    question: "¿A quién le debes?",
    hint: "Elige el tipo de deuda",
    formTitle: "Nuevo por pagar",
    saveLabel: "Guardar por pagar",
    savedTitle: "Por pagar guardado",
    personLabel: "¿A quién le debes?",
    cashQ: "¿Recibiste el dinero?",
    descHint: "Ej: Cuota del crédito",
  },
};

export const KIND_LABEL = {
  efectivo: "Efectivo",
  banco: "Banco",
  digital: "Billetera digital",
  otro: "Otro",
};
export const KIND_ICON = {
  efectivo: "sueldo",
  banco: "bank",
  digital: "globe",
  otro: "card",
};
/** Métodos de pago del país del usuario (ver config/paymentMethods.js). */
export const payMethods = () => methodsFor(getActiveProfile().country);

export const isDebtType = (t) => t === "cobrar" || t === "pagar";

/** Construye el modelo derivado a partir de la respuesta de /api/ledger. */
export function buildModel(raw, ratesOverride, profile) {
  const fx = makeFx(ratesOverride || raw?.rates, profile);
  const empty = !raw;

  // Valor de un monto en las 3 monedas TAL COMO SE GUARDÓ el día del registro
  // (tasa de ese día). Solo si falta el dato se completa con la tasa actual.
  const mkVal = (usd, ves, bin) => ({
    usd: usd || 0,
    bcv: ves > 0 ? ves : (usd || 0) * fx.FACT.bcv,
    bin: bin > 0 ? bin : (usd || 0) * fx.FACT.bin,
  });
  const rawCats = empty ? [] : raw.categories || [];

  const cats = rawCats.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    type: TYPE_FROM_DB[c.type] || "gasto",
    icon: c.icon,
    active: c.active !== false,
    own: !!c.own, // categoría creada por el usuario (editable y eliminable)
    hidden: !!c.hidden, // oculta en «Nuevo movimiento»; en el resto de la app se muestra si tiene movimientos
  }));
  const catById = {};
  cats.forEach((c) => (catById[c.id] = c));
  const fallbackCat = (type) => ({
    id: null,
    name: "Sin categoría",
    type,
    icon: "more",
    active: false,
  });

  // Plan Gratis: solo la primera entidad queda activa; las demás son de solo lectura (`locked`)
  const lockedIds = (!empty && raw.subscription?.locked_entity_ids) || [];

  // Todas las entidades (también las archivadas, para mostrar su nombre y su historial)
  const allEnts = (empty ? [] : raw.entities || []).map((e) => {
    const init = e.initial_usd || 0;
    // Saldo inicial en la moneda de la entidad (no cambia con las tasas)
    const initNative =
      e.initial_amount != null
        ? e.initial_amount
        : e.currency === "usd"
          ? init
          : e.currency === "usdt"
            ? init * fx.FACT.bin
            : init * fx.rate;
    return {
      id: e.id,
      name: e.name,
      kind: e.kind,
      ccy: e.currency,
      init,
      initNative,
      initVal: {
        usd: init,
        bcv: e.currency === "ves" ? initNative : init * fx.FACT.bcv,
        bin: e.currency === "usdt" ? initNative : init * fx.FACT.bin,
      },
      pt: e.payment_type || "none",
      pd: e.payment_data || [],
      feeRules: e.fee_rules || null, // comisiones por método: { pago_movil: {pct,min,max}, transferencia: {...} }
      alert: e.alert_usd,
      locked: lockedIds.includes(e.id), // solo lectura por el plan: no recibe movimientos
      archived: !!e.archived, // archivada: no suma a Mi saldo ni sale al registrar; conserva su historial
      include: e.include_in_balance !== false && !e.archived, // ¿suma a Mi saldo?
      created: e.created || null,
      d: e.created ? daysAgo(e.created) : 0,
      ts: e.ts || 0,
    };
  });
  // `ents` = las activas (listas, selectores, Mi saldo); `archivedEnts` = las archivadas
  const ents = allEnts.filter((e) => !e.archived);
  const openEnts = ents.filter((e) => !e.locked); // las que pueden recibir movimientos
  const archivedEnts = allEnts.filter((e) => e.archived);
  const entById = {};
  allEnts.forEach((e) => (entById[e.id] = e));
  const entName = (id) => (entById[id] ? entById[id].name : "");

  const moves = (empty ? [] : raw.transactions || []).map((t) => {
    const cat = catById[t.category_id] || fallbackCat("gasto");
    const type = cat.type;
    const dueIn = t.due_date ? daysUntil(t.due_date) : null;
    return {
      id: t.id,
      type,
      cat,
      title: t.description || cat.name,
      hasDesc: !!t.description,
      date: t.date,
      d: daysAgo(t.date),
      ts: t.ts || 0,
      usd: t.amount_usd || 0,
      val: mkVal(t.amount_usd, t.amount_ves, t.amount_binance),
      ccy: CCY_FROM_API[t.currency] || "usd",
      amount: t.amount,
      person: t.counterpart_name || null,
      ent: t.entity_id || null,
      cash: t.cash !== false,
      dueIn,
      dueDate: t.due_date || null,
      // Cuotas: nº de cuotas, cada cuántos días y fecha de la primera (dueDate pasa a ser la próxima sin pagar)
      inst: t.installments || 0,
      instDays: t.installment_days || 0,
      down: t.installment_days && t.down_payment > 0 ? t.down_payment : 0, // inicial (en la moneda de la deuda)
      dueBase: t.due_date || null,
      recurring: !!t.recurring, // se repite cada mes: al saldarse se crea la siguiente
      notes: t.notes || null,
      receipt: t.receipt_name || null,
      hasReceipt: !!t.has_receipt,
      items: (t.items || []).map((i) => ({
        id: i.id,
        name: i.name,
        usd: i.amount_usd,
        qty: i.quantity || null, // cantidad comprada (null = sin cantidad, cuenta como 1)
      })),
      pays: (t.payments || []).map((p) => ({
        id: p.id,
        date: p.date,
        d: daysAgo(p.date),
        ts: p.ts || 0,
        usd: p.amount_usd || 0,
        val: mkVal(p.amount_usd, p.amount_ves, p.amount_binance),
        ccy: CCY_FROM_API[p.currency] || "usd",
        rate: p.rate || null,
        ent: p.entity_id || null,
        method: p.notes || (p.entity_id ? entName(p.entity_id) : "Abono"),
      })),
    };
  });
  const moveById = {};
  moves.forEach((m) => (moveById[m.id] = m));

  // Gastos planificados: listas reutilizables (no son movimientos, no afectan saldos)
  const planned = (empty ? [] : raw.planned || []).map((p) => {
    const items = (p.items || []).map((i) => ({
      id: i.id,
      name: i.name,
      amt: i.amount || 0,
      qty: i.quantity || null,
    }));
    const sum = items.reduce((a, i) => a + i.amt, 0);
    return {
      id: p.id,
      name: p.name,
      catId: p.category_id,
      date: p.planned_date || null,
      dueIn: p.planned_date ? daysUntil(p.planned_date) : null,
      ccy: CCY_FROM_API[p.currency] || "usd",
      amount: p.amount || 0,
      est: p.amount > 0 ? p.amount : sum, // estimado: el monto indicado o la suma de los ítems
      items,
    };
  });

  const transfers = (empty ? [] : raw.transfers || []).map((t) => ({
    id: t.id,
    date: t.date,
    d: daysAgo(t.date),
    ts: t.ts || 0,
    from: t.from_entity_id,
    to: t.to_entity_id,
    usd: t.amount_usd,
    fee: t.fee_usd || 0,
    val: mkVal(t.amount_usd, t.amount_ves, t.amount_binance),
    feeVal: mkVal(t.fee_usd, t.fee_ves, t.fee_binance),
    ccy: CCY_FROM_API[t.currency] || "usd",
  }));

  // Comisiones bancarias de un gasto o de un pago de por pagar: salen de la entidad y cuentan como
  // gasto («Comisiones») en la fecha de la operación.
  const bankFees = (empty ? [] : raw.fees || []).map((f) => {
    const debt = f.payment_id
      ? moves.find((m) => (m.pays || []).some((p) => p.id === f.payment_id))
      : null;
    const src = debt || (f.transaction_id ? moves.find((m) => m.id === f.transaction_id) : null);
    // Orden: la comisión va justo después de su operación en la lista (del más reciente al más antiguo),
    // así que lleva la hora de su gasto o pago menos una fracción
    const pay = f.payment_id && debt ? (debt.pays || []).find((p) => p.id === f.payment_id) : null;
    const baseTs = pay ? pay.ts : src ? src.ts : (f.ts || 0) + 0.5;
    return {
      id: f.id,
      key: "f" + f.id,
      ent: f.entity_id,
      date: f.date,
      d: daysAgo(f.date),
      ts: baseTs - 0.5,
      method: f.method,
      amount: f.amount,
      ccy: CCY_FROM_API[f.currency] || "bcv",
      usd: f.amount_usd || 0,
      val: mkVal(f.amount_usd, f.amount_ves, f.amount_binance),
      txId: f.transaction_id || null,
      payId: f.payment_id || null,
      src, // movimiento o deuda de origen
      isPay: !!f.payment_id,
    };
  });

  // Ajustes de saldo: corrigen el saldo de una entidad (no son ingreso ni gasto). Los valores van
  // con signo: + suma, - resta. `native` es el monto en la moneda de la entidad.
  const adjustments = (empty ? [] : raw.adjustments || []).map((a) => {
    const sg = (a.amount_usd || a.amount) < 0 ? -1 : 1;
    const v = mkVal(
      Math.abs(a.amount_usd),
      Math.abs(a.amount_ves),
      Math.abs(a.amount_binance),
    );
    return {
      id: a.id,
      ent: a.entity_id,
      date: a.date,
      d: daysAgo(a.date),
      ts: a.ts || 0,
      usd: sg * v.usd,
      val: { usd: sg * v.usd, bcv: sg * v.bcv, bin: sg * v.bin },
      native: a.amount,
      note: a.note || "",
    };
  });
  const adjustmentById = {};
  adjustments.forEach((a) => (adjustmentById[a.id] = a));
  // ¿La entidad ya tiene movimientos (de cualquier tipo)? Si no, aún se puede corregir su saldo inicial
  const entUsed = (id) =>
    moves.some((m) => m.ent === id || (m.pays || []).some((q) => q.ent === id)) ||
    transfers.some((t) => t.from === id || t.to === id) ||
    adjustments.some((a) => a.ent === id);

  /* ---------- deudas: pendiente en la moneda de la deuda, valuado con la tasa de hoy ---------- */
  const isLive = (m) => !(isDebtType(m.type) && m.cash === false);
  const tolOf = (m) => (m.ccy === "bin" ? 0.005 : 0.01);
  const totalNative = (m) => (m.amount != null ? m.amount : m.val[m.ccy]);
  // Cada abono descuenta su valor del día convertido a la moneda de la deuda
  const paidNative = (m) =>
    (m.pays || []).reduce((a, p) => a + p.val[m.ccy], 0);
  const pendNative = (m) => {
    const p = totalNative(m) - paidNative(m);
    return p <= tolOf(m) ? 0 : p;
  };
  const curUsd = (m, native) => {
    if (fx.ready(m.ccy)) return fx.toUsd(m.ccy, native);
    const t = totalNative(m);
    return t > 0 ? (m.usd * native) / t : 0; // sin tasa: proporción del valor guardado
  };
  const totalOf = (m) => curUsd(m, totalNative(m));

  // Calendario de cuotas: el monto (menos la inicial, si hay) se reparte en partes iguales (la última
  // absorbe el redondeo) y los abonos —descontada la inicial— las van cubriendo en orden. El vencimiento de la deuda pasa a ser el de la
  // próxima cuota sin pagar (así listas, alertas y «vencida» funcionan igual que sin cuotas).
  moves.forEach((m) => {
    if (!m.inst || !m.dueBase) return;
    const dec = m.ccy === "bin" ? 1000 : 100;
    const total = Math.max(0, totalNative(m) - m.down);
    const each = Math.floor((total / m.inst) * dec) / dec;
    let left = Math.max(0, paidNative(m) - m.down);
    m.sched = Array.from({ length: m.inst }, (_, i) => {
      const amt =
        i === m.inst - 1
          ? Math.round((total - each * (m.inst - 1)) * dec) / dec
          : each;
      const cover = Math.min(amt, Math.max(0, left));
      left -= amt;
      const done = cover >= amt - tolOf(m);
      const due = addDays(m.dueBase, i * m.instDays);
      return {
        n: i + 1,
        due,
        amt,
        paid: cover,
        done,
        partial: !done && cover > tolOf(m),
        dueIn: daysUntil(due),
      };
    });
    m.nextInst = m.sched.find((c) => !c.done) || null;
    m.dueDate = m.nextInst ? m.nextInst.due : null;
    m.dueIn = m.nextInst ? m.nextInst.dueIn : null;
  });
  const pendOf = (m) => curUsd(m, pendNative(m));
  const paidOf = (m) => Math.max(0, totalOf(m) - pendOf(m));

  /* ---------- saldos por entidad ---------- */
  // Saldo en la moneda de la entidad: cada movimiento entra con su valor del día.
  // Valor de un monto en la moneda de la entidad (USD, VES o USDT)
  const nat = (v, e) =>
    e.ccy === "usd" ? v.usd : e.ccy === "usdt" ? v.bin : v.bcv;
  const entNative = (e) => {
    let b = e.initNative;
    moves.forEach((m) => {
      if (m.ent === e.id && isLive(m))
        b +=
          m.type === "ingreso" || m.type === "pagar"
            ? nat(m.val, e)
            : -nat(m.val, e);
      (m.pays || []).forEach((q) => {
        if (q.ent === e.id)
          b += m.type === "cobrar" ? nat(q.val, e) : -nat(q.val, e);
      });
    });
    transfers.forEach((t) => {
      if (t.from === e.id) b -= nat(t.val, e) + nat(t.feeVal, e);
      if (t.to === e.id) b += nat(t.val, e);
    });
    bankFees.forEach((f) => {
      if (f.ent === e.id) b -= nat(f.val, e);
    });
    adjustments.forEach((a) => {
      if (a.ent === e.id) b += nat(a.val, e);
    });
    return b;
  };
  // Saldo con valores en USD guardados (solo respaldo si falta la tasa BCV)
  const entBalStored = (e) => {
    let b = e.init;
    moves.forEach((m) => {
      if (m.ent === e.id && isLive(m))
        b += m.type === "ingreso" || m.type === "pagar" ? m.usd : -m.usd;
      (m.pays || []).forEach((q) => {
        if (q.ent === e.id) b += m.type === "cobrar" ? q.usd : -q.usd;
      });
    });
    transfers.forEach((t) => {
      if (t.from === e.id) b -= t.usd + t.fee;
      if (t.to === e.id) b += t.usd;
    });
    bankFees.forEach((f) => {
      if (f.ent === e.id) b -= f.usd;
    });
    adjustments.forEach((a) => {
      if (a.ent === e.id) b += a.usd;
    });
    return b;
  };
  // Saldo en USD con la tasa de hoy: una entidad en VES o USDT vale distinto si cambia la tasa
  const entBal = (e) => {
    if (e.ccy === "usd") return entNative(e);
    const c = e.ccy === "usdt" ? "bin" : "bcv"; // una entidad en USDT también cambia con las tasas
    return fx.ready(c) ? fx.toUsd(c, entNative(e)) : entBalStored(e);
  };
  // Mi saldo: solo entidades marcadas como "Sumar a Mi saldo"
  const included = ents.filter((e) => e.include);
  const balance = included.reduce((a, e) => a + entBal(e), 0);
  const isLow = (e) =>
    e.alert !== null && e.alert !== undefined && entBal(e) < e.alert;

  /* ---------- sumas históricas (valor del día) en la moneda que se muestra ---------- */
  const sumIn = (list, t, c) =>
    list.filter((m) => m.type === t).reduce((a, m) => a + m.val[c], 0);
  const sum = (list, t) => sumIn(list, t, "usd");
  // Abonos de deudas a crédito (no se entregó/recibió dinero al registrarlas): cada abono es un
  // gasto (por pagar) o un ingreso (por cobrar) en la fecha del abono, con la categoría de la deuda
  // y el valor del día. Los préstamos con dinero (cash) no: devolverlos no es gasto ni ingreso.
  const payFlows = [];
  moves.forEach((m) => {
    if (!isDebtType(m.type) || m.cash !== false) return;
    (m.pays || []).forEach((p) =>
      payFlows.push({
        id: "pf" + p.id,
        type: m.type === "pagar" ? "gasto" : "ingreso",
        date: p.date,
        d: p.d,
        ts: p.ts,
        val: p.val,
        usd: p.usd,
        ccy: p.ccy,
        cat: m.cat,
        title: (m.type === "pagar" ? "Pago · " : "Cobro · ") + (m.person || m.title),
        pay: p,
        debt: m,
      }),
    );
  });
  // Las comisiones bancarias cuentan como gasto (categoría «Comisiones»)
  bankFees.forEach((f) =>
    payFlows.push({
      id: f.key,
      type: "gasto",
      date: f.date,
      d: f.d,
      ts: f.ts,
      val: f.val,
      usd: f.usd,
      ccy: f.ccy,
      cat: FEE_CAT,
      title: "Comisión · " + (f.src ? f.src.person || f.src.title : "banco"),
      fee: f,
    }),
  );
  const payFlowsIn = (from, to) =>
    payFlows.filter((f) => f.date >= from && f.date <= to);
  // Balance del historial (valores del día): suma de las entidades incluidas en Mi saldo
  const histBalance = (c) =>
    included.reduce((total, e) => {
      let b = e.created ? e.initVal[c] : 0;
      moves.forEach((m) => {
        if (m.ent === e.id && isLive(m))
          b +=
            m.type === "ingreso" || m.type === "pagar" ? m.val[c] : -m.val[c];
        (m.pays || []).forEach((q) => {
          if (q.ent === e.id) b += m.type === "cobrar" ? q.val[c] : -q.val[c];
        });
      });
      transfers.forEach((t) => {
        if (t.from === e.id) b -= t.val[c] + t.feeVal[c];
        if (t.to === e.id) b += t.val[c];
      });
      bankFees.forEach((f) => {
        if (f.ent === e.id) b -= f.val[c];
      });
      adjustments.forEach((a) => {
        if (a.ent === e.id) b += a.val[c];
      });
      return total + b;
    }, 0);
  const flows = (c) => ({
    cashIn: moves
      .filter((m) => m.type === "cobrar")
      .reduce(
        (a, m) => a + (m.pays || []).reduce((x, p) => x + p.val[c], 0),
        0,
      ),
    cashOut: moves
      .filter((m) => m.type === "pagar")
      .reduce(
        (a, m) => a + (m.pays || []).reduce((x, p) => x + p.val[c], 0),
        0,
      ),
    lent: moves
      .filter((m) => m.type === "cobrar" && m.cash)
      .reduce((a, m) => a + m.val[c], 0),
    borrowed: moves
      .filter((m) => m.type === "pagar" && m.cash)
      .reduce((a, m) => a + m.val[c], 0),
    init: ents.reduce((a, e) => a + (e.created ? e.initVal[c] : 0), 0),
    fees: transfers.reduce((a, t) => a + t.feeVal[c], 0),
  });

  /* ---------- saldo después de cada movimiento ---------- */
  // Recorre movimientos, abonos y transferencias en orden cronológico llevando el saldo de cada
  // entidad (misma cuenta que entNative: saldo inicial + entradas - salidas). Para cada fila guarda
  // el saldo de su entidad y el total de Mi saldo justo después, valuados con la tasa de hoy
  // (así la fila más reciente coincide con lo que muestra Mi saldo). Clave = clave de la fila.
  const trail = {};
  {
    const run = {};
    allEnts.forEach((e) => (run[e.id] = { n: e.initNative, s: e.init }));
    const usdOf = (e) => {
      const r = run[e.id];
      if (e.ccy === "usd") return r.n;
      const c = e.ccy === "usdt" ? "bin" : "bcv";
      return fx.ready(c) ? fx.toUsd(c, r.n) : r.s;
    };
    const total = () => included.reduce((a, e) => a + usdOf(e), 0);
    const evs = [];
    moves.forEach((m) => {
      const e = entById[m.ent];
      if (e && isLive(m)) {
        const sg = m.type === "ingreso" || m.type === "pagar" ? 1 : -1;
        evs.push({
          key: "m" + m.id,
          d: m.d,
          ts: m.ts,
          e,
          sg,
          val: m.val,
          usd: m.usd,
        });
      }
    });
    // Mismo orden de inserción que `feed` (movimientos, abonos, transferencias), para que en un
    // empate de fecha y hora el orden cronológico sea justo el inverso del de la lista
    moves.forEach((m) =>
      (m.pays || []).forEach((q) => {
        const pe = entById[q.ent];
        if (pe)
          evs.push({
            key: "p" + q.id,
            d: q.d,
            ts: q.ts,
            e: pe,
            sg: m.type === "cobrar" ? 1 : -1,
            val: q.val,
            usd: q.usd,
          });
      }),
    );
    bankFees.forEach((f) => {
      const fe = entById[f.ent];
      if (fe)
        evs.push({ key: f.key, d: f.d, ts: f.ts, e: fe, sg: -1, val: f.val, usd: f.usd });
    });
    transfers.forEach((t) =>
      evs.push({ key: "t" + t.id, d: t.d, ts: t.ts, t }),
    );
    adjustments.forEach((a) => {
      const ae = entById[a.ent];
      if (ae)
        evs.push({
          key: "a" + a.id,
          d: a.d,
          ts: a.ts,
          e: ae,
          sg: 1, // el valor del ajuste ya lleva su signo
          val: a.val,
          usd: a.usd,
        });
    });
    // Del más antiguo al más reciente: el inverso exacto del orden de la lista
    evs.sort(byRecent).reverse();
    evs.forEach((ev) => {
      if (ev.t) {
        const t = ev.t;
        if (run[t.from]) {
          run[t.from].n -=
            nat(t.val, entById[t.from]) + nat(t.feeVal, entById[t.from]);
          run[t.from].s -= t.usd + t.fee;
        }
        if (run[t.to]) {
          run[t.to].n += nat(t.val, entById[t.to]);
          run[t.to].s += t.usd;
        }
        trail[ev.key] = { ent: null, bal: 0, tot: total() };
      } else {
        run[ev.e.id].n += ev.sg * nat(ev.val, ev.e);
        run[ev.e.id].s += ev.sg * ev.usd;
        // Si la entidad no suma a Mi saldo, el total no cambió con este movimiento: no se muestra
        trail[ev.key] = {
          ent: ev.e.id,
          bal: usdOf(ev.e),
          tot: ev.e.include ? total() : null,
        };
      }
    });
  }

  const dueText = (m) => {
    if (m.dueIn === null || m.dueIn === undefined) return "Sin fecha";
    const cuota = m.nextInst ? `Cuota ${m.nextInst.n}/${m.inst} · ` : "";
    if (m.dueIn < 0) return cuota + "Vencida hace " + nTxt(-m.dueIn, "día");
    if (m.dueIn === 0) return cuota + "Vence hoy";
    return cuota + "Vence en " + nTxt(m.dueIn, "día");
  };

  return {
    ready: !empty,
    fx,
    cats,
    catById,
    moves,
    moveById,
    planned,
    ents,
    openEnts,
    entById,
    allEnts,
    archivedEnts,
    entName,
    transfers,
    bankFees,
    adjustments,
    adjustmentById,
    entUsed,
    trail,
    paidOf,
    pendOf,
    totalOf,
    usdOfNative: curUsd,
    totalNative,
    paidNative,
    pendNative,
    isLive,
    entBal,
    entNative,
    balance,
    included,
    histBalance,
    isLow,
    sum,
    sumIn,
    payFlows,
    payFlowsIn,
    flows,
    dueText,
  };
}

/** Texto de la tasa del día con la que se guardó un valor {usd,bcv,bin}. */
export function dayRateTxt(val, c) {
  if (c === "usd") return "Moneda base";
  if (c === "bcv" && val.usd > 0)
    return "Tasa del día " + grp(val.bcv / val.usd, ".", ",");
  if (c === "bin" && val.bin > 0)
    return "Tasa del día " + grp(val.bcv / val.bin, ".", ",");
  return "";
}

/** Texto bajo Mi saldo: cuántas entidades suman (y cuántas quedan fuera). */
export function balanceNote(model) {
  const n = model.included.length;
  const x = model.ents.length - n;
  return (
    "Suma de tus " +
    n +
    (n === 1 ? " entidad" : " entidades") +
    (x > 0 ? " · " + x + " sin sumar" : "")
  );
}

/** Estado de una deuda: texto y tono (ok | danger | warn | neutral). */
export function debtStatus(model, m) {
  if (model.pendOf(m) <= 0.005) return { t: "Saldada", tone: "ok" };
  if (m.dueIn !== null && m.dueIn < 0)
    return { t: model.dueText(m), tone: "danger" };
  if (m.dueIn !== null && m.dueIn <= 7)
    return { t: model.dueText(m), tone: "warn" };
  return { t: model.dueText(m), tone: "neutral" };
}

/** Fila de un movimiento para listas (ver Inicio / Historial / Entidad). */
export function rowOf(model, m, dv) {
  const debt = isDebtType(m.type);
  const sign =
    m.type === "ingreso"
      ? "+"
      : m.type === "gasto"
        ? "-"
        : m.cash === false
          ? ""
          : m.type === "pagar"
            ? "+"
            : "-";
  const over = debt && m.dueIn !== null && m.dueIn < 0;
  const entPart =
    m.ent && !(debt && m.cash === false) ? " · " + model.entName(m.ent) : "";
  const itemsPart = m.items.length ? " · " + nTxt(m.items.length, "ítem") : "";
  const pend = model.pendOf(m);
  return {
    key: "m" + m.id,
    title: m.title,
    icon: m.cat.icon,
    tone: m.type,
    sub: (m.person ? m.person : m.cat.name) + entPart + itemsPart,
    date: dlabel(m.date),
    amount: sign + dv(m.val),
    line2: debt
      ? pend > 0.005
        ? "Pendiente " + dv(pend)
        : "Saldada"
      : model.fx.single
        ? ""
        : "Registrado en " + CCY_LABEL[m.ccy],
    line2Danger: over && pend > 0.005,
    nav: { name: "MovementDetail", params: { id: m.id } },
  };
}

export function abonoRow(model, m, p, dv) {
  const cobro = m.type === "cobrar";
  return {
    key: "p" + p.id,
    title: (cobro ? "Cobro" : "Pago") + " · " + (m.person || m.cat.name),
    icon: m.cat.icon,
    tone: m.type,
    sub: "Abono a: " + m.title + (p.ent ? " · " + model.entName(p.ent) : ""),
    date: dlabel(p.date),
    amount: (cobro ? "+" : "-") + dv(p.val),
    line2: model.fx.single ? "" : "Registrado en " + CCY_LABEL[p.ccy],
    nav: { name: "DebtDetail", params: { id: m.id } },
  };
}

/** Categoría de las comisiones bancarias (aparece en las estadísticas como un gasto más). */
export const FEE_CAT = {
  id: "fees",
  code: "fees",
  name: "Comisiones",
  type: "gasto",
  icon: "bank",
  active: true,
  own: false,
  hidden: false,
};
export const FEE_METHOD = {
  pago_movil: "Pago móvil",
  transferencia: "Transferencia",
  movimiento: "Por movimiento",
  otro: "Otro",
};

/** Comisión bancaria mostrada como movimiento (gasto). */
export function feeRow(model, f, dv) {
  return {
    key: f.key,
    title: "Comisión · " + (f.src ? f.src.person || f.src.title : "banco"),
    icon: "bank",
    tone: "gasto",
    sub: (FEE_METHOD[f.method] || "Comisión") + " · " + model.entName(f.ent),
    date: dlabel(f.date),
    amount: "-" + dv(f.val),
    line2: "Comisión",
    nav: f.src
      ? { name: f.isPay ? "DebtDetail" : "MovementDetail", params: { id: f.src.id } }
      : { name: "Entities" },
  };
}

/** Saldo inicial de una entidad, mostrado como movimiento (no cuenta como ingreso en estadísticas). */
export function initialRow(model, e, dv) {
  return {
    key: "i" + e.id,
    title: "Saldo inicial",
    icon: KIND_ICON[e.kind] || "card",
    tone: "ingreso",
    sub: e.name,
    date: dlabel(e.created),
    amount: "+" + dv(e.initVal),
    line2: "Saldo inicial de la entidad",
    nav: { name: "EntityDetail", params: { id: e.id } },
  };
}

/** Entidades con saldo inicial > 0 y fecha conocida. */
export const withInitial = (model) =>
  model.allEnts.filter((e) => e.init > 0.005 && e.created);

const addVal2 = (a, b) => ({
  usd: a.usd + b.usd,
  bcv: a.bcv + b.bcv,
  bin: a.bin + b.bin,
});

export function transferRow(model, t, dv, ref) {
  const sign = ref ? (t.to === ref ? "+" : "-") : "";
  const amt = ref ? (t.to === ref ? t.val : addVal2(t.val, t.feeVal)) : t.val;
  return {
    key: "t" + t.id,
    title: "Transferencia",
    icon: "swap",
    tone: "neutral",
    sub: model.entName(t.from) + " → " + model.entName(t.to),
    date: dlabel(t.date),
    amount: sign + dv(amt),
    line2: t.fee > 0 ? "Comisión " + dv(t.feeVal) : "Sin comisión",
    nav: { name: "Entities" },
  };
}

/** Ajuste de saldo mostrado como movimiento (corrige el saldo; no cuenta como ingreso ni gasto). */
export function adjustmentRow(model, a, dv) {
  const pos = a.usd >= 0;
  const abs = { usd: Math.abs(a.val.usd), bcv: Math.abs(a.val.bcv), bin: Math.abs(a.val.bin) };
  return {
    key: "a" + a.id,
    title: "Ajuste de saldo",
    icon: "swap",
    tone: "neutral",
    sub: model.entName(a.ent) + (a.note ? " · " + a.note : ""),
    date: dlabel(a.date),
    amount: (pos ? "+" : "-") + dv(abs),
    line2: "Corrección de saldo",
    nav: { name: "AdjustBalance", params: { adjId: a.id } },
  };
}

/** Del más reciente al más antiguo: por fecha y, en el mismo día, por hora de registro. */
export const byRecent = (a, b) => a.d - b.d || (b.ts || 0) - (a.ts || 0);

/**
 * Mezcla movimientos, abonos y (opcional) transferencias, del más reciente al más antiguo.
 * `range` = { from, to } (YYYY-MM-DD, ambos incluidos) filtra también abonos, transferencias y saldos iniciales.
 */
export function feed(
  model,
  list,
  withTransfers,
  dv,
  range,
  saldoMode = "both",
  extraPays = [],
) {
  const inRange = (date) =>
    !range ||
    ((!range.from || date >= range.from) && (!range.to || date <= range.to));
  const out = list
    .filter((m) => inRange(m.date))
    .map((m) => ({ d: m.d, ts: m.ts, k: m.id, r: rowOf(model, m, dv) }));
  list.forEach((m) =>
    (m.pays || []).forEach((p) => {
      if (inRange(p.date))
        out.push({ d: p.d, ts: p.ts, k: p.id, r: abonoRow(model, m, p, dv) });
    }),
  );
  // Abonos de deudas a crédito que cuentan como gasto/ingreso (para los filtros Gastos e Ingresos)
  extraPays.forEach((f) => {
    if (!inRange(f.date)) return;
    if (f.fee) out.push({ d: f.d, ts: f.ts, k: f.fee.key, r: feeRow(model, f.fee, dv) });
    else out.push({ d: f.pay.d, ts: f.pay.ts, k: f.pay.id, r: abonoRow(model, f.debt, f.pay, dv) });
  });
  if (withTransfers) {
    model.bankFees.forEach((f) => {
      if (inRange(f.date)) out.push({ d: f.d, ts: f.ts, k: f.key, r: feeRow(model, f, dv) });
    });
    model.transfers.forEach((t) => {
      if (inRange(t.date))
        out.push({ d: t.d, ts: t.ts, k: t.id, r: transferRow(model, t, dv) });
    });
    withInitial(model).forEach((e) => {
      if (inRange(e.created))
        out.push({
          d: e.d,
          ts: e.ts,
          k: "i" + e.id,
          r: initialRow(model, e, dv),
        });
    });
    model.adjustments.forEach((a) => {
      if (inRange(a.date))
        out.push({ d: a.d, ts: a.ts, k: "a" + a.id, r: adjustmentRow(model, a, dv) });
    });
  }
  return out.sort(byRecent).map((o) => ({
    ...o.r,
    saldo: saldoOf(model, o.r.key, dv, saldoMode),
  }));
}

/** Saldo de la entidad y total de Mi saldo justo después de una fila (null si no aplica). */
function saldoOf(model, key, dv, mode) {
  const s = model.trail[key];
  if (!s || mode === "none") return null;
  const showEnt = mode !== "tot";
  const showTot = mode !== "ent";
  return {
    ent: s.ent && showEnt ? model.entName(s.ent) : null,
    entVal: s.ent && showEnt ? dv(s.bal) : null,
    tot: s.tot != null && showTot ? dv(s.tot) : null,
  };
}

/**
 * Movimientos que tocan una entidad, del más reciente al más antiguo.
 * `range` = { from, to } (YYYY-MM-DD, ambos incluidos) para no traer todo el historial.
 */
export function ledgerOf(model, entId, dv, range) {
  const out = [];
  const inRange = (date) =>
    !range ||
    ((!range.from || date >= range.from) && (!range.to || date <= range.to));
  const add = (d, date, r, ts) => {
    if (inRange(date)) out.push({ d, ts, r });
  };
  model.moves.forEach((m) => {
    if (m.ent === entId && model.isLive(m))
      add(m.d, m.date, rowOf(model, m, dv), m.ts);
    (m.pays || []).forEach((q) => {
      if (q.ent === entId) add(q.d, q.date, abonoRow(model, m, q, dv), q.ts);
    });
  });
  model.bankFees.forEach((f) => {
    if (f.ent === entId) add(f.d, f.date, feeRow(model, f, dv), f.ts);
  });
  model.transfers.forEach((t) => {
    if (t.from === entId || t.to === entId)
      add(t.d, t.date, transferRow(model, t, dv, entId), t.ts);
  });
  withInitial(model)
    .filter((e) => e.id === entId)
    .forEach((e) => add(e.d, e.created, initialRow(model, e, dv), e.ts));
  model.adjustments.forEach((a) => {
    if (a.ent === entId) add(a.d, a.date, adjustmentRow(model, a, dv), a.ts);
  });
  return out.sort(byRecent).map((o) => o.r);
}

/** Alertas de saldo bajo (por entidad y total). */
export function alertsOf(model, dv, threshold) {
  const list = model.ents.filter(model.isLow).map((e) => ({
    key: "e" + e.id,
    title: e.name + " tiene saldo bajo",
    sub: "Saldo " + dv(model.entBal(e)) + " · alerta en " + dv(e.alert),
    nav: { name: "EntityDetail", params: { id: e.id } },
  }));
  // Sin entidades (usuario nuevo) el saldo es 0 porque aún no hay nada cargado
  if (model.ready && model.ents.length && model.balance < threshold)
    list.push({
      key: "total",
      title: "Tu saldo total está bajo",
      sub:
        "Saldo " +
        dv(model.balance) +
        " · umbral " +
        model.fx.money("usd", threshold),
      nav: { name: "Entities" },
    });
  return list;
}

export function pillOf(n, over) {
  if (n === 0) return { t: "Sin pendientes", tone: "ok" };
  if (over > 0)
    return {
      t: nTxt(n, "pendiente") + " · " + nTxt(over, "vencida"),
      tone: "danger",
    };
  return { t: nTxt(n, "pendiente"), tone: "warn" };
}

/**
 * Ítems comprados (gastos y compras a crédito por pagar) agrupados por nombre, del que más se compra al que menos: por número de
 * compras, luego por cantidad total y luego por monto (tengan monto o no).
 * El nombre se compara sin mayúsculas, tildes ni plural: «Jamón», «jamon» y «jamones» son el
 * mismo ítem. Se muestra la forma que el usuario escribió más veces (si empatan, la más reciente).
 * Cada ítem lleva sus compras (`buys`) con fecha, monto en la moneda `disp` y cantidad, y la cantidad
 * total (`qty`) de todas ellas.
 */
/**
 * Categorías de gastos o ingresos de un conjunto de movimientos, de la que más suma a la que menos.
 * Cada fila: nombre, icono, monto ya formateado (`money`), porcentaje del total y ancho de la barra.
 * Lo usan Estadísticas (las primeras) y la pantalla con todas las categorías.
 */
export function categoryRows(flow, type, disp, money) {
  const g = {};
  flow
    .filter((m) => m.type === type)
    .forEach((m) => {
      const key = m.cat.id ?? "x";
      g[key] = g[key] || { cat: m.cat, usd: 0 };
      g[key].usd += m.val[disp];
    });
  const arr = Object.values(g).sort((a, b) => b.usd - a.usd);
  const total = arr.reduce((a, r) => a + r.usd, 0) || 1;
  const mx = arr.length ? arr[0].usd : 1;
  return arr.map((r) => ({
    key: r.cat.id ?? "x",
    name: r.cat.name,
    icon: r.cat.icon,
    val: money(r.usd),
    pct: Math.round((r.usd / total) * 100) + "%",
    w: Math.max(4, Math.round((r.usd / mx) * 100)),
  }));
}

export function itemAgg(list, disp) {
  const agg = {};
  list
    // Una compra a crédito («Por pagar» sin dinero recibido, p. ej. a cuotas) cuenta en su fecha y por su monto completo
    .filter((m) => m.type === "gasto" || (m.type === "pagar" && m.cash === false))
    .forEach((m) =>
      m.items.forEach((it) => {
        const label = it.name.trim();
        const k = itemKey(label);
        if (!agg[k])
          agg[k] = {
            key: k,
            name: label,
            n: 0,
            amt: 0,
            qty: 0,
            buys: [],
            forms: {},
          };
        const g = agg[k];
        const amt = m.usd > 0 ? ((it.usd || 0) / m.usd) * m.val[disp] : 0;
        const qty = it.qty || 1; // sin cantidad cuenta como 1
        g.n += 1;
        g.amt += amt;
        g.qty += qty;
        g.buys.push({ m, amt, qty });
        const f = g.forms[label] || (g.forms[label] = { n: 0, last: "" });
        f.n += 1;
        const when = `${m.date} ${String(m.ts || 0).padStart(15, "0")}`;
        if (when > f.last) f.last = when;
      }),
    );
  return Object.values(agg)
    .map((g) => {
      // Forma a mostrar: la más escrita; si empatan, la mejor escrita (con tilde y mayúscula
      // inicial), luego la más corta (singular) y por último la más reciente
      const care = (t) =>
        (/[áéíóúüñÁÉÍÓÚÜÑ]/.test(t) ? 2 : 0) + (/^[A-ZÁÉÍÓÚÑ]/.test(t) ? 1 : 0);
      const best = Object.entries(g.forms).sort(
        (a, b) =>
          b[1].n - a[1].n ||
          care(b[0]) - care(a[0]) ||
          a[0].length - b[0].length ||
          (a[1].last < b[1].last ? 1 : -1),
      )[0][0];
      const { forms, ...rest } = g;
      // Las compras sin monto se estiman con el último precio por unidad del ítem (la compra más
      // reciente con monto: monto ÷ cantidad) y se marcan como estimadas. `amt` es solo lo
      // registrado; `total` incluye los estimados.
      const buys = g.buys.slice().sort((a, b) => byRecent(a.m, b.m));
      const lastPriced = buys.find((b) => b.amt > 0);
      const lastUnit = lastPriced ? lastPriced.amt / lastPriced.qty : 0;
      const rows = buys.map((b) =>
        b.amt > 0
          ? { ...b, est: false }
          : { ...b, amt: lastUnit * b.qty, est: lastUnit > 0 },
      );
      return {
        ...rest,
        name: best,
        rows,
        lastUnit,
        nEst: rows.filter((r) => r.est).length,
        total: rows.reduce((a, r) => a + r.amt, 0),
      };
    })
    .sort((a, b) => b.n - a.n || b.qty - a.qty || b.total - a.total);
}
