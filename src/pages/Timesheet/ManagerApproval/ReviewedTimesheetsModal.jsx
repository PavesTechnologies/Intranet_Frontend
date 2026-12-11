import React, { useEffect, useMemo, useState } from "react";
import {
  X,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  XCircle,
  History,
  CalendarRange,
  Users,
  ListChecks,
  RotateCcw,
  SearchX,
  AlertTriangle,
  MessageSquareText,
} from "lucide-react";
import FilterListbox from "../../../components/filter/FilterListbox";
import LoadingSpinner from "../../../components/LoadingSpinner";
import api from "../../../api/axiosInstance";

const STATUS_OPTIONS = [
  { value: "BOTH", label: "Approved & Rejected" },
  { value: "APPROVED", label: "Approved only" },
  { value: "REJECTED", label: "Rejected only" },
];

const PAGE_SIZE_OPTIONS = [
  { value: 25, label: "25 / page" },
  { value: 50, label: "50 / page" },
  { value: 100, label: "100 / page" },
];

const toISODate = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const getCurrentMonthRange = () => {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { startDate: toISODate(start), endDate: toISODate(end) };
};

const getMonthRange = (offset) => {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const end = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0);
  return { startDate: toISODate(start), endDate: toISODate(end) };
};

const QUICK_RANGES = [
  { key: "this", label: "This month", get: () => getMonthRange(0) },
  { key: "last", label: "Last month", get: () => getMonthRange(-1) },
  {
    key: "3m",
    label: "Last 3 months",
    get: () => ({ startDate: getMonthRange(-2).startDate, endDate: getMonthRange(0).endDate }),
  },
];

const formatDay = (iso) => {
  if (!iso) return "—";
  const d = new Date(`${iso}T00:00:00`);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" });
};

