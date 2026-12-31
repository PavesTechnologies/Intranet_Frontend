import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Receipt, RefreshCw, Scale, Lock, Info, Plus, Undo2, CheckCircle2, AlertTriangle, CircleDashed, XCircle } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { showStatusToast } from "../../../../components/toastfy/toast";
import { ErrorBanner, SkeletonRows } from "../inbox/InboxUI";
import useInboxRoles from "../inbox/useInboxRoles";
import { Dialog, ReasonDialog, FieldError, inputClass } from "../payments/PaymentUI";
import { TaxPill, rateText, TAX_PATHS, UploadButton } from "./TaxUI";
import { formatCurrencyPrecise, formatExchangeRate, formatDisplayDate, formatDisplayDateTime } from "../../utils/format";
import { getErrorMessage } from "../../services/incomingEmailService";
import { newIdempotencyKey } from "../../services/paymentTrackingService";
import { todayIso } from "../../services/receivablesReportingService";
import {
  taxLabel,
  formatProblem,
  getInvoiceTaxReview,
  runInvoiceTaxReview,
  checkInvoiceTaxReadiness,
  getInvoiceSettlement,
  recordTdsDeduction,
  reverseTdsDeduction,
  reviewIssues,
  acceptTdsClaim,
  rejectTdsClaim,
  uploadTdsDocument,
  tdsClaimActions,
  hasTdsEvidence,
  isForeignCurrencyTds,
  tdsReportingCurrency,
  tdsInrAmount,
} from "../../services/taxComplianceService";

const EXCHANGE_RATES_PATH = "/account-receivable/tax/exchange-rates";

// Each currency in its own precision (₹8,325.00, $100.00, ¥100, KWD 10.500) — display only.
const money = (v, c) => (v === null || v === undefined ? "—" : formatCurrencyPrecise(v, c || "INR"));

/** "1 USD = 83.25 INR (rev 2)" — the frozen rate exactly as the backend sent it. */
export const frozenRateText = (x, invoiceCurrency) =>
  x?.exchangeRate === null || x?.exchangeRate === undefined
    ? "—"
    : `1 ${x.currencyCode || invoiceCurrency || ""} = ${formatExchangeRate(x.exchangeRate)} ${tdsReportingCurrency(x)}${x.exchangeRateRevision != null ? ` (rev ${x.exchangeRateRevision})` : ""}`;

/** A deduction's amount as text: the invoice-currency amount, plus the INR deducted on a foreign-currency invoice. */
export const tdsAmountText = (d) => {
  if (!d) return "";
  if (!isForeignCurrencyTds(d.currencyCode, d.reportingCurrency)) return money(d.deductedAmount, d.currencyCode);
  return `${money(tdsInrAmount(d), tdsReportingCurrency(d))} (${money(d.deductedAmount, d.currencyCode)})`;
};

/**
 * A deduction's amount cell. INR invoice: the amount, as before. Foreign-currency invoice: the INR the customer
 * deducted (statutory) over its invoice-currency equivalent and the frozen rate — all backend values.
 */
export function TdsDualAmount({ deduction: d }) {
  if (!d) return "—";
  if (!isForeignCurrencyTds(d.currencyCode, d.reportingCurrency)) return money(d.deductedAmount, d.currencyCode);
  return (
    <span className="inline-flex flex-col items-end" data-testid="tds-dual-amount">
      <span>{money(tdsInrAmount(d), tdsReportingCurrency(d))}</span>
      <span className="text-[10px] font-normal text-slate-500">
        = {money(d.deductedAmount, d.currencyCode)} @ {formatExchangeRate(d.exchangeRate)}
      </span>
    </span>
  );
}

