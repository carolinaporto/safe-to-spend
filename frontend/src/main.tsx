import "@fontsource-variable/inter-tight";
import "@fontsource-variable/jetbrains-mono";

import { IconContext } from "@phosphor-icons/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import { App } from "./App";
import { AuthProvider } from "./auth/AuthContext";
import { I18nProvider, readLocale, setLocale } from "./i18n";
import { ToastProvider } from "./components/Toast";
import { queryClient } from "./lib/queryClient";
import {
  applyDocumentTheme,
  readThemePreference,
  resolveThemeMode,
  ThemeModeProvider,
} from "./lib/themeMode";
import { GlobalStyle } from "./styles/GlobalStyle";

// One icon weight for the whole app.
const iconContext = { weight: "regular" as const, size: 20 };

// Resolve the theme synchronously, before the first render, so the first
// paint is already right (the CSP forbids an inline script in index.html;
// index.html's inline <style> covers the "system" case even earlier).
const initialPreference = readThemePreference();
const initialLocale = readLocale();
setLocale(initialLocale);
applyDocumentTheme(resolveThemeMode(initialPreference));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeModeProvider initialPreference={initialPreference}>
      <IconContext.Provider value={iconContext}>
        <GlobalStyle />
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <I18nProvider initialLocale={initialLocale}>
              <AuthProvider>
                <ToastProvider>
                  <App />
                </ToastProvider>
              </AuthProvider>
            </I18nProvider>
          </BrowserRouter>
        </QueryClientProvider>
      </IconContext.Provider>
    </ThemeModeProvider>
  </StrictMode>,
);
