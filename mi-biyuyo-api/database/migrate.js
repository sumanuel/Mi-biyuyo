require("../src/config/loadEnv");
const pool = require("../src/config/database");

async function migrate() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id            SERIAL PRIMARY KEY,
        name          VARCHAR(100) NOT NULL,
        email         VARCHAR(255) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        avatar_color  VARCHAR(7)   DEFAULT '#4361EE',
        theme_preference VARCHAR(10) DEFAULT 'light',
        created_at    TIMESTAMPTZ  DEFAULT NOW(),
        updated_at    TIMESTAMPTZ  DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS exchange_rates (
        id              SERIAL PRIMARY KEY,
        user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        usd_to_ves      DECIMAL(15,4) NOT NULL DEFAULT 0,
        binance_to_ves  DECIMAL(15,4) NOT NULL DEFAULT 0,
        source          VARCHAR(20) DEFAULT 'manual',
        fetched_at      TIMESTAMPTZ,
        updated_at      TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(user_id)
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS categories (
        id         SERIAL PRIMARY KEY,
        user_id    INTEGER REFERENCES users(id) ON DELETE CASCADE,
        name       VARCHAR(100) NOT NULL,
        type       VARCHAR(20)  NOT NULL,
        macro_type VARCHAR(20),
        icon       VARCHAR(50)  DEFAULT 'ellipse',
        color      VARCHAR(7)   DEFAULT '#4361EE',
        parent_id  INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        is_default BOOLEAN DEFAULT FALSE,
        sort_order INTEGER DEFAULT 0,
        active     BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS transactions (
        id               SERIAL PRIMARY KEY,
        user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        category_id      INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        amount           DECIMAL(15,2) NOT NULL,
        currency         VARCHAR(10)   NOT NULL,
        amount_usd       DECIMAL(15,4),
        amount_ves       DECIMAL(15,4),
        amount_binance   DECIMAL(15,4),
        description      VARCHAR(255),
        date             DATE NOT NULL DEFAULT CURRENT_DATE,
        counterpart_name VARCHAR(100),
        status           VARCHAR(20) DEFAULT 'active',
        notes            TEXT,
        created_at       TIMESTAMPTZ DEFAULT NOW(),
        updated_at       TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS transaction_payments (
        id             SERIAL PRIMARY KEY,
        transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
        amount         DECIMAL(15,2) NOT NULL,
        currency       VARCHAR(10)   NOT NULL,
        amount_usd     DECIMAL(15,4),
        amount_ves     DECIMAL(15,4),
        amount_binance DECIMAL(15,4),
        date           DATE NOT NULL DEFAULT CURRENT_DATE,
        notes          VARCHAR(255),
        created_at     TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id         SERIAL PRIMARY KEY,
        user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash VARCHAR(255) NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        used_at    TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // Indexes for common queries
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_transactions_user_date    ON transactions(user_id, date DESC)`,
    );
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_transactions_user_status  ON transactions(user_id, status)`,
    );
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_categories_user_type      ON categories(user_id, type)`,
    );
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_payments_transaction      ON transaction_payments(transaction_id)`,
    );

    // ── v2: entidades, transferencias, ítems y campos nuevos (idempotente) ──
    await client.query(`
      CREATE TABLE IF NOT EXISTS entities (
        id           SERIAL PRIMARY KEY,
        user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name         VARCHAR(100) NOT NULL,
        kind         VARCHAR(20)  NOT NULL DEFAULT 'banco',
        currency     VARCHAR(3)   NOT NULL DEFAULT 'usd',
        initial_usd  DECIMAL(15,4) NOT NULL DEFAULT 0,
        payment_type VARCHAR(10)  NOT NULL DEFAULT 'none',
        payment_data JSONB        NOT NULL DEFAULT '[]',
        alert_usd    DECIMAL(15,4),
        created_at   TIMESTAMPTZ  DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS transfers (
        id             SERIAL PRIMARY KEY,
        user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        from_entity_id INTEGER NOT NULL REFERENCES entities(id) ON DELETE RESTRICT,
        to_entity_id   INTEGER NOT NULL REFERENCES entities(id) ON DELETE RESTRICT,
        amount_usd     DECIMAL(15,4) NOT NULL,
        fee_usd        DECIMAL(15,4) NOT NULL DEFAULT 0,
        currency       VARCHAR(10)   NOT NULL DEFAULT 'USD',
        date           DATE NOT NULL DEFAULT CURRENT_DATE,
        created_at     TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS transaction_items (
        id             SERIAL PRIMARY KEY,
        transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
        name           VARCHAR(100) NOT NULL,
        amount_usd     DECIMAL(15,4)
      )
    `);
    await client.query(
      `ALTER TABLE categories ADD COLUMN IF NOT EXISTS code VARCHAR(30)`,
    );
    await client.query(
      `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS entity_id INTEGER REFERENCES entities(id) ON DELETE SET NULL`,
    );
    await client.query(
      `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS cash BOOLEAN NOT NULL DEFAULT TRUE`,
    );
    await client.query(
      `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS due_date DATE`,
    );
    await client.query(
      `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS receipt_name VARCHAR(120)`,
    );
    await client.query(
      `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS receipt_data TEXT`,
    );
    await client.query(
      `ALTER TABLE transaction_payments ADD COLUMN IF NOT EXISTS entity_id INTEGER REFERENCES entities(id) ON DELETE SET NULL`,
    );
    await client.query(
      `ALTER TABLE transaction_payments ADD COLUMN IF NOT EXISTS rate DECIMAL(15,4)`,
    );
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_entities_user ON entities(user_id)`,
    );
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_transfers_user ON transfers(user_id, date DESC)`,
    );
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_items_transaction ON transaction_items(transaction_id)`,
    );

    // ── v3: valores históricos (tasa del día) y saldo inicial en la moneda de la entidad ──
    await client.query(
      `ALTER TABLE transfers ADD COLUMN IF NOT EXISTS amount_ves DECIMAL(15,4)`,
    );
    await client.query(
      `ALTER TABLE transfers ADD COLUMN IF NOT EXISTS amount_binance DECIMAL(15,4)`,
    );
    await client.query(
      `ALTER TABLE transfers ADD COLUMN IF NOT EXISTS fee_ves DECIMAL(15,4)`,
    );
    await client.query(
      `ALTER TABLE transfers ADD COLUMN IF NOT EXISTS fee_binance DECIMAL(15,4)`,
    );
    await client.query(
      `ALTER TABLE entities ADD COLUMN IF NOT EXISTS initial_amount DECIMAL(15,4)`,
    );
    // Relleno de datos anteriores con la tasa vigente del usuario (aproximación única)
    await client.query(`
      UPDATE transfers t SET
        amount_ves     = COALESCE(t.amount_ves,     t.amount_usd * r.usd_to_ves),
        fee_ves        = COALESCE(t.fee_ves,        t.fee_usd    * r.usd_to_ves),
        amount_binance = COALESCE(t.amount_binance, CASE WHEN r.binance_to_ves > 0 THEN t.amount_usd * r.usd_to_ves / r.binance_to_ves END),
        fee_binance    = COALESCE(t.fee_binance,    CASE WHEN r.binance_to_ves > 0 THEN t.fee_usd    * r.usd_to_ves / r.binance_to_ves END)
      FROM exchange_rates r
      WHERE r.user_id = t.user_id AND (t.amount_ves IS NULL OR t.fee_ves IS NULL)
    `);
    await client.query(`
      UPDATE entities e SET initial_amount = CASE WHEN e.currency = 'usd' THEN e.initial_usd
                                                   ELSE e.initial_usd * COALESCE(
                                                     (SELECT usd_to_ves FROM exchange_rates r WHERE r.user_id = e.user_id), 0) END
      WHERE e.initial_amount IS NULL
    `);

    // ── v4: corrige valores USDT guardados con la fórmula anterior (Binance como bolívares) ──
    // Señal: amount_binance > 5 × amount_usd (con la fórmula correcta ronda 1×). Se reconstruyen
    // las tasas del día con los propios valores guardados; es idempotente.
    for (const tbl of ["transactions", "transaction_payments"]) {
      // Registros en USD o VES: solo estaba mal amount_binance
      await client.query(`
        UPDATE ${tbl} SET amount_binance = amount_ves * amount_usd / amount_binance
        WHERE currency <> 'BINANCE' AND amount_usd > 0 AND amount_ves > 0
          AND amount_binance > amount_usd * 5
      `);
      // Registros en USDT: también estaba mal el valor en USD y en VES
      await client.query(`
        UPDATE ${tbl} SET
          amount_usd     = amount * amount / amount_ves,
          amount_ves     = amount * amount / amount_usd,
          amount_binance = amount
        WHERE currency = 'BINANCE' AND amount_usd > 0 AND amount_ves > 0
          AND amount_binance > amount_usd * 5
      `);
    }
    await client.query(`
      UPDATE transaction_payments SET rate = amount_binance / amount_usd
      WHERE currency = 'BINANCE' AND amount_usd > 0 AND rate > 5
    `);

    // ── v5: entidades que no suman a "Mi saldo" ──
    await client.query(
      `ALTER TABLE entities ADD COLUMN IF NOT EXISTS include_in_balance BOOLEAN NOT NULL DEFAULT TRUE`,
    );

    // ── v6: entidades en USDT (la columna currency admitía solo 3 caracteres) ──
    await client.query(
      `ALTER TABLE entities ALTER COLUMN currency TYPE VARCHAR(10)`,
    );

    // ── v7: verificación del correo con código ──
    // Los usuarios que ya existían quedan verificados; los nuevos deberán verificar.
    const { rows: hasCol } = await client.query(
      `SELECT 1 FROM information_schema.columns
       WHERE table_name = 'users' AND column_name = 'email_verified'`,
    );
    if (!hasCol.length) {
      await client.query(
        `ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT false`,
      );
      await client.query(`UPDATE users SET email_verified = true`);
    }
    await client.query(`
      CREATE TABLE IF NOT EXISTS email_verification_codes (
        id         SERIAL PRIMARY KEY,
        user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        code_hash  VARCHAR(64) NOT NULL,
        expires_at TIMESTAMP NOT NULL,
        attempts   INTEGER NOT NULL DEFAULT 0,
        used_at    TIMESTAMP,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_email_codes_user ON email_verification_codes(user_id, created_at DESC)`,
    );

    // ── v8: los códigos sirven para verificar el correo ('verify') o recuperar la contraseña ('reset') ──
    await client.query(
      `ALTER TABLE email_verification_codes ADD COLUMN IF NOT EXISTS purpose VARCHAR(20) NOT NULL DEFAULT 'verify'`,
    );

    // ── v9: orden de las categorías elegido por cada usuario ──
    await client.query(`
      CREATE TABLE IF NOT EXISTS category_order (
        user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
        position    INTEGER NOT NULL,
        PRIMARY KEY (user_id, category_id)
      )
    `);

    // ── orden de las entidades elegido por cada usuario (NULL = al final, por id) ──
    await client.query(
      `ALTER TABLE entities ADD COLUMN IF NOT EXISTS sort_order INTEGER`,
    );

    // ── cuotas en por cobrar / por pagar: nº de cuotas y cada cuántos días (NULL = sin cuotas).
    //    due_date pasa a ser la fecha de la primera cuota ──
    await client.query(`
      ALTER TABLE transactions
        ADD COLUMN IF NOT EXISTS installments     INTEGER,
        ADD COLUMN IF NOT EXISTS installment_days INTEGER
    `);

    // ── inicial de una compra a cuotas: monto (en la moneda de la deuda) pagado al registrarla.
    //    Se guarda además como un abono; las cuotas se reparten sobre (monto − inicial) ──
    await client.query(
      `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS down_payment DECIMAL(15,2)`,
    );

    // ── comisiones bancarias: reglas por entidad (pago móvil / transferencia) y las comisiones
    //    cobradas en un gasto o en un pago de por pagar (se borran junto con su movimiento) ──
    await client.query(
      `ALTER TABLE entities ADD COLUMN IF NOT EXISTS fee_rules JSONB`,
    );
    await client.query(`
      CREATE TABLE IF NOT EXISTS bank_fees (
        id              SERIAL PRIMARY KEY,
        user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        entity_id       INTEGER NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
        transaction_id  INTEGER REFERENCES transactions(id) ON DELETE CASCADE,
        payment_id      INTEGER REFERENCES transaction_payments(id) ON DELETE CASCADE,
        method          VARCHAR(20) NOT NULL,
        amount          DECIMAL(15,2) NOT NULL,
        currency        VARCHAR(10) NOT NULL,
        amount_usd      DECIMAL(15,4) NOT NULL DEFAULT 0,
        amount_ves      DECIMAL(15,4) NOT NULL DEFAULT 0,
        amount_binance  DECIMAL(15,4) NOT NULL DEFAULT 0,
        date            DATE NOT NULL,
        created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
        CHECK ((transaction_id IS NOT NULL) <> (payment_id IS NOT NULL))
      )
    `);
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_bank_fees_user ON bank_fees(user_id, date)`,
    );

    // ── panel de administración: cuentas de administrador (contraseña con hash) y registro de actividad ──
    await client.query(`
      CREATE TABLE IF NOT EXISTS admin_users (
        id             SERIAL PRIMARY KEY,
        email          VARCHAR(255) NOT NULL UNIQUE,
        name           VARCHAR(100) NOT NULL,
        password_hash  TEXT,
        active         BOOLEAN NOT NULL DEFAULT TRUE,
        created_at     TIMESTAMP NOT NULL DEFAULT NOW(),
        last_login_at  TIMESTAMP,
        created_by     VARCHAR(255)
      )
    `);
    // Sin contraseña al darse de alta: la crea cada administrador con un código que llega a su correo
    await client.query(`ALTER TABLE admin_users ALTER COLUMN password_hash DROP NOT NULL`);
    await client.query(`
      ALTER TABLE admin_users
        ADD COLUMN IF NOT EXISTS reset_code_hash     TEXT,
        ADD COLUMN IF NOT EXISTS reset_expires_at   TIMESTAMP,
        ADD COLUMN IF NOT EXISTS reset_attempts     INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS reset_sent_at      TIMESTAMP,
        ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMP
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS admin_log (
        id           SERIAL PRIMARY KEY,
        admin_email  VARCHAR(255) NOT NULL,
        action       VARCHAR(160) NOT NULL,
        detail       TEXT,
        ip           VARCHAR(64),
        ok           BOOLEAN NOT NULL DEFAULT TRUE,
        created_at   TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_admin_log_created ON admin_log(created_at DESC)`,
    );

    // ── deudas recurrentes: al saldarse se crea la del mes siguiente (recurrence_source = la que la originó) ──
    await client.query(`
      ALTER TABLE transactions
        ADD COLUMN IF NOT EXISTS recurring         BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS recurrence_source INTEGER REFERENCES transactions(id) ON DELETE SET NULL
    `);
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_transactions_recurrence ON transactions(recurrence_source)`,
    );

    // ── gastos planificados: plantillas reutilizables con ítems (no afectan saldos hasta registrarlas) ──
    await client.query(`
      CREATE TABLE IF NOT EXISTS planned_expenses (
        id           SERIAL PRIMARY KEY,
        user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name         VARCHAR(120) NOT NULL,
        category_id  INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        planned_date DATE,
        amount       DECIMAL(15,2),
        currency     VARCHAR(10),
        notes        TEXT,
        created_at   TIMESTAMPTZ DEFAULT NOW(),
        updated_at   TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS planned_expense_items (
        id       SERIAL PRIMARY KEY,
        plan_id  INTEGER NOT NULL REFERENCES planned_expenses(id) ON DELETE CASCADE,
        name     VARCHAR(100) NOT NULL,
        amount   DECIMAL(15,2),
        position INTEGER NOT NULL DEFAULT 0
      )
    `);
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_planned_user ON planned_expenses(user_id)`,
    );
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_planned_items_plan ON planned_expense_items(plan_id)`,
    );

    // ── categorías ocultas por usuario: no salen en «Nuevo movimiento» (la categoría y sus movimientos siguen) ──
    await client.query(`
      CREATE TABLE IF NOT EXISTS category_hidden (
        user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
        PRIMARY KEY (user_id, category_id)
      )
    `);

    // ── cantidad de cada ítem (detalle de compras y gastos planificados); por defecto 1 ──
    await client.query(
      `ALTER TABLE transaction_items ADD COLUMN IF NOT EXISTS quantity DECIMAL(12,3)`,
    );
    await client.query(
      `ALTER TABLE planned_expense_items ADD COLUMN IF NOT EXISTS quantity DECIMAL(12,3)`,
    );
    // Los ítems sin cantidad (anteriores a esta función) pasan a cantidad 1, y los nuevos arrancan en 1
    for (const tbl of ["transaction_items", "planned_expense_items"]) {
      await client.query(`ALTER TABLE ${tbl} ALTER COLUMN quantity SET DEFAULT 1`);
      await client.query(`UPDATE ${tbl} SET quantity = 1 WHERE quantity IS NULL`);
    }

    // ── v10: país y modo del usuario (los existentes quedan como Venezuela / multi) ──
    await client.query(
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS country VARCHAR(2) NOT NULL DEFAULT 'VE'`,
    );
    await client.query(
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS mode VARCHAR(10) NOT NULL DEFAULT 'multi'`,
    );
    await client.query(
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS base_currency VARCHAR(3) NOT NULL DEFAULT 'USD'`,
    );

    // ── ajustes de saldo: corrigen el saldo de una entidad sin contar como ingreso ni gasto ──
    // Los montos van con signo (+ suma, - resta); `amount` está en la moneda de la entidad
    await client.query(`
      CREATE TABLE IF NOT EXISTS balance_adjustments (
        id             SERIAL PRIMARY KEY,
        user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        entity_id      INTEGER NOT NULL REFERENCES entities(id) ON DELETE RESTRICT,
        amount         DECIMAL(15,4) NOT NULL,
        amount_usd     DECIMAL(15,4) NOT NULL,
        amount_ves     DECIMAL(15,4),
        amount_binance DECIMAL(15,4),
        date           DATE NOT NULL DEFAULT CURRENT_DATE,
        note           VARCHAR(255),
        created_at     TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_adjustments_user ON balance_adjustments(user_id, date DESC)`,
    );
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_adjustments_entity ON balance_adjustments(entity_id)`,
    );

    // ── entidades archivadas: dejan de sumar a Mi saldo y de salir al registrar, pero conservan su historial ──
    await client.query(
      `ALTER TABLE entities ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ`,
    );

    // ── suscripción: plan Gratis / Premium (ver docs/SUSCRIPCION-PLAN.md) ──
    // El plan no se guarda: se calcula con estas fechas (premium_until futuro → premium;
    // trial_ends_at futuro → prueba; si no → gratis). trial_days_granted = días de prueba que
    // recibió (NULL = aún no empezó su prueba).
    await client.query(`
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS trial_ends_at     TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS premium_until     TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS trial_days_granted INTEGER
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS subscription_plans (
        code       VARCHAR(20) PRIMARY KEY,
        name       VARCHAR(40) NOT NULL,
        price_usd  DECIMAL(10,2) NOT NULL,
        days       INTEGER NOT NULL,
        active     BOOLEAN NOT NULL DEFAULT TRUE,
        sort_order INTEGER NOT NULL DEFAULT 0
      )
    `);
    await client.query(`
      INSERT INTO subscription_plans (code, name, price_usd, days, sort_order) VALUES
        ('monthly', 'Mensual', 2.50, 30, 1),
        ('annual',  'Anual',  20.00, 365, 2)
      ON CONFLICT (code) DO NOTHING
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS subscription_payments (
        id            SERIAL PRIMARY KEY,
        user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        plan_code     VARCHAR(20) NOT NULL REFERENCES subscription_plans(code),
        amount_usd    DECIMAL(10,2) NOT NULL,
        method        VARCHAR(30) NOT NULL,
        reference     VARCHAR(80),
        paid_amount   DECIMAL(15,4),
        paid_currency VARCHAR(10),
        rate_used     DECIMAL(15,4),
        proof_data    TEXT,
        status        VARCHAR(10) NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending','approved','rejected')),
        reject_reason VARCHAR(255),
        requested_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        reviewed_at   TIMESTAMPTZ
      )
    `);
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_sub_payments_user ON subscription_payments(user_id, requested_at DESC)`,
    );
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_sub_payments_status ON subscription_payments(status)`,
    );
    await client.query(`
      CREATE TABLE IF NOT EXISTS redeem_codes (
        id         SERIAL PRIMARY KEY,
        code       VARCHAR(40) NOT NULL UNIQUE,
        plan_code  VARCHAR(20) REFERENCES subscription_plans(code),
        days       INTEGER,
        used_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
        used_at    TIMESTAMPTZ,
        expires_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CHECK (plan_code IS NOT NULL OR days IS NOT NULL)
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS payment_receivers (
        id         SERIAL PRIMARY KEY,
        method     VARCHAR(30) NOT NULL,
        label      VARCHAR(80) NOT NULL,
        details    JSONB NOT NULL DEFAULT '[]',
        active     BOOLEAN NOT NULL DEFAULT TRUE,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    // Configuración que se ajusta sin tocar código (clave / valor, con quién y cuándo la cambió)
    await client.query(`
      CREATE TABLE IF NOT EXISTS app_settings (
        key        VARCHAR(60) PRIMARY KEY,
        value      TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_by VARCHAR(80)
      )
    `);
    // trial_days = prueba de un usuario nuevo; trial_days_existing = prueba de los usuarios que ya
    // existían cuando se activó la función (0 = sin prueba)
    await client.query(`
      INSERT INTO app_settings (key, value) VALUES
        ('trial_days', '14'),
        ('trial_days_existing', '14')
      ON CONFLICT (key) DO NOTHING
    `);

    // ── suscripción, fase 3 (pagos): lo que se esperaba cobrar, avisos de vencimiento y referencia única ──
    await client.query(`
      ALTER TABLE subscription_payments
        ADD COLUMN IF NOT EXISTS plan_days         INTEGER,
        ADD COLUMN IF NOT EXISTS expected_amount   DECIMAL(15,4),
        ADD COLUMN IF NOT EXISTS expected_currency VARCHAR(10),
        ADD COLUMN IF NOT EXISTS proof_name        VARCHAR(120)
    `);
    // La misma referencia no puede registrarse dos veces con el mismo método (salvo si se rechazó)
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_sub_payments_reference
        ON subscription_payments (method, lower(reference))
        WHERE status <> 'rejected' AND reference IS NOT NULL
    `);
    // Último vencimiento ya avisado por correo (para no repetir el aviso)
    await client.query(`
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS expiry_notice_for TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS trial_notice_for  TIMESTAMPTZ
    `);

    // ── anuncios para todos los usuarios (campanita de la app), desde /admin ──
    await client.query(`
      CREATE TABLE IF NOT EXISTS announcements (
        id         SERIAL PRIMARY KEY,
        title      VARCHAR(80)  NOT NULL,
        body       VARCHAR(500) NOT NULL,
        screen     VARCHAR(30),
        audience   VARCHAR(10) NOT NULL DEFAULT 'all',
        starts_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        ends_at    TIMESTAMPTZ,
        active     BOOLEAN NOT NULL DEFAULT TRUE,
        created_by VARCHAR(120),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    // A quién llega: all (todos), free (sin Premium: Gratis y en prueba) o premium (con Premium pagado)
    await client.query(
      `ALTER TABLE announcements ADD COLUMN IF NOT EXISTS audience VARCHAR(10) NOT NULL DEFAULT 'all'`,
    );
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_announcements_window ON announcements (active, starts_at DESC)`,

    );

    await client.query("COMMIT");
    console.log("✅ Migración completada");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("❌ Error en migración:", err);
    process.exit(1);
  } finally {
    client.release();
    pool.end();
  }
}

migrate();
