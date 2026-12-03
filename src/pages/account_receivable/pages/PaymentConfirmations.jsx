import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, Paperclip, AlertTriangle, Receipt, Info, FileText, Mail, Wallet, History } from "lucide-react";

import SearchInput from "../../../components/filter/Searchbar";
import Pagination from "../../../components/Pagination/pagination";
import Button from "../../../components/Button/Button";
import ARTable from "../components/common/ARTable";
import ARClearFiltersButton from "../components/common/ARClearFiltersButton";
import { ConsoleHeader, RegisterCard } from "../components/receivables/ConsoleUI";
import { showStatusToast } from "../../../components/toastfy/toast";
import {
  InboxTabs,
  StatusPill,
  SidePanel,
  Section,
  Field,
  ErrorBanner,
  SkeletonRows,
  CapNotice,
  AttachmentList,
} from "../components/inbox/InboxUI";
import { InvoiceRefFields, OriginalEmail, SentEmailSummary } from "../components/inbox/EmailDetail";
import useVisibleDetails from "../components/inbox/useVisibleDetails";
import useInboxRoles from "../components/inbox/useInboxRoles";
import VerifyConfirmation from "../components/payments/VerifyConfirmation";
import { PAYMENT_PATHS, Timeline } from "../components/payments/PaymentUI";
import { formatCurrency, formatDisplayDate, formatDisplayDateTime } from "../utils/format";
import {
  listPaymentConfirmations,
  getPaymentConfirmation,
  fetchEmailAttachment,
  getErrorMessage,
  LIST_LIMIT,
  CONFIRMATION_STATUS,
} from "../services/incomingEmailService";

const PAGE_SIZE = 10;
const HEADERS = ["Confirmation", "Customer", "Invoice", "Invoice Amount", "Reported Amount", "Payment Date", "Transaction Ref / UTR", "Receipt", "Received", "Status", "Actions"];
const COLUMNS = ["confirmation", "customer", "invoice", "invoiceAmount", "reportedAmount", "paymentDate", "reference", "receipt", "received", "status", "actions"];

const STATUS_FILTERS = [
  { value: CONFIRMATION_STATUS.PENDING_VERIFICATION, label: "Pending Verification" },
  { value: CONFIRMATION_STATUS.VERIFIED, label: "Verified" },
  { value: CONFIRMATION_STATUS.REJECTED, label: "Rejected" },
  { value: "ALL", label: "All" },
];
const STATUS_VALUES = STATUS_FILTERS.map((f) => f.value);

/** createdAt (LocalDateTime string or array) → "YYYY-MM-DD" for the received-date filter. */
const isoDay = (value) => {
  if (Array.isArray(value)) {
    const [y, m, d] = value;
    return y ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : "";
  }
  return typeof value === "string" ? value.slice(0, 10) : "";
};

const shortId = (id) => (id ? String(id).slice(0, 8).toUpperCase() : "—");
const money = (amount, currency) => (amount == null ? "—" : currency ? formatCurrency(amount, currency) : Number(amount).toLocaleString());

/**
 * Client payment claims created by the IMAP integration. Finance verifies a
 * claim against the actual bank credit (records a DRAFT payment) or rejects it
 * with a reason. Nothing on this screen marks an invoice as paid or changes a
 * balance — only a posted, allocated payment does (Payment Tracking).
 */
