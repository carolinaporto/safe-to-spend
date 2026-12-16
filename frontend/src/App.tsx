import { lazy, Suspense, type ComponentType, type ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";

import { AppShell } from "./app/AppShell";
import { ONBOARDING_PATH, PlanGate } from "./app/PlanGate";
import { useAuth } from "./auth/AuthContext";
import { Muted } from "./components/ui";
import { useT } from "./i18n";
import { useMe } from "./lib/access";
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

const Account = page(() => import("./pages/Account"), "Account");
const Admin = page(() => import("./pages/Admin"), "Admin");
const Budget = page(() => import("./pages/Budget"), "Budget");
const Home = page(() => import("./pages/Home"), "Home");
const Import = page(() => import("./pages/Import"), "Import");
const Income = page(() => import("./pages/Income"), "Income");
const Onboarding = page(() => import("./pages/Onboarding"), "Onboarding");
const People = page(() => import("./pages/People"), "People");
const Settings = page(() => import("./pages/Settings"), "Settings");
const Transactions = page(() => import("./pages/Transactions"), "Transactions");
const Transfers = page(() => import("./pages/Transfers"), "Transfers");

function Loading() {
  const t = useT();
  return <Muted>{t("common.loading")}</Muted>;
}

const wait = (node: ReactNode) => <Suspense fallback={<Loading />}>{node}</Suspense>;

/** Mounted only when signed in, so `useMe` never runs without a token. */
function SignedInRoutes() {
  const me = useMe();
  return (
    <PlanGate>
      <Routes>
        <Route path={ONBOARDING_PATH} element={wait(<Onboarding />)} />
        <Route path="invite/:token" element={<AcceptInvite />} />
        <Route path="reset/:token" element={<ResetPassword />} />
        <Route element={<AppShell />}>
          <Route index element={wait(<Home />)} />
          <Route path="transactions" element={wait(<Transactions />)} />
          <Route path="import" element={wait(<Import />)} />
          <Route path="transfers" element={wait(<Transfers />)} />
          <Route path="budget" element={wait(<Budget />)} />
          <Route path="people" element={wait(<People />)} />
          <Route path="income" element={wait(<Income />)} />
          <Route path="settings" element={wait(<Settings />)} />
          <Route path="account" element={wait(<Account />)} />
          {/* Hidden from non-admins; the API answers them 404 anyway. */}
          {me.data?.is_admin && <Route path="admin" element={wait(<Admin />)} />}
          {/* Don't bounce /admin to / before we know who this is. */}
          {me.isPending && <Route path="admin" element={null} />}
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
