import { useQuery } from "@tanstack/react-query";
import { cashAdvanceApi } from "@/pages/expense-management/api/cashAdvanceApi";
import { recoveryApi } from "@/pages/expense-management/api/recoveryApi";
import { figuresForAdvance, hasSettlementFigures } from "@/pages/expense-management/pages/cash-advance/useAdvanceFigures";
import { advanceMovementLines } from "@/pages/expense-management/pages/cash-advance/advanceMovement";

const unwrap = (r) => r?.data?.data ?? r?.data ?? null;

/**
 * One advance's money, read the same way as the "Cash advance behind this report" panel on My Expenses: the advance,
 * its figures (disbursed, utilised against claims, salary deduction, refund, carried forward, remaining) and the
 * movement lines. Cached per advance, so every row and cell showing the same advance reads it once.
 */
export function useAdvanceFlow(advanceId, enabled = true) {
  const { data } = useQuery({
    queryKey: ["advanceFlow", advanceId],
    enabled: Boolean(advanceId) && enabled,
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const advance = unwrap(await cashAdvanceApi.getById(advanceId));
      if (!advance || !hasSettlementFigures(advance)) return { advance, figures: figuresForAdvance(advance, null, 0), lines: null };
      const [utilization, confirmedRecovery, payrollRepayments] = await Promise.all([
        Promise.resolve().then(() => cashAdvanceApi.getUtilization(advanceId)).then(unwrap).catch(() => null),
        Promise.resolve()
          .then(() => recoveryApi.listSalaryDeductions(advanceId))
          .then((list) => (Array.isArray(list) ? list : list?.content ?? []))
          // Only what Payroll confirmed is a deduction (same rule as useAdvanceFigures).
          .then((rows) => rows.filter((r) => r.status === "PAYROLL_CONFIRMED").reduce((s, r) => s + Number(r.actualAmountDeducted || 0), 0))
          .catch(() => 0),
        Promise.resolve()
          .then(() => cashAdvanceApi.getSettlement(advanceId))
          .then(unwrap)
          .then((st) =>
            (st?.repayments || [])
              .filter((p) => [p.paymentMethod, p.paymentMode].some((m) => String(m || "").toUpperCase() === "PAYROLL"))
              .reduce((s, p) => s + Number(p.amount || 0), 0)
          )
          .catch(() => 0),
      ]);
      // The two sources describe the same deductions when both exist, so take the larger, never the sum.
      const figures = figuresForAdvance(advance, utilization, Math.max(confirmedRecovery, payrollRepayments));
      const outstanding = advance.outstandingBalance != null ? Number(advance.outstandingBalance) : undefined;
      return { advance, figures, lines: advanceMovementLines(figures, outstanding) };
    },
  });
  return data ?? null;
}
