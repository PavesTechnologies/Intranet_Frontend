import React, { useState } from "react";
import { AlertCircle } from "lucide-react";

import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import SearchInput from "@/components/filter/Searchbar";
import FormSelect from "@/components/forms/FormSelect";

import CashAdvanceApprovalsList from "@/pages/expense-management/approval-engine/components/CashAdvanceApprovalsList";
import PageViewToggle, { PAGE_VIEWS, usePageView } from "@/pages/expense-management/components/page-guide/PageViewToggle";
import CashAdvanceApprovalsGuide from "@/pages/expense-management/pages/cash-advance/CashAdvanceApprovalsGuide";

export default function CashAdvanceApprovalsPage() {
  const [activeTab, setActiveTab] = useState("pending");
  const [reloadKey] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  // "How it works" (the default) or the requests (?view=data).
  const [view, setView] = usePageView();
  const showGuide = view === PAGE_VIEWS.GUIDE;

  const breadcrumbs = [
    {
      label: "Expense Management",
      to: "/expense-management/dashboard",
    },
    {
      label: "Cash Advance",
      to: "/expense-management/cash-advance/my",
    },
    {
      label: "My Approvals",
    },
  ];

  const statusFilterOptions = [
    {
      label: "Pending",
      value: "pending",
    },
    {
      label: "Approved",
      value: "approved",
    },
    {
      label: "Rejected",
      value: "rejected",
    },
  ];

  return (
    <div className="space-y-3">
      <Breadcrumb items={breadcrumbs} />

      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-[#0a174e]">
            Cash Advance Approvals
          </h1>

          <p className="mt-0.5 text-xs text-gray-500">
            Review and manage cash advance approval requests from
            your team.
          </p>
        </div>
        <PageViewToggle view={view} onChange={setView} dataLabel="Requests" />
      </div>

      {showGuide ? (
        <CashAdvanceApprovalsGuide onReview={() => setView(PAGE_VIEWS.DATA)} />
      ) : (
      <>

      <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <label className="mb-1 block text-xs font-medium text-gray-700">
              Search
            </label>

            <SearchInput
              value={searchTerm}
              onSearch={(value) => setSearchTerm(value || "")}
              placeholder="Search by advance title, employee ID, or purpose..."
              className="!px-3 !py-1.5 !text-xs"
            />
          </div>

          <FormSelect
            label="Status"
            name="activeTab"
            value={activeTab}
            onChange={(e) => setActiveTab(e.target.value)}
            options={statusFilterOptions}
            className="[&>label]:mb-1 [&>label]:text-xs"
            buttonClassName="!px-3 !py-1.5 !text-xs"
          />
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-blue-100 bg-blue-50/60 p-3 text-xs text-blue-800">
        <AlertCircle size={15} className="mt-0.5 shrink-0" />

        <div>
          <p className="font-semibold">Approval checks</p>

          <p className="mt-0.5">
            Approvers should review the requested amount together
            with the employee&apos;s current outstanding advance
            balance. Delegation or escalation for an unavailable
            manager must remain backend-authoritative.
          </p>
        </div>
      </div>

      <CashAdvanceApprovalsList
        key={`cash-approvals-${activeTab}-${reloadKey}`}
        activeTab={activeTab}
        searchTerm={searchTerm}
      />
      </>
      )}
    </div>
  );
}