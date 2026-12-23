import { ListTodo } from "lucide-react";
import SegmentedControl from "../../../../components/ui/SegmentedControl";
import FinanceSectionCard from "../components/SectionCard";
import DataTable from "../components/DataTable";
import { formatUsdCompact } from "../utils/currency";
import { QUEUE_COLUMNS, searchFields } from "./shared";

export const QUEUE_TABS = [
  { key: "approvals", label: "Pending approvals", empty: "Nothing is waiting for approval.", sort: { key: "ageDays", dir: "desc" } },
  { key: "overdue", label: "Overdue invoices", empty: "No overdue invoices.", sort: { key: "ageDays", dir: "desc" } },
  { key: "upcoming", label: "Upcoming payments", empty: "No vendor payments due in the next 30 days.", sort: { key: "dueDate", dir: "asc" } },
  { key: "reimbursements", label: "Pending reimbursements", empty: "No approved claims are waiting for payment.", sort: { key: "ageDays", dir: "desc" } },
];

/** Tabbed work queues, all live as of today. */
export default function PendingActions({ queues, tab, onTabChange, onOpen }) {
  const active = QUEUE_TABS.find((t) => t.key === tab) ?? QUEUE_TABS[0];
  const rows = queues[active.key];
  const total = rows.reduce((s, r) => s + r.amount, 0);

  const subtitle = (
    <>
      Live queue as of today · <span className="font-semibold text-slate-700">{rows.length}</span> items totalling{" "}
      <span className="font-semibold text-slate-700">{formatUsdCompact(total)}</span>
    </>
  );

  return (
    <FinanceSectionCard title={active.label} subtitle={subtitle} icon={ListTodo}>
      <DataTable
        toolbar={
          <SegmentedControl
            label="Work queue"
            value={active.key}
            onChange={onTabChange}
            options={QUEUE_TABS.map((t) => ({ key: t.key, label: `${t.label} · ${queues[t.key].length}` }))}
          />
        }
        key={active.key}
        caption={active.label}
        columns={QUEUE_COLUMNS[active.key]}
        rows={rows}
        initialSort={active.sort}
        search={{ placeholder: "Search reference, party…", fields: searchFields }}
        onRowClick={onOpen}
        emptyMessage={active.empty}
      />
    </FinanceSectionCard>
  );
}
