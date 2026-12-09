import React, { useEffect, useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, Eye, Inbox, MessageSquareWarning, XCircle } from "lucide-react";
import { ApprovalStatusBadge, expenseStatusKey } from "../components/approvalStatus";
import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import Button from "@/components/Button/Button";
import LoadingSpinner from "@/components/LoadingSpinner";
import FormSelect from "@/components/forms/FormSelect";
import EmployeeLabel from "../components/EmployeeLabel";
import RowActionButton, { RowActions } from "../components/RowActionButton";
import ExpenseReviewPanel from "../components/ExpenseReviewPanel";
import { useMyHistory } from "../hooks/useApprovalWorkflow";
import { useApprovalLiveSync } from "../hooks/useApprovalLiveSync";
import { formatMoney, formatDate } from "../constants/approvalLabels";
import { DEFAULT_PAGE_SIZE } from "@/pages/expense-management/components/common/pagination";
import Pagination from "@/components/Pagination/pagination";
import RequestTypeBadge, { reportTypeOf } from "@/pages/expense-management/components/common/RequestTypeBadge";
import ReportMoneyCells from "../components/ReportMoneyCells";

const OUTCOME_OPTIONS = [
  { label: "All Outcomes", value: "" },
  { label: "Approved", value: "APPROVED" },
  { label: "Rejected", value: "REJECTED" },
];

/**
 * Approved and History share this one component — both are GET /xms/approvals/my-history?outcome=,
 * server-side paginated; `outcome` fixed by the caller (Approved tab) or, with
 * `allowOutcomeFilter`, chosen in-page from the same two backend-supported values (History tab
 * defaults to both/undefined). Rows open the same ExpenseReviewPanel used by the pending queue, in
 * read-only "history" mode.
 */
