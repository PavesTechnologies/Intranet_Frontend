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

const pendingAdvance = { advanceId: 'adv-pending', title: 'corporate card check', amount: 2000, currencyCode: 'INR', employeeId: '5100014', managerId: '5100023', status: 'SUBMITTED' };
const approvedAdvance = { advanceId: 'adv-approved', title: 'Mid-December short trip', amount: 1000, currencyCode: 'INR', employeeId: '5100014', managerId: '5100023', status: 'IN_PROGRESS' };
const card = (tripId, title) => ({ kind: 'CASH_ADVANCE', requestId: tripId, tripId, employeeId: '5100014', employeeName: 'Sindhu Yanala', title, requestedAt: '2026-12-11T10:00:00' });

const renderPage = (outcomes) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <table>
          <CardRequestApprovals advanceOutcomes={outcomes} />
          {outcomes.map((o) => <CashAdvanceApprovalsList key={o} activeTab={o} embedded />)}
        </table>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('company card requests are not listed twice', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authContext.useAuth.mockReturnValue({ user: { id: '5100023' }, hasRole: vi.fn(() => true) });
    cashAdvanceApi.getMyApprovals.mockImplementation(({ status }) =>
      Promise.resolve({ data: { data: status === 'APPROVED' ? [approvedAdvance] : status === 'REJECTED' ? [] : [pendingAdvance] } }));
    corporateCardApi.managerRequests.mockResolvedValue([
      card('adv-pending', 'ADV-1 (corporate card check)'),
      card('adv-approved', 'ADV-2 (Mid-December short trip)'),
      { kind: 'UPCOMING_TRIP', requestId: 'trip-1', tripId: null, employeeId: '5100014', employeeName: 'Sindhu Yanala', title: 'Pune visit' },
    ]);
  });

  it('All tab: cards for advances in the table move to their rows; others are their own rows', async () => {
    renderPage(['pending', 'approved', 'rejected']);
    await waitFor(() => expect(screen.getByText('Mid-December short trip')).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByText(/ADV-2 \(Mid-December short trip\)/)).not.toBeInTheDocument());
    expect(screen.queryByText(/ADV-1 \(corporate card check\)/)).not.toBeInTheDocument();
    expect(screen.getByText(/Pune visit/)).toBeInTheDocument();
    // The remaining card request is one row of the table, not a separate panel.
    expect(document.querySelectorAll('tbody[data-card-requests] tr')).toHaveLength(1);
    expect(screen.getByText(/Company card requested/)).toBeInTheDocument();
    expect(screen.getByText(/Company card waiting · Decide/)).toBeInTheDocument();
  });

  it('Pending tab: a card whose advance is already decided is its own row', async () => {
    renderPage(['pending']);
    await waitFor(() => expect(screen.getByText(/ADV-2 \(Mid-December short trip\)/)).toBeInTheDocument());
    expect(screen.queryByText(/ADV-1 \(corporate card check\)/)).not.toBeInTheDocument();
  });

  it('does not show a card row first while the advances table is still loading', async () => {
    let release;
    cashAdvanceApi.getMyApprovals.mockImplementation(() => new Promise((resolve) => { release = () => resolve({ data: { data: [pendingAdvance] } }); }));
    renderPage(['pending']);
    await waitFor(() => expect(corporateCardApi.managerRequests).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(/ADV-1 \(corporate card check\)/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Pune visit/)).not.toBeInTheDocument();

    release();
    await waitFor(() => expect(screen.getByText(/Pune visit/)).toBeInTheDocument());
    expect(screen.queryByText(/ADV-1 \(corporate card check\)/)).not.toBeInTheDocument();
    expect(screen.getByText(/Company card requested/)).toBeInTheDocument();
  });
});
