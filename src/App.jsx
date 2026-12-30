import React, { useEffect, lazy, Suspense } from "react";
import "react-phone-input-2/lib/style.css";
import { Toaster } from "react-hot-toast";

import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";

import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { NotificationProvider } from "./contexts/NotificationContext";

import LoginPage from "./pages/LoginPage";
import Layout from "./components/Layout/Layout";
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Calendar = lazy(() => import("./pages/Calendar"));

// Finance Management landing page: the unified Financial Overview (AR + AP + Expenses) — frontend sample data only
const FinancialOverview = lazy(() => import("./pages/finance/overview/FinancialOverview"));
import { FINANCE_ALL_ROLES, AR_MAKER_ROLES, AR_CHECKER_ROLES, AR_ALL_ROLES, AR_FINANCE_ROLES, XMS_APPROVALS_PAGE_ROLES } from "./config/sidebarConfig";

// Accounts Payable
import { AP_ROUTES } from "./pages/accounts-payable/constants/routes";
import { AP_ALL_ROLES } from "./pages/accounts-payable/constants/apRoles";
import { AP_MANAGEMENT_ANY } from "./pages/accounts-payable/constants/paymentTerms";
import { VENDOR_PERMISSIONS, VENDOR_ANY_PERMISSIONS } from "./pages/accounts-payable/constants/vendorPermissions";
const APDashboardPage = lazy(() => import("./pages/accounts-payable/dashboard/pages/APDashboardPage.jsx"));
const DashboardActivityPage = lazy(() => import("./pages/accounts-payable/dashboard/pages/DashboardActivityPage.jsx"));
const VendorListPage = lazy(() => import("./pages/accounts-payable/vendor/pages/VendorListPage.jsx"));
const VendorDetailPage = lazy(() => import("./pages/accounts-payable/vendor/pages/VendorDetailPage.jsx"));
const VendorOnboardingPage = lazy(() => import("./pages/accounts-payable/vendor/pages/VendorOnboardingPage.jsx"));
const VendorUpdatePage = lazy(() => import("./pages/accounts-payable/vendor/pages/VendorUpdatePage.jsx"));
const InternalRequestsPage = lazy(() => import("./pages/accounts-payable/vendor/pages/InternalRequestsPage.jsx"));
const InternalRequestDetailPage = lazy(() => import("./pages/accounts-payable/vendor/pages/InternalRequestDetailPage.jsx"));
const InvoiceUploadPage = lazy(() => import("./pages/accounts-payable/invoice/pages/InvoiceUploadPage.jsx"));
const InvoiceBulkUploadPage = lazy(() => import("./pages/accounts-payable/invoice/pages/InvoiceBulkUploadPage.jsx"));
const InvoiceBulkBatchPage = lazy(() => import("./pages/accounts-payable/invoice/pages/InvoiceBulkBatchPage.jsx"));
const InvoiceReviewWorkbenchPage = lazy(() => import("./pages/accounts-payable/invoice/pages/InvoiceReviewWorkbenchPage.jsx"));
const APAutomationPage = lazy(() => import("./pages/accounts-payable/automation/pages/APAutomationPage.jsx"));
import { AP_AUTOMATION_PERMISSIONS } from "./pages/accounts-payable/constants/apAutomation";
import { APPROVAL_PERMISSIONS as REVIEW_SEND_PERMISSIONS } from "./pages/accounts-payable/constants/approvalPermissions";
const InvoiceOcrReviewQueuePage = lazy(() => import("./pages/accounts-payable/invoice/pages/InvoiceOcrReviewQueuePage.jsx"));
const InvoiceValidationQueuePage = lazy(() => import("./pages/accounts-payable/invoice/pages/InvoiceValidationQueuePage.jsx"));
const InvoiceListPage = lazy(() => import("./pages/accounts-payable/invoice/pages/InvoiceListPage.jsx"));
const InvoiceDetailPage = lazy(() => import("./pages/accounts-payable/invoice/pages/InvoiceDetailPage.jsx"));
const PaymentReadyPage = lazy(() => import("./pages/accounts-payable/payment/pages/PaymentReadyPage.jsx"));
const PaymentHistoryPage = lazy(() => import("./pages/accounts-payable/payment/pages/PaymentHistoryPage.jsx"));
const PaymentMarkAsPaidPage = lazy(() => import("./pages/accounts-payable/payment/pages/PaymentMarkAsPaidPage.jsx"));
const PaymentInvoiceDetailPage = lazy(() => import("./pages/accounts-payable/payment/pages/PaymentInvoiceDetailPage.jsx"));
const TdsTrackingPage = lazy(() => import("./pages/accounts-payable/tds-tracking/pages/TdsTrackingPage.jsx"));
const TdsTrackingDetailPage = lazy(() => import("./pages/accounts-payable/tds-tracking/pages/TdsTrackingDetailPage.jsx"));
const TdsChallansPage = lazy(() => import("./pages/accounts-payable/tds-tracking/pages/TdsChallansPage.jsx"));
const TdsChallanNewPage = lazy(() => import("./pages/accounts-payable/tds-tracking/pages/TdsChallanNewPage.jsx"));
const TdsFilingNewPage = lazy(() => import("./pages/accounts-payable/tds-tracking/pages/TdsFilingNewPage.jsx"));
const BulkImportPage = lazy(() => import("./pages/accounts-payable/bulk-import/pages/BulkImportPage.jsx"));
const RecurringSchedulesPage = lazy(() => import("./pages/accounts-payable/recurring/pages/RecurringSchedulesPage.jsx"));
const GstItcPage = lazy(() => import("./pages/accounts-payable/gst/pages/GstItcPage.jsx"));
const ApGuidePage = lazy(() => import("./pages/accounts-payable/guide/pages/ApGuidePage.jsx"));
const AccountingExportPage = lazy(() => import("./pages/accounts-payable/accounting-export/pages/AccountingExportPage.jsx"));
const VendorNotesPage = lazy(() => import("./pages/accounts-payable/vendor-notes/pages/VendorNotesPage.jsx"));
const WorkAssignmentPage = lazy(() => import("./pages/accounts-payable/work-assignment/pages/WorkAssignmentPage.jsx"));
import { WORK_ASSIGN_LEAD_PERMISSIONS } from "./pages/accounts-payable/constants/workAssignment";
import { VENDOR_NOTE_VIEW_PERMISSIONS } from "./pages/accounts-payable/constants/vendorNotes";
import { GST_ITC_VIEW_PERMISSIONS } from "./pages/accounts-payable/constants/gstItc";
import { ACCOUNTING_EXPORT_PERMISSIONS } from "./pages/accounts-payable/constants/accountingExport";
import { RECURRING_VIEW_PERMISSIONS } from "./pages/accounts-payable/constants/recurring";
const BulkImportJobPage = lazy(() => import("./pages/accounts-payable/bulk-import/pages/BulkImportJobPage.jsx"));
import { PAYMENT_ANY_VIEW_PERMISSIONS } from "./pages/accounts-payable/constants/paymentPermissions";
import { TDS_TRACKING_ANY_VIEW_PERMISSIONS } from "./pages/accounts-payable/constants/tdsTrackingPermissions";
const PaymentQueuePage = lazy(() => import("./pages/accounts-payable/payment/pages/PaymentQueuePage.jsx"));
import PaymentDetailsPage from "./pages/accounts-payable/payment/pages/PaymentDetailsPage.jsx";
const APReportsPage = lazy(() => import("./pages/accounts-payable/reports/pages/APReportsPage.jsx"));
const APSettingsPage = lazy(() => import("./pages/accounts-payable/settings/pages/APSettingsPage.jsx"));
const SystemConfigurationPage = lazy(() => import("./pages/accounts-payable/system-configuration/pages/SystemConfigurationPage.jsx"));
const ApprovalPolicyFormPage = lazy(() => import("./pages/accounts-payable/system-configuration/pages/ApprovalPolicyFormPage.jsx"));
import { APPROVAL_PERMISSIONS } from "./pages/accounts-payable/constants/approvalPermissions";
import { INVOICE_PERMISSIONS } from "./pages/accounts-payable/constants/invoicePermissions";
import {
  PROCUREMENT_PERMISSIONS,
  PROCUREMENT_ANY_VIEW_PERMISSIONS,
  ONBOARDING_ANY,
} from "./pages/accounts-payable/constants/procurementPermissions";
const ProcurementPage = lazy(() => import("./pages/accounts-payable/procurement/pages/ProcurementPage.jsx"));
const PrDetailPage = lazy(() => import("./pages/accounts-payable/procurement/pages/PrDetailPage.jsx"));
const PurchaseOrderDetailPage = lazy(() => import("./pages/accounts-payable/procurement/pages/PurchaseOrderDetailPage.jsx"));
const RfqDetailPage = lazy(() => import("./pages/accounts-payable/procurement/pages/RfqDetailPage.jsx"));
const NotificationCenterPage = lazy(() => import("./pages/accounts-payable/notifications/pages/NotificationCenterPage.jsx"));


// Resource Management
const AdminPannel = lazy(() => import("./pages/resource_management/pages/admin/AdminPannel.jsx"));
const ClientPage = lazy(() => import("./pages/resource_management/models/ClientPage.jsx"));
const AssetList = lazy(() => import("./pages/resource_management/assests/AssetList.jsx"));
const AssetDetail = lazy(() => import("./pages/resource_management/assests/AssetDetail.jsx"));
const RMSProjectList = lazy(() => import("./pages/resource_management/pages/project/RMSProjectList.jsx"));
const RMSProjectDetails = lazy(() => import("./pages/resource_management/pages/project/RMSProjectDetails.jsx"));
const WorkforceAvailability = lazy(() => import("./pages/resource_management/pages/workforce/WorkforceAvailability.jsx"));
const ResourceIntelligenceCenter = lazy(() => import("./pages/resource_management/components/resource-intelligence/ResourceIntelligenceCenter.jsx"));
const DemandWorkspacePage = lazy(() => import("./pages/resource_management/demand/pages/DemandWorkspacePage.jsx"));
const DemandDetailPage = lazy(() => import("./pages/resource_management/demand/pages/DemandDetailPage.jsx"));
const PMRoleOffPage = lazy(() => import("./pages/resource_management/pages/roleoff/pm.js"));
const RMRoleOffPage = lazy(() => import("./pages/resource_management/pages/roleoff/rm.js"));
const DMRoleOffPage = lazy(() => import("./pages/resource_management/pages/roleoff/dm.js"));
const BenchPage = lazy(() => import("./pages/resource_management/bench/pages/BenchPage.jsx"));
const RoleOffDashboard = lazy(() => import("./pages/resource_management/pages/roleoff/RoleOffDashboard.jsx"));
const BenchPoolDashboard = lazy(() => import("./pages/resource_management/bench/pages/BenchPoolDashboard.jsx"));
const UtilizationPerformanceDashboard = lazy(() => import("./pages/resource_management/bench/pages/UtilizationPerformanceDashboard.jsx"));
const OperationalProjectDetailPage = lazy(() => import("./pages/resource_management/bench/pages/OperationalProjectDetailPage.jsx"));
const UtilizationReportingDashboard = lazy(() => import("./pages/resource_management/bench/pages/UtilizationReportingDashboard.jsx"));

// Timesheets

const InitialPasswordSetup = lazy(() => import("./pages/UserManagement/auth/InitialPasswordSetup"));
const TimesheetHistoryPage = lazy(() => import("./pages/Timesheet/TimesheetHistoryPage"));
import ManagerApprovalPage from "./pages/Timesheet/ManagerApproval/ManagerApprovalPage";
const DashboardPage = lazy(() => import("./pages/Timesheet/DashboardPage"));
const ManagerDashboard = lazy(() => import("./pages/Timesheet/ManagerDashboard"));
const IntranetForm = lazy(() => import("./components/forms/IntranetForm"));
const ReportDashboard = lazy(() => import("./pages/Timesheet/ReportDashboard"));
const MonthlyTSReport = lazy(() => import("./pages/Timesheet/MonthlyTSReport"));
const ManagerReportSection = lazy(() => import("./pages/Timesheet/ManagerReportSection"));
const ManagerMonthlyReport = lazy(() => import("./pages/Timesheet/ManagerMonthlyReport"));
const TSAdminPanel = lazy(() => import("./pages/Timesheet/Admin/TSAdminPannel.jsx"));
const TimesheetHistory = lazy(() => import("./pages/Timesheet/TimesheetHistory.jsx"));

// ✅ Project Management
const ProjectDashboard = lazy(() => import("./pages/Projects/manager/ProjectDashboard"));
import Summary from "./pages/Projects/Summary/Summary.jsx";
// import Backlog from "./pages/Projects/manager/Backlog/Backlog";
import Board from "./pages/Projects/manager/Board";
import CreateProjectModal from "./pages/Projects/manager/CreateProjectModal";
const ProjectTabs = lazy(() => import("./pages/Projects/manager/ProjectTabs"));
import ReadOnlyDashboard from "./pages/Projects/User/ReadOnlyDashboard";

import UserBacklog from "./pages/Projects/User/UserBacklog/userbacklog";
import UserProjectTabs from "./pages/Projects/User/UserProjectTabs";
const ProjectList = lazy(() => import("./pages/Projects/manager/ProjectList"));
import UserProjectList from "./pages/Projects/User/UserProjectList";
import EmployeePerformance from "./pages/Projects/manager/EmployeePerformance";
import Userprofile from "./pages/Projects/User/Userprofile";
const IssueTracker = lazy(() => import("./pages/Projects/manager/Backlog/IssueTracker"));
const ViewSheet = lazy(() => import("./pages/Projects/manager/Backlog/ViewSheet"));
const ProjectStatusReportWrapper = lazy(() => import("./pages/Projects/manager/ProjectStatusReportWrapper"));
import UserIssueTracker from "./pages/Projects/User/UserBacklog/IssueTracker";
const CycleRunsPage = lazy(() => import("./pages/Projects/Testmanagement/TestExecution/CycleRunsPage"));
const AddCasesFromProjectModal = lazy(() => import("./pages/Projects/Testmanagement/TestDesign/modals/AddCasesFromProjectModal.jsx"));
const MyWorkPage = lazy(() => import("./pages/Projects/MyWork/MyWorkPage"));
// ✅ Employee Onboarding
const EmpDashboard = lazy(() => import("./pages/employee-onboarding/EmpDashboard.jsx"));
const EmployeeProfileView = lazy(() => import("./pages/employee-onboarding/employeeProfile/EmployeeProfileView.jsx"));
const CreateOffer = lazy(() => import("./pages/employee-onboarding/components/CreateOffer"));
const BulkUpload = lazy(() => import("./pages/employee-onboarding/components/BulkUpload.jsx"));
const ViewEmpDetails = lazy(() => import("./pages/employee-onboarding/components/ViewEmpDetails.jsx"));
const HrConfiguration = lazy(() => import("./pages/employee-onboarding/hr-configuration/HrConfiguration.jsx"));
const CountryManagement = lazy(() => import("./pages/employee-onboarding/hr-configuration/country/CountryManagement.jsx"));
const IdentityTypeManagement = lazy(() => import("./pages/employee-onboarding/hr-configuration/identity/IdentityTypeManagement.jsx"));
const CountryIdentityMapping = lazy(() => import("./pages/employee-onboarding/hr-configuration/mapping/CountryIdentityMapping.jsx"));
const EducationDashboard = lazy(() => import("./pages/employee-onboarding/hr-configuration/education/EducationDashboard.jsx"));
const EducationLevelManagement = lazy(() => import("./pages/employee-onboarding/hr-configuration/education/levels/EducationLevelManagement.jsx"));
const EducationDocumentManagement = lazy(() => import("./pages/employee-onboarding/hr-configuration/education/documents/EducationDocumentManagement.jsx"));
const CountryEducationMapping = lazy(() => import("./pages/employee-onboarding/hr-configuration/education/mapping/CountryEducationMapping.jsx"));
const DegreeMasterManagement = lazy(() => import("./pages/employee-onboarding/hr-configuration/education/degrees/DegreeMasterManagement.jsx"));

