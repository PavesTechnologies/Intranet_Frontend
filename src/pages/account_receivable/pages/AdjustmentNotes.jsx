import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FileMinus, FilePlus, Eraser, Plus, RefreshCw, CheckCircle2, XCircle, Ban } from "lucide-react";

import Button from "../../../components/Button/Button";
import SearchInput from "../../../components/filter/Searchbar";
import { showStatusToast } from "../../../components/toastfy/toast";
import { ConsoleHeader, RegisterCard, Segmented, StatTile, StatTileGrid } from "../components/receivables/ConsoleUI";
import { FilterSelect, NumberedPagination } from "../components/receivables/ReceivablesWidgets";
import ARTable from "../components/common/ARTable";
import ARClearFiltersButton from "../components/common/ARClearFiltersButton";
import { ErrorBanner, SidePanel, StatusPill } from "../components/inbox/InboxUI";
import useInboxRoles from "../components/inbox/useInboxRoles";
import { useReportQuery } from "../components/reporting/useReporting";
import { ReasonDialog } from "../components/payments/PaymentUI";
import { TaxFormDialog, DetailList } from "../components/tax/TaxUI";
import useOutstandingReceivables from "../hooks/useOutstandingReceivables";
import { formatCurrency, formatDisplayDate, formatDisplayDateTime } from "../utils/format";
import { getErrorMessage } from "../services/incomingEmailService";
import { newIdempotencyKey } from "../services/paymentTrackingService";
import { todayIso } from "../services/receivablesReportingService";
import {
  ADJUSTMENT_TYPES,
  ADJUSTMENT_TYPE_LABELS,
  ADJUSTMENT_STATUSES,
  ADJUSTMENT_STATUS_LABELS,
  ADJUSTMENT_STATUS_TONE,
  gstBasisLabel,
  listAdjustments,
  createAdjustment,
  approveAdjustment,
  rejectAdjustment,
  cancelAdjustment,
} from "../services/receivableAdjustmentService";

const PAGE_SIZE = 15;
const TYPE_ICON = { CREDIT_NOTE: FileMinus, DEBIT_NOTE: FilePlus, WRITE_OFF: Eraser };
const money = (v, c) => (v === null || v === undefined ? "—" : formatCurrency(Number(v), c || "INR"));

function StatusTag({ status }) {
  return <StatusPill value={status} text={ADJUSTMENT_STATUS_LABELS[status] || status} tone={ADJUSTMENT_STATUS_TONE[status] || "neutral"} />;
}

/**
 * Credit notes, debit notes and write-offs — /api/v1/receivable-adjustments.
 * Raised by a finance user (PENDING_APPROVAL, no effect yet); approved,
 * rejected or cancelled by a Finance Manager other than the maker. GST of a
 * note is split by the backend at the invoice's frozen rates; the balance
 * after approval is the backend's. No refund process exists in AR, so a credit
 * note or write-off never exceeds the outstanding balance.
 */
