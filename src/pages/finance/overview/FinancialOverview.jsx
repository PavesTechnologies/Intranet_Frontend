import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { AlertTriangle, BarChart3 } from "lucide-react";
import Breadcrumb from "../../../components/Breadcrumb/Breadcrumb";
import { isFinanceEnabled } from "../../../utils/applicationRoutes";
import { useFinanceAccess } from "../hooks/useFinanceAccess";
import { buildOverviewModel, departmentsForBudgetCard, MODULE_LABELS } from "./data/overviewSelectors";
import { emptyExpenseOverview } from "./data/expenseAdapter";
import { useOverviewFilters } from "./hooks/useOverviewFilters";
import { useExpenseOverview } from "./hooks/useExpenseOverview";
import { useApOverview } from "./hooks/useApOverview";
import { useArOverview } from "./hooks/useArOverview";
import FilterBar from "./components/FilterPanel";
import AllModulesView from "./views/AllModulesView";

/**
 * Financial Overview — unified dashboard across Accounts Receivable, Accounts
 * Payable and Expense Management.
 *
 * The EXPENSE figures are live: the Expense Management Service aggregates them for the selected
 * period and department (see ./hooks/useExpenseOverview.js), so the department filter's options
 * are real departments and every expense number on the page comes from real claims.
 *
 * The PAYABLES figures are live too: Accounts Payable aggregates them for the selected period and
 * vendor (see ./hooks/useApOverview.js), so the vendor filter's options are real vendors and every
 * AP number — billed, paid, outstanding, ageing, the vendor table and the payment queues — comes
 * from real invoices.
 *
 * The RECEIVABLES figures are live as well: Accounts Receivable aggregates them for the selected
 * period and customer (see ./hooks/useArOverview.js), so the customer filter's options are real
 * customers and every AR number — invoiced, collected, outstanding, ageing, the customer table and
 * the overdue queue — comes from real invoices. AR reports in one currency and says in
 * model.arNotes what that leaves out.
 *
 * No part of this page reads sample data any more.
 *
 * PARTIAL FAILURE: the three services are independent, so one of them failing
 * no longer costs the page the other two. The module that failed says so in its
 * own card and can be retried on its own; its figures are withheld everywhere
 * else rather than counted as zero, which is why the cross-module lines (net
 * cash flow, the roll-up KPIs, spending by category, the merged queues) check
 * model.has(...) before they print a number. Only all three failing gives the
 * whole-page error.
 *
 * Module destinations reuse the existing routes and are offered only when the user's roles allow
 * them (useFinanceAccess).
 */