// import AdminApprovalActions from "./pages/employee-onboarding/admin/AdminApprovalActions.jsx";
const AdminApprovalDashboard = lazy(() => import("./pages/employee-onboarding/admin/AdminApprovalDashboard.jsx")); import AdminOfferView from "./pages/employee-onboarding/admin/AdminOfferView.jsx";

// AI Screening (AIRS)
const RecruiterDashboardPage = lazy(() => import("./pages/airs/dashboard/RecruiterDashboardPage.jsx"));
const JdLibrary = lazy(() => import("./pages/airs/pages/JdLibrary.jsx"));
const JdCreate = lazy(() => import("./pages/airs/pages/JdCreate.jsx"));
const JdDetails = lazy(() => import("./pages/airs/pages/JdDetails.jsx"));
const Campaigns = lazy(() => import("./pages/airs/campaigns/Campaigns.jsx"));
const CampaignDetails = lazy(() => import("./pages/airs/campaigns/CampaignDetails.jsx"));

import AirsPlaceholder from "./pages/airs/pages/AirsPlaceholder.jsx";

const ResumeIntakePage = lazy(() => import("./pages/airs/resume-intake/ResumeIntakePage.jsx"));
const IntakeFlowPage = lazy(() => import("./pages/airs/resume-intake/intake/IntakeFlowPage.jsx"));
const ReviewPage = lazy(() => import("./pages/airs/resume-intake/intake/ReviewPage.jsx"));
const CandidateScorePage = lazy(() => import("./pages/airs/candidates/CandidateScore/CandidateScorePage.jsx"));
const HMReviewPage = lazy(() => import("./pages/airs/hm-review/HMReviewPage.jsx"));
const InterviewCalendarPage = lazy(() => import("./pages/airs/interview-calendar/InterviewCalendarPage.jsx"));
const PipelineBoardPage = lazy(() => import("./pages/airs/pipeline/PipelineBoardPage.jsx"));
const PipelineCandidateScorecardPage = lazy(() => import("./pages/airs/pipeline/PipelineCandidateScorecardPage.jsx"));
const TalentPoolPage = lazy(() => import("./pages/airs/talent-pool/TalentPoolPage.jsx"));
const TalentPoolCandidateProfilePage = lazy(() => import("./pages/airs/talent-pool/profile/TalentPoolCandidateProfilePage.jsx"));
const SettingsPage = lazy(() => import("./pages/airs/settings/SettingsPage.jsx"));
const SkillOntologyPage = lazy(() => import("./pages/airs/skill-ontology/SkillOntologyPage.jsx"));
const SkillDetailPage = lazy(() => import("./pages/airs/skill-ontology/SkillDetailPage.jsx"));
const HierarchyPage = lazy(() => import("./pages/airs/skill-ontology/HierarchyPage.jsx"));
const UnknownSkillDetailPage = lazy(() => import("./pages/airs/skill-ontology/UnknownSkillDetailPage.jsx"));
const PromptTemplatesPage = lazy(() => import("./pages/airs/prompt-templates/PromptTemplatesPage.jsx"));
const PromptTemplateViewPage = lazy(() => import("./pages/airs/prompt-templates/PromptTemplateViewPage.jsx"));

const AdminOfferLettersDashboard = lazy(() => import("./pages/employee-onboarding/admin/AdminOfferLettersDashboard.jsx"));
const HrOnboardingDashboard = lazy(() => import("./pages/employee-onboarding/hr/HrOnboardingDashboard.jsx"));
const HrProfileView = lazy(() => import("./pages/employee-onboarding/hr/HrProfileView.jsx"));
const BackgroundCheckPage = lazy(() => import("./pages/employee-onboarding/hr/BackgroundCheckPage.jsx"));
const OnboardingTask = lazy(() => import("./pages/employee-onboarding/onboarding-task/OnboardingTask.jsx"));
const EmployeeDirectory = lazy(() => import("./pages/employee-onboarding/employee-directory/EmployeeDirectory.jsx"));
const EmployeeVerification = lazy(() => import("./pages/employee-onboarding/employee-verification/EmployeeVerification.jsx"));
const EmployeeDocumentsTemplate = lazy(() => import("./pages/employee-onboarding/employee-documents-template/EmployeeDocumentsTemplate.jsx"));
const OrganizationTree = lazy(() => import("./pages/employee-onboarding/organization-tree/OrganizationTree.jsx"));
const SummaryPage = lazy(() => import("./pages/employee-onboarding/summary-page/SummaryPage.jsx"));
const EmployeeDocumentsPage = lazy(() => import("./pages/employee-onboarding/employeedocuments/EmployeeDocuments.jsx"));
const HeadcountDemographicsPage = lazy(() => import("./pages/employee-onboarding/analytics/HeadcountDemographics.jsx"));
const EmployeeListPage = lazy(() => import("./pages/employee-onboarding/employeelist/EmployeeList.jsx"));
import EmployeeCredentials from "./pages/employee-onboarding/employee-credentials/EmployeeCredentials.jsx";
const CoreEmployeeDetails = lazy(() => import("./pages/employee-onboarding/core-employee/CoreEmployeeDetailsDashboard.jsx"));
const EmployeeOnboardingLayout = lazy(() => import("./pages/employee-onboarding/EmployeeOnboardingLayout.jsx"));
const OnboardingSummary = lazy(() => import("./pages/employee-onboarding/summary-page/OnboardingSummary.jsx"));
const DepartmentsMappingDashboard = lazy(() => import("./pages/employee-onboarding/hr-configuration/departments/DepartmentsMappingDashboard.jsx"));
const DepartmentsList = lazy(() => import("./pages/employee-onboarding/hr-configuration/departments/departmentsList/DepartmentsList.jsx"));
const DesignationsList = lazy(() => import("./pages/employee-onboarding/hr-configuration/departments/designationsList/DesignationsList.jsx"));
const WeeklyJoiningDashboard = lazy(() => import("./pages/employee-onboarding/weekly-joining-report-dashboard/WeeklyJoiningDashboard.jsx"));
const DocumentTemplates = lazy(() => import("./pages/employee-onboarding/document-templates/DocumentTemplates.jsx"));
const ManageSkillTaxonomy = lazy(() => import("./pages/employee-onboarding/manage-skill-taxonomy/ManageSkillTaxonomy.jsx"));
const AddCertificate = lazy(() => import("./pages/employee-onboarding/manage-skill-taxonomy/AddCertificate.jsx"));

import EmployeeDocuments from "./pages/employee-onboarding/employeedocuments/EmployeeDocuments.jsx";

const OfferPreview = lazy(() => import("./pages/employee-onboarding/offer-preview/OfferPreview.jsx"));
const FinalOfferPreview = lazy(() => import("./pages/employee-onboarding/final-offer-preview/FinalOfferPreview.jsx"));
const OfferGeneratedPreview = lazy(() => import("./pages/employee-onboarding/offer-generated-preview/OfferGeneratedPreview.jsx"));

// ✅ Expense Management (XMS)
const XmsDashboardPage = lazy(() => import("./pages/expense-management/pages/dashboard/DashboardPage.jsx"));
const XmsCreateExpensePage = lazy(() => import("./pages/expense-management/pages/expenses/CreateExpensePage.jsx"));
/** Old supplementary-payments address: open AP Payments on pending supplementary claims, keeping ?pay=<paymentId>. */
function SupplementaryPaymentsRedirect() {
  const params = new URLSearchParams(window.location.search);
  const next = new URLSearchParams({ tab: "TO_PAY", type: "SUPPLEMENTARY" });
  if (params.get("pay")) next.set("pay", params.get("pay"));
  return <Navigate to={`/expense-management/ap-payments/queue?${next}`} replace />;
}
const XmsSupplementaryClaimsPage = lazy(() => import("./pages/expense-management/pages/supplementary/SupplementaryClaimsPage.jsx"));
const XmsSupplementaryClaimDetailPage = lazy(() => import("./pages/expense-management/pages/supplementary/SupplementaryClaimDetailPage.jsx"));
const XmsSupplementaryQueuePage = lazy(() => import("./pages/expense-management/pages/supplementary/SupplementaryQueuePage.jsx"));
const XmsFinanceCreateSupplementaryPage = lazy(() => import("./pages/expense-management/pages/supplementary/FinanceCreateSupplementaryPage.jsx"));
const XmsFinanceReceiptReleasePage = lazy(() => import("./pages/expense-management/pages/supplementary/FinanceReceiptReleasePage.jsx"));
const XmsMyExpensesPage = lazy(() => import("./pages/expense-management/pages/expenses/MyExpensesPage.jsx"));
const XmsAllExpensesPage = lazy(() => import("./pages/expense-management/pages/expenses/AllExpensesPage.jsx"));
const XmsExpenseReportsPage = lazy(() => import("./pages/expense-management/pages/expenses/ExpenseReportsPage.jsx"));
const XmsExpenseReportDetailPage = lazy(() => import("./pages/expense-management/pages/expenses/ExpenseReportDetailPage.jsx"));
const XmsRequestAdvancePage = lazy(() => import("./pages/expense-management/pages/cash-advance/RequestAdvancePage.jsx"));
const XmsMyAdvancesPage = lazy(() => import("./pages/expense-management/pages/cash-advance/MyAdvancesPage.jsx"));
const XmsMyLedgerPage = lazy(() => import("./pages/expense-management/pages/ledger/MyLedgerPage.jsx"));
const XmsSettlementPage = lazy(() => import("./pages/expense-management/pages/cash-advance/SettlementPage.jsx"));
const XmsCashAdvanceApprovalsPage = lazy(() => import("./pages/expense-management/pages/cash-advance/CashAdvanceApprovalsPage.jsx"));
const XmsCashAdvanceDetailPage = lazy(() => import("./pages/expense-management/pages/cash-advance/CashAdvanceDetailPage.jsx"));
const XmsCardRequestDetailPage = lazy(() => import("./pages/expense-management/pages/corporate-card/CardRequestDetailPage.jsx"));
const XmsApprovalsPage = lazy(() => import("./pages/expense-management/approval-engine/pages/ApprovalsPage.jsx"));
const XmsApprovalFlowsPage = lazy(() => import("./pages/expense-management/approval-engine/pages/ApprovalFlowsPage.jsx"));
const XmsApprovalFlowBuilderPage = lazy(() => import("./pages/expense-management/approval-engine/pages/ApprovalFlowBuilderPage.jsx"));
const XmsCatchAllFlowPage = lazy(() => import("./pages/expense-management/approval-engine/pages/CatchAllFlowPage.jsx"));
const XmsDepartmentApproversPage = lazy(() => import("./pages/expense-management/approval-engine/pages/DepartmentApproversPage.jsx"));
const XmsGlobalSearchPage = lazy(() => import("./pages/expense-management/pages/GlobalSearchPage.jsx"));
const XmsAdvancedFilterPage = lazy(() => import("./pages/expense-management/pages/AdvancedFilterPage.jsx"));
const XmsDelegationsPage = lazy(() => import("./pages/expense-management/approval-engine/pages/DelegationsPage.jsx"));
const XmsFinancePage = lazy(() => import("./pages/expense-management/pages/finance/FinancePage.jsx"));
const XmsApPaymentQueuePage = lazy(() => import("./pages/expense-management/pages/ap-payments/ApPaymentQueuePage.jsx"));
const XmsClientBillingPage = lazy(() => import("./pages/expense-management/pages/client-billing/ClientBillingPage.jsx"));
const XmsExpenseCategoriesPage = lazy(() => import("./pages/expense-management/pages/masters/CategoriesLedgerPage.jsx"));
const XmsGlAccountsPage = lazy(() => import("./pages/expense-management/pages/masters/GlAccountsPage.jsx"));
const XmsCostCenterManagementPage = lazy(() => import("./pages/expense-management/pages/masters/CostCenterManagementPage.jsx"));
const XmsCurrencyManagementPage = lazy(() => import("./pages/expense-management/pages/masters/CurrencyManagementPage.jsx"));
const XmsTaxConfigurationPage = lazy(() => import("./pages/expense-management/pages/masters/TaxConfigurationPage.jsx"));
const XmsCardConfigurationPage = lazy(() => import("./pages/expense-management/pages/masters/CardConfigurationPage.jsx"));
const XmsBudgetAllocationPage = lazy(() => import("./pages/expense-management/pages/masters/BudgetAllocationPage.jsx"));
const XmsCorporateCardsPage = lazy(() => import("./pages/expense-management/pages/masters/CorporateCardsPage.jsx"));
const XmsRequestCardPage = lazy(() => import("./pages/expense-management/pages/corporate-card/RequestCardPage.jsx"));
const XmsCardSettlementPage = lazy(() => import("./pages/expense-management/pages/corporate-card/CardSettlementPage.jsx"));
const XmsCorporateCardDetailPage = lazy(() => import("./pages/expense-management/pages/masters/CorporateCardDetailPage.jsx"));
const XmsPolicyDashboardPage = lazy(() => import("./pages/expense-management/pages/PolicyDashboard.jsx"));
const XmsPolicyBundlesPage = lazy(() => import("./pages/expense-management/pages/PolicyBundles.jsx"));
const XmsPolicyRulesPage = lazy(() => import("./pages/expense-management/pages/PolicyRules.jsx"));
const XmsPolicyCarryForwardPage = lazy(() => import("./pages/expense-management/pages/PolicyCarryForward.jsx"));
const XmsPolicyGroupsPage = lazy(() => import("./pages/expense-management/pages/PolicyGroups.jsx"));
const XmsPolicyAssignmentsPage = lazy(() => import("./pages/expense-management/pages/PolicyAssignments.jsx"));
const XmsSeverityThresholdPage = lazy(() => import("./pages/expense-management/pages/SeverityThreshold.jsx"));
const XmsPolicyVersionsPage = lazy(() => import("./pages/expense-management/pages/PolicyVersions.jsx"));
import { POLICY_VIEW_ROLES } from "./pages/expense-management/components/policy/common/policyEnums.js";
const XmsReportsPage = lazy(() => import("./pages/expense-management/pages/reports/ReportsPage.jsx"));
const XmsItcRegisterPage = lazy(() => import("./pages/expense-management/pages/reports/ItcRegisterPage.jsx"));
const XmsNotificationsPage = lazy(() => import("./pages/expense-management/pages/activity/NotificationsPage.jsx"));
const XmsAuditLogsPage = lazy(() => import("./pages/expense-management/pages/activity/AuditLogsPage.jsx"));
const XmsSettingsPage = lazy(() => import("./pages/expense-management/pages/settings/SettingsPage.jsx"));