const formatShort = (iso) => {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00`);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { day: "numeric", month: "short" });
};

const initials = (name = "") =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("") || "?";

const inputCls =
  "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 transition focus:border-[#0A0082] focus:outline-none focus:ring-2 focus:ring-[#0A0082]/15";

const formatDateTime = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
};

const statusBadge = (status) => {
  const base = "inline-flex items-center gap-1 whitespace-nowrap px-2 py-0.5 rounded-full text-[11px] font-semibold";
  if (status === "APPROVED")
    return (
      <span className={`${base} bg-emerald-50 text-emerald-700`}>
        <CheckCircle2 size={12} /> Approved
      </span>
    );
  if (status === "REJECTED")
    return (
      <span className={`${base} bg-rose-50 text-rose-700`}>
        <XCircle size={12} /> Rejected
      </span>
    );
  if (status === "MIXED")
    return <span className={`${base} bg-amber-50 text-amber-700`}>Mixed</span>;
  return <span className={`${base} bg-slate-100 text-slate-600`}>{status || "—"}</span>;
};

const ReviewedTimesheetsModal = ({ isOpen, onClose }) => {
  const initial = useMemo(() => getCurrentMonthRange(), []);

  const [startDate, setStartDate] = useState(initial.startDate);
  const [endDate, setEndDate] = useState(initial.endDate);
  const [statusOption, setStatusOption] = useState("BOTH");
  const [selectedUserId, setSelectedUserId] = useState("ALL");

  const [page, setPage] = useState(0);
  const [size, setSize] = useState(50);

  // Users discovered in the audit results (id -> label). Accumulated across
  // fetches so the User filter is built entirely from the reviewed data and
  // works in every view (Manager / Reporting-Manager / Admin) without needing
  // a separate users endpoint.
  const [auditUsers, setAuditUsers] = useState({});
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [expandedUsers, setExpandedUsers] = useState({});
  const [expandedWeeks, setExpandedWeeks] = useState({});

  const buildQuery = (overrides = {}) => {
    const params = new URLSearchParams();
    const finalStartDate = overrides.startDate ?? startDate;
    const finalEndDate = overrides.endDate ?? endDate;
    const finalStatus = overrides.statusOption ?? statusOption;
    const finalUserId = overrides.selectedUserId ?? selectedUserId;
    const finalPage = overrides.page ?? page;
    const finalSize = overrides.size ?? size;

    if (finalStartDate) params.set("startDate", finalStartDate);
    if (finalEndDate) params.set("endDate", finalEndDate);
    if (finalUserId && finalUserId !== "ALL") params.set("userId", finalUserId);
    if (finalStatus === "APPROVED") params.append("statuses", "APPROVED");
    else if (finalStatus === "REJECTED") params.append("statuses", "REJECTED");
    // BOTH → omit statuses; server defaults to APPROVED + REJECTED
    params.set("page", String(finalPage));
    params.set("size", String(finalSize));
    return params.toString();
  };

  const fetchAudit = async (overrides = {}) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(
        `${window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT}/timesheets/review/audit?${buildQuery(overrides)}`,
      );
      setData(res.data);

      // Accumulate distinct users seen in the audit so the User filter is
      // populated from the reviewed data itself.
      const content = res.data?.content || [];
      if (content.length) {
        setAuditUsers((prev) => {
          const next = { ...prev };
          for (const row of content) {
            if (row?.userId == null) continue;
            const key = String(row.userId);
            if (!next[key]) {
              next[key] =
                row.userName?.trim() || row.userEmail || `User #${row.userId}`;
            }
          }
          return next;
        });
      }
    } catch (e) {
      const status = e.response?.status;
      const message = status
        ? `Failed to load reviewed timesheets (${status})`
        : e.message || "Failed to load reviewed timesheets";
      setError(message);
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setPage(0);
    setExpandedUsers({});
    setExpandedWeeks({});
    setAuditUsers({});
    fetchAudit({ page: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleApply = () => {
    setPage(0);
    fetchAudit({ page: 0 });
  };

  const handleClear = () => {
    const fresh = getCurrentMonthRange();
    setStartDate(fresh.startDate);
    setEndDate(fresh.endDate);
    setStatusOption("BOTH");
    setSelectedUserId("ALL");
    setPage(0);
    fetchAudit({
      startDate: fresh.startDate,
      endDate: fresh.endDate,
      statusOption: "BOTH",
      selectedUserId: "ALL",
      page: 0,
    });
  };

  const handlePageChange = (nextPage) => {
    setPage(nextPage);
    fetchAudit({ page: nextPage });
  };

  const handleSizeChange = (nextSize) => {
    setSize(nextSize);
    setPage(0);
    fetchAudit({ size: nextSize, page: 0 });
  };

  // Group the current page rows: userId → weekId → rows
  const grouped = useMemo(() => {
    const rows = data?.content || [];
    const byUser = new Map();
    for (const row of rows) {
      const uKey = row.userId ?? "unknown";
      if (!byUser.has(uKey)) {
        byUser.set(uKey, {
          userId: row.userId,
          userName: row.userName || `User #${row.userId ?? "?"}`,
          userEmail: row.userEmail,
          weeks: new Map(),
        });
      }
      const userBucket = byUser.get(uKey);
      const wKey = row.weekId ?? `${row.weekStartDate}_${row.weekEndDate}`;
      if (!userBucket.weeks.has(wKey)) {
        userBucket.weeks.set(wKey, {
          weekId: row.weekId,
          weekStartDate: row.weekStartDate,
          weekEndDate: row.weekEndDate,
          rows: [],
        });
      }
      userBucket.weeks.get(wKey).rows.push(row);
    }
    return Array.from(byUser.values()).map((u) => ({
      ...u,
      weeks: Array.from(u.weeks.values()).sort((a, b) =>
        (b.weekStartDate || "").localeCompare(a.weekStartDate || ""),
      ),
    }));
  }, [data]);

  const totalPages = data?.totalPages ?? 0;
  const totalElements = data?.totalElements ?? 0;
  const currentPage = data?.number ?? page;

  const userOptions = useMemo(() => {
    const opts = [{ value: "ALL", label: "All Users" }];
    // Built entirely from users found in the reviewed (audit) data.
    const entries = Object.entries(auditUsers).sort((a, b) =>
      a[1].localeCompare(b[1]),
    );
    for (const [value, label] of entries) opts.push({ value, label });
    return opts;
  }, [auditUsers]);

  const weekStatus = (week) => {
    const statuses = week.rows.map((r) => r.status);
    if (statuses.every((s) => s === "APPROVED")) return "APPROVED";
    if (statuses.every((s) => s === "REJECTED")) return "REJECTED";
    return "MIXED";
  };

  // Open/close animation: mount on open, animate in on the next frame, and wait for the
  // exit transition before telling the parent to unmount.
  const [shown, setShown] = useState(false);
  const requestClose = () => {
    setShown(false);
    setTimeout(() => onClose?.(), 220);
  };

  useEffect(() => {
    if (!isOpen) {
      setShown(false);
      return undefined;
    }
    const raf = requestAnimationFrame(() => setShown(true));
    const onKey = (e) => {
      if (e.key === "Escape") requestClose();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const rows = data?.content || [];
  const approvedCount = rows.filter((r) => r.status === "APPROVED").length;
  const rejectedCount = rows.filter((r) => r.status === "REJECTED").length;
  const multiPage = totalPages > 1;
  const activeRange = QUICK_RANGES.find((r) => {
    const v = r.get();
    return v.startDate === startDate && v.endDate === endDate;
  })?.key;

  if (!isOpen) return null;

  const stats = [
    { icon: ListChecks, label: "Reviewed", value: totalElements, sub: "entries in range", color: "text-[#0A0082]" },
    { icon: CheckCircle2, color: "text-emerald-600", label: "Approved", value: approvedCount, sub: multiPage ? "on this page" : "entries" },
    { icon: XCircle, color: "text-rose-500", label: "Rejected", value: rejectedCount, sub: multiPage ? "on this page" : "entries" },
    { icon: Users, color: "text-[#B83280]", label: "People", value: grouped.length, sub: multiPage ? "on this page" : "reviewed" },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="reviewed-logs-title">
      {/* Backdrop */}
      <div
        className={`absolute inset-0 bg-slate-900/30 backdrop-blur-[2px] transition-opacity duration-200 ${shown ? "opacity-100" : "opacity-0"}`}
        onClick={requestClose}
      />

      {/* Centred dialog: fades in and scales up from 96% */}
      <div
        className={`relative flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-[#f5f6fa] shadow-[0_30px_80px_-20px_rgba(10,0,130,0.45)] ring-1 ring-black/5 transition-all duration-200 ease-out ${
          shown ? "translate-y-0 scale-100 opacity-100" : "translate-y-3 scale-[0.96] opacity-0"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="paves-hero-bg relative shrink-0 overflow-hidden border-b border-[#E3E6F2] px-6 pb-5 pt-5 text-[#0A174E]">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-[#0A0082] via-[#5B66B8] to-[#FF3D72]" />
          <div className="relative flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E3E6F2] bg-white/90 text-[#0A0082] shadow-sm">
                <History size={20} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#78716C]">Audit log</p>
                <h2 id="reviewed-logs-title" className="text-lg font-bold leading-snug">My Reviewed Timesheets</h2>
                <p className="text-sm text-[#78716C]">Timesheets you have approved or rejected.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={requestClose}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 shadow-sm transition hover:text-[#0A0082] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/20"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>

          <div className="relative mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {stats.map((st) => (
              <div key={st.label} className="rounded-xl border border-[#E3E6F2] bg-white/90 px-3 py-2 shadow-sm">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <st.icon size={12} aria-hidden="true" className={st.color} /> {st.label}
                </p>
                <p className="mt-0.5 text-xl font-bold leading-none tabular-nums text-[#0a174e]">{loading ? "…" : st.value}</p>
                <p className="mt-0.5 text-[10px] text-slate-400">{st.sub}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Filters */}
        <div className="shrink-0 border-b border-slate-200 bg-white px-6 py-4">
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            <CalendarRange size={14} className="mr-1 text-slate-400" aria-hidden="true" />
            {QUICK_RANGES.map((r) => (
              <button
                key={r.key}
                type="button"
                onClick={() => {
                  const v = r.get();
                  setStartDate(v.startDate);
                  setEndDate(v.endDate);
                  setPage(0);
                  fetchAudit({ startDate: v.startDate, endDate: v.endDate, page: 0 });
                }}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  activeRange === r.key
                    ? "bg-[#0A0082] text-white shadow-sm"
                    : "bg-slate-100 text-slate-600 hover:bg-[#0A0082]/[0.07] hover:text-[#0A0082]"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">From</span>
              <input type="date" value={startDate} max={endDate || undefined} onChange={(e) => setStartDate(e.target.value)} className={inputCls} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">To</span>
              <input type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} className={inputCls} />
            </label>
            <div>
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">User</span>
              <FilterListbox options={userOptions} value={selectedUserId} onChange={setSelectedUserId} />
            </div>
            <div>
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Status</span>
              <FilterListbox options={STATUS_OPTIONS} value={statusOption} onChange={setStatusOption} />
            </div>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-600 transition hover:border-[#B83280]/40 hover:bg-[#B83280]/[0.05] hover:text-[#B83280]"
            >
              <RotateCcw size={14} /> Reset
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={loading}
              className="inline-flex h-9 items-center rounded-xl bg-[#0A0082] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#080066] disabled:opacity-60"
            >
              Apply filters
            </button>
          </div>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {loading && (
            <div className="flex justify-center py-12">
              <LoadingSpinner text="Loading reviewed timesheets..." />
            </div>
          )}

          {!loading && error && (
            <div className="flex items-center gap-3 rounded-2xl border border-rose-100 bg-rose-50 px-4 py-4 text-sm text-rose-700">
              <AlertTriangle size={18} className="shrink-0" />
              <span className="flex-1">{error}</span>
              <button type="button" onClick={handleApply} className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 shadow-sm hover:bg-rose-100">
                Try again
              </button>
            </div>
          )}

          {!loading && !error && grouped.length === 0 && (
            <div className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-14 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0A0082]/[0.07] text-[#0A0082]">
                <SearchX size={22} />
              </span>
              <p className="mt-2 text-sm font-bold text-[#0a174e]">No reviewed timesheets</p>
              <p className="max-w-xs text-xs text-slate-500">
                Nothing you approved or rejected matches these filters. Try a wider date range or another status.
              </p>
            </div>
          )}

          {!loading && !error && grouped.length > 0 && (
            <div className="space-y-3">
              {grouped.map((u) => {
                const userKey = String(u.userId ?? "unknown");
                const userOpen = expandedUsers[userKey] ?? true;
                const totalWeeks = u.weeks.length;
                const totalDays = u.weeks.reduce((acc, w) => acc + w.rows.length, 0);
                return (
                  <div key={userKey} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-slate-50"
                      onClick={() => setExpandedUsers((st) => ({ ...st, [userKey]: !userOpen }))}
                      aria-expanded={userOpen}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0A0082]/[0.08] text-xs font-bold text-[#0A0082]">
                          {initials(u.userName)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#0a174e]">{u.userName}</p>
                          {u.userEmail && <p className="truncate text-xs text-slate-500">{u.userEmail}</p>}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                          {totalWeeks} {totalWeeks === 1 ? "week" : "weeks"} · {totalDays} {totalDays === 1 ? "day" : "days"}
                        </span>
                        <ChevronDown size={16} className={`text-slate-400 transition-transform ${userOpen ? "rotate-180" : ""}`} />
                      </div>
                    </button>

                    {userOpen && (
                      <div className="space-y-2 border-t border-slate-100 bg-[#f8f9fc] p-3">
                        {u.weeks.map((w) => {
                          const weekKey = `${userKey}-${w.weekId ?? w.weekStartDate}`;
                          const weekOpen = expandedWeeks[weekKey] ?? false;
                          const wStatus = weekStatus(w);
                          const weekHours = w.rows.reduce((acc, r) => acc + (Number(r.hoursWorked) || 0), 0);
                          const accent =
                            wStatus === "APPROVED" ? "border-l-emerald-500" : wStatus === "REJECTED" ? "border-l-rose-500" : "border-l-amber-400";
                          return (
                            <div key={weekKey} className={`overflow-hidden rounded-xl border border-l-[3px] border-slate-200 bg-white ${accent}`}>
                              <button
                                type="button"
                                className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-slate-50"
                                onClick={() => setExpandedWeeks((st) => ({ ...st, [weekKey]: !weekOpen }))}
                                aria-expanded={weekOpen}
                              >
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <ChevronRight size={15} className={`shrink-0 text-slate-400 transition-transform ${weekOpen ? "rotate-90" : ""}`} />
                                  <div className="min-w-0">
                                    <p className="text-sm font-semibold text-[#0a174e]">
                                      {formatShort(w.weekStartDate)} – {formatShort(w.weekEndDate)}
                                    </p>
                                    <p className="text-[11px] text-slate-500">
                                      {w.rows.length} {w.rows.length === 1 ? "day" : "days"} · {Math.round(weekHours * 10) / 10} hrs
                                    </p>
                                  </div>
                                </div>
                                {statusBadge(wStatus)}
                              </button>
                              {weekOpen && (
                                <div className="overflow-x-auto border-t border-slate-100">
                                  <table className="w-full text-sm">
                                    <thead>
                                      <tr className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                        <th className="px-3.5 py-2 text-left">Work date</th>
                                        <th className="px-3.5 py-2 text-left">Hours</th>
                                        <th className="px-3.5 py-2 text-left">Status</th>
                                        <th className="px-3.5 py-2 text-left">Reviewed</th>
                                        <th className="px-3.5 py-2 text-left">Comments</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {w.rows.map((r) => (
                                        <tr key={r.reviewId} className="border-t border-slate-50 hover:bg-[#0A0082]/[0.02]">
                                          <td className="whitespace-nowrap px-3.5 py-2 font-medium text-[#0a174e]">{formatDay(r.workDate)}</td>
                                          <td className="px-3.5 py-2 tabular-nums text-slate-700">{r.hoursWorked ?? "—"}</td>
                                          <td className="px-3.5 py-2">{statusBadge(r.status)}</td>
                                          <td className="whitespace-nowrap px-3.5 py-2 text-xs text-slate-500">{formatDateTime(r.reviewedAt)}</td>
                                          <td className="px-3.5 py-2 text-xs text-slate-600">
                                            {r.comments ? (
                                              <span className="inline-flex items-start gap-1.5">
                                                <MessageSquareText size={12} className="mt-0.5 shrink-0 text-slate-400" />
                                                {r.comments}
                                              </span>
                                            ) : (
                                              <span className="text-slate-300">—</span>
                                            )}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer / pagination */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-6 py-3">
          <p className="text-sm text-slate-500">
            <span className="font-semibold text-[#0a174e]">{totalElements}</span> reviewed{" "}
            {totalElements === 1 ? "entry" : "entries"}
            {totalPages > 0 && (
              <>
                {" · "}Page <span className="font-semibold text-[#0a174e]">{currentPage + 1}</span> of {totalPages}
              </>
            )}
          </p>
          <div className="flex items-center gap-2">
            <div className="w-32">
              <FilterListbox options={PAGE_SIZE_OPTIONS} value={size} onChange={handleSizeChange} />
            </div>
            <div className="inline-flex overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <button
                type="button"
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={currentPage <= 0 || loading}
                className="inline-flex h-9 items-center gap-1 px-3 text-sm font-semibold text-slate-700 transition hover:bg-[#0A0082]/[0.04] hover:text-[#0A0082] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-700"
                aria-label="Previous page"
              >
                <ChevronLeft size={15} /> Prev
              </button>
              <span className="w-px bg-slate-200" aria-hidden="true" />
              <button
                type="button"
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage + 1 >= totalPages || loading}
                className="inline-flex h-9 items-center gap-1 px-3 text-sm font-semibold text-slate-700 transition hover:bg-[#0A0082]/[0.04] hover:text-[#0A0082] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-700"
                aria-label="Next page"
              >
                Next <ChevronRight size={15} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReviewedTimesheetsModal;
