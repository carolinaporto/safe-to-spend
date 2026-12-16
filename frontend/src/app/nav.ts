import type { TKey } from "../i18n";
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
  /** Translation key for the label. */
  label: TKey;
  icon: Icon;
  end?: boolean;
  /** Hidden when the instance runs with import disabled (demo mode). */
  requiresImport?: boolean;
  /** Shown to admins only. */
  requiresAdmin?: boolean;
}

export const navItems: NavItem[] = [
  { to: "/", label: "nav.home", icon: House, end: true },
  { to: "/transactions", label: "nav.transactions", icon: ListBullets },
  { to: "/import", label: "nav.import", icon: FileArrowUp, requiresImport: true },
  { to: "/transfers", label: "nav.transfers", icon: ArrowsLeftRight },
  { to: "/budget", label: "nav.budget", icon: ChartPieSlice },
  { to: "/people", label: "nav.people", icon: Users },
  { to: "/income", label: "nav.income", icon: TrendUp },
  { to: "/settings", label: "nav.settings", icon: Gear },
  { to: "/account", label: "nav.account", icon: UserCircle },
  { to: "/admin", label: "nav.admin", icon: ShieldCheck, requiresAdmin: true },
];
