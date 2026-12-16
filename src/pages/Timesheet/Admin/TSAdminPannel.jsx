import React, { useState, useEffect } from 'react';
import { useAuth } from '../../../contexts/AuthContext';
import AdminApprovalPage from './AdminApprovalPage';
import ManagerApprovalPage from '../ManagerApproval/ManagerApprovalPage';
import ReportingManagerApprovalPage from '../Reportingmanger/ReportingManagerApprovalPage';
import ReviewedTimesheetsModal from '../ManagerApproval/ReviewedTimesheetsModal';
import useMonthScope from '../components/useMonthScope';
import { ApprovalHeaderActions } from '../components/ApprovalChrome';
import { ClipboardCheck, History, ShieldCheck, UserCheck } from 'lucide-react';

const VIEW_ICONS = { manager: ClipboardCheck, reportingManager: UserCheck, admin: ShieldCheck };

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
    { value: 'manager', label: 'Manager View' },
    ...(isReportingManager ? [{ value: 'reportingManager', label: 'Reporting Manager' }] : []),
    ...(isAdmin ? [{ value: 'admin', label: 'Admin View' }] : []),
  ];

  const handleViewChange = (view) => {
    if (view === 'admin' && !isAdmin) return;
    if (view === 'reportingManager' && !isReportingManager) return;
    setActiveView(view);
  };

  const reviewedLogsButton = (
    <button
      type="button"
      onClick={() => setShowReviewedModal(true)}
      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 text-xs font-semibold text-[#0A0082] shadow-sm transition hover:border-[#0A0082]/40 hover:bg-[#0A0082]/[0.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/20"
    >
      <History size={14} aria-hidden="true" />
      Reviewed Logs
    </button>
  );


  return (
    <ApprovalHeaderActions.Provider value={reviewedLogsButton}>
    <div className="min-h-screen bg-slate-50/60 pt-3">
      {/* View switcher (tabs). Reviewed Logs and the month picker live in each view's header. */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-3 sm:px-4">
        {showToggle ? (
          <div
            role="tablist"
            aria-label="View as"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm"
          >
            <span className="hidden px-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400 sm:inline">
              View as
            </span>
            {viewOptions.map((opt) => {
              const Icon = VIEW_ICONS[opt.value];
              const selected = activeView === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => handleViewChange(opt.value)}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/30 ${
                    selected
                      ? "bg-[#0A0082] text-white shadow-sm"
                      : "text-slate-600 hover:bg-[#0A0082]/[0.05] hover:text-[#0A0082]"
                  }`}
                >
                  {Icon && <Icon size={14} aria-hidden="true" />}
                  {opt.label.replace(" View", "")}
                </button>
              );
            })}
          </div>
        ) : null}

      </div>

      <ReviewedTimesheetsModal
        isOpen={showReviewedModal}
        onClose={() => setShowReviewedModal(false)}
      />

      {/* --- Main Content Area --- */}
      <div>
        {activeView === 'manager' && <ManagerApprovalPage />}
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
    </div>
    </ApprovalHeaderActions.Provider>
  );
};

export default TSAdminPanel;
