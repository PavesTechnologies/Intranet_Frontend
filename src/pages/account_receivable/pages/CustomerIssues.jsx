import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Eye, CircleDot, UserCheck, Search as SearchIcon, AlertCircle, CheckCircle2, Send, XCircle, Archive } from "lucide-react";

import SearchInput from "../../../components/filter/Searchbar";
import Pagination from "../../../components/Pagination/pagination";
import Button from "../../../components/Button/Button";
import ARTable from "../components/common/ARTable";
import ARClearFiltersButton from "../components/common/ARClearFiltersButton";
import { ConsoleHeader, StatTile, StatTileGrid, RegisterCard } from "../components/receivables/ConsoleUI";
import { InboxTabs, StatusPill, ErrorBanner, CapNotice, INBOX_PATHS } from "../components/inbox/InboxUI";
import useVisibleDetails from "../components/inbox/useVisibleDetails";
import useInboxRoles from "../components/inbox/useInboxRoles";
import { formatDisplayDateTime } from "../utils/format";
import {
  listCustomerIssues,
  getCustomerIssue,
  countBy,
  getErrorMessage,
  label,
  ISSUE_STATUS,
  ISSUE_PRIORITIES,
  ISSUE_CATEGORIES,
  RESOLUTION_STATUS,
  LIST_LIMIT,
} from "../services/incomingEmailService";

const PAGE_SIZE = 10;
const HEADERS = ["Issue", "Customer", "Invoice", "Category", "Client-Reported Reason", "Priority", "Assigned To", "Status", "Received", "Last Updated", "Actions"];
const COLUMNS = ["issue", "customer", "invoice", "category", "reason", "priority", "assignee", "status", "received", "updated", "actions"];

const shortId = (id) => (id ? String(id).slice(0, 8).toUpperCase() : "—");

const selectClass =
  "h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-700 shadow-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20";

