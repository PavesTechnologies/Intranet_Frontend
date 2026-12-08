import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import ConfirmPaymentModal from "../ConfirmPaymentModal";

vi.mock("@/pages/expense-management/approval-engine/components/EmployeeLabel", () => ({
  default: ({ employeeId }) => <span>{`label:${employeeId}`}</span>,
}));

const props = {
  isOpen: true,
  onClose: () => {},
  reportNumber: "EXP-7",
  amountOwed: 1300,
  currencyCode: "INR",
  employeeId: "E1",
  claimedAmount: 2500,
  deductions: [{ key: "advance", label: "Covered by cash advance", amount: 1200 }],
};

describe("ConfirmPaymentModal (expense report, shared AP payment form)", () => {
  it("uses the same layout as supplementary claims: payee, fixed amount, and why it is less than claimed", () => {
    render(<ConfirmPaymentModal {...props} onConfirm={vi.fn()} />);
    expect(screen.getByText("Confirm payment")).toBeInTheDocument();
    expect(screen.getByText("label:E1")).toBeInTheDocument();
    expect(screen.getByText(/covered by cash advance\. Pay only the remaining/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Amount paid/)).toHaveValue("1300.00");
    expect(screen.getByRole("button", { name: /Confirm payment of/ })).toBeDisabled();
  });

  it("needs the proof of payment, then sends the report payload with the owed amount", () => {
    const onConfirm = vi.fn();
    render(<ConfirmPaymentModal {...props} onConfirm={onConfirm} />);
    fireEvent.change(screen.getByPlaceholderText("UTR / transaction number"), { target: { value: "UTR123456" } });
    expect(screen.getByRole("button", { name: /Confirm payment of/ })).toBeDisabled();

    const proof = new File(["x"], "proof.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText(/Proof of payment/), { target: { files: [proof] } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm payment of/ }));

    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({
      paymentReference: "UTR123456", paymentMethod: "BANK_TRANSFER", amountPaid: 1300, paymentProof: proof,
    }));
  });
});
