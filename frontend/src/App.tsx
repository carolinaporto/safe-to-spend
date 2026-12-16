import { Navigate, Route, Routes } from "react-router-dom";

import { AppShell } from "./app/AppShell";
import { ONBOARDING_PATH, PlanGate } from "./app/PlanGate";
import { useAuth } from "./auth/AuthContext";
import { Budget } from "./pages/Budget";
import { Home } from "./pages/Home";
import { Import } from "./pages/Import";
import { Income } from "./pages/Income";
import { Login } from "./pages/Login";
import { Onboarding } from "./pages/Onboarding";
import { People } from "./pages/People";
import { Settings } from "./pages/Settings";
import { Transactions } from "./pages/Transactions";
import { Transfers } from "./pages/Transfers";

export function App() {
  const { isAuthenticated } = useAuth();

  if (!isAuthenticated) {
    return (
      <Routes>
        <Route path="*" element={<Login />} />
      </Routes>
    );
  }

  return (
    <PlanGate>
      <Routes>
        <Route path={ONBOARDING_PATH} element={<Onboarding />} />
        <Route element={<AppShell />}>
          <Route index element={<Home />} />
          <Route path="transactions" element={<Transactions />} />
          <Route path="import" element={<Import />} />
          <Route path="transfers" element={<Transfers />} />
          <Route path="budget" element={<Budget />} />
          <Route path="people" element={<People />} />
          <Route path="income" element={<Income />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </PlanGate>
  );
}
