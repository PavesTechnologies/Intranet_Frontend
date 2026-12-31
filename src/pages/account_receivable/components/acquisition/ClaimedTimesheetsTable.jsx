/**
 * Already-claimed timesheets of one billing period.
 *
 * Acquiring a period takes only the approved days no live snapshot holds yet. The days it skips are
 * not errors and not missing data — they are the half of the period that is already spoken for, and
 * until now the UI could only report them as a sentence in a toast ("5 approved timesheet(s) are
 * already claimed…"). This table is that sentence as data: one row per day, the same columns as the
 * acquired Labor Charges rows, plus what holds the day and how far that claim has gone.
 *
 * Claimed is not the same as billed, and the difference decides what the user can do:
 *   · In flight    — a snapshot holds the day, no invoice exists. Cancelling that snapshot releases it.
 *   · Invoiced     — the day was calculated into an invoice that has not been delivered.
 *   · Sent         — that invoice reached the client. It stays where it is.
 *
 * A claim is global by source record, so a day can be held by a snapshot of a *different* billing
 * configuration of the same project — invisible from this one unless it is said out loud, which the
 * "Other configuration" marker does.
 *
 * Shape comes from the backend's batch response (`claimedTimesheets`, `claimingSnapshots`), already
 * normalised by billingDataAcquisitionService.
 */
import { useMemo, useState } from "react";
import { Lock, Search, X, Layers3, Info } from "lucide-react";

import { formatCurrency, formatDisplayDate } from "../../utils/format";

const CLAIM_STATE = Object.freeze({
  CLAIMED: "CLAIMED",
  INVOICED: "INVOICED",
  SENT_TO_CLIENT: "SENT_TO_CLIENT",
});

const STATE_STYLE = {
  [CLAIM_STATE.CLAIMED]: {
    label: "In flight",
    cls: "border-sky-200 bg-sky-50 text-sky-700",
    hint: "Held by a billing snapshot, not invoiced — cancelling that snapshot releases the day.",
  },
  [CLAIM_STATE.INVOICED]: {
    label: "Invoiced",
    cls: "border-indigo-200 bg-[#0A0082]/5 text-[#0A0082]",
    hint: "Calculated into an invoice that has not been sent to the client yet.",
  },
  [CLAIM_STATE.SENT_TO_CLIENT]: {
    label: "Sent to client",
    cls: "border-emerald-200 bg-emerald-50 text-emerald-700",
    hint: "The invoice carrying this day has been delivered to the client.",
  },
};

const FALLBACK_STYLE = { label: "Claimed", cls: "border-slate-200 bg-slate-50 text-slate-600", hint: "" };

const styleOf = (state) => STATE_STYLE[state] || FALLBACK_STYLE;

