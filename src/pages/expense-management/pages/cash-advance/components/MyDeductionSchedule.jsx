import React, { useEffect, useState } from "react";
import { recoveryApi } from "@/pages/expense-management/api/recoveryApi";
import { InstallmentSchedule } from "@/pages/expense-management/pages/cash-advance/components/InstallmentPlan";

/**
 * The employee's read-only view of the salary deduction schedule on their own advance. Renders nothing when there is
 * no plan, or when the viewer is not the advance's owner (the server refuses, and the card stays hidden).
 */
export default function MyDeductionSchedule({ advanceId }) {
  const [plan, setPlan] = useState(null);

  useEffect(() => {
    if (!advanceId) return undefined;
    let cancelled = false;
    Promise.resolve()
      .then(() => recoveryApi.myPlan(advanceId))
      .then((p) => {
        if (!cancelled) setPlan(p || null);
      })
      .catch(() => {
        if (!cancelled) setPlan(null);
      });
    return () => {
      cancelled = true;
    };
  }, [advanceId]);

  if (!plan) return null;
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm" data-my-deduction-schedule>
      <h4 className="mb-1 text-xs font-bold uppercase tracking-wider text-[#0a174e]">Salary deduction schedule</h4>
      <p className="mb-3 text-xs text-gray-500">
        The outstanding balance is being recovered from your salary in these months. Each month shows what Payroll
        actually deducted.
      </p>
      <InstallmentSchedule plan={plan} />
    </section>
  );
}
