import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Loader2, Receipt, RotateCcw, RotateCw, Sparkles, UploadCloud, X, XCircle, ZoomIn, ZoomOut } from "lucide-react";
import { showStatusToast } from "@/components/toastfy/toast";
import Button from "@/components/Button/Button";
import SupplementaryLineItemFields, { EMPTY_LINE_ITEM, itemPayload, lineItemErrors } from "./SupplementaryLineItemFields";
import { taxValueFromOcr } from "@/pages/expense-management/components/expense-reports/TaxBreakdownPanel";
import {
  errorMessage,
  supplementaryClaimService,
  supplementaryReceiptService,
  unwrap,
} from "@/pages/expense-management/api/supplementaryClaimApi";

const POLL_INTERVAL_MS = 2000;
const POLL_ATTEMPTS = 15;
const PROOF_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

const EMPTY_FORM = EMPTY_LINE_ITEM;

/** The payment method printed on a receipt ("UPI", "Cash", "Credit Card"...) as one of the claim's options. */
export function paymentMethodFromReceipt(raw) {
  const t = String(raw || "").toLowerCase();
  if (!t) return "";
  if (t.includes("upi") || t.includes("gpay") || t.includes("phonepe") || t.includes("paytm")) return "UPI";
  if (t.includes("cash")) return "CASH";
  if (t.includes("corporate") || t.includes("company")) return "COMPANY_CARD";
  if (t.includes("card") || t.includes("credit") || t.includes("debit") || t.includes("visa") || t.includes("master")) return "PERSONAL_CARD";
  return "OTHER";
}

/** The form filled from what the scan read, the same way a report's receipt scan fills a line item. */
export function formFromSuggestion(suggestion, { categories = [], periodStart, periodEnd } = {}) {
  const s = suggestion || {};
  const inPeriod = Boolean(s.receiptDate && (!periodStart || s.receiptDate >= periodStart) && (!periodEnd || s.receiptDate <= periodEnd));
  let categoryId = "";
  if (s.categoryId && categories.some((c) => c.categoryId === s.categoryId)) categoryId = s.categoryId;
  else if (s.categoryName) {
    const name = s.categoryName.toLowerCase();
    categoryId = categories.find((c) => c.categoryName?.toLowerCase() === name || c.categoryCode?.toLowerCase() === name)?.categoryId || "";
  }
  const merchant = (s.merchantName || "").trim();
  return {
    ...EMPTY_FORM,
    expenseDate: inPeriod ? s.receiptDate : "",
    categoryId,
    merchantName: merchant,
    amount: Number(s.amount) > 0 ? Number(s.amount).toFixed(2) : "",
    employeePaymentMethod: paymentMethodFromReceipt(s.paymentMethod),
    description: s.invoiceNumber ? `${merchant || "Receipt"} · invoice ${s.invoiceNumber}` : merchant ? `${merchant} receipt` : "",
    // The tax read off the bill pre-fills the tax panel, as on a report line's receipt scan.
    tax: taxValueFromOcr(Number(s.taxAmount) > 0 ? Number(s.taxAmount).toFixed(2) : null),
    ocrTaxAmount: Number(s.taxAmount) > 0 ? Number(s.taxAmount) : null,
    supplierGstin: s.supplierGstin || "",
    invoiceNumber: s.invoiceNumber || "",
  };
}

/** True when the scan read a receipt date and it falls outside the report's dates. No date read is not a rejection. */
export function isOutsidePeriod(receiptDate, periodStart, periodEnd) {
  if (!receiptDate) return false;
  return Boolean((periodStart && receiptDate < periodStart) || (periodEnd && receiptDate > periodEnd));
}

/** GST details read from the bill, kept in the expense's notes (a claim expense has no tax fields of its own). */
export function notesWithTax(form) {
  const tax = [
    form.taxAmount ? `GST on receipt: ${form.taxAmount}` : null,
    form.supplierGstin ? `Supplier GSTIN: ${form.supplierGstin}` : null,
    form.invoiceNumber ? `Invoice: ${form.invoiceNumber}` : null,
  ].filter(Boolean).join(" · ");
  return [tax, form.notes.trim()].filter(Boolean).join("\n") || null;
}

/**
 * Automatic way to add a missing expense, laid out like a report's receipt scan: the receipt on the left, and on the
 * right every field filled from what the scan read (category, date, merchant, payment, description, amount, GST). The
 * employee checks them and saves. The receipt is attached to the expense.
 */
