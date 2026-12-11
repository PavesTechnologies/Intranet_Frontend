import React, { useState, useEffect } from 'react';
import { useAuth } from '../../../contexts/AuthContext';
import AdminApprovalPage from './AdminApprovalPage';
import ManagerApprovalPage from '../ManagerApproval/ManagerApprovalPage';
import ReportingManagerApprovalPage from '../Reportingmanger/ReportingManagerApprovalPage';
import { History } from 'lucide-react';
import ReviewedTimesheetsModal from '../ManagerApproval/ReviewedTimesheetsModal';
import useMonthScope from '../components/useMonthScope';
import MonthScopeSelect from '../components/MonthScopeSelect';

const TSAdminPanel = () => {
  const { user } = useAuth();
  const [activeView, setActiveView] = useState('manager');
  const [showReviewedModal, setShowReviewedModal] = useState(false);

  // The Admin view's month scope lives up here because its control sits in this
  // toolbar, left of Reviewed Logs. The Manager and Reporting Manager views keep
  // their own scope, since their controls sit inside their own headers.
  const adminMonthScope = useMonthScope();
  const [adminLoading, setAdminLoading] = useState(false);
  const isAdmin = user?.permissions?.includes("TIMESHEET_ADMIN");
  const isReportingManager = user?.permissions?.includes(
    "REVIEW_INTERNAL_TIMESHEET",
  );

  useEffect(() => {
    if (isAdmin) {
      setActiveView('admin');
    } else if (isReportingManager) {
      setActiveView('reportingManager');
    } else {
      setActiveView('manager');
    }
  }, [isAdmin, isReportingManager]);

  const showToggle = isAdmin || isReportingManager;

  const viewOptions = [
    { value: 'manager', label: 'Manager' },
    ...(isReportingManager ? [{ value: 'reportingManager', label: 'Reporting Manager' }] : []),
    ...(isAdmin ? [{ value: 'admin', label: 'Admin' }] : []),
  ];

  const handleViewChange = (view) => {
    if (view === 'admin' && !isAdmin) return;
    if (view === 'reportingManager' && !isReportingManager) return;
    setActiveView(view);
  };

  // Page-level actions (Reviewed logs, View as). The Manager view shows them in
  // its own header row; the other two views get this slim bar above their page.
  const panelActions = (
    <>
      <button
        type="button"
        onClick={() => setShowReviewedModal(true)}
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40"
      >
        <History size={14} className="text-gray-500" aria-hidden="true" />
        Reviewed logs
      </button>
      {showToggle && (
        <div
          role="radiogroup"
          aria-label="View as"
          className="inline-flex h-8 items-center rounded-md border border-gray-200 bg-white p-0.5"
        >
          {viewOptions.map((o) => {
            const on = activeView === o.value;
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => handleViewChange(o.value)}
                className={`h-6 whitespace-nowrap rounded px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 ${
                  on ? "bg-brand-primary text-white" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                }`}
              >
                {o.label}
              </button>
            );
          })}
        </div>
      )}
    </>
  );

  return (
    <div className="min-h-full">
      {activeView !== 'manager' && (
        <div className="flex flex-wrap items-center justify-end gap-2 px-4 pt-4 sm:px-6">
          {activeView === 'admin' && isAdmin && (
            <MonthScopeSelect
              options={adminMonthScope.options}
              value={adminMonthScope.monthKey}
              onChange={adminMonthScope.setMonthKey}
              disabled={adminLoading}
            />
          )}
          {panelActions}
        </div>
      )}

      <ReviewedTimesheetsModal
        isOpen={showReviewedModal}
        onClose={() => setShowReviewedModal(false)}
      />

      {activeView === 'manager' && <ManagerApprovalPage headerActions={panelActions} />}
      {activeView === 'reportingManager' && isReportingManager && (
        <ReportingManagerApprovalPage />
      )}
      {activeView === 'admin' && isAdmin && (
        <AdminApprovalPage
          monthScope={adminMonthScope}
          onLoadingChange={setAdminLoading}
        />
      )}
    </div>
  );
};

export default TSAdminPanel;
