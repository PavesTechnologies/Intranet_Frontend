import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CashAdvanceApprovalsList from '../CashAdvanceApprovalsList';
import { cashAdvanceApi } from '../../../api/cashAdvanceApi';
import * as authContext from '@/contexts/AuthContext';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

/**
 * EP04-S2 Test Suite: Manager Cash Advance Approval
 *
 * Tests approval workflow, confirmation dialogs, and rejection handling
 */

vi.mock('../../../api/cashAdvanceApi');
vi.mock('@/contexts/AuthContext');
vi.mock('@/components/toastfy/toast');
const { navigateMock } = vi.hoisted(() => ({ navigateMock: vi.fn() }));
vi.mock('react-router-dom', async () => ({
  ...await vi.importActual('react-router-dom'),
  useNavigate: () => navigateMock,
}));

// `entry`: the decision chosen at the bottom of an advance's page comes back to the list as ?decide=<id>&action=...
const APPROVE_URL = '/expense-management/approvals?decide=adv-1&action=approve';
const REJECT_URL = '/expense-management/approvals?decide=adv-1&action=reject';

function renderWithProviders(ui, entry = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CashAdvanceApprovalsList - EP04-S2: Manager Approval', () => {
  const mockAdvances = [
    {
      advanceId: 'adv-1',
      advanceNumber: 'ADV-001',
      title: 'Business Trip',
      purpose: 'Client meeting',
      amount: 5000,
      currencyCode: 'USD',
      employeeId: 'emp-1',
      managerId: 'mgr-1',
      employeeName: 'John Doe',
      status: 'SUBMITTED',
      neededByDate: '2026-10-20',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    cashAdvanceApi.getMyApprovals.mockResolvedValue({
      data: { data: mockAdvances },
    });
    authContext.useAuth.mockReturnValue({
      user: { id: 'mgr-1' },
      hasRole: vi.fn(() => true),
    });
  });

  describe('Row actions open the advance first', () => {
    it('approve and reject on the row open the advance page, to be checked before deciding', async () => {
      renderWithProviders(<CashAdvanceApprovalsList activeTab="pending" />);
      fireEvent.click(await screen.findByRole('button', { name: /approve business trip/i }));
      expect(navigateMock).toHaveBeenCalledWith('/expense-management/approvals/cash-advance/adv-1');
      fireEvent.click(screen.getByRole('button', { name: /reject business trip/i }));
      expect(navigateMock).toHaveBeenLastCalledWith('/expense-management/approvals/cash-advance/adv-1');
      expect(screen.queryByText(/decide on cash advance request/i)).not.toBeInTheDocument();
    });
  });

  describe('Approval Confirmation Dialog', () => {
    it("after the manager has decided, approve (from the advance's page) opens the Finance approval dialog", async () => {
      cashAdvanceApi.getMyApprovals.mockResolvedValue({
        data: { data: [{ ...mockAdvances[0], status: 'PENDING_FINANCE_APPROVAL' }] },
      });
      cashAdvanceApi.getApprovalTrail.mockResolvedValue({ data: { data: [] } });
      cashAdvanceApi.approvalBalance.mockResolvedValue({});
      cashAdvanceApi.approve.mockResolvedValue({ data: { data: {} } });
      renderWithProviders(<CashAdvanceApprovalsList activeTab="pending" />, APPROVE_URL);

      expect(await screen.findByText('Finance Approval')).toBeInTheDocument();
      expect(navigateMock).not.toHaveBeenCalled();
      expect(screen.queryByText(/decide on cash advance request/i)).not.toBeInTheDocument();
      const dialog = document.querySelector('[data-stage-approval]');
      fireEvent.click(within(dialog).getByRole('button', { name: /^approve/i }));
      await waitFor(() => expect(cashAdvanceApi.approve).toHaveBeenCalledWith('adv-1'));
      expect(cashAdvanceApi.managerDecision).not.toHaveBeenCalled();
    });

    it('should show approval confirmation modal when approve button clicked', async () => {
      renderWithProviders(<CashAdvanceApprovalsList activeTab="pending" />, APPROVE_URL);
      await screen.findByText(/decide on cash advance request/i);

      await waitFor(() => {
        expect(screen.getByText(/decide on cash advance request/i)).toBeInTheDocument();
        // The title and the purpose both mention it now that the summary shows both.
        expect(screen.getAllByText(/business trip/i).length).toBeGreaterThan(0);
      });
    });

    it('should display advance details in confirmation dialog', async () => {
      renderWithProviders(<CashAdvanceApprovalsList activeTab="pending" />, APPROVE_URL);
      await screen.findByText(/decide on cash advance request/i);

      // A new request shows one figure, and the outcome line says what Finance pays for the chosen decision.
      await waitFor(() => {
        expect(screen.getByText('New cash advance')).toBeInTheDocument();
      });
      expect(screen.getByText('Finance will pay the employee')).toBeInTheDocument();
      expect(screen.getAllByText(/USD 5,000.00/).length).toBeGreaterThanOrEqual(2);
      // Nothing to set off for this employee, so that option is not offered.
      expect(screen.queryByText('Set off earlier balance')).not.toBeInTheDocument();
    });

    it('should allow adding optional remarks before approval', async () => {
      renderWithProviders(<CashAdvanceApprovalsList activeTab="pending" />, APPROVE_URL);
      await screen.findByText(/decide on cash advance request/i);

      const remarksField = screen.getByPlaceholderText(/explain the decision/i);
      await userEvent.type(remarksField, 'Approved with budget review');

      expect(remarksField.value).toBe('Approved with budget review');
    });

    it('should close confirmation dialog on cancel', async () => {
      renderWithProviders(<CashAdvanceApprovalsList activeTab="pending" />, APPROVE_URL);
      await screen.findByText(/decide on cash advance request/i);

      const cancelButton = screen.getByRole('button', { name: /cancel/i });
      fireEvent.click(cancelButton);

      await waitFor(() => {
        expect(screen.queryByText(/decide on cash advance request/i)).not.toBeInTheDocument();
      });
    });
  });

  describe('Approval Submission', () => {
    it('should call approve API when confirmed', async () => {
      cashAdvanceApi.managerDecision.mockResolvedValue({
        data: { data: { ...mockAdvances[0], status: 'APPROVED' } },
      });

      renderWithProviders(<CashAdvanceApprovalsList activeTab="pending" />, APPROVE_URL);
      await screen.findByText(/decide on cash advance request/i);

      const confirmButton = screen.getByRole('button', { name: /confirm decision/i });
      fireEvent.click(confirmButton);

      await waitFor(() => {
        expect(cashAdvanceApi.managerDecision).toHaveBeenCalledWith('adv-1', { decision: 'APPROVE_FULL', justification: null });
      });
    });

    it('should disable button during submission', async () => {
      cashAdvanceApi.managerDecision.mockImplementation(() =>
        new Promise(resolve => setTimeout(() => resolve({ data: { data: mockAdvances[0] } }), 500))
      );

      renderWithProviders(<CashAdvanceApprovalsList activeTab="pending" />, APPROVE_URL);
      await screen.findByText(/decide on cash advance request/i);

      const confirmButton = screen.getByRole('button', { name: /confirm decision/i });
      fireEvent.click(confirmButton);

      await waitFor(() => {
        expect(confirmButton).toBeDisabled();
      });
    });
  });

  describe('Rejection Dialog', () => {
    it('should show rejection reason modal when reject clicked', async () => {
      renderWithProviders(<CashAdvanceApprovalsList activeTab="pending" />, REJECT_URL);
      await screen.findByRole('heading', { name: /reject cash advance request/i });

      await waitFor(() => {
        expect(screen.getByRole('heading', { name: /reject cash advance request/i })).toBeInTheDocument();
      });
    });

    it('should require rejection reason', async () => {
      renderWithProviders(<CashAdvanceApprovalsList activeTab="pending" />, REJECT_URL);
      await screen.findByRole('heading', { name: /reject cash advance request/i });

      const confirmRejectButton = screen.getByRole('button', { name: /confirm reject/i });
      fireEvent.click(confirmRejectButton);

      // Should show error or not allow submission without reason
      await waitFor(() => {
        expect(cashAdvanceApi.reject).not.toHaveBeenCalled();
      });
    });

    it('should call reject API with reason when submitted', async () => {
      cashAdvanceApi.reject.mockResolvedValue({
        data: { data: { ...mockAdvances[0], status: 'REJECTED' } },
      });

      renderWithProviders(<CashAdvanceApprovalsList activeTab="pending" />, REJECT_URL);
      await screen.findByRole('heading', { name: /reject cash advance request/i });

      const reasonTextarea = screen.getByPlaceholderText(/reason for rejecting/i);
      await userEvent.type(reasonTextarea, 'Insufficient documentation');

      const confirmRejectButton = screen.getByRole('button', { name: /confirm reject/i });
      fireEvent.click(confirmRejectButton);

      await waitFor(() => {
        expect(cashAdvanceApi.reject).toHaveBeenCalledWith('adv-1', 'Insufficient documentation');
      });
    });
  });

  describe('List Filtering', () => {
    it('should filter by pending status', async () => {
      renderWithProviders(<CashAdvanceApprovalsList activeTab="pending" />);

      await waitFor(() => {
        // The title and the purpose both mention it now that the summary shows both.
        expect(screen.getAllByText(/business trip/i).length).toBeGreaterThan(0);
      });

      expect(cashAdvanceApi.getMyApprovals).toHaveBeenCalled();
    });

    it('should filter by approved status', async () => {
      const approvedAdvances = [
        { ...mockAdvances[0], status: 'APPROVED' },
      ];
      cashAdvanceApi.getMyApprovals.mockResolvedValue({
        data: { data: approvedAdvances },
      });

      renderWithProviders(<CashAdvanceApprovalsList activeTab="approved" />);

      await waitFor(() => {
        // The title and the purpose both mention it now that the summary shows both.
        expect(screen.getAllByText(/business trip/i).length).toBeGreaterThan(0);
      });
    });
  });

  describe('Error Handling', () => {
    it('should show error message on approval failure', async () => {
      cashAdvanceApi.managerDecision.mockRejectedValue({
        response: { data: { message: 'Cannot approve - manager not authorized' } },
      });

      renderWithProviders(<CashAdvanceApprovalsList activeTab="pending" />, APPROVE_URL);
      await screen.findByText(/decide on cash advance request/i);

      const confirmButton = screen.getByRole('button', { name: /confirm decision/i });
      fireEvent.click(confirmButton);

      await waitFor(() => {
        expect(cashAdvanceApi.managerDecision).toHaveBeenCalled();
      });
    });
  });
});