// ✅ User Management
const CreateUser = lazy(() => import("./pages/UserManagement/admin/userManagement/CreateUser"));
const EditUser = lazy(() => import("./pages/UserManagement/admin/userManagement/EditUser"));
const UpdateUserRoles = lazy(() => import("./pages/UserManagement/admin/userManagement/UpdateUserRoles"));
const EditUserRoleForm = lazy(() => import("./pages/UserManagement/admin/userManagement/EditUserRoleForm"));
const UsersTable = lazy(() => import("./pages/UserManagement/admin/userManagement/UsersTable"));

// ✅ Roles & Permissions
const RoleManagement = lazy(() => import("./pages/UserManagement/admin/roleManagement/RoleManagement"));
const PermissionManagement = lazy(() => import("./pages/UserManagement/admin/permissionManagement/PermissionManagement"));
const PermissionGroupManagement = lazy(() => import("./pages/UserManagement/admin/permissionGroupManagement/PermissionGroupManagement"));
const GroupDetails = lazy(() => import("./pages/UserManagement/admin/permissionGroupManagement/GroupDetails"));

const AccessPointForm = lazy(() => import("./pages/UserManagement/admin/accessPointManagement/AccessPointForm"));
const AccessPointDetails = lazy(() => import("./pages/UserManagement/admin/accessPointManagement/AccessPointDetails"));
const AccessPointEdit = lazy(() => import("./pages/UserManagement/admin/accessPointManagement/AccessPointEdit"));
const AccessPointMapping = lazy(() => import("./pages/UserManagement/admin/accessPointManagement/AccessPointMapping"));
const AccessPointManagement = lazy(() => import("./pages/UserManagement/admin/accessPointManagement/AccessPointManagement"));
const BulkAccessPointCreate = lazy(() => import("./pages/UserManagement/admin/accessPointManagement/BulkAccessPointCreate"));
const BulkPermissionMapping = lazy(() => import("./pages/UserManagement/admin/accessPointManagement/BulkPermissionMapping"));
const Profile = lazy(() => import("./pages/UserManagement/user/Profile"));
const EditProfile = lazy(() => import("./pages/UserManagement/user/EditProfile"));

const Register = lazy(() => import("./pages/UserManagement/auth/Register"));
const InterviewFeedbackFormPage = lazy(() => import("./pages/public/InterviewFeedbackFormPage.jsx"));


// ✅ Leave Management
import PageContainer from "./components/patterns/PageContainer";
const EmployeePanel = lazy(() => import("./pages/leave_management/EmployeePanel"));
const AdminPanel = lazy(() => import("./pages/leave_management/AdminPanel"));
const HRManageTools = lazy(() => import("./pages/leave_management/HRManageTools"));
const EmployeeLeaveBalances = lazy(() => import("./pages/leave_management/models/EmployeeLeaveBalances"));
const Unauthorized = lazy(() => import("./pages/leave_management/Unauthorized"));
const EditHolidaysPage = lazy(() => import("./pages/leave_management/models/EditHolidaysPage"));
// import ManagerDashboard from "./pages/Timesheet/ManagerDashboard";
const LeavePolicy = lazy(() => import("./pages/leave_management/models/LeavePolicy"));
const LeaveDetailsPage = lazy(() => import("./pages/leave_management/charts/LeaveDetailsPage"));
const ManageBlockLeave = lazy(() => import("./pages/leave_management/models/ManageBlockLeave"));
// import ProtectedRoute from "./pages/leave_management/ProtectedRoutes";
const ApprovalRulesPage = lazy(() => import("./pages/leave_management/models/ApprovalRulesPage.jsx"));
const RiskRegisterPage = lazy(() => import("./pages/Projects/manager/riskManagement/RiskRegisterPage.jsx"));
const LeaveUploadWizard = lazy(() => import("./pages/leave_management/models/LeaveUploadWizard.jsx"));
const ApplyLeaveOnBehalf = lazy(() => import("./pages/leave_management/models/ApplyLeaveOnBehalf.jsx"));
import { JobProgressProvider, useJobProgress } from "./contexts/JobProgressContext.jsx";
import LeaveBalanceJobProgress from "./pages/leave_management/models/LeaveBalanceJobProgress.jsx";

const EmployeeExitDashboard = lazy(() => import("./pages/employee-exit/EmployeeExitDashboard.jsx"));
const ExitDetailsPage = lazy(() => import("./pages/employee-exit/ExitDetailsPage.jsx"));

const AccountReceivableLayout = lazy(() => import("./pages/account_receivable/pages/AccountReceivableLayout.jsx"));
const AccountReceivableDashboard = lazy(() => import("./pages/account_receivable/dashboard/pages/ARDashboardPage.jsx"));
const Overview = lazy(() => import("./pages/account_receivable/pages/Overview.jsx"));
const BillingInvoiceGuide = lazy(() => import("./pages/account_receivable/pages/BillingInvoiceGuide.jsx"));
const ReceivablesPaymentsGuide = lazy(() => import("./pages/account_receivable/pages/guides/ReceivablesPaymentsGuide.jsx"));
const CustomerManagementGuide = lazy(() => import("./pages/account_receivable/pages/guides/CustomerManagementGuide.jsx"));
const CollectionsRemindersGuide = lazy(() => import("./pages/account_receivable/pages/guides/CollectionsRemindersGuide.jsx"));
const ReportsAdjustmentsGuide = lazy(() => import("./pages/account_receivable/pages/guides/ReportsAdjustmentsGuide.jsx"));
const TaxManagementGuide = lazy(() => import("./pages/account_receivable/pages/guides/TaxManagementGuide.jsx"));
const ConfigurationGuide = lazy(() => import("./pages/account_receivable/pages/guides/ConfigurationGuide.jsx"));
const BillingConfigurations = lazy(() => import("./pages/account_receivable/pages/BillingConfigurations.jsx"));
const NewConfigurationWizard = lazy(() => import("./pages/account_receivable/pages/NewConfigurationWizard.jsx"));
const BillingApprovals = lazy(() => import("./pages/account_receivable/pages/BillingApprovals.jsx"));
const BillingDataAcquisition = lazy(() => import("./pages/account_receivable/pages/BillingDataAcquisition.jsx"));
const AcquisitionDetail = lazy(() => import("./pages/account_receivable/pages/AcquisitionDetail.jsx"));
// Redesigned period-schedule workspace for billing-data-acquisition/:projectId.
// TO REVERT: set USE_PERIOD_BILLING_WORKSPACE to false — the old page is untouched.
const PeriodBillingWorkspace = lazy(() => import("./pages/account_receivable/pages/PeriodBillingWorkspace.jsx"));
const USE_PERIOD_BILLING_WORKSPACE = true;
const TaxCalculationPage = lazy(() => import("./pages/account_receivable/pages/TaxCalculation.jsx"));
const InvoiceGeneration = lazy(() => import("./pages/account_receivable/pages/InvoiceGeneration.jsx"));
const InvoiceGenerationDetail = lazy(() => import("./pages/account_receivable/pages/InvoiceGenerationDetail.jsx"));
const InvoiceApproval = lazy(() => import("./pages/account_receivable/pages/InvoiceApproval.jsx"));
const InvoiceDetail = lazy(() => import("./pages/account_receivable/pages/InvoiceDetail.jsx"));
const Receivables = lazy(() => import("./pages/account_receivable/pages/Receivables.jsx"));
const Payments = lazy(() => import("./pages/account_receivable/pages/Payments.jsx"));
const AdjustmentNotes = lazy(() => import("./pages/account_receivable/pages/AdjustmentNotes.jsx"));
const Collections = lazy(() => import("./pages/account_receivable/pages/Collections.jsx"));
const IncomingEmails = lazy(() => import("./pages/account_receivable/pages/IncomingEmails.jsx"));
const PaymentConfirmations = lazy(() => import("./pages/account_receivable/pages/PaymentConfirmations.jsx"));
const CustomerIssues = lazy(() => import("./pages/account_receivable/pages/CustomerIssues.jsx"));
const CustomerIssueDetail = lazy(() => import("./pages/account_receivable/pages/CustomerIssueDetail.jsx"));
const PaymentTracking = lazy(() => import("./pages/account_receivable/pages/PaymentTracking.jsx"));
const PaymentRecord = lazy(() => import("./pages/account_receivable/pages/PaymentRecord.jsx"));
const PaymentTrackingDetail = lazy(() => import("./pages/account_receivable/pages/PaymentDetail.jsx"));
const PaymentPromises = lazy(() => import("./pages/account_receivable/pages/PaymentPromises.jsx"));
const PaymentPromiseForm = lazy(() => import("./pages/account_receivable/pages/PaymentPromiseForm.jsx"));
const PaymentPromiseDetail = lazy(() => import("./pages/account_receivable/pages/PaymentPromiseDetail.jsx"));
const CustomerFollowUps = lazy(() => import("./pages/account_receivable/pages/CustomerFollowUps.jsx"));
const CustomerFollowUpForm = lazy(() => import("./pages/account_receivable/pages/CustomerFollowUpForm.jsx"));
const CustomerFollowUpDetail = lazy(() => import("./pages/account_receivable/pages/CustomerFollowUpDetail.jsx"));
// Outstanding Receivables reporting — due-date aging and customer ledger (read-only).
// Payment Reminder Management.
const ReminderDashboard = lazy(() => import("./pages/account_receivable/pages/reminders/ReminderDashboard.jsx"));
const ReminderInvoices = lazy(() => import("./pages/account_receivable/pages/reminders/ReminderInvoices.jsx"));
const InvoiceReminders = lazy(() => import("./pages/account_receivable/pages/reminders/InvoiceReminders.jsx"));
const ReminderEscalations = lazy(() => import("./pages/account_receivable/pages/reminders/ReminderEscalations.jsx"));
const ReminderPolicy = lazy(() => import("./pages/account_receivable/pages/reminders/ReminderPolicy.jsx"));
const ReminderCalendar = lazy(() => import("./pages/account_receivable/pages/reminders/ReminderCalendar.jsx"));
const AgingDashboard = lazy(() => import("./pages/account_receivable/pages/reporting/AgingDashboard.jsx"));
const CustomerAging = lazy(() => import("./pages/account_receivable/pages/reporting/CustomerAging.jsx"));
const InvoiceAging = lazy(() => import("./pages/account_receivable/pages/reporting/InvoiceAging.jsx"));
const OverdueInvoices = lazy(() => import("./pages/account_receivable/pages/reporting/OverdueInvoices.jsx"));
const CustomerLedgerPicker = lazy(() => import("./pages/account_receivable/pages/reporting/CustomerLedgerPicker.jsx"));
const CustomerLedgerDetail = lazy(() => import("./pages/account_receivable/pages/reporting/CustomerLedgerDetail.jsx"));
const CollectionPerformance = lazy(() => import("./pages/account_receivable/pages/reporting/CollectionPerformance.jsx"));
const ArReconciliation = lazy(() => import("./pages/account_receivable/pages/operations/Reconciliation.jsx"));
const ArGstConfiguration = lazy(() => import("./pages/account_receivable/pages/tax/GstConfiguration.jsx"));
const ArTdsConfiguration = lazy(() => import("./pages/account_receivable/pages/tax/TdsConfiguration.jsx"));
const ArLutManagement = lazy(() => import("./pages/account_receivable/pages/tax/LutManagement.jsx"));
const ArCustomerTaxProfiles = lazy(() => import("./pages/account_receivable/pages/tax/CustomerTaxProfiles.jsx"));
const ArTaxDashboard = lazy(() => import("./pages/account_receivable/pages/tax/TaxDashboard.jsx"));
const ArTdsReceivable = lazy(() => import("./pages/account_receivable/pages/tax/TdsReceivable.jsx"));
const ArTdsReconciliation = lazy(() => import("./pages/account_receivable/pages/tax/TdsReconciliation.jsx"));
const ArGstReturns = lazy(() => import("./pages/account_receivable/pages/tax/GstReturns.jsx"));
const ArTaxReports = lazy(() => import("./pages/account_receivable/pages/tax/TaxReports.jsx"));
const Configurations = lazy(() => import("./pages/account_receivable/pages/Configurations.jsx"));
const MasterDataOverview = lazy(() => import("./pages/account_receivable/pages/master-data/MasterDataOverview.jsx"));
const BillingTypeMasterPage = lazy(() => import("./pages/account_receivable/pages/master-data/BillingTypeMasterPage.jsx"));
const BillingFrequencyMasterPage = lazy(() => import("./pages/account_receivable/pages/master-data/BillingFrequencyMasterPage.jsx"));
const PaymentTermsMasterPage = lazy(() => import("./pages/account_receivable/pages/master-data/PaymentTermsMasterPage.jsx"));
const TaxConfigurationMasterPage = lazy(() => import("./pages/account_receivable/pages/master-data/TaxConfigurationMasterPage.jsx"));
const TaxConfigurationRegionDetailPage = lazy(() => import("./pages/account_receivable/pages/master-data/TaxConfigurationRegionDetailPage.jsx"));
const CompanyProfilePage = lazy(() => import("./pages/account_receivable/pages/master-data/CompanyProfilePage.jsx"));
const CurrencyExchangeRateMasterPage = lazy(() => import("./pages/account_receivable/pages/master-data/CurrencyExchangeRateMasterPage.jsx"));