function Row({ label, value, strong, muted }) {
  return (
    <div className={`flex items-center justify-between gap-3 py-1.5 text-sm ${strong ? "border-t border-slate-200 pt-2 font-bold text-slate-900" : ""}`}>
      <dt className={muted ? "text-slate-400" : "text-slate-600"}>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

/**
 * Expected TDS (ExpectedTdsView) — informational only. It is never deducted
 * from the invoice total or the receivable and is not a settlement.
 */
export function ExpectedTdsBox({ tds, currency, grandTotal }) {
  if (!tds) return null;
  return (
    <div className="rounded-lg border border-dashed border-indigo-200 bg-indigo-50/40 p-3" data-testid="expected-tds">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-indigo-700">
        <Info className="h-3.5 w-3.5" /> Expected TDS — informational
      </p>
      {!tds.tdsApplicable ? (
        <p className="text-sm text-slate-600">{tds.explanation || "The customer is not expected to deduct TDS on this invoice."}</p>
      ) : isForeignCurrencyTds(tds.currencyCode || currency, tds.reportingCurrency) ? (
        <ForeignExpectedTdsRows tds={tds} currency={tds.currencyCode || currency} />
      ) : (
        <dl>
          <Row label="TDS section" value={tds.sectionCode || "—"} />
          <Row label="Rate" value={`${rateText(tds.appliedRate)}${tds.rateSource ? ` (${taxLabel(tds.rateSource)})` : ""}`} />
          <Row label="Calculation basis" value={taxLabel(tds.calculationBasis)} />
          <Row label="TDS base" value={money(tds.baseAmount, currency)} />
          <Row label="Expected TDS" value={money(tds.expectedAmount, currency)} strong />
          {tds.netReceivableIfDeducted != null && <Row label="Bank receipt if deducted" value={money(tds.netReceivableIfDeducted, currency)} muted />}
          {tds.explanation && <p className="mt-2 text-xs text-slate-500">{tds.explanation}</p>}
        </dl>
      )}
      <p className="mt-2 text-[11px] text-slate-500">
        Not deducted from the invoice. The invoice total stays {grandTotal != null ? money(grandTotal, currency) : "unchanged"}; actual TDS is recorded only when the customer
        pays.
      </p>
    </div>
  );
}

/** Expected TDS of a foreign-currency invoice: INR (statutory) and invoice-currency values, all from ExpectedTdsView. */
function ForeignExpectedTdsRows({ tds, currency }) {
  const rc = tdsReportingCurrency(tds);
  return (
    <dl data-testid="expected-tds-foreign">
      <Row label="Invoice currency" value={currency || "—"} />
      <Row label="TDS section" value={tds.sectionCode || "—"} />
      <Row label="TDS rate" value={`${rateText(tds.appliedRate)}${tds.rateSource ? ` (${taxLabel(tds.rateSource)})` : ""}`} />
      <Row label="Calculation basis" value={taxLabel(tds.calculationBasis)} />
      <Row label={`TDS base (${currency})`} value={money(tds.baseAmount, currency)} />
      <Row label={`TDS base (${rc})`} value={money(tds.baseAmountInr, rc)} />
      <Row label={`Expected TDS (${rc})`} value={money(tds.expectedAmountInr, rc)} strong />
      <Row label={`Expected TDS (${currency})`} value={money(tds.expectedAmount, currency)} />
      <Row label="Expected net bank payment" value={money(tds.expectedNetBankPayment ?? tds.netReceivableIfDeducted, currency)} />
      <Row label="Frozen exchange rate" value={frozenRateText(tds, currency)} muted />
      <Row label="Rate effective date" value={tds.exchangeRateEffectiveDate ? formatDisplayDate(tds.exchangeRateEffectiveDate) : "—"} muted />
      {tds.explanation && <p className="mt-2 text-xs text-slate-500">{tds.explanation}</p>}
    </dl>
  );
}

/**
 * CurrencyConversionView of a foreign-currency document: the approved rate the backend selected (never chosen
 * here) and the INR amounts — taxable value converted once, GST on the INR value. For an approved invoice this is
 * the frozen snapshot; later rates never change it.
 */
export function CurrencyConversionBlock({ conversion: c, frozen }) {
  // INR → INR is always 1: domestic invoices show no FX details.
  if (!c || !c.baseCurrency || c.baseCurrency === (c.targetCurrency || "INR")) return null;
  const doc = c.baseCurrency;
  const inr = c.targetCurrency || "INR";
  return (
    <div className="rounded-lg border border-sky-200 bg-sky-50/40 p-3" data-testid="currency-conversion">
      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-sky-800">
        Currency conversion {frozen || c.convertedAt ? "— frozen at approval" : "— preview"}
      </p>
      <dl>
        <Row label="Exchange rate" value={`1 ${doc} = ${c.exchangeRate ?? "—"} ${inr}`} />
        <Row label="Rate effective date" value={c.rateEffectiveDate ? formatDisplayDate(c.rateEffectiveDate) : "—"} />
        <Row label="Rate source" value={`${c.rateSource || "—"}${c.rateSourceType ? ` (${taxLabel(c.rateSourceType)})` : ""}${c.sourceReference ? ` · ${c.sourceReference}` : ""}`} />
        <Row label="Rate record / revision" value={<span className="font-mono text-xs">{c.rateRecordId ? `${String(c.rateRecordId).slice(0, 8)} · rev ${c.rateRevision ?? "—"}` : "—"}</span>} />
        <Row label="Lookup policy" value={c.lookupPolicy ? taxLabel(c.lookupPolicy) : "—"} />
        {c.convertedAt && <Row label="Converted at" value={formatDisplayDateTime(c.convertedAt)} />}
      </dl>
      <div className="mt-2 overflow-x-auto">
        <table className="min-w-full text-xs" aria-label="Document and INR amounts">
          <thead className="text-left text-[10px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="py-1" />
              <th className="py-1 text-right">{doc}</th>
              <th className="py-1 text-right">{inr}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sky-100">
            <tr>
              <td className="py-1 text-slate-600">Taxable value</td>
              <td className="py-1 text-right tabular-nums">{money(c.originalTaxableAmount, doc)}</td>
              <td className="py-1 text-right font-semibold tabular-nums">{money(c.taxableAmountInr, inr)}</td>
            </tr>
            <tr>
              <td className="py-1 text-slate-600">CGST / SGST / IGST</td>
              <td className="py-1 text-right text-slate-400">—</td>
              <td className="py-1 text-right tabular-nums">
                {money(c.cgstAmountInr, inr)} / {money(c.sgstAmountInr, inr)} / {money(c.igstAmountInr, inr)}
              </td>
            </tr>
            <tr>
              <td className="py-1 text-slate-600">Total GST</td>
              <td className="py-1 text-right tabular-nums">{money(c.originalGstAmount, doc)}</td>
              <td className="py-1 text-right font-semibold tabular-nums">{money(c.totalGstInr, inr)}</td>
            </tr>
            <tr>
              <td className="py-1 text-slate-600">Grand total</td>
              <td className="py-1 text-right tabular-nums">{money(c.originalGrandTotal, doc)}</td>
              <td className="py-1 text-right font-semibold tabular-nums">{money(c.grandTotalInr, inr)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">GST is reported in {inr}: the taxable value is converted once at the approved rate and GST is calculated on the {inr} value, by the backend.</p>
    </div>
  );
}

/** GstBreakdown table: taxable value, CGST/SGST/IGST/cess, total GST, grand total (backend values). */
export function GstBreakdownTable({ gst, currency }) {
  if (!gst) return null;
  const zeroRated = String(gst.treatment || "").endsWith("UNDER_LUT");
  return (
    <dl data-testid="gst-breakdown">
      <Row label="SAC" value={gst.sacCode || "—"} />
      <Row label="GST treatment" value={taxLabel(gst.treatment)} />
      <Row label="Place of supply" value={gst.placeOfSupply || gst.placeOfSupplyStateCode || "—"} />
      <Row label="Supplier / customer GSTIN" value={`${gst.supplierGstin || "—"} / ${gst.customerGstin || "Unregistered"}`} />
      <Row label="Taxable amount" value={money(gst.taxableAmount, currency)} />
      <Row label={`CGST (${rateText(gst.cgstRate)})`} value={money(gst.cgstAmount, currency)} />
      <Row label={`SGST (${rateText(gst.sgstRate)})`} value={money(gst.sgstAmount, currency)} />
      <Row label={`IGST (${rateText(gst.igstRate)})`} value={money(gst.igstAmount, currency)} />
      <Row label={`Cess (${rateText(gst.cessRate)})`} value={money(gst.cessAmount, currency)} />
      <Row label={`Total GST (${rateText(gst.gstRate)})`} value={money(gst.totalGst, currency)} />
      <Row label="Invoice grand total" value={money(gst.grandTotal, currency)} strong />
      {zeroRated && (
        <p className="mt-2 rounded-md bg-emerald-50 px-2 py-1.5 text-xs text-emerald-800">
          Zero-rated supply under LUT {gst.lutReferenceNumber || "(none found — approval will be refused)"}: supply meant for export under Letter of Undertaking without payment of IGST.
        </p>
      )}
    </dl>
  );
}

const READINESS_ICON = {
  ok: [CheckCircle2, "text-emerald-600", "Available"],
  pending: [CircleDashed, "text-amber-600", "Pending approval"],
  missing: [XCircle, "text-rose-600", "Missing"],
  warning: [AlertTriangle, "text-amber-600", "Check"],
  info: [Info, "text-blue-600", "Info"],
};

/**
 * Tax data the backend needs for this invoice: which record is missing, where
 * it comes from and where an authorized user completes it. Presence checks
 * only — the GST outcome is always the backend's review.
 */
export function TaxReadinessChecklist({ clientId, date }) {
  const [state, setState] = useState({ items: null, error: null });
  useEffect(() => {
    if (!date) return undefined;
    let alive = true;
    setState({ items: null, error: null });
    checkInvoiceTaxReadiness({ clientId, date })
      .then((items) => alive && setState({ items, error: null }))
      .catch((err) => alive && setState({ items: null, error: getErrorMessage(err, "The tax data could not be checked.") }));
    return () => {
      alive = false;
    };
  }, [clientId, date]);

  if (state.error) return <ErrorBanner message={state.error} />;
  if (!state.items) return <SkeletonRows rows={2} />;
  return (
    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200" aria-label="Tax data for this invoice" data-testid="tax-readiness">
      {state.items.map((i) => {
        const [Icon, tone, text] = READINESS_ICON[i.status] || READINESS_ICON.info;
        return (
          <li key={i.key} className="flex flex-wrap items-start gap-2 px-3 py-2 text-sm" data-status={i.status}>
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${tone}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-slate-800">
                {i.label} <span className={`text-xs font-semibold ${tone}`}>— {text}</span>
              </p>
              <p className="text-xs text-slate-600">{i.detail}</p>
              {i.status !== "ok" && i.status !== "info" && <p className="text-[11px] text-slate-400">Source: {i.source}</p>}
            </div>
            {i.status !== "ok" && i.status !== "info" && i.fixPath && (
              <Link to={i.fixPath} className="shrink-0 text-xs font-semibold text-blue-700 hover:underline">
                Complete
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * GST and expected TDS of an invoice — GET / POST /api/v1/gst/invoices/{id}/review.
 * Before approval Finance can (re)run the review; at approval the backend
 * freezes the GST snapshot and refuses an inconsistent one.
 */
export function InvoiceTaxReviewPanel({ invoiceId, onLoaded, clientId, invoiceDate }) {
  const { isFinance } = useInboxRoles();
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const [running, setRunning] = useState(false);
  // The backend's refusal of a review (no SAC, no approved rate, missing exchange rate…), kept visible.
  const [runError, setRunError] = useState(null);

  const load = useCallback(async () => {
    if (!invoiceId) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      setState({ data: await getInvoiceTaxReview(invoiceId), loading: false, error: null });
    } catch (err) {
      setState({ data: null, loading: false, error: getErrorMessage(err, "The invoice's GST review could not be loaded.") });
    }
  }, [invoiceId]);

  useEffect(() => {
    if (isFinance) load();
  }, [isFinance, load]);

  useEffect(() => {
    onLoaded?.(state.data);
  }, [state.data, onLoaded]);

  if (!isFinance || !invoiceId) return null;
  const r = state.data;
  const issues = reviewIssues(r);
  const foreignWithoutRate = Boolean(r?.currencyCode && r.currencyCode !== "INR" && !r.conversion);

  const run = async () => {
    setRunning(true);
    setRunError(null);
    try {
      setState({ data: await runInvoiceTaxReview(invoiceId), loading: false, error: null });
      showStatusToast("GST determination and expected TDS refreshed.", "success");
    } catch (err) {
      setRunError(getErrorMessage(err, "The GST review could not be run."));
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="GST and expected TDS">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Receipt className="h-4 w-4 text-blue-600" /> GST &amp; Expected TDS
          {r?.frozen && (
            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
              <Lock className="h-3 w-3" /> Frozen {r.frozenAt ? formatDisplayDateTime(r.frozenAt) : ""}
            </span>
          )}
        </h3>
        {r && !r.frozen && (
          <Button variant="outline" size="small" onClick={run} loading={running} loadingText="Reviewing…">
            <RefreshCw className="h-3.5 w-3.5" /> {r.gst ? "Re-run GST review" : "Run GST review"}
          </Button>
        )}
      </div>
      {state.loading && !r ? (
        <SkeletonRows rows={3} />
      ) : state.error ? (
        <ErrorBanner message={state.error} onRetry={load} />
      ) : r ? (
        <div className="space-y-3">
          {runError && (
            <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800" data-testid="review-error">
              GST review refused by the backend: {runError}
            </p>
          )}
          {issues.taxMismatch && (
            <div role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800" data-testid="tax-mismatch">
              <p className="font-semibold">The invoice's tax does not match the GST determination; approval will be refused until the tax is recalculated.</p>
              {issues.taxIssues.length > 0 && (
                <ul className="mt-1 list-disc pl-5">
                  {issues.taxIssues.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {issues.prerequisiteIssues.length > 0 && (
            <div role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" data-testid="prerequisite-issues">
              <p className="font-semibold">The tax is correct, but approval is blocked until this is resolved:</p>
              <ul className="mt-1 list-disc pl-5">
                {issues.prerequisiteIssues.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
              {foreignWithoutRate && (
                <Link to={EXCHANGE_RATES_PATH} className="mt-1 inline-block font-semibold text-amber-900 underline">
                  Open Exchange Rate Management
                </Link>
              )}
            </div>
          )}
          {issues.unknownIssues.length > 0 && (
            <div role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800" data-testid="review-issues">
              <ul className="list-disc pl-5">
                {issues.unknownIssues.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
              {!r.frozen && <p className="mt-1">Re-run the GST review to see whether the tax or a prerequisite is the cause.</p>}
            </div>
          )}
          {issues.otherMessages.length > 0 && (
            <ul role="alert" className="list-disc rounded-md border border-amber-200 bg-amber-50 px-6 py-2 text-xs text-amber-800">
              {issues.otherMessages.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
          {!r.gst ? (
            <div className="space-y-2">
              <p className="text-sm text-slate-500">
                No GST determination yet. It needs an approved default company GST registration and an approved tax profile for this customer;
                without them the existing tax calculation applies and the invoice is reported as lacking GST data at return validation.
              </p>
              {(clientId || invoiceDate) && <TaxReadinessChecklist clientId={clientId} date={invoiceDate || r.documentDate} />}
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              <GstBreakdownTable gst={r.gst} currency={r.currencyCode} />
              <ExpectedTdsBox tds={r.expectedTds} currency={r.currencyCode} grandTotal={r.gst.grandTotal} />
              {r.conversion && (
                <div className="lg:col-span-2">
                  <CurrencyConversionBlock conversion={r.conversion} frozen={r.frozen} />
                </div>
              )}
            </div>
          )}
          {r.gst && r.currencyCode && r.currencyCode !== "INR" && (
            <p className="text-xs text-slate-500">The GST breakdown above is in {r.currencyCode}, the invoice currency; GST is reported from the {r.conversion?.targetCurrency || "INR"} values.</p>
          )}
          {r.gst && foreignWithoutRate && issues.prerequisiteIssues.length === 0 && (
            <p role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" data-testid="missing-rate">
              No approved {r.currencyCode} → INR exchange rate is available for the invoice date, so the INR conversion is missing and approval will be
              refused. Configure and approve the rate in{" "}
              <Link to={EXCHANGE_RATES_PATH} className="font-semibold underline">
                Exchange Rate Management
              </Link>
              , then re-run the GST review.
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}

/* ------------------------------ Settlement ------------------------------ */

const EMPTY_TDS = { tdsAmount: "", baseAmount: "", sectionCode: "", customerTan: "", deductionDate: "", certificateNumber: "", supportingDocumentReference: "", remarks: "" };

/**
 * TDS line pre-filled from the backend's expected TDS (ExpectedTdsView) when it applies; the user keeps the actual
 * amount the customer deducted. Nothing is computed here.
 */
/*
 * On a foreign-currency invoice the amount field is the INR deduction, so it is pre-filled from expectedAmountInr —
 * never from expectedAmount (invoice currency). invoiceCurrency is used when the backend did not send currencyCode.
 */
const expectedEntry = (expected, invoiceCurrency) => {
  const amount = isForeignCurrencyTds(expected?.currencyCode || invoiceCurrency, expected?.reportingCurrency) ? expected?.expectedAmountInr : expected?.expectedAmount;
  return amount !== null && amount !== undefined ? String(amount) : "";
};

export const tdsLineFromExpected = (expected, base = {}, invoiceCurrency) =>
  expected?.tdsApplicable
    ? {
        ...EMPTY_TDS,
        ...base,
        tdsAmount: expectedEntry(expected, invoiceCurrency),
        baseAmount: expected.baseAmount != null ? String(expected.baseAmount) : "",
        sectionCode: expected.sectionCode || "",
      }
    : { ...EMPTY_TDS, ...base };

/** The backend's reason TDS cannot be recorded on this invoice (a foreign-currency invoice), when it gave one. */
export const tdsNotRecordableReason = (expected) =>
  expected && !expected.tdsApplicable && expected.rateSource === "FOREIGN_CURRENCY_NOT_CONVERTED" ? expected.explanation || taxLabel(expected.rateSource) : null;

/** Expected vs entered TDS — display only; the backend decides whether a variance needs a remark. */
export function ExpectedTdsHint({ expected, entered, currency }) {
  if (expected?.tdsApplicable && isForeignCurrencyTds(expected.currencyCode || currency, expected.reportingCurrency)) {
    return <ForeignTdsHint expected={expected} entered={entered} currency={expected.currencyCode || currency} />;
  }
  if (!expected?.tdsApplicable || expected.expectedAmount == null) return null;
  const n = Number(String(entered ?? "").trim());
  const diff = String(entered ?? "").trim() && Number.isFinite(n) ? Math.round((n - expected.expectedAmount) * 100) / 100 : null;
  return (
    <p className="text-xs text-slate-600" data-testid="expected-tds-hint">
      Expected TDS (backend): <strong>{money(expected.expectedAmount, currency)}</strong>
      {expected.sectionCode ? ` · ${expected.sectionCode}` : ""}
      {expected.appliedRate != null ? ` @ ${rateText(expected.appliedRate)}` : ""}
      {diff !== null && (
        <span className={diff === 0 ? "text-emerald-700" : "text-amber-700"}>
          {" · difference "}
          {diff > 0 ? "+" : ""}
          {money(diff, currency)}
          {diff !== 0 ? " — the backend asks for a remark above its tolerance" : ""}
        </span>
      )}
    </p>
  );
}

/**
 * Foreign-currency invoice: the INR amount entered against the backend's expected TDS. The invoice-currency
 * equivalent is read-only and backend-derived: the expected TDS's own equivalent when the entry equals it; otherwise
 * AR converts the entry at the frozen rate when it is saved (there is no conversion preview endpoint) — nothing is
 * converted here. The difference is INR − INR, display only; the backend decides whether it needs a remark.
 */
function ForeignTdsHint({ expected, entered, currency }) {
  const rc = tdsReportingCurrency(expected);
  const text = String(entered ?? "").trim();
  const n = Number(text);
  const valid = text !== "" && Number.isFinite(n) && n > 0;
  const diff = valid && expected.expectedAmountInr != null ? (Math.round(n * 100) - Math.round(expected.expectedAmountInr * 100)) / 100 : null;
  const equivalent = !valid ? "—" : diff === 0 ? money(expected.expectedAmount, currency) : "Converted by AR at the frozen rate when saved";
  const item = (label, value, extra = {}) => (
    <div>
      <dt className="text-[10px] uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="font-medium text-slate-800" {...extra}>
        {value}
      </dd>
    </div>
  );
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-md border border-indigo-100 bg-white/70 p-2 text-xs sm:grid-cols-3" data-testid="expected-tds-hint">
      {item(`Expected TDS (${rc})`, money(expected.expectedAmountInr, rc), { "data-testid": "expected-tds-inr" })}
      {item(`TDS equivalent (${currency}) — read-only`, equivalent, { "data-testid": "tds-equivalent" })}
      {item(
        "Difference from expected",
        diff === null ? "—" : (
          <span className={diff === 0 ? "text-emerald-700" : "text-amber-700"}>
            {diff > 0 ? "+" : ""}
            {money(diff, rc)}
            {diff !== 0 ? " — the backend asks for a remark above its tolerance" : ""}
          </span>
        )
      )}
      {item("Frozen exchange rate", frozenRateText(expected, currency), { "data-testid": "frozen-rate" })}
      {item("Rate effective date", expected.exchangeRateEffectiveDate ? formatDisplayDate(expected.exchangeRateEffectiveDate) : "—")}
      {item(`Expected net bank payment (${currency})`, money(expected.expectedNetBankPayment ?? expected.netReceivableIfDeducted, currency))}
    </dl>
  );
}

/** TDS fields of a settlement line (TdsLine). Section, TAN and base default on the backend from the approved profile. */
export function TdsLineFields({ value, onChange, errors = {}, idPrefix = "tds", compact = false, foreignCurrency = null, reportingCurrency = "INR" }) {
  const set = (k) => (e) => onChange({ ...value, [k]: k === "sectionCode" || k === "customerTan" ? e.target.value.toUpperCase() : e.target.value });
  const field = (k, label, props = {}) => (
    <label className="block text-xs font-semibold text-slate-600" htmlFor={`${idPrefix}-${k}`}>
      {label}
      <input id={`${idPrefix}-${k}`} className={`${inputClass(errors[k])} ${compact ? "!py-1.5" : ""}`} value={value[k] ?? ""} onChange={set(k)} {...props} />
      <FieldError message={errors[k]} />
    </label>
  );
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {field("tdsAmount", foreignCurrency ? `Actual TDS deducted (${reportingCurrency || "INR"}) *` : "TDS deducted *", { inputMode: "decimal" })}
      {field("deductionDate", "Deduction date", { type: "date", max: todayIso() })}
      {field("baseAmount", foreignCurrency ? `TDS base (${foreignCurrency})` : "TDS base", { inputMode: "decimal", placeholder: "Backend default" })}
      {field("sectionCode", "TDS section", { maxLength: 20, placeholder: "From tax profile" })}
      {field("customerTan", "Customer TAN", { maxLength: 10, placeholder: "From tax profile" })}
      {field("certificateNumber", "Certificate number (Form 131 / 16A)", { maxLength: 50 })}
      {field("supportingDocumentReference", "Evidence reference", { maxLength: 500, placeholder: "Remittance advice, email reference…" })}
      <label className="block text-xs font-semibold text-slate-600 sm:col-span-3" htmlFor={`${idPrefix}-remarks`}>
        Remarks
        <input id={`${idPrefix}-remarks`} className={inputClass(errors.remarks)} maxLength={1000} value={value.remarks ?? ""} onChange={set("remarks")} placeholder="Required by the backend when the rate differs from the expected rate" />
      </label>
    </div>
  );
}

/** Field checks before sending (the backend validates again, under locks). */
export const checkTdsLine = (t) => {
  const errors = {};
  const n = Number(String(t.tdsAmount ?? "").trim());
  if (!String(t.tdsAmount ?? "").trim()) errors.tdsAmount = "Enter the TDS the customer deducted.";
  else if (!Number.isFinite(n) || n <= 0 || !/^\d+(\.\d{1,2})?$/.test(String(t.tdsAmount).trim())) errors.tdsAmount = "Enter an amount greater than zero, with at most 2 decimals.";
  if (t.baseAmount && !/^\d+(\.\d{1,2})?$/.test(String(t.baseAmount).trim())) errors.baseAmount = "Enter an amount with at most 2 decimals.";
  if (t.deductionDate && t.deductionDate > todayIso()) errors.deductionDate = "The deduction date cannot be in the future.";
  const tan = formatProblem("tan", t.customerTan);
  if (tan) errors.customerTan = tan;
  return errors;
};

function RecordTdsDialog({ open, settlement, onClose, onDone }) {
  const [tds, setTds] = useState(EMPTY_TDS);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const keyRef = useRef(null);

  useEffect(() => {
    if (open) {
      setTds(tdsLineFromExpected(settlement?.expectedTds, { deductionDate: todayIso() }, settlement?.currencyCode));
      setErrors({});
      setError(null);
      keyRef.current = newIdempotencyKey();
    }
    // Reset only when the dialog opens: a settlement refresh must not overwrite what the user is typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const foreign = isForeignCurrencyTds(settlement?.currencyCode, settlement?.expectedTds?.reportingCurrency);
  const submit = async () => {
    const e = checkTdsLine(tds);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setError(null);
    try {
      // Same key on a retry: the backend applies the deduction once.
      const saved = await recordTdsDeduction({
        invoiceId: settlement.invoiceId,
        paymentId: null,
        tds: foreign ? { ...tds, foreignCurrency: true } : tds,
        idempotencyKey: keyRef.current,
      });
      const converted = foreign && saved ? ` ${tdsAmountText(saved)} at the frozen rate.` : "";
      showStatusToast(
        (saved?.status === "PENDING_ACCEPTANCE"
          ? "TDS claim recorded. It awaits Finance acceptance and does not settle the invoice until accepted."
          : "TDS recorded. Tax evidence (certificate / tax credit) is pending.") + converted,
        "success"
      );
      onDone();
    } catch (err) {
      setError(getErrorMessage(err, "The TDS could not be recorded."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      title={`Record customer TDS — ${settlement?.invoiceNumber || ""}`}
      onClose={onClose}
      busy={busy}
      size="lg"
      footer={
        <>
          <Button variant="outline" size="small" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" size="small" onClick={submit} loading={busy} loadingText="Recording…">
            Record TDS
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-600">
        TDS the customer deducted without a bank receipt in this transaction (TDS-only settlement). To record TDS with a bank payment, allocate the
        payment in Payment Tracking. Outstanding now: <strong>{money(settlement?.outstanding, settlement?.currencyCode)}</strong>.
      </p>
      {tdsNotRecordableReason(settlement?.expectedTds) && (
        <p role="alert" className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" data-testid="tds-not-recordable">
          {tdsNotRecordableReason(settlement.expectedTds)}
        </p>
      )}
      <TdsLineFields
        value={tds}
        onChange={setTds}
        errors={errors}
        idPrefix="tds-only"
        foreignCurrency={foreign ? settlement?.currencyCode : null}
        reportingCurrency={tdsReportingCurrency(settlement?.expectedTds)}
      />
      <div className="mt-2">
        <ExpectedTdsHint expected={settlement?.expectedTds} entered={tds.tdsAmount} currency={settlement?.currencyCode} />
      </div>
      {error && (
        <div className="mt-3">
          <ErrorBanner message={error} />
        </div>
      )}
    </Dialog>
  );
}

/** Row actions on a TDS deduction, by role and status (the backend authorises every call). */
export function DeductionActions({ deduction: d, roles, onAccept, onReject, onReverse, onUploaded, compact = true }) {
  const a = tdsClaimActions(d, roles);
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-1">
      {a.canDecide && (
        <>
          <Button variant="outline" size="small" onClick={onAccept} aria-label={`Accept TDS claim ${d.invoiceNumber || ""}`.trim()}>
            <CheckCircle2 className="h-3.5 w-3.5" />
            {!compact && " Accept"}
          </Button>
          <Button variant="outline" size="small" onClick={onReject} aria-label={`Reject TDS claim ${d.invoiceNumber || ""}`.trim()}>
            <XCircle className="h-3.5 w-3.5" />
            {!compact && " Reject"}
          </Button>
        </>
      )}
      {a.ownClaim && <span className="text-[10px] text-slate-500">Recorded by you — another Finance Manager decides</span>}
      {a.canUploadEvidence && (
        <UploadButton
          label={compact ? "Evidence" : "Upload evidence"}
          accept=".pdf,.png,.jpg,.jpeg"
          onUpload={async (file) => {
            try {
              await uploadTdsDocument(d.tdsDeductionId, file);
              showStatusToast(d.status === "PENDING_ACCEPTANCE" ? "Evidence uploaded. The claim is now under Finance review." : "Evidence uploaded.", "success");
              onUploaded?.();
            } catch (err) {
              showStatusToast(getErrorMessage(err, "The document could not be uploaded."), "error");
            }
          }}
        />
      )}
      {onReverse && (a.canReverse || a.canWithdraw) && (
        <Button variant="ghost" size="small" onClick={onReverse} aria-label={`${a.canWithdraw ? "Withdraw TDS claim" : "Reverse TDS"} ${d.sectionCode || ""}`.trim()}>
          <Undo2 className="h-3.5 w-3.5" />
        </Button>
      )}
    </span>
  );
}

/** Accept (note optional) / reject (reason required) a TDS claim — confirmed, then sent; nothing is simulated locally. */
export function TdsDecisionDialogs({ deciding, onClose, onDone }) {
  const d = deciding?.deduction;
  const label = d ? `${tdsAmountText(d)} on ${d.invoiceNumber || "the invoice"}` : "";
  return (
    <>
      <ReasonDialog
        open={deciding?.kind === "accept"}
        title="Accept TDS claim"
        message={`Accept the customer's TDS claim of ${label}? It then settles the invoice and is tracked until the tax credit is confirmed.`}
        fieldLabel="Acceptance note"
        required={false}
        variant="primary"
        confirmText="Accept claim"
        onClose={onClose}
        onConfirm={async (note) => {
          try {
            await acceptTdsClaim(d.tdsDeductionId, note);
          } catch (err) {
            throw new Error(getErrorMessage(err, "The TDS claim could not be accepted."));
          }
          showStatusToast("TDS claim accepted.", "success");
          onDone();
        }}
      />
      <ReasonDialog
        open={deciding?.kind === "reject"}
        title="Reject TDS claim"
        message={`Reject the customer's TDS claim of ${label}? The amount stays owed and payment reminders include it again.`}
        confirmText="Reject claim"
        onClose={onClose}
        onConfirm={async (reason) => {
          try {
            await rejectTdsClaim(d.tdsDeductionId, reason);
          } catch (err) {
            throw new Error(getErrorMessage(err, "The TDS claim could not be rejected."));
          }
          showStatusToast("TDS claim rejected.", "success");
          onDone();
        }}
      />
    </>
  );
}

/**
 * Settlement of one invoice — GET /api/v1/tds/invoices/{id}/settlement:
 * invoice total, bank received, TDS settled, other adjustments, total settled
 * and outstanding, all from the backend. TDS-only recording and reversal.
 */
export function InvoiceSettlementPanel({ invoiceId, reloadKey = 0, onChanged }) {
  const roles = useInboxRoles();
  const { isFinance } = roles;
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const [recording, setRecording] = useState(false);
  const [reversing, setReversing] = useState(null);
  const [deciding, setDeciding] = useState(null); // { kind: "accept" | "reject", deduction }

  const load = useCallback(async () => {
    if (!invoiceId) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      setState({ data: await getInvoiceSettlement(invoiceId), loading: false, error: null });
    } catch (err) {
      setState({ data: null, loading: false, error: getErrorMessage(err, "The invoice settlement could not be loaded.") });
    }
  }, [invoiceId]);

  useEffect(() => {
    if (isFinance) load();
  }, [isFinance, load, reloadKey]);

  if (!isFinance || !invoiceId) return null;
  const s = state.data;
  const c = s?.currencyCode;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Invoice settlement">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Scale className="h-4 w-4 text-blue-600" /> Settlement (Bank + TDS)
          {s?.settlementStatus && <TaxPill value={s.settlementStatus} />}
        </h3>
        <div className="flex flex-wrap gap-2">
          {s && s.outstanding > 0 && (
            <Button variant="outline" size="small" onClick={() => setRecording(true)}>
              <Plus className="h-3.5 w-3.5" /> Record TDS
            </Button>
          )}
          <Button variant="outline" size="small" onClick={load} disabled={state.loading} aria-label="Refresh settlement">
            <RefreshCw className={`h-3.5 w-3.5 ${state.loading ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>
      {state.loading && !s ? (
        <SkeletonRows rows={3} />
      ) : state.error ? (
        <ErrorBanner message={state.error} onRetry={load} />
      ) : s ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <dl data-testid="settlement-summary">
              <Row label="Invoice total" value={money(s.invoiceTotal, c)} />
              <Row label="Bank / cash received" value={money(s.bankReceived, c)} />
              <Row label="Accepted TDS (settles the invoice)" value={money(s.tdsSettled, c)} />
              {s.tdsPendingVerification != null && <Row label="— awaiting tax-credit confirmation" value={money(s.tdsPendingVerification, c)} muted />}
              {s.tdsReconciled != null && <Row label="— reconciled" value={money(s.tdsReconciled, c)} muted />}
              {s.tdsPendingAcceptance != null && s.tdsPendingAcceptance > 0 && (
                <Row label="TDS claimed, awaiting Finance acceptance (still owed)" value={<span className="text-amber-700">{money(s.tdsPendingAcceptance, c)}</span>} />
              )}
              <Row label="Other approved adjustments" value={money(s.otherAdjustments, c)} />
              <Row label="Total settled" value={money(s.totalSettled, c)} strong />
              <Row label="Outstanding" value={money(s.outstanding, c)} strong />
            </dl>
            <p className="mt-2 text-[11px] text-slate-500">
              Calculated by the backend: total settled = bank + accepted TDS + approved credit notes and write-offs; outstanding = invoice total + approved debit notes − total
              settled. A TDS claim awaiting Finance acceptance stays in the outstanding amount.
            </p>
          </div>
          <ExpectedTdsBox tds={s.expectedTds} currency={c} grandTotal={s.invoiceTotal} />
          <div className="lg:col-span-2">
            <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">Customer TDS deductions</h4>
            {s.tdsDeductions.length === 0 ? (
              <p className="text-sm text-slate-500">No TDS has been recorded for this invoice.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-xs" aria-label="TDS deductions">
                  <thead className="bg-slate-50 text-left text-[10px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-1.5">Section</th>
                      <th className="px-3 py-1.5 text-right">Base</th>
                      <th className="px-3 py-1.5 text-right">Rate</th>
                      <th className="px-3 py-1.5 text-right">Deducted</th>
                      <th className="px-3 py-1.5">Date</th>
                      <th className="px-3 py-1.5">Status</th>
                      <th className="px-3 py-1.5">Verification</th>
                      <th className="px-3 py-1.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {s.tdsDeductions.map((d) => (
                      <tr key={d.tdsDeductionId}>
                        <td className="px-3 py-1.5 font-mono">{d.sectionCode}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{money(d.baseAmount, c)}</td>
                        <td className="px-3 py-1.5 text-right">{rateText(d.tdsRate)}</td>
                        <td className="px-3 py-1.5 text-right font-semibold tabular-nums"><TdsDualAmount deduction={d} /></td>
                        <td className="px-3 py-1.5">{formatDisplayDate(d.deductionDate)}</td>
                        <td className="px-3 py-1.5"><TaxPill value={d.status} /></td>
                        <td className="px-3 py-1.5">
                          <span className="flex flex-col gap-0.5">
                            <TaxPill value={d.verificationStage || d.reconciliationStatus} />
                            {d.status === "PENDING_ACCEPTANCE" && !hasTdsEvidence(d) && <span className="text-[10px] text-amber-700">No evidence — not under review</span>}
                            {d.evidencePending && d.status === "ACTIVE" && <span className="text-[10px] text-amber-700">Tax credit not verified</span>}
                            {d.status === "REJECTED" && d.rejectionReason && <span className="text-[10px] text-rose-700">{d.rejectionReason}</span>}
                          </span>
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          <DeductionActions
                            deduction={d}
                            roles={roles}
                            onAccept={() => setDeciding({ kind: "accept", deduction: d })}
                            onReject={() => setDeciding({ kind: "reject", deduction: d })}
                            onReverse={() => setReversing(d)}
                            onUploaded={() => {
                              load();
                              onChanged?.();
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Link to={TAX_PATHS.tdsReceivable} className="mt-2 inline-block text-xs font-semibold text-blue-700 hover:underline">
              Open TDS receivable
            </Link>
          </div>
        </div>
      ) : null}

      <RecordTdsDialog
        open={recording}
        settlement={s}
        onClose={() => setRecording(false)}
        onDone={() => {
          setRecording(false);
          load();
          onChanged?.();
        }}
      />
      <TdsDecisionDialogs
        deciding={deciding}
        onClose={() => setDeciding(null)}
        onDone={() => {
          setDeciding(null);
          load();
          onChanged?.();
        }}
      />
      <ReasonDialog
        open={Boolean(reversing)}
        title={reversing?.status === "PENDING_ACCEPTANCE" ? "Withdraw TDS claim" : "Reverse TDS deduction"}
        message={
          reversing?.status === "PENDING_ACCEPTANCE"
            ? "The claim is withdrawn (kept in history as rejected); it never settled the invoice."
            : "The deduction is reversed (kept in history) and the amount becomes outstanding again."
        }
        confirmText={reversing?.status === "PENDING_ACCEPTANCE" ? "Withdraw claim" : "Reverse TDS"}
        onClose={() => setReversing(null)}
        onConfirm={async (reason) => {
          try {
            await reverseTdsDeduction(reversing.tdsDeductionId, reason);
          } catch (err) {
            throw new Error(getErrorMessage(err, "The TDS could not be reversed."));
          }
          showStatusToast(reversing?.status === "PENDING_ACCEPTANCE" ? "TDS claim withdrawn." : "TDS reversed.", "success");
          setReversing(null);
          load();
          onChanged?.();
        }}
      />
    </section>
  );
}
