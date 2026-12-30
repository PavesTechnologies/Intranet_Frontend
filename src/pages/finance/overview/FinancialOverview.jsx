import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { BarChart3 } from "lucide-react";
import Breadcrumb from "../../../components/Breadcrumb/Breadcrumb";
import { isFinanceEnabled } from "../../../utils/applicationRoutes";
import { useFinanceAccess } from "../hooks/useFinanceAccess";
import { OVERVIEW_DATA, CUSTOMERS, VENDORS, DEPARTMENTS } from "./data/overviewMockData";
import { buildOverviewModel, departmentsForBudgetCard } from "./data/overviewSelectors";
import { useOverviewFilters } from "./hooks/useOverviewFilters";
import FilterBar from "./components/FilterPanel";
import AllModulesView from "./views/AllModulesView";

/** Brief loading state after filters change, so the update is visible. */
const LOAD_MS = 600;

/**
 * Financial Overview — unified dashboard across Accounts Receivable, Accounts
 * Payable and Expense Management.
 *
 * Frontend-only: every figure comes from the illustrative sample data in
 * ./data/overviewMockData.js, derived through ./data/overviewSelectors.js. No
 * backend API is called. Module destinations reuse the existing routes and are
 * offered only when the user's roles allow them (useFinanceAccess).
 */
export default function FinancialOverview() {
  const filters = useOverviewFilters();
  const navigate = useNavigate();
  const { modules, reportsRoute, canOpenReports } = useFinanceAccess();
  const [scrollTarget, setScrollTarget] = useState(null);
  const [loading, setLoading] = useState(false);
  const timer = useRef(null);

  const { range, prevRange, customer, vendor, department } = filters;
  const model = useMemo(
    () => buildOverviewModel(OVERVIEW_DATA, { range, prevRange, filters: { customer, vendor, department }, vendors: VENDORS }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [range.start, range.end, prevRange.start, prevRange.end, customer, vendor, department]
  );

  // The budget card lists every department, even while one is selected.
  const allDepartments = useMemo(
    () => departmentsForBudgetCard(OVERVIEW_DATA, { range, filters: { customer, vendor } }),
    [range, customer, vendor]
  );

  // Scroll after render, so a section opened by the same click is already laid out.
  useEffect(() => {
    if (!scrollTarget) return;
    document.getElementById(scrollTarget.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [scrollTarget]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const scrollTo = useCallback((id) => setScrollTarget({ id, at: Date.now() }), []);


  // Filters were applied or reset: show the content loading, then the new figures
  // (a real API would fetch here).
  const showLoading = useCallback(() => {
    setLoading(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setLoading(false), LOAD_MS);
  }, []);

  if (!isFinanceEnabled()) return <Navigate to="/dashboard" replace />;

  // Module dashboards, offered only when the user's roles can open them.
  const moduleHomes = {
    ar: modules.ar.visible ? modules.ar.to : undefined,
    ap: modules.ap.visible ? modules.ap.to : undefined,
    exp: modules.xms.visible ? modules.xms.to : undefined,
  };

  const ctx = {
    filters,
    allDepartments,
    loading,
    scrollTo,
    openModule: (key) => moduleHomes[key] && navigate(moduleHomes[key]),
    canOpenModule: (key) => !!moduleHomes[key],
    openReports: canOpenReports ? () => navigate(reportsRoute) : undefined,
  };

  return (
    <div id="overview-top" className="min-w-0 scroll-mt-4 space-y-5">
      <Breadcrumb items={[{ label: "Finance Management" }, { label: "Financial Dashboard" }]} />

      <header className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0A0082] text-white sm:flex">
            <BarChart3 className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900">Financial Dashboard</h1>
            <p className="mt-0.5 text-sm text-slate-500">Receivables, payables and expenses in one place.</p>
          </div>
        </div>
      </header>

      <FilterBar
        filters={filters}
        customers={CUSTOMERS}
        vendors={VENDORS}
        departments={DEPARTMENTS}
        onApplied={showLoading}
      />

      <div aria-busy={loading} className={`transition-opacity ${loading ? "pointer-events-none opacity-60" : ""}`}>
        <AllModulesView model={model} ctx={ctx} />
      </div>

    </div>
  );
}
