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
import * as authService from "../services/api/authService";
import { setUnauthorizedHandler } from "../services/api/client";
import { profileFor } from "../config/countries";
import { setActiveProfile } from "../utils/money";

const TOKEN_KEY = "@mb_token";
const USER_KEY = "@mb_user";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  // true solo si la sesión venía guardada (no tras iniciar sesión con contraseña)
  const [restored, setRestored] = useState(false);
  // true cuando la sesión se cerró sola porque el token venció (la pantalla de acceso lo avisa)
  const [sessionExpired, setSessionExpired] = useState(false);
  const tokenRef = useRef(null);
  tokenRef.current = token;

  // Perfil del país del usuario (moneda, formato y modo). Sin sesión: Venezuela.
  const profile = useMemo(() => profileFor(user), [user]);
  setActiveProfile(profile);

  useEffect(() => {
    (async () => {
      try {
        const [t, u] = await Promise.all([
          AsyncStorage.getItem(TOKEN_KEY),
          AsyncStorage.getItem(USER_KEY),
        ]);
        if (t && u) {
          setToken(t);
          setUser(JSON.parse(u));
          setRestored(true);
          // Refresh user from API silently
          try {
            const fresh = await authService.getMe(t);
            setUser(fresh);
            await AsyncStorage.setItem(USER_KEY, JSON.stringify(fresh));
          } catch (e) {
            // Token guardado ya vencido: no se restaura la sesión (pide iniciar de nuevo)
            if (e?.response?.status === 401) {
              await AsyncStorage.multiRemove([TOKEN_KEY, USER_KEY]);
              setToken(null);
              setUser(null);
              setRestored(false);
              setSessionExpired(true);
            }
          }
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const login = useCallback(async (email, password) => {
    const { token: t, user: u } = await authService.login(email, password);
    setSessionExpired(false);
    setToken(t);
    setUser(u);
    await AsyncStorage.multiSet([
      [TOKEN_KEY, t],
      [USER_KEY, JSON.stringify(u)],
    ]);
  }, []);

  // Crea la cuenta: todavía no hay sesión, primero se verifica el correo con un código
  const register = useCallback(
    (name, email, password, country) =>
      authService.register(name, email, password, country),
    [],
  );

  const verifyEmail = useCallback(async (email, code) => {
    const { token: t, user: u } = await authService.verifyEmail(email, code);
    setSessionExpired(false);
    setToken(t);
    setUser(u);
    await AsyncStorage.multiSet([
      [TOKEN_KEY, t],
      [USER_KEY, JSON.stringify(u)],
    ]);
  }, []);

  const logout = useCallback(async () => {
    setToken(null);
    setUser(null);
    setRestored(false);
    await AsyncStorage.multiRemove([TOKEN_KEY, USER_KEY]);
  }, []);

  // Un 401 con el token actual = sesión vencida: se cierra sola y se vuelve a pedir el acceso
  useEffect(() => {
    setUnauthorizedHandler((failedToken) => {
      if (!tokenRef.current || failedToken !== tokenRef.current) return;
      tokenRef.current = null; // varias peticiones pueden fallar a la vez: solo la primera cierra
      setSessionExpired(true);
      logout();
    });
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  const updateUser = useCallback(
    async (data) => {
      const updated = await authService.updateProfile(token, data);
      setUser(updated);
      await AsyncStorage.setItem(USER_KEY, JSON.stringify(updated));
    },
    [token],
  );

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        profile,
        loading,
        restored,
        sessionExpired,
        login,
        register,
        verifyEmail,
        logout,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

/** Perfil del país del usuario: { country, single, symbol, decimals, ... }. */
export const useProfile = () => useContext(AuthContext).profile;
