import React, { useEffect, useMemo, useRef, useState } from "react";

import ConfirmationModal from "@/components/confirmation_modal/ConfirmationModal";
import { AlertCircle, CheckCircle2, Info, Loader2 } from "lucide-react";

import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import Button from "@/components/Button/Button";
import FormInput from "@/components/forms/FormInput";
import FormSelect from "@/components/forms/FormSelect";
import FormTextArea from "@/components/forms/FormTextArea";
import LoadingSpinner from "@/components/LoadingSpinner";
import { showStatusToast } from "@/components/toastfy/toast";
import AdvanceTypeSelector, { ADVANCE_TYPE, addsBalance } from "@/pages/expense-management/pages/cash-advance/components/request/AdvanceTypeSelector";
import { CARRY_FORWARD_CLAIM_STATUSES, claimedCarryForward } from "@/pages/expense-management/pages/cash-advance/carryForwardRequest";
import EmployeeProfileCard from "@/pages/expense-management/pages/cash-advance/components/request/EmployeeProfileCard";
import OutstandingBalanceSummary from "@/pages/expense-management/pages/cash-advance/components/request/OutstandingBalanceSummary";
import SupportingDocumentsUpload from "@/pages/expense-management/pages/cash-advance/components/request/SupportingDocumentsUpload";
import AdvanceCalculationPreview from "@/pages/expense-management/pages/cash-advance/components/request/AdvanceCalculationPreview";
import { useLocation, useNavigate } from "react-router-dom";
import PageViewToggle, { PAGE_VIEWS, usePageView } from "@/pages/expense-management/components/page-guide/PageViewToggle";
import RequestAdvanceGuide from "@/pages/expense-management/pages/cash-advance/RequestAdvanceGuide";

import { cashAdvanceApi } from "@/pages/expense-management/api/cashAdvanceApi";
import { isOverdueAdvance } from "@/pages/expense-management/utils/advanceAlerts";
import { myAdvancesLink } from "@/pages/expense-management/pages/cash-advance/advanceMovement";
import { corporateCardApi, errorMessage as cardErrorMessage } from "@/pages/expense-management/api/corporateCardApi";
import { lookupService } from "@/pages/expense-management/api/expenseReportsApi";

/* Required label */
const RequiredLabel = ({ children }) => (
  <span>
    {children} <span className="text-red-500">*</span>
  </span>
);

/* Optional label */
const OptionalLabel = ({ children }) => (
  <span>
    {children}{" "}
    <span className="text-xs font-normal text-gray-400">
      (Optional)
    </span>
  </span>
);

