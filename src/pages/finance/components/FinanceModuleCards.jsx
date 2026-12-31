import { useNavigate } from "react-router-dom";
import { Receipt, ArrowRight, Layers } from "lucide-react";
import ApModuleIcon from "../../../components/icons/ApModuleIcon";
import ArModuleIcon from "../../../components/icons/ArModuleIcon";
import FinanceSectionCard from "./FinanceSectionCard";

const TONE_CLASSES = {
  navy: "bg-[#0A0082]/[0.07] text-[#0A0082] ring-[#0A0082]/10",
  magenta: "bg-[#B83280]/[0.08] text-[#B83280] ring-[#B83280]/10",
};

const MODULE_META = {
  ar: {
    name: "Accounts Receivable",
    desc: "Customer invoices, collections, outstanding balances and customer TDS credits.",
    Icon: ArModuleIcon,
    tone: "navy",
  },
  ap: {
    name: "Accounts Payable",
    desc: "Vendor invoices, procurement, invoice approvals, payments, GST and TDS operations.",
    Icon: ApModuleIcon,
    tone: "magenta",
  },
  xms: {
    name: "Expense Management",
    desc: "Employee claims, reimbursements, policy checks and department spending.",
    Icon: Receipt,
    tone: "navy",
  },
};

const ORDER = ["ar", "ap", "xms"];

/**
 * Primary entry points into each finance application. All three are shown to
 * every user in the current phase; each card is fully clickable and navigates
 * to the existing module dashboard, whose own route guard still enforces access.
 */
export default function FinanceModuleCards({ modules, metrics = {}, className = "" }) {
  const navigate = useNavigate();

  return (
    <FinanceSectionCard
      title="Finance Modules"
      subtitle="Select a module to open its dashboard"
      icon={Layers}
      className={className}
    >
      <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3 sm:[&>*]:min-w-0">
        {ORDER.map((id) => {
          const { name, desc, Icon, tone } = MODULE_META[id];
          const go = () => navigate(modules[id].to);
          return (
            <div
              key={id}
              role="link"
              tabIndex={0}
              aria-label={`Open ${name}`}
              onClick={go}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  go();
                }
              }}
              title={desc}
              className="group flex min-w-0 cursor-pointer items-center gap-2.5 overflow-hidden rounded-xl border border-slate-200 bg-white px-3 py-4 font-semibold shadow-sm transition hover:border-[#0A0082]/30 hover:bg-slate-50/60 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40 motion-reduce:transition-none"
            >
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ${TONE_CLASSES[tone]}`}>
                <Icon className="h-6 w-6" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[13px] font-semibold leading-tight text-slate-900">{name}</h3>
                {metrics[id] && <p className={`mt-1 whitespace-nowrap text-xs font-semibold ${tone === "magenta" ? "text-[#B83280]" : "text-[#0A0082]"}`}>{metrics[id]}</p>}
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-[#0A0082]" aria-hidden="true" />
            </div>
          );
        })}
      </div>
    </FinanceSectionCard>
  );
}
