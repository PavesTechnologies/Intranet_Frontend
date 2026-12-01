import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  RefreshCw,
  Info,
  MessageSquareQuote,
  Mail,
  Paperclip,
  FileText,
  UserCheck,
  SlidersHorizontal,
  StickyNote,
  FolderUp,
  History,
  CheckCircle2,
  ShieldCheck,
  Send,
  Archive,
  AlertTriangle,
  Upload,
} from "lucide-react";

import Button from "../../../components/Button/Button";
import ConfirmationModal from "../../../components/confirmation_modal/ConfirmationModal";
import { showStatusToast } from "../../../components/toastfy/toast";
import { ConsoleHeader } from "../components/receivables/ConsoleUI";
import { StatusPill, Section, Field, ErrorBanner, SkeletonRows, AttachmentList, INBOX_PATHS } from "../components/inbox/InboxUI";
import { InvoiceRefFields, OriginalEmail, SentEmailSummary } from "../components/inbox/EmailDetail";
import useInboxRoles from "../components/inbox/useInboxRoles";
import { formatDisplayDateTime } from "../utils/format";
import {
  getCustomerIssue,
  listCustomerIssues,
  assignCustomerIssue,
  updateCustomerIssue,
  addCustomerIssueNote,
  uploadCustomerIssueDocument,
  recordCustomerIssueResolution,
  approveCustomerIssueResolution,
  sendCustomerIssueResponse,
  closeCustomerIssue,
  fetchEmailAttachment,
  fetchIssueDocument,
  getErrorMessage,
  label,
  eventLabel,
  ISSUE_STATUS,
  INVESTIGATION_STATUSES,
  ISSUE_PRIORITIES,
  ISSUE_CATEGORIES,
  RESOLUTION_STATUS,
} from "../services/incomingEmailService";

const inputClass =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-slate-50 disabled:text-slate-400";

const shortId = (id) => (id ? String(id).slice(0, 8).toUpperCase() : "—");

function Counter({ value, max }) {
  return <p className={`text-right text-[11px] ${value.length > max ? "text-red-600" : "text-slate-400"}`}>{value.length}/{max}</p>;
}

function Step({ number, title, state, children }) {
  const tone = {
    done: "border-emerald-500 bg-emerald-500 text-white",
    current: "border-[#0A0082] bg-white text-[#0A0082]",
    pending: "border-slate-300 bg-white text-slate-400",
  }[state];
  return (
    <li className="relative pl-10">
      <span className={`absolute left-0 top-0 flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold ${tone}`}>
        {state === "done" ? <CheckCircle2 className="h-4 w-4" /> : number}
      </span>
      <h4 className="text-sm font-semibold text-slate-800">{title}</h4>
      <div className="mt-2">{children}</div>
    </li>
  );
}

