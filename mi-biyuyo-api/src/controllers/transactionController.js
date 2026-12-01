const pool = require("../config/database");
const { spawnNextRecurrence } = require("../utils/recurrence");
const {
  convertToAll,
  toUsd,
  toUsdFor,
  convertFor,
  factorOf,
} = require("../utils/currencyConverter");
const { getUserCtx } = require("../utils/userContext");
const { cleanQuantity } = require("../utils/quantity");
const { cleanFee, insertFee, fail: feeFail } = require("../utils/bankFees");
const { getPlanState, need, needOpenEntity } = require("../utils/subscription");

// Tipos de categoría que son deudas (por cobrar = loan_given, por pagar = debt)
const DEBT_TYPES = ["loan_given", "debt"];

exports.list = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const {
      type,
      category_id,
      status,
      date_from,
      date_to,
      limit = 50,
      offset = 0,
    } = req.query;

    let where = "WHERE t.user_id = $1";
    const params = [userId];
    let idx = 2;

    if (type) {
      where += ` AND c.type = $${idx++}`;
      params.push(type);
    }
    if (category_id) {
      where += ` AND t.category_id = $${idx++}`;
      params.push(category_id);
    }
    if (status) {
      where += ` AND t.status = $${idx++}`;
      params.push(status);
    }
    if (date_from) {
      where += ` AND t.date >= $${idx++}`;
      params.push(date_from);
    }
    if (date_to) {
      where += ` AND t.date <= $${idx++}`;
      params.push(date_to);
    }

    const { rows } = await pool.query(
      `SELECT t.*, c.name AS category_name, c.type AS category_type,
              c.macro_type, c.icon AS category_icon, c.color AS category_color,
              COALESCE(SUM(tp.amount_usd), 0)     AS paid_usd,
              COALESCE(SUM(tp.amount_ves), 0)     AS paid_ves,
              COALESCE(SUM(tp.amount_binance), 0) AS paid_binance
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       LEFT JOIN transaction_payments tp ON tp.transaction_id = t.id
       ${where}
       GROUP BY t.id, c.name, c.type, c.macro_type, c.icon, c.color
       ORDER BY t.date DESC, t.created_at DESC
       LIMIT $${idx++} OFFSET $${idx++}`,
      [...params, parseInt(limit), parseInt(offset)],
    );

    const { rows: countRows } = await pool.query(
      `SELECT COUNT(*) FROM transactions t LEFT JOIN categories c ON c.id = t.category_id ${where}`,
      params.slice(0, idx - 3),
    );

    res.json({ data: rows, total: parseInt(countRows[0].count) });
  } catch (err) {
    next(err);
  }
};

