import { useEffect, useState } from "react";
import { cashAdvanceApi } from "@/pages/expense-management/api/cashAdvanceApi";
import { buildXmsSidebarAlerts } from "@/pages/expense-management/utils/advanceAlerts";

const REFRESH_MS = 5 * 60 * 1000;

const listOf = (response) => {
  const raw = response?.data?.data ?? response?.data ?? [];
  return Array.isArray(raw) ? raw : raw.content || raw.items || raw.advances || [];
};

/**
 * Warnings shown beside Expense Management menu items (e.g. an overdue advance blocking new requests), keyed by path.
 * Loads the employee's own advances when enabled, again every 5 minutes and whenever {@code refreshKey} changes
 * (the sidebar passes the current path, so settling an advance clears the warning on the next page).
 */
export default function useXmsSidebarAlerts(enabled, refreshKey) {
  const [alerts, setAlerts] = useState({});
  useEffect(() => {
    if (!enabled) {
      setAlerts({});
      return undefined;
    }
    let live = true;
    const load = () =>
      cashAdvanceApi
        .getMyAdvances()
        .then((res) => live && setAlerts(buildXmsSidebarAlerts(listOf(res))))
        .catch(() => live && setAlerts({}));
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [enabled, refreshKey]);
  return alerts;
}
