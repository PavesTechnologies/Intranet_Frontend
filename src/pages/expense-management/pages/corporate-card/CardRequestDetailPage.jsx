import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, CreditCard, UserCheck, XCircle } from "lucide-react";
import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import Button from "@/components/Button/Button";
import LoadingSpinner from "@/components/LoadingSpinner";
import Modal from "@/components/Modal/modal";
import FormTextArea from "@/components/forms/FormTextArea";
import { showStatusToast } from "@/components/toastfy/toast";
import { useAuth } from "@/contexts/AuthContext";
import { useQueryClient } from "@tanstack/react-query";
import {
  corporateCardApi,
  errorMessage,
  formatCardDate,
  MANAGER_CARD_REQUESTS_KEY,
  withoutReference,
} from "@/pages/expense-management/api/corporateCardApi";
import EmployeeLabel from "@/pages/expense-management/approval-engine/components/EmployeeLabel";
import { CARD_REQUEST_KIND_LABELS } from "@/pages/expense-management/approval-engine/components/CardRequestDetailsModal";
import TripCardRequestPanel from "@/pages/expense-management/components/expense-reports/TripCardRequestPanel";
import DeclineCardRequestModal from "@/pages/expense-management/pages/masters/DeclineCardRequestModal";
import CardRequestWorkflowStepper from "./components/CardRequestWorkflowStepper";
import CardAccountSummary from "./components/CardAccountSummary";
import CardLineItems from "./components/CardLineItems";
import { cardFigures, cardStage, cardStatusPill } from "./cardRequestFigures";

const APPROVALS_PATH = "/expense-management/approvals";
const FINANCE_PATH = "/expense-management/finance";
const CORPORATE_CARDS_PATH = "/expense-management/corporate-cards";
const FINANCE_ROLES = ["Finance", "FINANCE", "FINANCE_EXECUTIVE", "Finance_Executive", "Admin", "ADMIN"];

/** Opens Corporate Cards with this request's assign dialog filled in (same link as Finance's list). */
const assignLink = (r) =>
  r.kind === "UPCOMING_TRIP" || !r.tripId
    ? `${CORPORATE_CARDS_PATH}?cardRequestId=${encodeURIComponent(r.requestId)}`
    : `${CORPORATE_CARDS_PATH}?cardRequestFor=${encodeURIComponent(r.employeeId)}&tripType=${encodeURIComponent(r.kind)}&tripId=${encodeURIComponent(r.tripId)}`;

const requestNumber = (id) => `CARD-${String(id || "").toUpperCase()}`;

const tripDates = (d) =>
  d.startDate || d.endDate ? `${formatCardDate(d.startDate)} → ${formatCardDate(d.endDate)}` : "—";

