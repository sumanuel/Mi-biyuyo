import { profileFor } from "../config/countries";

// Monedas: usd (base), bcv (bolívares, tasa BCV) y bin (USDT de Binance).
// Tasas: `usd_to_ves` = VES por 1 USD; `binance_to_ves` = VES por 1 USDT.
// Ej.: 1 USD = 850 VES y 1 USDT = 950 VES  →  850 VES = USD 1.00 = USDT 0.894.
// La API usa USD / VES / BINANCE.
export const CCY_TO_API = { usd: "USD", bcv: "VES", bin: "BINANCE" };
export const CCY_FROM_API = { USD: "usd", VES: "bcv", BINANCE: "bin" };
export const CCY_LABEL = {
  usd: "USD",
  bcv: "VES · BCV",
  bin: "USDT · Binance",
};
/** Prefijo corto del monto según la moneda. */
export const CCY_PREFIX = { usd: "USD", bcv: "VES", bin: "USDT" };
export const CCY_KEYS = ["usd", "bcv", "bin"];

/* ---------- perfil de país activo ---------- */
// Se asigna al iniciar sesión (AuthContext). Sin sesión: Venezuela.
let ACTIVE = profileFor(null);
export const setActiveProfile = (p) => {
  ACTIVE = p || profileFor(null);
};
export const getActiveProfile = () => ACTIVE;

/** Moneda con la que arrancan los formularios: VES · BCV en Venezuela; la moneda del país si es una sola. */
export const defaultCcy = (fx) => (fx.single ? "usd" : "bcv");

/** Prefijo del monto: en modo single, el símbolo de la moneda del país. */
export const ccyPrefix = (c) => (ACTIVE.single ? ACTIVE.symbol : CCY_PREFIX[c]);

/** Monto en la moneda del país: "$ 1.234,56", "-$ 9,00" o "1.234,56 €". */
export function formatLocal(v, p = ACTIVE) {
  const n = grp(v, p.thousands, p.decimal, p.decimals);
  const body = p.symbolAfter ? `${n} ${p.symbol}` : `${p.symbol} ${n}`;
  return v < 0 && /[1-9]/.test(n) ? "-" + body : body;
}

/** Agrupa miles con `t` y decimales con `d`. */
export const grp = (n, t, d, dec = 2) => {
  const parts = Math.abs(n).toFixed(dec).split(".");
  const int = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, t);
  return dec > 0 ? int + d + parts[1] : int;
};

export const nTxt = (n, w) => `${n} ${n === 1 ? w : w + "s"}`;

export const compact = (n) =>
  n >= 1000
    ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(".0", "") + "k"
    : String(Math.round(n));

/**
 * Número escrito por el usuario. Venezuela: coma o punto decimal (como siempre).
 * Otros países: acepta "1.234,56" o "1,234.56" según el país, y también el punto o la coma
 * sueltos como decimal ("12,5", "12.5"); "1.234" cuenta como miles si ese es el separador del país.
 */
export const parseNum = (v) => {
  const raw = String(v ?? "")
    .trim()
    .replace(/\s/g, "");
  if (!ACTIVE.single) return parseFloat(raw.replace(",", ".")) || 0;
  if (!raw) return 0;
  const hasDot = raw.includes(".");
  const hasComma = raw.includes(",");
  let s = raw;
  if (hasDot && hasComma) {
    const dec = raw.lastIndexOf(".") > raw.lastIndexOf(",") ? "." : ",";
    const th = dec === "." ? "," : ".";
    s = raw.split(th).join("").replace(dec, ".");
  } else if (hasDot || hasComma) {
    const sep = hasDot ? "." : ",";
    const parts = raw.split(sep);
    if (parts.length > 2) s = parts.join("");
    else if (sep === ACTIVE.thousands && parts[1].length === 3)
      s = parts.join("");
    else s = parts.join(".");
  }
  return parseFloat(s) || 0;
};

/** Número redondeado a `d` decimales y sin ceros sobrantes, para precargar un campo ("12,5"). */
export const fmtEdit = (n, d = 4) =>
  String(Math.round(n * 10 ** d) / 10 ** d).replace(
    ".",
    ACTIVE.single ? ACTIVE.decimal : ",",
  );

/** Número para mostrar dentro de un campo de texto (con el decimal del país). */
export const fmtIn = (v, dec) => {
  const d = dec ?? (ACTIVE.single ? ACTIVE.decimals : 2);
  return v.toFixed(d).replace(".", ACTIVE.single ? ACTIVE.decimal : ",");
};

