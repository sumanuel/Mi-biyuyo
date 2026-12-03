import { usePlan } from "../../hooks/usePlan";
import React, { useEffect, useState } from "react";
import {
  View,
  TouchableOpacity,
  Switch,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import { useAuth, useProfile } from "../../contexts/AuthContext";
import { grp } from "../../utils/money";
import { useData } from "../../contexts/DataContext";
import {
  Screen,
  Txt,
  H1,
  Icon,
  Field,
  Button,
  Segmented,
  OnlyMulti,
} from "../../components/ui";
import * as authService from "../../services/api/authService";
import { apiError } from "../../services/api/connectionError";
import {
  authenticateWithBiometrics,
  clearBiometricCredentials,
  getBiometricCredentials,
  getBiometricLockEnabled,
  saveBiometricCredentials,
  isBiometricHardwareAvailable,
  setBiometricLockEnabled,
} from "../../services/biometricAuthService";
import { confirm } from "../../utils/confirm";

const Section = ({ title, children }) => {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <Txt
        style={{
          fontSize: 13,
          fontWeight: "700",
          letterSpacing: 0.52,
          color: colors.textSecondary,
        }}
      >
        {title}
      </Txt>
      <View
        style={{
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 16,
          overflow: "hidden",
        }}
      >
        {children}
      </View>
    </View>
  );
};

function Row({ label, sub, onPress, last, right }) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={!onPress}
      activeOpacity={0.8}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 60,
        paddingVertical: 10,
        paddingHorizontal: 16,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: colors.divider,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Txt style={{ fontSize: 15, fontWeight: "600" }}>{label}</Txt>
        <Txt style={{ fontSize: 13, color: colors.textSecondary }}>{sub}</Txt>
      </View>
      {right || (
        <Icon
          name="chevronRight"
          size={18}
          color={colors.textSecondary}
          stroke={2}
        />
      )}
    </TouchableOpacity>
  );
}