function Fact({ label, children, wide = false }) {
  return (
    <div className={`min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
      <dt className="text-[11px] font-medium text-gray-400">{label}</dt>
      <dd className="mt-0.5 text-sm text-gray-800">{children}</dd>
    </div>
  );
}

/**
 * A company card request on its own page, laid out like the cash advance: header, details, the card's story, a 7-stage
 * lifecycle, every line item charged on the card (each approved or sent back), the decision for whoever must act
 * (reporting manager: approve / reject; Finance: assign a card / decline) and a card summary beside it.
 * Opened from Approvals, or from Finance with ?from=finance (the back link returns there).
 */
export default function CardRequestDetailPage() {
  const { requestId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, hasRole } = useAuth();
  const fromFinance = searchParams.get("from") === "finance";
  const backPath = fromFinance ? FINANCE_PATH : APPROVALS_PATH;
  const backLabel = fromFinance ? "Back to Finance" : "Back to Approvals";

  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await corporateCardApi.requestDetails(requestId);
      setDetails(data);
      setLoadError("");
    } catch (err) {
      setLoadError(errorMessage(err, "Card request not found."));
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    load();
  }, [load]);

  const decided = () => {
    queryClient.invalidateQueries({ queryKey: MANAGER_CARD_REQUESTS_KEY });
    load();
  };

  const breadcrumbs = [
    { label: "Expense Management", to: "/expense-management/dashboard" },
    { label: fromFinance ? "Finance" : "Approvals", to: backPath },
    { label: "Details" },
  ];

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <LoadingSpinner />
      </div>
    );
  }

  if (!details) {
    return (
      <div className="space-y-4">
        <Breadcrumb items={breadcrumbs} />
        <div className="rounded-xl border border-gray-200 bg-white p-6 text-center shadow-sm">
          <p className="text-sm text-gray-700">{loadError || "Card request not found."}</p>
          <Button variant="outline" onClick={() => navigate(backPath)} className="mt-4 text-xs">{backLabel}</Button>
        </div>
      </div>
    );
  }

  const figures = cardFigures(details);
  const stage = cardStage(details, figures);
  const pill = cardStatusPill(details, figures);
  const isOwner = !!user?.employeeId && user.employeeId === details.employeeId;
  const isFinance = hasRole(FINANCE_ROLES);
  const financeCanAct = isFinance && !isOwner && details.waitingForCard && details.stage === "PENDING_FINANCE";
  const title = withoutReference(details.title) || "Corporate card";

  const approve = async () => {
    try {
      setBusy(true);
      await corporateCardApi.approveRequest(details.requestId);
      showStatusToast(`Approved. Finance has been asked to assign a card to ${details.employeeName}.`, "success");
      decided();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not approve the request."), "error", 8000);
    } finally {
      setBusy(false);
    }
  };

  const reject = async (ev) => {
    ev.preventDefault();
    if (!reason.trim()) {
      setReasonError("Say why, so the employee knows what to do next.");
      return;
    }
    try {
      setBusy(true);
      await corporateCardApi.rejectRequest(details.requestId, reason.trim());
      showStatusToast(`Request rejected. ${details.employeeName} has been told why.`, "success");
      setRejecting(false);
      decided();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not reject the request."), "error", 8000);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Breadcrumb items={breadcrumbs} />

      {/* Header: what this request is and where it stands */}
      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0A0082]/10 text-[#0A0082]">
            <CreditCard size={20} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Corporate Card</p>
            <h1 className="truncate text-lg font-bold text-[#0a174e]">{title}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${pill.cls}`}>{pill.text}</span>
              <span className="font-mono text-[11px] text-gray-400">{requestNumber(details.requestId)}</span>
            </div>
          </div>
        </div>
        <Button variant="outline" onClick={() => navigate(backPath)} className="shrink-0 text-xs">
          <ArrowLeft size={13} className="mr-1.5" /> {backLabel}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 text-xs lg:col-span-2">
          <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <h3 className="mb-3 text-sm font-bold text-[#0a174e]">Details</h3>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <Fact label="Employee">
                <span className="font-semibold"><EmployeeLabel employeeId={details.employeeId} showIdSubtext /></span>
              </Fact>
              <Fact label="Request for"><span className="font-semibold">{CARD_REQUEST_KIND_LABELS[details.kind] || "Trip"}</span></Fact>
              <Fact label="Trip dates">{tripDates(details)}</Fact>
              <Fact label="Card needed by">{details.neededByDate ? formatCardDate(details.neededByDate) : "—"}</Fact>
              <Fact label="Expenses to be submitted by">{details.settlementDueDate ? formatCardDate(details.settlementDueDate) : "—"}</Fact>
              <Fact label="Asked on">{details.requestedAt ? formatCardDate(String(details.requestedAt).slice(0, 10)) : "—"}</Fact>
              <Fact label="Request #"><span className="break-all font-mono text-xs text-[#0A0082]">{requestNumber(details.requestId)}</span></Fact>
              {details.tripId && (
                <Fact label="Linked trip">
                  {details.kind === "CASH_ADVANCE" ? (
                    <button type="button" className="text-left font-semibold text-[#0A0082] hover:underline"
                      onClick={() => navigate(`/expense-management/approvals/cash-advance/${details.tripId}`)}>
                      {details.title}
                    </button>
                  ) : (
                    <span className="font-semibold">{details.title}</span>
                  )}
                </Fact>
              )}
              <Fact label="Purpose / business justification" wide>
                <span className="whitespace-pre-line leading-relaxed">{details.note || "No justification provided."}</span>
              </Fact>
              {details.stageNote && (
                <Fact label={details.stage === "MANAGER_REJECTED" || details.stage === "FINANCE_DECLINED" ? "Reason given" : "Approver's note"} wide>
                  <span className="text-gray-700">{details.stageNote}</span>
                </Fact>
              )}
            </dl>
          </section>

          <TripCardRequestPanel status={details} viewer={isOwner ? "owner" : "reviewer"} />

          <CardRequestWorkflowStepper stage={stage} />

          <CardLineItems details={details} figures={figures} canReview={!isOwner} onChanged={load} />

          {/* The decision for whoever must act now */}
          {details.canDecide && (
            <section className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 shadow-sm">
              <h3 className="text-sm font-bold text-[#0a174e]">Your approval</h3>
              <p className="mt-1 text-xs text-gray-600">
                Approve to send the request to Finance, who will assign a card with a spending limit. Reject with a reason to send it back.
              </p>
              <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" disabled={busy} onClick={() => { setRejecting(true); setReason(""); setReasonError(""); }}>
                  <XCircle size={14} className="mr-1.5 text-rose-600" /> Reject
                </Button>
                <Button type="button" variant="primary" loading={busy} loadingText="Approving..." disabled={busy} onClick={approve}>
                  <CheckCircle2 size={14} className="mr-1.5" /> Approve
                </Button>
              </div>
            </section>
          )}

          {financeCanAct && (
            <section className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 shadow-sm">
              <h3 className="text-sm font-bold text-[#0a174e]">Finance action</h3>
              <p className="mt-1 text-xs text-gray-600">
                Approved by the manager. Assign a card (the spending limit is pre-filled with the amount needed), or decline with a reason; the employee is told.
              </p>
              <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={() => setDeclining(true)}>
                  <XCircle size={14} className="mr-1.5 text-rose-600" /> Decline
                </Button>
                <Button type="button" variant="primary" onClick={() => navigate(assignLink(details))}>
                  <UserCheck size={14} className="mr-1.5" /> Assign a card
                </Button>
              </div>
            </section>
          )}
        </div>

        <div className="lg:sticky lg:top-4 lg:self-start">
          <CardAccountSummary details={details} figures={figures} />
        </div>
      </div>

      {rejecting && (
        <Modal
          isOpen
          onClose={() => !busy && setRejecting(false)}
          title="Reject company card request"
          subtitle={`${details.employeeName} · ${title}`}
          size="md"
          fullScreenMobile
          closeOnBackdrop={false}
          footer={
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setRejecting(false)} disabled={busy} className="w-full sm:w-auto">Cancel</Button>
              <Button type="submit" form="reject-card-request-page-form" variant="primary" loading={busy} loadingText="Rejecting..." disabled={busy} className="w-full sm:w-auto">
                Reject request
              </Button>
            </div>
          }
        >
          <form id="reject-card-request-page-form" onSubmit={reject} className="space-y-3 py-2 text-sm text-gray-600">
            <p>The request will not go to Finance. {details.employeeName} will see your reason and can ask again.</p>
            <FormTextArea
              label="Reason"
              name="reason"
              value={reason}
              onChange={(e) => { setReason(e.target.value); setReasonError(""); }}
              maxLength={500}
              requiredMark
              error={reasonError}
              disabled={busy}
              placeholder="e.g. Trip dates are not confirmed yet"
            />
          </form>
        </Modal>
      )}

      {declining && (
        <DeclineCardRequestModal
          request={details}
          onClose={() => setDeclining(false)}
          onDeclined={() => { setDeclining(false); load(); }}
        />
      )}
    </div>
  );
}
