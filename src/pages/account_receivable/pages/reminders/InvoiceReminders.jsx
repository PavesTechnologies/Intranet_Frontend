import { Link, useNavigate, useParams } from "react-router-dom";
import { ExternalLink } from "lucide-react";

import BackIconButton from "../../components/common/BackIconButton";
import { ConsoleHeader } from "../../components/receivables/ConsoleUI";
import { ReminderTabs, InvoiceReminderPanel, REMINDER_PATHS } from "../../components/reminders/ReminderUI";

/** /account-receivable/payment-reminders/invoices/:invoiceId — invoice-wise reminder history. */
export default function InvoiceReminders() {
  const { invoiceId } = useParams();
  const navigate = useNavigate();
  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Accounts Receivable"
        tagline="Payment reminders"
        title="Invoice Reminders"
        subtitle="Reminder position, sent and scheduled reminders, escalations and audit history of one invoice."
        actions={
          <>
            <BackIconButton label="Back" onClick={() => navigate(-1)} />
            <Link to={REMINDER_PATHS.invoiceDetail(invoiceId)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline">
              <ExternalLink className="h-4 w-4" /> Open invoice
            </Link>
          </>
        }
      />
      <ReminderTabs />
      <InvoiceReminderPanel invoiceId={invoiceId} />
    </div>
  );
}