const formatMoney = (amount, currencyCode = "INR") => {
  const num = Number(amount) || 0;

  return `${currencyCode} ${num.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const getDateValue = (value) => {
  if (!value) return "";

  if (Array.isArray(value)) {
    const [year, month, day] = value;

    if (year && month && day) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(
        2,
        "0"
      )}`;
    }
  }

  if (typeof value === "object" && value !== null) {
    const year = value.year;
    const month = value.monthValue || value.month;
    const day = value.dayOfMonth || value.day;

    if (year && month && day) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(
        2,
        "0"
      )}`;
    }
  }

  return String(value).slice(0, 10);
};

const isValidDate = (value) => {
  if (!value) return false;

  const date = new Date(`${value}T00:00:00`);

  return !Number.isNaN(date.getTime());
};

// Settlement must fall within this many days after the needed-by date.
const SETTLEMENT_WINDOW_DAYS = 30;

/**
 * Any amount above zero with at most 2 decimals (paise), e.g. 1,234 or 1,234.50. Same rule as the server.
 */
export const isValidAdvanceAmount = (value) => {
  const text = String(value ?? "").trim();
  return /^\d+(\.\d{1,2})?$/.test(text) && Number(text) > 0;
};
export const ADVANCE_AMOUNT_ERROR = "Enter an amount above zero, with at most 2 decimals.";

/**
 * Cash Advance + Carry Forward: the employee enters the TOTAL they need for the trip, and the carried-forward balance is
 * taken off it here. Only the rest is new cash (what is sent to the server and paid out). Rounded to paise.
 *   total 3,000, carry forward 1,200  ->  new cash 1,800
 */
export const newCashFromTotal = (total, carryForward) =>
  Math.round(((Number(total) || 0) - (Number(carryForward) || 0)) * 100) / 100;

/** The message when the carried-forward balance already covers the total, so no new cash is needed. Null otherwise. */
export const carryCoversTotalError = (total, carryForward, currency = "INR") => {
  if (!(Number(carryForward) > 0) || !isValidAdvanceAmount(total)) return null;
  return newCashFromTotal(total, carryForward) > 0
    ? null
    : `Your carried-forward ${formatMoney(carryForward, currency)} already covers this. No new advance is needed; use it for your trip expenses, or enter a total above ${formatMoney(carryForward, currency)}.`;
};

/** Today on the employee's calendar, as yyyy-mm-dd. Dates on or before this are refused. */
const todayIso = () => toIsoDate(new Date());

const toIsoDate = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

/** Earliest and latest settlement dates allowed for a needed-by date (YYYY-MM-DD), or null when unset. */
/**
 * The expected trip dates are optional, so the report can be prefilled. When both are given, the end cannot be before the
 * start. Returns the message to show, or null. These dates are separate from the needed-by and settlement dates.
 */
export const expectedTripDateError = (start, end) => {
  if (!start || !end || !isValidDate(start) || !isValidDate(end)) return null;
  return new Date(`${end}T00:00:00`) < new Date(`${start}T00:00:00`)
    ? "Expected event end date cannot be before the expected event start date."
    : null;
};

// The same rules the server applies when a cash advance is created, drafts included. Checked here so a draft or a
// document upload is refused with a clear message before the request is sent, not with a bare "422" error.
export const draftProblem = (form, today = todayIso()) => {
  if (!form.neededByDate) return "Needed by date is required and must be in the future.";
  if (form.neededByDate <= today) return "Needed by date must be a future date.";
  if (!form.settlementDueDate) return "Settlement expected date is required.";
  if (form.settlementDueDate <= today) return "Settlement due date must be a future date.";
  if (form.settlementDueDate < form.neededByDate) return "Settlement expected date cannot be before the needed by date.";
  const afterTrip = settlementAfterTripError(form.settlementDueDate, form.expectedTripEndDate);
  if (afterTrip) return afterTrip;
  if (!isValidAdvanceAmount(form.amount)) return ADVANCE_AMOUNT_ERROR;
  return "";
};

/**
 * The advance is settled with the trip's bills, so the settlement date must fall after the trip ends. Returns the message
 * to show, or null (also when either date is not given yet).
 */
export const settlementAfterTripError = (settlementDueDate, tripEndDate) => {
  if (!settlementDueDate || !tripEndDate || !isValidDate(settlementDueDate) || !isValidDate(tripEndDate)) return null;
  return settlementDueDate <= tripEndDate
    ? `Settlement Expected Date must be after the trip ends (${tripEndDate.split("-").reverse().join("-")}).`
    : null;
};

/**
 * Earliest and latest settlement dates: from the needed-by date, or the day after the trip ends if that is later, up to
 * SETTLEMENT_WINDOW_DAYS after the later of the two.
 */
export const getSettlementDateRange = (neededByDate, tripEndDate) => {
  if (!neededByDate || !isValidDate(neededByDate)) return null;
  const needed = new Date(`${neededByDate}T00:00:00`);
  const tripEnd = tripEndDate && isValidDate(tripEndDate) ? new Date(`${tripEndDate}T00:00:00`) : null;
  const start = new Date(needed);
  if (tripEnd) {
    const dayAfter = new Date(tripEnd);
    dayAfter.setDate(dayAfter.getDate() + 1);
    if (dayAfter > start) start.setTime(dayAfter.getTime());
  }
  const end = new Date(tripEnd && tripEnd > needed ? tripEnd : needed);
  end.setDate(end.getDate() + SETTLEMENT_WINDOW_DAYS);
  return { min: toIsoDate(start), max: toIsoDate(end) };
};

const getOutstandingBalance = (advance) => {
  if (!advance) return 0;

  const value =
    advance.outstandingBalance ??
    advance.outstanding_balance ??
    advance.balance;

  return Math.max(0, Number(value) || 0);
};

const getActiveAdvances = (list) => {
  return list.filter((advance) => {
    const status = String(advance.status || "").toUpperCase();
    const balance = getOutstandingBalance(advance);

    if (balance <= 0) return false;

    // Only advances that were paid out can still be owed. Drafts and requests still awaiting approval are not owed money,
    // and the server does not count them either.
    return [
      "DISBURSED",
      "IN_PROGRESS",
      "EXPENSE_SUBMITTED",
      "EXPENSE_VERIFIED",
      "SETTLEMENT_PENDING",
      "PARTIALLY_SETTLED",
      "PARTIALLY_ADJUSTED",
      "ADJUSTED",
      "AWAITING_REIMBURSEMENT",
      "OVERDUE",
    ].includes(status);
  });
};

export default function RequestAdvancePage() {
  // In-app navigation after save, so only this page changes (a full reload restarts the whole app).
  const navigate = useNavigate();
  // "Request again" from a rejected or deferred advance passes the earlier details here. Dates are never copied: they must be new.
  const location = useLocation();
  const prefill = location.state?.prefill ?? {};
  // Opened from Corporate Cards ("Request card for a trip"): start on the Corporate Card type and go back there after.
  const startAsCard = location.state?.requestType === ADVANCE_TYPE.CORPORATE_CARD;
  const backTo = location.state?.returnTo || "/expense-management/cash-advance/my";
  // "How it works" (the default) or the form. Arriving with details to fill in (e.g. "request again") opens the form.
  const [view, setView] = usePageView();
  const showGuide = view === PAGE_VIEWS.GUIDE && Object.keys(prefill).length === 0 && !startAsCard;
  // The draft created by a submit attempt. A retry updates this draft instead of creating a second one.
  const draftIdRef = useRef(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  // True once the draft must survive leaving the page: the employee pressed Save Draft, or the request was submitted.
  // Otherwise a draft that this page created by itself (to hold an uploaded document, or by a submit attempt that
  // failed) is removed when the employee cancels or leaves, so no request appears that they never chose to save.
  const keepDraftRef = useRef(false);
  // What the form started with, to tell whether Cancel would throw anything away.
  const initialFormRef = useRef(null);
  const [formData, setFormData] = useState({
    title: prefill.title ?? "",
    costCenterId: prefill.costCenterId ?? "",
    amount: prefill.amount ?? "",
    currencyId: prefill.currencyId ?? "",
    purpose: prefill.purpose ?? "",
    neededByDate: "",
    expectedTripStartDate: "",
    expectedTripEndDate: "",
    settlementDueDate: "",
    notes: prefill.notes ?? "",
  });

  if (initialFormRef.current === null) initialFormRef.current = formData;


  const [errors, setErrors] = useState({});
  // Request type and the justification for a separate advance. The total and the cash are calculated by the server.
  const [requestType, setRequestType] = useState(startAsCard ? ADVANCE_TYPE.CORPORATE_CARD : ADVANCE_TYPE.COMPLETE_NEW);
  const [employeeJustification, setEmployeeJustification] = useState("");
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [preview, setPreview] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  // The saved draft this form edits. Set by the first save or the first document; cleared after a submit.
  const [draftId, setDraftId] = useState(null);

  // Read-only identity from the employee record. Missing details are simply not shown.
  useEffect(() => {
    let cancelled = false;
    // Wrapped so a profile that cannot be loaded leaves the form usable.
    Promise.resolve()
      .then(() => cashAdvanceApi.myProfile())
      .then((data) => {
        if (!cancelled) setProfile(data ?? null);
      })
      .catch(() => {
        if (!cancelled) setProfile(null);
      })
      .finally(() => {
        if (!cancelled) setProfileLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // A preview describes the values it was made from, so it is dropped when they change.
  useEffect(() => {
    setPreview(null);
  }, [requestType, formData.amount, formData.currencyId]);

  const [submitting, setSubmitting] = useState(false);
  // A "Corporate Card" request is ONE company card request, not a cash advance: it goes to the reporting manager, then
  // Finance assigns a card for the trip dates with the amount entered as its spending limit. No cash advance, budget,
  // payout or settlement is created for it.
  const isCardRequest = requestType === ADVANCE_TYPE.CORPORATE_CARD;
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);

  const [advances, setAdvances] = useState([]);
  const [balanceLoading, setBalanceLoading] = useState(true);

  /* Cost Centers */
  const [costCenters, setCostCenters] = useState([]);
  const [loadingCostCenters, setLoadingCostCenters] =
    useState(true);

  /* Currencies */
  const [currencies, setCurrencies] = useState([]);
  const [loadingCurrencies, setLoadingCurrencies] =
    useState(true);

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
      label: "Request Advance",
    },
  ];

  /*
   * Load outstanding cash advances
   */
  useEffect(() => {
    const loadOutstandingAdvances = async () => {
      setBalanceLoading(true);

      try {
        const response =
          await cashAdvanceApi.getMyAdvances();

        const rawData =
          response?.data?.data ?? response?.data ?? [];

        const list = Array.isArray(rawData)
          ? rawData
          : rawData.content ||
            rawData.items ||
            rawData.advances ||
            [];

        setAdvances(list);
      } catch (error) {
        console.error(
          "Failed to load outstanding cash advances:",
          error
        );

        setAdvances([]);
      } finally {
        setBalanceLoading(false);
      }
    };

    loadOutstandingAdvances();
  }, []);

  /*
   * Load active Cost Centers
   */
  useEffect(() => {
    let isMounted = true;

    setLoadingCostCenters(true);

    lookupService
      .getActiveCostCenters()
      .then((data) => {
        if (isMounted) {
          setCostCenters(
            Array.isArray(data) ? data : []
          );
        }
      })
      .catch((error) => {
        console.error(
          "Failed to load cost centers:",
          error
        );

        if (isMounted) {
          setCostCenters([]);
        }
      })
      .finally(() => {
        if (isMounted) {
          setLoadingCostCenters(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  /*
   * Load active Currencies
   */
  useEffect(() => {
    let isMounted = true;

    setLoadingCurrencies(true);

    lookupService
      .getActiveCurrencies()
      .then((data) => {
        if (isMounted) {
          setCurrencies(
            Array.isArray(data) ? data : []
          );
        }
      })
      .catch((error) => {
        console.error(
          "Failed to load currencies:",
          error
        );

        if (isMounted) {
          setCurrencies([]);
        }
      })
      .finally(() => {
        if (isMounted) {
          setLoadingCurrencies(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  /*
   * Get active advances
   */
  const activeAdvances = useMemo(
    () => getActiveAdvances(advances),
    [advances]
  );

  /*
   * Balances Finance carried forward. That money has already left its advance and sits in the employee's outstanding,
   * waiting for the next request, so the form opens as "Cash Advance + Carry Forward" and says where it comes from. It
   * can be taken in whatever the status of the advance it came from.
   */
  const heldCarryForwards = useMemo(
    () => advances.filter((a) => Number(a.carryForwardReadyAmount) > 0),
    [advances]
  );
  // Everything held, claimed or not: it is still owed, so it counts in the outstanding balance.
  const waitingCarryForwardTotal = heldCarryForwards.reduce(
    (sum, a) => sum + (Number(a.carryForwardReadyAmount) || 0),
    0
  );
  /*
   * A balance another open Carry Forward request already includes is not offered again until that request is final.
   * If it is rejected or cancelled nothing moved, so the balance comes back here. Claims are taken oldest balance first,
   * the order Finance's approval moves them in. The server applies the same rule.
   */
  const pendingCarryForwardClaims = useMemo(
    () =>
      advances.filter(
        (a) =>
          a.requestType === ADVANCE_TYPE.ADVANCE_PLUS_CARRY_FORWARD &&
          CARRY_FORWARD_CLAIM_STATUSES.includes(String(a.status || "").toUpperCase()) &&
          String(a.advanceId) !== String(draftId) &&
          claimedCarryForward(a) > 0
      ),
    [advances, draftId]
  );
  const waitingCarryForwards = useMemo(() => {
    const claimLeft = {};
    pendingCarryForwardClaims.forEach((a) => {
      const code = a.currencyCode || "INR";
      claimLeft[code] = (claimLeft[code] || 0) + claimedCarryForward(a);
    });
    return [...heldCarryForwards]
      .sort((x, y) => String(x.createdAt || "").localeCompare(String(y.createdAt || "")))
      .map((a) => {
        const code = a.currencyCode || "INR";
        const held = Number(a.carryForwardReadyAmount) || 0;
        const taken = Math.min(held, claimLeft[code] || 0);
        claimLeft[code] = (claimLeft[code] || 0) - taken;
        return { ...a, carryForwardReadyAmount: held - taken };
      })
      .filter((a) => a.carryForwardReadyAmount > 0);
  }, [heldCarryForwards, pendingCarryForwardClaims]);
  // A carried-forward balance moves only into a request in its own currency, so it is grouped by currency here.
  const carryForwardByCurrency = useMemo(() => {
    const totals = {};
    waitingCarryForwards.forEach((a) => {
      const code = a.currencyCode || "INR";
      totals[code] = (totals[code] || 0) + (Number(a.carryForwardReadyAmount) || 0);
    });
    return totals;
  }, [waitingCarryForwards]);
  const carryForwardCurrencies = Object.keys(carryForwardByCurrency);
  const selectedCurrencyCode = useMemo(() => {
    const match = currencies.find((c) => String(c.currencyId ?? c.id ?? c.uuid) === String(formData.currencyId));
    return match ? match.currencyCode ?? match.code ?? null : null;
  }, [currencies, formData.currencyId]);
  // The carried-forward amount this request would take in: only the balance in the chosen currency.
  const carryForwardInCurrency = selectedCurrencyCode ? carryForwardByCurrency[selectedCurrencyCode] || 0 : 0;
  const carryForwardCurrencyMismatch =
    !!selectedCurrencyCode && carryForwardCurrencies.length > 0 && !carryForwardByCurrency[selectedCurrencyCode];
  // Carry Forward requests ask for the total needed; the carried-forward balance is taken off to get the new cash.
  const asksForTotal = requestType === ADVANCE_TYPE.ADVANCE_PLUS_CARRY_FORWARD;
  const carryApplied = asksForTotal && !carryForwardCurrencyMismatch ? carryForwardInCurrency : 0;
  const newCashAmount = asksForTotal ? newCashFromTotal(formData.amount, carryApplied) : Number(formData.amount);
  const carryCoversProblem = asksForTotal ? carryCoversTotalError(formData.amount, carryApplied, selectedCurrencyCode || "INR") : null;

  const typeChosenRef = useRef(startAsCard);
  useEffect(() => {
    if (!typeChosenRef.current && waitingCarryForwards.length > 0) {
      setRequestType(ADVANCE_TYPE.ADVANCE_PLUS_CARRY_FORWARD);
    }
    // Nothing left to carry forward (for example another pending request includes it): the option is hidden, so fall
    // back to Complete New instead of leaving a type the employee can no longer see.
    if (waitingCarryForwards.length === 0 && !balanceLoading) {
      setRequestType((current) => (current === ADVANCE_TYPE.ADVANCE_PLUS_CARRY_FORWARD ? ADVANCE_TYPE.COMPLETE_NEW : current));
    }
  }, [waitingCarryForwards.length, balanceLoading]);
  // With Carry Forward chosen and no currency picked yet, start in the carried-forward balance's currency (when there is
  // only one), so the balance is actually included.
  useEffect(() => {
    if (requestType !== ADVANCE_TYPE.ADVANCE_PLUS_CARRY_FORWARD || formData.currencyId || carryForwardCurrencies.length !== 1) return;
    const match = currencies.find((c) => (c.currencyCode ?? c.code) === carryForwardCurrencies[0]);
    const id = match ? match.currencyId ?? match.id ?? match.uuid : null;
    if (id) setFormData((previous) => ({ ...previous, currencyId: String(id) }));
  }, [requestType, formData.currencyId, carryForwardCurrencies.join(","), currencies]);
  const chooseRequestType = (type) => {
    typeChosenRef.current = true;
    setRequestType(type);
  };

  /*
   * Calculate outstanding balance
   */
  // What is owed on open advances, plus every balance Finance carried forward (held in the employee's outstanding).
  const outstandingBalance = useMemo(() => {
    return activeAdvances.reduce(
      (total, advance) =>
        total + getOutstandingBalance(advance),
      0
    ) + waitingCarryForwardTotal;
  }, [activeAdvances, waitingCarryForwardTotal]);

  /*
   * Find overdue advances
   */
  const overdueAdvances = useMemo(
    () => activeAdvances.filter(isOverdueAdvance),
    [activeAdvances]
  );

  const hasOverdueAdvance =
    overdueAdvances.length > 0;

  /*
   * Cost Center dropdown options
   */
  const costCenterOptions = useMemo(() => {
    return costCenters
      .map((costCenter) => {
        const id =
          costCenter.costCenterId ??
          costCenter.id ??
          costCenter.uuid;

        const code =
          costCenter.costCenterCode ??
          costCenter.code ??
          "";

        const name =
          costCenter.costCenterName ??
          costCenter.name ??
          "";

        if (!id) {
          return null;
        }

        return {
          value: String(id),
          label:
            code && name
              ? `${code} - ${name}`
              : code ||
                name ||
                String(id),
        };
      })
      .filter(Boolean);
  }, [costCenters]);

  /*
   * Currency dropdown options
   */
  const currencyOptions = useMemo(() => {
    return currencies
      .map((currency) => {
        const id =
          currency.currencyId ??
          currency.id ??
          currency.uuid;

        const code =
          currency.currencyCode ??
          currency.code ??
          "";

        const name =
          currency.currencyName ??
          currency.name ??
          "";

        if (!id) {
          return null;
        }

        return {
          value: String(id),
          label:
            code && name
              ? `${code} - ${name}`
              : code ||
                name ||
                String(id),
        };
      })
      .filter(Boolean);
  }, [currencies]);

  /*
   * Update form fields
   */
  const updateField = (name, value) => {
    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));

    setErrors((previous) => {
      if (
        !previous[name] &&
        !previous.general &&
        !previous.overdue
      ) {
        return previous;
      }

      const next = { ...previous };

      delete next[name];

      return next;
    });
  };

  // Bring the first problem into view. Fields such as "Reason for Separate Advance" sit far above the buttons, so
  // without this a failed check looked like a Submit button that did nothing.
  const FIELD_ORDER = ["title", "costCenterId", "amount", "employeeJustification", "currencyId", "purpose",
    "neededByDate", "expectedTripStartDate", "expectedTripEndDate", "settlementDueDate"];
  const focusFirstError = (errs) => {
    const key = FIELD_ORDER.find((k) => errs[k]) || Object.keys(errs)[0];
    if (!key) return;
    const el = key === "employeeJustification"
      ? document.getElementById("employee-justification")
      : document.querySelector(`[name="${key}"]`);
    if (el) {
      el.scrollIntoView?.({ behavior: "smooth", block: "center" });
      el.focus?.({ preventScroll: true });
    }
    showStatusToast(errs[key], "error", 6000);
  };

  // A reason is needed only for a Complete New request while money is still owed. The server decides this from the
  // advance ledger, and the balance stored on the list can be stale (it can read 0 while money is owed, or the other way
  // round). So once the server has answered, through a preview or by refusing a save, its answer is used; until then
  // the list balance is only a guess.
  const [serverNeedsReason, setServerNeedsReason] = useState(false);
  useEffect(() => {
    setServerNeedsReason(false);
  }, [requestType]);
  const justificationRequired = preview
    ? !!preview.justificationRequired
    : requestType === ADVANCE_TYPE.COMPLETE_NEW && (serverNeedsReason || outstandingBalance > 0);

  const reasonProblem = () => {
    const reason = employeeJustification.trim();
    if (!reason) return "Explain why a separate new advance is needed while your outstanding balance remains.";
    return "";
  };
  // Shows the reason box with its message and brings it into view. Deferred so the box is on the page before scrolling.
  const askForReason = (message) => {
    setErrors((previous) => ({ ...previous, employeeJustification: message }));
    setTimeout(() => focusFirstError({ employeeJustification: message }), 0);
  };
  // The server refuses a save without a reason when it finds money owed. Show the box instead of a bare error.
  const isMissingReasonError = (error) =>
    /separate (new )?advance/i.test(error?.response?.data?.message || error?.message || "");

  /*
   * Validate form
   */
  // Corporate Card: only what the card request needs (title, amount, purpose and the trip dates).
  const validateCardForm = () => {
    const newErrors = {};
    if (!formData.title.trim()) newErrors.title = "Title is required.";
    if (!formData.amount || Number(formData.amount) <= 0) {
      newErrors.amount = "Enter the amount you need on the card.";
    } else if (!isValidAdvanceAmount(formData.amount)) {
      newErrors.amount = ADVANCE_AMOUNT_ERROR;
    }
    if (!formData.purpose.trim()) newErrors.purpose = "Purpose / business justification is required.";
    const start = formData.expectedTripStartDate;
    const end = formData.expectedTripEndDate;
    if (!start) newErrors.expectedTripStartDate = "Trip start date is required for a card.";
    if (!end) {
      newErrors.expectedTripEndDate = "Trip end date is required for a card.";
    } else if (start && end < start) {
      newErrors.expectedTripEndDate = "Trip end date cannot be before the start date.";
    } else if (end < todayIso()) {
      newErrors.expectedTripEndDate = "This trip has already ended. A card is requested before the trip.";
    }
    // The physical card must reach the employee by the trip start.
    const neededBy = formData.neededByDate;
    if (!neededBy) {
      newErrors.neededByDate = "Needed By Date is required: when the card must reach you.";
    } else if (neededBy < todayIso()) {
      newErrors.neededByDate = "Needed By Date cannot be in the past.";
    } else if (start && neededBy > start) {
      newErrors.neededByDate = "The card must reach you by the trip start, so Needed By Date cannot be after it.";
    }
    // The trip's expenses are submitted after the trip, within the settlement window.
    const settlement = formData.settlementDueDate;
    if (!settlement) {
      newErrors.settlementDueDate = "Settlement Expected Date is required: when you will submit the trip's expenses.";
    } else if (end && settlement <= end) {
      newErrors.settlementDueDate = settlementAfterTripError(settlement, end);
    } else if (end && settlement > getSettlementDateRange(end, end).max) {
      newErrors.settlementDueDate = `Settlement Expected Date must be within ${SETTLEMENT_WINDOW_DAYS} days of the trip end.`;
    }
    setErrors(newErrors);
    if (Object.keys(newErrors).length > 0) {
      focusFirstError(newErrors);
      return false;
    }
    return true;
  };

  const validateForm = () => {
    if (isCardRequest) return validateCardForm();
    const newErrors = {};

    if (!formData.title.trim()) {
      newErrors.title = "Title is required.";
    }

    if (
      !formData.amount ||
      Number(formData.amount) <= 0
    ) {
      newErrors.amount =
        "Enter a valid advance amount.";
    } else if (!isValidAdvanceAmount(formData.amount)) {
      newErrors.amount = ADVANCE_AMOUNT_ERROR;
    } else if (carryCoversProblem) {
      newErrors.amount = carryCoversProblem;
    }

    if (!formData.currencyId) {
      newErrors.currencyId =
        "Currency is required.";
    }

    if (!formData.purpose.trim()) {
      newErrors.purpose =
        "Purpose / business justification is required.";
    }

    if (!formData.neededByDate) {
      newErrors.neededByDate =
        "Needed By Date is required.";
    } else if (isValidDate(formData.neededByDate) && formData.neededByDate <= todayIso()) {
      newErrors.neededByDate =
        "Needed By Date must be after today.";
    }

    if (!formData.settlementDueDate) {
      newErrors.settlementDueDate =
        "Settlement Expected Date is required.";
    } else if (isValidDate(formData.settlementDueDate) && formData.settlementDueDate <= todayIso()) {
      newErrors.settlementDueDate =
        "Settlement Expected Date must be after today.";
    }

    const tripDateError = expectedTripDateError(
      formData.expectedTripStartDate,
      formData.expectedTripEndDate
    );
    if (tripDateError) {
      newErrors.expectedTripEndDate = tripDateError;
    }

    /*
     * Check settlement date
     */
    if (
      formData.neededByDate &&
      formData.settlementDueDate &&
      isValidDate(formData.neededByDate) &&
      isValidDate(formData.settlementDueDate)
    ) {
      const neededDate = new Date(
        `${formData.neededByDate}T00:00:00`
      );

      const settlementDate = new Date(
        `${formData.settlementDueDate}T00:00:00`
      );

      const afterTrip = settlementAfterTripError(formData.settlementDueDate, formData.expectedTripEndDate);
      if (settlementDate < neededDate) {
        newErrors.settlementDueDate =
          "Settlement Expected Date cannot be before Needed By Date.";
      } else if (afterTrip) {
        newErrors.settlementDueDate = afterTrip;
      } else {
        const range = getSettlementDateRange(formData.neededByDate, formData.expectedTripEndDate);
        if (range && formData.settlementDueDate > range.max) {
          newErrors.settlementDueDate = formData.expectedTripEndDate && formData.expectedTripEndDate > formData.neededByDate
            ? `Settlement Expected Date must be within ${SETTLEMENT_WINDOW_DAYS} days of the trip end.`
            : `Settlement Expected Date must be within ${SETTLEMENT_WINDOW_DAYS} days of Needed By Date.`;
        }
      }
    }

    /*
     * Check overdue advance
     */
    // An overdue advance does not stop the request. It is routed to Finance, who must authorise it before approval.

    // A separate advance needs a reason only when the server has said money is owed. With nothing owed, none is asked.
    // Before the first preview this is not checked here; Submit checks it once the server has answered.
    if (preview && justificationRequired && reasonProblem()) {
      newErrors.employeeJustification = reasonProblem();
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      focusFirstError(newErrors);
      return false;
    }
    return true;
  };

  /*
   * Build request payload
   */
  const buildPayload = () => ({
    ...formData,
    // For Cash Advance + Carry Forward the employee typed the total; the server is sent only the new cash (total less
    // the carried-forward balance), as amount and additionalAmount, which it checks match.
    amount: newCashAmount,
    requestType,
    additionalAmount: asksForTotal ? newCashAmount : null,
    // Sent only when asked for: the server also checks the length of a reason it did not need.
    employeeJustification:
      justificationRequired && employeeJustification.trim() ? employeeJustification.trim() : null,
  });

  /*
   * Ask the server for the calculation before submitting.
   */
  // The figures the employee is confirming, taken from the server's preview.
  const confirmMessage = isCardRequest
    ? `Corporate card for ${formData.expectedTripStartDate || "?"} to ${formData.expectedTripEndDate || "?"}, amount needed on the card: ` +
      `${formatMoney(Number(formData.amount) || 0, "INR")}. ` +
      `Card needed by ${formData.neededByDate || "?"}; expenses to be submitted by ${formData.settlementDueDate || "?"}. ` +
      "This sends one card request to your reporting manager; once approved, Finance assigns the card. No cash advance is created."
    : preview
    ? (addsBalance(preview.requestType)
      ? `Total needed: ${formatMoney(preview.totalAdvanceAllocation, preview.currencyCode || "INR")}. ` +
        `Carry forward applied: ${formatMoney(preview.eligibleOutstanding, preview.currencyCode || "INR")}. ` +
        `New cash paid to you: ${formatMoney(preview.cashRequested, preview.currencyCode || "INR")}. `
      : `Cash requested now: ${formatMoney(preview.cashRequested, preview.currencyCode || "INR")}. ` +
        `Total advance amount: ${formatMoney(preview.totalAdvanceAllocation, preview.currencyCode || "INR")}. `) +
      "This sends the request to your approver. You cannot change the amount or details after it is submitted."
    : "This sends the request to your approver. You cannot change the amount or details after it is submitted.";

  const rememberDraft = (id) => {
    draftIdRef.current = id;
    setDraftId(id);
  };

  // Removes the draft this page created by itself, with its documents (the server deletes only the request row).
  // Returns false when it could not be removed, so the employee can be told where to find it.
  const discardAutoDraft = async () => {
    const id = draftIdRef.current;
    if (!id || keepDraftRef.current) return true;
    try {
      const docs = await cashAdvanceApi.listDocuments(id).catch(() => []);
      for (const doc of Array.isArray(docs) ? docs : []) {
        await cashAdvanceApi.deleteDocument(id, doc.documentId);
      }
      await cashAdvanceApi.delete(id);
      draftIdRef.current = null;
      setDraftId(null);
      return true;
    } catch {
      return false;
    }
  };

  // Leaving by the browser's Back button or the menu also removes that draft. Fire and forget: the page is gone.
  useEffect(() => () => {
    const id = draftIdRef.current;
    if (!id || keepDraftRef.current) return;
    draftIdRef.current = null;
    Promise.resolve()
      .then(() => cashAdvanceApi.listDocuments(id))
      .catch(() => [])
      .then((docs) => Promise.all((Array.isArray(docs) ? docs : []).map((d) => cashAdvanceApi.deleteDocument(id, d.documentId))))
      .then(() => cashAdvanceApi.delete(id))
      .catch(() => {});
  }, []);

  const idOfCreated = (created) =>
    created?.data?.data?.advanceId || created?.data?.advanceId || created?.data?.data?.id;

  // Saves the draft if it does not exist yet, so a document has a request to belong to. Reuses it otherwise.
  const ensureDraftId = async () => {
    if (draftIdRef.current) {
      return draftIdRef.current;
    }
    if (!formData.title.trim() || !(Number(formData.amount) > 0)) {
      throw new Error("Enter a title and an amount before adding documents.");
    }
    const problem = draftProblem(formData);
    if (problem) {
      throw new Error(problem);
    }
    // The server refuses to save the request without this reason, which made the upload fail with no pointer to
    // the field. Check it here and show the field instead.
    const reasonMessage = "Fill in \"Reason for Separate Advance\" above before adding documents.";
    if (justificationRequired && reasonProblem()) {
      askForReason(reasonMessage);
      throw new Error(reasonMessage);
    }
    let created;
    try {
      created = await cashAdvanceApi.create(buildPayload());
    } catch (error) {
      if (isMissingReasonError(error)) {
        setServerNeedsReason(true);
        askForReason(reasonMessage);
        throw new Error(reasonMessage);
      }
      throw error;
    }
    const id = idOfCreated(created);
    if (!id) {
      throw new Error("The request was saved, but its ID was not returned.");
    }
    rememberDraft(id);
    return id;
  };

  // Returns the preview, or null when the form is invalid or the server could not calculate it.
  const handlePreview = async () => {
    // Preview checks the whole form first, so the calculation is only ever made of valid input.
    if (!validateForm()) {
      return null;
    }
    const amountNumber = newCashAmount;
    if (!(amountNumber > 0)) {
      setErrors((previous) => ({ ...previous, amount: carryCoversProblem || "Enter a valid advance amount." }));
      return null;
    }
    setPreviewing(true);
    try {
      const data = await cashAdvanceApi.preview({
        requestType,
        amount: amountNumber,
        currencyId: formData.currencyId || null,
        // The saved draft being edited, so its own carry-forward claim does not count against it.
        advanceId: draftId || null,
      });
      setPreview(data ?? null);
      return data ?? null;
    } catch (error) {
      showStatusToast(
        error?.response?.data?.message || error?.message || "Could not calculate the preview",
        "error",
        6000
      );
      return null;
    } finally {
      setPreviewing(false);
    }
  };

  /*
   * Submit cash advance request
   */
  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!validateForm()) {
      return;
    }

    // A card request has no cash calculation: confirm and send it.
    if (isCardRequest) {
      setConfirmSubmitOpen(true);
      return;
    }

    // The employee must see the calculation before the request is sent. If it has not been run yet, Submit runs it
    // now; the confirmation dialog then shows its figures. (Submit used to stay disabled until Preview was pressed.)
    const calculated = preview ?? (await handlePreview());
    if (!calculated) {
      return;
    }

    // The server decides the carry forward. If its figure differs from the one shown here (it changed meanwhile), the
    // total would not be what the employee typed: stop and show the server's figures instead of sending it.
    if (asksForTotal && Math.abs((Number(calculated.totalAdvanceAllocation) || 0) - Number(formData.amount)) > 0.005) {
      const cur = calculated.currencyCode || selectedCurrencyCode || "INR";
      setErrors((previous) => ({
        ...previous,
        amount: `Your carried-forward balance is now ${formatMoney(calculated.eligibleOutstanding, cur)}, so the total would be ` +
          `${formatMoney(calculated.totalAdvanceAllocation, cur)}. Check the total and submit again.`,
      }));
      setPreview(null);
      return;
    }

    // The server's answer decides whether a reason is needed: none when nothing is owed.
    if (calculated.justificationRequired && reasonProblem()) {
      askForReason(reasonProblem());
      return;
    }

    // Ask first. The request is created and sent for approval only after the user confirms.
    setConfirmSubmitOpen(true);
  };

  /*
   * Create the request, then send it for approval. Confirmed by the user in the dialog.
   */
  // Corporate Card: send the one card request (no cash advance). Any draft this page saved earlier is removed.
  const submitCardRequest = async () => {
    setSubmitting(true);
    try {
      const details = [formData.purpose.trim(), formData.notes?.trim()].filter(Boolean).join(" · ");
      const sent = await corporateCardApi.requestUpcomingTrip({
        startDate: formData.expectedTripStartDate,
        endDate: formData.expectedTripEndDate,
        purpose: formData.title.trim().slice(0, 200),
        note: details ? details.slice(0, 500) : null,
        amountNeeded: Number(formData.amount),
        neededByDate: formData.neededByDate,
        settlementDueDate: formData.settlementDueDate,
      });
      await discardAutoDraft();
      keepDraftRef.current = true;
      showStatusToast(
        sent?.stage === "PENDING_FINANCE"
          ? "Corporate card request sent to Finance, who will assign the card."
          : "Corporate card request sent to your reporting manager. Once approved, Finance assigns the card.",
        "success",
        6000
      );
      setConfirmSubmitOpen(false);
      navigate(location.state?.returnTo || "/expense-management/corporate-cards");
    } catch (error) {
      showStatusToast(cardErrorMessage(error, "Could not send the corporate card request."), "error", 8000);
    } finally {
      setSubmitting(false);
    }
  };

  const confirmSubmit = async () => {
    if (isCardRequest) {
      await submitCardRequest();
      return;
    }
    setSubmitting(true);

    try {
      const payload = buildPayload();

      // A retry saves the current form into the draft from the first attempt, so nothing is duplicated and no stale values are sent.
      let advanceId = draftIdRef.current;
      if (advanceId) {
        await cashAdvanceApi.update(advanceId, payload);
      } else {
        const created = await cashAdvanceApi.create(payload);
        advanceId =
          created?.data?.data?.advanceId ||
          created?.data?.advanceId ||
          created?.data?.data?.id;

        if (!advanceId) {
          throw new Error("The request was created but its ID was not returned.");
        }
        draftIdRef.current = advanceId;
      }

      await cashAdvanceApi.submit(advanceId);
      keepDraftRef.current = true;
      draftIdRef.current = null;

      showStatusToast("Cash advance request submitted for approval.", "success");

      setConfirmSubmitOpen(false);
      navigate(backTo);
    } catch (error) {
      console.error(
        "Failed to submit cash advance:",
        error
      );

      const message =
        error?.response?.data?.message ||
        error?.response?.data?.error ||
        error?.message ||
        "Failed to submit cash advance request.";
      showStatusToast(
        draftIdRef.current
          ? `${message} Fix it and press Submit again. Nothing has been sent.`
          : message,
        "error",
        8000
      );
    } finally {
      setSubmitting(false);
    }
  };

  /*
   * Cancel: leave without submitting. Ask first only when something would be lost.
   */
  const leavePage = async () => {
    setDiscarding(true);
    const removed = await discardAutoDraft();
    setDiscarding(false);
    setCancelOpen(false);
    if (!removed) {
      showStatusToast("The request was cancelled, but its unsaved draft could not be removed. Delete it from My Advances.", "error", 8000);
    }
    keepDraftRef.current = true; // handled here; the unmount cleanup must not try again
    navigate(backTo);
  };
  const handleCancel = () => {
    const changed =
      JSON.stringify(formData) !== JSON.stringify(initialFormRef.current) ||
      employeeJustification.trim() !== "" ||
      !!draftIdRef.current;
    if (changed) {
      setCancelOpen(true);
    } else {
      leavePage();
    }
  };

  /*
   * Save draft
   */
  const handleSaveDraft = async () => {
    const draftErrors = {};

    if (!formData.title.trim()) {
      draftErrors.title = "Title is required.";
    }

    if (
      !formData.amount ||
      Number(formData.amount) <= 0
    ) {
      draftErrors.amount =
        "Enter a valid advance amount.";
    } else if (carryCoversProblem) {
      draftErrors.amount = carryCoversProblem;
    }

    const problem = draftProblem(formData);
    if (problem && !draftErrors.amount) {
      draftErrors.general = problem;
    }

    if (Object.keys(draftErrors).length > 0) {
      setErrors(draftErrors);
      focusFirstError(draftErrors);
      return;
    }

    setSavingDraft(true);

    try {
      const payload = buildPayload();

      if (draftIdRef.current) {
        await cashAdvanceApi.update(draftIdRef.current, payload);
      } else {
        const created = await cashAdvanceApi.create(payload);
        rememberDraft(idOfCreated(created));
      }

      // The employee chose to keep it: leaving the page must not remove this draft.
      keepDraftRef.current = true;
      showStatusToast(
        "Cash advance draft saved successfully.",
        "success"
      );

      navigate("/expense-management/cash-advance/my");
    } catch (error) {
      console.error(
        "Failed to save cash advance draft:",
        error
      );

      if (isMissingReasonError(error)) {
        setServerNeedsReason(true);
        askForReason(reasonProblem() || "Explain why a separate new advance is needed while your outstanding balance remains.");
        return;
      }

      showStatusToast(
        error?.response?.data?.message ||
          error?.response?.data?.error ||
          "Failed to save cash advance draft.",
        "error"
      );
    } finally {
      setSavingDraft(false);
    }
  };

  return (
    <div className="space-y-3">
      <Breadcrumb items={breadcrumbs} />

      {/* Page header: the same frame as My Expenses. */}
      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-[#0a174e]">{isCardRequest ? "Request Corporate Card" : "Request Cash Advance"}</h1>
          <p className="mt-0.5 text-xs text-gray-500">
            {isCardRequest
              ? "Ask for a company card for an upcoming trip. Your approver reviews it, then Finance issues the card to you."
              : "Submit a cash advance request for upcoming business expenses."}
          </p>
        </div>
        <PageViewToggle view={showGuide ? PAGE_VIEWS.GUIDE : PAGE_VIEWS.DATA} onChange={setView} dataLabel="Request form" />
      </div>

      {showGuide ? (
        <RequestAdvanceGuide onStart={() => setView(PAGE_VIEWS.DATA)} />
      ) : (
      <>
      {/* Outstanding Balance (compact): cash advances only; a card request takes no cash */}
      {!isCardRequest && (
      <OutstandingBalanceSummary
        loading={balanceLoading}
        totalOutstanding={outstandingBalance}
        openCount={activeAdvances.length}
        hasOverdue={hasOverdueAdvance}
        overdueMessage="You have an overdue cash advance. Resolve it before requesting another advance."
        overdueLink={overdueAdvances[0] ? myAdvancesLink(overdueAdvances[0].advanceId || overdueAdvances[0].id) : null}
        currency="INR"
      />
      )}

      <EmployeeProfileCard profile={profile} loading={profileLoading} />

      {/* Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
      >
        <AdvanceTypeSelector
          value={requestType}
          onChange={chooseRequestType}
          hasCarryForward={waitingCarryForwards.length > 0}
          noCarryForwardReason={
            pendingCarryForwardClaims.length > 0
              ? "Your carried-forward balance is already in another request that is waiting for approval, so there is none left to add here."
              : undefined
          }
        />

        {requestType !== ADVANCE_TYPE.CORPORATE_CARD && pendingCarryForwardClaims.length > 0 && (
          <div
            role="note"
            data-testid="carry-forward-claimed-note"
            className="flex items-start gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-700"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" />
            <div className="space-y-0.5">
              {pendingCarryForwardClaims.map((a) => (
                <p key={a.advanceId}>
                  <span className="font-semibold">{formatMoney(claimedCarryForward(a), a.currencyCode || "INR")}</span>{" "}
                  carried forward is already included in your request{" "}
                  <span className="font-medium">"{a.title || "Cash advance"}"</span>{" "}
                  <span className="text-gray-500">({String(a.status || "").replaceAll("_", " ").toLowerCase()})</span>.
                </p>
              ))}
              <p className="text-gray-500">
                It is not offered again here. If that request is rejected or cancelled, it becomes available for your next request.
              </p>
            </div>
          </div>
        )}

        {requestType !== ADVANCE_TYPE.CORPORATE_CARD && waitingCarryForwards.length > 0 && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-violet-200 bg-violet-50 p-3 text-xs text-violet-900"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-1">
              <p className="font-semibold">
                {selectedCurrencyCode && !carryForwardCurrencyMismatch
                  ? formatMoney(carryForwardInCurrency, selectedCurrencyCode)
                  : carryForwardCurrencies.map((code) => formatMoney(carryForwardByCurrency[code], code)).join(" + ")}{" "}
                {carryForwardCurrencyMismatch ? "is carried forward, but not in " + selectedCurrencyCode : "is carried forward into this request"}
              </p>
              <ul className="space-y-0.5">
                {waitingCarryForwards.map((a) => (
                  <li key={a.advanceId}>
                    {formatMoney(a.carryForwardReadyAmount, a.currencyCode || "INR")} from{" "}
                    <span className="font-medium">{a.title || "an earlier advance"}</span>{" "}
                    <span className="font-mono text-[10px] text-violet-700">{a.advanceNumber || ""}</span>
                  </li>
                ))}
              </ul>
              {requestType === ADVANCE_TYPE.ADVANCE_PLUS_CARRY_FORWARD && carryForwardCurrencyMismatch ? (
                <p className="font-medium text-amber-800">
                  A carried-forward balance can only be added to a request in the same currency. Choose{" "}
                  {carryForwardCurrencies.join(" or ")} as the currency to include it, or choose "Complete New".
                </p>
              ) : requestType === ADVANCE_TYPE.ADVANCE_PLUS_CARRY_FORWARD ? (
                <p className="text-violet-800">
                  Enter the total amount you need for this trip. Your carried-forward balance is taken off automatically, and
                  only the rest is paid to you as new cash after Finance gives final approval.
                </p>
              ) : (
                <p className="text-amber-800">
                  "Complete New" keeps that balance on its own advance. Choose "Cash Advance + Carry Forward" to carry it into this one.
                </p>
              )}
            </div>
          </div>
        )}

        <div>
          <h2 className="text-sm font-bold text-gray-900">
            General Information
          </h2>

          <p className="mt-0.5 text-[11px] text-gray-500">
            {isCardRequest
              ? "Provide the trip details for your corporate card request."
              : "Provide the details required for your cash advance request."}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Title */}
          <FormInput
            labelClassName="block text-sm font-medium text-gray-700 leading-5"
            inputClassName="h-10"
            label={
              <RequiredLabel>
                Title / Subject
              </RequiredLabel>
            }
            name="title"
            value={formData.title}
            onChange={(event) =>
              updateField(
                "title",
                event.target.value
              )
            }
            placeholder="e.g. Client Visit Expenses"
            error={errors.title}
          />

          {/* Cost Center - Optional (not for a card request: no budget is used) */}
          {!isCardRequest && (
          <FormSelect
            label={
              <OptionalLabel>
                Cost Center
              </OptionalLabel>
            }
            name="costCenterId"
            value={formData.costCenterId}
            onChange={(event) =>
              updateField(
                "costCenterId",
                event.target.value
              )
            }
            options={costCenterOptions}
            placeholder={
              loadingCostCenters
                ? "Loading cost centers..."
                : "-- Select Cost Center --"
            }
          />
          )}

          {/* Amount */}
          <FormInput
            labelClassName="block text-sm font-medium text-gray-700 leading-5"
            inputClassName="h-10"
            label={
              <RequiredLabel>
                {requestType === ADVANCE_TYPE.CORPORATE_CARD
                  ? "Amount Needed on Card (INR)"
                  : asksForTotal
                    ? "Total Amount Needed for This Trip"
                    : "Amount Required"}
              </RequiredLabel>
            }
            name="amount"
            type="number"
            min="0"
            step="0.01"
            value={formData.amount}
            onChange={(event) =>
              updateField(
                "amount",
                event.target.value
              )
            }
            placeholder={requestType === ADVANCE_TYPE.CORPORATE_CARD
              ? "Enter corporate card amount"
              : asksForTotal ? "Total you need, e.g. 3000" : "Enter amount"}
            error={errors.amount}
          />

          {/* Carry Forward: how the total is made up, as the employee types, so there is only one way to read it. */}
          {asksForTotal && carryApplied > 0 && isValidAdvanceAmount(formData.amount) && !carryCoversProblem && (
            <dl className="-mt-1 space-y-1 rounded-lg border border-violet-200 bg-violet-50/60 p-3 text-xs" data-total-breakdown>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-gray-600">Total amount needed</dt>
                <dd className="tabular-nums text-gray-900">{formatMoney(Number(formData.amount), selectedCurrencyCode || "INR")}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-gray-600">− Carry forward applied</dt>
                <dd className="tabular-nums text-violet-700">{formatMoney(carryApplied, selectedCurrencyCode || "INR")}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 border-t border-violet-200 pt-1">
                <dt className="font-semibold text-gray-900">New cash to be paid to you</dt>
                <dd className="tabular-nums text-sm font-bold text-gray-900">{formatMoney(newCashAmount, selectedCurrencyCode || "INR")}</dd>
              </div>
            </dl>
          )}

          {!isCardRequest && justificationRequired && (
            <div>
              <label htmlFor="employee-justification" className="block text-sm font-medium leading-5 text-gray-700">
                Reason for Separate Advance <span className="text-red-500">*</span>
              </label>
              <textarea
                id="employee-justification"
                rows={3}
                value={employeeJustification}
                onChange={(event) => setEmployeeJustification(event.target.value)}
                placeholder="Why does this trip need a separate advance while your earlier balance remains?"
                className="mt-1 w-full rounded-md border border-gray-300 p-2.5 text-sm focus:border-blue-500 focus:outline-none"
              />
              {errors.employeeJustification && (
                <p className="mt-1 text-xs text-red-600">{errors.employeeJustification}</p>
              )}
            </div>
          )}

          {/* Currency (a card's spending limit is in the company's base currency) */}
          {!isCardRequest && (
          <FormSelect
            label={
              <RequiredLabel>
                Currency
              </RequiredLabel>
            }
            name="currencyId"
            value={formData.currencyId}
            onChange={(event) =>
              updateField(
                "currencyId",
                event.target.value
              )
            }
            options={currencyOptions}
            placeholder={
              loadingCurrencies
                ? "Loading currencies..."
                : "-- Select Currency --"
            }
            error={errors.currencyId}
          />
          )}
        </div>

        {/* Purpose */}
        <FormTextArea
          label={
            <RequiredLabel>
              Purpose / Business Justification
            </RequiredLabel>
          }
          name="purpose"
          value={formData.purpose}
          onChange={(event) =>
            updateField(
              "purpose",
              event.target.value
            )
          }
          placeholder={isCardRequest ? "Explain why you need a company card for this trip." : "Explain why the cash advance is required."}
          rows={4}
          error={errors.purpose}
        />

        {/* Dates */}
        <div>
          <h2 className="text-sm font-bold text-gray-900">
            {isCardRequest ? "Trip Dates & Settlement" : "Dates & Settlement Timeline"}
          </h2>

          <p className="mt-0.5 text-[11px] text-gray-500">
            {isCardRequest
              ? "When the card must reach you, your trip dates, and when you will submit the trip's expenses."
              : "Enter when the funds are required and when settlement is expected."}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Needed By Date (for a card: when the physical card must reach the employee) */}
          <FormInput
            label={
              <RequiredLabel>
                Needed By Date
              </RequiredLabel>
            }
            name="neededByDate"
            type="date"
            max={isCardRequest && formData.expectedTripStartDate ? formData.expectedTripStartDate : undefined}
            value={getDateValue(
              formData.neededByDate
            )}
            onChange={(event) =>
              updateField(
                "neededByDate",
                event.target.value
              )
            }
            error={errors.neededByDate}
          />

          <FormInput
            label={isCardRequest ? <RequiredLabel>Trip start date</RequiredLabel> : "Expected event start date"}
            name="expectedTripStartDate"
            type="date"
            value={getDateValue(formData.expectedTripStartDate)}
            onChange={(event) => updateField("expectedTripStartDate", event.target.value)}
            error={errors.expectedTripStartDate}
          />

          <FormInput
            label={isCardRequest ? <RequiredLabel>Trip end date</RequiredLabel> : "Expected event end date"}
            name="expectedTripEndDate"
            type="date"
            value={getDateValue(formData.expectedTripEndDate)}
            onChange={(event) => updateField("expectedTripEndDate", event.target.value)}
            error={errors.expectedTripEndDate}
          />

          {/* Settlement Date (for a card: when the trip's expenses will be submitted) */}
          <FormInput
            label={
              <RequiredLabel>
                Settlement Expected Date
              </RequiredLabel>
            }
            name="settlementDueDate"
            type="date"
            min={getSettlementDateRange(formData.neededByDate, formData.expectedTripEndDate)?.min}
            max={getSettlementDateRange(formData.neededByDate, formData.expectedTripEndDate)?.max}
            disabled={!getSettlementDateRange(formData.neededByDate, formData.expectedTripEndDate)}
            placeholder={
              getSettlementDateRange(formData.neededByDate, formData.expectedTripEndDate)
                ? undefined
                : "Select needed-by date first"
            }
            value={getDateValue(
              formData.settlementDueDate
            )}
            onChange={(event) =>
              updateField(
                "settlementDueDate",
                event.target.value
              )
            }
            error={errors.settlementDueDate}
          />
        </div>

        {/* Notes - Optional */}
        <FormTextArea
          label={
            <OptionalLabel>
              Additional Notes
            </OptionalLabel>
          }
          name="notes"
          value={formData.notes}
          onChange={(event) =>
            updateField(
              "notes",
              event.target.value
            )
          }
          placeholder="Add any additional information."
          rows={3}
        />

        {/* Overdue Error */}
        {errors.overdue && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />

            <p className="text-xs font-medium text-rose-700">
              {errors.overdue}
            </p>
          </div>
        )}

        {/* General Error */}
        {errors.general && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
            {errors.general}
          </div>
        )}

        {/* Supporting documents and the cash calculation: cash advances only */}
        {!isCardRequest && (<>
        <SupportingDocumentsUpload
          advanceId={draftId}
          ensureDraft={ensureDraftId}
          disabled={submitting || savingDraft}
          actions={
            <Button
              type="button"
              variant="outline"
              onClick={handlePreview}
              disabled={previewing || submitting}
              className="whitespace-nowrap text-xs"
            >
              {previewing ? "Calculating..." : "Preview calculation"}
            </Button>
          }
        />

        {/* Preview */}
        <div className="space-y-3">
          <AdvanceCalculationPreview preview={preview} />
          {!preview && (
            <p className="text-right text-[11px] text-gray-500">
              Submit calculates the amounts first and asks you to confirm them.
            </p>
          )}
        </div>
        </>)}

        {/* Buttons */}
        <div className="flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={handleCancel}
            disabled={savingDraft || submitting || discarding}
            className="text-xs"
          >
            Cancel
          </Button>

          {!isCardRequest && (
          <Button
            type="button"
            variant="outline"
            onClick={handleSaveDraft}
            disabled={
              savingDraft || submitting
            }
            className="text-xs"
          >
            {savingDraft ? (
              <LoadingSpinner
                size="sm"
                className="mr-1.5"
              />
            ) : null}

            Save Draft
          </Button>
          )}

          <Button
            type="submit"
            variant="primary"
            disabled={
              submitting ||
              savingDraft ||
              balanceLoading ||
              loadingCurrencies ||
              previewing
            }
            className="bg-blue-600 text-xs text-white hover:bg-blue-700"
          >
            {submitting || previewing ? (
              <LoadingSpinner
                size="sm"
                className="mr-1.5"
              />
            ) : null}

            {previewing ? "Calculating..." : isCardRequest ? "Send Card Request" : "Submit Request"}
          </Button>
        </div>
      </form>
      </>
      )}

      <ConfirmationModal
        isOpen={confirmSubmitOpen}
        title={isCardRequest ? "Send corporate card request" : "Submit cash advance request"}
        message={confirmMessage}
        confirmText={isCardRequest ? "Send request" : "Submit for approval"}
        cancelText="Cancel"
        onConfirm={confirmSubmit}
        onCancel={() => setConfirmSubmitOpen(false)}
        isLoading={submitting}
      />

      <ConfirmationModal
        isOpen={cancelOpen}
        title="Discard this request?"
        message={
          draftId
            ? "Everything you entered, including the documents you added, will be discarded. Nothing is sent or kept."
            : "Nothing you entered has been saved. Leave without submitting?"
        }
        confirmText="Discard and leave"
        cancelText="Keep editing"
        onConfirm={leavePage}
        onCancel={() => setCancelOpen(false)}
        isLoading={discarding}
      />
    </div>
  );
}