export default function CustomerIssueDetail() {
  const { issueId } = useParams();
  const roles = useInboxRoles();

  const [state, setState] = useState({ data: null, loading: true, error: null });
  const reqRef = useRef(0);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(null); // name of the running action

  const load = useCallback(async () => {
    const req = ++reqRef.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await getCustomerIssue(issueId);
      if (req === reqRef.current) setState({ data, loading: false, error: null });
    } catch (err) {
      if (req === reqRef.current) setState({ data: null, loading: false, error: getErrorMessage(err, "The customer issue could not be loaded.") });
    }
  }, [issueId]);

  useEffect(() => {
    load();
  }, [load]);

  /** Runs one backend action at a time; the response is the updated issue. */
  const run = async (name, action, successMessage) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(name);
    try {
      const data = await action();
      if (data) setState({ data, loading: false, error: null });
      if (successMessage) showStatusToast(successMessage, "success");
      return true;
    } catch (err) {
      showStatusToast(getErrorMessage(err, "The action could not be completed."), "error");
      return false;
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  /* ------------------------------ form state ------------------------------ */
  const d = state.data;
  const issue = d?.issue;
  const closed = issue?.status === ISSUE_STATUS.CLOSED;
  const responseSent = issue?.resolutionStatus === RESOLUTION_STATUS.RESPONSE_SENT;

  const [assignTarget, setAssignTarget] = useState("");
  const [assignNote, setAssignNote] = useState("");
  const [knownAssignees, setKnownAssignees] = useState([]);
  const [statusForm, setStatusForm] = useState({ status: "", priority: "", category: "", note: "" });
  const [noteText, setNoteText] = useState("");
  const [docFile, setDocFile] = useState(null);
  const [docInclude, setDocInclude] = useState(false);
  const fileInputRef = useRef(null);
  const [resolutionText, setResolutionText] = useState("");
  const [closeNote, setCloseNote] = useState("");
  const [confirm, setConfirm] = useState(null); // "send" | "close" | "approve" | "resolution"
  const [sendOutcome, setSendOutcome] = useState(null);

  // Keep forms in step with the server copy after every load/action.
  useEffect(() => {
    if (!issue) return;
    setStatusForm({ status: issue.status, priority: issue.priority || "", category: issue.category || "", note: "" });
    setResolutionText(d.resolutionText || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue?.status, issue?.priority, issue?.category, d?.resolutionText]);

  // Assignee choices: the signed-in user and users already assigned to issues (real backend data only).
  useEffect(() => {
    let live = true;
    listCustomerIssues()
      .then((rows) => {
        if (!live) return;
        const map = new Map();
        rows.forEach((r) => r.assignedToUserId != null && r.assignedToName && map.set(String(r.assignedToUserId), r.assignedToName));
        setKnownAssignees([...map.entries()].map(([id, name]) => ({ id, name })));
      })
      .catch(() => live && setKnownAssignees([]));
    return () => {
      live = false;
    };
  }, []);

  const assigneeOptions = useMemo(() => {
    const options = [];
    if (roles.userId != null && roles.displayName) options.push({ id: String(roles.userId), name: roles.displayName, self: true });
    knownAssignees.forEach((a) => !options.some((o) => o.id === a.id) && options.push(a));
    return options;
  }, [knownAssignees, roles.userId, roles.displayName]);

  const notes = useMemo(() => (d?.history || []).filter((e) => e.eventType === "NOTE_ADDED"), [d?.history]);
  const deliveryEvents = useMemo(() => (d?.history || []).filter((e) => e.eventType === "RESPONSE_SENT" || e.eventType === "RESPONSE_FAILED"), [d?.history]);
  const responseDocs = useMemo(() => (d?.documents || []).filter((doc) => doc.includeInResponse), [d?.documents]);

  if (state.loading && !d) {
    return (
      <div className="space-y-4">
        <SkeletonRows rows={8} />
      </div>
    );
  }
  if (state.error && !d) {
    return (
      <div className="space-y-4">
        <Link to={INBOX_PATHS.issues} className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:underline">
          <ArrowLeft className="h-4 w-4" /> Customer Issues
        </Link>
        <ErrorBanner message={state.error} onRetry={load} />
      </div>
    );
  }
  if (!d) return null;

  /* ------------------------------ derived rules ------------------------------ */
  // Mirrors CustomerIssueService; the backend re-checks every rule.
  const canEdit = roles.isFinance && !closed;
  const canRecord = canEdit && !responseSent;
  const awaitingApproval = issue.resolutionStatus === RESOLUTION_STATUS.RESOLUTION_DRAFT;
  const ownResolution = roles.isCurrentActor(d.resolutionRecordedBy);
  const canApprove = roles.isManager && !closed && awaitingApproval;
  const canSend = roles.isFinance && !closed && (issue.resolutionStatus === RESOLUTION_STATUS.RESOLUTION_APPROVED || issue.resolutionStatus === RESOLUTION_STATUS.DELIVERY_FAILED);
  const closeNeedsNote = !responseSent;

  const resolutionRecorded = issue.resolutionStatus !== RESOLUTION_STATUS.NONE;
  const stepState = {
    record: resolutionRecorded ? "done" : "current",
    approve: !resolutionRecorded ? "pending" : awaitingApproval ? "current" : "done",
    send: responseSent ? "done" : canSend ? "current" : "pending",
    close: closed ? "done" : responseSent ? "current" : "pending",
  };

  const statusChanged = statusForm.status && statusForm.status !== issue.status;
  const priorityChanged = statusForm.priority && statusForm.priority !== issue.priority;
  const categoryChanged = statusForm.category && statusForm.category !== issue.category;

  /* ------------------------------ actions ------------------------------ */
  const doAssign = async () => {
    const target = assigneeOptions.find((o) => o.id === assignTarget);
    if (!target) return showStatusToast("Choose who the issue is assigned to.", "error");
    const ok = await run("assign", () => assignCustomerIssue(issueId, { assigneeUserId: target.id, assigneeName: target.name, note: assignNote }), `Issue assigned to ${target.name}.`);
    if (ok) {
      setAssignTarget("");
      setAssignNote("");
    }
  };

  const doUpdate = () => {
    if (!statusChanged && !priorityChanged && !categoryChanged) return showStatusToast("Change the status, priority or category first.", "info");
    return run(
      "update",
      () =>
        updateCustomerIssue(issueId, {
          status: statusChanged ? statusForm.status : null,
          priority: priorityChanged ? statusForm.priority : null,
          category: categoryChanged ? statusForm.category : null,
          note: statusForm.note,
        }),
      "Issue updated."
    );
  };

  const doAddNote = async () => {
    if (!noteText.trim()) return showStatusToast("Write the note first.", "error");
    if (noteText.length > 4000) return showStatusToast("A note can be at most 4000 characters.", "error");
    if (await run("note", () => addCustomerIssueNote(issueId, noteText), "Note added.")) setNoteText("");
  };

  const doUpload = async () => {
    if (!docFile) return showStatusToast("Select a file to upload.", "error");
    const ok = await run("upload", () => uploadCustomerIssueDocument(issueId, docFile, docInclude), `Document ${docFile.name} uploaded.`);
    if (ok) {
      setDocFile(null);
      setDocInclude(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const doRecordResolution = async () => {
    setConfirm(null);
    await run("resolution", () => recordCustomerIssueResolution(issueId, resolutionText), d.approvalRequired ? "Resolution recorded; awaiting Finance Manager approval." : "Resolution recorded.");
  };

  const requestRecordResolution = () => {
    if (!resolutionText.trim()) return showStatusToast("Enter the resolution.", "error");
    if (resolutionText.length > 4000) return showStatusToast("The resolution can be at most 4000 characters.", "error");
    // Revising an approved resolution sends it back for approval — confirm that first.
    if (issue.resolutionStatus === RESOLUTION_STATUS.RESOLUTION_APPROVED || issue.resolutionStatus === RESOLUTION_STATUS.DELIVERY_FAILED) {
      return setConfirm("resolution");
    }
    return doRecordResolution();
  };

  const doApprove = async () => {
    if (await run("approve", () => approveCustomerIssueResolution(issueId), "Resolution approved.")) setConfirm(null);
  };

  const doSend = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy("send");
    try {
      const { sent, message, detail } = await sendCustomerIssueResponse(issueId);
      if (detail) setState({ data: detail, loading: false, error: null });
      setSendOutcome({ sent, message });
      showStatusToast(message || (sent ? "Resolution sent to the client." : "The resolution could not be sent."), sent ? "success" : "error");
      setConfirm(null);
    } catch (err) {
      const message = getErrorMessage(err, "The resolution email could not be sent.");
      setSendOutcome({ sent: false, message });
      showStatusToast(message, "error");
      setConfirm(null);
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const doClose = async () => {
    if (closeNeedsNote && !closeNote.trim()) return showStatusToast("No resolution was sent to the client — give a reason to close the issue.", "error");
    if (await run("close", () => closeCustomerIssue(issueId, closeNote), "Issue closed.")) {
      setConfirm(null);
      setCloseNote("");
    }
  };

  return (
    <div className="space-y-5">
      <Link to={INBOX_PATHS.issues} className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:underline">
        <ArrowLeft className="h-4 w-4" /> Customer Issues
      </Link>

      <ConsoleHeader
        eyebrow="Customer Issue"
        tagline={d.invoice?.clientName || undefined}
        title={`Issue ${shortId(issue.customerIssueId)}${issue.invoiceNumber ? ` · ${issue.invoiceNumber}` : ""}`}
        subtitle={
          <span className="flex flex-wrap items-center gap-1.5">
            <StatusPill value={issue.status} />
            <StatusPill value={issue.resolutionStatus} />
            <StatusPill value={issue.priority} text={issue.priority ? `${label(issue.priority)} priority` : null} />
          </span>
        }
        actions={
          <Button variant="outline" size="small" className="text-xs" onClick={load} disabled={state.loading || Boolean(busy)}>
            <RefreshCw className={`h-3.5 w-3.5 ${state.loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        }
      />

      {state.error && <ErrorBanner message={state.error} onRetry={load} />}
      {closed && (
        <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-100 p-3 text-sm text-slate-700">
          <Archive className="mt-0.5 h-4 w-4 flex-shrink-0" />
          Closed {formatDisplayDateTime(d.closedAt)}{d.closedBy ? ` by ${d.closedBy}` : ""}. Only internal notes can still be added.
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        {/* ------------------------------ main column ------------------------------ */}
        <div className="space-y-5 lg:col-span-2">
          <Section title="Issue Information" icon={Info}>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="Issue ID"><span className="font-mono text-xs">{issue.customerIssueId}</span></Field>
              <Field label="Category">{label(issue.category)}</Field>
              <Field label="Priority"><StatusPill value={issue.priority} /></Field>
              <Field label="Issue status"><StatusPill value={issue.status} /></Field>
              <Field label="Resolution status"><StatusPill value={issue.resolutionStatus} /></Field>
              <Field label="Assigned to">{issue.assignedToName || "Unassigned"}</Field>
              <Field label="Received">{formatDisplayDateTime(issue.createdAt)}</Field>
              <Field label="Last updated">{formatDisplayDateTime(issue.updatedAt)}</Field>
            </dl>
          </Section>

          <Section title="Customer-Reported Reason" icon={MessageSquareQuote}>
            <p className="whitespace-pre-wrap text-sm text-slate-800">{d.reportedReason || "The client did not state a reason."}</p>
          </Section>

          <Section title="Original Client Email" icon={Mail}>
            <OriginalEmail emailId={d.email?.incomingEmailId} showAttachments={false} />
          </Section>

          <Section title="Original Attachments" icon={Paperclip}>
            <AttachmentList
              items={d.clientAttachments}
              fetchFile={(a) => fetchEmailAttachment(d.email?.incomingEmailId, a)}
              emptyMessage="The client attached no files."
            />
          </Section>

          {/* Resolution: client-facing, kept apart from internal notes. */}
          <Section title="Resolution & Client Response" icon={CheckCircle2}>
            <ol className="space-y-6">
              <Step number={1} title="Record resolution" state={stepState.record}>
                <p className="mb-2 text-xs text-slate-500">This text is sent to the client. Internal findings belong in the notes.</p>
                <label htmlFor="resolution-text" className="sr-only">Resolution</label>
                <textarea
                  id="resolution-text"
                  rows={5}
                  value={resolutionText}
                  onChange={(e) => setResolutionText(e.target.value)}
                  disabled={!canRecord || Boolean(busy)}
                  className={inputClass}
                  placeholder="Explain how the client's issue was resolved, and refer to any supporting documents included in the response."
                  aria-describedby="resolution-meta"
                />
                <Counter value={resolutionText} max={4000} />
                <div id="resolution-meta" className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-slate-500">
                    {d.resolutionRecordedAt ? `Recorded ${formatDisplayDateTime(d.resolutionRecordedAt)} by ${d.resolutionRecordedBy || "—"}` : "No resolution recorded yet."}
                    {responseDocs.length > 0 && ` · ${responseDocs.length} supporting document(s) will be attached.`}
                  </p>
                  {canRecord && (
                    <Button variant="primary" size="small" className="text-xs" onClick={requestRecordResolution} disabled={Boolean(busy)}>
                      {busy === "resolution" ? "Saving..." : d.resolutionText ? "Revise Resolution" : "Record Resolution"}
                    </Button>
                  )}
                </div>
              </Step>

              <Step number={2} title="Finance Manager approval" state={stepState.approve}>
                {!d.approvalRequired ? (
                  <p className="text-xs text-slate-500">Approval is not required by the current configuration.</p>
                ) : d.resolutionApprovedAt ? (
                  <p className="text-xs text-emerald-700">Approved {formatDisplayDateTime(d.resolutionApprovedAt)} by {d.resolutionApprovedBy || "—"}.</p>
                ) : awaitingApproval ? (
                  <div className="space-y-2">
                    <p className="text-xs text-amber-700">Awaiting Finance Manager approval.</p>
                    {canApprove && (
                      <>
                        {ownResolution && (
                          <p className="text-xs text-slate-600">You recorded this resolution, so another Finance Manager must approve it.</p>
                        )}
                        <Button variant="primary" size="small" className="text-xs" onClick={() => setConfirm("approve")} disabled={Boolean(busy) || ownResolution}>
                          <ShieldCheck className="h-3.5 w-3.5" /> Approve Resolution
                        </Button>
                      </>
                    )}
                    {!roles.isManager && <p className="text-[11px] text-slate-500">Only a Finance Manager can approve a resolution.</p>}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">Record a resolution first.</p>
                )}
              </Step>

              <Step number={3} title="Send resolution email" state={stepState.send}>
                <div className="space-y-2">
                  {canSend && (
                    <Button variant="primary" size="small" className="text-xs" onClick={() => setConfirm("send")} disabled={Boolean(busy)}>
                      <Send className="h-3.5 w-3.5" />
                      {issue.resolutionStatus === RESOLUTION_STATUS.DELIVERY_FAILED ? "Send Resolution Email Again" : "Send Resolution Email"}
                    </Button>
                  )}
                  {!canSend && !responseSent && <p className="text-xs text-slate-500">Available once the resolution is recorded{d.approvalRequired ? " and approved" : ""}.</p>}
                  {sendOutcome && (
                    <p className={`rounded-md border px-3 py-2 text-xs font-medium ${sendOutcome.sent ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`} role="status">
                      {sendOutcome.message}
                    </p>
                  )}
                  <dl className="grid grid-cols-2 gap-3 rounded-md bg-slate-50 p-3 sm:grid-cols-4">
                    <Field label="Delivery status"><StatusPill value={issue.resolutionStatus} /></Field>
                    <Field label="Recipient">{d.responseRecipient || d.email?.fromAddress || "—"}</Field>
                    <Field label="Sent">{formatDisplayDateTime(d.responseSentAt)}</Field>
                    <Field label="Attempts">{d.responseAttempts}</Field>
                    {d.responseFailureReason && <Field label="Failure" wide><span className="text-red-600">{d.responseFailureReason}</span></Field>}
                  </dl>
                  {deliveryEvents.length > 0 && (
                    <ul className="space-y-1 text-xs">
                      {deliveryEvents.map((e, i) => (
                        <li key={i} className="flex flex-wrap justify-between gap-2 rounded border border-slate-100 px-2 py-1">
                          <span className={e.eventType === "RESPONSE_FAILED" ? "text-red-700" : "text-emerald-700"}>{e.note || eventLabel(e.eventType)}</span>
                          <span className="text-slate-500">{formatDisplayDateTime(e.occurredAt)}{e.actorName ? ` · ${e.actorName}` : ""}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Step>

              <Step number={4} title="Close issue" state={stepState.close}>
                {closed ? (
                  <p className="text-xs text-slate-600">Closed {formatDisplayDateTime(d.closedAt)}{d.closedBy ? ` by ${d.closedBy}` : ""}.</p>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs text-slate-500">
                      {responseSent ? "The resolution was sent. Close the issue when no further follow-up is needed." : "No resolution was sent to the client — closing requires a reason."}
                    </p>
                    {roles.isFinance && (
                      <Button variant="outline" size="small" className="text-xs" onClick={() => setConfirm("close")} disabled={Boolean(busy)}>
                        <Archive className="h-3.5 w-3.5" /> Close Issue
                      </Button>
                    )}
                  </div>
                )}
              </Step>
            </ol>
          </Section>

          <Section title="Investigation History" icon={History}>
            {d.history.length === 0 ? (
              <p className="text-sm text-slate-500">No activity recorded.</p>
            ) : (
              <ol className="space-y-2">
                {d.history.map((e, i) => (
                  <li key={i} className="rounded-lg border border-slate-100 px-3 py-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800">
                        {eventLabel(e.eventType)}
                        {e.fromStatus && e.toStatus && e.fromStatus !== e.toStatus && (
                          <span className="ml-1 font-normal text-slate-500">{label(e.fromStatus)} → {label(e.toStatus)}</span>
                        )}
                      </span>
                      <span className="text-slate-500">{formatDisplayDateTime(e.occurredAt)}{e.actorName ? ` · ${e.actorName}` : ""}</span>
                    </div>
                    {e.note && <p className="mt-0.5 whitespace-pre-wrap text-slate-600">{e.note}</p>}
                  </li>
                ))}
              </ol>
            )}
          </Section>
        </div>

        {/* ------------------------------ side column ------------------------------ */}
        <div className="space-y-5">
          <Section title="Related Invoice" icon={FileText}>
            <InvoiceRefFields invoice={d.invoice} fallbackNumber={issue.invoiceNumber} />
          </Section>

          {d.invoice?.invoiceId && <SentEmailSummary invoiceId={d.invoice.invoiceId} />}

          <Section title="Assignment" icon={UserCheck}>
            <p className="mb-3 text-sm text-slate-700">
              {issue.assignedToName ? <>Assigned to <span className="font-semibold">{issue.assignedToName}</span></> : "Not assigned yet."}
            </p>
            {canEdit && (
              <div className="space-y-2">
                <label htmlFor="assignee" className="text-xs font-semibold text-slate-700">Assign to</label>
                <select id="assignee" value={assignTarget} onChange={(e) => setAssignTarget(e.target.value)} className={inputClass} disabled={Boolean(busy)}>
                  <option value="">Select a Finance user…</option>
                  {assigneeOptions.map((o) => (
                    <option key={o.id} value={o.id}>{o.self ? `Me (${o.name})` : o.name}</option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500">Lists you and Finance users already assigned to issues.</p>
                <textarea rows={2} maxLength={2000} value={assignNote} onChange={(e) => setAssignNote(e.target.value)} placeholder="Note (optional)" className={inputClass} disabled={Boolean(busy)} aria-label="Assignment note" />
                <Button variant="primary" size="small" className="w-full justify-center text-xs" onClick={doAssign} disabled={Boolean(busy) || !assignTarget}>
                  {busy === "assign" ? "Assigning..." : "Assign Issue"}
                </Button>
              </div>
            )}
          </Section>

          <Section title="Status & Priority" icon={SlidersHorizontal}>
            {canEdit ? (
              <div className="space-y-2">
                <label htmlFor="issue-status" className="text-xs font-semibold text-slate-700">Investigation status</label>
                <select
                  id="issue-status"
                  value={statusForm.status}
                  onChange={(e) => setStatusForm((f) => ({ ...f, status: e.target.value }))}
                  className={inputClass}
                  disabled={Boolean(busy) || responseSent}
                >
                  {!INVESTIGATION_STATUSES.includes(issue.status) && <option value={issue.status}>{label(issue.status)} (current)</option>}
                  {INVESTIGATION_STATUSES.map((s) => (
                    <option key={s} value={s}>{label(s)}</option>
                  ))}
                </select>
                {responseSent && <p className="text-[11px] text-slate-500">The resolution was sent; close the issue instead of changing its status.</p>}
                <label htmlFor="issue-priority" className="text-xs font-semibold text-slate-700">Priority</label>
                <select id="issue-priority" value={statusForm.priority} onChange={(e) => setStatusForm((f) => ({ ...f, priority: e.target.value }))} className={inputClass} disabled={Boolean(busy)}>
                  {ISSUE_PRIORITIES.map((p) => (
                    <option key={p} value={p}>{label(p)}</option>
                  ))}
                </select>
                <label htmlFor="issue-category" className="text-xs font-semibold text-slate-700">Category</label>
                <select id="issue-category" value={statusForm.category} onChange={(e) => setStatusForm((f) => ({ ...f, category: e.target.value }))} className={inputClass} disabled={Boolean(busy)}>
                  {ISSUE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{label(c)}</option>
                  ))}
                </select>
                <textarea rows={2} maxLength={2000} value={statusForm.note} onChange={(e) => setStatusForm((f) => ({ ...f, note: e.target.value }))} placeholder="Note (optional)" className={inputClass} disabled={Boolean(busy)} aria-label="Update note" />
                <Button variant="primary" size="small" className="w-full justify-center text-xs" onClick={doUpdate} disabled={Boolean(busy) || (!statusChanged && !priorityChanged && !categoryChanged)}>
                  {busy === "update" ? "Saving..." : "Update Issue"}
                </Button>
              </div>
            ) : (
              <p className="text-sm text-slate-500">{closed ? "The issue is closed." : "You cannot update this issue."}</p>
            )}
          </Section>

          <Section title="Internal Notes" icon={StickyNote}>
            <p className="mb-2 text-[11px] text-slate-500">Visible to Finance only — never sent to the client.</p>
            {notes.length === 0 ? (
              <p className="mb-3 text-sm text-slate-500">No notes yet.</p>
            ) : (
              <ul className="mb-3 space-y-2">
                {notes.map((n, i) => (
                  <li key={i} className="rounded-md border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                    <p className="whitespace-pre-wrap text-slate-800">{n.note}</p>
                    <p className="mt-1 text-slate-500">{n.actorName || "—"} · {formatDisplayDateTime(n.occurredAt)}</p>
                  </li>
                ))}
              </ul>
            )}
            {roles.isFinance && (
              <div className="space-y-1">
                <label htmlFor="note-text" className="sr-only">New internal note</label>
                <textarea id="note-text" rows={3} value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="Add an investigation note" className={inputClass} disabled={Boolean(busy)} />
                <Counter value={noteText} max={4000} />
                <Button variant="outline" size="small" className="w-full justify-center text-xs" onClick={doAddNote} disabled={Boolean(busy) || !noteText.trim()}>
                  {busy === "note" ? "Adding..." : "Add Note"}
                </Button>
              </div>
            )}
          </Section>

          <Section title="Supporting Documents" icon={FolderUp}>
            <AttachmentList
              items={d.documents}
              idKey="documentId"
              fetchFile={(doc) => fetchIssueDocument(issueId, doc)}
              emptyMessage="No documents uploaded."
              renderExtra={(doc) => (
                <p className="text-[11px] text-slate-500">
                  {doc.includeInResponse ? <span className="font-semibold text-emerald-700">Sent with the response</span> : "Internal only"}
                  {doc.uploadedBy ? ` · ${doc.uploadedBy}` : ""}
                  {doc.createdAt ? ` · ${formatDisplayDateTime(doc.createdAt)}` : ""}
                </p>
              )}
            />
            {canEdit && (
              <div className="mt-3 space-y-2 rounded-md border border-dashed border-slate-300 p-3">
                <label htmlFor="doc-file" className="text-xs font-semibold text-slate-700">Upload document</label>
                <input
                  id="doc-file"
                  ref={fileInputRef}
                  type="file"
                  onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                  disabled={Boolean(busy)}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-700"
                />
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={docInclude} onChange={(e) => setDocInclude(e.target.checked)} disabled={Boolean(busy) || responseSent} />
                  Include in the resolution email
                </label>
                {responseSent && <p className="text-[11px] text-slate-500">The response was already sent; new documents stay internal.</p>}
                <Button variant="outline" size="small" className="w-full justify-center text-xs" onClick={doUpload} disabled={Boolean(busy) || !docFile}>
                  <Upload className="h-3.5 w-3.5" /> {busy === "upload" ? "Uploading..." : "Upload"}
                </Button>
              </div>
            )}
          </Section>
        </div>
      </div>

      {/* ------------------------------ confirmations ------------------------------ */}
      <ConfirmationModal
        isOpen={confirm === "send"}
        title="Send resolution email to the client?"
        message="The resolution will be emailed to the client through the existing SMTP service, as a reply in the client's thread."
        confirmText="Send Email"
        variant="primary"
        isLoading={busy === "send"}
        onCancel={() => setConfirm(null)}
        onConfirm={doSend}
      >
        <dl className="max-h-[50vh] space-y-2 overflow-y-auto text-sm">
          <div><dt className="text-xs text-slate-500">Client recipient</dt><dd className="font-medium">{d.email?.fromAddress || "—"}</dd></div>
          <div><dt className="text-xs text-slate-500">Invoice</dt><dd className="font-mono">{issue.invoiceNumber || "—"}</dd></div>
          <div><dt className="text-xs text-slate-500">Replying to</dt><dd>{d.email?.subject || "(no subject)"}</dd></div>
          <div>
            <dt className="text-xs text-slate-500">Resolution</dt>
            <dd className="whitespace-pre-wrap rounded-md bg-slate-50 p-2 text-slate-800">{d.resolutionText}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Attachments</dt>
            <dd>{responseDocs.length ? responseDocs.map((doc) => doc.fileName).join(", ") : "None"}</dd>
          </div>
        </dl>
      </ConfirmationModal>

      <ConfirmationModal
        isOpen={confirm === "approve"}
        title="Approve this resolution?"
        message="Once approved, the resolution can be sent to the client."
        confirmText="Approve"
        variant="primary"
        isLoading={busy === "approve"}
        onCancel={() => setConfirm(null)}
        onConfirm={doApprove}
      >
        <p className="whitespace-pre-wrap rounded-md bg-slate-50 p-2 text-sm text-slate-800">{d.resolutionText}</p>
        <p className="mt-2 text-xs text-slate-500">Recorded by {d.resolutionRecordedBy || "—"}.</p>
      </ConfirmationModal>

      <ConfirmationModal
        isOpen={confirm === "resolution"}
        title="Revise the approved resolution?"
        message={d.approvalRequired ? "Saving a new resolution removes the current approval; a Finance Manager must approve it again before it can be sent." : "The new text replaces the current resolution."}
        confirmText="Save Revision"
        variant="primary"
        isLoading={busy === "resolution"}
        onCancel={() => setConfirm(null)}
        onConfirm={doRecordResolution}
      />

      <ConfirmationModal
        isOpen={confirm === "close"}
        title="Close this issue?"
        message={closeNeedsNote ? "No resolution was sent to the client. Give the reason for closing." : "The issue will be closed. Internal notes can still be added afterwards."}
        confirmText="Close Issue"
        isLoading={busy === "close"}
        onCancel={() => setConfirm(null)}
        onConfirm={doClose}
      >
        <label htmlFor="close-note" className="text-xs font-semibold text-slate-700">
          {closeNeedsNote ? "Reason (required)" : "Note (optional)"}
        </label>
        <textarea id="close-note" rows={3} maxLength={2000} value={closeNote} onChange={(e) => setCloseNote(e.target.value)} className={inputClass} aria-required={closeNeedsNote} />
        {closeNeedsNote && !closeNote.trim() && (
          <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-700"><AlertTriangle className="h-3 w-3" /> A reason is required.</p>
        )}
      </ConfirmationModal>
    </div>
  );
}
