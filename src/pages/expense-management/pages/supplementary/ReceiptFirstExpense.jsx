import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, FileText, Loader2, Receipt, Sparkles, UploadCloud, XCircle } from "lucide-react";
import { showStatusToast } from "@/components/toastfy/toast";
import Button from "@/components/Button/Button";
import FormSelect from "@/components/forms/FormSelect";
import {
  PAYMENT_METHOD_OPTIONS,
  errorMessage,
  supplementaryClaimService,
  supplementaryReceiptService,
  unwrap,
} from "@/pages/expense-management/api/supplementaryClaimApi";

const POLL_INTERVAL_MS = 2000;
const POLL_ATTEMPTS = 15;
const PROOF_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

const EMPTY_FORM = {
  expenseDate: "", categoryId: "", merchantName: "", amount: "", description: "", employeePaymentMethod: "",
  taxAmount: "", supplierGstin: "", invoiceNumber: "", notes: "",
};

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
    taxAmount: Number(s.taxAmount) > 0 ? Number(s.taxAmount).toFixed(2) : "",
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

const fieldClass =
  "h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-800 focus:border-[#0A0082] focus:outline-none focus:ring-2 focus:ring-[#0A0082]/15";
const Label = ({ children, required }) => (
  <span className="mb-1 block text-sm font-medium text-gray-700">
    {children}
    {required && <span className="text-red-500"> *</span>}
  </span>
);

/**
 * Automatic way to add a missing expense, laid out like a report's receipt scan: the receipt on the left, and on the
 * right every field filled from what the scan read (category, date, merchant, payment, description, amount, GST). The
 * employee checks them and saves. The receipt is attached to the expense.
 */
