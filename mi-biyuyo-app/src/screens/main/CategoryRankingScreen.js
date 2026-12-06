import React, { useEffect, useState } from "react";
import { TouchableOpacity, View } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import { useData } from "../../contexts/DataContext";
import {
  Screen,
  Header,
  Txt,
  Tile,
  DispTabs,
  ProgressBar,
  Empty,
  Button,
} from "../../components/ui";
import PeriodBar from "../../components/PeriodBar";
import { usePeriod } from "../../contexts/PeriodContext";
import { categoryRows } from "../../utils/ledger";
import { fullDate, nTxt } from "../../utils/money";
import { go } from "../../navigation/helpers";

const PAGE = 30;

/**
 * Todas las categorías de gastos (type "gasto") o de ingresos (type "ingreso") del período, de la que
 * más suma a la que menos. Al tocar una se ven sus movimientos.
 */
export default function CategoryRankingScreen({ navigation, route }) {
  const { colors } = useTheme();
  const { model, disp } = useData();
  const {
    period: { from, to },
  } = usePeriod();
  const type = route.params?.type === "ingreso" ? "ingreso" : "gasto";
  const isExp = type === "gasto";
  const tint = isExp ? colors.gasto : colors.ingreso;
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [from, to]);

  // Mismo cálculo que Estadísticas: movimientos del período y abonos de deudas a crédito
  const flow = model.moves
    .filter((m) => m.date >= from && m.date <= to)
    .concat(model.payFlowsIn(from, to));
  const rows = categoryRows(flow, type, disp, (n) => model.fx.money(disp, n));

  return (
    <Screen data={false} contentStyle={{ paddingTop: 16 }}>
      <Header
        title={isExp ? "Gastos por categoría" : "Ingresos por fuente"}
        onBack={() => navigation.goBack()}
      />
      <PeriodBar />
      <DispTabs height={40} />
      <Txt style={{ fontSize: 13, color: colors.textSecondary }}>
        {nTxt(rows.length, "categoría")} del {fullDate(from)} al {fullDate(to)}.
        Ordenadas de la que más suma a la que menos. Toca una para ver sus
        movimientos.
      </Txt>
      <View style={{ gap: 8 }}>
        {rows.slice(0, limit).map((r) => (
          <TouchableOpacity
            key={r.key}
            activeOpacity={0.8}
            onPress={() =>
              go(navigation, "CategoryMoves", {
                catId: r.key,
                type,
                name: r.name,
                from,
                to,
              })
            }
            accessibilityLabel={`Ver movimientos de ${r.name}`}
            style={{
              padding: 12,
              gap: 8,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: 14,
              backgroundColor: colors.surface,
            }}
          >
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
            >
              <Tile
                icon={r.icon}
                soft={tint.soft}
                fg={tint.fg}
                size={32}
                radius={10}
                iconSize={18}
              />
              <Txt
                numberOfLines={1}
                style={{ flex: 1, fontSize: 14, fontWeight: "600" }}
              >
                {r.name}
              </Txt>
              <Txt style={{ fontSize: 14, fontWeight: "700" }}>{r.val}</Txt>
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
              color={isExp ? colors.chartExpense : colors.chartIncome}
            />
          </TouchableOpacity>
        ))}
        {!rows.length ? (
          <Empty
            text={
              isExp
                ? "No hay gastos en este rango de fechas."
                : "No hay ingresos en este rango de fechas."
            }
          />
        ) : null}
        {rows.length > limit ? (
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