import { showStatusToast } from "./components/toastfy/toast";
import { IdentificationIcon } from "@heroicons/react/24/outline";
import OnboardingDashboard from "./pages/employee-onboarding/onboarding-task/OnboardingDashboard.jsx";
import OnboardingSummaryPage from "./pages/employee-onboarding/summary-page/SummaryPage.jsx";



export const ProtectedRoute = ({
  children,
  allowedRoles,
  requiredPermissions,
  orPermissions,
  anyPermissions,
  permission,
}) => {
  const { isAuthenticated, user, logout, hasAnyPermission } = useAuth();
  const location = useLocation();
  const isfirsttlogin = localStorage.getItem("isfirsttlogin");

  // console.log("isfirsttlogin:", isfirsttlogin);

  // ✅ Redirect if first login
  if (isfirsttlogin === "true") {
    logout();
    localStorage.setItem("isfirsttlogin", true);
    showStatusToast("Please change your password first.");
    return <Navigate to="/" replace />;
  }

  // ✅ If not authenticated, go to login
  if (!isAuthenticated) {
    return <Navigate to="/" state={{ from: location.pathname }} replace />;
  }

  // ✅ Role-based restriction check
  if (allowedRoles && allowedRoles.length > 0) {
    const normalizedAllowedRoles = allowedRoles.map((role) => role.toUpperCase());
    const hasRole = user?.roles?.some((role) =>
      normalizedAllowedRoles.includes(role.toUpperCase())
    );
    // console.log("ProtectedRoute check:", {
    // isAuthenticated,
    // user,
    // allowedRoles,
    // match: hasRole,
    // });

    // `orPermissions`: lacking the role is still fine with any of these permissions (e.g. the AP
    // Dashboard / Reports for management users who hold no AP role).
    if (!hasRole && !(orPermissions?.length && hasAnyPermission(orPermissions))) {
      return <Navigate to="/unauthorized" replace />;
    }
  }

  // ✅ Permission-based restriction checks — for modules where UMS permission codes are the
  // source of truth instead of a frontend role list (e.g. Invoice Management: a pure Approver or
  // Finance user need not hold any of Admin/AP_Executive/Finance_Executive to be let in). A route
  // may use these alone or on top of allowedRoles; when both are given, both must pass.
  //   requiredPermissions / anyPermissions — any-of (two spellings in use across App.jsx)
  //   permission                           — a single required code
  // Each supplied prop is its own gate, so combining them can only narrow access.
  const permissionGates = [requiredPermissions, anyPermissions, permission ? [permission] : null];
  if (permissionGates.some((gate) => gate?.length > 0 && !hasAnyPermission(gate))) {
    return <Navigate to="/unauthorized" replace />;
  }

  // ✅ Default: render protected content
  return <>{children}</>;
};

// Shown while a lazily loaded page chunk downloads.
const RouteFallback = () => (
  <div className="flex min-h-[40vh] items-center justify-center">
    <div className="h-8 w-8 animate-spin rounded-full border-4 border-gray-200 border-t-blue-600" />
  </div>
);

const SaveLastPath = () => {
  const location = useLocation();
  useEffect(() => {
    if (location.pathname !== "/" && location.pathname !== "/login") {
      localStorage.setItem("lastPath", location.pathname + location.search);
    }
  }, [location]);
  return null;
};

// ✅ Project Manager Demo Layout
const ProjectManager = () => {
  const [showCreateProjectModal, setShowCreateProjectModal] =
    React.useState(false);

  return (
    <div className="flex h-screen bg-gray-100">
      {/* <div className="flex-1 flex flex-col">
        <ProjectTabs selectedTab="summary" onTabSelect={() => {}} />
        <main className="flex-1 overflow-auto bg-white">
          <Summary project={null} tasks={[]} />
        </main>
      </div>

      <CreateProjectModal
        isOpen={showCreateProjectModal}
        onClose={() => setShowCreateProjectModal(false)}
        onProjectCreated={() => {}}
      /> */}
    </div>
  );
};

const RoleOffEntry = () => {
  const { user } = useAuth();

  if (user?.roles?.includes("Resource_Manager")) {
    return <Navigate to="/resource-management/roleoff/rm" replace />;
  }

  if (user?.roles?.includes("Delivery_Manager")) {
    return <Navigate to="/resource-management/roleoff/dm" replace />;
  }

  return <Navigate to="/resource-management/roleoff/pm" replace />;
};

// AIRS routes were renamed /airs/* -> /ai-screening/*. Old links (bookmarks,
// open tabs, anything shared before the rename) still point at /airs/*, so
// they're redirected instead of falling through to "no routes matched".
const LegacyAirsRedirect = () => {
  const { pathname, search, hash } = useLocation();
  return (
    <Navigate
      to={`${pathname.replace("/airs", "/ai-screening")}${search}${hash}`}
      replace
    />
  );
};

