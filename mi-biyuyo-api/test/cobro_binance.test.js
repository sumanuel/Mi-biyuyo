// Pruebas del cobro de Premium por país contra la base LOCAL (puerto 3105): fuera de Venezuela solo Binance Pay y PayPal.
// Crea usuarios qa-cobro-*@mibiyuyo.test y datos de cobro "QA cobro …"; los borra al final.
//   npm run test:cobro
require("../src/config/loadEnv");
const { spawn } = require("child_process");
const path = require("path");
const pool = require("../src/config/database");

if (!["localhost", "127.0.0.1", "::1"].includes(process.env.DB_HOST)) {
  console.log("ABORTO: la base no es local (" + process.env.DB_HOST + ")");
  process.exit(1);
}
const BASE = "http://localhost:3105";
let pass = 0;
let fail = 0;
const ok = (name, cond, extra) => {
  if (cond) pass++;
  else {
    fail++;
    console.log("  FALLA", name, extra !== undefined ? JSON.stringify(extra) : "");
  }
};
const call = async (token, method, p, body) => {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let j = null;
  try { j = await r.json(); } catch (e) {}
  return { s: r.status, j };
};

async function cleanup() {
  await pool.query(`DELETE FROM payment_receivers WHERE label LIKE 'QA cobro%'`);
  await pool.query(`DELETE FROM users WHERE email LIKE 'qa-cobro-%@mibiyuyo.test'`);
}

async function main() {
  const server = spawn(process.execPath, [path.join(__dirname, "../src/index.js")], {
    env: { ...process.env, PORT: "3105", SUBSCRIPTIONS_ENABLED: "true" },
    stdio: "ignore",
  });
  try {
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch(BASE + "/health")).ok) break; } catch (e) {}
      await new Promise((r) => setTimeout(r, 500));
    }
    await cleanup();
    await pool.query(
      `INSERT INTO payment_receivers (method, label, details, sort_order) VALUES
         ('pago_movil', 'QA cobro Pago móvil', '[{"label":"Teléfono","value":"0414"}]', 900),
         ('zinli', 'QA cobro Zinli', '[{"label":"Correo","value":"qa@zinli.test"}]', 901),
         ('binance_pay', 'QA cobro Binance Pay', '[{"label":"Binance Pay ID","value":"123456"}]', 902),
         ('paypal', 'QA cobro PayPal', '[{"label":"Cuenta","value":"qa@paypal.test"}]', 903)`,
    );
    const mk = async (tag, country) => {
      const email = `qa-cobro-${tag}-${Date.now()}@mibiyuyo.test`;
      const reg = await call(null, "POST", "/api/auth/register", { name: "QA " + tag, email, password: "Prueba1234!", ...(country ? { country } : {}) });
      const v = await call(null, "POST", "/api/auth/verify-email", { email, code: reg.j.dev_code });
      return v.j.token;
    };
    const tCo = await mk("co", "CO");
    const tVe = await mk("ve", null);

    // ---- qué métodos ve cada uno ----
    const co = await call(tCo, "GET", "/api/subscription/receivers");
    ok("Colombia: responde", co.s === 200, co);
    ok("Colombia: solo ve Binance Pay y PayPal", co.j.receivers.length >= 2 && co.j.receivers.every((r) => ["binance_pay", "paypal"].includes(r.method)) && co.j.receivers.some((r) => r.label === "QA cobro Binance Pay") && co.j.receivers.some((r) => r.label === "QA cobro PayPal"), co.j.receivers.map((r) => r.method));
    ok("Colombia: sin tasa BCV ni montos en bolívares", co.j.bcv_rate === null && co.j.plans.every((p) => p.amount_ves === null), co.j);
    ok("Colombia: se cobra en USD", co.j.receivers.every((r) => r.currency === "USD"));
    const ve = await call(tVe, "GET", "/api/subscription/receivers");
    const veM = ve.j.receivers.map((r) => r.method);
    ok("Venezuela: ve todos los métodos", ve.s === 200 && veM.includes("pago_movil") && veM.includes("zinli") && veM.includes("binance_pay"), veM);

    // ---- «Ya pagué» ----
    const plan = ve.j.plans[0];
    const pay = (t, method, over) => call(t, "POST", "/api/subscription/payments", { plan_code: plan.code, method, reference: "QA-REF-" + Math.random().toString(36).slice(2, 8), paid_amount: plan.price_usd, ...over });
    ok("Colombia con pago móvil → 422", (await pay(tCo, "pago_movil")).s === 422);
    ok("Colombia con Zinli → 422", (await pay(tCo, "zinli")).s === 422);
    const okPay = await pay(tCo, "binance_pay");
    const ppPay = await pay(tCo, "paypal");
    ok("Colombia con PayPal → 201", ppPay.s === 201 && ppPay.j.method === "paypal" && ppPay.j.expected_currency === "USD", ppPay);
    ok("Colombia con Binance Pay → 201", okPay.s === 201 && okPay.j.method === "binance_pay" && okPay.j.expected_currency === "USD", okPay);
    ok("Colombia: Binance Pay espera el precio en USD", Number(okPay.j.expected_amount) === Number(plan.price_usd), okPay.j);
    ok("Venezuela con Zinli → 201", (await pay(tVe, "zinli")).s === 201);
  } finally {
    server.kill();
    await cleanup();
    await pool.end();
  }
  console.log(`\n${pass} correctas, ${fail} con fallo`);
  process.exit(fail ? 1 : 0);
}
main().catch(async (e) => {
  console.error(e);
  await cleanup().catch(() => {});
  process.exit(1);
});