/** Utilidades de conversión ligadas a las tasas vigentes. */
export function makeFx(rates, profile = ACTIVE) {
  // Una sola moneda: sin tasas ni equivalencias. La clave interna "usd" es la moneda base.
  if (profile?.single) {
    return {
      single: true,
      rate: 0,
      rateB: 0,
      FACT: { usd: 1, bcv: 0, bin: 0 },
      ready: (c) => c === "usd",
      toUsd: (_c, a) => a,
      fromUsd: (_c, u) => u,
      money: (_c, v) => formatLocal(v, profile),
      rateTxt: () => "",
      rateShort: () => "",
    };
  }
  const rate = Number(rates?.usd_to_ves) || 0;
  const rateB = Number(rates?.binance_to_ves) || 0;
  // FACT = unidades de cada moneda por 1 USD (USDT: rate / rateB, p. ej. 850/950 = 0.894)
  const FACT = {
    usd: 1,
    bcv: rate,
    bin: rateB > 0 && rate > 0 ? rate / rateB : 0,
  };
  const ready = (c) => FACT[c] > 0;
  const toUsd = (c, a) => (FACT[c] > 0 ? a / FACT[c] : 0);
  const fromUsd = (c, u) => u * FACT[c];
  // Los negativos llevan "-" delante ("-USD 9.05"); grp trabaja con el valor absoluto
  const money = (c, v) => {
    const body =
      c === "bcv"
        ? "VES " + grp(v, ".", ",")
        : c === "bin"
          ? "USDT " + grp(v, ",", ".", 3) // USDT con 3 decimales (p. ej. 0.894)
          : "USD " + grp(v, ",", ".");
    return v < 0 && /[1-9]/.test(body) ? "-" + body : body;
  };
  // Tasa en bolívares de cada moneda (1 USD = X VES; 1 USDT = Y VES)
  const rateShort = (c) =>
    c === "usd"
      ? "Base"
      : ready(c)
        ? grp(c === "bin" ? rateB : rate, ".", ",")
        : "Sin tasa";
  const rateTxt = (c) =>
    c === "usd"
      ? "Moneda base"
      : ready(c)
        ? "Tasa " + grp(c === "bin" ? rateB : rate, ".", ",")
        : "Sin tasa";
  return {
    single: false,
    rate,
    rateB,
    FACT,
    ready,
    toUsd,
    fromUsd,
    money,
    rateTxt,
    rateShort,
  };
}

/* ---------- fechas (YYYY-MM-DD) ---------- */
const pad = (n) => String(n).padStart(2, "0");
export const todayStr = () => toDateStr(new Date());
export const toDateStr = (dt) =>
  `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
const parse = (str) => {
  const [y, m, d] = String(str).slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
};
const startOfToday = () => {
  const t = new Date();
  return new Date(t.getFullYear(), t.getMonth(), t.getDate());
};
/** Días transcurridos desde la fecha (0 = hoy). */
export const daysAgo = (str) =>
  Math.round((startOfToday() - parse(str)) / 86400000);
/** Días que faltan para la fecha (negativo = vencida). */
export const daysUntil = (str) => -daysAgo(str);
export const dateNDaysAgo = (n) => {
  const t = startOfToday();
  t.setDate(t.getDate() - n);
  return toDateStr(t);
};
export const dlabel = (str) => {
  const d = daysAgo(str);
  if (d === 0) return "Hoy";
  if (d === 1) return "Ayer";
  const dt = parse(str);
  return `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}`;
};
export const dayMonth = (dt) =>
  `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}`;

/* ---------- utilidades para el selector de fecha ---------- */
export const parseDate = parse;
export const addDays = (str, n) => {
  const d = parse(str);
  d.setDate(d.getDate() + n);
  return toDateStr(d);
};
/** 30/09/2026 */
export const fullDate = (str) => {
  const dt = parse(str);
  return `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}/${dt.getFullYear()}`;
};

/** Oculta el número de un monto conservando la moneda: "USD 1,387.80" → "USD ••••••". */
export const maskMoney = (text) => {
  if (ACTIVE.single)
    return ACTIVE.symbolAfter
      ? "•••••• " + ACTIVE.symbol
      : ACTIVE.symbol + " ••••••";
  return String(text).split(" ")[0] + " ••••••";
};

/** Últimos 30 días (hoy y los 29 anteriores): rango por defecto de los historiales. */
export const last30Range = () => ({
  from: addDays(todayStr(), -29),
  to: todayStr(),
});

/* ---------- rangos por mes ---------- */
export const startOfMonth = (str) => {
  const d = str ? parse(str) : new Date();
  return toDateStr(new Date(d.getFullYear(), d.getMonth(), 1));
};
export const endOfMonth = (str) => {
  const d = str ? parse(str) : new Date();
  return toDateStr(new Date(d.getFullYear(), d.getMonth() + 1, 0));
};
/** Primer día del mes, n meses antes (n = 0 → mes actual). */
export const monthsBackStart = (n) => {
  const d = new Date();
  return toDateStr(new Date(d.getFullYear(), d.getMonth() - n, 1));
};
export const MONTH_NAMES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];
export const monthLabel = (str) => {
  const d = str ? parse(str) : new Date();
  return `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
};

/** Monedas en que puede estar una entidad → clave del cliente (usd | bcv | bin) y etiqueta. */
export const ENT_CCY = { usd: "usd", ves: "bcv", usdt: "bin" };
export const ENT_CCY_LABEL = { usd: "USD", ves: "VES", usdt: "USDT" };
/** Nombre de la moneda de una entidad: en modo single "usd" es un alias, se muestra el símbolo del país. */
export const entCcyLabel = (c) => (ACTIVE.single ? ACTIVE.symbol : ENT_CCY_LABEL[c]);

/** Días entre dos fechas YYYY-MM-DD (b − a). */
export const daysBetween = (a, b) =>
  Math.round((parse(b) - parse(a)) / 86400000);
