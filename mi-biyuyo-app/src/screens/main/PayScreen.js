import React, { useState } from "react";
import { View, TouchableOpacity } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import { useData, errorMessage } from "../../contexts/DataContext";
import {
  Screen,
  Footer,
  Header,
  Txt,
  Input,
  Card,
  Tile,
  Chip,
  ChipRow,
  CcyOptions,
  ConvRows,
  Button,
  Empty,
  OnlyMulti,
} from "../../components/ui";
import {
  CCY_KEYS,
  CCY_LABEL,
  CCY_TO_API,
  fmtIn,
  fullDate,
  grp,
  parseNum,
  todayStr,
  ccyPrefix,
  defaultCcy,
} from "../../utils/money";
import DateField from "../../components/DateField";
import { useFocusChain } from "../../hooks/useFocusChain";
import BankFeeBlock, { useBankFee } from "../../components/BankFeeBlock";

/** Registrar un cobro (por cobrar) o un pago (por pagar) parcial. */
export default function PayScreen({ navigation, route }) {
  const chain = useFocusChain();
  const { colors } = useTheme();
  const { model, dv, actions, showToast } = useData();
  const { fx } = model;
  const debt = model.moveById[route.params?.id];

  // Deuda en cuotas: lo que falta de cada cuota pendiente, en la moneda de la deuda
  const pendingInst = debt?.sched
    ? debt.sched
        .filter((c) => !c.done)
        .map((c) => ({
          n: c.n,
          left: Math.max(0, c.amt - c.paid),
          partial: c.partial,
        }))
    : [];
  // Monto de las próximas k cuotas pendientes, expresado en la moneda c del registro
  // (si es la moneda de la deuda, exacto; si no, convertido con la tasa de hoy)
  const instAmount = (k, c) => {
    const native = pendingInst.slice(0, k).reduce((a, x) => a + x.left, 0);
    if (c === debt.ccy) return native;
    return fx.fromUsd(c, model.usdOfNative(debt, native));
  };
  const decOf = (c) => (c === "bin" ? 3 : undefined); // undefined = decimales del país
  const ccy0 = defaultCcy(fx); // moneda inicial del pago
  const canPrefill = pendingInst.length > 0 && fx.ready(ccy0);

  const [ccy, setCcy] = useState(ccy0);
  const [kSel, setKSel] = useState(canPrefill ? 1 : null); // cuotas que se van a pagar
  const [amount, setAmount] = useState(
    canPrefill ? fmtIn(instAmount(1, ccy0), decOf(ccy0)) : "",
  );
  const [date, setDate] = useState(todayStr());
  const [entId, setEntId] = useState(null);
  const [busy, setBusy] = useState(false);
  // Comisión bancaria (solo pagos de por pagar): según la entidad elegida y el monto
  const fee = useBankFee(
    model,
    debt?.type === "pagar"
      ? (entId && model.entById[entId]) || model.entById[debt.ent] || model.ents[0]
      : null,
    fx.toUsd(ccy, parseNum(amount)),
    null,
  );

  if (!debt) {
    return (
      <Screen>
        <Header title="Registrar abono" onBack={() => navigation.goBack()} />
        <Empty text="No se encontró esta deuda." />
      </Screen>
    );
  }

  const isCobro = debt.type === "cobrar";
  const tint = colors[debt.type];
  const pend = model.pendOf(debt);
  const num = parseNum(amount);
  const usd = fx.toUsd(ccy, num);
  const over = usd > pend + 0.005;
  const after = Math.max(0, pend - usd);
  const rateMissing = !fx.ready(ccy);
  const entSel =
    entId && model.entById[entId]
      ? entId
      : model.entById[debt.ent]
        ? debt.ent
        : model.ents[0]?.id;
  const canPay =
    num > 0 && !over && pend > 0.005 && !rateMissing && !!entSel && !busy;

  const save = async () => {
    if (!canPay) return;
    setBusy(true);
    try {
      const res = await actions.addPayment(debt.id, {
        amount: num,
        currency: CCY_TO_API[ccy],
        date,
        entity_id: entSel,
        notes: model.entName(entSel),
        ...(fee.body() ? { fee: fee.body() } : {}),
      });
      showToast(
        `${isCobro ? "Cobro" : "Pago"} registrado: ${fx.money(ccy, num)}. Saldo ${fx.money("usd", after)}` +
          (res?.next_recurrence
            ? `. Se creó la del mes siguiente (vence ${fullDate(res.next_recurrence.due_date)}).`
            : ""),
      );
      navigation.goBack();
    } catch (err) {
      showToast(errorMessage(err));
      setBusy(false);
    }
  };

  const rows = CCY_KEYS.map((k) => ({
    label: CCY_LABEL[k],
    sub: k === ccy ? "Moneda del registro" : fx.rateTxt(k),
    value: fx.ready(k) ? fx.money(k, fx.fromUsd(k, usd)) : "Sin tasa",
    active: k === ccy,
  }));

  return (
    <Screen
      contentStyle={{ gap: 16, paddingTop: 16 }}
      footer={
        <Footer>
          <Button
            label={isCobro ? "Guardar cobro" : "Guardar pago"}
            onPress={save}
            disabled={!canPay}
            bg={tint.strong}
            height={54}
            loading={busy}
          />
        </Footer>
      }
    >
      <Header
        title={isCobro ? "Registrar cobro" : "Registrar pago"}
        onBack={() => navigation.goBack()}
      />

      <Card
        pad={0}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          paddingVertical: 12,
          paddingHorizontal: 14,
        }}
      >
        <Tile
          icon={debt.cat.icon}
          soft={tint.soft}
          fg={tint.fg}
          size={44}
          radius={14}
          iconSize={22}
        />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt numberOfLines={1} style={{ fontSize: 15, fontWeight: "700" }}>
            {debt.person || debt.title}
          </Txt>
          <Txt style={{ fontSize: 12, color: colors.textSecondary }}>
            Pendiente {fx.money("usd", pend)}
          </Txt>
        </View>
      </Card>

      <OnlyMulti>
        <View style={{ gap: 8 }}>
          <Txt style={{ fontSize: 14, fontWeight: "700" }}>
            Moneda del registro
          </Txt>
          <CcyOptions
            tint={tint}
            options={CCY_KEYS.map((k) => ({
              label: CCY_LABEL[k],
              sub: fx.rateShort(k),
              active: k === ccy,
              onPress: () => {
                setCcy(k);
                if (kSel && fx.ready(k))
                  setAmount(fmtIn(instAmount(kSel, k), decOf(k)));
              },
            }))}
          />
        </View>
      </OnlyMulti>

      {pendingInst.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Txt style={{ fontSize: 14, fontWeight: "700" }}>Cuotas a pagar</Txt>
          {Array.from(
            { length: Math.ceil(pendingInst.length / 3) },
            (_, ri) => ri * 3,
          ).map((from) => (
            <View key={from} style={{ flexDirection: "row", gap: 8 }}>
              {[0, 1, 2].map((j) => {
                const k = from + j + 1;
                if (k > pendingInst.length)
                  return <View key={j} style={{ flex: 1 }} />;
                const on = kSel === k;
                return (
                  <TouchableOpacity
                    key={j}
                    activeOpacity={0.85}
                    disabled={rateMissing}
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`Pagar ${k} ${k === 1 ? "cuota" : "cuotas"}`}
                    onPress={() => {
                      setKSel(k);
                      setAmount(fmtIn(instAmount(k, ccy), decOf(ccy)));
                    }}
                    style={{
                      flex: 1,
                      minHeight: 60,
                      borderRadius: 14,
                      borderWidth: 1.5,
                      borderColor: on ? tint.strong : colors.border,
                      backgroundColor: on ? tint.soft : colors.surface,
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 2,
                      paddingHorizontal: 4,
                    }}
                  >
                    <Txt style={{ fontSize: 13, fontWeight: "700" }}>
                      {k === pendingInst.length && k > 1
                        ? `Todas (${k})`
                        : `${k} ${k === 1 ? "cuota" : "cuotas"}`}
                    </Txt>
                    <Txt
                      numberOfLines={1}
                      style={{ fontSize: 12, color: colors.textSecondary }}
                    >
                      {fx.ready(ccy)
                        ? fx.money(ccy, instAmount(k, ccy))
                        : "Sin tasa"}
                    </Txt>
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
          {kSel ? (
            <Txt
              style={{
                fontSize: 12,
                lineHeight: 17,
                color: colors.textSecondary,
              }}
            >
              {(() => {
                const sel = pendingInst.slice(0, kSel);
                const first = sel[0];
                const last = sel[sel.length - 1];
                const which =
                  sel.length === 1
                    ? `la cuota ${first.n}`
                    : `las cuotas ${first.n} a ${last.n}`;
                return (
                  `Cubre ${which}` +
                  (first.partial
                    ? `; la cuota ${first.n} ya tenía un abono, se paga lo que falta`
                    : "") +
                  "."
                );
              })()}
            </Txt>
          ) : null}
        </View>
      ) : null}

      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Txt
            style={{
              fontSize: 16,
              fontWeight: "800",
              color: colors.textSecondary,
            }}
          >
            {ccyPrefix(ccy)}
          </Txt>
          <Input
            value={amount}
            onChangeText={(v) => {
              setAmount(v);
              setKSel(null);
            }}
            keyboardType="decimal-pad"
            placeholder={fmtIn(0)}
            accessibilityLabel="Monto del abono"
            {...chain(0, { last: true })}
            style={{
              flex: 1,
              minWidth: 0,
              textAlign: "right",
              fontSize: 34,
              fontWeight: "800",
              letterSpacing: -0.68,
              padding: 0,
            }}
          />
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {[
            [
              "Saldo total",
              () => {
                setKSel(null);
                setAmount(
                  fmtIn(fx.fromUsd(ccy, pend), ccy === "bin" ? 3 : undefined),
                );
              },
            ],
            [
              "Mitad",
              () => {
                setKSel(null);
                setAmount(
                  fmtIn(
                    fx.fromUsd(ccy, pend / 2),
                    ccy === "bin" ? 3 : undefined,
                  ),
                );
              },
            ],
          ].map(([label, fn]) => (
            <TouchableOpacity
              key={label}
              onPress={fn}
              disabled={rateMissing}
              style={{
                flex: 1,
                minHeight: 44,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surface,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Txt style={{ fontSize: 13, fontWeight: "700" }}>{label}</Txt>
            </TouchableOpacity>
          ))}
        </View>
        {over ? (
          <View
            style={{
              padding: 10,
              paddingHorizontal: 12,
              borderRadius: 12,
              backgroundColor: colors.danger.bg,
            }}
          >
            <Txt
              style={{
                color: colors.danger.fg,
                fontSize: 13,
                fontWeight: "600",
                lineHeight: 18,
              }}
            >
              El monto supera el saldo pendiente (Pendiente{" "}
              {fx.money("usd", pend)}).
            </Txt>
          </View>
        ) : null}
        <OnlyMulti>
          <View style={{ height: 1, backgroundColor: colors.divider }} />
        </OnlyMulti>
        <ConvRows
          title="EQUIVALENCIAS"
          rows={rows}
          tint={tint}
          collapsible
        />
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
            Saldo tras este abono
          </Txt>
          <Txt style={{ fontSize: 16, fontWeight: "800" }}>
            {fx.money("usd", after)}
          </Txt>
        </View>
      </Card>

      <View style={{ gap: 8 }}>
        <Txt style={{ fontSize: 14, fontWeight: "700" }}>Fecha</Txt>
        <DateField
          value={date}
          onChange={setDate}
          min={debt.date}
          tint={tint}
        />
      </View>

      <View style={{ gap: 8 }}>
        <Txt style={{ fontSize: 14, fontWeight: "700" }}>
          {isCobro ? "¿En qué entidad entró?" : "¿De qué entidad salió?"}
        </Txt>
        <ChipRow>
          {model.ents.map((e) => (
            <Chip
              key={e.id}
              label={e.name}
              active={e.id === entSel}
              color={tint.strong}
              onPress={() => setEntId(e.id)}
            />
          ))}
        </ChipRow>
      </View>
      {!isCobro ? <BankFeeBlock fee={fee} model={model} tint={tint} /> : null}
    </Screen>
  );
}
