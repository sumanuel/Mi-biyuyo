import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "./AuthContext";
import { useExchangeRate } from "./ExchangeRateContext";
import * as ledgerService from "../services/api/ledgerService";
import * as transactionService from "../services/api/transactionService";
import * as categoryService from "../services/api/categoryService";
import { buildModel } from "../utils/ledger";
import { isPlanError, normalizePlan } from "../utils/plan";
import { navigationRef } from "../navigation/ref";

const THRESHOLD_KEY = "@mb_threshold";
// Cada país tiene su propio umbral (50 USD no sirve para pesos); Venezuela conserva la clave original
const thresholdKey = (country) =>
  country === "VE" ? THRESHOLD_KEY : `${THRESHOLD_KEY}_${country}`;
const HIDE_KEY = "@mb_hide_balance";
const DISP_KEY = "@mb_default_disp";
const SALDO_KEY = "@mb_saldo_mode";
const CONV_KEY = "@mb_conv_open"; // «Equivalencias» del formulario de movimiento: abiertas (1) o cerradas (0)
const DISP_OPTS = ["usd", "bcv", "bin"];
const SALDO_OPTS = ["both", "ent", "tot", "none"];
const DataContext = createContext(null);

export function errorMessage(err, fallback = "No se pudo completar la acción") {
  return err?.response?.data?.error || err?.message || fallback;
}

