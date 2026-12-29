/**
 * Sample figures for the "Financial health" section (preview only).
 * Static numbers so the layout can be reviewed; replace with values
 * calculated from receivables, payables and expense data (or the API).
 * All amounts are in rupees.
 */
const L = 1e5; // one lakh

/**
 * Money expected in and out within each horizon (net = in − out).
 *   label  — button text
 *   period — wording used in the subtitle ("Net expected flow in …")
 * Quarterly = the next financial quarter (Q4 FY 2026-27, Jan–Mar 2027);
 * Yearly = the next 12 months.
 */
export const CASH_FORECAST = [
  { key: "30", label: "30 days", period: "the next 30 days", collections: 60 * L, vendorBills: 45 * L, reimbursements: 5 * L },
  { key: "60", label: "60 days", period: "the next 60 days", collections: 112 * L, vendorBills: 98 * L, reimbursements: 9 * L },
  { key: "90", label: "90 days", period: "the next 90 days", collections: 155 * L, vendorBills: 162 * L, reimbursements: 14 * L },
  { key: "quarter", label: "Quarterly", period: "next quarter (Jan–Mar 2027)", collections: 168 * L, vendorBills: 152 * L, reimbursements: 15 * L },
  { key: "year", label: "Yearly", period: "the next 12 months", collections: 655 * L, vendorBills: 575 * L, reimbursements: 62 * L },
];
