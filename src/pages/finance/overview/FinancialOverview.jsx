import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { BarChart3 } from "lucide-react";
import Breadcrumb from "../../../components/Breadcrumb/Breadcrumb";
import { isFinanceEnabled } from "../../../utils/applicationRoutes";
import { AP_ROUTES } from "../../accounts-payable/constants/routes";
import { useFinanceAccess } from "../hooks/useFinanceAccess";
import { OVERVIEW_DATA, CUSTOMERS, VENDORS, DEPARTMENTS } from "./data/overviewMockData";
import { buildOverviewModel, rankCustomersByOutstanding, rankDepartmentsBySpend, rankVendorsByOutstanding } from "./data/overviewSelectors";
import { useOverviewFilters } from "./hooks/useOverviewFilters";
import FilterPanel, { ActiveFilters } from "./components/FilterPanel";
import DetailDrawer from "./components/DetailDrawer";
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
  const [detail, setDetail] = useState(null);
  const [queueTab, setQueueTab] = useState("approvals");
  const [scrollTarget, setScrollTarget] = useState(null);
  const [loading, setLoading] = useState(false);
  const timer = useRef(null);

  const { range, prevRange, customer, vendor, department } = filters;
  const model = useMemo(
    () => buildOverviewModel(OVERVIEW_DATA, { range, prevRange, filters: { customer, vendor, department }, vendors: VENDORS }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [range.start, range.end, prevRange.start, prevRange.end, customer, vendor, department]
  );

  // Customer dropdown: ranked by outstanding, ignoring the customer filter itself.
  const customerRanking = useMemo(
    () => rankCustomersByOutstanding(OVERVIEW_DATA, { range, filters: { vendor, department } }),
    [range, vendor, department]
  );
  const vendorRanking = useMemo(
    () => rankVendorsByOutstanding(OVERVIEW_DATA, { range, filters: { customer, department } }),
    [range, customer, department]
  );
  const departmentRanking = useMemo(
    () => rankDepartmentsBySpend(OVERVIEW_DATA, { range, filters: { customer, vendor } }),
    [range, customer, vendor]
  );

  // Scroll after render, so a section opened by the same click is already laid out.
  useEffect(() => {
    if (!scrollTarget) return;
    document.getElementById(scrollTarget.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [scrollTarget]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const scrollTo = useCallback((id) => setScrollTarget({ id, at: Date.now() }), []);

  const openRow = useCallback((row) => setDetail({ type: row.module, module: row.module, record: row.raw }), []);
  const closeDetail = useCallback(() => setDetail(null), []);

  // Filters were applied or reset: show the content loading, then the new figures
  // (a real API would fetch here).
  const showLoading = useCallback(() => {
    setLoading(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setLoading(false), LOAD_MS);
  }, []);

  if (!isFinanceEnabled()) return <Navigate to="/dashboard" replace />;

  // Existing module pages, offered only when the user's roles can open them.
  // Records open the module's list page; "Open module" opens its dashboard.
  const moduleLinks = {
    ar: modules.ar.visible ? modules.ar.to : undefined,
    ap: modules.ap.visible ? AP_ROUTES.INVOICE_LIST : undefined,
    exp: modules.xms.visible ? modules.xms.to : undefined,
  };
  const moduleHomes = {
    ar: modules.ar.visible ? modules.ar.to : undefined,
    ap: modules.ap.visible ? modules.ap.to : undefined,
    exp: modules.xms.visible ? modules.xms.to : undefined,
  };

  const ctx = {
    filters,
    loading,
    scrollTo,
    openRow,
    queueTab,
    setQueueTab,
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
            <h1 className="font-heading text-2xl font-semibold tracking-tight text-slate-900">Financial Dashboard</h1>
            <p className="mt-0.5 text-sm text-slate-500">Receivables, payables and expenses in one place — filter by period, customer, vendor or department.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FilterPanel
            filters={filters}
            customers={CUSTOMERS}
            vendors={VENDORS}
            departments={DEPARTMENTS}
            customerRanking={customerRanking}
            vendorRanking={vendorRanking}
            departmentRanking={departmentRanking}
            onApplied={showLoading}
          />
        </div>
      </header>

      <ActiveFilters filters={filters} customers={CUSTOMERS} vendors={VENDORS} onChanged={showLoading} />

      <div aria-busy={loading} className={`transition-opacity ${loading ? "pointer-events-none opacity-60" : ""}`}>
        <AllModulesView model={model} ctx={ctx} />
      </div>

      <DetailDrawer detail={detail} onClose={closeDetail} moduleLinks={moduleLinks} />
    </div>
  );
}
