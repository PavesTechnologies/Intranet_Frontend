import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, FilePlus2 } from "lucide-react";
import { showStatusToast } from "@/components/toastfy/toast";
import Button from "@/components/Button/Button";
import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import PageViewToggle, { PAGE_VIEWS, usePageView } from "@/pages/expense-management/components/page-guide/PageViewToggle";
import SupplementaryQueueGuide from "@/pages/expense-management/pages/supplementary/SupplementaryQueueGuide";
import {
  SUPP_STATUS_LABEL,
  errorMessage,
  financeClaimService,
  managerClaimService,
  unwrapList,
} from "@/pages/expense-management/api/supplementaryClaimApi";

const QUEUE = {
  manager: {
    title: "Supplementary claims to review",
    crumb: "Supplementary review",
    intro: "Claims from your team waiting for your review. Approving passes a claim to Finance.",
    load: () => managerClaimService.queue(),
    detailBase: "/expense-management/manager/supplementary-claims",
  },
  finance: {
    title: "Supplementary claims for Finance",
    crumb: "Supplementary claims",
    intro: "Claims approved by the manager and waiting for Finance review. Approving sends the claim for AP payment.",
    load: () => financeClaimService.queue(),
    detailBase: "/expense-management/finance/supplementary-claims",
  },
};

/**
 * Review queue for a manager or for Finance. The list only shows claims the backend already filtered for this user;
 * each claim opens on the shared detail screen, where the review actions are.
 */
export default function SupplementaryQueuePage({ variant = "manager" }) {
  const navigate = useNavigate();
  const config = QUEUE[variant] || QUEUE.manager;
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // "How it works" (the default) or "Claims to review" (the data, ?view=data).
  const [view, setView] = usePageView();
  const showGuide = view === PAGE_VIEWS.GUIDE;
  const createForEmployee = () => navigate("/expense-management/finance/supplementary-claims/new");

  useEffect(() => {
    let cancelled = false;
    config
      .load()
      .then((res) => {
        if (!cancelled) setRows(unwrapList(res));
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err, "Could not load the queue."));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [config]);

  return (
    <div className="space-y-3">
      <Breadcrumb
        items={[
          { label: "Expense Management", to: "/expense-management/dashboard" },
          { label: "Approvals", to: "/expense-management/approvals" },
          { label: config.crumb },
        ]}
      />

      {/* Page header: the same frame as My Expenses. */}
      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-[#0a174e]">{config.title}</h1>
          <p className="mt-0.5 text-xs text-gray-500">{config.intro}</p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
          <PageViewToggle view={view} onChange={setView} dataLabel="Claims to review" />
          {variant === "finance" && (
            <Button variant="primary" size="small" onClick={createForEmployee} className="w-full whitespace-nowrap shadow-sm !py-1.5 !text-xs sm:w-auto">
              <FilePlus2 size={14} aria-hidden="true" /> Create for an employee
            </Button>
          )}
        </div>
      </div>

      {showGuide ? (
        <SupplementaryQueueGuide variant={variant === "finance" ? "finance" : "manager"} onCreateForEmployee={variant === "finance" ? createForEmployee : undefined} />
      ) : (
      <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        {loading ? (
          <p className="text-sm text-gray-500">Loading…</p>
        ) : error ? (
          <p className="text-sm text-red-600" role="alert">{error}</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-gray-500">Nothing waiting for you right now.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full table-fixed text-sm">
              <colgroup>
                <col className="w-44" />
                <col className="w-32" />
                <col />
                <col className="w-36" />
                <col className="w-32" />
                <col className="w-14" />
              </colgroup>
              <thead className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Claim</th>
                  <th className="px-3 py-2 font-medium">Employee</th>
                  <th className="px-3 py-2 font-medium">Report</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 text-center font-medium"><span className="sr-only">Review</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((c) => (
                  <tr key={c.claimId}>
                    <td className="truncate px-3 py-2 font-medium text-gray-800">{c.claimNumber}</td>
                    <td className="truncate px-3 py-2 text-gray-700">{c.employeeId}</td>
                    <td className="truncate px-3 py-2 text-gray-700">{c.reportNumber}</td>
                    <td className="px-3 py-2 text-right text-gray-800">{Number(c.totalAmount || 0).toFixed(2)} {c.currencyCode}</td>
                    <td className="px-3 py-2 text-gray-700">{SUPP_STATUS_LABEL[c.status] || c.status}</td>
                    <td className="px-3 py-2 text-center">
                      <Link to={`${config.detailBase}/${c.claimId}`} aria-label={`Review ${c.claimNumber}`} title="Review"
                        className="inline-block rounded p-1 text-blue-700 hover:bg-blue-50">
                        <Eye size={16} aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      )}
    </div>
  );
}
