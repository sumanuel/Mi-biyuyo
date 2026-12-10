import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import { useData } from "../../contexts/DataContext";
import {
  Screen,
  Txt,
  H1,
  Input,
  Card,
  Chip,
  ChipRow,
  DispTabs,
  MovRow,
  Empty,
  Button,
} from "../../components/ui";
import PeriodBar from "../../components/PeriodBar";
import { usePeriod } from "../../contexts/PeriodContext";
import { META, byRecent, feed } from "../../utils/ledger";
import { fullDate } from "../../utils/money";
import { itemKey, textHas } from "../../utils/text";
import { go } from "../../navigation/helpers";

const FILTERS = [
  ["all", "Todos"],
  ["ingreso", "Ingresos"],
  ["gasto", "Gastos"],
  ["cobrar", "Por cobrar"],
  ["pagar", "Por pagar"],
];
const PAGE = 25;

export default function HistoryScreen({ navigation, route }) {
  const { colors } = useTheme();
  const { model, dv, disp, saldoMode } = useData();
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const {
    period: { from, to },
  } = usePeriod();
  useEffect(() => setLimit(PAGE), [from, to]);

  // Desde el resumen de Inicio: tipo ya elegido (el período es el global)
  useEffect(() => {
    const p = route.params;
    if (!p?.filter) return;
    setFilter(p.filter);
    setQ("");
    setLimit(PAGE);
  }, [route.params?.filter, route.params?.ts]);

  // La búsqueda ignora tildes y mayúsculas; los ítems además ignoran el plural («jamones» encuentra «Jamón»)
  const qk = itemKey(q);
  const matchQ = (m) =>
    !q.trim() ||
    textHas([m.title, m.cat.name, m.person || ""].join(" "), q) ||
    m.items.some((i) => textHas(i.name, q) || itemKey(i.name).includes(qk));
  const sorted = model.moves.slice().sort(byRecent);
  const byType = (
    filter === "all" ? sorted : sorted.filter((m) => m.type === filter)
  ).filter(matchQ);
  const fl = byType.filter((m) => m.date >= from && m.date <= to);
  // Historial: valores del día de cada movimiento, en la moneda elegida
  // Abonos de deudas a crédito que cuentan como ingreso/gasto en este filtro
  const extra = model
    .payFlowsIn(from, to)
    .filter((f) => filter === "all" || f.type === filter)
    .filter((f) => ["all", "ingreso", "gasto"].includes(filter))
    .filter(
      (f) =>
        !q.trim() ||
        textHas(
          [f.debt?.title || f.title, f.cat.name, f.debt?.person || ""].join(" "),
          q,
        ),
    );
  const flInc = model.sumIn(fl.concat(extra), "ingreso", disp);
  const flExp = model.sumIn(fl.concat(extra), "gasto", disp);
  const label =
    filter === "all"
      ? "Ingresos menos gastos"
      : "Total " + META[filter].plural.toLowerCase();
  const histVal =
    filter === "all"
      ? flInc - flExp
      : fl.concat(extra).reduce((a, m) => a + m.val[disp], 0);
  const money = (n) => model.fx.money(disp, n);
  // Con gastos y sin ingresos el total sale negativo: se aclara por qué (al buscar no aplica)
  const noIncomeNote =
    filter === "all" && !q.trim() && flInc <= 0.005 && flExp > 0.005;
  const all = feed(
    model,
    // Sin filtrar por fecha: `feed` aplica el período a cada fila y a cada abono, así salen los
    // abonos de deudas creadas antes del período
    byType,
    filter === "all" && !q.trim(),
    dv,
    { from, to },
    saldoMode,
    filter === "all" ? [] : extra,
  );
  const rows = all.slice(0, limit);

  return (
    <Screen pull>
      <H1>Historial de movimientos</H1>
      <Input
        value={q}
        onChangeText={setQ}
        placeholder="Buscar por ítem, categoría o persona"
        accessibilityLabel="Buscar movimientos"
        style={{
          minHeight: 48,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 12,
          backgroundColor: colors.surface,
          paddingHorizontal: 14,
          fontSize: 15,
        }}
      />
      <PeriodBar />
      <DispTabs height={40} />
      <ChipRow scroll>
        {FILTERS.map(([k, l]) => (
          <Chip
            key={k}
            label={l}
            active={filter === k}
            color={k === "all" ? colors.accent : colors[k].strong}
            onPress={() => {
              setFilter(k);
              setLimit(PAGE);
            }}
          />
        ))}
      </ChipRow>

      <Card style={{ gap: 12 }}>
        <View style={{ gap: 2 }}>
          <Txt
            style={{
              fontSize: 12,
              color: colors.textSecondary,
              fontWeight: "600",
            }}
          >
            {label}
          </Txt>
          <Txt style={{ fontSize: 26, fontWeight: "800" }}>
            {(histVal < 0 ? "-" : "") + money(Math.abs(histVal))}
          </Txt>
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt style={{ fontSize: 12, color: colors.textSecondary }}>
              Movimientos
            </Txt>
            <Txt style={{ fontSize: 15, fontWeight: "700" }}>
              {String(all.length)}
            </Txt>
          </View>
          <View style={{ flex: 1.4, gap: 2 }}>
            <Txt style={{ fontSize: 12, color: colors.textSecondary }}>
              Ingresos
            </Txt>
            <Txt
              style={{
                fontSize: 14,
                fontWeight: "700",
                color: colors.ingreso.fg,
              }}
            >
              {money(flInc)}
            </Txt>
          </View>
          <View style={{ flex: 1.4, gap: 2 }}>
            <Txt style={{ fontSize: 12, color: colors.textSecondary }}>
              Gastos
            </Txt>
            <Txt
              style={{
                fontSize: 14,
                fontWeight: "700",
                color: colors.gasto.fg,
              }}
            >
              {money(flExp)}
            </Txt>
          </View>
        </View>
        {noIncomeNote ? (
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

      <View style={{ gap: 8 }}>
        {rows.length === 0 ? (
          <Empty
            text={`No hay movimientos del ${fullDate(from)} al ${fullDate(to)}.`}
          />
        ) : null}
        {rows.map((r) => (
          <MovRow
            key={r.key}
            row={r}
            bordered
            onPress={() => go(navigation, r.nav.name, r.nav.params)}
          />
        ))}
        {all.length > limit ? (
          <Button
            label="Mostrar más"
            outline
            height={46}
            style={{ borderRadius: 14 }}
            onPress={() => setLimit((l) => l + PAGE)}
          />
        ) : null}
      </View>
    </Screen>
  );
}
