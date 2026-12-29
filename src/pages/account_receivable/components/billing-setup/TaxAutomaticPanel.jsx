import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Info, Landmark, RefreshCw } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { StatusPill } from "../inbox/InboxUI";
import { previewTax } from "../../services/taxComplianceService";
import { getBillingRecurringSchedule, getBillingRecurringScheduleByBillingConfigurationId } from "../../services/billingConfigurationService";
import { todayIso } from "../../services/receivablesReportingService";
import { formatCurrency, formatDisplayDate } from "../../utils/format";
import { gstStateName, OUTSIDE_INDIA_STATE_CODE } from "../../utils/gstStates";
import { buildTaxPreviewRequest, recurringScheduleSource } from "./taxPreview";

/**
 * "Tax (automatic)": how the selected customer will be taxed, as the backend determines it from the company GST
 * registration and the customer tax profile (POST /api/v1/gst/preview, nothing saved). Read-only and informational:
 * the GST split is never chosen here, and nothing in this panel blocks saving.
 */

export const TAX_PREVIEW_DEBOUNCE_MS = 400;
const AR = "/account-receivable";

/** Statuses reported to the parent; "missing" and "rejected" mean the tax setup is incomplete. */
export const TAX_PREVIEW_INCOMPLETE = ["missing", "rejected"];

const rate = (v) => (v === null || v === undefined || v === "" ? "—" : Number(v).toLocaleString("en-IN", { maximumFractionDigits: 4 }));

const TREATMENT_BADGE = {
  INTRA_STATE: ["Intra-state", "neutral"],
  INTER_STATE: ["Inter-state", "neutral"],
  EXPORT_UNDER_LUT: ["Export under LUT", "success"],
  EXPORT_WITH_IGST: ["Export with IGST", "warning"],
  SEZ_UNDER_LUT: ["SEZ under LUT", "success"],
  SEZ_WITH_IGST: ["SEZ with IGST", "warning"],
  NON_TAXABLE: ["Non-taxable", "success"],
};

/** Headline and rates line for the backend's treatment. */
export function describeTreatment(g) {
  const from = gstStateName(g.supplierStateCode) || "—";
  const to = gstStateName(g.customerStateCode || g.placeOfSupplyStateCode) || "—";
  const lut = g.lutReferenceNumber ? ` · LUT ${g.lutReferenceNumber}` : "";
  switch (g.treatment) {
    case "INTRA_STATE":
      return { headline: `${from} → ${to} · Same state`, rates: `CGST ${rate(g.cgstRate)}% + SGST ${rate(g.sgstRate)}%` };
    case "INTER_STATE":
      return { headline: `${from} → ${to} · Different state`, rates: `IGST ${rate(g.igstRate)}%` };
    case "EXPORT_UNDER_LUT":
      return { headline: "Export outside India under LUT", rates: `0% GST${lut}` };
    case "EXPORT_WITH_IGST":
      return { headline: "Export outside India · no valid LUT", rates: `IGST ${rate(g.igstRate)}% (refundable)` };
    case "SEZ_UNDER_LUT":
      return { headline: "Supply to SEZ under LUT", rates: `0% GST${lut}` };
    case "SEZ_WITH_IGST":
      return { headline: "Supply to SEZ", rates: `IGST ${rate(g.igstRate)}%` };
    case "NON_TAXABLE":
      return { headline: "GST not applicable for this customer", rates: "0%" };
    default:
      return { headline: g.treatment || "—", rates: g.gstRate !== null && g.gstRate !== undefined ? `GST ${rate(g.gstRate)}%` : "—" };
  }
}

const placeOfSupplyLabel = (g) =>
  String(g.placeOfSupplyStateCode || "") === OUTSIDE_INDIA_STATE_CODE ? "Outside India" : g.placeOfSupply || gstStateName(g.placeOfSupplyStateCode);

const isCancelled = (err) => err?.name === "CanceledError" || err?.name === "AbortError" || err?.code === "ERR_CANCELED";

const IDLE = { status: "idle", data: null, message: null, loading: false };

/**
 * Calls the preview for `request` (debounced, the previous call cancelled). `request` null = no customer yet;
 * undefined = inputs still loading. A response for an older request never replaces a newer one.
 */