export default function PaymentConfirmations() {
  const navigate = useNavigate();
  const { isFinance } = useInboxRoles();
  const [searchParams, setSearchParams] = useSearchParams();
  const [state, setState] = useState({ rows: [], loading: true, error: null });
  const [query, setQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);
  const reqRef = useRef(0);

  const selectedId = searchParams.get("id");
  const statusParam = searchParams.get("status");
  const statusFilter = STATUS_VALUES.includes(statusParam) ? statusParam : CONFIRMATION_STATUS.PENDING_VERIFICATION;
  const [detail, setDetail] = useState({ data: null, loading: false, error: null });

  const load = useCallback(async () => {
    const req = ++reqRef.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const rows = await listPaymentConfirmations({ status: statusFilter === "ALL" ? undefined : statusFilter });
      if (req === reqRef.current) setState({ rows, loading: false, error: null });
    } catch (err) {
      if (req === reqRef.current) setState({ rows: [], loading: false, error: getErrorMessage(err, "Payment confirmations could not be loaded.") });
    }
  }, [statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const loadDetail = useCallback(async (id) => {
    setDetail({ data: null, loading: true, error: null });
    try {
      setDetail({ data: await getPaymentConfirmation(id), loading: false, error: null });
    } catch (err) {
      setDetail({ data: null, loading: false, error: getErrorMessage(err, "The payment confirmation could not be loaded.") });
    }
  }, []);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.rows.filter((r) => {
      const day = isoDay(r.createdAt);
      if (fromDate && (!day || day < fromDate)) return false;
      if (toDate && (!day || day > toDate)) return false;
      if (!q) return true;
      return [r.invoiceNumber, r.transactionReference, r.paymentConfirmationId].some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [state.rows, query, fromDate, toDate]);

  const setStatusFilter = (value) => {
    const next = new URLSearchParams(searchParams);
    next.set("status", value);
    next.delete("id");
    setSearchParams(next);
    setPage(1);
  };

  const handleVerified = (payment, uploadError) => {
    showStatusToast("Payment verified and recorded as a draft. The invoice is not marked as paid.", "success");
    if (uploadError) showStatusToast(uploadError, "error");
    navigate(PAYMENT_PATHS.detail(payment.payment.paymentId));
  };

  const handleRejected = (updated) => {
    showStatusToast("Payment confirmation rejected.", "success");
    setDetail({ data: updated, loading: false, error: null });
    load();
  };

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const { details } = useVisibleDetails(pageRows.map((r) => r.paymentConfirmationId), getPaymentConfirmation);

  const open = (id) => {
    const next = new URLSearchParams(searchParams);
    next.set("id", id);
    setSearchParams(next);
  };
  const close = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("id");
    setSearchParams(next);
  };

  const tableRows = pageRows.map((r) => {
    const d = details[String(r.paymentConfirmationId)];
    return {
      onRowClick: () => open(r.paymentConfirmationId),
      rowClass: selectedId === String(r.paymentConfirmationId) ? "bg-blue-50/60" : "",
      confirmation: <span className="font-mono text-xs font-semibold text-slate-800" title={r.paymentConfirmationId}>{shortId(r.paymentConfirmationId)}</span>,
      customer: d?.invoice?.clientName || <span className="text-slate-400">{d ? "—" : "…"}</span>,
      invoice: <span className="font-mono text-slate-800">{r.invoiceNumber || "—"}</span>,
      invoiceAmount: d?.invoice ? money(d.invoice.grandTotal, d.invoice.currencyCode) : <span className="text-slate-400">{d ? "—" : "…"}</span>,
      reportedAmount: <span className="tabular-nums font-semibold">{money(r.reportedAmount, r.reportedCurrency)}</span>,
      paymentDate: r.reportedPaymentDate ? formatDisplayDate(r.reportedPaymentDate) : "—",
      reference: r.transactionReference ? <span className="font-mono text-xs">{r.transactionReference}</span> : <span className="text-slate-400">—</span>,
      receipt: r.evidenceMissing ? (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700"><AlertTriangle className="h-3.5 w-3.5" /> Missing</span>
      ) : (
        <span className="inline-flex items-center gap-1 text-slate-600"><Paperclip className="h-3.5 w-3.5" /> {r.receiptCount}</span>
      ),
      received: <span className="whitespace-nowrap text-slate-600">{formatDisplayDateTime(r.createdAt)}</span>,
      status: <StatusPill value={r.status} />,
      actions: (
        <Button
          variant="outline"
          size="small"
          className="text-xs"
          onClick={(e) => {
            e.stopPropagation();
            open(r.paymentConfirmationId);
          }}
          aria-label={`View payment confirmation for ${r.invoiceNumber || "invoice"}`}
        >
          <Eye className="h-3.5 w-3.5" /> View
        </Button>
      ),
    };
  });

  const c = detail.data?.confirmation;

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Outstanding Receivables"
        tagline="Received emails"
        title="Payment Confirmations"
        subtitle="Clients who replied that an invoice has been paid. A client's claim is never treated as money received until Finance verifies it against the bank."
      />
      <InboxTabs />

      <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800">
        <Info className="mt-0.5 h-4 w-4 flex-shrink-0" />
        <span>
          Verifying a confirmation records a <strong>draft payment</strong> with the bank-verified values; rejecting it records the reason. Neither changes an invoice status or balance — posting and allocation happen in{" "}
          <Link to={PAYMENT_PATHS.list} className="font-semibold underline">
            Payment Tracking
          </Link>
          .
        </span>
      </div>

      <RegisterCard
        title={STATUS_FILTERS.find((f) => f.value === statusFilter)?.label || "Payment Confirmations"}
        subtitle="Newest first."
        wideToolbar
        tabs={{
          label: "Verification status",
          loading: false,
          items: STATUS_FILTERS.map((f) => ({
            key: f.value,
            label: f.label,
            active: f.value === statusFilter,
            value: f.value === statusFilter ? (state.loading ? "…" : state.rows.length >= LIST_LIMIT ? `${LIST_LIMIT}+` : state.rows.length) : "·",
            onClick: () => setStatusFilter(f.value),
          })),
        }}
        toolbar={
          <>
            <label className="flex items-center gap-1 text-xs text-slate-500">
              Received
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                aria-label="Received from"
              />
            </label>
            <label className="flex items-center gap-1 text-xs text-slate-500">
              to
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                aria-label="Received to"
              />
            </label>
            <div className="w-full sm:w-72">
              <SearchInput
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search invoice, UTR or confirmation ID"
              />
            </div>
            {(query || fromDate || toDate) && (
              <ARClearFiltersButton
                onClick={() => {
                  setQuery("");
                  setFromDate("");
                  setToDate("");
                }}
              />
            )}
          </>
        }
        footer={<Pagination currentPage={page} totalPages={totalPages} onPrevious={() => setPage((p) => Math.max(1, p - 1))} onNext={() => setPage((p) => Math.min(totalPages, p + 1))} />}
      >
        {state.error ? (
          <ErrorBanner message={state.error} onRetry={load} />
        ) : (
          <>
            <CapNotice shown={state.rows.length} limit={LIST_LIMIT} />
            <ARTable
              headers={HEADERS}
              columns={COLUMNS}
              rows={tableRows}
              loading={state.loading}
              bare
              emptyMessage={query || fromDate || toDate ? "No confirmation matches the filters." : "No payment confirmations in this view."}
            />
          </>
        )}
      </RegisterCard>

      <SidePanel
        open={Boolean(selectedId)}
        onClose={close}
        title={c ? `Payment confirmation ${shortId(c.paymentConfirmationId)}` : detail.loading ? "Loading…" : "Payment confirmation"}
        subtitle={c?.invoiceNumber ? `Invoice ${c.invoiceNumber}` : null}
        badge={c && <StatusPill value={c.status} />}
      >
        {detail.loading ? (
          <SkeletonRows rows={6} />
        ) : detail.error ? (
          <ErrorBanner message={detail.error} onRetry={() => loadDetail(selectedId)} />
        ) : detail.data ? (
          <>
            {c.evidenceMissing && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800" role="alert">
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                No payment receipt was attached. Ask the client for proof of payment before verifying.
              </div>
            )}
            {detail.data.missingInformation.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800" aria-label="Missing information">
                <p className="mb-1 font-semibold">Establish from the bank statement:</p>
                <ul className="list-disc space-y-0.5 pl-5">
                  {detail.data.missingInformation.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            )}

            <Section title="Client-Reported Payment" icon={Wallet}>
              <dl className="grid grid-cols-2 gap-3">
                <Field label="Reported amount">{money(c.reportedAmount, c.reportedCurrency)}</Field>
                <Field label="Payment date">{c.reportedPaymentDate ? formatDisplayDate(c.reportedPaymentDate) : "—"}</Field>
                <Field label="Transaction reference / UTR">{c.transactionReference || "—"}</Field>
                <Field label="Bank reference">{detail.data.bankReference || "—"}</Field>
                <Field label="Payment method">{detail.data.paymentMethod || "—"}</Field>
                <Field label="Confirmation received">{formatDisplayDateTime(c.createdAt)}</Field>
                <Field label="Verification status"><StatusPill value={c.status} /></Field>
                <Field label="Confirmation ID"><span className="font-mono text-xs">{c.paymentConfirmationId}</span></Field>
                {detail.data.clientRemarks && <Field label="Client remarks" wide>{detail.data.clientRemarks}</Field>}
              </dl>
            </Section>

            <Section title="Invoice & Customer" icon={FileText}>
              <InvoiceRefFields invoice={detail.data.invoice} fallbackNumber={c.invoiceNumber} />
            </Section>

            <Section title={`Receipts (${detail.data.receipts.length})`} icon={Receipt}>
              <AttachmentList
                items={detail.data.receipts}
                fetchFile={(a) => fetchEmailAttachment(detail.data.email?.incomingEmailId, a)}
                emptyMessage="No receipt was attached to the client's email."
              />
            </Section>

            <Section title="Original Client Email" icon={Mail}>
              {detail.data.email && (
                <p className="mb-3 text-xs text-slate-500">
                  Email reference: <span className="font-mono">{detail.data.email.incomingEmailId}</span>
                </p>
              )}
              <OriginalEmail emailId={detail.data.email?.incomingEmailId} showAttachments={false} />
            </Section>

            <Section title="Verification History" icon={History}>
              <Timeline
                items={[
                  { title: "Confirmation created from the client's email", actor: "Email processing", at: c.createdAt },
                  detail.data.verifiedAt && {
                    title: "Verified against the bank",
                    actor: detail.data.verifiedBy,
                    at: detail.data.verifiedAt,
                    note: detail.data.verificationRemarks,
                  },
                  detail.data.rejectedAt && {
                    title: "Rejected",
                    actor: detail.data.rejectedBy,
                    at: detail.data.rejectedAt,
                    note: detail.data.rejectionReason,
                  },
                ].filter(Boolean)}
              />
              {detail.data.paymentId && (
                <Link to={PAYMENT_PATHS.detail(detail.data.paymentId)} className="mt-3 inline-flex text-sm font-semibold text-blue-700 hover:underline">
                  Open recorded payment {shortId(detail.data.paymentId)}
                </Link>
              )}
            </Section>

            {isFinance && c.status === CONFIRMATION_STATUS.PENDING_VERIFICATION && (
              <VerifyConfirmation detail={detail.data} onVerified={handleVerified} onRejected={handleRejected} />
            )}

            {detail.data.invoice?.invoiceId && <SentEmailSummary invoiceId={detail.data.invoice.invoiceId} />}
          </>
        ) : null}
      </SidePanel>
    </div>
  );
}
