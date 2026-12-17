import type { TKey } from "../i18n";
import {
  ChartLineUp,
  ChartPieSlice,
  Gear,
  House,
  ListBullets,
  type Icon,
} from "@phosphor-icons/react";

export interface NavItem {
  to: string;
  /** Translation key for the label. */
  label: TKey;
  icon: Icon;
  end?: boolean;
  /** Left out of the phone's bottom bar (no room); reached from Início. */
  desktopOnly?: boolean;
}

// Five places on desktop; the phone's bottom bar fits four around "+ Gasto",
// so Análises is reached from Início there. Import, transfers, income and
// people live inside Lançamentos; account and admin inside Ajustes.
export const navItems: NavItem[] = [
  { to: "/", label: "nav.home", icon: House, end: true },
  { to: "/transactions", label: "nav.transactions", icon: ListBullets },
  { to: "/budget", label: "nav.budget", icon: ChartPieSlice },
  { to: "/insights", label: "nav.insights", icon: ChartLineUp, desktopOnly: true },
  { to: "/settings", label: "nav.settings", icon: Gear },
];