export function useTaxPreview(request) {
  const [state, setState] = useState(IDLE);
  const [retryToken, setRetryToken] = useState(0);
  const seq = useRef(0);
  const key = request === undefined ? "pending" : request === null ? "none" : JSON.stringify(request);

  useEffect(() => {
    const id = ++seq.current;
    if (key === "none") {
      setState(IDLE);
      return undefined;
    }
    // The last result stays on screen (dimmed) while the next one loads.
    setState((s) => ({ ...s, loading: true }));
    if (key === "pending") return undefined;
    const body = JSON.parse(key);
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await previewTax(body, { signal: controller.signal });
        if (id !== seq.current) return;
        setState({ status: data.gst ? "ready" : "missing", data, message: null, loading: false });
      } catch (err) {
        if (id !== seq.current || controller.signal.aborted || isCancelled(err)) return;
        const status = err?.response?.status;
        const backendMessage = err?.envelope?.message || err?.response?.data?.message;
        if (status === 403) setState({ status: "forbidden", data: null, message: null, loading: false });
        else if (status === 400 || (err?.envelope && !status)) setState({ status: "rejected", data: null, message: backendMessage || "The tax preview was refused.", loading: false });
        else setState({ status: "unavailable", data: null, message: null, loading: false });
      }
    }, TAX_PREVIEW_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, retryToken]);

  return { ...state, retry: () => setRetryToken((t) => t + 1) };
}

/** The backend's recurring schedule, when the configuration is a saved Recurring one; undefined while loading. */
function useRecurringSchedule(wizardData) {
  const source = recurringScheduleSource(wizardData);
  const sourceKey = source ? `${source.recurringConfigurationId || ""}|${source.billingConfigurationId || ""}` : null;
  const [loaded, setLoaded] = useState({ key: null, periods: null });

  useEffect(() => {
    if (!sourceKey) return undefined;
    let alive = true;
    const [recurringConfigurationId, billingConfigurationId] = sourceKey.split("|");
    (recurringConfigurationId ? getBillingRecurringSchedule(recurringConfigurationId) : getBillingRecurringScheduleByBillingConfigurationId(billingConfigurationId))
      .then((periods) => alive && setLoaded({ key: sourceKey, periods }))
      // Without the schedule the panel still shows the rates.
      .catch(() => alive && setLoaded({ key: sourceKey, periods: [] }));
    return () => {
      alive = false;
    };
  }, [sourceKey]);

  if (!sourceKey) return null;
  return loaded.key === sourceKey ? loaded.periods : undefined;
}

export default function TaxAutomaticPanel({ wizardData, onStatusChange }) {
  const schedule = useRecurringSchedule(wizardData);
  const built = buildTaxPreviewRequest(wizardData, { recurringSchedule: schedule });
  // Wait for the recurring schedule before the first call (it supplies the amount).
  const request = built && schedule === undefined ? undefined : built;
  const preview = useTaxPreview(request);
  const ratesOnly = Boolean(built?.ratesOnly);
  const currency = built?.currencyCode || "INR";

  const reported = useRef(null);
  useEffect(() => {
    if (reported.current === preview.status) return;
    reported.current = preview.status;
    onStatusChange?.(preview.status);
  }, [preview.status, onStatusChange]);

  let body;
  if (!built) {
    body = <p className="text-sm text-slate-500">Select a customer to see how this configuration will be taxed.</p>;
  } else if (preview.status === "idle" || (preview.loading && !preview.data && preview.status !== "rejected" && preview.status !== "missing")) {
    body = <Skeleton />;
  } else if (preview.status === "ready") {
    body = <Result preview={preview.data} ratesOnly={ratesOnly} currency={currency} />;
  } else if (preview.status === "missing") {
    const date = formatDisplayDate(preview.data?.documentDate || built.documentDate || todayIso());
    body = (
      <div role="alert" data-testid="tax-setup-missing" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <p>
          Tax can&apos;t be determined yet: the customer has no approved tax profile, or the company has no approved default GST registration, for {date}.
          Set it up in Tax &gt;{" "}
          <Link className="font-semibold underline" to={`${AR}/tax/customer-profiles`}>
            Customer Tax Profiles
          </Link>{" "}
          /{" "}
          <Link className="font-semibold underline" to={`${AR}/tax/gst-configuration`}>
            GST Configuration
          </Link>
          .
        </p>
      </div>
    );
  } else if (preview.status === "rejected") {
    body = (
      <p role="alert" data-testid="tax-preview-rejected" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        {preview.message}
      </p>
    );
  } else if (preview.status === "forbidden") {
    body = (
      <p role="alert" className="text-sm text-slate-600">
        You don&apos;t have permission to view the tax preview.
      </p>
    );
  } else {
    body = (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
        <span className="font-semibold">Tax preview unavailable</span>
        <Button variant="outline" size="small" onClick={preview.retry}>
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </Button>
      </div>
    );
  }

  const refreshing = preview.loading && preview.status !== "idle" && Boolean(built);
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="tax-automatic-panel" aria-busy={preview.loading || undefined}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <Landmark className="mt-0.5 h-4 w-4 text-indigo-600" />
          <div>
            <h4 className="text-sm font-semibold text-slate-900">
              Tax (automatic)
              {built && ratesOnly && (
                <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500" data-testid="tax-rates-only">
                  rates only
                </span>
              )}
            </h4>
            <p className="text-xs text-slate-500">Calculated from the company GST registration and the customer tax profile</p>
          </div>
        </div>
      </div>
      <div className={refreshing ? "opacity-50 transition-opacity" : "transition-opacity"}>{body}</div>
    </section>
  );
}

