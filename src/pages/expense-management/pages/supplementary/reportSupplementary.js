import { SUPP_STATUS } from "@/pages/expense-management/api/supplementaryClaimApi";

// Supplementary (late-bill) claims shown inside their original expense report: their expenses sit in the report's
// line item table with Type "Supplementary". The report itself is never changed; each claim keeps its own approval
// and payment, so its amount is shown beside the report's total, never added into it.

/** Claims that no longer claim money: cancelled or rejected. Their amount is not counted. */
const NOT_COUNTED = [SUPP_STATUS.CANCELLED, SUPP_STATUS.MANAGER_REJECTED, SUPP_STATUS.FINANCE_REJECTED];

const num = (v) => Number(v) || 0;
const round2 = (v) => Math.round(v * 100) / 100;

/** The supplementary amount claimed against the report: every claim still claiming money, each counted once. */
export function supplementaryTotal(claims = []) {
  return round2(
    claims
      .filter((c) => !NOT_COUNTED.includes(c.status))
      .reduce((sum, c) => sum + (c.totalAmount != null ? num(c.totalAmount) : (c.items || []).reduce((s, i) => s + num(i.amount), 0)), 0),
  );
}

/** How many supplementary expenses are counted in that amount (same claims as supplementaryTotal). */
export function supplementaryCount(claims = []) {
  return claims.filter((c) => !NOT_COUNTED.includes(c.status)).reduce((n, c) => n + (c.items || []).length, 0);
}

/** The draft claim new late bills are added to, so a second claim is not opened while one is still being prepared. */
export function draftClaim(claims = []) {
  return claims.find((c) => c.status === SUPP_STATUS.DRAFT) || null;
}

/** True while the employee can still add, change or remove the claim's expenses. */
export const claimEditable = (claim) =>
  claim?.status === SUPP_STATUS.DRAFT || claim?.status === SUPP_STATUS.CLARIFICATION_REQUIRED;

/** GST read off the bill is kept in the expense's notes ("GST on receipt: 23.00"). Null when none was recorded. */
export function gstFromNotes(notes) {
  const m = /GST on receipt:\s*([\d.,]+)/i.exec(String(notes || ""));
  if (!m) return null;
  const v = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(v) ? v : null;
}

/**
 * One row per expense on every claim except cancelled ones (a rejected claim's expenses stay visible, marked rejected).
 * Shaped like a report line item so the table can search and sort both kinds together.
 */
export function supplementaryRows(claims = [], categories = []) {
  const categoryName = (id) => categories.find((c) => c.categoryId === id)?.categoryName || "";
  return claims
    .filter((c) => c.status !== SUPP_STATUS.CANCELLED)
    .flatMap((claim) =>
      (claim.items || []).map((item) => ({
        type: "SUPPLEMENTARY",
        key: `supp-${item.claimItemId}`,
        claim,
        item,
        merchantName: item.merchantName,
        categoryName: categoryName(item.categoryId),
        description: item.description,
        expenseDate: item.expenseDate,
        amount: num(item.amount),
        currencyCode: item.currencyCode || claim.currencyCode,
        taxAmount: item.taxAmount != null ? Number(item.taxAmount) : gstFromNotes(item.notes),
        // Net of GST: the saved net, else amount less the GST recorded on the bill.
        netAmount: item.netAmount != null
          ? Number(item.netAmount)
          : num(item.amount) - (item.taxAmount != null ? num(item.taxAmount) : gstFromNotes(item.notes) || 0),
        costCenterName: claim.costCenterName,
      })),
    );
}
