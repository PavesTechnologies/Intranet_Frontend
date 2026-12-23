import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, Eye, FilePlus2, Inbox, Pencil, Search, XCircle } from "lucide-react";
import { showStatusToast } from "@/components/toastfy/toast";
import Button from "@/components/Button/Button";
import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import FormSelect from "@/components/forms/FormSelect";
import ConfirmationModal from "@/components/confirmation_modal/ConfirmationModal";
import Modal from "@/components/Modal/modal";
import { expenseReportService } from "@/pages/expense-management/api/expenseReportsApi";
import {
  LATE_REASON_OPTIONS,
  errorMessage,
  supplementaryClaimService,
  unwrap,
  unwrapList,
} from "@/pages/expense-management/api/supplementaryClaimApi";
import {
  SORT_OPTIONS,
  STAGES,
  TONE_CLASSES,
  claimProgress,
  claimPurpose,
  expenseSummary,
  listRowActionStates,
  filterAndSortClaims,
  summarizeClaims,
} from "@/pages/expense-management/pages/supplementary/supplementaryClaimList";
import PageViewToggle, { PAGE_VIEWS, usePageView } from "@/pages/expense-management/components/page-guide/PageViewToggle";
import SupplementaryClaimsGuide from "@/pages/expense-management/pages/supplementary/SupplementaryClaimsGuide";

// The report list comes back either as an array or as an object holding the rows under one of these keys.
const reportRows = (res) => {
  const payload = res?.data?.data;
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === "object") {
    return payload.reports || payload.expenseReports || payload.content || payload.data || [];
  }
  return [];
};

const formatDate = (value) => (value ? new Date(value).toLocaleDateString() : "—");
const formatMoney = (amount, currency) => {
  const value = Number(amount || 0);
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: currency || "INR" }).format(value);
  } catch {
    return `${currency || ""} ${value.toFixed(2)}`.trim();
  }
};
const BREADCRUMBS = [
  { label: "Expense Management", to: "/expense-management/dashboard" },
  { label: "Expenses", to: "/expense-management/expenses/my" },
  { label: "Supplementary Claims" },
];

const detailPath = (claimId) => `/expense-management/expenses/supplementary/${claimId}`;

// Reports that might be eligible. The backend decides the final eligibility (payment and cash advance settlement).
const CANDIDATE_REPORT_STATUSES = ["APPROVED", "REIMBURSED", "CLOSED"];

/**
 * Employee entry point for supplementary claims: a summary of the caller's claims, the claims table, and the way to
 * raise a new claim against a settled report. Eligibility is asked from the backend before a draft is created.
 */