export function DataProvider({ children }) {
  const { token, profile } = useAuth();
  const { rates } = useExchangeRate();
  const [raw, setRaw] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [dispState, setDisp] = useState("usd");
  const [defaultDisp, setDefaultDispState] = useState("usd");
  // Saldo que se muestra bajo cada movimiento: both (entidad y Mi saldo), ent, tot o none
  // Con una sola moneda (países sin tasas) la moneda de visualización es siempre la base: se ignora
  // lo que se haya guardado en este equipo desde una cuenta de Venezuela
  const single = !!profile?.single;
  const disp = single ? "usd" : dispState;
  const [saldoMode, setSaldoModeState] = useState("both");
  const [threshold, setThresholdState] = useState(50);
  const [hideBalance, setHideBalance] = useState(false);
  const [convOpen, setConvOpenState] = useState(true); // abiertas por defecto; se recuerda lo que elija el usuario
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      setRaw(await ledgerService.getLedger(token));
      setError(null);
    } catch (err) {
      setError(errorMessage(err, "No se pudieron cargar tus datos"));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    setLoading(true);
    refresh();
  }, [refresh]);

  // Al cambiar las tasas se recalculan las equivalencias; no hace falta recargar.
  useEffect(() => {
    AsyncStorage.getItem(thresholdKey(profile.country)).then((v) => {
      if (v !== null && !isNaN(Number(v))) setThresholdState(Number(v));
      else setThresholdState(profile.thresholdDefault);
    });
  }, [profile.country, profile.thresholdDefault]);

  useEffect(() => {
    AsyncStorage.getItem(HIDE_KEY).then((v) => setHideBalance(v === "1"));
    AsyncStorage.getItem(CONV_KEY)
      .then((v) => {
        if (v === "0") setConvOpenState(false);
      })
      .catch(() => {});
  }, []);

  const setConvOpen = useCallback((open) => {
    setConvOpenState(open);
    AsyncStorage.setItem(CONV_KEY, open ? "1" : "0").catch(() => {});
  }, []);

  // Preferencias: la moneda con la que se muestran los montos al abrir la app y el saldo en los movimientos
  useEffect(() => {
    AsyncStorage.getItem(DISP_KEY).then((v) => {
      if (DISP_OPTS.includes(v)) {
        setDefaultDispState(v);
        setDisp(v);
      }
    });
    AsyncStorage.getItem(SALDO_KEY).then((v) => {
      if (SALDO_OPTS.includes(v)) setSaldoModeState(v);
    });
  }, []);

  const setDefaultDisp = useCallback((k) => {
    if (!DISP_OPTS.includes(k)) return;
    setDefaultDispState(k);
    setDisp(k);
    AsyncStorage.setItem(DISP_KEY, k).catch(() => {});
  }, []);

  const setSaldoMode = useCallback((m) => {
    if (!SALDO_OPTS.includes(m)) return;
    setSaldoModeState(m);
    AsyncStorage.setItem(SALDO_KEY, m).catch(() => {});
  }, []);

  // Ojito de Mi saldo: oculta o muestra los montos (se recuerda entre sesiones)
  const toggleHideBalance = useCallback(() => {
    setHideBalance((h) => {
      AsyncStorage.setItem(HIDE_KEY, h ? "0" : "1");
      return !h;
    });
  }, []);

  const setThreshold = useCallback(
    (v) => {
      const n = Math.max(0, v);
      setThresholdState(n);
      AsyncStorage.setItem(thresholdKey(profile.country), String(n));
    },
    [profile.country],
  );

  const model = useMemo(() => {
    const r =
      Number(rates?.usd_to_ves) > 0 ? rates : raw?.rates || rates || null;
    return buildModel(raw, r, profile);
  }, [raw, rates, profile]);

  // Plan del usuario (Gratis / Prueba / Premium), calculado por el servidor
  const plan = useMemo(() => normalizePlan(raw?.subscription), [raw]);

  // dv(número) = USD de hoy convertido con la tasa vigente (saldos, pendientes).
  // dv({usd,bcv,bin}) = valor guardado el día del movimiento, sin recalcular.
  const dv = useCallback(
    (x) =>
      typeof x === "object" && x !== null
        ? model.fx.money(disp, x[disp])
        : model.fx.money(disp, model.fx.fromUsd(disp, x)),
    [model, disp],
  );

  const showToast = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }, []);
  const hideToast = useCallback(() => {
    clearTimeout(toastTimer.current);
    setToast(null);
  }, []);

  /* ---------- acciones (siempre refrescan el ledger) ---------- */
  const run = useCallback(
    async (fn) => {
      let result;
      try {
        result = await fn();
      } catch (err) {
        // 402: la función es Premium. Se actualiza el plan y se abre «Mi plan» explicándola
        if (isPlanError(err)) {
          refresh();
          if (navigationRef.isReady())
            navigationRef.navigate("Plans", {
              feature: err.response.data.feature,
            });
        }
        throw err;
      }
      await refresh();
      return result;
    },
    [refresh],
  );

  const actions = useMemo(
    () => ({
      createMovement: (body) =>
        run(() => transactionService.createTransaction(token, body)),
      updateMovement: (id, body) =>
        run(() => transactionService.updateTransaction(token, id, body)),
      createCategory: (body) =>
        run(() => categoryService.createCategory(token, body)),
      updateCategory: (id, body) =>
        run(() => categoryService.updateCategory(token, id, body)),
      deleteCategory: (id, reassignTo) =>
        run(() => categoryService.deleteCategory(token, id, reassignTo)),
      setCategoryHidden: (id, hidden) =>
        run(() => categoryService.setCategoryHidden(token, id, hidden)),
      reorderCategories: (ids) =>
        run(() => categoryService.reorderCategories(token, ids)),
      deleteMovement: (id) =>
        run(() => transactionService.deleteTransaction(token, id)),
      addPayment: (id, body) =>
        run(() => transactionService.createPayment(token, id, body)),
      deletePayment: (id, paymentId) =>
        run(() => transactionService.deletePayment(token, id, paymentId)),
      createEntity: (body) =>
        run(() => ledgerService.createEntity(token, body)),
      updateEntity: (id, body) =>
        run(() => ledgerService.updateEntity(token, id, body)),
      createPlanned: (body) =>
        run(() => ledgerService.createPlanned(token, body)),
      updatePlanned: (id, body) =>
        run(() => ledgerService.updatePlanned(token, id, body)),
      deletePlanned: (id) => run(() => ledgerService.deletePlanned(token, id)),
      reorderEntities: (ids) =>
        run(() => ledgerService.reorderEntities(token, ids)),
      deleteEntity: (id) => run(() => ledgerService.deleteEntity(token, id)),
      archiveEntity: (id, body) =>
        run(() => ledgerService.archiveEntity(token, id, body)),
      restoreEntity: (id) => run(() => ledgerService.restoreEntity(token, id)),
      createTransfer: (body) =>
        run(() => ledgerService.createTransfer(token, body)),
      deleteTransfer: (id) =>
        run(() => ledgerService.deleteTransfer(token, id)),
      createAdjustment: (body) =>
        run(() => ledgerService.createAdjustment(token, body)),
      deleteAdjustment: (id) =>
        run(() => ledgerService.deleteAdjustment(token, id)),
      getReceipt: (id) => ledgerService.getReceipt(token, id),
    }),
    [run, token],
  );

  return (
    <DataContext.Provider
      value={{
        model,
        plan,
        loading,
        error,
        refresh,
        disp,
        setDisp,
        defaultDisp: single ? "usd" : defaultDisp,
        setDefaultDisp,
        saldoMode,
        setSaldoMode,
        dv,
        threshold,
        setThreshold,
        hideBalance,
        toggleHideBalance,
        convOpen,
        setConvOpen,
        toast,
        showToast,
        hideToast,
        actions,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export const useData = () => useContext(DataContext);
