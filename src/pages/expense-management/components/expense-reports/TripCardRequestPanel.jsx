import React, { useId, useState } from "react";
import { Check, ChevronDown, Clock, CreditCard, X } from "lucide-react";
import { formatCardDate, formatCardMoney, todayIso } from "@/pages/expense-management/api/corporateCardApi";

const day = (dateTime) => (dateTime ? formatCardDate(String(dateTime).slice(0, 10)) : "");

/**
 * Where a trip's company card stands, read from the request status (or the read-only card history): null when no card
 * was asked for or given. Shared by the full panel and the short summary beside the money.
 */
export function describeCardStatus(status) {
  const p = status?.progress;
  if (!p) return null;
  const assigned = !!p.cardLabel;
  const returned = assigned && !!p.returnedOn;
  const rejected = !assigned && status.stage === "MANAGER_REJECTED";
  // Approved by the manager, then declined by Finance (e.g. no card free); the employee may ask again.
  const declined = !assigned && status.stage === "FINANCE_DECLINED";
  // A manager approval is implied once Finance has the request, declined it or has assigned the card.
  const managerApproved = assigned || declined || status.stage === "PENDING_FINANCE";
  // Held past the day it was due back to Finance.
  const overdue = assigned && !returned && !!p.expectedReturnDate && String(p.expectedReturnDate) < todayIso();
  const badge = returned
    ? { text: "Returned", cls: "bg-gray-100 text-gray-600 ring-gray-500/20" }
    : overdue
      ? {
          text: "Return overdue",
          cls: "bg-rose-50 text-rose-700 ring-rose-600/20",
        }
      : assigned
        ? {
            text: "Assigned",
            cls: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
          }
        : declined
          ? {
              text: "Declined by Finance",
              cls: "bg-rose-50 text-rose-700 ring-rose-600/20",
            }
        : rejected
          ? {
              text: "Rejected",
              cls: "bg-rose-50 text-rose-700 ring-rose-600/20",
            }
          : managerApproved
            ? {
                text: "Approved · with Finance",
                cls: "bg-indigo-50 text-indigo-700 ring-indigo-600/20",
              }
            : {
                text: "Pending manager approval",
                cls: "bg-amber-50 text-amber-700 ring-amber-600/20",
              };
  return {
    p,
    currency: p.currencyCode || "INR",
    assigned,
    returned,
    rejected,
    declined,
    managerApproved,
    overdue,
    badge,
  };
}

/**
 * The company-card request on a trip, step by step: requested (and how much), the manager's decision, the card
 * Finance assigned with its approved spending limit and dates, and its return. Renders nothing when no card was asked
 * for or given. {@code viewer} "owner" words it for the employee; anything else (manager, Finance) in the third person.
 */