exports.get = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT t.*, c.name AS category_name, c.type AS category_type,
              c.macro_type, c.icon AS category_icon, c.color AS category_color,
              COALESCE(SUM(tp.amount_usd), 0)     AS paid_usd,
              COALESCE(SUM(tp.amount_ves), 0)     AS paid_ves,
              COALESCE(SUM(tp.amount_binance), 0) AS paid_binance
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       LEFT JOIN transaction_payments tp ON tp.transaction_id = t.id
       WHERE t.id = $1 AND t.user_id = $2
       GROUP BY t.id, c.name, c.type, c.macro_type, c.icon, c.color`,
      [req.params.id, req.user.id],
    );
    if (!rows.length)
      return res.status(404).json({ error: "Transacción no encontrada" });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
};

async function assertEntity(userId, entityId) {
  if (!entityId) return null;
  const { rows } = await pool.query(
    `SELECT id FROM entities WHERE id = $1 AND user_id = $2`,
    [entityId, userId],
  );
  if (!rows.length) {
    const err = new Error("Entidad no encontrada");
    err.status = 404;
    throw err;
  }
  return entityId;
}

async function getEntity(userId, entityId) {
  const { rows } = await pool.query(
    `SELECT id, currency FROM entities WHERE id = $1 AND user_id = $2`,
    [entityId, userId],
  );
  if (!rows.length) throw feeFail(404, "Entidad no encontrada");
  return rows[0];
}

async function replaceItems(client, transactionId, items, currency, ctx) {
  await client.query(
    `DELETE FROM transaction_items WHERE transaction_id = $1`,
    [transactionId],
  );
  for (const it of items || []) {
    const name = String(it.name || "").trim();
    if (!name) continue;
    const amt = parseFloat(it.amount);
    await client.query(
      `INSERT INTO transaction_items (transaction_id, name, amount_usd, quantity) VALUES ($1,$2,$3,$4)`,
      [
        transactionId,
        name,
        amt > 0 ? toUsdFor(amt, currency, ctx) : null,
        cleanQuantity(it.quantity),
      ],
    );
  }
}

// Cuotas (solo por cobrar / por pagar): 2 a 24 cuotas cada 7, 15 o 30 días. Sin cuotas = null.
const INSTALLMENT_DAYS = [7, 15, 30];
function cleanInstallments(count, days, isDebt) {
  const n = parseInt(count);
  if (!isDebt || !(n >= 2)) return { installments: null, installment_days: null };
  const d = parseInt(days);
  if (n > 24 || !INSTALLMENT_DAYS.includes(d)) {
    const err = new Error("Cuotas inválidas: de 2 a 24, cada 7, 15 o 30 días");
    err.status = 422;
    throw err;
  }
  return { installments: n, installment_days: d };
}

exports.create = async (req, res, next) => {
  const client = await pool.connect();
  try {
    const {
      category_id,
      amount,
      currency,
      description,
      date,
      counterpart_name,
      notes,
      entity_id,
      cash,
      due_date,
      installments,
      installment_days,
      down_payment,
      down_entity_id,
      recurring,
      items,
      receipt_name,
      receipt_data,
    } = req.body;
    if (!amount || !currency)
      return res
        .status(422)
        .json({ error: "amount y currency son requeridos" });

    const ctx = await getUserCtx(req.user.id);
    const converted = convertFor(amount, currency, ctx);
    await assertEntity(req.user.id, entity_id);

    // ¿La categoría es de por cobrar / por pagar? ¿Es una categoría propia?
    let isDebtCat = false;
    let isExpenseCat = false;
    let isLoanCat = false; // Por cobrar (préstamo): con dinero que sale de una entidad lleva comisión
    let ownCat = false;
    if (category_id) {
      const { rows: cat } = await client.query(
        `SELECT type, user_id FROM categories WHERE id = $1 AND (user_id = $2 OR user_id IS NULL)`,
        [category_id, req.user.id],
      );
      isDebtCat = cat.length > 0 && DEBT_TYPES.includes(cat[0].type);
      isExpenseCat = cat.length > 0 && cat[0].type === "expense";
      isLoanCat = cat.length > 0 && cat[0].type === "loan_given";
      ownCat = cat.length > 0 && cat[0].user_id !== null;
    }

    // Reglas del plan (402 PLAN_REQUIRED): deudas, categorías propias, ítems, recibos y entidades bloqueadas
    const plan = await getPlanState(req.user.id);
    if (isDebtCat) need(plan, "debts");
    if (ownCat) need(plan, "custom_categories");
    if (Array.isArray(items) && items.length) need(plan, "items");
    if (receipt_name || receipt_data) need(plan, "receipts");
    needOpenEntity(plan, entity_id);
    const inst = cleanInstallments(installments, installment_days, isDebtCat);

    // Comisión bancaria (gastos y préstamos por cobrar con dinero que sale): sale de la misma entidad. Premium.
    const fee = cleanFee(req.body.fee, ctx.mode);
    let feeEntity = null;
    if (fee) {
      if (!(isExpenseCat || (isLoanCat && cash !== false)))
        throw feeFail(422, "La comisión solo aplica a los gastos y a los préstamos por cobrar con dinero que sale de una entidad");
      if (!entity_id) throw feeFail(422, "Elige la entidad para registrar la comisión");
      need(plan, "fees");
      feeEntity = await getEntity(req.user.id, entity_id);
    }

    // Inicial: solo con cuotas. Es menor que el total y sale de una entidad; se guarda como un abono
    const down = parseFloat(down_payment) > 0 ? parseFloat(down_payment) : 0;
    if (down) {
      if (!inst.installments)
        return res.status(422).json({ error: "La inicial solo aplica a compras en cuotas" });
      if (down >= parseFloat(amount) - 0.005)
        return res.status(422).json({ error: "La inicial debe ser menor al total" });
      if (!down_entity_id)
        return res.status(422).json({ error: "Elige la entidad de la que sale la inicial" });
      await assertEntity(req.user.id, down_entity_id);
      needOpenEntity(plan, down_entity_id);
    }

    await client.query("BEGIN");
    const { rows } = await client.query(
      `INSERT INTO transactions
         (user_id, category_id, amount, currency, amount_usd, amount_ves, amount_binance,
          description, date, counterpart_name, notes, entity_id, cash, due_date,
          receipt_name, receipt_data, installments, installment_days, recurring, down_payment)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING *`,
      [
        req.user.id,
        category_id || null,
        amount,
        currency,
        converted.amount_usd,
        converted.amount_ves,
        converted.amount_binance,
        description || null,
        date || new Date().toISOString().slice(0, 10),
        counterpart_name || null,
        notes || null,
        entity_id || null,
        cash === false ? false : true,
        due_date || null,
        receipt_name || null,
        receipt_data || null,
        inst.installments,
        inst.installment_days,
        isDebtCat && recurring === true,
        down || null,
      ],
    );
    if (down) {
      const dc = convertFor(down, currency, ctx);
      await client.query(
        `INSERT INTO transaction_payments
           (transaction_id, amount, currency, amount_usd, amount_ves, amount_binance, date, notes, entity_id, rate)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          rows[0].id,
          down,
          currency,
          dc.amount_usd,
          dc.amount_ves,
          dc.amount_binance,
          date || new Date().toISOString().slice(0, 10),
          "Inicial",
          down_entity_id,
          ctx.mode === "single" ? 1 : factorOf(currency, ctx.rates),
        ],
      );
    }
    if (fee)
      await insertFee(client, {
        userId: req.user.id,
        entity: feeEntity,
        transactionId: rows[0].id,
        fee,
        date: date || new Date().toISOString().slice(0, 10),
        rates: ctx.rates,
      });
    await replaceItems(client, rows[0].id, items, currency, ctx);
    await client.query("COMMIT");
    res.status(201).json(rows[0]);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    next(err);
  } finally {
    client.release();
  }
};