// `rowFilter` (optional): the Approvals page's column filters. Called with { employeeId, employeeName, costCenter, amount, date }.
export default function ApprovalHistoryPage({ rowFilter = null, outcome: fixedOutcome, title, breadcrumbLabel, searchTerm = "", hideHeader = false, embedded = false, allowOutcomeFilter = false, noPadding = false, onRowCount, windowStart = 0, windowEnd }) {
  const [page, setPage] = useState(0);
  // Embedded in the approvals table: fetch a full batch; the parent pages across both lists.
  const pageSize = embedded ? 100 : DEFAULT_PAGE_SIZE;
  const [outcomeFilter, setOutcomeFilter] = useState(fixedOutcome || "");
  const [reviewingItem, setReviewingItem] = useState(null);
  useApprovalLiveSync();

  const outcome = allowOutcomeFilter ? outcomeFilter || undefined : fixedOutcome;
  const { data, isPending, isError, refetch } = useMyHistory(outcome, embedded ? 0 : page, pageSize);
  const items = data?.content || [];

  const filteredItems = useMemo(() => {
    const filtered = items.filter((report) => {
      if (rowFilter && !rowFilter({
        employeeId: report.employeeId, employeeName: report.employeeName, costCenter: report.costCenterName,
        amount: report.totalAmount, date: report.submittedAt || report.createdAt, status: expenseStatusKey(report),
      })) return false;
      if (!searchTerm) return true;
      const q = searchTerm.toLowerCase();
      const reportNum = (report.reportNumber || "").toLowerCase();
      const titleText = (report.title || "").toLowerCase();
      const costCenter = (report.costCenterName || "").toLowerCase();
      return reportNum.includes(q) || titleText.includes(q) || costCenter.includes(q);
    });

    return filtered.sort((a, b) => {
      const dateA = a.submittedAt || a.createdAt || a.approvedAt || a.submittedDate || a.expenseDate || a.date;
      const dateB = b.submittedAt || b.createdAt || b.approvedAt || b.submittedDate || b.expenseDate || b.date;
      const timeA = dateA ? new Date(dateA).getTime() : 0;
      const timeB = dateB ? new Date(dateB).getTime() : 0;
      return timeB - timeA;
    });
  }, [items, searchTerm, rowFilter]);

  // Embedded: only the rows inside this page's window (the parent counts every row across both lists).
  const windowItems = windowEnd === undefined ? filteredItems : filteredItems.slice(windowStart, windowEnd);

  // Embedded: only the rows, inside the approvals page table (its header is shared with the cash advance rows).
  // Tell the parent how many rows this list has, so the page can show one empty message for the whole table.
  useEffect(() => {
    if (!isPending && !isError && onRowCount) onRowCount(filteredItems.length);
  }, [isPending, isError, filteredItems.length, onRowCount]);

  // The review panel is a full-screen overlay. It goes to document.body so it also opens when the rows sit inside the
  // approvals page table, where a <div> in the table would not render.
  const reviewPanel = createPortal(
    <ExpenseReviewPanel
      isOpen={!!reviewingItem}
      onClose={() => setReviewingItem(null)}
      reportId={reviewingItem?.reportId}
      mode="history"
      historyItem={reviewingItem}
    />,
    document.body,
  );

  if (embedded) {
    return (
      <>
        {reviewPanel}
        {isPending && (
          <tbody><tr><td colSpan={9} className="py-10 text-center text-xs text-gray-500">Loading…</td></tr></tbody>
        )}
        {/* No row count is reported on error, so the parent won't claim the table is empty; show why instead. */}
        {!isPending && isError && (
          <tbody>
            <tr>
              <td colSpan={9} className="py-6 text-center">
                <p className="text-xs text-rose-700">Could not load decided expense reports.</p>
                <Button size="small" variant="outline" className="mt-2" onClick={() => refetch()}>Retry</Button>
              </td>
            </tr>
          </tbody>
        )}
        {!isPending && !isError && filteredItems.length > 0 && (
          <tbody className="divide-y divide-gray-100">
            {windowItems.map((report, index) => (
              <tr key={report.reportId} className={`transition cursor-pointer ${index % 2 === 0 ? "bg-white" : "bg-gray-50"} hover:bg-blue-50`} onClick={() => setReviewingItem(report)}>
                <td className="px-2.5 py-1.5 text-left"><RequestTypeBadge type={reportTypeOf(report)} /></td>
                <td className="px-2.5 py-1.5 text-left text-xs font-medium text-gray-900 whitespace-nowrap"><EmployeeLabel employeeId={report.employeeId} /></td>
                <td className="px-2.5 py-1.5 text-left max-w-[220px]">
                  <p className="font-semibold text-gray-900 truncate text-xs">{report.title || "—"}</p>
                  <p className="text-[11px] text-gray-500 truncate mt-0.5">Created {formatDate(report.createdAt)}</p>
                </td>
                <td className="px-2.5 py-1.5 text-left text-xs text-gray-600 truncate">{report.costCenterName || "—"}</td>
                <td className="px-2.5 py-1.5 text-left whitespace-nowrap"><ApprovalStatusBadge statusKey={expenseStatusKey(report)} /></td>
                <ReportMoneyCells report={report} />
                <td className="px-2.5 py-1.5 text-right">
                  <RowActions>
                    <RowActionButton tone="view" icon={Eye} label={`View ${report.reportNumber}`} title="View the report" onClick={() => setReviewingItem(report)} />
                    <RowActionButton tone="approve" icon={CheckCircle2} label="Approve" title="Already decided" disabled />
                    <RowActionButton tone="clarify" icon={MessageSquareWarning} label="Send back" title="Already decided" disabled />
                    <RowActionButton tone="reject" icon={XCircle} label="Reject" title="Already decided" disabled />
                  </RowActions>
                </td>
              </tr>
            ))}
          </tbody>
        )}
      </>
    );
  }

  return (
    <div className={noPadding ? "" : "p-4 sm:p-6"}>
      {!hideHeader && (
        <Breadcrumb
          items={[
            { label: "Expense Management", to: "/expense-management/dashboard" },
            { label: "Approvals" },
            { label: breadcrumbLabel },
          ]}
        />
      )}

      <div className={`flex flex-wrap items-center justify-between gap-3 ${hideHeader ? "" : "mt-3"} mb-4`}>
        {!hideHeader && <h1 className="text-xl font-semibold text-gray-900">{title}</h1>}
        {allowOutcomeFilter && (
          <FormSelect
            label=""
            name="outcomeFilter"
            value={outcomeFilter}
            onChange={(e) => {
              setOutcomeFilter(e.target.value);
              setPage(0);
            }}
            options={OUTCOME_OPTIONS}
            className="w-48"
            buttonClassName="!py-1.5 !px-3 !text-xs"
          />
        )}
      </div>

      {isPending && (
        <div className="flex items-center justify-center rounded-xl border border-gray-200 bg-white py-16">
          <LoadingSpinner text="Loading…" />
        </div>
      )}

      {isError && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 py-10 text-center">
          <AlertTriangle className="h-6 w-6 text-rose-500" />
          <p className="text-sm text-rose-700">Failed to load history.</p>
          <Button size="small" variant="outline" onClick={() => refetch()}>Retry</Button>
        </div>
      )}

      {!isPending && !isError && filteredItems.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-gray-200 bg-white py-16 text-center">
          <Inbox className="h-8 w-8 text-gray-300" />
          <p className="text-sm font-medium text-gray-600">
            {searchTerm
              ? "No approvals match the search criteria."
              : allowOutcomeFilter
              ? "No approval history"
              : "No approved expenses yet"}
          </p>
        </div>
      )}

      {filteredItems.length > 0 && (
        <>
          {/* Desktop / tablet table */}
          <div className="hidden md:block bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gradient-to-r from-blue-900 to-indigo-900 text-left text-xs font-semibold text-white uppercase">
                  <tr>
                    <th className="px-2.5 py-2 text-left">Report</th>
                    <th className="px-2.5 py-2 text-left">Title</th>
                    <th className="px-2.5 py-2 text-left">Employee</th>
                    <th className="px-2.5 py-2 text-left">Cost Center</th>
                    <th className="px-2.5 py-2 text-left">Submitted</th>
                    <th className="px-2.5 py-2 text-left">Amount</th>
                    <th className="px-2.5 py-2 text-left">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredItems.map((report, index) => (
                    <tr key={report.reportId} className={`transition cursor-pointer ${index % 2 === 0 ? "bg-white" : "bg-gray-50"} hover:bg-blue-50`} onClick={() => setReviewingItem(report)}>
                      <td className="px-2.5 py-1.5">
                        <span className="font-mono text-[11px] font-semibold text-gray-700">{report.reportNumber}</span>
                      </td>
                      <td className="px-2.5 py-1.5 text-gray-600 max-w-[220px] truncate text-xs">{report.title || "—"}</td>
                      <td className="px-2.5 py-1.5 text-xs">
                        <span className="font-medium text-xs text-gray-900">
                          <EmployeeLabel employeeId={report.employeeId} />
                        </span>
                      </td>
                      <td className="px-2.5 py-1.5 text-gray-600 text-xs">{report.costCenterName || "—"}</td>
                      <td className="px-2.5 py-1.5 text-gray-600 whitespace-nowrap text-xs">{formatDate(report.createdAt)}</td>
                      <td className="px-2.5 py-1.5 text-gray-900 font-medium whitespace-nowrap text-right text-xs">{formatMoney(report.totalAmount, report.currencyCode)}</td>
                      <td className="px-2.5 py-1.5">
                        <ApprovalStatusBadge statusKey={expenseStatusKey(report)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile card list */}
          <div className="md:hidden space-y-3">
            {filteredItems.map((report) => (
              <button
                key={report.reportId}
                type="button"
                onClick={() => setReviewingItem(report)}
                className="w-full rounded-xl border border-gray-200 bg-white p-4 text-left"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-gray-900">{report.reportNumber}</p>
                    <p className="truncate text-sm text-gray-500">{report.title || <EmployeeLabel employeeId={report.employeeId} />}</p>
                  </div>
                  <p className="shrink-0 font-semibold text-gray-900">{formatMoney(report.totalAmount, report.currencyCode)}</p>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                  <span>{formatDate(report.createdAt)}</span>
                  <ApprovalStatusBadge statusKey={expenseStatusKey(report)} />
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      {data && (
        <div className="mt-4 flex justify-center">
          <Pagination
            currentPage={page + 1}
            totalPages={data.totalPages ?? 0}
            onPrevious={() => setPage(Math.max(page - 1, 0))}
            onNext={() => setPage(Math.min(page + 1, (data.totalPages ?? 0) - 1))}
          />
        </div>
      )}

      {reviewPanel}
    </div>
  );
}
