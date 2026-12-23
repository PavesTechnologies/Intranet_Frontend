import { useNavigate } from "react-router-dom";
import { Receipt, FileText, HandCoins, History } from "lucide-react";
import FinanceSectionCard from "./FinanceSectionCard";
import DataTable from "../../../components/patterns/DataTable";
import { formatInrFull, formatShortDate } from "../utils/financeFormatters";

const MODULES = {
  ap: { label: "Accounts Payable", Icon: FileText },
  ar: { label: "Accounts Receivable", Icon: HandCoins },
  xms: { label: "Expense Management", Icon: Receipt },
};

const STATUS = {
  completed: { label: "Completed", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500" },
  pending: { label: "Pending", cls: "bg-amber-50 text-amber-700 ring-amber-200", dot: "bg-amber-500" },
  "in-progress": { label: "In Progress", cls: "bg-[#0A0082]/[0.06] text-[#0A0082] ring-[#0A0082]/20", dot: "bg-[#0A0082]" },
  rejected: { label: "Rejected", cls: "bg-red-50 text-red-700 ring-red-200", dot: "bg-red-500" },
};

/**
 * Rendered with the app's canonical DataTable (components/patterns/DataTable) so it
 * shares the global table look. `moduleLinks` maps module id → route, set only for
 * modules the user can open; rows for other modules are not clickable.
 */
export default function RecentFinancialActivity({ items, moduleLinks = {}, className = "" }) {
  const navigate = useNavigate();
  const hasLinks = items.some((row) => moduleLinks[row.module]);

  const columns = [
    {
      key: "activity",
      header: "Activity",
      className: "font-medium",
      render: (row) => {
        const to = moduleLinks[row.module];
        return to ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate(to);
            }}
            className="text-left hover:text-[#0A0082] focus:outline-none focus-visible:underline"
          >
            {row.activity}
          </button>
        ) : (
          row.activity
        );
      },
    },
    {
      key: "module",
      header: "Module",
      className: "whitespace-nowrap text-center",
      render: (row) => {
        const mod = MODULES[row.module];
        const ModIcon = mod?.Icon;
        return (
          <span className="inline-flex items-center gap-2">
            {ModIcon && (
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#0A0082]/[0.06] text-[#0A0082]" aria-hidden="true">
                <ModIcon className="h-3.5 w-3.5" />
              </span>
            )}
            {mod?.label || row.module}
          </span>
        );
      },
    },
    {
      key: "amount",
      header: "Amount",
      className: "whitespace-nowrap text-center font-semibold tabular-nums text-gray-900",
      render: (row) => formatInrFull(row.amount),
    },
    {
      key: "status",
      header: "Status",
      className: "text-center",
      render: (row) => {
        const status = STATUS[row.status] || STATUS.pending;
        return (
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${status.cls}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} aria-hidden="true" />
            {status.label}
          </span>
        );
      },
    },
    {
      key: "date",
      header: "Date",
      className: "whitespace-nowrap text-center",
      render: (row) => formatShortDate(row.date),
    },
  ];

  return (
    <FinanceSectionCard
      title="Recent Financial Activity"
      subtitle="Latest events across finance modules"
      icon={History}
      className={className}
    >
      <DataTable
        columns={columns}
        rows={items}
        getRowKey={(row) => row.id}
        onRowClick={
          hasLinks
            ? (row) => {
                const to = moduleLinks[row.module];
                if (to) navigate(to);
              }
            : undefined
        }
        emptyTitle="No recent activity"
      />
    </FinanceSectionCard>
  );
}