/**
 * Tasas con las que se registró el movimiento, deducidas de sus valores guardados.
 * Si alguna no existía en ese momento, se usa la tasa actual de esa moneda.
 */
function originalRates(row, current) {
  const usd = parseFloat(row.amount_usd) || 0;
  const ves = parseFloat(row.amount_ves) || 0;
  const bin = parseFloat(row.amount_binance) || 0;
  const usdToVes = usd > 0 && ves > 0 ? ves / usd : current.usd_to_ves;
  const binFactor = usd > 0 && bin > 0 ? bin / usd : 0; // USDT por 1 USD
  const binToVes =
    binFactor > 0 && parseFloat(usdToVes) > 0
      ? parseFloat(usdToVes) / binFactor
      : current.binance_to_ves;
  return { usd_to_ves: usdToVes, binance_to_ves: binToVes };
}

/** Edita un movimiento conservando las tasas del día en que se registró. */
exports.update = async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { rows: existing } = await client.query(
      `SELECT t.*, c.type AS category_type,
              COALESCE((SELECT SUM(CASE t.currency
                          WHEN 'USD' THEN p.amount_usd
                          WHEN 'VES' THEN p.amount_ves
                          ELSE p.amount_binance END)
                        FROM transaction_payments p WHERE p.transaction_id = t.id), 0) AS paid,
              (SELECT COUNT(*) FROM transaction_payments p WHERE p.transaction_id = t.id) AS pay_count
       FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.id = $1 AND t.user_id = $2`,
      [id, req.user.id],
    );
    if (!existing.length)
      return res.status(404).json({ error: "Transacción no encontrada" });
    const cur = existing[0];
    const has = (k) => Object.prototype.hasOwnProperty.call(req.body, k);
    const b = req.body;

    // Categoría: debe ser del mismo tipo (ingreso, gasto, por cobrar o por pagar)
    let categoryId = cur.category_id;
    if (has("category_id") && b.category_id && b.category_id !== categoryId) {
      const { rows: cat } = await client.query(
        `SELECT id, type FROM categories WHERE id = $1 AND (user_id = $2 OR user_id IS NULL)`,
        [b.category_id, req.user.id],
      );
      if (!cat.length)
        return res.status(404).json({ error: "Categoría no encontrada" });
      if (cur.category_type && cat[0].type !== cur.category_type)
        return res
          .status(422)
          .json({ error: "La categoría debe ser del mismo tipo" });
      categoryId = cat[0].id;
    }

    const isDebt = DEBT_TYPES.includes(cur.category_type);

    // Reglas del plan (402 PLAN_REQUIRED). Lo que ya existía se conserva; lo nuevo exige Premium
    const plan = await getPlanState(req.user.id);
    if (isDebt) need(plan, "debts");
    if (categoryId !== cur.category_id) {
      const { rows: own } = await client.query(
        `SELECT user_id FROM categories WHERE id = $1`,
        [categoryId],
      );
      if (own.length && own[0].user_id !== null) need(plan, "custom_categories");
    }
    if (has("items") && Array.isArray(b.items) && b.items.length) need(plan, "items");
    if (has("receipt_data") && b.receipt_data && b.receipt_data !== cur.receipt_data)
      need(plan, "receipts");
    if (has("entity_id") && b.entity_id && String(b.entity_id) !== String(cur.entity_id))
      needOpenEntity(plan, b.entity_id);

    const amount = has("amount")
      ? parseFloat(b.amount)
      : parseFloat(cur.amount);
    const currency = has("currency") ? b.currency : cur.currency;
    if (!(amount > 0))
      return res.status(422).json({ error: "El monto debe ser mayor a 0" });

    const hasPays = parseInt(cur.pay_count) > 0;
    if (isDebt && hasPays && currency !== cur.currency)
      return res.status(422).json({
        error: "No se puede cambiar la moneda de una deuda que ya tiene abonos",
      });
    const tol = currency === "BINANCE" ? 0.005 : 0.01;
    const paid = parseFloat(cur.paid);
    if (isDebt && amount < paid - tol)
      return res
        .status(422)
        .json({ error: "El monto no puede ser menor a lo ya abonado" });

    // Conversión con las tasas originales del movimiento
    const ctx0 = await getUserCtx(req.user.id);
    // Multi: conserva las tasas del día en que se registró. Single: no hay tasas.
    const ctx =
      ctx0.mode === "single"
        ? ctx0
        : { mode: "multi", rates: originalRates(cur, ctx0.rates) };
    // Monto sin cambios (la columna guarda 2 decimales): se conservan los valores exactos ya guardados
    const same =
      currency === cur.currency &&
      Math.abs(amount - parseFloat(cur.amount)) < 0.005;
    const converted = same
      ? {
          amount_usd: cur.amount_usd,
          amount_ves: cur.amount_ves,
          amount_binance: cur.amount_binance,
        }
      : convertFor(amount, currency, ctx);

    const entityId = has("entity_id")
      ? await assertEntity(req.user.id, b.entity_id)
      : cur.entity_id;
    const value = (k, fallback) => (has(k) ? b[k] || null : fallback);
    const inst = has("installments")
      ? cleanInstallments(b.installments, b.installment_days, isDebt)
      : {
          installments: cur.installments,
          installment_days: cur.installment_days,
        };
    const status = isDebt
      ? parseFloat(amount) - paid <= tol
        ? "paid"
        : "active"
      : cur.status;

    await client.query("BEGIN");
    const { rows } = await client.query(
      `UPDATE transactions SET
         category_id = $1, amount = $2, currency = $3,
         amount_usd = $4, amount_ves = $5, amount_binance = $6,
         description = $7, date = $8, counterpart_name = $9, notes = $10,
         entity_id = $11, cash = $12, due_date = $13, status = $14,
         receipt_name = $15, receipt_data = $16, installments = $17,
         installment_days = $18, recurring = $19,
         down_payment = CASE WHEN $17::int IS NULL THEN NULL ELSE down_payment END,
         updated_at = NOW()
       WHERE id = $20 RETURNING *`,
      [
        categoryId,
        amount,
        currency,
        converted.amount_usd,
        converted.amount_ves,
        converted.amount_binance,
        value("description", cur.description),
        value("date", cur.date),
        value("counterpart_name", cur.counterpart_name),
        value("notes", cur.notes),
        entityId,
        has("cash") ? b.cash !== false : cur.cash,
        value("due_date", cur.due_date),
        status,
        has("receipt_name") ? b.receipt_name || null : cur.receipt_name,
        has("receipt_data") ? b.receipt_data || null : cur.receipt_data,
        inst.installments,
        inst.installment_days,
        isDebt && (has("recurring") ? b.recurring === true : cur.recurring),
        id,
      ],
    );
    // Comisión (gastos y préstamos por cobrar con dinero que sale): se reemplaza si llega `fee`; si no llega,
    // sigue a la fecha y se quita si cambió la entidad (o si el préstamo dejó de mover dinero)
    const feeOk =
      cur.category_type === "expense" ||
      (cur.category_type === "loan_given" && (has("cash") ? b.cash !== false : cur.cash !== false));
    if (cur.category_type === "loan_given" && !feeOk) {
      if (has("fee") && cleanFee(b.fee, ctx.mode))
        throw feeFail(422, "La comisión solo aplica cuando el dinero sale de una entidad");
      await client.query(`DELETE FROM bank_fees WHERE transaction_id = $1`, [id]);
    }
    if (feeOk) {
      if (has("fee")) {
        const fee = cleanFee(b.fee, ctx.mode);
        await client.query(`DELETE FROM bank_fees WHERE transaction_id = $1`, [id]);
        if (fee) {
          if (!entityId) throw feeFail(422, "Elige la entidad para registrar la comisión");
          need(plan, "fees");
          await insertFee(client, {
            userId: req.user.id,
            entity: await getEntity(req.user.id, entityId),
            transactionId: id,
            fee,
            date: rows[0].date,
            rates: ctx.rates,
          });
        }
      } else if (String(entityId) !== String(cur.entity_id)) {
        await client.query(`DELETE FROM bank_fees WHERE transaction_id = $1`, [id]);
      } else {
        await client.query(`UPDATE bank_fees SET date = $2 WHERE transaction_id = $1`, [id, rows[0].date]);
      }
    }
    if (has("items")) await replaceItems(client, id, b.items, currency, ctx);
    // Si al editar la deuda quedó saldada y es recurrente, se crea la del mes siguiente
    const next =
      isDebt && status === "paid" && cur.status !== "paid"
        ? await spawnNextRecurrence(client, req.user.id, id)
        : null;
    await client.query("COMMIT");
    res.json(next ? { ...rows[0], next_recurrence: next } : rows[0]);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    next(err);
  } finally {
    client.release();
  }
};

exports.remove = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `DELETE FROM transactions WHERE id = $1 AND user_id = $2 RETURNING id`,
      [req.params.id, req.user.id],
    );
    if (!rows.length)
      return res.status(404).json({ error: "Transacción no encontrada" });
    res.json({ message: "Transacción eliminada" });
  } catch (err) {
    next(err);
  }
};
