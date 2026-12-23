import { useEffect, useState } from "react";
import { Hash, ShieldCheck } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { getErrorMessage } from "../../services/incomingEmailService";
import { listSacCodes, usableSacCodes, previewTax, taxLabel } from "../../services/taxComplianceService";
import { todayIso } from "../../services/receivablesReportingService";

const rate = (v) => (v === null || v === undefined ? "—" : `${Number(v).toLocaleString("en-IN", { maximumFractionDigits: 4 })}%`);

/**
 * Project-level SAC on the billing configuration (sacCode, optional). The
 * backend decides the SAC an invoice uses — approved project SAC, then the
 * customer's default, then the company registration's default — and the GST
 * treatment, place of supply and LUT. "Check GST determination" asks the
 * backend (POST /api/v1/gst/preview, nothing saved) and shows its answer.
 */
export default function ProjectSacPanel({ sacCode, clientId, currencyCode, onChange }) {
  const [codes, setCodes] = useState({ list: [], loading: true, error: null });
  const [preview, setPreview] = useState({ data: null, loading: false, error: null });

  useEffect(() => {
    let alive = true;
    listSacCodes()
      .then((list) => alive && setCodes({ list: usableSacCodes(list), loading: false, error: null }))
      .catch((err) => alive && setCodes({ list: [], loading: false, error: getErrorMessage(err, "SAC codes could not be loaded.") }));
    return () => {
      alive = false;
    };
  }, []);

  // A different SAC or customer makes an earlier determination stale.
  useEffect(() => setPreview({ data: null, loading: false, error: null }), [sacCode, clientId, currencyCode]);

  const check = async () => {
    setPreview({ data: null, loading: true, error: null });
    try {
      const data = await previewTax({ clientId, taxableAmount: 0, documentDate: todayIso(), sacCode: sacCode || null, currencyCode: currencyCode || null });
      setPreview({ data, loading: false, error: null });
    } catch (err) {
      setPreview({ data: null, loading: false, error: getErrorMessage(err, "GST determination is not available for this customer.") });
    }
  };

  const known = codes.list.some((c) => c.sacCode === sacCode);
  const g = preview.data?.gst;
  const t = preview.data?.expectedTds;

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" data-testid="project-sac-panel">
      <div className="flex items-center gap-2">
        <Hash className="h-4 w-4 text-indigo-600" />
        <span className="text-sm font-semibold text-slate-900">GST — project SAC</span>
        <span className="text-xs text-slate-500">(optional)</span>
      </div>
      <label className="block text-xs font-semibold text-slate-600">
        Project SAC code
        <select
          value={sacCode || ""}
          onChange={(e) => onChange(e.target.value)}
          disabled={codes.loading}
          aria-label="Project SAC code"
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        >
          <option value="">{codes.loading ? "Loading SAC codes…" : "Use the customer / company default"}</option>
          {codes.list.map((c) => (
            <option key={c.sacCode} value={c.sacCode}>
              {c.sacCode} — {c.description}
            </option>
          ))}
          {sacCode && !known && !codes.loading && <option value={sacCode}>{sacCode} (not an approved, active SAC)</option>}
        </select>
      </label>
      <p className="text-[11px] text-slate-500">
        Invoices use the approved project SAC first, then the customer&apos;s default SAC, then the company registration&apos;s default — decided by the backend.
      </p>
      {codes.error && <p className="text-xs text-amber-700">{codes.error} The SAC can still be set later by a Finance user.</p>}
      {sacCode && !known && !codes.loading && !codes.error && (
        <p role="alert" className="text-xs text-rose-600">SAC {sacCode} is not an approved, active SAC code; saving will be refused by the backend.</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="small" onClick={check} disabled={!clientId} loading={preview.loading} loadingText="Checking…">
          <ShieldCheck className="h-3.5 w-3.5" /> Check GST determination
        </Button>
        {!clientId && <span className="text-xs text-slate-500">Select the customer first.</span>}
      </div>
      {preview.error && (
        <p role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {preview.error}
        </p>
      )}
      {g && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-3" data-testid="gst-determination">
          <Item label="SAC used" value={g.sacCode} />
          <Item label="GST treatment" value={taxLabel(g.treatment)} />
          <Item label="Supply category" value={taxLabel(g.supplyCategory)} />
          <Item label="Place of supply" value={g.placeOfSupply || g.placeOfSupplyStateCode} />
          <Item label="Supplier GSTIN" value={g.supplierGstin} />
          <Item label="Customer GSTIN" value={g.customerGstin || "Unregistered / overseas"} />
          <Item label="GST rate" value={rate(g.gstRate)} />
          <Item label="CGST / SGST / IGST" value={`${rate(g.cgstRate)} / ${rate(g.sgstRate)} / ${rate(g.igstRate)}`} />
          <Item label="Cess" value={rate(g.cessRate)} />
          <Item label="LUT" value={g.lutReferenceNumber || (String(g.treatment || "").endsWith("UNDER_LUT") ? "Required" : "Not applicable")} />
          <Item label="Expected TDS" value={t?.tdsApplicable ? `${t.sectionCode || "—"} · ${rate(t.appliedRate)} (informational)` : taxLabel(t?.rateSource) !== "—" ? taxLabel(t.rateSource) : "Not applicable"} />
          {preview.data?.conversion && preview.data.conversion.baseCurrency !== preview.data.conversion.targetCurrency && (
            <Item
              label={`Today's ${preview.data.conversion.baseCurrency} → ${preview.data.conversion.targetCurrency} rate`}
              value={`${preview.data.conversion.exchangeRate} (${preview.data.conversion.rateEffectiveDate || "—"}, ${taxLabel(preview.data.conversion.lookupPolicy)})`}
            />
          )}
          {g.notes?.length > 0 && (
            <div className="col-span-full">
              <dt className="font-semibold text-slate-500">Notes</dt>
              <dd>
                <ul className="list-disc pl-4 text-slate-700">
                  {g.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </dd>
            </div>
          )}
        </dl>
      )}
    </div>
  );
}

function Item({ label, value }) {
  return (
    <div className="min-w-0">
      <dt className="font-semibold text-slate-500">{label}</dt>
      <dd className="truncate text-slate-800">{value || "—"}</dd>
    </div>
  );
}
