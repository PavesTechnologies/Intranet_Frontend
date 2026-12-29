import api from "@/api/axiosInstance";
import { XMS_BASE_URL } from "@/pages/expense-management/api/xmsBaseUrl";

/**
 * Expense Management Service calls for the Financial Overview dashboard.
 *
 * XMS owns the expense slice of this page (claims, categories, department budgets,
 * reimbursements); the AR and AP figures come from their own modules. Both endpoints take the
 * dashboard's own period and department filters, so the page never aggregates raw records itself.
 *
 * Departments are Employee Onboarding master data: XMS stores only the UUID, so `departmentId`
 * must be a UUID. The page's filter still carries the department NAME (it is what the URL and the
 * budget chart use), so resolve it through the departments list before calling.
 */

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem("token")}`,
});

export const financeOverviewService = {
  /** Metrics for [from, to] plus the equal-length previous period, and the monthly trend. */
  getExpenses: ({ from, to, departmentId }, config = {}) =>
    api.get("/xms/finance/overview/expenses", {
      baseURL: XMS_BASE_URL,
      params: { from, to, ...(departmentId ? { departmentId } : {}) },
      headers: authHeaders(),
      ...config,
    }),

  /** Departments the claims in [from, to] roll up to - the filter's options. */
  getDepartments: ({ from, to, includeEmpty = true }, config = {}) =>
    api.get("/xms/finance/overview/departments", {
      baseURL: XMS_BASE_URL,
      params: { from, to, includeEmpty },
      headers: authHeaders(),
      ...config,
    }),
};
