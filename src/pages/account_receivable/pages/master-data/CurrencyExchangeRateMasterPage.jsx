import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, Layers, RefreshCw, Send, CheckCircle2, XCircle, Ban, RotateCcw, Pencil, Search, ShieldAlert, Trash2, Info } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { showStatusToast } from "../../../../components/toastfy/toast";
import ARTable from "../../components/common/ARTable";
import ARClearFiltersButton from "../../components/common/ARClearFiltersButton";
import { ConsoleHeader, RegisterCard, SectionCard, StatTile, StatTileGrid, Segmented } from "../../components/receivables/ConsoleUI";
import { FilterSelect, NumberedPagination } from "../../components/receivables/ReceivablesWidgets";
import { ErrorBanner, SidePanel, StatusPill } from "../../components/inbox/InboxUI";
import useInboxRoles from "../../components/inbox/useInboxRoles";
import { DateFilter } from "../../components/reporting/ReportingUI";
import { Dialog, ReasonDialog, FieldError, inputClass } from "../../components/payments/PaymentUI";
import { DetailList, HistoryList } from "../../components/tax/TaxUI";
import { formatDisplayDate, formatDisplayDateTime } from "../../utils/format";
import { todayIso } from "../../services/receivablesReportingService";
import { getConfiguredCurrencyCodes } from "../../services/paymentTrackingService";
import {
  RATE_STATUSES,
  RATE_STATUS_LABELS,
  RATE_STATUS_TONE,
  RATE_SOURCE_TYPES,
  RATE_SOURCE_TYPE_LABELS,
  getExchangeRates,
  getExchangeRateHistory,
  createExchangeRate,
  createDailyRatesBatch,
  updateExchangeRate,
  submitExchangeRate,
  approveExchangeRate,
  rejectExchangeRate,
  deactivateExchangeRate,
  reopenExchangeRate,
  lookupExchangeRate,
  getApiErrorMessage,
  validateRateForm,
  validateRatePeriod,
  ratePeriodText,
  singleRatePayload,
  updateRatePayload,
  rateActions,
} from "../../services/currencyExchangeRateService";

const PAGE_SIZE = 15;
const EMPTY_FILTERS = { baseCurrency: "", targetCurrency: "", fromDate: "", toDate: "", status: "", createdBy: "" };

/** The rate exactly as the backend holds it (up to 8 decimals), never re-rounded. */
const rateText = (r) => r?.exchangeRateText ?? (r?.exchangeRate != null ? String(r.exchangeRate) : "—");
/** "01 Dec 2026 – 31 Dec 2026"; a one-day rate shows one date. */
const periodText = (r) => ratePeriodText(r, formatDisplayDate);

export function RateStatus({ status }) {
  if (!status) return <span className="text-slate-400">—</span>;
  return <StatusPill value={status} text={RATE_STATUS_LABELS[status] || status} tone={RATE_STATUS_TONE[status] || "neutral"} />;
}