function Skeleton() {
  return (
    <div className="animate-pulse space-y-2" data-testid="tax-preview-skeleton" aria-label="Loading tax preview">
      <div className="h-4 w-2/3 rounded bg-slate-200" />
      <div className="h-3 w-1/3 rounded bg-slate-200" />
      <div className="h-16 rounded bg-slate-100" />
    </div>
  );
}

function Result({ preview, ratesOnly, currency }) {
  const g = preview.gst;
  const { headline, rates } = describeTreatment(g);
  const [badgeText, tone] = TREATMENT_BADGE[g.treatment] || [g.treatment, "neutral"];
  const c = preview.conversion;
  const showInr = Boolean(c && c.baseCurrency && c.targetCurrency && c.baseCurrency !== c.targetCurrency);
  const pos = placeOfSupplyLabel(g);

  return (
    <div className="space-y-3" data-testid="tax-preview-result">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold text-slate-900" data-testid="tax-headline">
          {headline}
        </p>
        <span title={g.treatment}>
          <StatusPill value={g.treatment} text={badgeText} tone={tone} />
        </span>
      </div>
      <p className="text-sm text-slate-800" data-testid="tax-rates">
        {rates}
      </p>
      {(g.treatment === "EXPORT_WITH_IGST" || g.treatment === "SEZ_WITH_IGST") && (
        <p className="text-xs text-amber-700">Upload/renew the LUT to export without IGST.</p>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
        {pos && <span>Place of supply {pos}</span>}
        {g.sacCode && <span>SAC {g.sacCode}</span>}
        <span>Our GSTIN {g.supplierGstin || "—"}</span>
        <span>Customer GSTIN {g.customerGstin ?? "Unregistered"}</span>
      </div>

      {!ratesOnly && <AmountTable g={g} c={showInr ? c : null} currency={currency} />}
      {!ratesOnly && showInr && (
        <p className="text-[11px] text-slate-500">
          Rate {c.exchangeRate} as of {formatDisplayDate(c.rateEffectiveDate)}
        </p>
      )}
      {ratesOnly && <p className="text-[11px] text-slate-500">Amounts are shown once the billing amount is known.</p>}

      {(g.notes || []).map((n) => (
        <p key={n} className="flex items-start gap-1.5 text-xs text-slate-500">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {n}
        </p>
      ))}
    </div>
  );
}

const isZero = (v) => v === null || v === undefined || Number(v) === 0;

function AmountTable({ g, c, currency }) {
  const rows = [
    ["Taxable", g.taxableAmount, c?.taxableAmountInr],
    ["CGST", g.cgstAmount, c?.cgstAmountInr, true],
    ["SGST", g.sgstAmount, c?.sgstAmountInr, true],
    ["IGST", g.igstAmount, c?.igstAmountInr, true],
    ["Cess", g.cessAmount, c?.cessAmountInr, true],
    ["Total GST", g.totalGst, c?.totalGstInr],
    ["Grand total", g.grandTotal, c?.grandTotalInr],
  ].filter(([, amount, , hideZero]) => !(hideZero && isZero(amount)));
  const money = (v, cur) => (v === null || v === undefined ? "—" : formatCurrency(v, cur));
  return (
    <table className="w-full max-w-md text-xs" data-testid="tax-amounts">
      <thead>
        <tr className="text-left text-slate-500">
          <th className="py-1 font-medium" />
          <th className="py-1 text-right font-medium">{currency}</th>
          {c && <th className="py-1 text-right font-medium">INR equivalent</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, amount, inr]) => (
          <tr key={label} className={label === "Grand total" ? "border-t border-slate-200 font-semibold text-slate-900" : "text-slate-700"}>
            <th scope="row" className="py-1 text-left font-normal">
              {label}
            </th>
            <td className="py-1 text-right tabular-nums">{money(amount, currency)}</td>
            {c && <td className="py-1 text-right tabular-nums">{money(inr, c.targetCurrency || "INR")}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
