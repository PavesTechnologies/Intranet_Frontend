import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Inbox, CheckCircle2, XCircle, ClipboardList, AlertOctagon, Paperclip, Eye } from "lucide-react";

import SearchInput from "../../../components/filter/Searchbar";
import Pagination from "../../../components/Pagination/pagination";
import Button from "../../../components/Button/Button";
import ARTable from "../components/common/ARTable";
import ARClearFiltersButton from "../components/common/ARClearFiltersButton";
import { ConsoleHeader, StatTile, StatTileGrid, RegisterCard } from "../components/receivables/ConsoleUI";
import {
  InboxTabs,
  MailboxStatusPanel,
  useMailboxStatus,
  StatusPill,
  SidePanel,
  ErrorBanner,
  SkeletonRows,
  CapNotice,
} from "../components/inbox/InboxUI";
import EmailDetailBody, { useIncomingEmail } from "../components/inbox/EmailDetail";
import { FollowUpReplyBadge } from "../components/collections/FollowUpEmail";
import { formatDisplayDateTime } from "../utils/format";
import {
  listIncomingEmails,
  countBy,
  getErrorMessage,
  EMAIL_STATUS,
  EMAIL_CLASSIFICATION,
  LIST_LIMIT,
} from "../services/incomingEmailService";

const PAGE_SIZE = 10;

/** Each filter is a backend query (status or classification); nothing is filtered by guesswork. */
const FILTERS = [
  { key: "ALL", label: "All AR Replies", params: {} },
  { key: "PAYMENT_COMPLETED", label: "Payment Completed", params: { classification: EMAIL_CLASSIFICATION.PAYMENT_COMPLETED } },
  { key: "PAYMENT_NOT_COMPLETED", label: "Payment Not Completed", params: { classification: EMAIL_CLASSIFICATION.PAYMENT_NOT_COMPLETED } },
  { key: "UNCLASSIFIED", label: "Unclassified", params: { classification: EMAIL_CLASSIFICATION.UNCLASSIFIED } },
  { key: "MANUAL_REVIEW", label: "Manual Review", params: { status: EMAIL_STATUS.MANUAL_REVIEW } },
  { key: "FAILED", label: "Processing Failed", params: { status: EMAIL_STATUS.FAILED } },
];
const IGNORED_FILTER = { key: "IGNORED", label: "Ignored", params: { status: EMAIL_STATUS.IGNORED } };

const HEADERS = ["Sender", "Subject", "Invoice", "Received", "Classification", "Status", "Attachments", "Matching", "Actions"];
const COLUMNS = ["sender", "subject", "invoice", "received", "classification", "status", "attachments", "matching", "actions"];

/** Formats a count that may be a lower bound (list reached the backend cap). */
const countText = (n, complete) => (n == null ? "—" : complete ? String(n) : `${n}+`);