function useCurrencies() {
  const [state, setState] = useState({ codes: [], error: null, loaded: false });
  useEffect(() => {
    let alive = true;
    // Configured currencies only (currency master) — no fallback list.
    getConfiguredCurrencyCodes()
      .then((codes) => alive && setState({ codes, error: null, loaded: true }))
      .catch((err) => alive && setState({ codes: [], error: getApiErrorMessage(err, "Currencies could not be loaded."), loaded: true }));
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

/* ------------------------------ Create / edit ------------------------------ */

function Field({ id, label, required, error, hint, children }) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-slate-600">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}
      <FieldError message={error} />
    </div>
  );
}

/**
 * Create (POST, saved as DRAFT) or correct (PUT, back to DRAFT) one rate.
 * "Save and submit" saves, then submits; a failed submit leaves the saved draft.
 */
function RateFormDialog({ open, record, codes, onClose, onSaved }) {
  const editing = Boolean(record);
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setForm(
      editing
        ? {
            sourceCurrency: record.sourceCurrency,
            targetCurrency: record.targetCurrency,
            exchangeRate: record.exchangeRateText ?? "",
            effectiveFrom: record.effectiveFrom || "",
            effectiveTo: record.effectiveTo || "",
            rateSource: record.rateSource || "",
            rateSourceType: record.rateSourceType || "MANUAL",
            sourceReference: record.sourceReference || "",
            remarks: record.remarks || "",
          }
        : {
            sourceCurrency: "",
            targetCurrency: codes.includes("INR") ? "INR" : "",
            exchangeRate: "",
            effectiveFrom: todayIso(),
            effectiveTo: "",
            rateSource: "",
            rateSourceType: "MANUAL",
            sourceReference: "",
            remarks: "",
          }
    );
    setErrors({});
    setError(null);
  }, [open, editing, record, codes]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async (andSubmit) => {
    if (busyRef.current) return;
    const e = validateRateForm(form);
    setErrors(e);
    if (Object.keys(e).length) return;
    busyRef.current = true;
    setBusy(andSubmit ? "submit" : "save");
    setError(null);
    let saved = null;
    try {
      saved = editing ? await updateExchangeRate(record.id, updateRatePayload(form, record)) : await createExchangeRate(singleRatePayload(form));
      if (andSubmit) {
        try {
          saved = await submitExchangeRate(saved.id);
        } catch (err) {
          onSaved(saved, `Saved as draft (revision ${saved.revision ?? "—"}), but it could not be submitted: ${getApiErrorMessage(err, "submit failed")}`, "warning");
          return;
        }
      }
      onSaved(saved, andSubmit ? "Rate submitted for Finance Manager approval." : `Rate saved as draft (revision ${saved.revision ?? "—"}). It is used only after approval.`);
    } catch (err) {
      setError(getApiErrorMessage(err, "The exchange rate could not be saved."));
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const options = codes.map((c) => (
    <option key={c} value={c}>
      {c}
    </option>
  ));

  return (
    <Dialog
      open={open}
      title={editing ? `Edit rate ${record.sourceCurrency} → ${record.targetCurrency}` : "Create exchange rate"}
      onClose={onClose}
      busy={Boolean(busy)}
      size="lg"
      footer={
        <>
          <Button variant="outline" size="small" onClick={onClose} disabled={Boolean(busy)}>
            Cancel
          </Button>
          <Button variant="outline" size="small" onClick={() => save(false)} loading={busy === "save"} loadingText="Saving…" disabled={Boolean(busy)}>
            Save draft
          </Button>
          <Button variant="primary" size="small" onClick={() => save(true)} loading={busy === "submit"} loadingText="Submitting…" disabled={Boolean(busy)}>
            Save and submit for approval
          </Button>
        </>
      }
    >
      <p className="mb-3 text-xs text-slate-500">
        1 {form.sourceCurrency || "base"} = rate × {form.targetCurrency || "target"}. A new or corrected rate is a draft until a Finance Manager other than
        its creator and submitter approves it; only approved rates are ever used.
        {editing && " Currencies are fixed once created."}
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="fx-base" label="Base currency" required error={errors.sourceCurrency}>
          <select id="fx-base" className={inputClass(errors.sourceCurrency)} value={form.sourceCurrency || ""} onChange={set("sourceCurrency")} disabled={editing}>
            <option value="">Select…</option>
            {options}
          </select>
        </Field>
        <Field id="fx-target" label="Target currency" required error={errors.targetCurrency}>
          <select id="fx-target" className={inputClass(errors.targetCurrency)} value={form.targetCurrency || ""} onChange={set("targetCurrency")} disabled={editing}>
            <option value="">Select…</option>
            {options}
          </select>
        </Field>
        <Field id="fx-rate" label="Exchange rate" required error={errors.exchangeRate} hint="Greater than zero, up to 8 decimals">
          <input id="fx-rate" inputMode="decimal" className={inputClass(errors.exchangeRate)} value={form.exchangeRate ?? ""} onChange={set("exchangeRate")} />
        </Field>
        {/* Validity period, both days inclusive; same day = a one-day rate. */}
        <div className="grid grid-cols-2 gap-3">
          <Field id="fx-from" label="Effective From" required error={errors.effectiveFrom}>
            <input id="fx-from" type="date" className={inputClass(errors.effectiveFrom)} value={form.effectiveFrom || ""} max={form.effectiveTo || undefined} onChange={set("effectiveFrom")} />
          </Field>
          <Field id="fx-to" label="Effective To" required error={errors.effectiveTo}>
            <input id="fx-to" type="date" className={inputClass(errors.effectiveTo)} value={form.effectiveTo || ""} min={form.effectiveFrom || undefined} onChange={set("effectiveTo")} />
          </Field>
        </div>
        <Field id="fx-source" label="Rate source" required error={errors.rateSource} hint="The authority, e.g. the bank or treasury circular">
          <input id="fx-source" maxLength={255} className={inputClass(errors.rateSource)} value={form.rateSource || ""} onChange={set("rateSource")} />
        </Field>
        <Field id="fx-source-type" label="Source type" required>
          <select id="fx-source-type" className={inputClass(false)} value={form.rateSourceType || "MANUAL"} onChange={set("rateSourceType")}>
            {RATE_SOURCE_TYPES.map((t) => (
              <option key={t} value={t}>
                {RATE_SOURCE_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="fx-ref" label="Source reference" required={form.rateSourceType === "AUTHORIZED_EXTERNAL_SOURCE"} error={errors.sourceReference}>
          <input id="fx-ref" maxLength={500} className={inputClass(errors.sourceReference)} value={form.sourceReference || ""} onChange={set("sourceReference")} />
        </Field>
        <div className="sm:col-span-2">
          <Field id="fx-remarks" label="Description / remarks">
            <textarea id="fx-remarks" rows={2} maxLength={1000} className={inputClass(false)} value={form.remarks || ""} onChange={set("remarks")} />
          </Field>
        </div>
      </div>
      {error && (
        <div className="mt-3">
          <ErrorBanner message={error} />
        </div>
      )}
    </Dialog>
  );
}

/** One base currency, several targets, one date — POST /batch (all-or-nothing, every row a DRAFT). */
function BatchDialog({ open, codes, onClose, onSaved }) {
  const [head, setHead] = useState({});
  const [rows, setRows] = useState([]);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setHead({ sourceCurrency: "", effectiveFrom: todayIso(), effectiveTo: "", rateSource: "", rateSourceType: "MANUAL", sourceReference: "", remarks: "" });
    setRows([{ key: 1, targetCurrency: "", exchangeRate: "" }]);
    setErrors({});
    setError(null);
  }, [open]);

  const save = async () => {
    const e = {};
    const seen = new Set();
    rows.forEach((r) => {
      const re = validateRateForm({ ...head, ...r });
      const target = String(r.targetCurrency || "").toUpperCase();
      if (target && seen.has(target)) re.targetCurrency = `Duplicate target currency ${target}.`;
      seen.add(target);
      const own = {};
      if (re.targetCurrency) own.targetCurrency = re.targetCurrency;
      if (re.exchangeRate) own.exchangeRate = re.exchangeRate;
      if (Object.keys(own).length) e[r.key] = own;
      for (const k of ["sourceCurrency", "rateSource", "sourceReference"]) if (re[k]) e[k] = re[k];
    });
    // One period for every row.
    Object.assign(e, validateRatePeriod(head));
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await createDailyRatesBatch({
        sourceCurrency: head.sourceCurrency,
        effectiveFrom: head.effectiveFrom,
        effectiveTo: head.effectiveTo,
        rateSource: head.rateSource.trim(),
        rateSourceType: head.rateSourceType,
        sourceReference: head.sourceReference.trim() || null,
        remarks: head.remarks.trim() || null,
        rates: rows.map((r) => ({ targetCurrency: r.targetCurrency, exchangeRate: Number(r.exchangeRate) })),
      });
      onSaved(saved, `${saved.length} rate${saved.length === 1 ? "" : "s"} saved as drafts. Submit each for approval.`);
    } catch (err) {
      setError(getApiErrorMessage(err, "The rates could not be saved."));
    } finally {
      setBusy(false);
    }
  };

  const setH = (k) => (ev) => setHead((h) => ({ ...h, [k]: ev.target.value }));
  return (
    <Dialog
      open={open}
      title="Maintain daily rates (batch)"
      onClose={onClose}
      busy={busy}
      size="lg"
      footer={
        <>
          <Button variant="outline" size="small" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" size="small" onClick={save} loading={busy} loadingText="Saving…">
            Save drafts
          </Button>
        </>
      }
    >
      <p className="mb-3 text-xs text-slate-500">Several target currencies against one base currency for one validity period. The batch is saved all-or-nothing, as drafts.</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field id="b-base" label="Base currency" required error={errors.sourceCurrency}>
          <select id="b-base" className={inputClass(errors.sourceCurrency)} value={head.sourceCurrency || ""} onChange={setH("sourceCurrency")}>
            <option value="">Select…</option>
            {codes.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
        {/* One period for the whole batch; spans two columns so both pickers have room. */}
        <div className="grid grid-cols-2 gap-3 sm:col-span-2">
          <Field id="b-from" label="Effective From" required error={errors.effectiveFrom}>
            <input id="b-from" type="date" className={inputClass(errors.effectiveFrom)} value={head.effectiveFrom || ""} max={head.effectiveTo || undefined} onChange={setH("effectiveFrom")} />
          </Field>
          <Field id="b-to" label="Effective To" required error={errors.effectiveTo}>
            <input id="b-to" type="date" className={inputClass(errors.effectiveTo)} value={head.effectiveTo || ""} min={head.effectiveFrom || undefined} onChange={setH("effectiveTo")} />
          </Field>
        </div>
        <Field id="b-source" label="Rate source" required error={errors.rateSource}>
          <input id="b-source" maxLength={255} className={inputClass(errors.rateSource)} value={head.rateSource || ""} onChange={setH("rateSource")} />
        </Field>
        <Field id="b-type" label="Source type">
          <select id="b-type" className={inputClass(false)} value={head.rateSourceType || "MANUAL"} onChange={setH("rateSourceType")}>
            {RATE_SOURCE_TYPES.map((t) => (
              <option key={t} value={t}>
                {RATE_SOURCE_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="b-ref" label="Source reference" required={head.rateSourceType === "AUTHORIZED_EXTERNAL_SOURCE"} error={errors.sourceReference}>
          <input id="b-ref" maxLength={500} className={inputClass(errors.sourceReference)} value={head.sourceReference || ""} onChange={setH("sourceReference")} />
        </Field>
        <Field id="b-remarks" label="Remarks">
          <input id="b-remarks" maxLength={1000} className={inputClass(false)} value={head.remarks || ""} onChange={setH("remarks")} />
        </Field>
      </div>
      <div className="mt-4 space-y-2">
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[1fr_1fr_auto] items-start gap-2">
            <div>
              <select
                aria-label="Target currency"
                className={`${inputClass(errors[r.key]?.targetCurrency)} !mt-0`}
                value={r.targetCurrency}
                onChange={(ev) => setRows((rs) => rs.map((x) => (x.key === r.key ? { ...x, targetCurrency: ev.target.value } : x)))}
              >
                <option value="">Target…</option>
                {codes.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <FieldError message={errors[r.key]?.targetCurrency} />
            </div>
            <div>
              <input
                aria-label="Rate"
                inputMode="decimal"
                placeholder={`1 ${head.sourceCurrency || "base"} = ?`}
                className={`${inputClass(errors[r.key]?.exchangeRate)} !mt-0`}
                value={r.exchangeRate}
                onChange={(ev) => setRows((rs) => rs.map((x) => (x.key === r.key ? { ...x, exchangeRate: ev.target.value } : x)))}
              />
              <FieldError message={errors[r.key]?.exchangeRate} />
            </div>
            <Button variant="ghost" size="small" aria-label="Remove currency row" disabled={rows.length === 1} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <Button variant="outline" size="small" onClick={() => setRows((rs) => [...rs, { key: Math.max(...rs.map((x) => x.key)) + 1, targetCurrency: "", exchangeRate: "" }])}>
          <Plus className="h-3.5 w-3.5" /> Add currency
        </Button>
      </div>
      {error && (
        <div className="mt-3">
          <ErrorBanner message={error} />
        </div>
      )}
    </Dialog>
  );
}

/* ------------------------------ Lookup ------------------------------ */

/** The approved rate whose validity period contains a date (GET /lookup) — never chosen here. */
function LookupCard({ codes }) {
  const [q, setQ] = useState({ base: "", target: "", date: todayIso() });
  const [result, setResult] = useState({ data: null, error: null, loading: false });
  const run = async () => {
    setResult({ data: null, error: null, loading: true });
    try {
      setResult({ data: await lookupExchangeRate({ baseCurrency: q.base, targetCurrency: q.target, effectiveDate: q.date }), error: null, loading: false });
    } catch (err) {
      setResult({ data: null, error: getApiErrorMessage(err, "No approved rate is available."), loading: false });
    }
  };
  return (
    <SectionCard icon={Search} title="Applicable rate for a date" subtitle="The approved rate of the pair whose validity period contains the document date.">
      <div className="flex flex-wrap items-end gap-3">
        <FilterSelect label="Base" value={q.base} onChange={(v) => setQ((x) => ({ ...x, base: v }))} options={[{ value: "", label: "Select…" }, ...codes.map((c) => ({ value: c, label: c }))]} />
        <FilterSelect label="Target" value={q.target} onChange={(v) => setQ((x) => ({ ...x, target: v }))} options={[{ value: "", label: "Select…" }, ...codes.map((c) => ({ value: c, label: c }))]} />
        <DateFilter label="Document date" value={q.date} onChange={(v) => setQ((x) => ({ ...x, date: v }))} />
        <Button variant="outline" size="small" onClick={run} disabled={!q.base || !q.target || !q.date} loading={result.loading} loadingText="Checking…">
          Check
        </Button>
      </div>
      {result.error && (
        <p role="alert" className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" data-testid="lookup-error">
          {result.error}
        </p>
      )}
      {result.data && (
        <p className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900" data-testid="lookup-result">
          1 {result.data.sourceCurrency} = <strong>{rateText(result.data)}</strong> {result.data.targetCurrency} · valid {periodText(result.data)} · {result.data.rateSource || "—"} ·
          revision {result.data.revision ?? "—"}
        </p>
      )}
    </SectionCard>
  );
}

/* ------------------------------ Details ------------------------------ */

function RatePanel({ rate: r, roles, onClose, onChanged, onEdit }) {
  const [history, setHistory] = useState({ items: null, error: null });
  const [dialog, setDialog] = useState(null);
  const id = r?.id;

  const loadHistory = useCallback(async () => {
    if (!id) return;
    setHistory({ items: null, error: null });
    try {
      setHistory({ items: await getExchangeRateHistory(id), error: null });
    } catch (err) {
      setHistory({ items: null, error: getApiErrorMessage(err, "The history could not be loaded.") });
    }
  }, [id]);
  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  if (!r) return null;
  const a = rateActions(r, roles);
  const run = async (fn, ok) => {
    let next;
    try {
      next = await fn();
    } catch (err) {
      throw new Error(getApiErrorMessage(err, "The action could not be completed."));
    }
    showStatusToast(ok, "success");
    setDialog(null);
    onChanged(next);
    loadHistory();
  };

  return (
    <SidePanel
      open
      onClose={onClose}
      title={`${r.sourceCurrency} → ${r.targetCurrency} · ${periodText(r)}`}
      subtitle={`Revision ${r.revision ?? "—"} · ${r.id}`}
      badge={<RateStatus status={r.status} />}
      footer={
        <div className="flex flex-wrap items-center gap-2">
          {a.edit && (
            <Button variant="outline" size="small" onClick={() => onEdit(r)}>
              <Pencil className="h-3.5 w-3.5" /> Edit
            </Button>
          )}
          {a.submit && (
            <Button variant="primary" size="small" onClick={() => setDialog("submit")}>
              <Send className="h-3.5 w-3.5" /> Submit for approval
            </Button>
          )}
          {a.reopen && (
            <Button variant="outline" size="small" onClick={() => setDialog("reopen")}>
              <RotateCcw className="h-3.5 w-3.5" /> Reopen as new revision
            </Button>
          )}
          {a.approve && (
            <Button variant="primary" size="small" onClick={() => setDialog("approve")} disabled={a.checkerBlocked} title={a.checkerBlocked ? "You created or submitted this rate; another Finance Manager must approve it." : undefined}>
              <CheckCircle2 className="h-3.5 w-3.5" /> Approve
            </Button>
          )}
          {a.reject && (
            <Button variant="outline" size="small" onClick={() => setDialog("reject")}>
              <XCircle className="h-3.5 w-3.5" /> Reject
            </Button>
          )}
          {a.deactivate && (
            <Button variant="outline" size="small" onClick={() => setDialog("deactivate")}>
              <Ban className="h-3.5 w-3.5" /> Deactivate
            </Button>
          )}
          {a.approve && a.checkerBlocked && <span className="text-xs text-slate-500">Maker-checker: the approver must differ from the creator and submitter.</span>}
        </div>
      }
    >
      <div className="space-y-5">
        <DetailList
          items={[
            ["Currency pair", `${r.sourceCurrency} → ${r.targetCurrency}`],
            ["Rate", `1 ${r.sourceCurrency} = ${rateText(r)} ${r.targetCurrency}`],
            ["Effective period", periodText(r)],
            ["Status", <RateStatus key="s" status={r.status} />],
            ["Revision", r.revision],
            ["Rate source", r.rateSource],
            ["Source type", RATE_SOURCE_TYPE_LABELS[r.rateSourceType]],
            ["Source reference", r.sourceReference],
            ["Remarks", r.remarks],
            ["Created by", r.createdBy ? `${r.createdBy}${r.createdAt ? ` · ${formatDisplayDateTime(r.createdAt)}` : ""}` : null],
            ["Submitted by", r.submittedBy ? `${r.submittedBy}${r.submittedAt ? ` · ${formatDisplayDateTime(r.submittedAt)}` : ""}` : null],
            ["Approved by", r.approvedBy ? `${r.approvedBy}${r.approvedAt ? ` · ${formatDisplayDateTime(r.approvedAt)}` : ""}` : null],
            r.rejectedBy ? ["Rejected", `${r.rejectedBy} · ${formatDisplayDateTime(r.rejectedAt)} — ${r.rejectionReason || ""}`] : null,
            r.deactivatedBy ? ["Deactivated", `${r.deactivatedBy} · ${formatDisplayDateTime(r.deactivatedAt)} — ${r.deactivationReason || ""}`] : null,
            r.frozenDocumentCount != null ? ["Frozen GST documents using this rate", r.frozenDocumentCount] : null,
          ]}
        />
        {r.frozenDocumentCount > 0 && (
          <p className="flex items-start gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {r.frozenDocumentCount} approved document{r.frozenDocumentCount === 1 ? "" : "s"} froze this rate.
            Deactivating or revising it never changes them.
          </p>
        )}
        <section>
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">History</h4>
          {history.error ? <ErrorBanner message={history.error} onRetry={loadHistory} /> : history.items ? <HistoryList history={history.items} /> : <p className="text-sm text-slate-500">Loading…</p>}
        </section>
      </div>

      <ReasonDialog
        open={dialog === "submit"}
        title="Submit for approval"
        message="The rate goes to a Finance Manager other than you. It is not used until approved."
        fieldLabel="Note"
        required={false}
        confirmText="Submit"
        variant="primary"
        onClose={() => setDialog(null)}
        onConfirm={() => run(() => submitExchangeRate(id), "Submitted for approval.")}
      />
      <ReasonDialog
        open={dialog === "approve"}
        title="Approve exchange rate"
        message={`1 ${r.sourceCurrency} = ${rateText(r)} ${r.targetCurrency}, valid ${periodText(r)}. Once approved it can be selected for invoices dated within this period.`}
        fieldLabel="Comment"
        required={false}
        confirmText="Approve"
        variant="primary"
        onClose={() => setDialog(null)}
        onConfirm={(comment) => run(() => approveExchangeRate(id, comment), "Rate approved.")}
      />
      <ReasonDialog open={dialog === "reject"} title="Reject exchange rate" confirmText="Reject" onClose={() => setDialog(null)} onConfirm={(reason) => run(() => rejectExchangeRate(id, reason), "Rate rejected.")} />
      <ReasonDialog
        open={dialog === "deactivate"}
        title="Deactivate exchange rate"
        message="The rate is no longer selected for new documents. Documents already approved keep their frozen rate."
        confirmText="Deactivate"
        onClose={() => setDialog(null)}
        onConfirm={(reason) => run(() => deactivateExchangeRate(id, reason), "Rate deactivated.")}
      />
      <ReasonDialog
        open={dialog === "reopen"}
        title="Reopen as a new revision"
        message="Creates a draft with the next revision number; it needs a new approval. Approved documents are not affected."
        confirmText="Reopen"
        variant="primary"
        onClose={() => setDialog(null)}
        onConfirm={(reason) => run(() => reopenExchangeRate(id, reason), "Reopened as a draft revision.")}
      />
    </SidePanel>
  );
}

/* ------------------------------ Page ------------------------------ */

/** Exchange Rate Management — maker-checker rate master (/api/v1/exchange-rates). */
export default function CurrencyExchangeRateMasterPage() {
  const roles = useInboxRoles();
  const [params, setParams] = useSearchParams();
  const { codes, error: currencyError, loaded: currenciesLoaded } = useCurrencies();
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [all, setAll] = useState({ rows: [], loading: true, error: null, forbidden: false });
  const [list, setList] = useState({ rows: [], loading: true, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState({ open: false, record: null });
  const [batchOpen, setBatchOpen] = useState(false);

  // Summary counts: every rate the backend returns (no filters).
  useEffect(() => {
    let alive = true;
    setAll((s) => ({ ...s, loading: true, error: null }));
    getExchangeRates()
      .then((r) => alive && setAll({ rows: r.data || [], loading: false, error: r.success ? null : r.error, forbidden: false }))
      .catch((err) => alive && setAll({ rows: [], loading: false, error: getApiErrorMessage(err, "Exchange rates could not be loaded."), forbidden: err?.response?.status === 403 }));
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  // Register: backend filters (currencies, date range, status); "created by" has no API parameter.
  const serverKey = JSON.stringify([filters.baseCurrency, filters.targetCurrency, filters.fromDate, filters.toDate, filters.status, reloadKey]);
  useEffect(() => {
    let alive = true;
    setList((s) => ({ ...s, loading: true, error: null }));
    getExchangeRates({ baseCurrency: filters.baseCurrency, targetCurrency: filters.targetCurrency, fromDate: filters.fromDate, toDate: filters.toDate, status: filters.status })
      .then((r) => alive && setList({ rows: r.data || [], loading: false, error: r.success ? null : r.error }))
      .catch((err) => alive && setList({ rows: [], loading: false, error: getApiErrorMessage(err, "Exchange rates could not be loaded.") }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverKey]);

  useEffect(() => {
    if (params.get("new") === "1" && roles.isExecutive) {
      setForm({ open: true, record: null });
      params.delete("new");
      setParams(params, { replace: true });
    }
  }, [params, setParams, roles.isExecutive]);

  const refresh = () => setReloadKey((k) => k + 1);
  const set = (patch) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };

  const counts = useMemo(() => {
    const c = { total: all.rows.length };
    for (const s of RATE_STATUSES) c[s] = all.rows.filter((r) => r.status === s).length;
    return c;
  }, [all.rows]);
  const creators = useMemo(() => Array.from(new Set(all.rows.map((r) => r.createdBy).filter(Boolean))).sort(), [all.rows]);
  const rows = list.rows.filter((r) => !filters.createdBy || r.createdBy === filters.createdBy);
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const tile = (v) => (all.loading ? "…" : all.error ? "—" : v);

  const onSaved = (saved, message, tone = "success") => {
    showStatusToast(message, tone);
    setForm({ open: false, record: null });
    setBatchOpen(false);
    if (saved && !Array.isArray(saved)) setSelected(saved);
    refresh();
  };

  if (all.forbidden) {
    return (
      <div className="space-y-5" data-testid="currency-exchange-rates-page">
        <ConsoleHeader eyebrow="Tax Management" tagline="Foreign currency" title="Exchange Rate Management" />
        <div role="alert" data-testid="permission-error-alert" className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <ShieldAlert className="h-4 w-4 shrink-0" /> You do not have permission to view exchange rates.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5" data-testid="currency-exchange-rates-page">
      <ConsoleHeader
        eyebrow="Tax Management"
        tagline="Foreign currency"
        title="Exchange Rate Management"
        subtitle="Maker-checker exchange rates for foreign-currency GST. Only approved rates are used, selected by the backend's lookup policy; approved invoices keep their frozen rate."
        actions={
          roles.isExecutive && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="small" onClick={() => setBatchOpen(true)} data-testid="maintain-daily-rates-btn">
                <Layers className="h-3.5 w-3.5" /> Maintain daily rates
              </Button>
              <Button variant="primary" size="small" onClick={() => setForm({ open: true, record: null })}>
                <Plus className="h-3.5 w-3.5" /> Create exchange rate
              </Button>
            </div>
          )
        }
      />

      {currencyError && <p className="text-xs text-amber-700">{currencyError} No currency can be selected until the currency master loads.</p>}
      {currenciesLoaded && !currencyError && codes.length === 0 && (
        <p className="text-xs text-amber-700">
          The backend currency master has no active currencies, so there is nothing to pick from. Add the currencies in the backend currency master first.
        </p>
      )}
      {all.error && <ErrorBanner message={all.error} onRetry={refresh} />}

      <StatTileGrid columns={5}>
        <StatTile label="Total rates" value={tile(counts.total)} />
        <StatTile label="Pending approval" value={tile(counts.PENDING_APPROVAL)} variant={counts.PENDING_APPROVAL ? "warning" : "default"} />
        <StatTile label="Approved" value={tile(counts.APPROVED)} />
        <StatTile label="Rejected" value={tile(counts.REJECTED)} variant={counts.REJECTED ? "danger" : "default"} />
        <StatTile label="Inactive" value={tile(counts.INACTIVE)} hint={counts.DRAFT ? `${counts.DRAFT} draft${counts.DRAFT === 1 ? "" : "s"}` : undefined} />
      </StatTileGrid>

      <RegisterCard
        title="Exchange rates"
        subtitle="1 base currency = rate × target currency. Select a rate for its details, history and actions."
        wideToolbar
        toolbar={
          <>
            <FilterSelect label="Base currency" value={filters.baseCurrency} onChange={(v) => set({ baseCurrency: v })} options={[{ value: "", label: "All" }, ...codes.map((c) => ({ value: c, label: c }))]} />
            <FilterSelect label="Target currency" value={filters.targetCurrency} onChange={(v) => set({ targetCurrency: v })} options={[{ value: "", label: "All" }, ...codes.map((c) => ({ value: c, label: c }))]} />
            <DateFilter label="Effective from" value={filters.fromDate} max={filters.toDate} onChange={(v) => set({ fromDate: v })} />
            <DateFilter label="Effective to" value={filters.toDate} min={filters.fromDate} onChange={(v) => set({ toDate: v })} />
            <FilterSelect label="Created by" value={filters.createdBy} onChange={(v) => set({ createdBy: v })} options={[{ value: "", label: "Anyone" }, ...creators.map((c) => ({ value: c, label: c }))]} />
            {Object.values(filters).some(Boolean) && <ARClearFiltersButton onClick={() => set(EMPTY_FILTERS)} />}
            <Button variant="outline" size="small" onClick={refresh} aria-label="Refresh exchange rates">
              <RefreshCw className={`h-3.5 w-3.5 ${list.loading ? "animate-spin" : ""}`} />
            </Button>
          </>
        }
        footer={rows.length > PAGE_SIZE ? <NumberedPagination page={page} pageSize={PAGE_SIZE} total={rows.length} onPageChange={setPage} /> : null}
      >
        <Segmented
          label="Status"
          value={filters.status}
          onChange={(v) => set({ status: v })}
          options={[{ value: "", label: "All" }, ...RATE_STATUSES.map((s) => ({ value: s, label: s === "PENDING_APPROVAL" ? "Pending approvals" : RATE_STATUS_LABELS[s] }))]}
        />
        {list.error ? (
          <ErrorBanner message={list.error} onRetry={refresh} />
        ) : (
          <ARTable
            headers={["Rate ID", "Currency Pair", "Exchange Rate", "Effective Period", "Rate Source", "Revision", "Created By", "Approved By", "Status"]}
            columns={["id", "pair", "rate", "date", "source", "revision", "createdBy", "approvedBy", "status"]}
            loading={list.loading}
            bare
            emptyMessage={list.rows.length || Object.values(filters).some(Boolean) ? "No exchange rates match these filters." : "No exchange rates yet."}
            rows={pageRows.map((r) => ({
              onRowClick: () => setSelected(r),
              id: <span className="font-mono text-[11px] text-slate-600" title={r.id}>{String(r.id).slice(0, 8)}</span>,
              pair: (
                <span className="font-mono text-xs font-semibold">
                  {r.sourceCurrency} → {r.targetCurrency}
                </span>
              ),
              rate: <span className="font-mono text-xs tabular-nums">{rateText(r)}</span>,
              date: <span className="whitespace-nowrap">{periodText(r)}</span>,
              source: <span className="text-xs">{r.rateSource || "—"}{r.rateSourceType === "AUTHORIZED_EXTERNAL_SOURCE" ? " (external)" : ""}</span>,
              revision: r.revision ?? "—",
              createdBy: <span className="text-xs">{r.createdBy || "—"}</span>,
              approvedBy: <span className="text-xs">{r.approvedBy || "—"}</span>,
              status: <RateStatus status={r.status} />,
            }))}
          />
        )}
      </RegisterCard>

      <LookupCard codes={codes} />

      <RateFormDialog open={form.open} record={form.record} codes={codes} onClose={() => setForm({ open: false, record: null })} onSaved={onSaved} />
      <BatchDialog open={batchOpen} codes={codes} onClose={() => setBatchOpen(false)} onSaved={onSaved} />
      {selected && (
        <RatePanel
          rate={selected}
          roles={roles}
          onClose={() => setSelected(null)}
          onChanged={(next) => {
            setSelected(next);
            refresh();
          }}
          onEdit={(r) => setForm({ open: true, record: r })}
        />
      )}
    </div>
  );
}