export default function AdjustmentNotes() {
  const roles = useInboxRoles();
  const q = useReportQuery((opts) => listAdjustments({}, opts), "adjustments");
  const { receivables } = useOutstandingReceivables();
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(null); // adjustment type
  const [createKey, setCreateKey] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [overrides, setOverrides] = useState({});

  const rows = useMemo(() => {
    const list = (q.data || []).map((a) => overrides[a.adjustmentId] || a);
    const added = Object.values(overrides).filter((a) => !list.some((x) => x.adjustmentId === a.adjustmentId));
    return [...added, ...list];
  }, [q.data, overrides]);
  const remember = (a) => a?.adjustmentId && setOverrides((o) => ({ ...o, [a.adjustmentId]: a }));
  const filtered = rows.filter((a) => {
    const s = search.trim().toLowerCase();
    return (
      (!type || a.adjustmentType === type) &&
      (!status || a.status === status) &&
      (!s || [a.adjustmentNumber, a.invoiceNumber, a.clientName, a.reason].some((v) => String(v || "").toLowerCase().includes(s)))
    );
  });
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const selected = rows.find((a) => a.adjustmentId === selectedId) || null;
  const pendingCount = rows.filter((a) => a.status === "PENDING_APPROVAL").length;
  const countOf = (t) => rows.filter((a) => a.adjustmentType === t && a.status === "APPROVED").length;

  const invoiceOptions = (receivables || [])
    .filter((r) => r.invoiceId && Number(r.outstandingBalance) > 0)
    .map((r) => ({ value: String(r.invoiceId), label: `${r.invoiceNumber} — ${r.clientName || ""} — outstanding ${money(r.outstandingBalance, r.currencyCode)}` }));

  const open = (t) => {
    setCreateKey(newIdempotencyKey());
    setCreating(t);
  };

  const fields = [
    { name: "invoiceId", label: "Invoice", type: "select", required: true, span: 2, options: invoiceOptions, hint: "Sent invoices with an outstanding balance" },
    {
      name: "amount",
      label: creating === "WRITE_OFF" ? "Amount to write off" : "Taxable value of the note",
      type: "number",
      required: true,
      hint: creating === "WRITE_OFF" ? "Cannot exceed the outstanding balance" : "GST is added by the backend at the invoice's GST rates",
      check: (x) => (/^\d+(\.\d{1,2})?$/.test(String(x).trim()) && Number(x) > 0 ? null : "Enter an amount greater than zero, with at most 2 decimals."),
    },
    { name: "documentDate", label: "Document date", type: "date", check: (x) => (x > todayIso() ? "The document date cannot be in the future." : null), hint: "Defaults to today" },
    { name: "reason", label: "Reason", type: "textarea", required: true, maxLength: 1000 },
  ];

  // The dialog carries the id captured when it was opened, so closing the side panel
  // (or the list reloading) while it is open cannot leave the action without its note.
  const openDialog = (kind) => selected?.adjustmentId && setDialog({ kind, id: selected.adjustmentId });
  const run = async (action, value, ok) => {
    const id = dialog?.id;
    if (!id) throw new Error("This adjustment could not be loaded — refresh the list and try again.");
    let saved;
    try {
      saved = await action(id, value);
    } catch (err) {
      throw new Error(getErrorMessage(err, "The adjustment could not be updated."));
    }
    remember(saved);
    showStatusToast(ok, "success");
    setDialog(null);
    q.reload();
  };

  const ownSelected = selected && roles.isCurrentActor(selected.createdBy);

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Accounts Receivable"
        tagline="Adjustments"
        title="Credit Notes, Debit Notes & Write-offs"
        subtitle="Receivable adjustments with maker-checker approval. Approved notes change the invoice's outstanding balance and are reported in GSTR-1 (CDNR / CDNUR)."
        actions={
          <div className="flex flex-wrap gap-2">
            {ADJUSTMENT_TYPES.map((t) => {
              const Icon = TYPE_ICON[t];
              return (
                <Button key={t} variant={t === "CREDIT_NOTE" ? "primary" : "outline"} size="small" onClick={() => open(t)}>
                  <Icon className="h-3.5 w-3.5" /> New {ADJUSTMENT_TYPE_LABELS[t].toLowerCase()}
                </Button>
              );
            })}
          </div>
        }
      />

      <StatTileGrid columns={4}>
        <StatTile label="Pending approval" value={q.loading ? "…" : pendingCount} variant={pendingCount ? "warning" : "default"} />
        <StatTile label="Approved credit notes" value={q.loading ? "…" : countOf("CREDIT_NOTE")} icon={FileMinus} />
        <StatTile label="Approved debit notes" value={q.loading ? "…" : countOf("DEBIT_NOTE")} icon={FilePlus} />
        <StatTile label="Approved write-offs" value={q.loading ? "…" : countOf("WRITE_OFF")} icon={Eraser} />
      </StatTileGrid>

      <RegisterCard
        title="Adjustments"
        subtitle="Select an adjustment for its GST breakdown, approval and history."
        wideToolbar
        toolbar={
          <>
            <div className="w-full sm:w-56">
              <SearchInput value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Number, invoice, customer" />
            </div>
            <FilterSelect
              label="Status"
              value={status}
              onChange={(v) => { setStatus(v); setPage(1); }}
              options={[{ value: "", label: "All statuses" }, ...ADJUSTMENT_STATUSES.map((s) => ({ value: s, label: ADJUSTMENT_STATUS_LABELS[s] }))]}
            />
            {(search || status || type) && <ARClearFiltersButton onClick={() => { setSearch(""); setStatus(""); setType(""); }} />}
            <Button variant="outline" size="small" onClick={q.reload} aria-label="Refresh adjustments">
              <RefreshCw className={`h-3.5 w-3.5 ${q.loading ? "animate-spin" : ""}`} />
            </Button>
          </>
        }
        footer={filtered.length > PAGE_SIZE ? <NumberedPagination page={page} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} /> : null}
      >
        <Segmented
          label="Adjustment type"
          value={type}
          onChange={(v) => { setType(v); setPage(1); }}
          options={[{ value: "", label: "All" }, ...ADJUSTMENT_TYPES.map((t) => ({ value: t, label: ADJUSTMENT_TYPE_LABELS[t] }))]}
        />
        {q.error ? (
          <ErrorBanner message={q.error} onRetry={q.reload} />
        ) : (
          <ARTable
            headers={["Number", "Type", "Invoice", "Customer", "Date", "Taxable / Amount", "GST", "Total", "Status", "Maker / Approver"]}
            columns={["no", "type", "invoice", "client", "date", "taxable", "gst", "total", "status", "by"]}
            loading={q.loading}
            bare
            emptyMessage={rows.length ? "No adjustment matches these filters." : "No credit note, debit note or write-off has been raised."}
            rows={pageRows.map((a) => ({
              onRowClick: () => setSelectedId(a.adjustmentId),
              no: <span className="font-mono text-xs font-semibold text-slate-800">{a.adjustmentNumber || "—"}</span>,
              type: ADJUSTMENT_TYPE_LABELS[a.adjustmentType] || a.adjustmentType,
              invoice: <span className="font-mono text-xs">{a.invoiceNumber || "—"}</span>,
              client: a.clientName || "—",
              date: formatDisplayDate(a.documentDate),
              taxable: <span className="tabular-nums">{money(a.taxableAmount, a.currencyCode)}</span>,
              gst: <span className="tabular-nums">{money(a.totalGst, a.currencyCode)}</span>,
              total: <span className="font-semibold tabular-nums">{money(a.totalAmount, a.currencyCode)}</span>,
              status: <StatusTag status={a.status} />,
              by: <span className="text-xs">{a.createdBy || "—"} / {a.approvedBy || a.rejectedBy || "—"}</span>,
            }))}
          />
        )}
      </RegisterCard>

      <TaxFormDialog
        open={Boolean(creating)}
        title={creating ? `New ${ADJUSTMENT_TYPE_LABELS[creating].toLowerCase()}` : ""}
        intro="Saved as Pending Approval — it changes nothing until a Finance Manager other than you approves it."
        fields={fields}
        initial={{ documentDate: todayIso() }}
        submitText="Submit for approval"
        onClose={() => setCreating(null)}
        onSubmit={async (values) => {
          const saved = await createAdjustment({ ...values, adjustmentType: creating, idempotencyKey: createKey });
          remember(saved);
          showStatusToast(`${saved.adjustmentNumber || "Adjustment"} submitted for approval.`, "success");
          setCreating(null);
          setSelectedId(saved.adjustmentId);
        }}
      />

      <SidePanel
        open={Boolean(selected)}
        onClose={() => setSelectedId(null)}
        title={selected ? `${ADJUSTMENT_TYPE_LABELS[selected.adjustmentType]} ${selected.adjustmentNumber || ""}` : ""}
        subtitle={selected ? `${selected.invoiceNumber || ""} · ${selected.clientName || ""}` : ""}
        badge={selected ? <StatusTag status={selected.status} /> : null}
        footer={
          selected && roles.isManager ? (
            <div className="flex flex-wrap items-center gap-2">
              {selected.status === "PENDING_APPROVAL" && (
                <>
                  <Button variant="primary" size="small" onClick={() => openDialog("approve")} disabled={ownSelected} title={ownSelected ? "You raised this adjustment; another Finance Manager must approve it." : undefined}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                  </Button>
                  <Button variant="outline" size="small" onClick={() => openDialog("reject")}>
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </Button>
                </>
              )}
              {selected.status === "APPROVED" && (
                <Button variant="outline" size="small" onClick={() => openDialog("cancel")}>
                  <Ban className="h-3.5 w-3.5" /> Cancel adjustment
                </Button>
              )}
              {ownSelected && selected.status === "PENDING_APPROVAL" && <span className="text-xs text-slate-500">Maker-checker: approval needs another Finance Manager.</span>}
            </div>
          ) : null
        }
      >
        {selected && (
          <div className="space-y-5">
            <DetailList
              items={[
                ["Type", ADJUSTMENT_TYPE_LABELS[selected.adjustmentType]],
                ["Invoice", selected.invoiceId ? <Link key="i" to={`/account-receivable/invoices/${selected.invoiceId}`} className="text-blue-700 hover:underline">{selected.invoiceNumber}</Link> : selected.invoiceNumber],
                ["Customer", selected.clientName],
                ["Document date", formatDisplayDate(selected.documentDate)],
                ["Reason", selected.reason],
                ["Currency", selected.currencyCode],
              ]}
            />
            <section>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Amounts (backend)</h4>
              <DetailList
                items={[
                  [selected.adjustmentType === "WRITE_OFF" ? "Amount written off" : "Taxable value", money(selected.taxableAmount, selected.currencyCode)],
                  ["CGST", money(selected.cgstAmount, selected.currencyCode)],
                  ["SGST", money(selected.sgstAmount, selected.currencyCode)],
                  ["IGST", money(selected.igstAmount, selected.currencyCode)],
                  ["Cess", money(selected.cessAmount, selected.currencyCode)],
                  ["Total GST", money(selected.totalGst, selected.currencyCode)],
                  ["Total", money(selected.totalAmount, selected.currencyCode)],
                  ["GST basis", selected.gstBasis ? gstBasisLabel(selected.gstBasis) : "No GST (write-off or no GST context)"],
                  ["Invoice outstanding after", money(selected.invoiceOutstandingAfter, selected.currencyCode)],
                ]}
              />
            </section>
            <section>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Approval</h4>
              <DetailList
                items={[
                  ["Raised by", selected.createdBy ? `${selected.createdBy} · ${formatDisplayDateTime(selected.createdAt)}` : null],
                  selected.approvedBy ? ["Approved by", `${selected.approvedBy} · ${formatDisplayDateTime(selected.approvedAt)}${selected.approvalComment ? ` — ${selected.approvalComment}` : ""}`] : null,
                  selected.rejectedBy ? ["Rejected by", `${selected.rejectedBy} · ${formatDisplayDateTime(selected.rejectedAt)} — ${selected.rejectionReason || ""}`] : null,
                  selected.cancelledBy ? ["Cancelled by", `${selected.cancelledBy} · ${formatDisplayDateTime(selected.cancelledAt)} — ${selected.cancellationReason || ""}`] : null,
                ]}
              />
            </section>
            <p className="text-xs text-slate-500">
              A note included in a filed GST return cannot be cancelled. Credit note and debit note documents (PDF) are not generated by the backend yet.
            </p>
          </div>
        )}
      </SidePanel>

      <ReasonDialog
        open={dialog?.kind === "approve"}
        title="Approve adjustment"
        message="Approval applies the adjustment to the invoice's outstanding balance; an approved note with GST is reported in GSTR-1."
        fieldLabel="Comment"
        required={false}
        confirmText="Approve"
        variant="primary"
        onClose={() => setDialog(null)}
        onConfirm={(comment) => run(approveAdjustment, comment, "Adjustment approved.")}
      />
      <ReasonDialog
        open={dialog?.kind === "reject"}
        title="Reject adjustment"
        confirmText="Reject"
        onClose={() => setDialog(null)}
        onConfirm={(reason) => run(rejectAdjustment, reason, "Adjustment rejected.")}
      />
      <ReasonDialog
        open={dialog?.kind === "cancel"}
        title="Cancel adjustment"
        message="Cancelling reverses the adjustment's effect on the outstanding balance. Notes in a filed return are refused by the backend."
        confirmText="Cancel adjustment"
        onClose={() => setDialog(null)}
        onConfirm={(reason) => run(cancelAdjustment, reason, "Adjustment cancelled.")}
      />
    </div>
  );
}
