import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ThemeProvider } from "styled-components";

import { buildTheme, palettes, type ThemeMode } from "../theme";

/** What the user picked. "system" follows prefers-color-scheme live. */
export type ThemePreference = "system" | "light" | "dark";

const STORAGE_KEY = "sts.theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

/** Per-device choice, read synchronously so the first render is right. */
export function readThemePreference(): ThemePreference {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {
    // storage blocked (private mode): fall back to the system
  }
  return "system";
}

function writeThemePreference(pref: ThemePreference) {
  try {
    if (pref === "system") window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    // ignore — the choice just won't survive a reload
  }
}

function systemMode(): ThemeMode {
  return typeof window !== "undefined" &&
    window.matchMedia?.(DARK_QUERY).matches
    ? "dark"
    : "light";
}

export function resolveThemeMode(pref: ThemePreference): ThemeMode {
  return pref === "system" ? systemMode() : pref;
}

/** Paint the document itself (html background, native controls, browser
 *  chrome) for `mode`. Called before React's first render and on change. */
export function applyDocumentTheme(mode: ThemeMode) {
  const root = document.documentElement;
  const bg = palettes[mode].color.bg;
  root.dataset.theme = mode;
  root.style.colorScheme = mode;
  root.style.backgroundColor = bg;
  for (const meta of document.querySelectorAll<HTMLMetaElement>(
    'meta[name="theme-color"]',
  )) {
    meta.content = bg;
    meta.removeAttribute("media");
  }
}

interface ThemeModeValue {
  preference: ThemePreference;
  mode: ThemeMode;
  setPreference: (pref: ThemePreference) => void;
}

const ThemeModeContext = createContext<ThemeModeValue | null>(null);

export function ThemeModeProvider({
  initialPreference,
  children,
}: {
  initialPreference: ThemePreference;
  children: ReactNode;
}) {
  const [preference, setPref] = useState(initialPreference);
  const [system, setSystem] = useState<ThemeMode>(systemMode);

  // Follow the OS live while on "system".
  useEffect(() => {
    const mq = window.matchMedia?.(DARK_QUERY);
    if (!mq) return;
    const onChange = () => setSystem(mq.matches ? "dark" : "light");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Keep several tabs of the app in step.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setPref(readThemePreference());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const mode: ThemeMode = preference === "system" ? system : preference;

  useLayoutEffect(() => {
    applyDocumentTheme(mode);
  }, [mode]);

  const setPreference = useCallback((pref: ThemePreference) => {
    writeThemePreference(pref);
    setPref(pref);
  }, []);

  const theme = useMemo(() => buildTheme(mode), [mode]);
  const value = useMemo(
    () => ({ preference, mode, setPreference }),
    [preference, mode, setPreference],
  );

  return (
    <ThemeModeContext.Provider value={value}>
      <ThemeProvider theme={theme}>{children}</ThemeProvider>
    </ThemeModeContext.Provider>
  );
}

export function useThemeMode(): ThemeModeValue {
  const ctx = useContext(ThemeModeContext);
  if (!ctx) throw new Error("useThemeMode outside ThemeModeProvider");
  return ctx;
}
