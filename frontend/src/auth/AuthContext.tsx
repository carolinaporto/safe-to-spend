import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { api, getToken, setToken, UNAUTHORIZED_EVENT } from "../lib/api";
import { queryClient } from "../lib/queryClient";

interface AuthState {
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  /** Start (or continue) a session with a token the API just issued:
   *  after sign-up, a password reset or a password change. */
  signInWithToken: (token: string) => void;
  logout: () => void;
}

// Several people use the app, possibly on the same browser: whatever was
// cached for the previous session must never show up in the next one.
function forgetCachedData() {
  queryClient.cancelQueries();
  queryClient.clear();
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(() => getToken());

  const login = useCallback(async (email: string, password: string) => {
    const res = await api<{ access_token: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    forgetCachedData();
    setToken(res.access_token);
    setTokenState(res.access_token);
  }, []);

  const signInWithToken = useCallback((newToken: string) => {
    forgetCachedData();
    setToken(newToken);
    setTokenState(newToken);
  }, []);

  const logout = useCallback(() => {
    forgetCachedData();
    setToken(null);
    setTokenState(null);
  }, []);

  // The API layer dispatches this when it gets a 401 (token expired/invalid).
  useEffect(() => {
    const onUnauthorized = () => {
      forgetCachedData();
      setTokenState(null);
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  const value = useMemo<AuthState>(
    () => ({ isAuthenticated: Boolean(token), login, signInWithToken, logout }),
    [token, login, signInWithToken, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
