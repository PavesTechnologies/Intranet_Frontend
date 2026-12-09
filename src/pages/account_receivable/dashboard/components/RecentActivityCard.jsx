import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FolderCheck,
  History,
  MailCheck,
  MailX,
  Settings2,
  XCircle,
} from "lucide-react";

import DashboardCard from "./DashboardCard";
import SegmentedControl from "./SegmentedControl";
import { formatDisplayDateTime } from "../../utils/format";
import { pluralize } from "../utils/dashboardFormatters";
import { AR_ROUTES } from "../utils/dashboardRoutes";

/* ---------- helpers ---------- */

/** API timestamps arrive as ISO strings or Java LocalDateTime arrays ([y, m, d, h, min, s]). */
function toDate(value) {
  if (!value) return null;
  if (Array.isArray(value)) {
    const [y, m = 1, d = 1, h = 0, min = 0, s = 0] = value;
    return new Date(y, m - 1, d, h, min, s);
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

function dayLabel(date, now) {
  if (!date) return "Earlier";
  const diffDays = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return date.toLocaleDateString("en-GB", { weekday: "long", day: "2-digit", month: "short", year: "numeric" });
}

function relativeTime(date, now) {
  if (!date) return "Recently";
  const minutes = Math.round((now - date) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

/** "patan.sumiya@corp.com" → "Patan Sumiya"; "SYSTEM" → "System". */
function actorName(actor) {
  if (!actor) return null;
  const base = actor.includes("@") ? actor.split("@")[0] : actor;
  return base
    .split(/[._\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

const initials = (name) =>
  name
    .split(" ")
    .slice(0, 2)
    .map((p) => p.charAt(0))
    .join("")
    .toUpperCase();

/* ---------- event presentation ---------- */

const TONES = {
  indigo: { icon: "bg-indigo-50 text-indigo-600 ring-indigo-100", chip: "bg-indigo-50 text-indigo-700" },
  emerald: { icon: "bg-emerald-50 text-emerald-600 ring-emerald-100", chip: "bg-emerald-50 text-emerald-700" },
  amber: { icon: "bg-amber-50 text-amber-600 ring-amber-100", chip: "bg-amber-50 text-amber-700" },
  sky: { icon: "bg-sky-50 text-sky-600 ring-sky-100", chip: "bg-sky-50 text-sky-700" },
  rose: { icon: "bg-rose-50 text-rose-600 ring-rose-100", chip: "bg-rose-50 text-rose-700" },
  slate: { icon: "bg-slate-100 text-slate-600 ring-slate-200", chip: "bg-slate-100 text-slate-700" },
};

const CATEGORY = {
  BILLING_SETUP: { label: "Billing setup", filter: "SETUP" },
  INVOICE_APPROVAL: { label: "Invoice approval", filter: "APPROVAL" },
  INVOICE_DELIVERY: { label: "Delivery", filter: "DELIVERY" },
};

/** Icon, tone and a plain-language line for each event, keyed on type + title wording. */
function describe(item) {
  const title = (item.title || "").toLowerCase();
  const rejected = title.includes("reject");
  const failed = title.includes("fail");

  switch (item.type) {
    case "BILLING_SETUP":
      if (rejected) return { icon: XCircle, tone: "rose", detail: "Billing setup was sent back to the maker" };
      if (title.includes("approv")) return { icon: FolderCheck, tone: "indigo", detail: "Billing setup is now active for invoicing" };
      return { icon: Settings2, tone: "slate", detail: "Billing setup was updated" };
    case "INVOICE_APPROVAL":
      if (rejected) return { icon: XCircle, tone: "rose", detail: "Invoice was returned to draft for changes" };
      if (title.includes("submit")) return { icon: Clock, tone: "amber", detail: "Waiting for checker sign-off" };
      if (title.includes("approv")) return { icon: CheckCircle2, tone: "emerald", detail: "Invoice approved and ready to send" };
      return { icon: CheckCircle2, tone: "slate", detail: null };
    case "INVOICE_DELIVERY":
      if (failed) return { icon: MailX, tone: "rose", detail: "Delivery failed — check the recipient email" };
      return { icon: MailCheck, tone: "sky", detail: "Invoice emailed to the client" };
    default:
      return { icon: Activity, tone: "slate", detail: null };
  }
}

const FILTERS = [
  { value: "ALL", label: "All" },
  { value: "SETUP", label: "Setups" },
  { value: "APPROVAL", label: "Approvals" },
  { value: "DELIVERY", label: "Deliveries" },
];

/* ---------- pieces ---------- */

function ActivitySkeleton() {
  return (
    <ul className="space-y-2" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <li key={i} className="flex items-center gap-3">
          <span className="h-6 w-6 shrink-0 rounded-full bg-slate-100 motion-safe:animate-pulse" />
          <span className="h-3 flex-1 rounded bg-slate-100 motion-safe:animate-pulse" />
          <span className="h-3 w-20 rounded bg-slate-100 motion-safe:animate-pulse" />
        </li>
      ))}
    </ul>
  );
}

function Summary({ events }) {
  const count = (pred) => events.filter(pred).length;
  const stats = [
    { label: "setups approved", value: count((e) => e.type === "BILLING_SETUP" && e.tone === "indigo"), dot: "bg-indigo-500" },
    { label: "submitted", value: count((e) => e.type === "INVOICE_APPROVAL" && e.tone === "amber"), dot: "bg-amber-500" },
    { label: "approved", value: count((e) => e.type === "INVOICE_APPROVAL" && e.tone === "emerald"), dot: "bg-emerald-500" },
    { label: "sent", value: count((e) => e.type === "INVOICE_DELIVERY" && e.tone === "sky"), dot: "bg-sky-500" },
    { label: "rejected / failed", value: count((e) => e.tone === "rose"), dot: "bg-rose-500" },
  ].filter((s) => s.value > 0);
  return (
    <p className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
      {stats.map((s) => (
        <span key={s.label} className="inline-flex items-center gap-1.5">
          <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} aria-hidden="true" />
          <span className="font-semibold tabular-nums text-slate-800">{s.value}</span> {s.label}
        </span>
      ))}
    </p>
  );
}

function EventRow({ event, now, isLast }) {
  const Icon = event.icon;
  const tone = TONES[event.tone] || TONES.slate;
  const name = actorName(event.actor);
  const system = !name || name === "System";

  return (
    <li className="relative flex items-center gap-2.5 py-1.5" title={event.detail || undefined}>
      {/* timeline rail */}
      {!isLast ? <span className="absolute left-3 top-1/2 h-full w-px bg-slate-200" aria-hidden="true" /> : null}

      <span className={`relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ring-2 ring-white ${tone.icon}`}>
        <Icon className="h-3 w-3" aria-hidden="true" />
      </span>

      <p className="flex min-w-0 flex-1 items-center gap-2 text-xs">
        <span className="shrink-0 font-semibold text-slate-800">{event.title}</span>
        {event.reference ? (
          <span translate="no" className={`truncate rounded px-1.5 py-px font-mono text-[10px] font-semibold ${tone.chip}`}>
            {event.reference}
          </span>
        ) : null}
      </p>

      <span className="hidden shrink-0 items-center gap-1 text-[11px] text-slate-500 sm:inline-flex" title={event.actor || undefined}>
        <span
          className={`flex h-4 w-4 items-center justify-center rounded-full text-[8px] font-bold ${
            system ? "bg-slate-200 text-slate-600" : "bg-indigo-600 text-white"
          }`}
          aria-hidden="true"
        >
          {system ? "SY" : initials(name)}
        </span>
        {system ? "System" : name}
      </span>

      <time
        dateTime={event.date ? event.date.toISOString() : undefined}
        title={event.occurredAt ? formatDisplayDateTime(event.occurredAt) : undefined}
        className="w-14 shrink-0 text-right text-[11px] tabular-nums text-slate-400"
      >
        {relativeTime(event.date, now)}
      </time>
    </li>
  );
}

/* ---------- card ---------- */

/** Recent billing-setup, invoice approval and delivery events as a day-grouped timeline. */
export default function RecentActivityCard({ activity, loading, error, onRetry }) {
  const [filter, setFilter] = useState("ALL");

  const events = useMemo(
    () => (activity || []).map((item) => ({ ...item, ...describe(item), date: toDate(item.occurredAt) })),
    [activity]
  );

  const filterOptions = FILTERS.map((f) => {
    const n = f.value === "ALL" ? events.length : events.filter((e) => CATEGORY[e.type]?.filter === f.value).length;
    return { value: f.value, label: `${f.label} ${n}` };
  });

  const visible = filter === "ALL" ? events : events.filter((e) => CATEGORY[e.type]?.filter === filter);

  // eslint-disable-next-line react-hooks/purity -- "now" only drives relative labels for this render
  const now = new Date();
  const groups = [];
  for (const event of visible) {
    const label = dayLabel(event.date, now);
    const group = groups[groups.length - 1];
    if (group?.label === label) group.items.push(event);
    else groups.push({ label, items: [event] });
  }

  let body;
  if (loading) {
    body = (
      <>
        <span className="sr-only" role="status">Loading recent activity…</span>
        <ActivitySkeleton />
      </>
    );
  } else if (error) {
    body = (
      <div role="alert" className="flex flex-col items-center gap-2 py-8 text-center">
        <AlertCircle className="h-6 w-6 text-rose-600" aria-hidden="true" />
        <p className="text-sm font-medium text-slate-700">{error}</p>
        <p className="text-xs text-slate-500">Check your connection, then try again.</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          Retry
        </button>
      </div>
    );
  } else if (events.length === 0) {
    body = (
      <div className="flex flex-col items-center gap-2 py-8 text-center">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100">
          <History className="h-5 w-5 text-slate-500" aria-hidden="true" />
        </span>
        <p className="text-sm font-medium text-slate-700">No recent activity yet</p>
        <p className="text-xs text-slate-500">Billing setup changes, invoice approvals and deliveries will appear here.</p>
      </div>
    );
  } else {
    body = (
      <>
        <Summary events={events} />
        {visible.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">No events of this kind in the recent feed.</p>
        ) : (
          <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
            {groups.map((group) => (
              <section key={group.label} aria-label={group.label}>
                <h3 className="mb-1 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  {group.label}
                  <span className="h-px flex-1 bg-slate-100" aria-hidden="true" />
                </h3>
                <ol>
                  {group.items.map((event, i) => (
                    <EventRow
                      key={`${event.type}-${event.reference ?? ""}-${event.title}-${i}`}
                      event={event}
                      now={now}
                      isLast={i === group.items.length - 1}
                    />
                  ))}
                </ol>
              </section>
            ))}
          </div>
        )}
      </>
    );
  }

  return (
    <DashboardCard
      title="Recent Activity"
      description={
        events.length
          ? `Latest ${pluralize(events.length, "event")} across billing setups, invoice approvals and deliveries.`
          : "Latest billing setup, invoice approval and delivery events."
      }
      icon={Activity}
      actions={
        <>
          {events.length ? (
            <SegmentedControl label="Filter activity" size="sm" value={filter} onChange={setFilter} options={filterOptions} />
          ) : null}
          <Link
            to={AR_ROUTES.overview}
            className="inline-flex items-center gap-1 rounded text-xs font-semibold text-indigo-700 hover:text-indigo-900 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            View All Configurations
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </>
      }
    >
      <div aria-busy={loading}>{body}</div>
    </DashboardCard>
  );
}