export default function TripCardRequestPanel({ status, viewer = "owner", defaultOpen = false }) {
  // Collapsed to one line by default; the header opens the full details and steps.
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  const d = describeCardStatus(status);
  if (!d) return null;

  const { p, currency, assigned, returned, rejected, declined, managerApproved, overdue, badge } = d;
  const own = viewer === "owner";
  const asked = p.firstRequestedAt != null;
  const limitDiffers =
    p.spendLimit != null && p.amountRequested != null && Number(p.spendLimit) !== Number(p.amountRequested);

  const steps = [];
  if (asked) {
    steps.push({
      state: "done",
      title: "Card requested",
      lines: [
        [
          day(p.firstRequestedAt),
          p.amountRequested != null && `${formatCardMoney(p.amountRequested, currency)} requested on card`,
        ]
          .filter(Boolean)
          .join(" · "),
        p.requestNote && `“${p.requestNote}”`,
      ],
    });
    steps.push(
      rejected
        ? {
            state: "rejected",
            title: "Rejected by manager",
            lines: [
              [p.managerName, day(p.managerDecidedAt)].filter(Boolean).join(" · "),
              status.stageNote && `Reason: ${status.stageNote}`,
            ],
          }
        : managerApproved
          ? {
              state: "done",
              title: "Approved by manager",
              lines: [
                [p.managerName, day(p.managerDecidedAt)].filter(Boolean).join(" · ") || "Approved",
                !declined && status.stageNote && `“${status.stageNote}”`,
              ],
            }
          : {
              state: "current",
              title: "Awaiting manager approval",
              lines: [
                own
                  ? "Your reporting manager approves the request first."
                  : "The reporting manager approves the request first.",
              ],
            },
    );
  }
  if (declined) {
    steps.push({
      state: "rejected",
      title: "Declined by Finance",
      lines: [
        status.stageNote && `Reason: ${status.stageNote}`,
        own ? "You can ask again; it goes back to your manager." : "The employee can ask again.",
      ],
    });
  } else if (!rejected) {
    steps.push(
      assigned
        ? {
            state: "done",
            title: "Card assigned by Finance",
            lines: [p.cardLabel, [p.assignedByName, day(p.assignedAt)].filter(Boolean).join(" · ")],
          }
        : {
            state: managerApproved ? "current" : "upcoming",
            title: "Card assignment",
            lines: [
              managerApproved
                ? `Finance is choosing a card to assign to ${own ? "you" : "the employee"}.`
                : "Finance assigns a card after approval.",
            ],
          },
    );
  }
  if (returned) {
    steps.push({
      state: "done",
      title: "Card returned to Finance",
      lines: [
        [formatCardDate(p.returnedOn), p.returnRecordedBy && `Recorded by ${p.returnRecordedBy}`]
          .filter(Boolean)
          .join(" · "),
        p.returnNote && `“${p.returnNote}”`,
      ],
    });
  } else if (assigned) {
    steps.push({
      state: overdue ? "rejected" : "upcoming",
      title: overdue ? "Return overdue" : "Return to Finance",
      lines: [p.expectedReturnDate ? `Due ${formatCardDate(p.expectedReturnDate)}` : "No return date set"],
    });
  }

  // One line for the collapsed header: the card (or where the request is) and the return date.
  const summary = [
    assigned ? p.cardLabel : steps[steps.length - 1]?.title,
    returned
      ? `Returned ${formatCardDate(p.returnedOn)}`
      : assigned && p.expectedReturnDate && `Return card by ${formatCardDate(p.expectedReturnDate)}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="rounded-xl border border-gray-200 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={bodyId}
        className="flex w-full items-center justify-between gap-3 rounded-xl p-4 text-left hover:bg-gray-50/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40"
      >
        <span className="min-w-0">
          <span className="flex items-center gap-2 text-sm font-bold text-[#0a174e]">
            <CreditCard size={16} className="shrink-0 text-[#0A0082]" /> Corporate card request
          </span>
          {!open && summary && <span className="mt-0.5 block truncate pl-6 text-[11px] text-gray-500">{summary}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badge.cls}`}>
            {badge.text}
          </span>
          <ChevronDown size={16} className={`text-gray-400 transition-transform ${open ? "rotate-180" : ""}`} />
        </span>
      </button>

      {open && (
        <div id={bodyId} className="px-4 pb-4">
          {assigned && (
            <dl className="mb-4 grid grid-cols-1 gap-x-6 gap-y-3 rounded-lg border border-emerald-100 bg-emerald-50/40 p-3 sm:grid-cols-2">
              <Fact label="Card" wide>
                <span className="font-semibold">{p.cardLabel}</span>
              </Fact>
              <Fact label="Approved spending limit">
                <span className="font-semibold">
                  {p.spendLimit != null ? formatCardMoney(p.spendLimit, currency) : "No limit set"}
                </span>
                {limitDiffers && (
                  <span className="block text-[11px] text-gray-500">
                    {own ? "You" : "Employee"} asked for {formatCardMoney(p.amountRequested, currency)}
                  </span>
                )}
              </Fact>
              <Fact label="Amount requested">
                {p.amountRequested != null ? formatCardMoney(p.amountRequested, currency) : "—"}
              </Fact>
              <Fact label="Usable from">{formatCardDate(p.assignedFrom)}</Fact>
              <Fact label={returned ? "Returned on" : "Return to Finance by"}>
                {returned ? formatCardDate(p.returnedOn) : formatCardDate(p.expectedReturnDate)}
                {overdue && (
                  <span className="block text-[11px] font-semibold text-rose-700">Overdue: not returned yet</span>
                )}
              </Fact>
              {p.managerName && (
                <Fact label="Approved by manager">
                  {[p.managerName, day(p.managerDecidedAt)].filter(Boolean).join(" · ")}
                </Fact>
              )}
              {p.assignedByName && (
                <Fact label="Assigned by">{[p.assignedByName, day(p.assignedAt)].filter(Boolean).join(" · ")}</Fact>
              )}
              {returned && p.returnRecordedBy && <Fact label="Return recorded by">{p.returnRecordedBy}</Fact>}
              {own && !returned && (
                <p className="text-[11px] text-gray-500 sm:col-span-2">
                  Add card spend under{" "}
                  <span className="font-medium text-gray-700">How did you pay? → Company card</span> on this trip&apos;s
                  expenses. Spend above the limit is flagged for review.
                </p>
              )}
            </dl>
          )}

          <ol className="space-y-3">
            {steps.map((s, i) => (
              <li key={s.title} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <StepIcon state={s.state} />
                  {i < steps.length - 1 && <span className="mt-1 w-px flex-1 bg-gray-200" />}
                </div>
                <div className="min-w-0 pb-1">
                  <p
                    className={`text-xs font-semibold ${s.state === "upcoming" ? "text-gray-400" : s.state === "rejected" ? "text-rose-700" : "text-[#0a174e]"}`}
                  >
                    {s.title}
                  </p>
                  {s.lines.filter(Boolean).map((line) => (
                    <p key={line} className="text-[11px] text-gray-500 break-words">
                      {line}
                    </p>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

function StepIcon({ state }) {
  const base = "flex h-6 w-6 shrink-0 items-center justify-center rounded-full";
  if (state === "done")
    return (
      <span className={`${base} bg-emerald-500 text-white`}>
        <Check size={13} />
      </span>
    );
  if (state === "rejected")
    return (
      <span className={`${base} bg-rose-500 text-white`}>
        <X size={13} />
      </span>
    );
  if (state === "current")
    return (
      <span className={`${base} bg-amber-100 text-amber-700 ring-2 ring-amber-300`}>
        <Clock size={13} />
      </span>
    );
  return <span className={`${base} border-2 border-gray-200 bg-white`} />;
}

function Fact({ label, wide, children }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <dt className="text-[11px] text-gray-500">{label}</dt>
      <dd className="mt-0.5 text-xs text-gray-800">{children}</dd>
    </div>
  );
}
