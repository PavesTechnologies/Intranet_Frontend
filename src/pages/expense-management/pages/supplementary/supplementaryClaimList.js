import { SUPP_STATUS, SUPP_STATUS_LABEL } from "@/pages/expense-management/api/supplementaryClaimApi";
import { claimActions } from "@/pages/expense-management/pages/supplementary/supplementaryClaimActions";

/**
 * Rules for the My Supplementary Claims list. Pure functions, so the summary, badges, filters and row actions can be
 * tested without rendering. Every value comes from the claims the API returned; nothing here is hardcoded data.
 */

// Badge colour family per status: neutral (not started), info (with someone to act), warning (needs the employee),
// success (approved or paid), danger (rejected), muted (cancelled).
const STATUS_TONE = {
  [SUPP_STATUS.DRAFT]: "neutral",
  [SUPP_STATUS.PENDING_MANAGER]: "info",
  [SUPP_STATUS.PENDING_FINANCE]: "info",
  [SUPP_STATUS.CLARIFICATION_REQUIRED]: "warning",
  [SUPP_STATUS.APPROVED]: "success",
  [SUPP_STATUS.PAYMENT_PENDING]: "success",
  [SUPP_STATUS.SETTLED]: "success",
  [SUPP_STATUS.MANAGER_REJECTED]: "danger",
  [SUPP_STATUS.FINANCE_REJECTED]: "danger",
  [SUPP_STATUS.CANCELLED]: "muted",
};

export const TONE_CLASSES = {
  neutral: "bg-gray-100 text-gray-700 ring-gray-200",
  info: "bg-indigo-50 text-indigo-800 ring-indigo-200",
  warning: "bg-amber-50 text-amber-800 ring-amber-200",
  success: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  danger: "bg-rose-50 text-rose-700 ring-rose-200",
  muted: "bg-gray-100 text-gray-500 ring-gray-200",
};

export const statusTone = (status) => STATUS_TONE[status] || "neutral";
export const statusLabel = (status) => SUPP_STATUS_LABEL[status] || status || "—";

/**
 * Where a claim stands, in the employee's words. Every status falls in exactly one stage, so the stage counts always add
 * up to the total number of claims.
 */
export const STAGES = [
  { key: "ACTION", label: "Needs your action", hint: "Drafts to finish and questions to answer", tone: "warning",
    statuses: [SUPP_STATUS.DRAFT, SUPP_STATUS.CLARIFICATION_REQUIRED] },
  { key: "APPROVAL", label: "In approval", hint: "With your manager or Finance", tone: "info",
    statuses: [SUPP_STATUS.PENDING_MANAGER, SUPP_STATUS.PENDING_FINANCE] },
  { key: "PAYING", label: "Approved, being paid", hint: "Payment is being released", tone: "info",
    statuses: [SUPP_STATUS.APPROVED, SUPP_STATUS.PAYMENT_PENDING] },
  { key: "PAID", label: "Paid", hint: "Credited or set off against your advance", tone: "success",
    statuses: [SUPP_STATUS.SETTLED] },
  { key: "CLOSED", label: "Rejected or cancelled", hint: "Closed without payment", tone: "muted",
    statuses: [SUPP_STATUS.MANAGER_REJECTED, SUPP_STATUS.FINANCE_REJECTED, SUPP_STATUS.CANCELLED] },
];

export const stageOf = (status) => STAGES.find((s) => s.statuses.includes(status))?.key || "ACTION";

/** Claim count and amount per stage, plus the total. The stages cover every status, so they tally to the total. */
export function summarizeClaims(claims = []) {
  const byStage = Object.fromEntries(STAGES.map((s) => [s.key, { count: 0, amount: 0 }]));
  for (const c of claims) {
    const bucket = byStage[stageOf(c.status)];
    bucket.count += 1;
    bucket.amount += Number(c.totalAmount || 0);
  }
  return { total: claims.length, byStage };
}

/** What the claim is for: the original report's title and trip or period, never just its reference number. */
export function claimPurpose(claim, reportTitleById = {}) {
  const title = claim?.reportTitle || reportTitleById[claim?.reportId] || "Expense report";
  const fmt = (d) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  let period = "";
  if (claim?.reportTripStart && claim?.reportTripEnd && claim.reportTripStart !== claim.reportTripEnd) {
    period = `${fmt(claim.reportTripStart)} – ${fmt(claim.reportTripEnd)}`;
  } else if (claim?.reportTripStart || claim?.reportTripEnd) {
    period = fmt(claim.reportTripStart || claim.reportTripEnd);
  }
  return { title, period, costCenter: claim?.costCenterName || "" };
}

