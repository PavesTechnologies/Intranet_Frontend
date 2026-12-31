import api from "@/api/axiosInstance";
import { XMS_BASE_URL } from "@/pages/expense-management/api/xmsBaseUrl";

const authHeaders = () => {
  const token = localStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
};

/**
 * Employee money ledger (EmployeeLedgerController):
 * - GET /xms/employee/ledger/me?from=YYYY-MM-DD&to=YYYY-MM-DD
 * Finance ledger of all employees (FinanceLedgerController, Finance / Finance Executive / Admin):
 * - GET /xms/finance/ledger?from=YYYY-MM-DD&to=YYYY-MM-DD&employeeId=
 */
export const ledgerApi = {
  getMyLedger: (params) =>
    api.get("/xms/employee/ledger/me", {
      baseURL: XMS_BASE_URL,
      params,
      headers: authHeaders(),
    }),

  getTeamLedger: (params) =>
    api.get("/xms/finance/ledger", {
      baseURL: XMS_BASE_URL,
      params,
      headers: authHeaders(),
    }),
};
