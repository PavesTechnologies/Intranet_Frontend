import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import CardRequestApprovals from '../CardRequestApprovals';
import CashAdvanceApprovalsList from '../CashAdvanceApprovalsList';
import { cashAdvanceApi } from '../../../api/cashAdvanceApi';
import { corporateCardApi } from '../../../api/corporateCardApi';
import * as authContext from '@/contexts/AuthContext';

vi.mock('../../../api/cashAdvanceApi');
vi.mock('../../../api/corporateCardApi', async () => {
  const actual = await vi.importActual('../../../api/corporateCardApi');
  const managerRequests = vi.fn();
  return {
    ...actual,
    corporateCardApi: { ...actual.corporateCardApi, managerRequests },
    managerCardRequestsQuery: { ...actual.managerCardRequestsQuery, queryFn: () => managerRequests() },
  };
});
vi.mock('@/contexts/AuthContext');
vi.mock('@/components/toastfy/toast');
vi.mock('react-router-dom', async () => ({
  ...await vi.importActual('react-router-dom'),
  useNavigate: () => vi.fn(),
}));

const pendingAdvance = { advanceId: 'adv-pending', title: 'Client visit cash', amount: 2000, currencyCode: 'INR', employeeId: '5100014', managerId: '5100023', status: 'SUBMITTED' };
// A legacy card-type advance (moved to card requests): never shown as a cash advance.
const legacyCardAdvance = { advanceId: 'adv-card', title: 'Old card ask', requestType: 'CORPORATE_CARD', amount: 5000, currencyCode: 'INR', employeeId: '5100014', managerId: '5100023', status: 'SUBMITTED' };
const cardRequest = { kind: 'CARD_REQUEST', requestId: 'ccr-1', tripId: 'ccr-1', employeeId: '5100014', employeeName: 'Sindhu Yanala', title: 'CCR-2026-0001 · Pune visit', amountNeeded: 8000, requestedAt: '2026-12-11T10:00:00' };

const renderBoth = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <table>
          <CardRequestApprovals />
          <CashAdvanceApprovalsList activeTab="pending" embedded />
        </table>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('company card requests are decided separately from cash advances', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authContext.useAuth.mockReturnValue({ user: { id: '5100023' }, hasRole: vi.fn(() => true) });
    cashAdvanceApi.getMyApprovals.mockResolvedValue({ data: { data: [pendingAdvance, legacyCardAdvance] } });
    corporateCardApi.managerRequests.mockResolvedValue([cardRequest]);
  });

  it('lists the card request as its own row, and nothing about cards on the advance row', async () => {
    renderBoth();
    await waitFor(() => expect(screen.getByText('Client visit cash')).toBeInTheDocument());
    await waitFor(() => expect(document.querySelectorAll('tbody[data-card-requests] tr')).toHaveLength(1));
    expect(screen.getByText(/Pune visit/)).toBeInTheDocument();
    // No merged approval: no card chip on the advance row.
    expect(document.querySelector('[data-card-request-chip]')).toBeNull();
    expect(screen.queryByText(/Company card requested/)).not.toBeInTheDocument();
  });

  it('does not list a legacy card-type advance among cash advances', async () => {
    renderBoth();
    await waitFor(() => expect(screen.getByText('Client visit cash')).toBeInTheDocument());
    expect(screen.queryByText('Old card ask')).not.toBeInTheDocument();
    expect(screen.queryByText(/Corporate card request/)).not.toBeInTheDocument();
  });
});