export default function FinancialOverview() {
  const filters = useOverviewFilters();
  const navigate = useNavigate();
  const { modules, reportsRoute, canOpenReports } = useFinanceAccess();
  const [scrollTarget, setScrollTarget] = useState(null);

  const { range, prevRange, customer, vendor, department } = filters;
  const expenses = useExpenseOverview({ range, department });
  const payables = useApOverview({ range, prevRange, vendor });
  const receivables = useArOverview({ range, prevRange, customer });

  const { expense, departmentNames } = expenses;
  const { ap, hasAp, vendors } = payables;
  const { ar, hasAr, customers } = receivables;
  const loading = expenses.loading || payables.loading || receivables.loading;

  /**
   * One module failing no longer blanks the page. A module that answered keeps
   * its own figures on screen; the one that did not says so in its own card,
   * and every figure that spans modules is withheld rather than computed from a
   * gap (see `available` in ./data/overviewSelectors.js).
   */
  const failures = useMemo(
    () => ({
      ar: receivables.loading ? null : receivables.error ?? null,
      ap: payables.loading ? null : payables.error ?? null,
      exp: expenses.loading ? null : expenses.error ?? null,
    }),
    [receivables.loading, receivables.error, payables.loading, payables.error, expenses.loading, expenses.error]
  );

  // A module is available once its service answered; a failed one is not, even
  // when an earlier answer is still in hand, because it may now be stale.
  const available = useMemo(
    () => ({ ar: hasAr && !failures.ar, ap: hasAp && !failures.ap, exp: !!expense && !failures.exp }),
    [hasAr, hasAp, expense, failures]
  );

  const retry = useMemo(
    () => ({ ar: receivables.reload, ap: payables.reload, exp: expenses.reload }),
    [receivables.reload, payables.reload, expenses.reload]
  );
  const reload = useCallback(() => {
    expenses.reload();
    payables.reload();
    receivables.reload();
  }, [expenses.reload, payables.reload, receivables.reload]);

  // Every module down means there is nothing to show; one or two still is.
  const allFailed = !!failures.ar && !!failures.ap && !!failures.exp;
  const anyAnswered = available.ar || available.ap || available.exp;

  // Built as soon as one module has answered; the rest render as unavailable.
  const model = useMemo(
    () => (anyAnswered
      // AR and AP adapt a missing payload to their EMPTY_* shape already; XMS
      // returns null, so it gets the same treatment here. None of these zeros
      // are shown: `available` keeps them out of every figure.
      ? buildOverviewModel({ range, prevRange, ar, ap, expense: expense ?? emptyExpenseOverview(), available })
      : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [range.start, range.end, prevRange.start, prevRange.end, expense, ap, ar, anyAnswered, available]
  );

  // The budget card lists every department, even while one is selected.
  const allDepartments = useMemo(() => (expense ? departmentsForBudgetCard(expense) : []), [expense]);

  // Scroll after render, so a section opened by the same click is already laid out.
  useEffect(() => {
    if (!scrollTarget) return;
    document.getElementById(scrollTarget.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [scrollTarget]);

  const scrollTo = useCallback((id) => setScrollTarget({ id, at: Date.now() }), []);

  if (!isFinanceEnabled()) return <Navigate to="/dashboard" replace />;

  // Module dashboards, offered only when the user's roles can open them.
  const moduleHomes = {
    ar: modules.ar.visible ? modules.ar.to : undefined,
    ap: modules.ap.visible ? modules.ap.to : undefined,
    exp: modules.xms.visible ? modules.xms.to : undefined,
  };

  // The modules whose services failed, named for the banner at the top.
  const downModules = Object.keys(MODULE_LABELS).filter((k) => failures[k]);

  const ctx = {
    filters,
    allDepartments,
    // Which services answered, what went wrong with the rest, and how to ask
    // one of them again on its own.
    available,
    failures,
    describeFailure,
    retry,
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
        customers={customers}
        vendors={vendors}
        departments={departmentNames}
      />

      {allFailed ? (
        <ErrorState onRetry={reload} />
      ) : model ? (
        <div aria-busy={loading} className={`transition-opacity ${loading ? "pointer-events-none opacity-60" : ""}`}>
          {downModules.length > 0 && <PartialBanner modules={downModules} onRetry={reload} />}
          <AllModulesView model={model} ctx={ctx} />
        </div>
      ) : (
        <LoadingState />
      )}

    </div>
  );
}

/** A placeholder block that pulses while the real figure is on its way. */
function Bar({ className = "" }) {
  return <div className={`animate-pulse rounded bg-slate-200 ${className}`} aria-hidden="true" />;
}

/** One module card's shape: header row, then the headline figures box. */
function ModuleSkeleton() {
  return (
    <div className="flex min-w-0 flex-col bg-white p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <Bar className="h-7 w-7 shrink-0 rounded-lg" />
          <Bar className="h-4 w-36" />
        </div>
        <Bar className="h-4 w-12 shrink-0" />
      </div>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-xl bg-slate-100 px-4 py-3 ring-1 ring-inset ring-slate-200/80">
        <div className="min-w-0">
          <Bar className="h-2.5 w-20 bg-slate-300/70" />
          <Bar className="mt-2 h-6 w-28 bg-slate-300/70" />
        </div>
        <div className="border-l border-slate-300 pl-4">
          <Bar className="h-2.5 w-14 bg-slate-300/70" />
          <Bar className="ml-auto mt-2 h-5 w-12 bg-slate-300/70" />
        </div>
      </div>
    </div>
  );
}

/**
 * First load: the page has no figures yet, so it draws its own layout in grey -
 * the KPI row, the three module cards and the panels below - instead of a line
 * of text. The shapes are the ones the real figures land in, so nothing jumps
 * when they arrive.
 */
function LoadingState() {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="space-y-5">
      <span className="sr-only">Loading the financial dashboard…</span>

      {/* KPI row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ring-1 ring-slate-200/70">
            <div className="flex items-center justify-between gap-2">
              <Bar className="h-3 w-24" />
              <Bar className="h-8 w-8 shrink-0 rounded-lg" />
            </div>
            <Bar className="mt-4 h-7 w-32" />
            <Bar className="mt-3 h-3 w-20" />
          </div>
        ))}
      </div>

      {/* Module flow */}
      <div>
        <Bar className="h-4 w-28" />
        <Bar className="mt-2 h-3 w-80 max-w-full" />
        <div className="mt-3 grid min-w-0 gap-px overflow-hidden rounded-2xl bg-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ring-1 ring-slate-200/70 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <ModuleSkeleton key={i} />
          ))}
        </div>
      </div>

      {/* Cash position and Needs attention */}
      <div className="grid min-w-0 gap-px overflow-hidden rounded-2xl bg-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ring-1 ring-slate-200/70 xl:grid-cols-3">
        <div className="min-w-0 bg-white p-5 xl:col-span-2">
          <Bar className="h-4 w-40" />
          <Bar className="mt-5 h-48 w-full" />
        </div>
        <div className="min-w-0 bg-white p-5">
          <Bar className="h-4 w-32" />
          <div className="mt-5 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Bar key={i} className="h-12 w-full" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** All three services failed, so there is not one real figure to put on screen. */
function ErrorState({ onRetry }) {
  return (
    <div role="alert" className="rounded-xl bg-white p-10 text-center shadow-sm ring-1 ring-slate-200/70">
      <AlertTriangle className="mx-auto h-6 w-6 text-amber-600" aria-hidden="true" />
      <p className="mt-2 text-sm font-semibold text-slate-900">The figures could not be loaded</p>
      <p className="mt-1 text-sm text-slate-500">None of the three services answered: Accounts Receivable, Accounts Payable and Expense Management are all unreachable. When any one of them answers, the dashboard shows that module's figures and marks the rest unavailable.</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 inline-flex h-9 items-center rounded-lg bg-[#0A0082] px-4 text-sm font-medium text-white transition hover:bg-[#0A0082]/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40"
      >
        Try again
      </button>
    </div>
  );
}

/** A refresh failed but the previous figures are still on screen - say so rather than pretend. */
/**
 * What the backend said, in the plainest words available: its own message when
 * it sent one, otherwise the HTTP status, otherwise the network error. Never a
 * bare "something went wrong", which tells nobody what to do next.
 */
export function describeFailure(error) {
  if (!error) return "";
  const data = error.response?.data;
  const fromBody =
    (typeof data === "string" && data.trim()) ||
    data?.detail ||
    data?.message ||
    data?.error;
  if (fromBody && typeof fromBody === "string") return fromBody;
  const status = error.response?.status;
  if (status) return `The service answered ${status}${error.response?.statusText ? ` ${error.response.statusText}` : ""}.`;
  if (error.code === "ECONNABORTED") return "The request timed out.";
  if (error.message === "Network Error") return "The service could not be reached.";
  return error.message || "The service did not answer.";
}

/** Some modules answered and some did not: say which, above the figures. */
function PartialBanner({ modules, onRetry }) {
  const names = modules.map((m) => MODULE_LABELS[m]);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  return (
    <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900 ring-1 ring-amber-200">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        {list} did not answer. The figures below leave {names.length > 1 ? "them" : "it"} out, and anything that needs {names.length > 1 ? "them" : "it"} is shown as unavailable rather than counted as zero.
      </span>
      <button type="button" onClick={onRetry} className="shrink-0 font-semibold underline underline-offset-2">
        Retry all
      </button>
    </div>
  );
}

