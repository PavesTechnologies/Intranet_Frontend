import { myAdvancesLink } from "@/pages/expense-management/pages/cash-advance/advanceMovement";
import { isPaidOut } from "@/pages/expense-management/pages/cash-advance/useAdvanceFigures";

const CLOSED_STATUSES = ["SETTLED", "CLOSED", "CANCELLED", "REJECTED"];

/** An open advance with money still owed whose settle-by date has passed. A new advance can't be requested while one exists. */
export const isOverdueAdvance = (advance, today = new Date()) => {
  if (!advance) return false;
  if (CLOSED_STATUSES.includes(String(advance.status || "").toUpperCase())) return false;
  // Only money actually paid out can be overdue.
  if (!isPaidOut(advance)) return false;
  const balance = Number(advance.outstandingBalance ?? advance.outstanding_balance ?? advance.balance ?? 0) || 0;
  if (balance <= 0) return false;
  const dueDate = advance.settlementDueDate || advance.settlement_due_date || advance.expectedSettlementDate;
  if (!dueDate) return false;
  const due = new Date(`${String(dueDate).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(due.getTime())) return false;
  const start = new Date(today);
  start.setHours(0, 0, 0, 0);
  return due < start;
};

const advanceIdOf = (a) => a.advanceId || a.id;
const advanceName = (a) => a.title || a.purpose || a.advanceNumber || "your advance";

/**
 * Sidebar warnings for Expense Management, keyed by menu path. Each: { count, message, to } where {@code to} opens the
 * record itself (the oldest overdue advance; My Advances filtered to it).
 */
export function buildXmsSidebarAlerts(advances, today = new Date()) {
  const overdue = (Array.isArray(advances) ? advances : [])
    .filter((a) => isOverdueAdvance(a, today))
    .sort((a, b) => String(a.settlementDueDate || "").localeCompare(String(b.settlementDueDate || "")));
  if (overdue.length === 0) return {};
  const first = overdue[0];
  const to = myAdvancesLink(advanceIdOf(first));
  const message = overdue.length === 1
    ? `“${advanceName(first)}” is overdue. Settle it to request a new advance.`
    : `${overdue.length} advances are overdue. Settle them to request a new advance.`;
  const alert = { count: overdue.length, message, to, label: overdue.length === 1 ? "Overdue advance" : `${overdue.length} overdue advances` };
  // Shown as an icon beside both menu items; clicking it opens the advance itself.
  return {
    "/expense-management/cash-advance/request": alert,
    "/expense-management/cash-advance/my": alert,
  };
}