// ✅ Application Routes
const AppRoutes = () => {
  const { isAuthenticated, user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    // Only perform auto-restoration if we are on the landing page or login redirect
    const currentPath = location.pathname;

    if (isAuthenticated && (currentPath === "/" || currentPath === "/login")) {
      const lastPath = localStorage.getItem("lastPath");

      if (lastPath === "/change-password" && currentPath !== "/change-password") {
        navigate("/change-password", { replace: true });
      }
      else if (lastPath && lastPath !== "/" && lastPath !== "/login" && lastPath !== currentPath) {
        navigate(lastPath, { replace: true });
      }
      else if (currentPath === "/") {
        if (user?.roles?.includes("Delivery_Manager")) {
          navigate("/resource-management/demand", { replace: true });
        } else {
          navigate("/dashboard", { replace: true });
        }
      }
    }
  }, [isAuthenticated, user, navigate]); // Added user dependency

  return (
    <>
      <Suspense fallback={<RouteFallback />}>
      <Routes>
        {/* Public Route */}
        <Route path="/" element={<LoginPage />} />
        {/* No page lives here — "/" is the login route. This exists so the
            legacy navigate("/login") calls don't render a blank screen. */}
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="/register" element={<Register />} />
        {/* Fully public, unauthenticated — no session, no app shell. See
            src/pages/public/InterviewFeedbackFormPage.jsx. */}
        <Route path="/interview-feedback/:token" element={<InterviewFeedbackFormPage />} />

        {/* Unauthorized should be here */}
        <Route path="/unauthorized" element={<Unauthorized />} />
        <Route path="/change-password" element={<InitialPasswordSetup />} />
        {/* Protected Routes */}
        <Route
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          {/* Main */}
          <Route path="/dashboard" element={<Dashboard />} />

          {/* Finance Management landing page (Application Switcher): the Financial Overview dashboard */}
          <Route
            path="/finance/dashboard"
            element={
              <ProtectedRoute allowedRoles={FINANCE_ALL_ROLES}>
                <FinancialOverview />
              </ProtectedRoute>
            }
          />
          {/* Old address of the Financial Overview — kept so saved links still work */}
          <Route path="/finance/overview" element={<Navigate to="/finance/dashboard" replace />} />

          {/* Accounts Payable — page skeletons only, business logic lands in later phases */}
          {/* Module root has no page: send it to the dashboard, whose own ProtectedRoute
              applies the AP access check (non-AP users land on /unauthorized from there). */}
          <Route
            path={AP_ROUTES.ROOT}
            element={<Navigate to={AP_ROUTES.DASHBOARD} replace />}
          />
          <Route
            path={AP_ROUTES.GUIDE}
            element={
              <ProtectedRoute allowedRoles={AP_ALL_ROLES} orPermissions={AP_MANAGEMENT_ANY}>
                <ApGuidePage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.DASHBOARD}
            element={
              <ProtectedRoute allowedRoles={AP_ALL_ROLES} orPermissions={AP_MANAGEMENT_ANY}>
                <APDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.DASHBOARD_ACTIVITY}
            element={
              <ProtectedRoute allowedRoles={AP_ALL_ROLES}>
                <DashboardActivityPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.VENDOR_LIST}
            element={
              <ProtectedRoute allowedRoles={AP_ALL_ROLES} requiredPermissions={VENDOR_ANY_PERMISSIONS}>
                <VendorListPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.VENDOR_ONBOARD}
            element={
              <ProtectedRoute allowedRoles={AP_ALL_ROLES} requiredPermissions={[VENDOR_PERMISSIONS.VENDOR_MANAGE, PROCUREMENT_PERMISSIONS.ONBOARDING_PROCESS]}>
                <VendorOnboardingPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.VENDOR_INTERNAL_REQUESTS}
            element={
              <ProtectedRoute allowedRoles={AP_ALL_ROLES} anyPermissions={ONBOARDING_ANY.VIEW}>
                <InternalRequestsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.VENDOR_INTERNAL_REQUEST_DETAIL()}
            element={
              <ProtectedRoute allowedRoles={AP_ALL_ROLES} anyPermissions={ONBOARDING_ANY.VIEW}>
                <InternalRequestDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.VENDOR_DETAIL()}
            element={
              <ProtectedRoute allowedRoles={AP_ALL_ROLES} requiredPermissions={VENDOR_ANY_PERMISSIONS}>
                <VendorDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.VENDOR_UPDATE()}
            element={
              <ProtectedRoute allowedRoles={AP_ALL_ROLES} requiredPermissions={[VENDOR_PERMISSIONS.VENDOR_MANAGE]}>
                <VendorUpdatePage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.INVOICE_UPLOAD}
            element={
              <ProtectedRoute requiredPermissions={[INVOICE_PERMISSIONS.INVOICE_VIEW]}>
                <InvoiceUploadPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.INVOICE_BULK_UPLOAD}
            element={
              <ProtectedRoute requiredPermissions={[INVOICE_PERMISSIONS.INVOICE_BULK_UPLOAD, INVOICE_PERMISSIONS.EMAIL_INTAKE_MANAGE]}>
                <InvoiceBulkUploadPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.AP_AUTOMATION}
            element={
              <ProtectedRoute requiredPermissions={[AP_AUTOMATION_PERMISSIONS.AP_AUTOMATION_MANAGE]}>
                <APAutomationPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.INVOICE_REVIEW_WORKBENCH}
            element={
              <ProtectedRoute requiredPermissions={[INVOICE_PERMISSIONS.INVOICE_OCR_REVIEW, REVIEW_SEND_PERMISSIONS.INVOICE_SEND_FOR_APPROVAL]}>
                <InvoiceReviewWorkbenchPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.INVOICE_BULK_BATCH()}
            element={
              <ProtectedRoute requiredPermissions={[INVOICE_PERMISSIONS.INVOICE_BULK_UPLOAD]}>
                <InvoiceBulkBatchPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.INVOICE_OCR_REVIEW}
            element={
              <ProtectedRoute requiredPermissions={[INVOICE_PERMISSIONS.INVOICE_VIEW]}>
                <InvoiceOcrReviewQueuePage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.INVOICE_VALIDATION}
            element={
              <ProtectedRoute requiredPermissions={[INVOICE_PERMISSIONS.INVOICE_VIEW]}>
                <InvoiceValidationQueuePage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.INVOICE_LIST}
            element={
              <ProtectedRoute requiredPermissions={[INVOICE_PERMISSIONS.INVOICE_VIEW]}>
                <InvoiceListPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.INVOICE_DETAIL()}
            element={
              <ProtectedRoute requiredPermissions={[INVOICE_PERMISSIONS.INVOICE_VIEW]}>
                <InvoiceDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.PAYMENT_QUEUE}
            element={
              <ProtectedRoute requiredPermissions={[INVOICE_PERMISSIONS.INVOICE_VIEW]}>
                <PaymentQueuePage />
              </ProtectedRoute>
            }
          />
          {/* <Route
            path={AP_ROUTES.PAYMENT_QUEUE_DETAIL()}
            element={
              <ProtectedRoute requiredPermissions={[INVOICE_PERMISSIONS.INVOICE_VIEW]}>
                <PaymentDetailsPage />
              </ProtectedRoute>
            }
          /> */}
          {/* Payment Management / TDS Tracking — gated on the same permissions their backend
              endpoints enforce (payment_route.py / tds_tracking_route.py), not INVOICE_VIEW. */}
          <Route
            path={AP_ROUTES.PAYMENT_READY}
            element={
              <ProtectedRoute requiredPermissions={PAYMENT_ANY_VIEW_PERMISSIONS}>
                <PaymentReadyPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.PAYMENT_HISTORY}
            element={
              <ProtectedRoute requiredPermissions={PAYMENT_ANY_VIEW_PERMISSIONS}>
                <PaymentHistoryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.PAYMENT_DETAIL()}
            element={
              <ProtectedRoute requiredPermissions={PAYMENT_ANY_VIEW_PERMISSIONS}>
                <PaymentInvoiceDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.TDS_TRACKING}
            element={
              <ProtectedRoute requiredPermissions={TDS_TRACKING_ANY_VIEW_PERMISSIONS}>
                <TdsTrackingPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.BULK_IMPORT}
            element={
              <ProtectedRoute requiredPermissions={["PAYMENT_PROCESS"]}>
                <BulkImportPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.TDS_HISTORY_IMPORT}
            element={
              <ProtectedRoute requiredPermissions={["TDS_TRACKING_UPDATE"]}>
                <BulkImportPage scope="tds-history" />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.BULK_IMPORT_JOB()}
            element={
              <ProtectedRoute requiredPermissions={["PAYMENT_PROCESS", "TDS_TRACKING_UPDATE"]}>
                <BulkImportJobPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.WORK_ASSIGNMENT}
            element={
              <ProtectedRoute requiredPermissions={WORK_ASSIGN_LEAD_PERMISSIONS}>
                <WorkAssignmentPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.VENDOR_NOTES}
            element={
              <ProtectedRoute requiredPermissions={VENDOR_NOTE_VIEW_PERMISSIONS}>
                <VendorNotesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.GST_ITC}
            element={
              <ProtectedRoute requiredPermissions={GST_ITC_VIEW_PERMISSIONS}>
                <GstItcPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.ACCOUNTING_EXPORT}
            element={
              <ProtectedRoute requiredPermissions={ACCOUNTING_EXPORT_PERMISSIONS}>
                <AccountingExportPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.RECURRING}
            element={
              <ProtectedRoute requiredPermissions={RECURRING_VIEW_PERMISSIONS}>
                <RecurringSchedulesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.TDS_CHALLANS}
            element={
              <ProtectedRoute requiredPermissions={TDS_TRACKING_ANY_VIEW_PERMISSIONS}>
                <TdsChallansPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.TDS_CHALLAN_NEW}
            element={
              <ProtectedRoute requiredPermissions={["TDS_TRACKING_UPDATE"]}>
                <TdsChallanNewPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.TDS_FILING_NEW}
            element={
              <ProtectedRoute requiredPermissions={["TDS_TRACKING_UPDATE"]}>
                <TdsFilingNewPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.TDS_TRACKING_DETAIL()}
            element={
              <ProtectedRoute requiredPermissions={TDS_TRACKING_ANY_VIEW_PERMISSIONS}>
                <TdsTrackingDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.PAYMENT_MARK_PAID()}
            element={
              <ProtectedRoute requiredPermissions={[INVOICE_PERMISSIONS.INVOICE_VIEW]}>
                <PaymentMarkAsPaidPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.REPORTS}
            element={
              <ProtectedRoute allowedRoles={AP_ALL_ROLES} orPermissions={AP_MANAGEMENT_ANY}>
                <APReportsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.SETTINGS}
            element={
              <ProtectedRoute allowedRoles={AP_ALL_ROLES}>
                <APSettingsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.SYSTEM_CONFIG}
            element={
              <ProtectedRoute allowedRoles={AP_ALL_ROLES}>
                <SystemConfigurationPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.SYSTEM_CONFIG_APPROVAL_POLICY_NEW}
            element={
              <ProtectedRoute allowedRoles={AP_ALL_ROLES} permission={APPROVAL_PERMISSIONS.APPROVAL_POLICY_MANAGE}>
                <ApprovalPolicyFormPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.SYSTEM_CONFIG_APPROVAL_POLICY_EDIT()}
            element={
              <ProtectedRoute allowedRoles={AP_ALL_ROLES} permission={APPROVAL_PERMISSIONS.APPROVAL_POLICY_MANAGE}>
                <ApprovalPolicyFormPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.NOTIFICATIONS}
            element={
              // Every AP user may read their own notifications - the backend derives the
              // recipient from the JWT, so there is nothing finer to gate on here.
              <ProtectedRoute allowedRoles={AP_ALL_ROLES}>
                <NotificationCenterPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.PROCUREMENT}
            element={
              // AP_ALL_ROLES stays as the coarse "is this an AP user at all" gate; the real
              // Procurement authorization is the permission check layered on top — a user
              // needs at least one of the five *_VIEW permissions to land on this page (each
              // tab inside it is then independently gated by its own single permission).
              <ProtectedRoute allowedRoles={AP_ALL_ROLES} anyPermissions={PROCUREMENT_ANY_VIEW_PERMISSIONS}>
                <ProcurementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.PROCUREMENT_PR_DETAIL()}
            element={
              <ProtectedRoute allowedRoles={AP_ALL_ROLES} permission={PROCUREMENT_PERMISSIONS.PR_VIEW}>
                <PrDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.PROCUREMENT_PO_DETAIL()}
            element={
              <ProtectedRoute allowedRoles={AP_ALL_ROLES} permission={PROCUREMENT_PERMISSIONS.PO_VIEW}>
                <PurchaseOrderDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={AP_ROUTES.PROCUREMENT_RFQ_DETAIL()}
            element={
              // RFQ is a sourcing/quotation activity — gated by QUOTATION_VIEW, the closest
              // matching permission (no dedicated RFQ permission exists in the UMS matrix).
              <ProtectedRoute allowedRoles={AP_ALL_ROLES} permission={PROCUREMENT_PERMISSIONS.QUOTATION_VIEW}>
                <RfqDetailPage />
              </ProtectedRoute>
            }
          />

          {/* <Route path="/projects/manager" element={<ProjectManager />} /> */}
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/timesheets" element={<TimesheetHistoryPage />} />
          {/* <Route path="/managerapproval" element={<ManagerApprovalPage />} /> */}
          <Route path="/managerapproval" element={<TSAdminPanel />} />
          <Route path="/timesheet/dashboard" element={<DashboardPage />} />
          <Route
            path="/timesheets/managerdashboard"
            element={<ManagerDashboard />}
          />
          <Route
            path="/timesheets/managerreport"
            element={<ManagerReportSection />}
          />
          <Route
            path="/timesheets/reportdashboard"
            element={<ReportDashboard />}
          />
          <Route
            path="/timesheets/managermonthlyreport"
            element={<ManagerMonthlyReport />}
          />
          <Route
            path="/timesheets/monthlytsreport"
            element={<MonthlyTSReport />}
          />
          <Route path="/timesheets/history" element={<TimesheetHistory />} />
          {/* Account Receivable — Maker (Finance Executive + Super Admin) vs
              Checker (Finance Manager + Super Admin). See AR_MAKER_ROLES /
              AR_CHECKER_ROLES in config/sidebarConfig.js: Super Admin keeps
              access to everything below unchanged; Finance Executive only
              gets the Maker (create/draft/submit) routes; Finance Manager
              only gets the Checker (billing-approvals) route. */}
          <Route path="/account-receivable" element={<AccountReceivableLayout />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><AccountReceivableDashboard /></ProtectedRoute>} />
            {/* "How it works" for the whole Billing & Invoicing chain — Maker only. The Finance
                Manager's part of this category is just Billing Approvals and Invoice Approval, so
                the guide is hidden from their menu (navigationMenus.js) and from the URL alike. */}
            <Route path="billing-invoicing" element={<Navigate to="how-it-works" replace />} />
            <Route
              path="billing-invoicing/how-it-works"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><BillingInvoiceGuide /></ProtectedRoute>}
            />
            {/* How It Works guides for the other menu groups — each open to the roles that can use that
                group's pages (see navigationMenus.js). The bare group path redirects to its guide. */}
            <Route path="receivables-payments" element={<Navigate to="how-it-works" replace />} />
            <Route path="receivables-payments/how-it-works" element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><ReceivablesPaymentsGuide /></ProtectedRoute>} />
            <Route path="customer-management" element={<Navigate to="how-it-works" replace />} />
            <Route path="customer-management/how-it-works" element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><CustomerManagementGuide /></ProtectedRoute>} />
            <Route path="collections-reminders" element={<Navigate to="how-it-works" replace />} />
            <Route path="collections-reminders/how-it-works" element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><CollectionsRemindersGuide /></ProtectedRoute>} />
            <Route path="reports-adjustments" element={<Navigate to="how-it-works" replace />} />
            <Route path="reports-adjustments/how-it-works" element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><ReportsAdjustmentsGuide /></ProtectedRoute>} />
            <Route path="tax-management" element={<Navigate to="how-it-works" replace />} />
            <Route path="tax-management/how-it-works" element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><TaxManagementGuide /></ProtectedRoute>} />
            <Route path="configuration/how-it-works" element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><ConfigurationGuide /></ProtectedRoute>} />
            <Route
              path="project-billing-setup"
              element={<Navigate to="overview" replace />}
            />
            <Route
              path="project-billing-setup/overview"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><Overview /></ProtectedRoute>}
            />
            <Route
              path="project-billing-setup/configurations"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><BillingConfigurations /></ProtectedRoute>}
            />
            <Route
              path="project-billing-setup/workspace"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><NewConfigurationWizard /></ProtectedRoute>}
            />
            <Route
              path="project-billing-setup/configurations/new"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><NewConfigurationWizard /></ProtectedRoute>}
            />
            <Route
              path="project-billing-setup/configurations/:configId"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><NewConfigurationWizard /></ProtectedRoute>}
            />
            <Route
              path="billing-approvals"
              element={<ProtectedRoute allowedRoles={AR_CHECKER_ROLES}><BillingApprovals /></ProtectedRoute>}
            />
            <Route
              path="billing-data-acquisition"
              element={<Navigate to="/account-receivable/billing-data-acquisition/workspace" replace />}
            />
            <Route
              path="billing-data-acquisition/workspace"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><BillingDataAcquisition /></ProtectedRoute>}
            />
            <Route
              path="billing-data-acquisition/:projectId"
              element={
                <ProtectedRoute allowedRoles={AR_MAKER_ROLES}>
                  {USE_PERIOD_BILLING_WORKSPACE ? <PeriodBillingWorkspace /> : <AcquisitionDetail />}
                </ProtectedRoute>
              }
            />
            <Route
              path="tax-configuration"
              element={<Navigate to="/account-receivable/master-data/tax-configuration" replace />}
            />
            <Route
              path="tax-calculation"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><TaxCalculationPage /></ProtectedRoute>}
            />
            <Route
              path="tax-calculation/:snapshotId"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><TaxCalculationPage /></ProtectedRoute>}
            />
            <Route
              path="tax-calculation/occurrence/:occurrenceId"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><TaxCalculationPage /></ProtectedRoute>}
            />
            <Route
              path="invoice-generation"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><InvoiceGeneration /></ProtectedRoute>}
            />
            <Route
              path="invoice-generation/:snapshotId"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><InvoiceGenerationDetail /></ProtectedRoute>}
            />
            <Route
              path="invoice-generation/occurrence/:occurrenceId"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><InvoiceGenerationDetail /></ProtectedRoute>}
            />
            <Route
              path="invoice-approval"
              element={<ProtectedRoute allowedRoles={AR_CHECKER_ROLES}><InvoiceApproval /></ProtectedRoute>}
            />
            {/* Outstanding receivables — read-only monitoring for both Finance roles, matching the backend's @AnyFinanceRole. */}
            <Route
              path="receivables"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><Receivables /></ProtectedRoute>}
            />
            {/* Received client emails (IMAP) — Finance roles only, matching the backend's @AnyFinanceRole. */}
            <Route
              path="incoming-emails"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><IncomingEmails /></ProtectedRoute>}
            />
            <Route
              path="payment-confirmations"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><PaymentConfirmations /></ProtectedRoute>}
            />
            <Route
              path="customer-issues"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><CustomerIssues /></ProtectedRoute>}
            />
            <Route
              path="customer-issues/:issueId"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><CustomerIssueDetail /></ProtectedRoute>}
            />
            {/* Payment Tracking — Finance roles only, as the backend enforces. */}
            <Route
              path="payment-tracking"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><PaymentTracking /></ProtectedRoute>}
            />
            <Route
              path="payment-tracking/new"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><PaymentRecord /></ProtectedRoute>}
            />
            <Route
              path="payment-tracking/:paymentId"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><PaymentTrackingDetail /></ProtectedRoute>}
            />
            <Route
              path="payment-tracking/:paymentId/edit"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><PaymentRecord /></ProtectedRoute>}
            />
            {/* Promise-to-Pay and customer follow-ups — Finance roles only, matching the backend's @AnyFinanceRole. */}
            <Route
              path="promise-to-pay"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><PaymentPromises /></ProtectedRoute>}
            />
            <Route
              path="promise-to-pay/new"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><PaymentPromiseForm /></ProtectedRoute>}
            />
            <Route
              path="promise-to-pay/:promiseId"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><PaymentPromiseDetail /></ProtectedRoute>}
            />
            <Route
              path="promise-to-pay/:promiseId/edit"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><PaymentPromiseForm /></ProtectedRoute>}
            />
            <Route
              path="customer-follow-ups"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><CustomerFollowUps /></ProtectedRoute>}
            />
            <Route
              path="customer-follow-ups/new"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><CustomerFollowUpForm /></ProtectedRoute>}
            />
            <Route
              path="customer-follow-ups/:followUpId"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><CustomerFollowUpDetail /></ProtectedRoute>}
            />
            <Route
              path="customer-follow-ups/:followUpId/edit"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><CustomerFollowUpForm /></ProtectedRoute>}
            />
            {/* Payment Reminder Management — Finance roles; policy changes and escalation actions are Manager-only in the backend. */}
            <Route
              path="payment-reminders"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><ReminderDashboard /></ProtectedRoute>}
            />
            <Route
              path="payment-reminders/invoices"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><ReminderInvoices /></ProtectedRoute>}
            />
            <Route
              path="payment-reminders/invoices/:invoiceId"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><InvoiceReminders /></ProtectedRoute>}
            />
            <Route
              path="payment-reminders/escalations"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><ReminderEscalations /></ProtectedRoute>}
            />
            <Route
              path="payment-reminders/policy"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><ReminderPolicy /></ProtectedRoute>}
            />
            <Route
              path="payment-reminders/calendar"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><ReminderCalendar /></ProtectedRoute>}
            />
            {/* Outstanding Receivables reporting — Finance roles only, matching the backend's @AnyFinanceRole. */}
            <Route
              path="outstanding-receivables"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><AgingDashboard /></ProtectedRoute>}
            />
            <Route
              path="outstanding-receivables/customers"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><CustomerAging /></ProtectedRoute>}
            />
            <Route
              path="outstanding-receivables/invoices"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><InvoiceAging /></ProtectedRoute>}
            />
            <Route
              path="outstanding-receivables/overdue"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><OverdueInvoices /></ProtectedRoute>}
            />
            <Route
              path="outstanding-receivables/ledger"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><CustomerLedgerPicker /></ProtectedRoute>}
            />
            <Route
              path="customer-ledger/:customerId"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><CustomerLedgerDetail /></ProtectedRoute>}
            />
            <Route
              path="outstanding-receivables/collection-performance"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><CollectionPerformance /></ProtectedRoute>}
            />
            {/* Operations reconciliation — Finance Manager by default (backend ar.operations.report-authorities). */}
            <Route
              path="operations/reconciliation"
              element={<ProtectedRoute allowedRoles={AR_CHECKER_ROLES}><ArReconciliation /></ProtectedRoute>}
            />
            {/* Tax Management (GST, customer TDS, LUT) — Finance roles, matching the backend's @AnyFinanceRole; approvals are Finance Manager on the backend. */}
            <Route path="tax/dashboard" element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><ArTaxDashboard /></ProtectedRoute>} />
            <Route path="tax/gst-configuration" element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><ArGstConfiguration /></ProtectedRoute>} />
            <Route path="tax/tds-configuration" element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><ArTdsConfiguration /></ProtectedRoute>} />
            <Route path="tax/luts" element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><ArLutManagement /></ProtectedRoute>} />
            <Route path="tax/customer-profiles" element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><ArCustomerTaxProfiles /></ProtectedRoute>} />
            <Route path="tax/tds-receivable" element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><ArTdsReceivable /></ProtectedRoute>} />
            <Route path="tax/tds-reconciliation" element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><ArTdsReconciliation /></ProtectedRoute>} />
            <Route path="tax/gst-returns" element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><ArGstReturns /></ProtectedRoute>} />
            <Route path="tax/reports" element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><ArTaxReports /></ProtectedRoute>} />
            <Route path="tax/exchange-rates" element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><CurrencyExchangeRateMasterPage /></ProtectedRoute>} />
            {/* Post-invoice flow — payments, ledger & aging, credit/debit notes, reminders & collections. */}
            <Route
              path="payments"
              element={<ProtectedRoute allowedRoles={AR_ALL_ROLES}><Payments /></ProtectedRoute>}
            />
            <Route
              // Legacy entry point: the customer ledger now lives in Outstanding Receivables. Only the bare path
              // redirects; customer-ledger/:customerId (above) is the customer-specific page, so there is no loop.
              path="customer-ledger"
              element={<Navigate to="/account-receivable/outstanding-receivables/ledger" replace />}
            />
            <Route
              // Credit / debit notes and write-offs: /api/v1/receivable-adjustments is @AnyFinanceRole.
              path="adjustment-notes"
              element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><AdjustmentNotes /></ProtectedRoute>}
            />
            <Route
              path="collections"
              element={<ProtectedRoute allowedRoles={AR_ALL_ROLES}><Collections /></ProtectedRoute>}
            />
            <Route
              path="invoices/:snapshotId"
              element={<ProtectedRoute allowedRoles={AR_ALL_ROLES}><InvoiceDetail /></ProtectedRoute>}
            />
            <Route
              path="invoices/occurrence/:occurrenceId"
              element={<ProtectedRoute allowedRoles={AR_ALL_ROLES}><InvoiceDetail /></ProtectedRoute>}
            />
            <Route
              path="configurations"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><Configurations /></ProtectedRoute>}
            />
            <Route
              path="configuration"
              element={<Navigate to="configurations" replace />}
            />
            {/* Configuration history removed — not supported by backend */}
            <Route
              path="master-data"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><MasterDataOverview /></ProtectedRoute>}
            />
            <Route
              path="master-data/billing-types"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><BillingTypeMasterPage /></ProtectedRoute>}
            />
            <Route
              path="master-data/billing-frequency"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><BillingFrequencyMasterPage /></ProtectedRoute>}
            />
            <Route
              path="master-data/payment-terms"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><PaymentTermsMasterPage /></ProtectedRoute>}
            />
            <Route
              path="master-data/tax-regions"
              element={<Navigate to="/account-receivable/master-data/tax-configuration" replace />}
            />
            <Route
              path="master-data/tax-configuration"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><TaxConfigurationMasterPage /></ProtectedRoute>}
            />
            <Route
              path="master-data/tax-configuration/:taxRegionId"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><TaxConfigurationRegionDetailPage /></ProtectedRoute>}
            />
            <Route
              path="master-data/company-profile"
              element={<ProtectedRoute allowedRoles={AR_MAKER_ROLES}><CompanyProfilePage /></ProtectedRoute>}
            />
            <Route
              path="configurations/company-profile"
              element={<Navigate to="/account-receivable/master-data/company-profile" replace />}
            />
            <Route
              // Exchange rates moved to Tax Management (maker-checker; Finance Manager approves, so both finance roles).
              path="master-data/exchange-rates"
              element={<Navigate to="/account-receivable/tax/exchange-rates" replace />}
            />
            <Route
              path="configurations/exchange-rates"
              element={<Navigate to="/account-receivable/tax/exchange-rates" replace />}
            />
          </Route>
          <Route path="/intranet-form" element={<IntranetForm />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/profile/edit" element={<EditProfile />} />
          {/* Projects */}
          {/* <Route path="/projects/dashboard" element={<AdminDashboard />} /> */}

          <Route
            path="/projects"
            element={

              <ProjectDashboard />

            }
          />

          <Route path="/projects" element={<ProjectManager />} />
          <Route path="/projects/:projectId" element={<ProjectTabs />} />
          <Route path="/projects/list" element={<ProjectList />} />

          <Route
            path="/projects/:projectId/issuetracker"
            element={<IssueTracker />}
          />
          <Route
            path="/projects/:projectId/cycles/runs/:runId/test-runs"
            element={<AddCasesFromProjectModal />}
          />

          <Route
            path="/projects/:projectId/cycles/:cycleId/runs"
            element={<CycleRunsPage />}
          />


          <Route path="/projects/admin" element={<ProjectManager />} />


          <Route
            path="/projects/:projectId/issues/:type/:id/view"
            element={<ViewSheet />}
          />
          <Route
            path="/projects/:projectId/status-report"
            element={<ProjectStatusReportWrapper />}
          />
          <Route
            path="/projects/:projectId/risk-management"
            element={<RiskRegisterPage />}
          />
          <Route
            path="/projects/:projectId/risk-management"
            element={<RiskRegisterPage />}
          />
          <Route path="/my-work" element={<MyWorkPage />} />
          {/* Employee Onboarding */}

          {/* <Route path="/employee-onboarding" element={<EmpDashboard />}/>
          <Route path="/employee-onboarding/onboarding-task" element={<OnboardingTask />} />
          <Route path="/employee-onboarding/employee-directory" element={<EmployeeDirectory />} />
          <Route path="/employee-onboarding/employee-verification" element={<EmployeeVerification />} />
          <Route path="/employee-onboarding/employee-documents-template" element={<EmployeeDocumentsTemplate />} />
          <Route path = "/employee-onboarding/organization-tree" element={<OrganizationTree />} />
          <Route path = "/employee-onboarding/organization-tree" element={<OrganizationTree />} />
          <Route path="/employee-onboarding/summary-page" element={<SummaryPage />} />
          <Route path="analytics" element={<HeadcountDemographicsPage />} />
          <Route path="/employee-onboarding/offer/:user_uuid" element={<ViewEmpDetails />}/>
          <Route path="/employee-onboarding/employeeProfile" element={<EmployeeProfileView />}/>
          <Route path="/employee-onboarding" element={<EmpDashboard />} />
          <Route path="/employee-onboarding/create" element={<CreateOffer />} />
          <Route path="/employee-onboarding/bulk-upload" element={<BulkUpload />}/>
          <Route path="/employee-onboarding/hr-configuration/country" element={<CountryManagement />}/>
          <Route path="/employee-onboarding/hr-configuration" element={<HrConfiguration />}/>
          <Route path="/employee-onboarding/hr-configuration/identity" element={<IdentityTypeManagement />}/>
          <Route path="/employee-onboarding/hr-configuration/mapping" element={<CountryIdentityMapping />}/>
          <Route path="/employee-onboarding/hr-configuration/education" element={<EducationDashboard />}/>
          <Route path="/employee-onboarding/hr-configuration/education/levels" element={<EducationLevelManagement />}/>
          <Route path="/employee-onboarding/hr-configuration/education/documents" element={<EducationDocumentManagement />}/>
          <Route path="/employee-onboarding/hr-configuration/education/mapping" element={<CountryEducationMapping />}/>
          <Route path="/employee-onboarding/admin/approval-dashboard" element={<AdminApprovalDashboard />}/>
          <Route path="/employee-onboarding/admin/offer/:user_uuid" element={<AdminOfferView />}/>
          <Route path="/employee-onboarding/hr" element={<HrOnboardingDashboard />}/>
          <Route path="/employee-onboarding/hr/profile/:user_uuid" element={<HrProfileView />}/>
          <Route path="/employee-onboarding/analytics" element={<HeadcountDemographicsPage />}/>
          <Route path="/employee-onboarding/employeelist" element={<EmployeeListPage/>}/>
          <Route path="/employee-onboarding/employeedocuments" element={<EmployeeDocuments/>}/>
          <Route path="/employee-onboarding/employee-credentials" element={<EmployeeCredentials/>}/>
          <Route path="/employee-onboarding/core-employee" element={<CoreEmployeeDetails/>}/> */}

          {/* Employee Onboarding */}
          <Route path="/unauthorized" element={<Unauthorized />} />
          <Route path="/employee-onboarding/*" element={<EmployeeOnboardingLayout />}>

            <Route index element={
              <ProtectedRoute roles={["HR", "MANAGER"]}>
                <EmpDashboard />
              </ProtectedRoute>
            }
            />

            <Route path="create" element={<ProtectedRoute roles={["HR"]}><CreateOffer /></ProtectedRoute>} />
            <Route path="bulk-upload" element={<ProtectedRoute roles={["HR"]}><BulkUpload /></ProtectedRoute>} />
            <Route path="onboarding-task" element={<ProtectedRoute roles={["HR", "MANAGER", "ADMIN"]}><OnboardingTask /></ProtectedRoute>} />

            <Route path="hr-configuration" element={<ProtectedRoute roles={["HR", "ADMIN"]}><HrConfiguration /></ProtectedRoute>} />
            <Route path="hr-configuration/country" element={<ProtectedRoute roles={["HR", "ADMIN"]}><CountryManagement /></ProtectedRoute>} />
            <Route path="hr-configuration/identity" element={<ProtectedRoute roles={["HR", "ADMIN"]}><IdentityTypeManagement /></ProtectedRoute>} />
            <Route path="hr-configuration/mapping" element={<ProtectedRoute roles={["HR", "ADMIN"]}><CountryIdentityMapping /></ProtectedRoute>} />
            <Route path="hr-configuration/education" element={<ProtectedRoute roles={["HR", "ADMIN"]}><EducationDashboard /></ProtectedRoute>} />
            <Route path="hr-configuration/education/levels" element={<ProtectedRoute roles={["HR", "ADMIN"]}><EducationLevelManagement /></ProtectedRoute>} />
            <Route path="hr-configuration/education/documents" element={<ProtectedRoute roles={["HR", "ADMIN"]}><EducationDocumentManagement /></ProtectedRoute>} />
            <Route path="hr-configuration/education/mapping" element={<ProtectedRoute roles={["HR", "ADMIN"]}><CountryEducationMapping /></ProtectedRoute>} />
            <Route path="hr-configuration/departments" element={<ProtectedRoute roles={["HR", "ADMIN"]}><DepartmentsMappingDashboard /></ProtectedRoute>} />
            <Route path="hr-configuration/departments/departmentsList" element={<ProtectedRoute roles={["HR", "ADMIN"]}><DepartmentsList /></ProtectedRoute>} />
            <Route path="hr-configuration/departments/designationsList" element={<ProtectedRoute roles={["HR", "ADMIN"]}><DesignationsList /></ProtectedRoute>} />
            <Route path="hr-configuration/education/degrees" element={<ProtectedRoute roles={["HR", "ADMIN"]}><DegreeMasterManagement /></ProtectedRoute>} />


            <Route path="hr" element={<ProtectedRoute roles={["HR"]}><HrOnboardingDashboard /></ProtectedRoute>} />
            <Route path="hr/profile/:user_uuid" element={<ProtectedRoute roles={["HR"]}><HrProfileView /></ProtectedRoute>} />
            <Route path="backgroundcheck" element={<ProtectedRoute roles={["HR"]}><BackgroundCheckPage /></ProtectedRoute>} />

            <Route path="admin/approval-dashboard" element={<ProtectedRoute roles={["ADMIN", "HR"]}><AdminApprovalDashboard /></ProtectedRoute>} />
            <Route path="admin/offer/:user_uuid" element={<ProtectedRoute roles={["ADMIN", "HR"]}><AdminOfferView /></ProtectedRoute>} />
            <Route path="admin/offer-letters" element={<ProtectedRoute allowedRoles={["ADMIN"]}><AdminOfferLettersDashboard /></ProtectedRoute>} />

            <Route path="employee-directory" element={<ProtectedRoute ><EmployeeDirectory /></ProtectedRoute>} />
            <Route path="employeelist" element={<ProtectedRoute ><EmployeeListPage /></ProtectedRoute>} />
            <Route path="organization-tree" element={<ProtectedRoute ><OrganizationTree /></ProtectedRoute>} />

            <Route path="employee-verification" element={<ProtectedRoute roles={["HR", "MANAGER"]}><EmployeeVerification /></ProtectedRoute>} />
            <Route path="employee-documents-template" element={<ProtectedRoute roles={["HR"]}><EmployeeDocumentsTemplate /></ProtectedRoute>} />
            <Route path="employeedocuments" element={<ProtectedRoute roles={["HR", "MANAGER"]}><EmployeeDocumentsPage /></ProtectedRoute>} />
            {/* <Route path="employee-credentials" element={<ProtectedRoute roles={["HR","MANAGER"]}><EmployeeCredentials /></ProtectedRoute>} /> */}
            <Route path="employeeProfile" element={<ProtectedRoute ><EmployeeProfileView /></ProtectedRoute>} />
            <Route path="employeeProfile/:employee_uuid" element={<ProtectedRoute ><EmployeeProfileView /></ProtectedRoute>}></Route>
            <Route path="core-employee" element={<ProtectedRoute roles={["HR", "MANAGER"]}><CoreEmployeeDetails /></ProtectedRoute>} />
            <Route path="employee-onboarding/core-employee/create/:userUuid" element={<CoreEmployeeDetails />} />

            <Route path="summary-page" element={<ProtectedRoute roles={["HR", "MANAGER", "ADMIN"]}><SummaryPage /></ProtectedRoute>} />
            <Route path="onboarding-summary" element={<OnboardingSummary />} />
            <Route path="analytics" element={<ProtectedRoute roles={["HR", "MANAGER"]}><HeadcountDemographicsPage /></ProtectedRoute>} />

            <Route path="weekly-joining-report-dashboard" element={<ProtectedRoute roles={["HR", "MANAGER"]}><WeeklyJoiningDashboard /></ProtectedRoute>} />
            <Route path="manage-skill-taxonomy" element={<ProtectedRoute allowedRoles={["ADMIN"]}><ManageSkillTaxonomy /></ProtectedRoute>} />
            <Route path="manage-skill-taxonomy/requests" element={<ProtectedRoute allowedRoles={["ADMIN"]}><ManageSkillTaxonomy /></ProtectedRoute>} />
            <Route path="manage-skill-taxonomy/certificates" element={<ProtectedRoute allowedRoles={["ADMIN"]}><AddCertificate /></ProtectedRoute>} />
            <Route path="manage-skill-taxonomy/certificates/general" element={<ProtectedRoute allowedRoles={["ADMIN"]}><AddCertificate /></ProtectedRoute>} />
            <Route path="document-templates" element={<ProtectedRoute roles={["HR"]}><DocumentTemplates /></ProtectedRoute>} />
            <Route path="offer/:user_uuid" element={<ViewEmpDetails />} />
            <Route path="offer-preview/:offerId" element={<OfferPreview />} />
            <Route path="final-offer-preview/:offerId" element={<FinalOfferPreview />} />
            <Route path="offer-generated-preview/:offerId" element={<OfferGeneratedPreview />} />



          </Route>
          {/* User Management */}
          <Route path="/user-management/users" element={<UsersTable />} />
          <Route
            path="/user-management/users/create"
            element={<CreateUser />}
          />
          <Route
            path="/user-management/users/edit/:id"
            element={<EditUser />}
          />
          <Route
            path="/user-management/users/roles"
            element={<UpdateUserRoles />}
          />
          <Route
            path="/user-management/roles/edit-role/:userId"
            element={<EditUserRoleForm />}
          />
          <Route path="/user-management/roles" element={<RoleManagement />} />
          <Route
            path="/user-management/permissions"
            element={<PermissionManagement />}
          />
          <Route
            path="/user-management/groups"
            element={<PermissionGroupManagement />}
          />
          <Route
            path="/user-management/groups/:groupId"
            element={<GroupDetails />}
          />
          <Route
            path="/user-management/access-points"
            element={<AccessPointManagement />}
          />
          <Route
            path="/user-management/access-points/create"
            element={<AccessPointForm />}
          />
          <Route
            path="/user-management/access-points/:access_uuid"
            element={<AccessPointDetails />}
          />
          <Route
            path="/user-management/access-points/edit/:access_uuid"
            element={<AccessPointEdit />}
          />
          <Route
            path="/user-management/access-points/admin/access-point-mapping"
            element={<AccessPointMapping />}
          />
          <Route
            path="/user-management/access-points/create-bulk"
            element={<BulkAccessPointCreate />}
          />
          <Route
            path="/user-management/access-point-map-permission-bulk"
            element={<BulkPermissionMapping />}
          />
          {/* <Route
            path="/user-management/users"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}>
                <UsersTable />
              </ProtectedRoute>
            }
          />
          <Route
            path="/user-management/users/create"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}>
                <CreateUser />
              </ProtectedRoute>
            }
          />
          <Route
            path="/user-management/users/edit/:id"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}>
                <EditUser />
              </ProtectedRoute>
            }
          />
          <Route
            path="/user-management/users/roles"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}>
                <UpdateUserRoles />
              </ProtectedRoute>
            }
          />
          <Route
            path="/user-management/roles/edit-role/:userId"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}>
                <EditUserRoleForm />
              </ProtectedRoute>
            }
          />
          <Route
            path="/user-management/roles"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}>
                <RoleManagement />
              </ProtectedRoute>
            }
          />
          <Route
            path="/user-management/permissions"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}>
                <PermissionManagement />
              </ProtectedRoute>
            }
          />
          <Route
            path="/user-management/groups"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}>
                <PermissionGroupManagement />
              </ProtectedRoute>
            }
          />
          <Route
            path="/user-management/groups/:groupId"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}>
                <GroupDetails />
              </ProtectedRoute>
            }
          />
          <Route
            path="/user-management/access-points"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}>
                <AccessPointManagement />
              </ProtectedRoute>
            }
          />
          <Route
            path="/user-management/access-points/create"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}>
                <AccessPointForm />
              </ProtectedRoute>
            }
          />
          <Route
            path="/user-management/access-points/:access_id"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}>
                <AccessPointDetails />
              </ProtectedRoute>
            }
          />
          <Route
            path="/user-management/access-points/edit/:access_id"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}>
                <AccessPointEdit />
              </ProtectedRoute>
            }
          />
          <Route
            path="/user-management/access-points/admin/access-point-mapping"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}>
                <AccessPointMapping />
              </ProtectedRoute>
            }
          /> */}
          {/* Leave Management */}
          <Route
            path="/leave-management"
            element={
              <ProtectedRoute
                allowedRoles={["General", "HR", "Manager", "Hr-Manager", "Super_Admin", "Admin"]}
              >
                <EmployeePanel />
              </ProtectedRoute>
            }
          />
          <Route
            path="/leave-management/manager"
            element={
              <ProtectedRoute allowedRoles={["Manager"]}>
                <PageContainer density="comfortable">
                  <AdminPanel />
                </PageContainer>
              </ProtectedRoute>
            }
          />
          <Route
            path="/leave-management/hr"
            element={
              <ProtectedRoute allowedRoles={["HR", "Super_Admin", "Admin"]}>
                <PageContainer density="comfortable">
                  <HRManageTools />
                </PageContainer>
              </ProtectedRoute>
            }
          />
          <Route
            path={`/employee-leave-balance`}
            element={
              <ProtectedRoute allowedRoles={["HR"]}>
                <EmployeeLeaveBalances />
              </ProtectedRoute>
            }
          />
          <Route
            path={`/edit-holidays`}
            element={
              <ProtectedRoute allowedRoles={["HR"]}>
                <EditHolidaysPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={`/block-leave-dates/:employeeId`}
            element={
              <ProtectedRoute allowedRoles={["Manager", "Super_Admin", "Admin"]}>
                <ManageBlockLeave />
              </ProtectedRoute>
            }
          />
          <Route
            path={`/leave-upload`}
            element={
              <ProtectedRoute allowedRoles={["HR", "Super_Admin", "Admin"]}>
                <LeaveUploadWizard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/leave-policy"
            element={
              <ProtectedRoute allowedRoles={["HR", "Super_Admin", "Admin", "Manager", "Hr-Manager", "General", "Reporting_manager"]}>
                <LeavePolicy />
              </ProtectedRoute>
            }
          />
          <Route path="/unauthorized" element={<Unauthorized />} />
          <Route
            path={`/leave-details/:employeeId/:leaveName`}
            element={
              <ProtectedRoute allowedRoles={["General", "Super_Admin", "Admin"]}>
                <LeaveDetailsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/approval-rules"
            element={
              <ProtectedRoute allowedRoles={["HR", "Hr-Manager", "Super_Admin", "Admin"]}>
                <ApprovalRulesPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/behalf-leave"
            element={
              <ProtectedRoute allowedRoles={["HR", "Hr-Manager", "Manager", "Super_Admin", "Admin"]}>
                <ApplyLeaveOnBehalf />
              </ProtectedRoute>
            }
          />

          <Route
            path="/leave-policies"
            element={
              <Navigate
                to="https://celebrated-renewal-07a16fae8e.strapiapp.com"
                replace
              />
            }
          />
          {/* Resource Management */}
          <Route
            path="/resource-management"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Resource_Manager"]}>
                <AdminPannel />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resource-management/bench"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Resource_Manager"]}>
                <BenchPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resource-management/bench/report"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Resource_Manager"]}>
                <BenchPoolDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resource-management/bench/utilization-performance"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Resource_Manager"]}>
                <UtilizationPerformanceDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resource-management/bench/utilization-performance/projects/:projectId"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Resource_Manager"]}>
                <OperationalProjectDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resource-management/bench/utilization-reporting"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Resource_Manager"]}>
                <UtilizationReportingDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resource-management/client-details/:clientId"
            element={
              <ProtectedRoute
                allowedRoles={["General", "HR", "Manager", "Hr-Manager"]}
              >
                <ClientPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/assets/:clientId/:assetId"
            element={
              <ProtectedRoute
                allowedRoles={["General", "HR", "Manager", "Hr-Manager"]}
              >
                <AssetDetail />
              </ProtectedRoute>
            }
          />
          <Route
            path="/manage-assets/:clientId"
            element={
              <ProtectedRoute
                allowedRoles={["General", "HR", "Manager", "Hr-Manager"]}
              >
                <AssetList />
              </ProtectedRoute>
            }
          />


          <Route
            path="/resource-management/projects"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Resource_Manager"]}>
                <RMSProjectList />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resource-management/projects/:projectId"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Resource_Manager"]}>
                <RMSProjectDetails />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resource-management/workforce-availability"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Resource_Manager"]}>
                <WorkforceAvailability />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resource-management/workforce-availability/resource/:resourceId"
            element={
              <ProtectedRoute allowedRoles={["Admin", "Resource_Manager"]}>
                <ResourceIntelligenceCenter />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resource-management/demand"
            element={
              <ProtectedRoute allowedRoles={["Resource_Manager", "Delivery_Manager", "Admin", "Super_Admin"]}>
                <DemandWorkspacePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resource-management/demand/:demandId"
            element={
              <ProtectedRoute allowedRoles={["Resource_Manager", "Delivery_Manager", "Admin", "Super_Admin"]}>
                <DemandDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resource-management/roleoff"
            element={
              <ProtectedRoute allowedRoles={["Project_Manager", "Resource_Manager", "Delivery_Manager", "Admin", "Super_Admin"]}>
                <RoleOffEntry />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resource-management/roleoff/pm"
            element={
              <ProtectedRoute allowedRoles={["Project_Manager"]}>
                <PMRoleOffPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resource-management/roleoff/rm"
            element={
              <ProtectedRoute allowedRoles={["Resource_Manager"]}>
                <RMRoleOffPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resource-management/roleoff/dm"
            element={
              <ProtectedRoute allowedRoles={["Delivery_Manager"]}>
                <DMRoleOffPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/resource-management/roleoff/report"
            element={
              <ProtectedRoute allowedRoles={["Project_Manager", "Resource_Manager", "Delivery_Manager"]}>
                <RoleOffDashboard />
              </ProtectedRoute>
            }
          />          {/* AI Screening (AIRS) Routes */}
          <Route
            path="/ai-screening/dashboard"
            element={
              <ProtectedRoute allowedRoles={["HR_ADMIN", "RECRUITER", "HIRING_MANAGER"]}>
                <RecruiterDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/jds"
            element={
              <ProtectedRoute roles={["General"]}>
                <JdLibrary />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/jds/create"
            element={
              <ProtectedRoute roles={["General"]}>
                <JdCreate />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/jds/:id"
            element={
              <ProtectedRoute roles={["General"]}>
                <JdDetails />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/campaigns"
            element={
              <ProtectedRoute allowedRoles={["HR_ADMIN", "RECRUITER", "HIRING_MANAGER"]}>
                <Campaigns />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/campaigns/:id"
            element={
              <ProtectedRoute allowedRoles={["HR_ADMIN", "RECRUITER", "HIRING_MANAGER"]}>
                <CampaignDetails />
              </ProtectedRoute>
            }
          />
          {/* Was a tab inside CampaignDetails.jsx — moved to its own page with
              a campaign selector. Now also in HIRING_MANAGER's sidebar menu,
              so it's allowed here too — the backend campaign list/interviews
              calls are already scoped to whichever campaigns each role can
              see. */}
          <Route
            path="/ai-screening/interview-calendar"
            element={
              <ProtectedRoute allowedRoles={["HR_ADMIN", "RECRUITER", "HIRING_MANAGER"]}>
                <InterviewCalendarPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/resume-intake"
            element={
              <ProtectedRoute roles={["General"]}>
                <ResumeIntakePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/resume-intake/new"
            element={
              <ProtectedRoute roles={["General"]}>
                <IntakeFlowPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/resume-intake/review/:candidateId"
            element={
              <ProtectedRoute roles={["General"]}>
                <ReviewPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/candidates/:candidateId"
            element={
              <ProtectedRoute roles={["General"]}>
                <CandidateScorePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/hm-review"
            element={
              <ProtectedRoute allowedRoles={["HIRING_MANAGER"]}>
                <HMReviewPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/pipeline"
            element={
              <ProtectedRoute allowedRoles={["HR_ADMIN", "RECRUITER", "HIRING_MANAGER"]}>
                <PipelineBoardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/pipeline/candidates/:candidateId"
            element={
              <ProtectedRoute allowedRoles={["HR_ADMIN", "RECRUITER", "HIRING_MANAGER"]}>
                <PipelineCandidateScorecardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/talent-pool"
            element={
              <ProtectedRoute roles={["General"]}>
                <TalentPoolPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/talent-pool/:candidateId"
            element={
              <ProtectedRoute roles={["General"]}>
                <TalentPoolCandidateProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/settings"
            element={
              <ProtectedRoute allowedRoles={["HR_ADMIN"]}>
                <SettingsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/skill-ontology"
            element={
              <ProtectedRoute roles={["General"]}>
                <SkillOntologyPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/skill-ontology/hierarchy"
            element={
              <ProtectedRoute roles={["General"]}>
                <HierarchyPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/skill-ontology/:skillId"
            element={
              <ProtectedRoute roles={["General"]}>
                <SkillDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/skill-ontology/unknown/:unknownSkillId"
            element={
              <ProtectedRoute roles={["General"]}>
                <UnknownSkillDetailPage />
              </ProtectedRoute>
            }
          />

          {/* Prompt Templates — HR_ADMIN only. Uses ProtectedRoute's working
              `allowedRoles` prop (see the note on the Campaign routes above),
              so this module has real route-level RBAC enforcement. Create/Edit
              are modals opened from the list/view pages (see
              AddPromptTemplateModal/EditPromptTemplateModal), matching the
              skill-ontology module's pattern — only List and View are routed. */}
          <Route
            path="/ai-screening/prompt-templates"
            element={
              <ProtectedRoute allowedRoles={["HR_ADMIN"]}>
                <PromptTemplatesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-screening/prompt-templates/:id/view"
            element={
              <ProtectedRoute allowedRoles={["HR_ADMIN"]}>
                <PromptTemplateViewPage />
              </ProtectedRoute>
            }
          />

          {/* Legacy /airs/* links -> the current /ai-screening/* paths. */}
          <Route path="/airs/*" element={<LegacyAirsRedirect />} />

          {/* employee exit routes*/}

          <Route element={<EmployeeOnboardingLayout />}>
            <Route path="/employee-exit" element={<EmployeeExitDashboard />} />
            <Route path="/employee-exit/:exit_uuid" element={<ExitDetailsPage />} />
          </Route>

          {/* Expense Management (XMS) */}
          <Route path="/expense-management/dashboard" element={<ProtectedRoute allowedRoles={["General", "Manager", "Reporting_Manager", "Finance", "Finance_Executive", "AP_Executive", "Admin", "Super_Admin"]}><XmsDashboardPage /></ProtectedRoute>} />

          {/* EP12-S1: Global Search */}
          <Route path="/expense-management/search" element={<ProtectedRoute allowedRoles={["General", "Manager", "Reporting_Manager", "Finance", "Finance_Executive", "AP_Executive", "Admin", "Super_Admin"]}><XmsGlobalSearchPage /></ProtectedRoute>} />
          <Route path="/expense-management/filters" element={<ProtectedRoute allowedRoles={["General", "Manager", "Reporting_Manager", "Finance", "Finance_Executive", "AP_Executive", "Admin", "Super_Admin"]}><XmsAdvancedFilterPage /></ProtectedRoute>} />

          <Route path="/expense-management/expenses/create" element={<ProtectedRoute allowedRoles={["General", "Manager"]}><XmsCreateExpensePage /></ProtectedRoute>} />
          {/* Supplementary claims: employee screens. The backend checks the report, the period and every action. */}
          <Route path="/expense-management/expenses/supplementary" element={<ProtectedRoute allowedRoles={["General", "Manager", "Finance", "Finance_Executive", "Admin"]}><XmsSupplementaryClaimsPage /></ProtectedRoute>} />
          <Route path="/expense-management/expenses/supplementary/:claimId" element={<ProtectedRoute allowedRoles={["General", "Manager", "Finance", "Finance_Executive", "Admin"]}><XmsSupplementaryClaimDetailPage mode="employee" /></ProtectedRoute>} />
          <Route path="/expense-management/expenses/my" element={<ProtectedRoute allowedRoles={["General", "Manager"]}><XmsMyExpensesPage /></ProtectedRoute>} />
          <Route path="/expense-management/expenses/reports/:reportId" element={<ProtectedRoute allowedRoles={["General", "Manager"]}><XmsExpenseReportDetailPage /></ProtectedRoute>} />
          {/* Same roles as the backend's /xms/manager/team endpoints and the dashboard's "My team" tab. */}
          <Route path="/expense-management/expenses/all" element={<ProtectedRoute allowedRoles={["Manager", "Reporting_Manager"]}><XmsAllExpensesPage /></ProtectedRoute>} />
          <Route path="/expense-management/expenses/reports" element={<ProtectedRoute allowedRoles={["Manager"]}><XmsExpenseReportsPage /></ProtectedRoute>} />


          <Route path="/expense-management/cash-advance/request" element={<ProtectedRoute allowedRoles={["General"]}><XmsRequestAdvancePage /></ProtectedRoute>} />
          <Route path="/expense-management/cash-advance/my" element={<ProtectedRoute allowedRoles={["General"]}><XmsMyAdvancesPage /></ProtectedRoute>} />
          <Route path="/expense-management/ledger/team" element={<ProtectedRoute allowedRoles={["Finance", "Finance_Executive", "Admin", "Super_Admin"]}><XmsMyLedgerPage mode="team" /></ProtectedRoute>} />
          <Route path="/expense-management/ledger/my" element={<ProtectedRoute allowedRoles={["General", "Manager", "Reporting_Manager", "Finance", "Finance_Executive", "Admin", "Super_Admin"]}><XmsMyLedgerPage /></ProtectedRoute>} />
          <Route path="/expense-management/cash-advance/settlement" element={<ProtectedRoute allowedRoles={["General", "Finance", "FINANCE_EXECUTIVE", "Admin"]}><XmsSettlementPage /></ProtectedRoute>} />
          <Route path="/expense-management/cash-advance/settlement/:advanceId" element={<ProtectedRoute allowedRoles={["General", "Finance", "FINANCE_EXECUTIVE", "Admin"]}><XmsCashAdvanceDetailPage /></ProtectedRoute>} />
          <Route path="/expense-management/cash-advance/approvals" element={<ProtectedRoute allowedRoles={["Manager"]}><XmsCashAdvanceApprovalsPage /></ProtectedRoute>} />
          <Route path="/expense-management/cash-advance/:advanceId" element={<ProtectedRoute allowedRoles={["General"]}><XmsCashAdvanceDetailPage /></ProtectedRoute>} />

          {/* No role gate (§1.5): any employee can be a resolved approver (NAMED_USER/DEPARTMENT_OWNER/
              COST_CENTER_OWNER), not just "Manager" - the backend itself has no role restriction on
              these endpoints either, "My Approvals" is presence-based, not role-based. */}
          <Route path="/expense-management/approvals/pending" element={<Navigate to="/expense-management/approvals" replace />} />
          <Route path="/expense-management/approvals/approved" element={<Navigate to="/expense-management/approvals" replace />} />
          <Route path="/expense-management/approvals/rejected" element={<Navigate to="/expense-management/approvals" replace />} />
          <Route path="/expense-management/approvals" element={<ProtectedRoute allowedRoles={XMS_APPROVALS_PAGE_ROLES}><XmsApprovalsPage /></ProtectedRoute>} />
          <Route path="/expense-management/approvals/cash-advance/:advanceId" element={<ProtectedRoute><XmsCashAdvanceDetailPage /></ProtectedRoute>} />
          <Route path="/expense-management/approvals/corporate-card/:requestId" element={<ProtectedRoute><XmsCardRequestDetailPage /></ProtectedRoute>} />

          {/* Approval Rules (Admin config) - ADMIN-only, matching the Masters section's own role gate. */}
          <Route path="/expense-management/approval-rules/flows" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}><XmsApprovalFlowsPage /></ProtectedRoute>} />
          <Route path="/expense-management/approval-rules/flows/new" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}><XmsApprovalFlowBuilderPage /></ProtectedRoute>} />
          <Route path="/expense-management/approval-rules/flows/:flowId/edit" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}><XmsApprovalFlowBuilderPage /></ProtectedRoute>} />
          <Route path="/expense-management/approval-rules/catch-all" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}><XmsCatchAllFlowPage /></ProtectedRoute>} />
          <Route path="/expense-management/approval-rules/department-approvers" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}><XmsDepartmentApproversPage /></ProtectedRoute>} />
          <Route path="/expense-management/approval-rules/delegations" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}><XmsDelegationsPage /></ProtectedRoute>} />

          {/* FinanceVerificationController's @PreAuthorize requires exactly FINANCE_EXECUTIVE —
              the generic "Finance" role passes this route gate but then 403s on every API call,
              so it's deliberately excluded here (see sidebarConfig.js's XMS_FINANCE_VERIFICATION). */}
          <Route path="/expense-management/finance" element={<ProtectedRoute allowedRoles={["Finance_Executive"]}><XmsFinancePage /></ProtectedRoute>} />
          {/* Supplementary claims: manager queue and review. Only the employee's own reporting manager is accepted by the backend. */}
          <Route path="/expense-management/manager/supplementary-claims" element={<ProtectedRoute allowedRoles={["Manager", "Reporting_manager"]}><XmsSupplementaryQueuePage variant="manager" /></ProtectedRoute>} />
          <Route path="/expense-management/manager/supplementary-claims/:claimId" element={<ProtectedRoute allowedRoles={["Manager", "Reporting_manager"]}><XmsSupplementaryClaimDetailPage mode="manager" /></ProtectedRoute>} />
          {/* Supplementary claims: Finance. Each route needs the Finance role AND its UMS permission (fails closed). */}
          <Route path="/expense-management/finance/supplementary-claims" element={<ProtectedRoute allowedRoles={["Finance", "Finance_Executive"]}><XmsSupplementaryQueuePage variant="finance" /></ProtectedRoute>} />
          <Route path="/expense-management/finance/supplementary-claims/new" element={<ProtectedRoute allowedRoles={["Finance", "Finance_Executive"]} requiredPermissions={["SUPP_CLAIM_CREATE_FOR_EMPLOYEE"]}><XmsFinanceCreateSupplementaryPage /></ProtectedRoute>} />
          <Route path="/expense-management/finance/supplementary-claims/:claimId" element={<ProtectedRoute allowedRoles={["Finance", "Finance_Executive"]}><XmsSupplementaryClaimDetailPage mode="finance" /></ProtectedRoute>} />
          {/* Receipt release: the request and the decision are separate permissions; the backend refuses self-approval. */}
          <Route path="/expense-management/finance/receipt-releases" element={<ProtectedRoute allowedRoles={["Finance", "Finance_Executive"]} requiredPermissions={["RECEIPT_RELEASE_REQUEST", "RECEIPT_RELEASE_APPROVE"]}><XmsFinanceReceiptReleasePage /></ProtectedRoute>} />
          {/* AP payment for approved supplementary claims. Settlement happens only when AP confirms a payment. */}
          {/* Supplementary payments live on AP Payments (Type filter); the old address, used by notifications, redirects there. */}
          <Route path="/expense-management/ap/supplementary-payments" element={<ProtectedRoute allowedRoles={["AP_Executive"]}><SupplementaryPaymentsRedirect /></ProtectedRoute>} />
          {/* Old Verification / Reimbursements / Payment Status URLs, merged into the one page above. */}
          <Route path="/expense-management/finance/*" element={<Navigate to="/expense-management/finance" replace />} />
          <Route path="/expense-management/ap-payments/queue" element={<ProtectedRoute allowedRoles={["AP_Executive"]}><XmsApPaymentQueuePage /></ProtectedRoute>} />

          <Route path="/expense-management/client-billing" element={<ProtectedRoute allowedRoles={["Finance_Executive"]}><XmsClientBillingPage /></ProtectedRoute>} />
          {/* Old three-page Client Billing URLs, merged into the one page above. */}
          <Route path="/expense-management/client-billing/*" element={<Navigate to="/expense-management/client-billing" replace />} />

          <Route path="/expense-management/masters/expense-categories" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}><XmsExpenseCategoriesPage /></ProtectedRoute>} />
          <Route path="/expense-management/masters/gl-accounts" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}><XmsGlAccountsPage /></ProtectedRoute>} />
          <Route path="/expense-management/masters/cost-center-management" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}><XmsCostCenterManagementPage /></ProtectedRoute>} />
          <Route path="/expense-management/masters/currency-management" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}><XmsCurrencyManagementPage /></ProtectedRoute>} />
          <Route path="/expense-management/masters/tax-configuration" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}><XmsTaxConfigurationPage /></ProtectedRoute>} />
          <Route path="/expense-management/masters/card-configuration" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}><XmsCardConfigurationPage /></ProtectedRoute>} />
          {/* Budget split into company cards / liquid cash / reserve; Finance reaches it from the dashboard card. */}
          <Route path="/expense-management/masters/budget-allocation" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin", "Finance", "Finance_Executive"]}><XmsBudgetAllocationPage /></ProtectedRoute>} />
          {/* Corporate cards: the page adapts to the role (manage / view / team / my cards); the backend enforces each action. */}
          <Route path="/expense-management/corporate-cards" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin", "Finance", "Finance_Executive", "Manager", "General"]}><XmsCorporateCardsPage /></ProtectedRoute>} />
          {/* The only way to ask for a company card: its own request (CCR-...), never part of a cash advance or report. */}
          <Route path="/expense-management/corporate-cards/request" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin", "Finance", "Finance_Executive", "Manager", "General"]}><XmsRequestCardPage /></ProtectedRoute>} />
          {/* Finance: card spend against the approved limit, and recovery of overspend when the card comes back. */}
          <Route path="/expense-management/corporate-cards/settlement" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin", "Finance", "Finance_Executive"]}><XmsCardSettlementPage /></ProtectedRoute>} />
          {/* One card's details (View on the cards report): limit, utilisation by cardholder, every issue. */}
          <Route path="/expense-management/corporate-cards/:cardId" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin", "Finance", "Finance_Executive"]}><XmsCorporateCardDetailPage /></ProtectedRoute>} />

          <Route path="/expense-management/policy-engine/dashboard" element={<ProtectedRoute allowedRoles={POLICY_VIEW_ROLES}><XmsPolicyDashboardPage /></ProtectedRoute>} />
          <Route path="/expense-management/policy-engine/bundles" element={<ProtectedRoute allowedRoles={POLICY_VIEW_ROLES}><XmsPolicyBundlesPage /></ProtectedRoute>} />
          <Route path="/expense-management/policy-engine/rules" element={<ProtectedRoute allowedRoles={POLICY_VIEW_ROLES}><XmsPolicyRulesPage /></ProtectedRoute>} />
          <Route path="/expense-management/policy-engine/carry-forward" element={<ProtectedRoute allowedRoles={POLICY_VIEW_ROLES}><XmsPolicyCarryForwardPage /></ProtectedRoute>} />
          <Route path="/expense-management/policy-engine/groups" element={<ProtectedRoute allowedRoles={POLICY_VIEW_ROLES}><XmsPolicyGroupsPage /></ProtectedRoute>} />
          <Route path="/expense-management/policy-engine/assignments" element={<ProtectedRoute allowedRoles={POLICY_VIEW_ROLES}><XmsPolicyAssignmentsPage /></ProtectedRoute>} />
          <Route path="/expense-management/policy-engine/severity-thresholds" element={<ProtectedRoute allowedRoles={POLICY_VIEW_ROLES}><XmsSeverityThresholdPage /></ProtectedRoute>} />
          <Route path="/expense-management/policy-engine/versions" element={<ProtectedRoute allowedRoles={POLICY_VIEW_ROLES}><XmsPolicyVersionsPage /></ProtectedRoute>} />
          <Route path="/expense-management/reports" element={<ProtectedRoute allowedRoles={["Manager", "Finance", "Finance_Executive", "Admin", "Super_Admin"]}><XmsReportsPage /></ProtectedRoute>} />
          <Route path="/expense-management/finance/itc-register" element={<ProtectedRoute allowedRoles={["Finance", "Finance_Executive", "Admin", "Super_Admin"]}><XmsItcRegisterPage /></ProtectedRoute>} />

          <Route path="/expense-management/activity/notifications" element={<ProtectedRoute allowedRoles={["General", "Manager", "Reporting_Manager", "Finance", "Finance_Executive", "AP_Executive", "Admin", "Super_Admin"]}><XmsNotificationsPage /></ProtectedRoute>} />
          <Route path="/expense-management/activity/audit-logs" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}><XmsAuditLogsPage /></ProtectedRoute>} />

          <Route path="/expense-management/settings" element={<ProtectedRoute allowedRoles={["Admin", "Super_Admin"]}><XmsSettingsPage /></ProtectedRoute>} />
        </Route>
      </Routes>
      </Suspense>
      <SaveLastPath />
    </>
  );
};

// add this just above the App function at the bottom of the file
const AppJobProgress = () => {
  const { activeJobId, clearJob } = useJobProgress();

  if (!activeJobId) return null;

  return (
    <LeaveBalanceJobProgress
      jobId={activeJobId}
      onClose={clearJob}
    />
  );
};

// 🚀 App Entry Point
function App() {
  return (
    <>
      <ToastContainer position="top-right" autoClose={3000} style={{ zIndex: 999999 }} />
      <Router basename={window.__APP_CONFIG__.basePath}>
        <></>
        <AuthProvider>
          <NotificationProvider>
            <JobProgressProvider>
              <div className="min-h-screen bg-gray-50">
                <AppRoutes />
              </div>
            </JobProgressProvider>
          </NotificationProvider>
        </AuthProvider>
      </Router>
    </>
  );
}

export default App;


