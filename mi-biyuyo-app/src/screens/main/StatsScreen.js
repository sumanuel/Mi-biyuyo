import { usePlan } from "../../hooks/usePlan";
import { LockedBlock, PremiumPill } from "../../components/PremiumLock";
import React, { useEffect, useState } from "react";
import { View, TouchableOpacity } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import { useData } from "../../contexts/DataContext";
import { useGuide } from "../../contexts/GuideContext";
import {
  Screen,
  Txt,
  H1,
  Card,
  Tile,
  DispTabs,
  ProgressBar,
  Icon,
  Button,
  OnlyMulti,
} from "../../components/ui";
import {
  addDays,
  compact,
  dayMonth,
  daysBetween,
  fullDate,
  grp,
  maskMoney,
  nTxt,
  parseDate,
} from "../../utils/money";
import PeriodBar from "../../components/PeriodBar";
import { usePeriod } from "../../contexts/PeriodContext";
import { categoryRows, itemAgg } from "../../utils/ledger";
import { qtyText } from "../../utils/text";
import { go } from "../../navigation/helpers";

const WD = ["D", "L", "M", "M", "J", "V", "S"];
const CHART_H = 120;

export default function StatsScreen({ navigation }) {
  const { colors } = useTheme();
  const { model, disp, dv, hideBalance } = useData();
  const { can } = usePlan();
  const full = can("full_stats"); // Gratis: solo Balance, Ahorro/Brecha y Distribución del saldo
  const { fx } = model;
  // Período global de la app (botón «Filtros»)
  const {
    period: { from, to },
  } = usePeriod();
  const [sel, setSel] = useState(null);
  const { markStatsVisited } = useGuide();
  useEffect(() => setSel(null), [from, to]); // la barra tocada era del período anterior
  useEffect(() => {
    markStatsVisited(); // paso 5 de la guía de primeros pasos
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const list = model.moves.filter((m) => m.date >= from && m.date <= to);
  // Ingresos y gastos del período: incluye los abonos de deudas a crédito (cuentan al pagarse)
  const flow = list.concat(model.payFlowsIn(from, to));
  const days = daysBetween(from, to) + 1;
  // Estadísticas: valor del día de cada movimiento, en la moneda elegida
  const dd = (n) => fx.money(disp, n);
  const inc = model.sumIn(flow, "ingreso", disp);
  const exp = model.sumIn(flow, "gasto", disp);
  const net = inc - exp;
  const hasIncome = inc > 0.005; // sin ingresos, el porcentaje de ahorro no significa nada
  const saving = hasIncome ? Math.round(((inc - exp) / inc) * 100) : 0;
  // Saldo real de hoy: no depende del período e incluye los saldos iniciales
  const todayTxt = fx.ready(disp)
    ? fx.money(disp, fx.fromUsd(disp, model.balance))
    : fx.money("usd", model.balance);
  const gap = fx.rate > 0 ? (fx.rateB / fx.rate - 1) * 100 : 0;

  /* ---- barras por tramo ---- */
  const nb = days <= 7 ? days : 6;
  const size = days / nb;
  const acc = Array.from({ length: nb }, () => ({ i: 0, e: 0 }));
  flow.forEach((m) => {
    if (m.type !== "ingreso" && m.type !== "gasto") return;
    const idx = Math.min(nb - 1, Math.floor(daysBetween(from, m.date) / size));
    if (idx < 0) return;
    if (m.type === "ingreso") acc[idx].i += m.val[disp];
    else acc[idx].e += m.val[disp];
  });
  const rawMax = Math.max(1, ...acc.map((b) => Math.max(b.i, b.e)));
  const pow = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const niceMax = [1, 2, 5, 10].map((k) => k * pow).find((v) => v >= rawMax);
  const buckets = acc.map((b, i) => {
    // Etiqueta = primer día del tramo (letra del día si el período es de una semana o menos)
    const dt = parseDate(addDays(from, Math.round(i * size)));
    const px = (v) =>
      v > 0 ? Math.max(3, Math.round((v / niceMax) * CHART_H)) : 0;
    return {
      label: days <= 7 ? WD[dt.getDay()] : dayMonth(dt),
      hi: px(b.i),
      he: px(b.e),
      vi: b.i,
      ve: b.e,
    };
  });
  const readout =
    sel !== null && buckets[sel]
      ? `${buckets[sel].label} · Ingresos ${fx.money(disp, buckets[sel].vi)} · Gastos ${fx.money(disp, buckets[sel].ve)}`
      : "Toca una barra para ver los montos de ese tramo.";

  /* ---- rankings ---- */
  const EXP_TOP = 5;
  const INC_TOP = 3;
  const allExp = categoryRows(flow, "gasto", disp, dd);
  const allInc = categoryRows(flow, "ingreso", disp, dd);
  const topExp = allExp.slice(0, EXP_TOP);
  const topInc = allInc.slice(0, INC_TOP);
  const insight = topExp.length
    ? `${topExp[0].name} es tu mayor gasto: ${topExp[0].pct} del total del período.`
    : "Aún no hay gastos en este período.";

  /* ---- ítems más comprados ---- */
  const aggArr = itemAgg(list, disp);
  const aggMax = aggArr.length && aggArr[0].n > 0 ? aggArr[0].n : 1; // la barra mide las compras
  const itemsMore = aggArr.length > 3;
  const itemsTop = aggArr.slice(0, 3).map((x) => ({
    name: x.name,
    meta: nTxt(x.n, "compra") + " · Cantidad total: " + qtyText(x.qty),
    val: x.total > 0 ? (x.nEst ? "≈ " : "") + dd(x.total) : "Sin monto",
    w: Math.max(4, Math.round((x.n / aggMax) * 100)),
  }));

  /* ---- distribución y deudas ---- */
  // Todas las entidades que suman a Mi saldo (también las que están en negativo)
  const distRaw = model.included
    .map((e) => ({ id: e.id, name: e.name, b: model.entBal(e) }))
    .filter((x) => Math.abs(x.b) > 0.005)
    .sort((a, b) => b.b - a.b);
  const distTotal = distRaw.reduce((a, x) => a + Math.abs(x.b), 0) || 1;
  const distMax = distRaw.reduce((a, x) => Math.max(a, Math.abs(x.b)), 0) || 1;
  const dist = distRaw.map((x) => ({
    id: x.id,
    name: x.name,
    val: dv(x.b),
    neg: x.b < 0,
    pct: Math.round((Math.abs(x.b) / distTotal) * 100) + "%",
    w: Math.max(4, Math.round((Math.abs(x.b) / distMax) * 100)),
  }));
  const cobr = model.moves.filter(
    (m) => m.type === "cobrar" && model.pendOf(m) > 0.005,
  );
  const pag = model.moves.filter(
    (m) => m.type === "pagar" && model.pendOf(m) > 0.005,
  );
  const cobrTot = cobr.reduce((a, m) => a + model.pendOf(m), 0);
  const pagTot = pag.reduce((a, m) => a + model.pendOf(m), 0);
  const pos = cobrTot - pagTot;

  const legend = (color, label) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View
        style={{
          width: 10,
          height: 10,
          borderRadius: 3,
          backgroundColor: color,
        }}
      />
      <Txt style={{ fontSize: 12, color: colors.textSecondary }}>{label}</Txt>
    </View>
  );

  const bars = (rows, tint, barColor, withIcon = true, type = null) =>
    rows.map((r) => (
      <TouchableOpacity
        key={r.key ?? r.id}
        activeOpacity={type ? 0.8 : 1}
        disabled={!type}
        onPress={() =>
          go(navigation, "CategoryMoves", {
            catId: r.key,
            type,
            name: r.name,
            from,
            to,
          })
        }
        accessibilityLabel={type ? `Ver movimientos de ${r.name}` : undefined}
        style={{ gap: 6 }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          {withIcon ? (
            <Tile
              icon={r.icon}
              soft={tint.soft}
              fg={tint.fg}
              size={32}
              radius={10}
              iconSize={18}
            />
          ) : null}
          <Txt
            numberOfLines={1}
            style={{ flex: 1, fontSize: 14, fontWeight: "600" }}
          >
            {r.name}
          </Txt>
          <Txt
            style={{
              fontSize: 14,
              fontWeight: "700",
              color: r.neg ? colors.danger.fg : colors.text,
            }}
          >
            {r.val}
          </Txt>
          <Txt
            style={{
              width: 38,
              textAlign: "right",
              fontSize: 12,
              color: colors.textSecondary,
            }}
          >
            {r.pct}
          </Txt>
        </View>
        <ProgressBar
          height={6}
          pct={r.w}
          color={r.neg ? colors.danger.fg : barColor}
        />
      </TouchableOpacity>
    ));

  const title = (t) => (
    <Txt style={{ fontSize: 15, fontWeight: "700" }}>{t}</Txt>
  );

  return (
    <Screen pull>
      <H1>Estadísticas</H1>
      <PeriodBar />
      <DispTabs height={40} />

      {flow.length === 0 ? (
        <View
          style={{
            padding: 12,
            paddingHorizontal: 14,
            borderRadius: 14,
            backgroundColor: colors.chip,
          }}
        >
          <Txt
            style={{
              fontSize: 13,
              lineHeight: 18,
              color: colors.textSecondary,
            }}
          >
            No hay ingresos ni gastos entre el {fullDate(from)} y el{" "}
            {fullDate(to)}.
          </Txt>
        </View>
      ) : null}

      <Card style={{ gap: 12 }}>
        <View style={{ gap: 2 }}>
          <Txt
            style={{
              fontSize: 12,
              color: colors.textSecondary,
              fontWeight: "600",
            }}
          >
            Ingresos menos gastos
          </Txt>
          <Txt
            style={{ fontSize: 28, fontWeight: "800", letterSpacing: -0.56 }}
          >
            {(net < 0 ? "-" : "") + dd(Math.abs(net))}
          </Txt>
        </View>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1, gap: 3 }}>
            {legend(colors.chartIncome, "Ingresos")}
            <Txt style={{ fontSize: 16, fontWeight: "700" }}>{dd(inc)}</Txt>
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            {legend(colors.chartExpense, "Gastos")}
            <Txt style={{ fontSize: 16, fontWeight: "700" }}>{dd(exp)}</Txt>
          </View>
        </View>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            borderTopWidth: 1,
            borderTopColor: colors.border,
            paddingTop: 12,
          }}
        >
          <Txt style={{ fontSize: 14, fontWeight: "600" }}>Mi saldo hoy</Txt>
          <Txt style={{ fontSize: 16, fontWeight: "800" }}>
            {hideBalance ? maskMoney(todayTxt) : todayTxt}
          </Txt>
        </View>
        {!hasIncome && exp > 0.005 ? (
          <Txt
            style={{
              fontSize: 12,
              lineHeight: 17,
              color: colors.textSecondary,
            }}
          >
            No registraste ingresos en este período. El saldo inicial no cuenta
            como ingreso.
          </Txt>
        ) : null}
      </Card>

      <View style={{ flexDirection: "row", gap: 10 }}>
        <Card pad={14} style={{ flex: 1, gap: 4 }}>
          <Txt
            style={{
              fontSize: 12,
              color: colors.textSecondary,
              fontWeight: "600",
            }}
          >
            Ahorro
          </Txt>
          <Txt style={{ fontSize: 22, fontWeight: "800" }}>
            {hasIncome ? saving + "%" : "—"}
          </Txt>
          <Txt
            style={{
              fontSize: 12,
              lineHeight: 16,
              color: colors.textSecondary,
            }}
          >
            {hasIncome
              ? "de tus ingresos del período"
              : "sin ingresos en el período"}
          </Txt>
        </Card>
        <OnlyMulti>
          <Card pad={14} style={{ flex: 1, gap: 4 }}>
            <Txt
              style={{
                fontSize: 12,
                color: colors.textSecondary,
                fontWeight: "600",
              }}
            >
              Brecha Binance
            </Txt>
            <Txt style={{ fontSize: 22, fontWeight: "800" }}>
              {(gap >= 0 ? "+" : "-") + grp(Math.abs(gap), ".", ",") + "%"}
            </Txt>
            <Txt
              style={{
                fontSize: 12,
                lineHeight: 16,
                color: colors.textSecondary,
              }}
            >
              sobre la tasa BCV
            </Txt>
          </Card>
        </OnlyMulti>
      </View>

      {full ? (
      <Card style={{ gap: 12 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          {title("Flujo del período")}
          <View style={{ flexDirection: "row", gap: 12 }}>
            {legend(colors.chartIncome, "Ingresos")}
            {legend(colors.chartExpense, "Gastos")}
          </View>
        </View>
        <Txt
          style={{
            minHeight: 34,
            fontSize: 13,
            fontWeight: "600",
            lineHeight: 18,
          }}
        >
          {readout}
        </Txt>
        <View style={{ marginLeft: 40, height: CHART_H, marginTop: 4 }}>
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: 1,
              backgroundColor: colors.border,
            }}
          />
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 59,
              height: 1,
              backgroundColor: colors.divider,
            }}
          />
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 119,
              height: 1,
              backgroundColor: colors.divider,
            }}
          />
          {[
            [-7, "0"],
            [52, compact(niceMax / 2)],
            [112, compact(niceMax)],
          ].map(([b, t]) => (
            <Txt
              key={b}
              style={{
                position: "absolute",
                left: -40,
                bottom: b,
                width: 34,
                textAlign: "right",
                fontSize: 10,
                color: colors.textSecondary,
              }}
            >
              {t}
            </Txt>
          ))}
          <View style={{ flexDirection: "row", gap: 4, height: CHART_H }}>
            {buckets.map((b, i) => (
              <TouchableOpacity
                key={i}
                activeOpacity={0.8}
                onPress={() => setSel(sel === i ? null : i)}
                accessibilityLabel={`${b.label}: ingresos ${fx.money(disp, b.vi)}, gastos ${fx.money(disp, b.ve)}`}
                style={{
                  flex: 1,
                  height: CHART_H,
                  flexDirection: "row",
                  alignItems: "flex-end",
                  justifyContent: "center",
                  gap: 3,
                  borderRadius: 6,
                  backgroundColor: sel === i ? colors.selected : "transparent",
                }}
              >
                <View
                  style={{
                    width: 9,
                    height: b.hi,
                    backgroundColor: colors.chartIncome,
                    borderTopLeftRadius: 4,
                    borderTopRightRadius: 4,
                  }}
                />
                <View
                  style={{
                    width: 9,
                    height: b.he,
                    backgroundColor: colors.chartExpense,
                    borderTopLeftRadius: 4,
                    borderTopRightRadius: 4,
                  }}
                />
              </TouchableOpacity>
            ))}
          </View>
        </View>
        <View style={{ marginLeft: 40, flexDirection: "row", gap: 4 }}>
          {buckets.map((b, i) => (
            <Txt
              key={i}
              style={{
                flex: 1,
                textAlign: "center",
                fontSize: 11,
                color: colors.textSecondary,
              }}
            >
              {b.label}
            </Txt>
          ))}
        </View>
      </Card>
      ) : null}

      {full ? (
      <Card style={{ gap: 14 }}>
        {title("Gastos por categoría")}
        <Txt
          style={{
            fontSize: 13,
            lineHeight: 18,
            color: colors.textSecondary,
            marginTop: -8,
          }}
        >
          {insight}
          {topExp.length ? " Toca una categoría para ver sus movimientos." : ""}
        </Txt>
        {bars(topExp, colors.gasto, colors.chartExpense, true, "gasto")}
        {allExp.length > EXP_TOP ? (
          <Button
            label="Ver todas"
            outline
            height={44}
            style={{ borderRadius: 14 }}
            onPress={() => go(navigation, "CategoryRanking", { type: "gasto" })}
          />
        ) : null}
      </Card>
      ) : null}

      {full ? (
      <Card style={{ gap: 14 }}>
        {title("Ingresos por fuente")}
        {topInc.length === 0 ? (
          <Txt style={{ fontSize: 13, color: colors.textSecondary }}>
            Aún no hay ingresos en este período.
          </Txt>
        ) : null}
        {bars(topInc, colors.ingreso, colors.chartIncome, true, "ingreso")}
        {allInc.length > INC_TOP ? (
          <Button
            label="Ver todas"
            outline
            height={44}
            style={{ borderRadius: 14 }}
            onPress={() =>
              go(navigation, "CategoryRanking", { type: "ingreso" })
            }
          />
        ) : null}
      </Card>
      ) : null}

      {full ? (
      <Card style={{ gap: 12 }}>
        {title("Ítems más comprados")}
        <Txt
          style={{
            fontSize: 13,
            lineHeight: 18,
            color: colors.textSecondary,
            marginTop: -6,
          }}
        >
          Del que más compras al que menos. Las compras sin monto se estiman
          con el último precio por unidad (≈). Toca uno para ver las fechas en
          que lo compraste.
        </Txt>
        {itemsTop.map((r) => (
          <TouchableOpacity
            key={r.name}
            activeOpacity={0.8}
            onPress={() =>
              go(navigation, "ItemDates", { name: r.name, from, to })
            }
            accessibilityLabel={`Ver movimientos de ${r.name}`}
            style={{ minHeight: 44, paddingVertical: 4, gap: 6 }}
          >
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
            >
              <View style={{ flex: 1, gap: 1 }}>
                <Txt
                  numberOfLines={1}
                  style={{ fontSize: 14, fontWeight: "600" }}
                >
                  {r.name}
                </Txt>
                <Txt style={{ fontSize: 12, color: colors.textSecondary }}>
                  {r.meta}
                </Txt>
              </View>
              <Txt style={{ fontSize: 14, fontWeight: "700" }}>{r.val}</Txt>
            </View>
            <ProgressBar height={6} pct={r.w} color={colors.chartExpense} />
          </TouchableOpacity>
        ))}
        {itemsMore ? (
          <Button
            label="Ver todos"
            outline
            height={44}
            style={{ borderRadius: 14 }}
            onPress={() => go(navigation, "Items", { from, to })}
          />
        ) : null}
        {itemsTop.length === 0 ? (
          <Txt style={{ fontSize: 13, color: colors.textSecondary }}>
            Aún no hay ítems detallados en este período.
          </Txt>
        ) : null}
      </Card>
      ) : null}

      {!full ? (
        <LockedBlock
          feature="full_stats"
          text="Flujo del período, gastos por categoría, ingresos por fuente, ítems más comprados y por cobrar y por pagar son del plan Premium."
        />
      ) : null}

      <View style={{ gap: 2, marginTop: 6 }}>
        <Txt style={{ fontSize: 16, fontWeight: "800" }}>Situación actual</Txt>
        <Txt style={{ fontSize: 12, color: colors.textSecondary }}>
          Al día de hoy: estas secciones no cambian con el período elegido.
        </Txt>
      </View>

      <Card style={{ gap: 14 }}>
        {title("Distribución del saldo")}
        {bars(dist, colors.neutral, colors.accent, false)}
        {dist.length === 0 ? (
          <Txt style={{ fontSize: 13, color: colors.textSecondary }}>
            Tus entidades no tienen saldo.
          </Txt>
        ) : null}
      </Card>

      {full ? (
      <Card style={{ gap: 12 }}>
        {title("Por cobrar y por pagar")}
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1, gap: 3 }}>
            <Txt style={{ fontSize: 12, color: colors.textSecondary }}>
              Por cobrar
            </Txt>
            <Txt
              style={{
                fontSize: 16,
                fontWeight: "700",
                color: colors.cobrar.fg,
              }}
            >
              {dv(cobrTot)}
            </Txt>
            <Txt style={{ fontSize: 12, color: colors.textSecondary }}>
              {nTxt(cobr.length, "pendiente")}
            </Txt>
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Txt style={{ fontSize: 12, color: colors.textSecondary }}>
              Por pagar
            </Txt>
            <Txt
              style={{
                fontSize: 16,
                fontWeight: "700",
                color: colors.pagar.fg,
              }}
            >
              {dv(pagTot)}
            </Txt>
            <Txt style={{ fontSize: 12, color: colors.textSecondary }}>
              {nTxt(pag.length, "pendiente")}
            </Txt>
          </View>
        </View>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "baseline",
            paddingTop: 10,
            borderTopWidth: 1,
            borderTopColor: colors.divider,
          }}
        >
          <Txt
            style={{
              fontSize: 13,
              color: colors.textSecondary,
              fontWeight: "600",
            }}
          >
            Posición neta
          </Txt>
          <Txt style={{ fontSize: 16, fontWeight: "800" }}>
            {(pos < 0 ? "-" : "+") + dv(Math.abs(pos))}
          </Txt>
        </View>
      </Card>
      ) : null}
    </Screen>
  );
}