/** The missing expenses in a few words: the first two merchants or descriptions, then how many more. */
export function expenseSummary(claim) {
  const items = Array.isArray(claim?.items) ? claim.items : [];
  if (items.length === 0) return { count: 0, text: "No expenses added yet" };
  const names = [...new Set(items.map((i) => (i.merchantName || i.description || "").trim()).filter(Boolean))];
  const shown = names.slice(0, 2).join(", ");
  const more = items.length - Math.min(names.length, 2);
  const countText = `${items.length} expense${items.length === 1 ? "" : "s"}`;
  if (!shown) return { count: items.length, text: countText };
  return { count: items.length, text: more > 0 ? `${shown} +${more} more` : shown, countText };
}

/** The four steps every claim goes through, shown as a small tracker on each row. */
export const PROGRESS_STEPS = ["Submitted", "Manager", "Finance", "Paid"];

/**
 * Where the claim is now and what happens next. `done` is how many steps are complete; `stopped` marks a claim that
 * ended without payment.
 */
export function claimProgress(claim) {
  const status = claim?.status;
  const offset = Number(claim?.advanceOffsetAmount || 0);
  const total = Number(claim?.totalAmount || 0);
  switch (status) {
    case SUPP_STATUS.DRAFT:
      return { done: 0, label: "Draft", hint: (claim?.items || []).length ? "Finish and submit it" : "Add the missing expenses", tone: "warning" };
    case SUPP_STATUS.CLARIFICATION_REQUIRED:
      return { done: 1, label: "Your reply needed", hint: "Answer the question and resubmit", tone: "warning" };
    case SUPP_STATUS.PENDING_MANAGER:
      return { done: 1, label: "With your manager", hint: "Waiting for approval", tone: "info" };
    case SUPP_STATUS.PENDING_FINANCE:
      return { done: 2, label: "With Finance", hint: "Manager approved", tone: "info" };
    case SUPP_STATUS.APPROVED:
    case SUPP_STATUS.PAYMENT_PENDING:
      return {
        done: 3,
        label: "Approved",
        hint: claim?.paymentStatus === "REQUESTED" ? "Payment in process" : "Payment being arranged",
        tone: "info",
      };
    case SUPP_STATUS.SETTLED: {
      let hint = "Credited to your bank";
      if (offset > 0 && offset >= total) hint = "Set off against your advance";
      else if (offset > 0) hint = "Part set off against advance, rest credited";
      return { done: 4, label: "Paid", hint, tone: "success", reference: claim?.paymentReference || "" };
    }
    case SUPP_STATUS.MANAGER_REJECTED:
      return { done: 1, label: "Rejected by manager", hint: "Not paid", tone: "danger", stopped: true };
    case SUPP_STATUS.FINANCE_REJECTED:
      return { done: 2, label: "Rejected by Finance", hint: "Not paid", tone: "danger", stopped: true };
    case SUPP_STATUS.CANCELLED:
      return { done: 0, label: "Cancelled", hint: "Closed by you", tone: "muted", stopped: true };
    default:
      return { done: 0, label: statusLabel(status), hint: "", tone: "neutral" };
  }
}

/** Payment progress from the API's paymentStatus: NONE until Finance approves, REQUESTED once AP has the payment, PAID after AP confirms. */
export function paymentInfo(claim) {
  if (claim?.paymentStatus === "PAID") {
    return { label: "Paid", tone: "success", reference: claim.paymentReference || "" };
  }
  if (claim?.paymentStatus === "REQUESTED") {
    return { label: "Awaiting payment", tone: "info", reference: "" };
  }
  return { label: "Not started", tone: "muted", reference: "" };
}

/** The filter's choices: one per stage, in the order a claim moves through them. */
export const STATUS_FILTER_OPTIONS = [
  { value: "ALL", label: "All claims" },
  ...STAGES.map((s) => ({ value: s.key, label: s.label })),
];