export default function ReceiptFirstExpense({ claimId, periodStart, periodEnd, categories = [], currencyCode = "INR", costCenterName, reportId, onClaimChanged, onPhaseChange }) {
  const [receiptId, setReceiptId] = useState(null);
  const [file, setFile] = useState(null);
  const [phase, setPhase] = useState("idle"); // idle | reading | ready
  const [attempt, setAttempt] = useState(0);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [busy, setBusy] = useState(false);
  const [readNote, setReadNote] = useState({ tone: "info", text: "" });
  const [receiptDate, setReceiptDate] = useState(null);
  const [dragging, setDragging] = useState(false);

  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => previewUrl && URL.revokeObjectURL(previewUrl), [previewUrl]);

  // Lets the dialog grow to full screen only once a receipt is being read and reviewed; back to idle on unmount.
  useEffect(() => {
    onPhaseChange?.(phase);
  }, [phase, onPhaseChange]);
  useEffect(() => () => onPhaseChange?.("idle"), [onPhaseChange]);

  const reset = () => {
    setReceiptId(null);
    setFile(null);
    setPhase("idle");
    setAttempt(0);
    setForm(EMPTY_FORM);
    setFormError("");
    setFieldErrors({});
    setZoom(1);
    setRotation(0);
    setReadNote({ tone: "info", text: "" });
    setReceiptDate(null);
  };

  // Poll OCR until the receipt is read, or give up after a short while and let the employee type the details.
  useEffect(() => {
    if (phase !== "reading" || !receiptId) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const suggestion = unwrap(await supplementaryReceiptService.suggestion(receiptId));
        if (cancelled) return;
        if (suggestion?.ocrStatus === "OCR_COMPLETED" || attempt + 1 >= POLL_ATTEMPTS) {
          const read = suggestion?.ocrStatus === "OCR_COMPLETED";
          setForm(formFromSuggestion(read ? suggestion : null, { categories, periodStart, periodEnd }));
          setReceiptDate(suggestion?.receiptDate || null);
          const lowConfidence = read && suggestion?.confidenceScore != null && Number(suggestion.confidenceScore) < 0.6;
          setReadNote(
            !read
              ? { tone: "warn", text: "We couldn't read this receipt. Enter the details from it, then save." }
              : lowConfidence
                ? { tone: "warn", text: "Parts of this scan couldn't be read reliably. The fields are filled from the scan: check them against the receipt." }
                : { tone: "info", text: "Filled from the receipt. Check the details before saving." },
          );
          setPhase("ready");
        } else {
          setAttempt((a) => a + 1);
        }
      } catch (err) {
        if (!cancelled) {
          setReadNote({ tone: "warn", text: errorMessage(err, "Couldn't check the receipt. Enter the details, then save.") });
          setPhase("ready");
        }
      }
    }, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [phase, receiptId, attempt, periodStart, periodEnd, categories]);

  const onChooseFile = (e) => {
    const chosen = e.target.files?.[0];
    e.target.value = "";
    chooseFile(chosen);
  };

  const chooseFile = async (chosen) => {
    if (!chosen) return;
    if (!PROOF_TYPES.includes(chosen.type)) {
      showStatusToast("Upload a JPG, PNG, WEBP or PDF receipt.", "error");
      return;
    }
    setBusy(true);
    try {
      const uploaded = unwrap(await supplementaryReceiptService.uploadScan(claimId, chosen));
      setReceiptId(uploaded.receiptId);
      setFile(chosen);
      setAttempt(0);
      setPhase("reading");
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not upload the receipt."), "error");
    } finally {
      setBusy(false);
    }
  };

  const change = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (fieldErrors[key]) setFieldErrors((prev) => ({ ...prev, [key]: "" }));
  };

  const save = async (e) => {
    e.preventDefault();
    setFormError("");
    const errors = lineItemErrors(form, { periodStart, periodEnd });
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setBusy(true);
    try {
      const res = await supplementaryClaimService.addItemFromReceipt(claimId, receiptId, itemPayload(form));
      onClaimChanged(res);
      showStatusToast("Expense added from the receipt.", "success");
      reset();
    } catch (err) {
      setFormError(errorMessage(err, "Could not add the expense."));
    } finally {
      setBusy(false);
    }
  };

  // A receipt dated outside the report's dates can't be claimed: it is rejected, not filled in under another date.
  const rejected = phase === "ready" && isOutsidePeriod(receiptDate, periodStart, periodEnd);

  const outOfPeriod = receiptDate && !form.expenseDate;
  const fmt = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "");

  if (phase === "idle") {
    // Same upload box as a report's "Add Line Item" > Automatic (AI Scan) step.
    return (
      <label
        data-receipt-upload
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!busy) chooseFile(e.dataTransfer.files?.[0]);
        }}
        className={`flex flex-col items-center justify-center space-y-4 rounded-xl border-2 border-dashed p-8 text-center transition-all duration-300 ${
          busy
            ? "cursor-wait border-indigo-300 bg-indigo-50/40"
            : dragging
              ? "scale-[0.99] cursor-copy border-indigo-500 bg-indigo-50/50"
              : "cursor-pointer border-gray-200 bg-gray-50/50 hover:border-indigo-500"
        }`}
      >
        <div className="rounded-full bg-white p-3 text-indigo-600 shadow-md">
          {busy ? <Loader2 size={32} className="animate-spin" aria-hidden="true" /> : <UploadCloud size={32} className="animate-bounce" aria-hidden="true" />}
        </div>
        <div className="space-y-1">
          <p className="text-sm font-semibold text-gray-800">{busy ? "Uploading the receipt…" : "Drag and drop your receipt here"}</p>
          {!busy && (
            <p className="text-xs text-gray-500">
              or <span className="font-bold text-indigo-600 hover:underline">browse files</span>
            </p>
          )}
        </div>
        <div className="rounded-full border border-gray-200/60 bg-white px-2.5 py-0.5 text-[10px] font-medium text-gray-400">
          Supports PDF, PNG, JPG, WEBP up to 10MB
        </div>
        {(periodStart || periodEnd) && (
          <p className="max-w-xs text-[11px] text-gray-500">
            Receipts dated {fmt(periodStart)} to {fmt(periodEnd)} can be claimed. Merchant, date, amount and GST are read for you.
          </p>
        )}
        <input
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
          className="sr-only"
          aria-label="Choose receipt file"
          disabled={busy}
          onChange={onChooseFile}
        />
      </label>
    );
  }

  const isPdfFile = file?.type === "application/pdf";
  const controlBtn = "p-1 hover:bg-slate-800 rounded-full transition text-slate-300 hover:text-white";

  // Same full-screen review as a report's "Review AI Scanned Receipt": the receipt on the left, every field on the right.
  return createPortal(
    <div className="fixed inset-0 z-[9999] flex h-screen w-screen flex-col overflow-hidden bg-[#f8fafc] animate-in fade-in duration-200" data-receipt-review>
      <div className="flex shrink-0 items-center justify-between border-b border-gray-200 bg-white px-5 py-3 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-indigo-50 p-2.5 text-indigo-700 shadow-sm">
            <Sparkles size={20} className="animate-pulse" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold text-gray-900">Review AI Scanned Receipt</h2>
            <p className="text-xs font-medium text-gray-500">Verify or edit the extracted details below before saving.</p>
          </div>
        </div>
        <button type="button" onClick={reset} disabled={busy} aria-label="Close"
          className="rounded-lg p-2 text-gray-400 transition hover:bg-gray-100 hover:text-gray-900">
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      {phase === "ready" && !rejected && readNote.text && (
        <div
          className={`mx-6 mt-3 flex shrink-0 items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
            readNote.tone === "warn" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-indigo-100 bg-indigo-50 text-indigo-900"
          }`}
          role="status"
        >
          {readNote.tone === "warn" ? <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" /> : <Sparkles size={14} className="mt-0.5 shrink-0" aria-hidden="true" />}
          <span>{readNote.text}</span>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Left (50%): the receipt, so every field can be checked against it */}
        <div className="group relative flex h-64 min-w-0 shrink-0 items-center justify-center overflow-hidden border-b border-gray-100 bg-[#0b0f19] md:h-auto md:w-1/2 md:border-b-0 md:border-r" data-receipt-preview>
          {previewUrl && isPdfFile ? (
            <iframe src={previewUrl} className="h-full w-full border-0" title="Receipt PDF Preview" />
          ) : previewUrl ? (
            <>
              <img
                src={previewUrl}
                alt="Receipt Image Preview"
                style={{ transform: `scale(${zoom}) rotate(${rotation}deg)`, transition: "transform 0.2s ease-in-out" }}
                className="h-full w-full object-contain"
              />
              <div className="absolute bottom-4 right-4 z-10 flex select-none items-center gap-1.5 rounded-full border border-slate-700/50 bg-slate-900/85 px-2.5 py-1.5 text-white shadow-lg backdrop-blur-md">
                <button type="button" onClick={() => setZoom((z) => Math.max(z - 0.2, 0.5))} className={controlBtn} title="Zoom Out (-)"><ZoomOut size={15} /></button>
                <button type="button" onClick={() => setZoom((z) => Math.min(z + 0.2, 3))} className={controlBtn} title="Zoom In (+)"><ZoomIn size={15} /></button>
                <div className="mx-0.5 h-3 w-[1px] bg-slate-700/50" />
                <button type="button" onClick={() => setRotation((r) => r - 90)} className={controlBtn} title="Rotate Left (↺)"><RotateCcw size={15} /></button>
                <button type="button" onClick={() => setRotation((r) => r + 90)} className={controlBtn} title="Rotate Right (↻)"><RotateCw size={15} /></button>
                <div className="mx-0.5 h-3 w-[1px] bg-slate-700/50" />
                <button type="button" onClick={() => { setZoom(1); setRotation(0); }}
                  className="rounded-md px-2 py-0.5 text-[10px] font-bold text-slate-300 transition hover:bg-slate-800 hover:text-white" title="Reset">
                  Reset
                </button>
              </div>
            </>
          ) : (
            <div className="text-sm text-gray-400">No receipt preview available</div>
          )}
          {file?.name && (
            <span className="absolute bottom-4 left-4 max-w-[45%] truncate rounded-md bg-black/60 px-2 py-1 text-xs text-white">{file.name}</span>
          )}
        </div>

        {/* Right (50%): the fields, filled from the scan */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-white md:w-1/2">
          {phase === "reading" ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center" role="status">
              <Loader2 className="animate-spin text-indigo-600" size={26} aria-hidden="true" />
              <p className="text-sm font-semibold text-[#0a174e]">Reading the receipt…</p>
              <p className="text-xs text-slate-500">Merchant, date, amount, GST, category and payment method are filled in for you.</p>
            </div>
          ) : rejected ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-rose-50/60 p-6 text-center" role="alert" data-receipt-rejected>
              <div className="rounded-full bg-white p-3 text-rose-600 shadow-sm ring-1 ring-rose-100">
                <XCircle size={28} aria-hidden="true" />
              </div>
              <p className="text-base font-semibold text-rose-800">This receipt can't be added to this claim</p>
              <p className="max-w-md text-sm text-rose-700">
                The receipt is dated <strong>{fmt(receiptDate)}</strong>, outside the report's dates ({fmt(periodStart)} to {fmt(periodEnd)}).
                Only receipts from within the report's dates can be claimed.
              </p>
              <Button variant="primary" size="small" type="button" onClick={reset}>
                <UploadCloud size={14} aria-hidden="true" /> Upload a different receipt
              </Button>
            </div>
          ) : (
            <form onSubmit={save} noValidate className="flex min-h-0 flex-1 flex-col" data-receipt-form>
              <div className="flex-1 space-y-3 overflow-y-auto px-6 py-4">
                <SupplementaryLineItemFields
                  form={form}
                  onChange={change}
                  errors={fieldErrors}
                  categories={categories}
                  periodStart={periodStart}
                  periodEnd={periodEnd}
                  currencyCode={currencyCode}
                  costCenterName={costCenterName}
                  dateHint={outOfPeriod
                    ? `The receipt is dated ${fmt(receiptDate)}, outside the report's dates. Enter a date between ${fmt(periodStart)} and ${fmt(periodEnd)}.`
                    : undefined}
                  reportId={reportId}
                  receiptAttached
                  disabled={busy}
                  idPrefix="supp-scan"
                />
                <p className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Receipt size={13} aria-hidden="true" /> {file?.name} will be attached to this expense.
                </p>
                {formError && <p className="text-sm text-red-600" role="alert">{formError}</p>}
              </div>
              <div className="flex shrink-0 items-center justify-end gap-3 border-t border-gray-100 bg-gray-50 px-6 py-3">
                <Button type="button" variant="outline" onClick={reset} disabled={busy} className="w-full sm:w-auto">Cancel</Button>
                <Button type="submit" variant="primary" disabled={busy} loading={busy} className="w-full sm:w-auto">Save Line Item</Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