function FilterSelect({ id, label: text, value, onChange, options }) {
  return (
    <div className="min-w-[140px]">
      <label htmlFor={id} className="sr-only">{text}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={selectClass}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

export default function CustomerIssues() {
  const navigate = useNavigate();
  const roles = useInboxRoles();

  const [overview, setOverview] = useState({ rows: [], loading: true, error: null });
  const [filtered, setFiltered] = useState({ rows: [], loading: false, error: null });
  const overviewReq = useRef(0);
  const filteredReq = useRef(0);

  const [status, setStatus] = useState("");
  const [assignee, setAssignee] = useState("");
  const [priority, setPriority] = useState("");
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [retryKey, setRetryKey] = useState(0);

  const serverFiltered = Boolean(status || assignee);

  const loadOverview = useCallback(async () => {
    const req = ++overviewReq.current;
    setOverview((s) => ({ ...s, loading: true, error: null }));
    try {
      const rows = await listCustomerIssues();
      if (req === overviewReq.current) setOverview({ rows, loading: false, error: null });
    } catch (err) {
      if (req === overviewReq.current) setOverview({ rows: [], loading: false, error: getErrorMessage(err, "Customer issues could not be loaded.") });
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  // Status and assignee are backend filters; priority, category and search refine the loaded rows.
  useEffect(() => {
    setPage(1);
    if (!serverFiltered) return;
    const req = ++filteredReq.current;
    setFiltered((s) => ({ ...s, loading: true, error: null }));
    listCustomerIssues({ status: status || undefined, assignedTo: assignee || undefined })
      .then((rows) => req === filteredReq.current && setFiltered({ rows, loading: false, error: null }))
      .catch((err) => req === filteredReq.current && setFiltered({ rows: [], loading: false, error: getErrorMessage(err, "Customer issues could not be loaded.") }));
  }, [status, assignee, serverFiltered, retryKey]);

  const source = serverFiltered ? filtered : overview;

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return source.rows.filter(
      (r) =>
        (!priority || r.priority === priority) &&
        (!category || r.category === category) &&
        (!q || [r.invoiceNumber, r.customerIssueId, r.assignedToName].some((v) => String(v || "").toLowerCase().includes(q)))
    );
  }, [source.rows, priority, category, query]);

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const { details } = useVisibleDetails(pageRows.map((r) => r.customerIssueId), getCustomerIssue);

  // Assignee options come only from real data: the current user and users already assigned to issues.
  const assigneeOptions = useMemo(() => {
    const map = new Map();
    if (roles.userId != null) map.set(String(roles.userId), `Me${roles.displayName ? ` (${roles.displayName})` : ""}`);
    overview.rows.forEach((r) => {
      if (r.assignedToUserId != null && !map.has(String(r.assignedToUserId))) map.set(String(r.assignedToUserId), r.assignedToName || `User ${r.assignedToUserId}`);
    });
    return [{ value: "", label: "All assignees" }, ...[...map.entries()].map(([value, text]) => ({ value, label: text }))];
  }, [overview.rows, roles.userId, roles.displayName]);

  const statusCounts = useMemo(() => countBy(overview.rows, (r) => r.status), [overview.rows]);
  const resolutionCounts = useMemo(() => countBy(overview.rows, (r) => r.resolutionStatus), [overview.rows]);
  const tile = (n) => (overview.loading ? "…" : overview.error ? "—" : statusCounts.complete ? n || 0 : `${n || 0}+`);
  const tileHint = statusCounts.complete ? null : `Within the newest ${LIST_LIMIT}`;

  const hasFilters = status || assignee || priority || category || query;

  const tableRows = pageRows.map((r) => {
    const d = details[String(r.customerIssueId)];
    return {
      onRowClick: () => navigate(INBOX_PATHS.issue(r.customerIssueId)),
      issue: <span className="font-mono text-xs font-semibold text-slate-800" title={r.customerIssueId}>{shortId(r.customerIssueId)}</span>,
      customer: d?.invoice?.clientName || <span className="text-slate-400">{d ? "—" : "…"}</span>,
      invoice: <span className="font-mono text-slate-800">{r.invoiceNumber || "—"}</span>,
      category: <span className="whitespace-nowrap">{label(r.category)}</span>,
      reason: d ? (
        <p className="max-w-[240px] truncate text-slate-600" title={d.reportedReason || ""}>{d.reportedReason || "—"}</p>
      ) : (
        <span className="text-slate-400">…</span>
      ),
      priority: <StatusPill value={r.priority} />,
      assignee: r.assignedToName || <span className="text-slate-400">Unassigned</span>,
      status: (
        <div className="flex flex-col items-center gap-1">
          <StatusPill value={r.status} />
          {r.resolutionStatus === RESOLUTION_STATUS.DELIVERY_FAILED && <StatusPill value={r.resolutionStatus} />}
          {r.resolutionStatus === RESOLUTION_STATUS.RESOLUTION_DRAFT && <StatusPill value={r.resolutionStatus} />}
        </div>
      ),
      received: <span className="whitespace-nowrap text-slate-600">{formatDisplayDateTime(r.createdAt)}</span>,
      updated: <span className="whitespace-nowrap text-slate-600">{formatDisplayDateTime(r.updatedAt)}</span>,
      actions: (
        <Button
          variant="outline"
          size="small"
          className="text-xs"
          onClick={(e) => {
            e.stopPropagation();
            navigate(INBOX_PATHS.issue(r.customerIssueId));
          }}
          aria-label={`Open issue for invoice ${r.invoiceNumber || ""}`}
        >
          <Eye className="h-3.5 w-3.5" /> Open
        </Button>
      ),
    };
  });

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Outstanding Receivables"
        tagline="Received emails"
        title="Customer Issues"
        subtitle="Clients who replied that payment is held back by an invoice problem — investigate, resolve and respond."
      />
      <InboxTabs />

      <StatTileGrid columns={4}>
        <StatTile label="Open Issues" value={tile(statusCounts.counts[ISSUE_STATUS.OPEN])} icon={CircleDot} hint={tileHint} />
        <StatTile label="Assigned" value={tile(statusCounts.counts[ISSUE_STATUS.ASSIGNED])} icon={UserCheck} iconClass="bg-amber-50 text-amber-700" hint={tileHint} />
        <StatTile label="Under Review" value={tile(statusCounts.counts[ISSUE_STATUS.UNDER_REVIEW])} icon={SearchIcon} iconClass="bg-amber-50 text-amber-700" hint={tileHint} />
        <StatTile
          label="Action Required"
          value={tile(statusCounts.counts[ISSUE_STATUS.ACTION_REQUIRED])}
          icon={AlertCircle}
          variant={(statusCounts.counts[ISSUE_STATUS.ACTION_REQUIRED] || 0) > 0 ? "warning" : "default"}
          iconClass="bg-amber-50 text-amber-700"
          hint={tileHint}
        />
        <StatTile label="Resolved" value={tile(statusCounts.counts[ISSUE_STATUS.RESOLVED])} icon={CheckCircle2} iconClass="bg-emerald-50 text-emerald-700" hint={tileHint} />
        <StatTile label="Response Sent" value={tile(statusCounts.counts[ISSUE_STATUS.RESPONSE_SENT])} icon={Send} iconClass="bg-emerald-50 text-emerald-700" hint={tileHint} />
        <StatTile
          label="Delivery Failed"
          value={tile(resolutionCounts.counts[RESOLUTION_STATUS.DELIVERY_FAILED])}
          icon={XCircle}
          variant={(resolutionCounts.counts[RESOLUTION_STATUS.DELIVERY_FAILED] || 0) > 0 ? "danger" : "default"}
          iconClass="bg-red-50 text-red-700"
          hint={tileHint || "Resolution email not delivered"}
        />
        <StatTile label="Closed" value={tile(statusCounts.counts[ISSUE_STATUS.CLOSED])} icon={Archive} iconClass="bg-slate-100 text-slate-600" hint={tileHint} />
      </StatTileGrid>

      <RegisterCard
        title="Issues"
        subtitle="Newest first. Customer and reason load for the rows on screen."
        wideToolbar
        toolbar={
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            <FilterSelect
              id="issue-status"
              label="Status"
              value={status}
              onChange={setStatus}
              options={[{ value: "", label: "All statuses" }, ...Object.values(ISSUE_STATUS).map((s) => ({ value: s, label: label(s) }))]}
            />
            <FilterSelect
              id="issue-priority"
              label="Priority"
              value={priority}
              onChange={(v) => {
                setPriority(v);
                setPage(1);
              }}
              options={[{ value: "", label: "All priorities" }, ...ISSUE_PRIORITIES.map((p) => ({ value: p, label: label(p) }))]}
            />
            <FilterSelect
              id="issue-category"
              label="Category"
              value={category}
              onChange={(v) => {
                setCategory(v);
                setPage(1);
              }}
              options={[{ value: "", label: "All categories" }, ...ISSUE_CATEGORIES.map((c) => ({ value: c, label: label(c) }))]}
            />
            <FilterSelect id="issue-assignee" label="Assigned user" value={assignee} onChange={setAssignee} options={assigneeOptions} />
            <div className="w-full sm:w-60">
              <SearchInput
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search invoice, issue ID, assignee"
              />
            </div>
            {hasFilters && (
              <ARClearFiltersButton
                onClick={() => {
                  setStatus("");
                  setAssignee("");
                  setPriority("");
                  setCategory("");
                  setQuery("");
                }}
              />
            )}
          </div>
        }
        footer={<Pagination currentPage={page} totalPages={totalPages} onPrevious={() => setPage((p) => Math.max(1, p - 1))} onNext={() => setPage((p) => Math.min(totalPages, p + 1))} />}
      >
        {source.error ? (
          <ErrorBanner message={source.error} onRetry={serverFiltered ? () => setRetryKey((k) => k + 1) : loadOverview} />
        ) : (
          <>
            <CapNotice shown={source.rows.length} limit={LIST_LIMIT} />
            <ARTable
              headers={HEADERS}
              columns={COLUMNS}
              rows={tableRows}
              loading={source.loading}
              bare
              emptyMessage={hasFilters ? "No issue matches the filters." : "No customer issues have been raised."}
            />
          </>
        )}
      </RegisterCard>
    </div>
  );
}
