import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import RecordSupplementaryPaymentModal, { PersonName } from "../RecordSupplementaryPaymentModal";
import { supplementaryPaymentService } from "@/pages/expense-management/api/supplementaryClaimApi";

vi.mock("@/pages/expense-management/api/supplementaryClaimApi", async (importOriginal) => ({
  ...(await importOriginal()),
  supplementaryPaymentService: { queue: vi.fn(), confirm: vi.fn() },
}));
vi.mock("@/components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));
vi.mock("@/pages/expense-management/approval-engine/components/EmployeeLabel", () => ({
  default: ({ employeeId }) => <span>{`label:${employeeId}`}</span>,
}));

const payment = {
  paymentId: "p1", claimNumber: "SUP-1", reportNumber: "EXP-1", employeeId: "E1", employeeName: "Sindhu Yanala",
  amount: 1700, claimTotal: 4200, advanceOffsetAmount: 2500, currencyCode: "INR",
};

describe("RecordSupplementaryPaymentModal", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows who is paid and the fixed amount, and explains the advance offset", () => {
    render(<RecordSupplementaryPaymentModal payment={payment} onClose={() => {}} />);
    expect(screen.getByText("Sindhu Yanala")).toBeInTheDocument();
    expect(screen.getByText(/covered by cash advance\. Pay only the remaining/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Confirm payment of/ })).toBeDisabled();
  });

  it("sends the owed amount with the reference, then reports success", async () => {
    supplementaryPaymentService.confirm.mockResolvedValue({ data: { data: {} } });
    const onPaid = vi.fn();
    const onClose = vi.fn();
    render(<RecordSupplementaryPaymentModal payment={payment} onClose={onClose} onPaid={onPaid} />);

    fireEvent.change(screen.getByPlaceholderText("UTR / transaction number"), { target: { value: "UTR123456" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm payment of/ }));

    await waitFor(() => expect(onPaid).toHaveBeenCalled());
    expect(supplementaryPaymentService.confirm).toHaveBeenCalledWith("p1", expect.objectContaining({
      bankReference: "UTR123456", amountPaid: 1700, paymentMethod: "BANK_TRANSFER",
    }));
    expect(onClose).toHaveBeenCalled();
  });

  it("shows the server's reason when the payment is refused", async () => {
    supplementaryPaymentService.confirm.mockRejectedValue({ response: { data: { message: "Bank reference UTR123456 is already recorded." } } });
    render(<RecordSupplementaryPaymentModal payment={payment} onClose={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText("UTR / transaction number"), { target: { value: "UTR123456" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm payment of/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already recorded");
  });
});

describe("PersonName", () => {
  it("never shows an email", () => {
    render(<PersonName id="someone@gmail.com" fallback="Finance team" />);
    expect(screen.getByText("Finance team")).toBeInTheDocument();
    expect(screen.queryByText(/@/)).not.toBeInTheDocument();
  });
});
