import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { financeOverviewService } from "../api/financeOverviewApi";
import { adaptExpenseOverview } from "../data/expenseAdapter";
import { ALL } from "../data/overviewSelectors";
import { AS_OF } from "../data/periods";

/**
 * The expense slice of the Financial Overview, live from the Expense Management Service.
 *
 * Two calls, both driven by the dashboard's own filters:
 *   /xms/finance/overview/departments — the filter's options, and each department's spend
 *   /xms/finance/overview/expenses    — metrics (this period and the previous one), the monthly
 *                                       trend, categories, budgets and the attention list
 *
 * The page filters by department NAME (that is what the URL and the budget chart carry), while XMS
 * keys departments by the Employee Onboarding UUID, so the name is resolved against the departments
 * list before the second call. A department the list does not know is treated as "all", rather than
 * silently returning someone else's figures.
 */
export function useExpenseOverview({ range, department }) {
  const [departments, setDepartments] = useState([]);
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);
  // Only the first load blanks the page; later ones keep the previous figures on screen.
  const loadedOnce = useRef(false);

  const reload = useCallback(() => setReloadToken((n) => n + 1), []);

  const { start, end } = range;

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    (async () => {
      setLoading(true);
      setError(null);
      try {
        const departmentsRes = await financeOverviewService.getDepartments(
          { from: start, to: end },
          { signal: controller.signal }
        );
        const list = departmentsRes?.data?.data?.departments ?? [];
        if (!active) return;
        setDepartments(list);

        const match = department && department !== ALL
          ? list.find((d) => d.departmentName === department)
          : null;
        const expensesRes = await financeOverviewService.getExpenses(
          { from: start, to: end, departmentId: match?.departmentUuid },
          { signal: controller.signal }
        );
        if (!active) return;
        setPayload(expensesRes?.data?.data ?? null);
        loadedOnce.current = true;
      } catch (e) {
        if (!active || controller.signal.aborted) return;
        setError(e);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [start, end, department, reloadToken]);

  // Department spend is always the unfiltered list, so the budget card keeps every department
  // while one of them is selected.
  const expense = useMemo(
    () => adaptExpenseOverview(payload, { departments, asOf: AS_OF }),
    [payload, departments]
  );

  return {
    expense,
    departmentNames: useMemo(() => departments.map((d) => d.departmentName), [departments]),
    loading,
    error,
    hasData: loadedOnce.current && !!expense,
    reload,
  };
}
