import type { TKey } from "../i18n";
import {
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
}

// Four places, same on phone and desktop. Import, transfers, income and
// people live inside Lançamentos; account and admin inside Ajustes.
export const navItems: NavItem[] = [
  { to: "/", label: "nav.home", icon: House, end: true },
  { to: "/transactions", label: "nav.transactions", icon: ListBullets },
  { to: "/budget", label: "nav.budget", icon: ChartPieSlice },
  { to: "/settings", label: "nav.settings", icon: Gear },
];
