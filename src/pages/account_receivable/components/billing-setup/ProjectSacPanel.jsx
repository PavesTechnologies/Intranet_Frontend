import { useEffect, useState } from "react";
import { Hash } from "lucide-react";

import { getErrorMessage } from "../../services/incomingEmailService";
import { listSacCodes, usableSacCodes } from "../../services/taxComplianceService";

/**
 * Project-level SAC on the billing configuration (sacCode, optional). The
 * backend decides the SAC an invoice uses — approved project SAC, then the
 * customer's default, then the company registration's default — and the GST
 * treatment, place of supply and LUT. The resulting treatment is shown by the
 * "Tax (automatic)" panel (TaxAutomaticPanel), which refreshes on its own.
 */
export default function ProjectSacPanel({ sacCode, onChange }) {
  const [codes, setCodes] = useState({ list: [], loading: true, error: null });

  useEffect(() => {
    let alive = true;
    listSacCodes()
      .then((list) => alive && setCodes({ list: usableSacCodes(list), loading: false, error: null }))
      .catch((err) => alive && setCodes({ list: [], loading: false, error: getErrorMessage(err, "SAC codes could not be loaded.") }));
    return () => {
      alive = false;
    };
  }, []);

  const known = codes.list.some((c) => c.sacCode === sacCode);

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
    </div>
  );
}