export default function SettingsScreen({ navigation }) {
  const { colors, isDark, toggle } = useTheme();
  const { logout, user } = useAuth();
  const {
    threshold,
    setThreshold,
    showToast,
    model,
    defaultDisp,
    setDefaultDisp,
    saldoMode,
    setSaldoMode,
  } = useData();
  const profile = useProfile();
  const { plan, gate } = usePlan();
  const soon = () => showToast("Próximamente");

  // Desbloqueo con huella: solo aparece si el dispositivo tiene huella o Face ID registrados
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioEnabled, setBioEnabled] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const [bioHasCreds, setBioHasCreds] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [pwError, setPwError] = useState("");
  useEffect(() => {
    (async () => {
      const [available, enabled, creds] = await Promise.all([
        isBiometricHardwareAvailable(),
        getBiometricLockEnabled(),
        getBiometricCredentials(),
      ]);
      setBioAvailable(available);
      setBioEnabled(available && enabled);
      setBioHasCreds(!!creds);
    })();
  }, []);

  const toggleBio = async (value) => {
    if (bioBusy) return;
    if (!value) {
      await setBiometricLockEnabled(false);
      await clearBiometricCredentials();
      setBioEnabled(false);
      setBioHasCreds(false);
      return;
    }
    setBioBusy(true);
    try {
      const ok = await authenticateWithBiometrics(
        "Confirma tu huella o Face ID para activar el desbloqueo",
      );
      if (!ok) {
        showToast("No se pudo verificar tu identidad. Intenta de nuevo.");
        return;
      }
      // Para poder entrar solo con la huella se guarda (cifrada) tu contraseña
      setPw("");
      setPwError("");
      setPwOpen(true);
    } finally {
      setBioBusy(false);
    }
  };

  const confirmPassword = async () => {
    if (!pw) return setPwError("Escribe tu contraseña.");
    setBioBusy(true);
    setPwError("");
    try {
      await authService.login(user.email, pw); // comprueba que sea la correcta
    } catch (e) {
      setPwError(apiError(e, "Contraseña incorrecta."));
      setBioBusy(false);
      return;
    }
    const saved = await saveBiometricCredentials(user.email, pw);
    if (saved) {
      await setBiometricLockEnabled(true);
      setBioEnabled(true);
      setBioHasCreds(true);
      setPwOpen(false);
      showToast("Ya puedes entrar con tu huella");
    } else {
      setPwError(
        "Este dispositivo no permite guardar la contraseña de forma segura.",
      );
    }
    setBioBusy(false);
  };

  const stepBtn = (icon, onPress, label) => (
    <TouchableOpacity
      onPress={onPress}
      accessibilityLabel={label}
      style={{
        width: 40,
        height: 40,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name={icon} size={16} color={colors.text} stroke={2.4} />
    </TouchableOpacity>
  );

  const doLogout = async () => {
    const ok = await confirm(
      "Cerrar sesión",
      "¿Seguro que deseas salir?",
      "Salir",
    );
    if (ok) logout();
  };

  return (
    <Screen data={false} contentStyle={{ gap: 18 }}>
      <H1>Configuraciones</H1>

      <Section title="PERFIL">
        {plan.enabled ? (
          <Row
            label="Mi plan"
            sub={
              plan.plan === "trial"
                ? `Prueba Premium · te quedan ${plan.trialDaysLeft} ${plan.trialDaysLeft === 1 ? "día" : "días"}`
                : plan.plan === "premium"
                  ? "Plan Premium"
                  : "Plan Gratis · conoce Premium"
            }
            onPress={() => navigation.navigate("Plans")}
          />
        ) : null}
        <Row
          label="Mi perfil"
          sub="Nombre, correo y moneda principal"
          onPress={() => navigation.navigate("Profile")}
        />
        <Row
          label="Mis categorías"
          sub="Crea, edita y elige cuáles ver al registrar"
          onPress={() => navigation.navigate("Categories")}
        />
        <OnlyMulti>
          <Row
            label="Tasas de cambio"
            sub="BCV y Binance P2P, manual o en línea"
            onPress={() => navigation.navigate("ExchangeRate")}
          />
        </OnlyMulti>
        <Row
          label="Presupuestos"
          sub="Límites por categoría y metas de ahorro"
          onPress={soon}
        />
        <Row
          label="Cuentas compartidas"
          sub="Gestionar personas con acceso"
          onPress={soon}
          last
        />
      </Section>

      <Section title="SISTEMA">
        <Row
          label="Exportar a Excel"
          sub="Movimientos, abonos, transferencias, ítems y saldos"
          onPress={() => gate("export") && navigation.navigate("Export")}
        />
        <Row
          label="Centro de ayuda"
          sub="Cómo usar Mi Biyuyo paso a paso"
          onPress={() => navigation.navigate("HelpCenter")}
        />
        <Row
          label="Primeros pasos"
          sub="Guía para empezar a usar la app"
          onPress={() => navigation.navigate("GettingStarted")}
        />
        <Row
          label="Ver introducción"
          sub="Repasa cómo funciona Mi Biyuyo"
          onPress={() => navigation.navigate("Onboarding")}
        />
        <Row
          label="Acerca de"
          sub="Información de la aplicación"
          onPress={() => navigation.navigate("About")}
          last
        />
      </Section>

      <Section title="APARIENCIA">
        <OnlyMulti>
          <View
            style={{
              gap: 10,
              padding: 16,
              borderBottomWidth: 1,
              borderBottomColor: colors.divider,
            }}
          >
            <View style={{ gap: 2 }}>
              <Txt style={{ fontSize: 15, fontWeight: "600" }}>
                Moneda para mostrar los montos
              </Txt>
              <Txt style={{ fontSize: 13, color: colors.textSecondary }}>
                La que se usa al abrir la app. Puedes cambiarla en cada
                pantalla.
              </Txt>
            </View>
            <Segmented
              height={42}
              fontSize={13}
              items={[
                ["usd", "USD"],
                ["bcv", "VES BCV"],
                ["bin", "USDT"],
              ].map(([k, label]) => ({
                label,
                active: defaultDisp === k,
                onPress: () => setDefaultDisp(k),
              }))}
            />
          </View>
        </OnlyMulti>
        <View
          style={{
            gap: 10,
            padding: 16,
            borderBottomWidth: 1,
            borderBottomColor: colors.divider,
          }}
        >
          <View style={{ gap: 2 }}>
            <Txt style={{ fontSize: 15, fontWeight: "600" }}>
              Saldo en los movimientos
            </Txt>
            <Txt style={{ fontSize: 13, color: colors.textSecondary }}>
              Qué saldo ver bajo cada movimiento de Inicio e Historial.
            </Txt>
          </View>
          <Segmented
            height={42}
            fontSize={12}
            items={[
              ["both", "Ambos"],
              ["ent", "Entidad"],
              ["tot", "Mi saldo"],
              ["none", "Ninguno"],
            ].map(([k, label]) => ({
              label,
              active: saldoMode === k,
              onPress: () => setSaldoMode(k),
            }))}
          />
        </View>
        <Row
          label="Modo oscuro"
          sub="Cambiar el tema de la app"
          last
          right={
            <Switch
              value={isDark}
              onValueChange={toggle}
              trackColor={{ false: colors.disabled, true: colors.accent }}
              thumbColor="#ffffff"
            />
          }
          onPress={toggle}
        />
      </Section>

      {bioAvailable ? (
        <Section title="SEGURIDAD">
          <Row
            label="Desbloquear con huella"
            sub={
              bioEnabled && !bioHasCreds
                ? "Desactívalo y vuelve a activarlo para entrar con huella desde el inicio de sesión"
                : "Pide huella o Face ID al abrir la app, al iniciar sesión y al volver tras 10 minutos fuera"
            }
            last
            right={
              <Switch
                value={bioEnabled}
                disabled={bioBusy}
                onValueChange={toggleBio}
                trackColor={{ false: colors.disabled, true: colors.accent }}
                thumbColor="#ffffff"
              />
            }
            onPress={() => toggleBio(!bioEnabled)}
          />
        </Section>
      ) : null}

      <Modal
        visible={pwOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPwOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "web" ? undefined : "padding"}
          style={{
            flex: 1,
            backgroundColor: colors.overlay,
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <View
            style={{
              width: "100%",
              maxWidth: 420,
              backgroundColor: colors.surface,
              borderRadius: 20,
              padding: 18,
              gap: 12,
            }}
          >
            <Txt style={{ fontSize: 17, fontWeight: "800" }}>
              Confirma tu contraseña
            </Txt>
            <Txt
              style={{
                fontSize: 13,
                lineHeight: 18,
                color: colors.textSecondary,
              }}
            >
              Se guarda cifrada en este teléfono para que puedas entrar con tu
              huella sin escribirla. Se borra al desactivar la opción.
            </Txt>
            <Field
              label="Contraseña"
              value={pw}
              onChangeText={(v) => {
                setPw(v);
                setPwError("");
              }}
              secureTextEntry
              autoCapitalize="none"
              onSubmitEditing={confirmPassword}
              error={!!pwError}
            />
            {pwError ? (
              <Txt style={{ fontSize: 13, color: colors.danger.fg }}>
                {pwError}
              </Txt>
            ) : null}
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Button
                label="Cancelar"
                outline
                height={48}
                style={{ flex: 1 }}
                onPress={() => setPwOpen(false)}
              />
              <Button
                label="Activar"
                height={48}
                style={{ flex: 1 }}
                loading={bioBusy}
                onPress={confirmPassword}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Section title="AVISOS">
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingVertical: 12,
            paddingHorizontal: 16,
          }}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Txt style={{ fontSize: 15, fontWeight: "600" }}>
              Umbral de saldo bajo
            </Txt>
            <Txt style={{ fontSize: 13, color: colors.textSecondary }}>
              Avisar cuando tu saldo baje de {model.fx.money("usd", threshold)}
            </Txt>
          </View>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 2,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: 12,
            }}
          >
            {stepBtn(
              "minus",
              () => setThreshold(threshold - profile.thresholdStep),
              "Reducir umbral",
            )}
            <Txt
              style={{ minWidth: 28, textAlign: "center", fontWeight: "800" }}
            >
              {grp(threshold, profile.thousands, profile.decimal, 0)}
            </Txt>
            {stepBtn(
              "plus",
              () => setThreshold(threshold + profile.thresholdStep),
              "Aumentar umbral",
            )}
          </View>
        </View>
      </Section>

      <TouchableOpacity
        onPress={doLogout}
        activeOpacity={0.85}
        style={{
          height: 52,
          borderWidth: 1,
          borderColor: colors.danger.border,
          borderRadius: 16,
          backgroundColor: colors.surface,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
        }}
      >
        <Icon name="logout" size={18} color={colors.danger.fg} stroke={2} />
        <Txt
          style={{ fontSize: 15, fontWeight: "700", color: colors.danger.fg }}
        >
          Cerrar sesión
        </Txt>
      </TouchableOpacity>
    </Screen>
  );
}