export default function IncomingEmails() {
  const [searchParams, setSearchParams] = useSearchParams();
  const mailbox = useMailboxStatus();

  const [filterKey, setFilterKey] = useState(searchParams.get("filter") || "ALL");
  const [showIgnored, setShowIgnored] = useState(filterKey === "IGNORED");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const [overview, setOverview] = useState({ rows: [], loading: true, error: null });
  const [filtered, setFiltered] = useState({ rows: [], loading: false, error: null });
  const overviewReq = useRef(0);
  const filteredReq = useRef(0);

  const selectedId = searchParams.get("id");
  const [reloadKey, setReloadKey] = useState(0);
  const detail = useIncomingEmail(selectedId, reloadKey);

  const filters = showIgnored ? [...FILTERS, IGNORED_FILTER] : FILTERS;
  const activeFilter = filters.find((f) => f.key === filterKey) || FILTERS[0];

  const loadOverview = useCallback(async () => {
    const req = ++overviewReq.current;
    setOverview((s) => ({ ...s, loading: true, error: null }));
    try {
      const rows = await listIncomingEmails();
      if (req === overviewReq.current) setOverview({ rows, loading: false, error: null });
    } catch (err) {
      if (req === overviewReq.current) setOverview({ rows: [], loading: false, error: getErrorMessage(err, "Incoming emails could not be loaded.") });
    }
  }, []);

  const loadFiltered = useCallback(async (filter) => {
    if (filter.key === "ALL") return;
    const req = ++filteredReq.current;
    setFiltered((s) => ({ ...s, loading: true, error: null }));
    try {
      const rows = await listIncomingEmails(filter.params);
      if (req === filteredReq.current) setFiltered({ rows, loading: false, error: null });
    } catch (err) {
      if (req === filteredReq.current) setFiltered({ rows: [], loading: false, error: getErrorMessage(err, "Incoming emails could not be loaded.") });
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    setPage(1);
    loadFiltered(activeFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFilter.key]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadOverview(), loadFiltered(activeFilter), mailbox.reload()]);
    if (selectedId) setReloadKey((k) => k + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFilter.key, selectedId, loadOverview, loadFiltered]);

  const source = activeFilter.key === "ALL" ? overview : filtered;

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return source.rows;
    return source.rows.filter((e) =>
      [e.fromName, e.fromAddress, e.matchedInvoiceNumber, e.subject, e.followUp?.relatedCustomerName, e.followUp?.relatedInvoiceNumber].some((v) => String(v || "").toLowerCase().includes(q))
    );
  }, [source.rows, query]);

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Counts: by status from the backend's exact counts; by classification only from a complete list.
  const statusCounts = mailbox.status?.countsByStatus || null;
  const classCounts = useMemo(() => countBy(overview.rows, (e) => e.classification), [overview.rows]);
  const totalReplies = statusCounts
    ? Object.entries(statusCounts).reduce((sum, [k, v]) => (k === EMAIL_STATUS.IGNORED ? sum : sum + (Number(v) || 0)), 0)
    : null;

  const openEmail = (id) => {
    const next = new URLSearchParams(searchParams);
    next.set("id", id);
    setSearchParams(next);
  };
  const closeEmail = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("id");
    setSearchParams(next);
  };

  const selectFilter = (key) => {
    setFilterKey(key);
    const next = new URLSearchParams(searchParams);
    if (key === "ALL") next.delete("filter");
    else next.set("filter", key);
    setSearchParams(next, { replace: true });
  };

  const tableRows = pageRows.map((e) => ({
    onRowClick: () => openEmail(e.incomingEmailId),
    rowClass: selectedId === String(e.incomingEmailId) ? "bg-blue-50/60" : "",
    sender: (
      <div className="min-w-0 max-w-[220px]">
        <p className="truncate font-medium text-slate-800">{e.fromName || e.fromAddress || "—"}</p>
        {e.fromName && <p className="truncate text-xs text-slate-500">{e.fromAddress}</p>}
      </div>
    ),
    subject: (
      <div className="min-w-0 max-w-[260px]">
        <p className="truncate text-slate-700" title={e.subject || ""}>{e.subject || "(no subject)"}</p>
        {e.followUp && (
          <div className="mt-0.5">
            <FollowUpReplyBadge followUp={e.followUp} />
          </div>
        )}
      </div>
    ),
    invoice: e.matchedInvoiceNumber ? <span className="font-mono text-slate-800">{e.matchedInvoiceNumber}</span> : <span className="text-slate-400">—</span>,
    received: <span className="whitespace-nowrap text-slate-600">{formatDisplayDateTime(e.receivedAt)}</span>,
    classification: <StatusPill value={e.classification} />,
    status: <StatusPill value={e.processingStatus} />,
    attachments:
      e.acceptedAttachmentCount > 0 ? (
        <span className="inline-flex items-center gap-1 text-slate-600" title={`${e.acceptedAttachmentCount} attachment(s)`}>
          <Paperclip className="h-3.5 w-3.5" /> {e.acceptedAttachmentCount}
        </span>
      ) : (
        <span className="text-slate-400">—</span>
      ),
    matching: <StatusPill value={e.matchOutcome} />,
    actions: (
      <Button
        variant="outline"
        size="small"
        className="text-xs"
        onClick={(ev) => {
          ev.stopPropagation();
          openEmail(e.incomingEmailId);
        }}
        aria-label={`View email from ${e.fromAddress || "sender"}`}
      >
        <Eye className="h-3.5 w-3.5" /> View
      </Button>
    ),
  }));

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Outstanding Receivables"
        tagline="Received emails"
        title="Incoming Client Emails"
        subtitle="Client replies to sent invoices, retrieved from the AR mailbox over IMAP."
      />
      <InboxTabs />

      <MailboxStatusPanel status={mailbox.status} loading={mailbox.loading} error={mailbox.error} onReload={mailbox.reload} onSynced={refreshAll} />

      <StatTileGrid columns={5}>
        <StatTile label="Total AR Replies" value={totalReplies ?? "—"} icon={Inbox} hint="Excludes ignored messages" />
        <StatTile
          label="Payment Completed"
          value={overview.loading ? "…" : countText(classCounts.counts.PAYMENT_COMPLETED || 0, classCounts.complete)}
          icon={CheckCircle2}
          iconClass="bg-emerald-50 text-emerald-700"
          hint={classCounts.complete ? "Classified replies" : `Within the newest ${LIST_LIMIT}`}
        />
        <StatTile
          label="Payment Not Completed"
          value={overview.loading ? "…" : countText(classCounts.counts.PAYMENT_NOT_COMPLETED || 0, classCounts.complete)}
          icon={XCircle}
          iconClass="bg-amber-50 text-amber-700"
          hint={classCounts.complete ? "Classified replies" : `Within the newest ${LIST_LIMIT}`}
        />
        <StatTile
          label="Manual Review"
          value={statusCounts ? statusCounts.MANUAL_REVIEW ?? 0 : "—"}
          icon={ClipboardList}
          variant={(statusCounts?.MANUAL_REVIEW || 0) > 0 ? "warning" : "default"}
          iconClass="bg-amber-50 text-amber-700"
          hint="Needs a Finance decision"
        />
        <StatTile
          label="Processing Failed"
          value={statusCounts ? statusCounts.FAILED ?? 0 : "—"}
          icon={AlertOctagon}
          variant={(statusCounts?.FAILED || 0) > 0 ? "danger" : "default"}
          iconClass="bg-red-50 text-red-700"
          hint="Can be retried or reviewed"
        />
      </StatTileGrid>

      <RegisterCard
        title="Client Replies"
        subtitle="Newest first. Search applies to the records loaded for the selected filter."
        wideToolbar
        toolbar={
          <>
            <label className="flex items-center gap-1.5 whitespace-nowrap text-xs text-slate-600">
              <input
                type="checkbox"
                className="h-3.5 w-3.5 rounded border-slate-300"
                checked={showIgnored}
                onChange={(e) => {
                  setShowIgnored(e.target.checked);
                  if (!e.target.checked && filterKey === "IGNORED") selectFilter("ALL");
                }}
              />
              Show ignored
            </label>
            <div className="w-full sm:w-72">
              <SearchInput
                value={query}
                onChange={(v) => {
                  setQuery(typeof v === "string" ? v : v?.target?.value ?? "");
                  setPage(1);
                }}
                placeholder="Search sender, invoice or subject"
              />
            </div>
            {(query || filterKey !== "ALL") && (
              <ARClearFiltersButton
                onClick={() => {
                  setQuery("");
                  selectFilter("ALL");
                }}
              />
            )}
          </>
        }
        tabs={{
          label: "Filter client replies",
          loading: false,
          items: filters.map((f) => ({
            key: f.key,
            label: f.label,
            active: f.key === activeFilter.key,
            value:
              f.key === activeFilter.key
                ? source.loading
                  ? "…"
                  : source.rows.length >= LIST_LIMIT
                    ? `${LIST_LIMIT}+`
                    : source.rows.length
                : f.key === "ALL" && !overview.loading
                  ? countText(overview.rows.length, overview.rows.length < LIST_LIMIT)
                  : "·",
            onClick: () => selectFilter(f.key),
          })),
        }}
        footer={<Pagination currentPage={page} totalPages={totalPages} onPrevious={() => setPage((p) => Math.max(1, p - 1))} onNext={() => setPage((p) => Math.min(totalPages, p + 1))} />}
      >
        {source.error ? (
          <ErrorBanner message={source.error} onRetry={() => (activeFilter.key === "ALL" ? loadOverview() : loadFiltered(activeFilter))} />
        ) : (
          <>
            <CapNotice shown={source.rows.length} limit={LIST_LIMIT} />
            <ARTable
              headers={HEADERS}
              columns={COLUMNS}
              rows={tableRows}
              loading={source.loading}
              bare
              emptyMessage={query ? "No reply matches the search." : activeFilter.key === "ALL" ? "No client replies have been received yet." : `No replies in "${activeFilter.label}".`}
            />
          </>
        )}
      </RegisterCard>

      <SidePanel
        open={Boolean(selectedId)}
        onClose={closeEmail}
        title={detail.email?.subject || (detail.loading ? "Loading email…" : "Email")}
        subtitle={detail.email ? detail.email.fromAddress : null}
        badge={
          detail.email && (
            <>
              <StatusPill value={detail.email.processingStatus} />
              <StatusPill value={detail.email.classification} />
            </>
          )
        }
      >
        {detail.loading && !detail.email ? (
          <SkeletonRows rows={6} />
        ) : detail.error ? (
          <ErrorBanner message={detail.error} onRetry={detail.reload} />
        ) : detail.email ? (
          <EmailDetailBody
            email={detail.email}
            onUpdated={async (updated) => {
              if (updated) detail.setEmail(updated);
              await Promise.all([loadOverview(), loadFiltered(activeFilter), mailbox.reload()]);
            }}
          />
        ) : null}
      </SidePanel>
    </div>
  );
}