export const SORT_OPTIONS = [
  { value: "created-desc", label: "Newest first", key: "createdAt", dir: "desc" },
  { value: "created-asc", label: "Oldest first", key: "createdAt", dir: "asc" },
  { value: "amount-desc", label: "Amount: high to low", key: "amount", dir: "desc" },
  { value: "amount-asc", label: "Amount: low to high", key: "amount", dir: "asc" },
];

/**
 * Search matches what the claim is for (report title, cost center), its expenses (merchant, description) and, for
 * anyone who has one, the claim or report number. The filter is by stage. The API has no filter or paging for this
 * list, so the claims already returned are filtered and sorted here.
 */
export function filterAndSortClaims(claims = [], { search = "", status = "ALL", sort = "created-desc", reportTitleById = {} } = {}) {
  const query = search.trim().toLowerCase();
  const option = SORT_OPTIONS.find((o) => o.value === sort) || SORT_OPTIONS[0];
  const rows = claims.filter((c) => {
    if (status !== "ALL" && stageOf(c.status) !== status) return false;
    if (!query) return true;
    const items = Array.isArray(c.items) ? c.items : [];
    const purpose = claimPurpose(c, reportTitleById);
    return [purpose.title, purpose.costCenter, c.claimNumber, c.reportNumber, ...items.flatMap((i) => [i.merchantName, i.description])]
      .some((v) => String(v || "").toLowerCase().includes(query));
  });
  const keyOf = option.key === "amount"
    ? (c) => Number(c.totalAmount || 0)
    : (c) => new Date(c.createdAt || 0).getTime();
  const direction = option.dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => (keyOf(a) - keyOf(b)) * direction);
}

/**
 * Row actions. Edit and Cancel come from the same rules the claim detail page uses, which the backend also enforces:
 * - View: every claim on the list belongs to the signed-in employee.
 * - Edit: Draft and Clarification Required only. Editing happens on the claim page.
 * - Cancel: Draft, Pending Manager and Clarification Required only.
 */
export function claimRowActions(claim) {
  const actions = claimActions(claim, "employee");
  return { canView: true, canEdit: actions.canEditItems, canCancel: actions.canCancel };
}

const ALLOWED = Object.freeze({ allowed: true, reason: "" });
const blocked = (reason) => ({ allowed: false, reason });

/**
 * Every action the employee can take on a claim, each with whether it is allowed now and, when it is not, why.
 * The screens show all of them and disable the ones that are not allowed, so the reason is always visible.
 */
export function employeeActionStates(claim) {
  const actions = claimActions(claim, "employee");
  const status = claim?.status;
  const items = Array.isArray(claim?.items) ? claim.items : [];
  const withoutReceipt = items.some((i) => !Array.isArray(i.receipts) || i.receipts.length === 0);

  const acknowledge = actions.canAcknowledge
    ? ALLOWED
    : blocked(status === "DRAFT" ? "Nothing to acknowledge on this claim." : "Only a Draft that Finance created needs acknowledging.");

  let submit = ALLOWED;
  if (!actions.canSubmit) {
    if (status !== SUPP_STATUS.DRAFT) submit = blocked("Only a Draft can be submitted.");
    else if (items.length === 0) submit = blocked("Add at least one expense first.");
    else if (withoutReceipt) submit = blocked("Every expense needs a receipt before you submit.");
    else submit = blocked("Acknowledge this claim before you submit it.");
  }

  let resubmit = ALLOWED;
  if (!actions.canResubmit) {
    resubmit = status === SUPP_STATUS.CLARIFICATION_REQUIRED
      ? blocked("Every expense needs a receipt before you resubmit.")
      : blocked("Only a claim that needs clarification can be resubmitted.");
  }

  const cancel = actions.canCancel
    ? ALLOWED
    : blocked("Cancel is available only while the claim is a Draft, waiting for your manager, or needs clarification.");

  const editExpenses = actions.canEditItems
    ? ALLOWED
    : blocked("Expenses can be changed only while the claim is a Draft or needs clarification.");

  return { acknowledge, submit, resubmit, cancel, editExpenses };
}

/** Row actions on the My Claims list: View is always allowed; Edit and Cancel follow the same rules as the claim page. */
export function listRowActionStates(claim) {
  const states = employeeActionStates(claim);
  return {
    view: ALLOWED,
    edit: states.editExpenses.allowed
      ? ALLOWED
      : blocked("Edit is available only for a Draft or a claim that needs clarification."),
    cancel: states.cancel,
  };
}
