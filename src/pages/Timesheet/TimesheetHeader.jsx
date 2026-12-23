import React from "react";
import { useLocation } from "react-router-dom";
import Breadcrumb from "../../components/Breadcrumb/Breadcrumb";

// Same header as the Expense Management pages: a breadcrumb, then a navy title with
// a one-line subtitle beside it. Moving between Timesheet pages is done from the
// sidebar's Timesheets submenu, so the header only carries the page's own actions.
const PAGES = {
  "/timesheets": {
    title: "My timesheets",
    subtitle: "Log your hours by week and send them for approval.",
  },
  "/timesheet/dashboard": {
    title: "Dashboard",
    subtitle: "Your hours, projects and trends at a glance.",
  },
  "/timesheets/history": {
    title: "History",
    subtitle: "Every week you've logged, with its status and reviewer.",
  },
  "/timesheets/managerdashboard": {
    title: "Team dashboard",
    subtitle: "Your team's hours, billable share and missing timesheets.",
  },
  "/managerapproval": {
    title: "Approvals",
    subtitle: "Review and approve your team's timesheets.",
  },
};

// `rightSlot` renders on the right (e.g. the approvals page's view switch and month scope).
const TimesheetHeader = ({ rightSlot = null }) => {
  const { pathname } = useLocation();
  const page = PAGES[pathname] || PAGES["/timesheets"];

  return (
    <div className="space-y-1.5">
      <Breadcrumb items={[{ label: "Timesheets", to: "/timesheets" }, { label: page.title }]} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h1 className="text-lg font-semibold text-[#0a174e]">{page.title}</h1>
          <p className="truncate text-sm text-slate-500">{page.subtitle}</p>
        </div>
        {rightSlot && <div className="flex flex-wrap items-center gap-2">{rightSlot}</div>}
      </div>
    </div>
  );
};

export default TimesheetHeader;