function humanize(value) {
  if (!value) return "—";
  return String(value)
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const toNumber = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const formatHours = (value) =>
  value === null || value === undefined ? "—" : toNumber(value).toLocaleString(undefined, { maximumFractionDigits: 2 });

const money = (value, currency) =>
  value === null || value === undefined ? "—" : formatCurrency(toNumber(value), currency || "USD");

/**
 * The window a claim covers. A snapshot claims the days of *its own* period, which need not be the
 * period being acquired: a weekly batch running Dec 3–9 holds two days of the Dec 1–7 period. When
 * the two differ, the dates are the whole explanation for why the day is missing here, so they are
 * shown rather than left in the payload.
 */
const claimWindow = (start, end) =>
  start || end ? `${formatDisplayDate(start) || "—"} – ${formatDisplayDate(end) || "—"}` : null;

const sameWindow = (start, end, periodStart, periodEnd) =>
  !periodStart || !periodEnd || !start || !end
    ? true
    : String(start) === String(periodStart) && String(end) === String(periodEnd);

function StateChip({ state, className = "" }) {
  const style = styleOf(state);
  return (
    <span
      title={style.hint}
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${style.cls} ${className}`}
    >
      {style.label}
    </span>
  );
}

/**
 * One card per claiming snapshot: how much of this period it holds and what became of it. The rows
 * below answer "which day", this answers "what do I cancel, and can I" without counting rows by eye.
 */
function ClaimingSnapshotCard({ snapshot, currency, periodStart, periodEnd }) {
  const claimedWindow = claimWindow(snapshot.claimedPeriodStart, snapshot.claimedPeriodEnd);
  const offPeriod = !sameWindow(snapshot.claimedPeriodStart, snapshot.claimedPeriodEnd, periodStart, periodEnd);
  return (
    <li className="min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-mono text-[11px] font-semibold text-slate-800">{snapshot.snapshotNumber || "—"}</span>
        {snapshot.batchSequence !== null && snapshot.batchSequence !== undefined && (
          <span className="text-[11px] text-slate-400">Batch {snapshot.batchSequence}</span>
        )}
        <StateChip state={snapshot.claimState} />
        {snapshot.sameBillingConfiguration === false && (
          <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
            Other configuration
          </span>
        )}
      </div>
      <dl className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-0.5 text-[11px] text-slate-500">
        <div>
          <dt className="inline">Days </dt>
          <dd className="inline font-semibold tabular-nums text-slate-700">{snapshot.timesheetCount ?? 0}</dd>
        </div>
        <div>
          <dt className="inline">Hours </dt>
          <dd className="inline font-semibold tabular-nums text-slate-700">{formatHours(snapshot.hours)}</dd>
        </div>
        <div>
          <dt className="inline">Amount </dt>
          <dd className="inline font-semibold tabular-nums text-slate-700">
            {money(snapshot.amount, snapshot.currencyCode || currency)}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="inline">Invoice </dt>
          <dd className="inline font-semibold text-slate-700">
            {snapshot.invoiceNumber ? (
              <>
                <span className="font-mono">{snapshot.invoiceNumber}</span>
                {snapshot.invoiceStatus && (
                  <span className="ml-1 font-normal text-slate-400">({humanize(snapshot.invoiceStatus)})</span>
                )}
              </>
            ) : (
              <span className="font-normal text-slate-400">None</span>
            )}
          </dd>
        </div>
      </dl>
      {claimedWindow && (
        <p
          className={`mt-1 text-[11px] ${offPeriod ? "font-medium text-amber-800" : "text-slate-400"}`}
          title={offPeriod ? "This snapshot's own billing period differs from the one being acquired." : undefined}
        >
          Claims {claimedWindow}
          {offPeriod && " · different period"}
        </p>
      )}
      {snapshot.releasable && (
        <p className="mt-1.5 text-[11px] text-sky-700">Cancelling this snapshot releases its days.</p>
      )}
    </li>
  );
}

export default function ClaimedTimesheetsTable({
  rows = [],
  snapshots = [],
  currency,
  periodLabel = null,
  periodStart = null,
  periodEnd = null,
  emptyNote = "Nothing of this period is claimed elsewhere.",
}) {
  const [stateFilter, setStateFilter] = useState("ALL");
  const [query, setQuery] = useState("");

  const totals = useMemo(() => {
    const counts = { ALL: rows.length, [CLAIM_STATE.CLAIMED]: 0, [CLAIM_STATE.INVOICED]: 0, [CLAIM_STATE.SENT_TO_CLIENT]: 0 };
    let hours = 0;
    let amount = 0;
    let amountKnown = false;
    let releasable = 0;
    let elsewhere = 0;
    let offPeriod = 0;

    rows.forEach((row) => {
      if (counts[row.claimState] !== undefined) counts[row.claimState] += 1;
      hours += toNumber(row.hours);
      if (row.amount !== null && row.amount !== undefined) {
        amount += toNumber(row.amount);
        amountKnown = true;
      }
      if (row.releasable) releasable += 1;
      if (row.sameBillingConfiguration === false) elsewhere += 1;
      if (!sameWindow(row.claimedPeriodStart, row.claimedPeriodEnd, periodStart, periodEnd)) offPeriod += 1;
    });

    return { counts, hours, amount: amountKnown ? amount : null, releasable, elsewhere, offPeriod };
  }, [rows, periodStart, periodEnd]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (stateFilter !== "ALL" && row.claimState !== stateFilter) return false;
      if (!needle) return true;
      return [row.employee, row.snapshotNumber, row.invoiceNumber, row.sourceReferenceId]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    });
  }, [rows, stateFilter, query]);

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-10 text-center">
        <Lock className="mx-auto h-5 w-5 text-slate-400" />
        <p className="mt-2 text-sm font-semibold text-slate-700">No claimed days</p>
        <p className="mt-1 text-xs text-slate-500">{emptyNote}</p>
      </div>
    );
  }

  const filters = [
    { key: "ALL", label: "All", count: totals.counts.ALL },
    { key: CLAIM_STATE.CLAIMED, label: styleOf(CLAIM_STATE.CLAIMED).label, count: totals.counts[CLAIM_STATE.CLAIMED] },
    { key: CLAIM_STATE.INVOICED, label: styleOf(CLAIM_STATE.INVOICED).label, count: totals.counts[CLAIM_STATE.INVOICED] },
    { key: CLAIM_STATE.SENT_TO_CLIENT, label: styleOf(CLAIM_STATE.SENT_TO_CLIENT).label, count: totals.counts[CLAIM_STATE.SENT_TO_CLIENT] },
  ].filter((f) => f.key === "ALL" || f.count > 0);

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm" aria-label="Already claimed timesheets">
      {/* Header — what is held, in totals */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-100 px-4 py-3">
        <Lock className="h-4 w-4 shrink-0 text-slate-500" />
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Already claimed ({rows.length})
        </h3>
        {periodLabel && <span className="text-[11px] text-slate-400">{periodLabel}</span>}
        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
          <span>
            Hours <span className="font-semibold tabular-nums text-slate-700">{formatHours(totals.hours)}</span>
          </span>
          <span>
            Value <span className="font-semibold tabular-nums text-slate-700">{money(totals.amount, currency)}</span>
          </span>
          {totals.releasable > 0 && (
            <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 font-semibold text-sky-700">
              {totals.releasable} releasable
            </span>
          )}
        </div>
      </div>

      {/* Why these days are not available, in one line the user can act on */}
      <p className="border-b border-slate-100 bg-slate-50/70 px-4 py-2 text-[11px] text-slate-600">
        These approved days were left out of the batch because a live billing snapshot already holds them.
        A timesheet is claimed once, so nothing here can be billed twice.
      </p>

      {totals.elsewhere > 0 && (
        <p className="flex items-start gap-2 border-b border-slate-100 bg-amber-50/70 px-4 py-2 text-[11px] text-amber-800">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {totals.elsewhere} of these {totals.elsewhere === 1 ? "days is" : "days are"} held by a snapshot of a
            different billing configuration of this project — not visible from this configuration, though the day is
            billed all the same.
          </span>
        </p>
      )}

      {totals.offPeriod > 0 && (
        <p className="flex items-start gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2 text-[11px] text-slate-600">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span>
            {totals.offPeriod} {totals.offPeriod === 1 ? "day was" : "days were"} claimed by a snapshot whose own
            billing period is not this one — a batch that straddles the period boundary still claims the day it
            covers.
          </span>
        </p>
      )}

      {/* Who holds what */}
      {snapshots.length > 0 && (
        <div className="border-b border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2">
            <Layers3 className="h-3.5 w-3.5 text-slate-500" />
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Held by {snapshots.length} snapshot{snapshots.length === 1 ? "" : "s"}
            </h4>
          </div>
          <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {snapshots.map((snapshot, idx) => (
              <ClaimingSnapshotCard
                key={snapshot.snapshotId || idx}
                snapshot={snapshot}
                currency={currency}
                periodStart={periodStart}
                periodEnd={periodEnd}
              />
            ))}
          </ul>
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2.5">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by claim state">
          {filters.map((filter) => {
            const active = stateFilter === filter.key;
            return (
              <button
                key={filter.key}
                type="button"
                onClick={() => setStateFilter(filter.key)}
                aria-pressed={active}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? "border-[#0A0082]/30 bg-[#0A0082]/[0.06] text-[#0A0082]"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {filter.label}
                <span className="ml-1 tabular-nums text-slate-400">{filter.count}</span>
              </button>
            );
          })}
        </div>

        <div className="relative ml-auto min-w-[180px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Employee, snapshot, invoice…"
            aria-label="Search claimed timesheets"
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-7 text-xs text-slate-700 placeholder:text-slate-400 focus:border-[#0A0082]/40 focus:outline-none focus:ring-1 focus:ring-[#0A0082]/20"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Day by day */}
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-xs">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th scope="col" className="px-4 py-2">Work Date</th>
              <th scope="col" className="px-3 py-2">Employee</th>
              <th scope="col" className="px-3 py-2 text-right">Hours</th>
              <th scope="col" className="px-3 py-2 text-right">Rate</th>
              <th scope="col" className="px-3 py-2 text-right">Amount</th>
              <th scope="col" className="px-3 py-2">State</th>
              <th scope="col" className="px-3 py-2">Held by</th>
              <th scope="col" className="px-4 py-2">Invoice</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {visible.map((row, idx) => (
              <tr key={row.sourceReferenceId || `${row.snapshotId}-${idx}`} className="hover:bg-slate-50/60">
                <td className="whitespace-nowrap px-4 py-2 font-medium tabular-nums text-slate-800">
                  {formatDisplayDate(row.workDate)}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-slate-700">{row.employee || "—"}</td>
                <td className="px-3 py-2 text-right tabular-nums text-slate-700">{formatHours(row.hours)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                  {money(row.rate, row.currencyCode || currency)}
                </td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-800">
                  {money(row.amount, row.currencyCode || currency)}
                </td>
                <td className="whitespace-nowrap px-3 py-2">
                  <StateChip state={row.claimState} />
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-slate-700">
                  <span className="font-mono">{row.snapshotNumber || "—"}</span>
                  {row.batchSequence !== null && row.batchSequence !== undefined && (
                    <span className="ml-1 text-slate-400">· batch {row.batchSequence}</span>
                  )}
                  {row.sameBillingConfiguration === false && (
                    <span className="ml-1.5 inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                      Other config
                    </span>
                  )}
                  {row.snapshotStatus && (
                    <span className="block text-[10px] text-slate-400">{humanize(row.snapshotStatus)}</span>
                  )}
                  {!sameWindow(row.claimedPeriodStart, row.claimedPeriodEnd, periodStart, periodEnd) && (
                    <span className="block text-[10px] text-amber-700">
                      claims {claimWindow(row.claimedPeriodStart, row.claimedPeriodEnd)}
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-2 text-slate-700">
                  {row.invoiceNumber ? (
                    <>
                      <span className="font-mono">{row.invoiceNumber}</span>
                      {row.invoiceStatus && (
                        <span className="block text-[10px] text-slate-400">{humanize(row.invoiceStatus)}</span>
                      )}
                    </>
                  ) : (
                    <span className="text-slate-400">Not invoiced</span>
                  )}
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-xs text-slate-500">
                  No claimed days match this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {totals.releasable > 0 && (
        <p className="border-t border-slate-100 px-4 py-2.5 text-[11px] text-slate-500">
          A day with no invoice is claimed, not billed: cancelling the snapshot that holds it frees it for another
          period or configuration. A day already on an invoice stays where it is.
        </p>
      )}
    </section>
  );
}
