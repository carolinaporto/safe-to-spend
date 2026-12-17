import { lazy, Suspense, type ComponentType, type ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";

import { AppShell } from "./app/AppShell";
import { ONBOARDING_PATH, PlanGate } from "./app/PlanGate";
import { useAuth } from "./auth/AuthContext";
import { Muted } from "./components/ui";
import { useT } from "./i18n";
import { ledgerPath, settingsPath } from "./lib/routes";
import { AcceptInvite } from "./pages/AcceptInvite";
import { Login } from "./pages/Login";
import { ResetPassword } from "./pages/ResetPassword";

// Signed-in pages load on demand, so the first paint (and the login page)
// doesn't wait for charts, tables and the wizard.
function page<K extends string>(
  load: () => Promise<Record<K, ComponentType>>,
  name: K,
) {
  return lazy(() => load().then((m) => ({ default: m[name] })));
}

const Budget = page(() => import("./pages/Budget"), "Budget");
const Insights = page(() => import("./pages/Insights"), "Insights");
const Home = page(() => import("./pages/Home"), "Home");
const Onboarding = page(() => import("./pages/Onboarding"), "Onboarding");
const Settings = page(() => import("./pages/Settings"), "Settings");
const Transactions = page(() => import("./pages/Transactions"), "Transactions");

function Loading() {
  const t = useT();
  return <Muted>{t("common.loading")}</Muted>;
}

const wait = (node: ReactNode) => <Suspense fallback={<Loading />}>{node}</Suspense>;

/** Mounted only when signed in. */
function SignedInRoutes() {
  return (
    <PlanGate>
      <Routes>
        <Route path={ONBOARDING_PATH} element={wait(<Onboarding />)} />
        <Route path="invite/:token" element={<AcceptInvite />} />
        <Route path="reset/:token" element={<ResetPassword />} />
        <Route element={<AppShell />}>
          <Route index element={wait(<Home />)} />
          <Route path="transactions" element={wait(<Transactions />)} />
          <Route path="budget" element={wait(<Budget />)} />
          <Route path="insights" element={wait(<Insights />)} />
          <Route path="settings" element={wait(<Settings />)} />
          {/* Old pages, now tabs of Lançamentos or sections of Ajustes. */}
          <Route path="import" element={<Navigate to={ledgerPath("review", { import: "1" })} replace />} />
          <Route path="transfers" element={<Navigate to={ledgerPath("transfers")} replace />} />
          <Route path="people" element={<Navigate to={ledgerPath("people")} replace />} />
          <Route path="income" element={<Navigate to={ledgerPath("income")} replace />} />
          <Route path="account" element={<Navigate to={settingsPath("access")} replace />} />
          {/* Ajustes hides the section from non-admins; the API answers them 404 anyway. */}
          <Route path="admin" element={<Navigate to={settingsPath("admin")} replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </PlanGate>
  );
}

export function App() {
  const { isAuthenticated } = useAuth();

  if (!isAuthenticated) {
    return (
      <Routes>
        {/* Account links work signed out (that's the point of them). */}
        <Route path="invite/:token" element={<AcceptInvite />} />
        <Route path="reset/:token" element={<ResetPassword />} />
        <Route path="*" element={<Login />} />
      </Routes>
    );
  }

  return <SignedInRoutes />;
}
