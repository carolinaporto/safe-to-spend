import { Navigate, Route, Routes } from "react-router-dom";

import { AppShell } from "./app/AppShell";
import { ONBOARDING_PATH, PlanGate } from "./app/PlanGate";
import { useAuth } from "./auth/AuthContext";
import { useMe } from "./lib/access";
import { AcceptInvite } from "./pages/AcceptInvite";
import { Account } from "./pages/Account";
import { Admin } from "./pages/Admin";
import { Budget } from "./pages/Budget";
import { Home } from "./pages/Home";
import { Import } from "./pages/Import";
import { Income } from "./pages/Income";
import { Login } from "./pages/Login";
import { Onboarding } from "./pages/Onboarding";
import { People } from "./pages/People";
import { ResetPassword } from "./pages/ResetPassword";
import { Settings } from "./pages/Settings";
import { Transactions } from "./pages/Transactions";
import { Transfers } from "./pages/Transfers";

/** Mounted only when signed in, so `useMe` never runs without a token. */
function SignedInRoutes() {
  const me = useMe();
  return (
    <PlanGate>
      <Routes>
        <Route path={ONBOARDING_PATH} element={<Onboarding />} />
        <Route path="invite/:token" element={<AcceptInvite />} />
        <Route path="reset/:token" element={<ResetPassword />} />
        <Route element={<AppShell />}>
          <Route index element={<Home />} />
          <Route path="transactions" element={<Transactions />} />
          <Route path="import" element={<Import />} />
          <Route path="transfers" element={<Transfers />} />
          <Route path="budget" element={<Budget />} />
          <Route path="people" element={<People />} />
          <Route path="income" element={<Income />} />
          <Route path="settings" element={<Settings />} />
          <Route path="account" element={<Account />} />
          {/* Hidden from non-admins; the API answers them 404 anyway. */}
          {me.data?.is_admin && <Route path="admin" element={<Admin />} />}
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
