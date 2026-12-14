import { CalendarCheck, House, ListChecks, User, type LucideIcon } from "lucide-react";
import type { MessageKey } from "../../shared/i18n";
import { CHORES_PATH, HOME_PATH, ME_PATH, normalizePath, TODAY_PATH } from "./routes";

export interface Tab {
  path: string;
  labelKey: MessageKey;
  icon: LucideIcon;
}

/** The four bottom tabs, in order. */
export const NAV_ITEMS: readonly Tab[] = [
  { path: TODAY_PATH, labelKey: "nav.today", icon: CalendarCheck },
  { path: CHORES_PATH, labelKey: "nav.chores", icon: ListChecks },
  { path: HOME_PATH, labelKey: "nav.home", icon: House },
  { path: ME_PATH, labelKey: "nav.me", icon: User },
];

/** Whether `pathname` is on the tab: Today only exactly (every path is under "/"), the others on their path or beneath it. */
export function isCurrent(tabPath: string, pathname: string): boolean {
  const path = normalizePath(pathname);
  if (tabPath === TODAY_PATH) return path === TODAY_PATH;
  return path === tabPath || path.startsWith(`${tabPath}/`);
}
