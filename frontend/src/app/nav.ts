import {
  ArrowsLeftRight,
  ChartPieSlice,
  FileArrowUp,
  Gear,
  House,
  ListBullets,
  ShieldCheck,
  TrendUp,
  UserCircle,
  Users,
  type Icon,
} from "@phosphor-icons/react";

export interface NavItem {
  to: string;
  label: string;
  icon: Icon;
  end?: boolean;
  /** Hidden when the instance runs with import disabled (demo mode). */
  requiresImport?: boolean;
  /** Shown to admins only. */
  requiresAdmin?: boolean;
}

export const navItems: NavItem[] = [
  { to: "/", label: "Home", icon: House, end: true },
  { to: "/transactions", label: "Transactions", icon: ListBullets },
  { to: "/import", label: "Import", icon: FileArrowUp, requiresImport: true },
  { to: "/transfers", label: "Transfers", icon: ArrowsLeftRight },
  { to: "/budget", label: "Budget", icon: ChartPieSlice },
  { to: "/people", label: "People", icon: Users },
  { to: "/income", label: "Income", icon: TrendUp },
  { to: "/settings", label: "Settings", icon: Gear },
  { to: "/account", label: "Account", icon: UserCircle },
  { to: "/admin", label: "Admin", icon: ShieldCheck, requiresAdmin: true },
];