export default function ReceiptFirstExpense({ claimId, periodStart, periodEnd, categories = [], currencyCode = "INR", onClaimChanged, onPhaseChange }) {
  const [receiptId, setReceiptId] = useState(null);
  const [file, setFile] = useState(null);
  const [phase, setPhase] = useState("idle"); // idle | reading | ready
  const [attempt, setAttempt] = useState(0);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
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

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async (e) => {
    e.preventDefault();
    setFormError("");
    if (!form.categoryId) return setFormError("Choose a category.");
    if (!form.expenseDate) return setFormError("Enter the date of the expense.");
    if (!form.merchantName.trim()) return setFormError("Enter the merchant.");
    if (!form.employeePaymentMethod) return setFormError("Choose how it was paid.");
    const amount = Number(form.amount);
    if (!(amount > 0)) return setFormError("Enter an amount greater than zero.");
    if (form.taxAmount && Number(form.taxAmount) > amount) return setFormError("GST can't be more than the amount.");
    setBusy(true);
    try {
      const res = await supplementaryClaimService.addItemFromReceipt(claimId, receiptId, {
        expenseDate: form.expenseDate,
        categoryId: form.categoryId,
        merchantName: form.merchantName.trim() || null,
        description: form.description.trim() || null,
        amount,
        employeePaymentMethod: form.employeePaymentMethod || null,
        notes: notesWithTax(form),
      });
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

  const categoryOptions = categories.map((c) => ({ value: c.categoryId, label: c.categoryCode ? `${c.categoryCode} - ${c.categoryName}` : c.categoryName }));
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

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-5" data-receipt-review>
      {/* Left: the receipt itself, so every field can be checked against it */}
      <div className="lg:col-span-2">
        {/* Sized to the full-screen dialog (less its header), so the whole receipt, total included, is always in view. */}
        <div className="flex h-[70vh] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 lg:sticky lg:top-0 lg:h-[calc(100vh-10rem)]">
          <p className="flex items-center gap-1.5 border-b border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600">
            <Receipt size={13} aria-hidden="true" /> <span className="min-w-0 flex-1 truncate">{file?.name || "Receipt"}</span>
            {previewUrl && (
              <a href={previewUrl} target="_blank" rel="noreferrer" className="shrink-0 font-medium text-[#0A0082] hover:underline">
                Open full size
              </a>
            )}
          </p>
          {/* The whole receipt is shown at full width; a tall one scrolls inside this panel. */}
          <div className="flex min-h-0 flex-1 justify-center overflow-auto p-3" data-receipt-preview>
            {previewUrl && file?.type === "application/pdf" ? (
              <iframe title="Receipt preview" src={previewUrl} className="h-full w-full rounded-lg bg-white" />
            ) : previewUrl ? (
              <img src={previewUrl} alt="Receipt preview" className="h-auto w-full max-w-full self-start rounded-lg shadow-sm" />
            ) : (
              <span className="flex flex-col items-center gap-1 self-center text-xs text-slate-400"><FileText size={22} aria-hidden="true" /> No preview</span>
            )}
          </div>
        </div>
      </div>

      {/* Right: every field, filled from the scan */}
      <div className="lg:col-span-3">
        {phase === "reading" ? (
          <div className="flex h-full min-h-[22rem] flex-col items-center justify-center gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-6 text-center lg:h-[calc(100vh-11rem)]" role="status">
            <Sparkles className="animate-pulse text-indigo-600" size={26} aria-hidden="true" />
            <p className="text-sm font-semibold text-[#0a174e]">Reading the receipt…</p>
            <p className="text-xs text-slate-500">Merchant, date, amount, GST, category and payment method are filled in for you.</p>
          </div>
        ) : rejected ? (
          <div
            className="flex h-full min-h-[22rem] flex-col items-center justify-center gap-3 rounded-2xl border border-rose-200 bg-rose-50/60 p-6 text-center lg:h-[calc(100vh-11rem)]"
            role="alert"
            data-receipt-rejected
          >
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
          <form onSubmit={save} className="space-y-4" noValidate data-receipt-form>
            <p
              className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs ${readNote.tone === "warn" ? "bg-amber-50 text-amber-900" : "bg-indigo-50 text-indigo-900"}`}
              role="status"
            >
              {readNote.tone === "warn" ? <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" /> : <Sparkles size={14} className="mt-0.5 shrink-0" aria-hidden="true" />}
              <span>{readNote.text}</span>
            </p>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormSelect label="Category" required name="categoryId" value={form.categoryId} onChange={set("categoryId")}
                options={categoryOptions} placeholder="Select expense category..." className="[&>label]:mb-1" />
              <label className="block">
                <Label required>Expense Date</Label>
                <input type="date" className={fieldClass} value={form.expenseDate} min={periodStart || undefined} max={periodEnd || undefined}
                  onChange={set("expenseDate")} aria-label="Expense Date" />
                <span className={`mt-1 block text-[11px] ${outOfPeriod ? "text-amber-700" : "text-gray-500"}`}>
                  {outOfPeriod
                    ? `The receipt is dated ${fmt(receiptDate)}, outside the report's dates. Enter a date between ${fmt(periodStart)} and ${fmt(periodEnd)}.`
                    : `Permitted dates: ${fmt(periodStart)} to ${fmt(periodEnd)} (the report's trip dates).`}
                </span>
              </label>
              <label className="block">
                <Label required>Merchant</Label>
                <input className={fieldClass} value={form.merchantName} maxLength={255} onChange={set("merchantName")} aria-label="Merchant" />
              </label>
              <FormSelect label="How did you pay?" required name="employeePaymentMethod" value={form.employeePaymentMethod}
                onChange={set("employeePaymentMethod")} options={PAYMENT_METHOD_OPTIONS} placeholder="Select how you paid" className="[&>label]:mb-1" />
              <label className="block sm:col-span-2">
                <Label>Description</Label>
                <textarea rows={2} className={`${fieldClass} h-auto py-2`} value={form.description} maxLength={500} onChange={set("description")} aria-label="Description" />
              </label>
              <label className="block">
                <Label required>Amount</Label>
                <input type="number" min="0.01" step="0.01" className={fieldClass} value={form.amount} onChange={set("amount")} aria-label="Amount" />
              </label>
              <label className="block">
                <Label>Currency</Label>
                <input className={`${fieldClass} bg-slate-50 text-slate-600`} value={currencyCode} readOnly aria-label="Currency" />
                <span className="mt-1 block text-[11px] text-gray-500">The claim's currency, the same as the original report.</span>
              </label>
            </div>

            {/* GST read from the receipt, as on a report line */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3" data-receipt-tax>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Tax on the receipt</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <Label>GST amount</Label>
                  <input type="number" min="0" step="0.01" className={fieldClass} value={form.taxAmount} onChange={set("taxAmount")} aria-label="GST amount" />
                </label>
                <label className="block">
                  <Label>Supplier GSTIN</Label>
                  <input className={`${fieldClass} font-mono uppercase`} maxLength={15} value={form.supplierGstin} onChange={set("supplierGstin")} aria-label="Supplier GSTIN" />
                </label>
                <label className="block">
                  <Label>Invoice number</Label>
                  <input className={fieldClass} maxLength={60} value={form.invoiceNumber} onChange={set("invoiceNumber")} aria-label="Invoice number" />
                </label>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">Saved with the expense for Finance's tax check.</p>
            </div>

            <label className="block">
              <Label>Notes</Label>
              <input className={fieldClass} maxLength={300} value={form.notes} onChange={set("notes")} aria-label="Notes" />
            </label>

            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <Receipt size={13} aria-hidden="true" /> {file?.name} will be attached to this expense.
            </p>
            {formError && <p className="text-sm text-red-600" role="alert">{formError}</p>}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <Button variant="outline" size="small" type="button" onClick={reset} disabled={busy}>Cancel</Button>
              <Button variant="primary" size="small" type="submit" disabled={busy}>Save Line Item</Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