export default function SupplementaryClaimsPage() {
  const navigate = useNavigate();
  const [claims, setClaims] = useState([]);
  const [loadingClaims, setLoadingClaims] = useState(true);
  const [claimsError, setClaimsError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sort, setSort] = useState("created-desc");
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const [settledReports, setSettledReports] = useState([]);
  // A failed report load is shown as an error with Retry, not as "none of your reports is ready".
  const [reportsError, setReportsError] = useState("");
  const [reportsLoadKey, setReportsLoadKey] = useState(0);
  // Titles of all the employee's reports, so each claim can say which report it belongs to by name.
  const [reportTitleById, setReportTitleById] = useState({});
  // Backend eligibility per candidate report: { [reportId]: { eligible, reason, hasCashAdvance } }.
  const [eligibilityById, setEligibilityById] = useState({});
  const [checkingAll, setCheckingAll] = useState(false);
  const [reportId, setReportId] = useState("");
  const [raiseOpen, setRaiseOpen] = useState(false);
  const closeRaise = () => setRaiseOpen(false);
  const [eligibility, setEligibility] = useState(null);
  const [checking, setChecking] = useState(false);
  const [form, setForm] = useState({ lateReasonCode: "", lateReasonText: "" });
  const [formError, setFormError] = useState("");
  const [creating, setCreating] = useState(false);

  const loadClaims = useCallback(() => {
    setLoadingClaims(true);
    setClaimsError("");
    return supplementaryClaimService
      .listMine()
      .then((res) => setClaims(unwrapList(res)))
      .catch((err) => setClaimsError(errorMessage(err, "Could not load your claims. Try again.")))
      .finally(() => setLoadingClaims(false));
  }, []);

  useEffect(() => {
    loadClaims();
  }, [loadClaims]);

  useEffect(() => {
    let cancelled = false;
    setReportsError("");
    expenseReportService
      .getAll({ limit: 1000, page: 1 })
      .then((res) => {
        if (cancelled) return;
        setReportTitleById(Object.fromEntries(reportRows(res).filter((r) => r.title).map((r) => [r.reportId, r.title])));
        setSettledReports(
          reportRows(res).filter((r) => CANDIDATE_REPORT_STATUSES.includes((r.reportStatus || "").toUpperCase())),
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setSettledReports([]);
        setReportsError(errorMessage(err, "Could not load your expense reports."));
      });
    return () => {
      cancelled = true;
    };
  }, [reportsLoadKey]);

  // Ask the backend about every candidate, so the dropdown lists only reports whose money is settled (paid by AP, or
  // settled against a reconciled cash advance) and the rest are shown with the reason they are not ready yet.
  useEffect(() => {
    if (!settledReports.length) return undefined;
    let cancelled = false;
    setCheckingAll(true);
    Promise.all(
      settledReports.map((r) =>
        supplementaryClaimService
          .eligibility(r.reportId)
          .then((res) => [r.reportId, unwrap(res)])
          .catch((err) => [r.reportId, { eligible: false, reason: errorMessage(err, "Could not check this report.") }]),
      ),
    )
      .then((pairs) => !cancelled && setEligibilityById(Object.fromEntries(pairs)))
      .finally(() => !cancelled && setCheckingAll(false));
    return () => {
      cancelled = true;
    };
  }, [settledReports]);
  const readyReports = settledReports.filter((r) => eligibilityById[r.reportId]?.eligible);
  const notReadyReports = settledReports.filter((r) => eligibilityById[r.reportId] && !eligibilityById[r.reportId].eligible);
  const settledHow = (r) => {
    const e = eligibilityById[r.reportId];
    if (e?.settleAgainstAdvanceId) return `balance carried to ${e.settleAgainstAdvanceTitle || "your next advance"}`;
    // Otherwise the claim is paid by AP: no advance, the advance was closed by repayment or salary deduction, or the
    // advance holding the carried balance is already in use.
    return "paid by AP";
  };
  // Reports are named by title. The number is added only when two reports share a title, so they can be told apart.
  const reportName = (r) => {
    const title = r.title || "Expense report";
    const twins = settledReports.filter((o) => (o.title || "Expense report") === title).length;
    return twins > 1 && r.reportNumber ? `${title} (${r.reportNumber})` : title;
  };

  const summary = useMemo(() => summarizeClaims(claims), [claims]);
  const visibleClaims = useMemo(
    () => filterAndSortClaims(claims, { search, status: statusFilter, sort, reportTitleById }),
    [claims, search, statusFilter, sort, reportTitleById],
  );
  const filtersActive = search.trim() !== "" || statusFilter !== "ALL";

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("ALL");
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await supplementaryClaimService.cancel(cancelTarget.claimId);
      showStatusToast(`Claim for ${claimPurpose(cancelTarget, reportTitleById).title} cancelled.`, "success");
      setCancelTarget(null);
      loadClaims();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not cancel this claim."), "error");
    } finally {
      setCancelling(false);
    }
  };

  const chooseReport = async (id) => {
    setReportId(id);
    setEligibility(null);
    setFormError("");
    if (!id) return;
    setChecking(true);
    try {
      const res = await supplementaryClaimService.eligibility(id);
      setEligibility(unwrap(res));
    } catch (err) {
      setEligibility({ eligible: false, reason: errorMessage(err, "Could not check this report.") });
    } finally {
      setChecking(false);
    }
  };

  // Opened from a report's "Create supplementary claim" button: preselect that report and check it.
  const [searchParams] = useSearchParams();
  const presetReport = searchParams.get("reportId");
  // "How it works" (the default) or "My claims" (the data). A link that names a report to claim against opens the data.
  const [view, setView] = usePageView(presetReport ? PAGE_VIEWS.DATA : PAGE_VIEWS.GUIDE);
  const showGuide = view === PAGE_VIEWS.GUIDE;
  useEffect(() => {
    if (presetReport && reportId !== presetReport && settledReports.some((r) => r.reportId === presetReport)) {
      setRaiseOpen(true);
      chooseReport(presetReport);
    }
    // chooseReport is recreated each render; the effect should run only when the preset or the report list changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetReport, settledReports]);

  const createDraft = async (e) => {
    e.preventDefault();
    setFormError("");
    if (!reportId || !eligibility?.eligible) return setFormError("Choose a report that is eligible for a supplementary claim.");
    if (!form.lateReasonCode) return setFormError("Choose the reason the expense is missing.");
    if (form.lateReasonCode === "OTHER" && form.lateReasonText.trim().length < 5) {
      return setFormError("Explain the reason in at least 5 characters.");
    }
    setCreating(true);
    try {
      const res = await supplementaryClaimService.create({
        reportId,
        lateReasonCode: form.lateReasonCode,
        lateReasonText: form.lateReasonText.trim() || null,
      });
      const created = unwrap(res);
      showStatusToast("Draft created. Add the missing expenses to submit it.", "success");
      navigate(detailPath(created.claimId));
    } catch (err) {
      setFormError(errorMessage(err, "Could not create the claim."));
    } finally {
      setCreating(false);
    }
  };

  const raiseClaim = () => setRaiseOpen(true);

  return (
    <div className="space-y-3">
      <Breadcrumb items={BREADCRUMBS} />

      {/* Page header: the same frame as My Expenses and My Advances. */}
      <header className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-[#0a174e]">My Supplementary Claims</h1>
          <p className="mt-0.5 text-xs text-gray-500">
            Claim an expense you missed on a report that is already paid. Your original report is not changed.
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
          <PageViewToggle view={showGuide ? PAGE_VIEWS.GUIDE : PAGE_VIEWS.DATA} onChange={setView} dataLabel="My claims" />
          <Button variant="primary" size="small" onClick={raiseClaim} className="w-full whitespace-nowrap shadow-sm !py-1.5 !text-xs sm:w-auto">
            <FilePlus2 size={14} aria-hidden="true" /> Raise a claim
          </Button>
        </div>
      </header>

      {/* Raise a new claim against a settled report, in a dialog opened from the page. */}
      <Modal isOpen={raiseOpen} onClose={closeRaise} title="Raise a new claim" subtitle="Choose the paid or settled report that is missing an expense or receipt." size="4xl"
        maxHeight="max-h-[90vh]" bodyClassName="min-h-[60vh] px-6 pt-5 pb-6 sm:px-8 sm:pt-6 sm:pb-8">
        <div className="flex flex-col gap-5">
        {!checkingAll && notReadyReports.length > 0 && (
          <details className="order-last rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs text-amber-900" data-not-ready-reports>
            <summary className="cursor-pointer font-semibold">
              {notReadyReports.length} approved report{notReadyReports.length === 1 ? " is" : "s are"} not paid or settled yet
            </summary>
            <ul className="mt-2 space-y-1">
              {notReadyReports.map((r) => (
                <li key={r.reportId}>
                  <span className="font-semibold">{reportName(r)}</span>: {eligibilityById[r.reportId].reason}
                </li>
              ))}
            </ul>
          </details>
        )}
        {reportsError ? (
          <div className="text-sm text-rose-700" role="alert">
            {reportsError}{" "}
            <button type="button" className="font-semibold underline" onClick={() => setReportsLoadKey((k) => k + 1)}>
              Retry
            </button>
          </div>
        ) : checkingAll ? (
          <p className="text-sm text-gray-500" role="status">Checking which of your reports are paid or settled…</p>
        ) : readyReports.length === 0 ? (
          <p className="text-sm text-gray-600" data-no-ready-reports>
            None of your reports is paid or settled yet. A claim can be added once the report is paid by AP, or settled against
            a closed cash advance.
          </p>
        ) : (
          <>
            <FormSelect
              label="Paid or settled report"
              name="reportId"
              value={reportId}
              onChange={(e) => chooseReport(e.target.value)}
              options={readyReports.map((r) => ({
                value: r.reportId,
                label: `${reportName(r)} — ${settledHow(r)}`,
              }))}
              placeholder="Select a report"
              maxVisibleOptions={6}
            />
            {checking && <p className="text-sm text-gray-500">Checking eligibility…</p>}
            {eligibility && !checking && (
              <p className={`text-sm ${eligibility.eligible ? "text-emerald-700" : "text-red-600"}`} role="status">
                {eligibility.eligible
                  ? "This report can take a supplementary claim."
                  : eligibility.reason}
                {eligibility.eligible && eligibility.settleAgainstAdvanceId && (
                  <span className="mt-1 block text-xs text-gray-600" data-settle-against>
                    This report's advance balance was carried forward to <b>{eligibility.settleAgainstAdvanceTitle || "your next advance"}</b>.
                    Once Finance approves the claim, up to{" "}
                    <b>{formatMoney(eligibility.settleAgainstRemaining, eligibility.currencyCode || "INR")}</b> (the balance carried
                    forward from this report's advance) is set against it, so nothing is paid to your bank for that part. Anything
                    above it is paid to you by AP.
                  </span>
                )}
              </p>
            )}
            {eligibility?.eligible && (
              <form onSubmit={createDraft} className="space-y-3" noValidate>
                <FormSelect
                  label="Why is the expense missing from the report?"
                  name="lateReasonCode"
                  value={form.lateReasonCode}
                  onChange={(e) => setForm({ ...form, lateReasonCode: e.target.value })}
                  options={LATE_REASON_OPTIONS}
                  placeholder="Select a reason"
                />
                <label className="block text-sm">
                  <span className="mb-1 block text-gray-600">Explanation {form.lateReasonCode === "OTHER" ? "(required)" : "(optional)"}</span>
                  <textarea rows={2} maxLength={2000} className="w-full rounded-md border border-gray-300 px-3 py-2"
                    value={form.lateReasonText} onChange={(e) => setForm({ ...form, lateReasonText: e.target.value })} />
                </label>
                {formError && <p className="text-sm text-red-600" role="alert">{formError}</p>}
                <Button variant="primary" size="small" type="submit" disabled={creating}>
                  Create draft claim
                </Button>
              </form>
            )}
          </>
        )}
        </div>
      </Modal>

      {showGuide ? (
        <SupplementaryClaimsGuide onRaiseClaim={raiseClaim} />
      ) : (
      <>
      {/* KPI cards. Every claim is in exactly one stage, so the stages add up to Total. Clicking a card filters the table. */}
      <section role="group" aria-label="Claim summary" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[{ key: "ALL", label: "Total claims", tone: "total", count: summary.total }, ...STAGES.map((s) => ({ ...s, count: summary.byStage[s.key].count }))].map((card) => {
          const active = statusFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setStatusFilter(active && card.key !== "ALL" ? "ALL" : card.key)}
              aria-pressed={active}
              className={`relative overflow-hidden rounded-xl border bg-white px-4 pb-3 pt-4 text-left shadow-sm transition hover:shadow-md ${active ? "border-indigo-400 ring-2 ring-indigo-100" : "border-gray-200"}`}
            >
              <span className={`absolute inset-x-0 top-0 h-1 ${ACCENT_CLASSES[card.tone]}`} aria-hidden="true" />
              <p className="truncate text-xs font-medium text-gray-500">{card.label}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[#0a174e]" data-testid={`summary-${card.key}`}>
                {loadingClaims ? "-" : card.count}
              </p>
            </button>
          );
        })}
      </section>

      {/* Claims table with search and sort. */}
      <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <h2 className="text-base font-semibold text-[#0a174e]">Your claims</h2>
          {!loadingClaims && !claimsError && claims.length > 0 && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <label className="relative block">
                <span className="sr-only">Search claims</span>
                <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Report, merchant or expense"
                  className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-8 pr-3 text-sm sm:w-64"
                />
              </label>
              <select
                aria-label="Sort claims"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
              >
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
          )}
        </div>

        {loadingClaims ? (
          <div className="space-y-2" role="status" aria-label="Loading claims">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-gray-100" />
            ))}
          </div>
        ) : claimsError ? (
          <div role="alert" className="flex flex-col items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-8 text-center">
            <AlertTriangle size={22} className="text-rose-500" aria-hidden="true" />
            <p className="text-sm font-medium text-rose-700">{claimsError}</p>
            <Button variant="outline" size="small" onClick={loadClaims}>Try again</Button>
          </div>
        ) : claims.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-gray-200 px-4 py-10 text-center">
            <Inbox size={26} className="text-gray-400" aria-hidden="true" />
            <p className="text-sm font-medium text-gray-700">No supplementary claims yet</p>
            <p className="text-xs text-gray-500">When a settled report is missing an expense, raise a claim for it.</p>
            <Button variant="primary" size="small" onClick={raiseClaim}>Raise a claim</Button>
          </div>
        ) : (
          <>
            <p className="mb-2 text-xs text-gray-500">
              Showing {visibleClaims.length} of {claims.length} claim{claims.length === 1 ? "" : "s"}
            </p>
            {visibleClaims.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-gray-200 px-4 py-8 text-center">
                <p className="text-sm text-gray-600">No claims match your search or filter.</p>
                <Button variant="outline" size="small" onClick={clearFilters}>Clear filters</Button>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg shadow-sm">
                <table className="w-full min-w-[960px] table-fixed border-collapse text-sm">
                  <colgroup>
                    <col className="w-[22%]" />
                    <col className="w-[11%]" />
                    <col className="w-[17%]" />
                    <col className="w-[17%]" />
                    <col className="w-[11%]" />
                    <col className="w-[11%]" />
                    <col className="w-[11%]" />
                  </colgroup>
                  <thead className="bg-gradient-to-r from-blue-900 to-indigo-900 text-left text-[11px] font-semibold uppercase tracking-wider text-white [&_th]:whitespace-nowrap">
                    <tr>
                      <th className="px-5 py-3">Claim for</th>
                      <th className="px-5 py-3">Raised on</th>
                      <th className="px-5 py-3">Trip dates</th>
                      <th className="px-5 py-3">Missing expenses</th>
                      <th className="px-5 py-3 text-right">Amount</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {visibleClaims.map((c) => (
                      <ClaimRow key={c.claimId} claim={c} reportTitleById={reportTitleById} onCancel={() => setCancelTarget(c)} />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>
      </>
      )}

      <ConfirmationModal
        isOpen={!!cancelTarget}
        title="Cancel Claim"
        message={`Cancel your claim for "${cancelTarget ? claimPurpose(cancelTarget, reportTitleById).title : ""}"? It will be closed and not paid. Your original report is not changed.`}
        confirmText="Cancel Claim"
        cancelText="Keep Claim"
        onConfirm={confirmCancel}
        onCancel={() => setCancelTarget(null)}
        isLoading={cancelling}
        variant="danger"
      />
    </div>
  );
}

const ACCENT_CLASSES = {
  total: "bg-[#0A0082]",
  warning: "bg-amber-400",
  info: "bg-indigo-400",
  success: "bg-emerald-500",
  muted: "bg-gray-300",
};

const DOT_CLASSES = {
  neutral: "bg-gray-400",
  info: "bg-indigo-500",
  warning: "bg-amber-500",
  success: "bg-emerald-500",
  danger: "bg-rose-500",
  muted: "bg-gray-300",
};

function StatusBadge({ tone, label }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${TONE_CLASSES[tone]}`}>
      {label}
    </span>
  );
}

/** One claim. Every row action is always shown; the ones that are not allowed are disabled, with the reason as a tooltip. */
function ClaimRow({ claim: c, reportTitleById, onCancel }) {
  const actions = listRowActionStates(c);
  const purpose = claimPurpose(c, reportTitleById);
  const expenses = expenseSummary(c);
  const progress = claimProgress(c);
  const path = detailPath(c.claimId);

  return (
    <tr className="transition hover:bg-gray-50/80 [&>td]:align-middle" data-claim-row={c.claimId}>
      <td className="px-5 py-3">
        <Link to={path} className="block truncate font-semibold text-gray-900 hover:text-blue-700 hover:underline" title={purpose.title}>
          {purpose.title}
        </Link>
        {purpose.costCenter && <p className="truncate text-xs text-gray-500">{purpose.costCenter}</p>}
      </td>
      <td className="whitespace-nowrap px-5 py-3 text-xs text-gray-700" data-raised-on>{formatDate(c.createdAt)}</td>
      <td className="whitespace-nowrap px-5 py-3 text-xs text-gray-700">{purpose.period || "-"}</td>
      <td className="px-5 py-3">
        {expenses.count ? (
          <>
            <p className="truncate text-gray-800" title={expenses.text}>{expenses.text}</p>
            {expenses.countText && <p className="text-xs text-gray-500">{expenses.countText}</p>}
          </>
        ) : (
          <span className="text-gray-400">-</span>
        )}
      </td>
      <td className="whitespace-nowrap px-5 py-3 text-right font-semibold tabular-nums text-gray-900">{formatMoney(c.totalAmount, c.currencyCode)}</td>
      <td className="whitespace-nowrap px-5 py-3">
        <StatusBadge tone={progress.tone} label={progress.label} />
      </td>
      <td className="whitespace-nowrap px-5 py-3">
        <div className="flex items-center justify-center gap-1">
          <RowAction to={path} label={`View ${c.claimNumber}`} title="Open claim" tone="text-gray-600 hover:bg-gray-100 hover:text-blue-700">
            <Eye size={16} aria-hidden="true" />
          </RowAction>
          <RowAction
            to={actions.edit.allowed ? path : null}
            label={`Edit ${c.claimNumber}`}
            title={actions.edit.allowed ? "Add or change expenses" : actions.edit.reason}
            tone="text-blue-600 hover:bg-blue-50 hover:text-blue-800"
          >
            <Pencil size={16} aria-hidden="true" />
          </RowAction>
          <RowAction
            onClick={actions.cancel.allowed ? onCancel : null}
            label={`Cancel ${c.claimNumber}`}
            title={actions.cancel.allowed ? "Cancel claim" : actions.cancel.reason}
            tone="text-rose-600 hover:bg-rose-50 hover:text-rose-800"
          >
            <XCircle size={16} aria-hidden="true" />
          </RowAction>
        </div>
      </td>
    </tr>
  );
}

/** A row action that is either a link or a button. When it is not allowed it renders disabled, and keeps its reason. */
function RowAction({ to, onClick, label, title, tone, children }) {
  const allowed = Boolean(to || onClick);
  const className = `flex h-8 w-8 items-center justify-center rounded-md transition ${allowed ? tone : "cursor-not-allowed text-gray-300"}`;
  if (to !== undefined && to !== null && allowed) {
    return (
      <Link to={to} aria-label={label} title={title} className={className}>
        {children}
      </Link>
    );
  }
  if (to === undefined && onClick === undefined) {
    return null;
  }
  return (
    <button
      type="button"
      onClick={allowed && onClick ? onClick : undefined}
      disabled={!allowed}
      aria-label={label}
      aria-disabled={!allowed}
      title={title}
      className={className}
    >
      {children}
    </button>
  );
}
