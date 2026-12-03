import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, FileText, Inbox, ShieldCheck, UserRound, Wallet } from "lucide-react";
import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import PageHeader from "@/components/ui/PageHeader";
import Button from "@/components/Button/Button";
import LoadingSpinner from "@/components/LoadingSpinner";
import PolicyEmptyState from "../../components/policy/common/PolicyEmptyState";
import { formatDate, formatMoney } from "../../approval-engine/constants/approvalLabels";
import SupplementaryPaymentAmount from "./SupplementaryPaymentAmount";
import RecordSupplementaryPaymentModal, { PersonName } from "./RecordSupplementaryPaymentModal";
import {
  errorMessage,
  supplementaryPaymentService,
  unwrapList,
} from "@/pages/expense-management/api/supplementaryClaimApi";


/** One labelled fact on a claim card: who claimed, who approved, the report. */
function Fact({ icon: Icon, label, children, sub }) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
        <Icon size={15} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
        <div className="truncate text-sm font-medium text-gray-900">{children}</div>
        {sub && <p className="text-[11px] text-slate-500">{sub}</p>}
      </div>
    </div>
  );
}

/**
 * AP queue for supplementary claims approved by Finance. Recording a payment settles the claim; the backend refuses a second
 * payment for the same request and any bank reference that is already used. `?pay=<paymentId>` opens that claim's form.
 */
export default function ApSupplementaryPaymentsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [paying, setPaying] = useState(null);
  const autoOpened = useRef(false);

  const load = async () => {
    try {
      const res = await supplementaryPaymentService.queue();
      setRows(unwrapList(res));
      setError("");
    } catch (err) {
      setError(errorMessage(err, "Could not load the payment queue."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);


  // Arriving from "Record payment" on AP Payments: open that claim's form once the list has loaded.
  useEffect(() => {
    const pay = searchParams.get("pay");
    if (autoOpened.current || !pay || loading) return;
    autoOpened.current = true;
    const row = rows.find((r) => String(r.paymentId) === pay);
    if (row) {
      setPaying(row);
      setTimeout(() => document.getElementById(`supp-pay-${pay}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
    }
  }, [loading, rows, searchParams]);


  const totalsByCurrency = rows.reduce((acc, r) => {
    acc[r.currencyCode] = (acc[r.currencyCode] || 0) + (Number(r.amount) || 0);
    return acc;
  }, {});
  const totalText = Object.entries(totalsByCurrency).map(([cur, amt]) => formatMoney(amt, cur)).join(" + ");

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <Breadcrumb
        items={[
          { label: "Expense Management", to: "/expense-management/dashboard" },
          { label: "AP Payments", to: "/expense-management/ap-payments/queue" },
          { label: "Supplementary payments" },
        ]}
      />

      <PageHeader
        icon={Wallet}
        title="Supplementary payments"
        subtitle="Expenses an employee missed from a settled report, approved by Finance. Pay the employee, then record the bank reference to settle the claim."
      />

      {/* How a claim gets here, in one line, so the names on each card read correctly. */}
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
        <li><span className="font-semibold text-slate-800">1. Employee claims</span> the missed expenses</li>
        <li aria-hidden="true" className="text-slate-300">→</li>
        <li><span className="font-semibold text-slate-800">2. Manager and Finance approve</span>; any carried-forward advance balance is used first</li>
        <li aria-hidden="true" className="text-slate-300">→</li>
        <li><span className="font-semibold text-slate-800">3. AP pays</span> the rest and records it here</li>
      </ol>

      {!loading && !error && rows.length > 0 && (
        <p className="text-sm text-slate-600">
          <span className="font-semibold text-[#0a174e]">{rows.length}</span> claim{rows.length === 1 ? "" : "s"} waiting ·{" "}
          <span className="font-semibold text-[#0a174e]">{totalText}</span> to pay
        </p>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-gray-200 bg-white py-16">
          <LoadingSpinner text="Loading payments…" />
        </div>
      ) : error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">{error}</p>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white p-3">
          <PolicyEmptyState
            icon={<Inbox className="h-10 w-10" />}
            title="No supplementary payments are waiting."
            description="Claims appear here after Finance approves them, unless the cash advance balance covered the whole amount."
          />
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => {
            const isOpen = paying?.paymentId === r.paymentId;
            return (
              <li
                key={r.paymentId}
                id={`supp-pay-${r.paymentId}`}
                className={`overflow-hidden rounded-xl border bg-white shadow-sm ${isOpen ? "border-[#0A0082]/40 ring-2 ring-[#0A0082]/10" : "border-gray-200"}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-gray-800">{r.claimNumber}</span>
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Waiting for payment</span>
                  </div>
                  <span className="text-xs text-slate-400">Sent to AP {formatDate(r.requestedAt)}</span>
                </div>

                <div className="grid grid-cols-1 gap-4 px-4 py-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Fact icon={UserRound} label="Claimed by (pay this employee)" sub={r.claimSubmittedAt ? `Submitted ${formatDate(r.claimSubmittedAt)}` : null}>
                    <PersonName name={r.employeeName} id={r.employeeId} />
                  </Fact>
                  <Fact icon={ShieldCheck} label="Approved by Finance" sub={`Approved ${formatDate(r.requestedAt)}`}>
                    <PersonName name={r.requestedByName} id={r.requestedBy} fallback="Finance team" />
                  </Fact>
                  <Fact icon={FileText} label="Original report" sub="Already settled; these expenses were missed from it">
                    <span className="font-mono text-xs">{r.reportNumber || "—"}</span>
                  </Fact>
                  <div className="flex items-start justify-between gap-3 sm:col-span-2 lg:col-span-1 lg:flex-col lg:items-end">
                    <div className="lg:text-right">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Amount to pay</p>
                      <SupplementaryPaymentAmount payment={r} large />
                    </div>
                    <Button variant="primary" size="small" onClick={() => setPaying(r)}>
                      <CheckCircle2 size={14} aria-hidden="true" /> Record payment
                    </Button>
                  </div>
                </div>

              </li>
            );
          })}
        </ul>
      )}

      <div>
        <Button variant="outline" size="small" onClick={() => navigate("/expense-management/ap-payments/queue")}>Back to AP Payments</Button>
      </div>

      <RecordSupplementaryPaymentModal
        payment={paying}
        onClose={() => setPaying(null)}
        onPaid={() => {
          setLoading(true);
          load();
        }}
      />
    </div>
  );
}
