import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';

function RequestPage() {
  return <p>card request page {useParams().requestId}</p>;
}
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import CardRequestApprovals from '../CardRequestApprovals';
import { corporateCardApi } from '../../../api/corporateCardApi';

vi.mock('../../../api/corporateCardApi', async () => {
  const actual = await vi.importActual('../../../api/corporateCardApi');
  const managerRequests = vi.fn();
  return {
    ...actual,
    corporateCardApi: { ...actual.corporateCardApi, managerRequests, approveRequest: vi.fn(), rejectRequest: vi.fn() },
    managerCardRequestsQuery: { ...actual.managerCardRequestsQuery, queryFn: () => managerRequests() },
  };
});
vi.mock('@/components/toastfy/toast');

const request = {
  kind: 'UPCOMING_TRIP', requestId: 'req-1', tripId: null, employeeId: '5100014', employeeName: 'Sindhu Yanala',
  title: 'corporate card', startDate: '2026-12-18', endDate: '2026-12-19', amountNeeded: 2000,
  neededByDate: '2026-12-17', settlementDueDate: '2027-01-09', note: 'need it for business', requestedAt: '2026-12-16T10:00:00',
};

const renderRows = (props = {}) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<table><CardRequestApprovals {...props} /></table>} />
          <Route path="/expense-management/approvals/corporate-card/:requestId" element={<RequestPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('company card requests as rows of the approvals table', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    corporateCardApi.managerRequests.mockResolvedValue([request]);
    corporateCardApi.approveRequest.mockResolvedValue({});
    corporateCardApi.rejectRequest.mockResolvedValue({});
  });

  it('shows the request in the table columns with its dates, and reports one row', async () => {
    const onRowCount = vi.fn();
    renderRows({ onRowCount });
    const row = await screen.findByRole('row');
    expect(within(row).getByText('Corporate card', { selector: 'span' })).toBeInTheDocument();
    expect(within(row).getByText('Sindhu Yanala')).toBeInTheDocument();
    expect(within(row).getByText(/Needed by 17 Dec 2026 · Expenses by 09 Jan 2027/)).toBeInTheDocument();
    expect(within(row).getByText('Pending manager')).toBeInTheDocument();
    expect(row.querySelectorAll('td')).toHaveLength(9);
    await waitFor(() => expect(onRowCount).toHaveBeenCalledWith(1));
  });

  it('approve and reject open the request first, to be checked and decided there', async () => {
    renderRows();
    fireEvent.click(await screen.findByRole('button', { name: /approve card request from sindhu yanala/i }));
    expect(await screen.findByText('card request page req-1')).toBeInTheDocument();
    expect(corporateCardApi.approveRequest).not.toHaveBeenCalled();
  });

  it('reject on the row opens the request too', async () => {
    renderRows();
    fireEvent.click(await screen.findByRole('button', { name: /reject card request from sindhu yanala/i }));
    expect(await screen.findByText('card request page req-1')).toBeInTheDocument();
    expect(corporateCardApi.rejectRequest).not.toHaveBeenCalled();
  });

  it('is filtered by the page search', async () => {
    const onRowCount = vi.fn();
    renderRows({ searchTerm: 'nothing like this', onRowCount });
    await waitFor(() => expect(onRowCount).toHaveBeenCalledWith(0));
    expect(screen.queryByRole('row')).not.toBeInTheDocument();
  });
});
