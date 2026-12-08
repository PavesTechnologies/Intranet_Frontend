import React, { useEffect, useState } from "react";
import { Keyboard, Sparkles } from "lucide-react";
import Modal from "@/components/Modal/modal";
import Button from "@/components/Button/Button";
import FormSelect from "@/components/forms/FormSelect";
import { showStatusToast } from "@/components/toastfy/toast";
import { fileInputClass } from "@/pages/expense-management/components/common/fileInputClass";
import {
  LATE_REASON_OPTIONS,
  errorMessage,
  supplementaryClaimService,
  supplementaryReceiptService,
  unwrap,
} from "@/pages/expense-management/api/supplementaryClaimApi";
import ReceiptFirstExpense from "./ReceiptFirstExpense";
import SupplementaryLineItemFields, { EMPTY_LINE_ITEM, itemPayload, lineItemErrors } from "./SupplementaryLineItemFields";
import { draftClaim } from "./reportSupplementary";

const EMPTY_ITEM = EMPTY_LINE_ITEM;
const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;

function ModeCard({ title, text, icon: Icon, badge, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-start gap-2 rounded-xl border border-gray-200 bg-white p-5 text-left transition hover:border-indigo-400 hover:shadow-md"
    >
      <span className="flex w-full items-center justify-between">
        <span className="rounded-lg bg-indigo-50 p-2 text-indigo-700"><Icon size={18} aria-hidden="true" /></span>
        {badge && <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white">{badge}</span>}
      </span>
      <span className="text-sm font-semibold text-gray-900">{title}</span>
      <span className="text-xs text-gray-500">{text}</span>
    </button>
  );
}

/**
 * Adds a missed expense to a paid report from the report page itself. The expense goes on a supplementary claim, never
 * on the report: the open draft claim is reused, and a new claim is opened (with the reason the bill is late) only when
 * there is none. Manual entry or receipt scan, with the same fields as a report line item.
 */
export default function ReportSupplementaryAddFlow({ isOpen, onClose, reportId, claims = [], categories = [], onChanged }) {
  const [claim, setClaim] = useState(null);
  const [step, setStep] = useState("choose"); // reason | choose | manual | auto
  const [reason, setReason] = useState({ lateReasonCode: "", lateReasonText: "" });
  const [item, setItem] = useState(EMPTY_ITEM);
  const [itemErrors, setItemErrors] = useState({});
  const [receipt, setReceipt] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [scanPhase, setScanPhase] = useState("idle");

  useEffect(() => {
    if (!isOpen) return;
    const draft = draftClaim(claims);
    setClaim(draft);
    setStep(draft ? "choose" : "reason");
    setReason({ lateReasonCode: "", lateReasonText: "" });
    setItem(EMPTY_ITEM);
    setItemErrors({});
    setReceipt(null);
    setError("");
    setScanPhase("idle");
    // Only when the dialog opens: later reloads of the claims must not reset a step in progress.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const openClaim = async (e) => {
    e.preventDefault();
    setError("");
    if (!reason.lateReasonCode) return setError("Choose why this expense was not on the report.");
    if (reason.lateReasonCode === "OTHER" && reason.lateReasonText.trim().length < 5) {
      return setError("Explain the reason in at least 5 characters.");
    }
    setBusy(true);
    try {
      const created = unwrap(
        await supplementaryClaimService.create({
          reportId,
          lateReasonCode: reason.lateReasonCode,
          lateReasonText: reason.lateReasonText.trim() || null,
          items: [],
        }),
      );
      setClaim(created);
      onChanged?.();
      setStep("choose");
    } catch (err) {
      setError(errorMessage(err, "Could not start the supplementary claim."));
    } finally {
      setBusy(false);
    }
  };

  const addManual = async (e) => {
    e.preventDefault();
    setError("");
    const errors = lineItemErrors(item, { periodStart: claim?.reportTripStart, periodEnd: claim?.reportTripEnd });
    if (!receipt) errors.receipt = "Attach the receipt for this expense.";
    else if (!RECEIPT_TYPES.includes(receipt.type)) errors.receipt = "Upload a JPG, PNG, WEBP or PDF receipt.";
    else if (receipt.size > RECEIPT_MAX_BYTES) errors.receipt = "Receipts must be 10 MB or smaller.";
    setItemErrors(errors);
    if (Object.keys(errors).length) return;
    setBusy(true);
    try {
      const before = new Set((claim.items || []).map((i) => i.claimItemId));
      const updated = unwrap(
        await supplementaryClaimService.addItem(claim.claimId, itemPayload(item)),
      );
      const added = (updated?.items || []).find((i) => !before.has(i.claimItemId));
      if (added) {
        try {
          await supplementaryReceiptService.upload(claim.claimId, added.claimItemId, receipt);
        } catch (err) {
          // The expense is saved; only the receipt failed. Say so, so it can be attached from Edit.
          showStatusToast(errorMessage(err, "The expense was added, but the receipt could not be uploaded. Attach it from Edit."), "error");
        }
      }
      showStatusToast(`Expense added to ${updated?.claimNumber || claim.claimNumber}.`, "success");
      onChanged?.();
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Could not add the expense."));
    } finally {
      setBusy(false);
    }
  };

  const reviewingScan = step === "auto" && scanPhase !== "idle";
  const title = step === "reason" ? "Add a supplementary expense" : step === "manual" ? "Enter the expense" : step === "auto" ? "Add from a receipt" : "Add a supplementary expense";

  return (
    <Modal
      isOpen
      onClose={busy ? undefined : onClose}
      title={title}
      subtitle={claim ? `Added to supplementary claim ${claim.claimNumber}` : "Claimed separately; this report is not changed."}
      size={step === "choose" ? "4xl" : reviewingScan ? "full" : "2xl"}
    >
      {step === "reason" && (
        <form onSubmit={openClaim} noValidate className="space-y-4 text-sm">
          <p className="rounded-lg border border-indigo-100 bg-indigo-50/60 px-3 py-2 text-xs text-indigo-900">
            This report is already paid. A missed expense is claimed on a supplementary claim, approved and paid on its own. It is
            listed with this report's expenses as <strong>Supplementary</strong>.
          </p>
          <FormSelect
            label="Why was this expense not on the report?"
            required
            name="lateReasonCode"
            value={reason.lateReasonCode}
            onChange={(e) => setReason({ ...reason, lateReasonCode: e.target.value })}
            options={LATE_REASON_OPTIONS}
            placeholder="Choose a reason"
          />
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">
              Explanation {reason.lateReasonCode === "OTHER" ? <span className="text-red-500">*</span> : "(optional)"}
            </span>
            <textarea
              rows={2}
              maxLength={2000}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-[#0A0082] focus:outline-none focus:ring-2 focus:ring-[#0A0082]/15"
              value={reason.lateReasonText}
              onChange={(e) => setReason({ ...reason, lateReasonText: e.target.value })}
            />
          </label>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="small" type="button" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button variant="primary" size="small" type="submit" loading={busy}>Continue</Button>
          </div>
        </form>
      )}

      {step === "choose" && claim && (
        <div className="grid grid-cols-1 gap-6 p-2 md:grid-cols-2">
          <ModeCard title="Manual Entry" icon={Keyboard} text="Type the merchant, amount, category and date yourself, and attach the receipt."
            onClick={() => setStep("manual")} />
          <ModeCard title="Automatic (AI Scan)" icon={Sparkles} badge="AUTOMATIC"
            text="Upload a receipt. Its date, amount and merchant are read for you." onClick={() => setStep("auto")} />
        </div>
      )}

      {step === "manual" && claim && (
        <form onSubmit={addManual} noValidate className="space-y-4">
          <SupplementaryLineItemFields
            form={item}
            onChange={(key, value) => {
              setItem((prev) => ({ ...prev, [key]: value }));
              if (itemErrors[key]) setItemErrors((prev) => ({ ...prev, [key]: "" }));
            }}
            errors={itemErrors}
            categories={categories}
            periodStart={claim.reportTripStart}
            periodEnd={claim.reportTripEnd}
            currencyCode={claim.currencyCode}
            costCenterName={claim.costCenterName}
            reportId={reportId}
            receiptAttached={Boolean(receipt)}
            disabled={busy}
            idPrefix="report-supp"
          />
          <div className="space-y-1">
            <label htmlFor="report-supp-receipt" className="block text-xs font-semibold text-gray-600">
              Receipt <span className="text-red-500">*</span>
            </label>
            <input
              id="report-supp-receipt"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
              className={fileInputClass}
              disabled={busy}
              onChange={(e) => {
                setReceipt(e.target.files?.[0] || null);
                if (itemErrors.receipt) setItemErrors((prev) => ({ ...prev, receipt: "" }));
              }}
            />
            {itemErrors.receipt ? (
              <span role="alert" className="block text-[11px] text-red-600">{itemErrors.receipt}</span>
            ) : (
              <span className="block text-[11px] text-gray-500">PDF, PNG, JPG or WEBP up to 10 MB. Every expense needs a receipt before the claim is submitted.</span>
            )}
          </div>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 border-t border-gray-100 pt-3">
            <Button variant="outline" size="small" type="button" onClick={() => setStep("choose")} disabled={busy}>Back</Button>
            <Button variant="primary" size="small" type="submit" loading={busy}>Save Line Item</Button>
          </div>
        </form>
      )}

      {step === "auto" && claim && (
        <div className="space-y-3">
          {scanPhase === "idle" && (
            <div className="flex justify-start">
              <Button variant="outline" size="small" type="button" onClick={() => setStep("choose")}>Back</Button>
            </div>
          )}
          <ReceiptFirstExpense
            claimId={claim.claimId}
            periodStart={claim.reportTripStart}
            periodEnd={claim.reportTripEnd}
            categories={categories}
            currencyCode={claim.currencyCode}
            costCenterName={claim.costCenterName}
            reportId={reportId}
            onPhaseChange={setScanPhase}
            onClaimChanged={() => {
              onChanged?.();
              onClose();
            }}
          />
        </div>
      )}
    </Modal>
  );
}
