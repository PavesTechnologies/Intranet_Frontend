import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Ban, CheckCircle2, Landmark, Network, CreditCard, Layers, Pencil, Plus, Power, Settings2, Trash2, UserCheck, XCircle } from "lucide-react";
import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import GenericTable from "@/components/Table/table";
import Button from "@/components/Button/Button";
import SearchInput from "@/components/filter/Searchbar";
import Modal from "@/components/Modal/modal";
import ConfirmationModal from "@/components/confirmation_modal/ConfirmationModal";
import StatusBadge from "@/components/status/statusbadge";
import LoadingSpinner from "@/components/LoadingSpinner";
import FormInput from "@/components/forms/FormInput";
import FormTextArea from "@/components/forms/FormTextArea";
import FormSelect from "@/components/forms/FormSelect";
import { useAuth } from "@/contexts/AuthContext";
import { showStatusToast } from "@/components/toastfy/toast";
import { lookupService } from "@/pages/expense-management/api/expenseReportsApi";
import { costCenterLabel, useCostCenterDepartments } from "@/pages/expense-management/api/costCenterDepartments";
import {
  cardNetworkApi,
  loadCardNetworks,
  networkLabel,
  networkOptions,
  useCardNetworks,
  CARD_TYPES,
  bankOptions,
  cardBankApi,
  cardProfileApi,
  corporateCardApi,
  errorMessage,
  formatCardDate,
  formatCardMoney,
  issueStartsLater,
  isWithCardholder,
} from "@/pages/expense-management/api/corporateCardApi";
import { CardFormModal } from "@/pages/expense-management/pages/masters/CorporateCardsPage";

/**
 * Masters > Card Configuration, laid out like Cost Center Management: two tabs.
 *  - Card Configurations: the kinds of corporate card the company holds (configuration name, type, bank, network, currency from
 *    the Currency master, cost center from the Cost Center master, default limit). Onboarding a card starts from one.
 *  - Corporate Cards: every onboarded card with the configuration it came from (read here; managed on Corporate Cards).
 */

// Short card-type hints for the configuration form (full wording stays in the tooltip).
const TYPE_SHORT_HINT = {
  SHARED_POOL: "Held by Finance and issued trip by trip.",
  INDIVIDUAL: "Assigned to one employee, who keeps it until they leave or change role.",
};
/**
 * Suggested configuration name: Bank + Network + Card type (+ cost center code),
 * e.g. "HDFC Visa – Pooled – Eng". Empty until a bank and network are chosen.
 */
export function suggestConfigurationName({ form, banks = [], networks = [], costCenters = [] }) {
  if (!form.issuingBank || !form.network) return "";
  const bank = banks.find((b) => b.bankName?.toLowerCase() === form.issuingBank.toLowerCase());
  const bankShort = bank?.bankCode || form.issuingBank.replace(/\s+bank$/i, "").trim();
  const network = networks.find((n) => n.networkCode === form.network)?.networkName || form.network;
  const type = form.cardType === "INDIVIDUAL" ? "Named" : "Pooled";
  const cc = costCenters.find((c) => c.costCenterId === form.costCenterId)?.costCenterCode;
  return [`${bankShort} ${network}`, type, cc].filter(Boolean).join(" – ").slice(0, 100);
}

const TYPE_LABEL = Object.fromEntries(CARD_TYPES.map((t) => [t.value, t.label]));

const EMPTY_FORM = {
  name: "",
  cardType: "SHARED_POOL",
  network: "",
  issuingBank: "",
  currencyId: "",
  costCenterId: "",
  defaultCreditLimit: "",
  notes: "",
};

const TYPE_FILTERS = [{ value: "", label: "All Card Types" }, ...CARD_TYPES.map((t) => ({ value: t.value, label: t.label }))];
const PROFILE_STATUS_FILTERS = [
  { value: "", label: "All Statuses" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];
const CARD_STATUS_FILTERS = [
  { value: "", label: "All Statuses" },
  { value: "ACTIVE", label: "Active" },
  { value: "BLOCKED", label: "Deactivated" },
  { value: "CLOSED", label: "Cancelled" },
];
const CARD_STATUS_LABEL = { ACTIVE: "Active", BLOCKED: "Deactivated", CLOSED: "Cancelled" };

const iconButton = "h-8 w-8 p-0 rounded-md transition";

const TABS = [
  { key: "configurations", label: "Card Configurations", icon: Settings2 },
  { key: "cards", label: "Corporate Cards", icon: CreditCard },
  { key: "banks", label: "Banks", icon: Landmark },
  { key: "networks", label: "Networks", icon: Network },
];

/** KPI card in the Cost Center Management style: tinted icon box, uppercase label, large number. */
function KpiCard({ icon: Icon, label, value, box, valueTone = "text-gray-900" }) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className={`rounded-lg p-3 ${box}`}>
        <Icon size={24} />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">{label}</p>
        <p className={`mt-1 text-2xl font-bold ${valueTone}`}>{value}</p>
      </div>
    </div>
  );
}

const matches = (q, values) => !q || values.filter(Boolean).some((v) => String(v).toLowerCase().includes(q));

export default function CardConfigurationPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole(["Admin", "Super_Admin"]);

  const [activeTab, setActiveTab] = useState("configurations");
  const [profiles, setProfiles] = useState([]);
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cardsLoading, setCardsLoading] = useState(false);
  const [cardsLoaded, setCardsLoaded] = useState(false);

  // Card Configurations filters
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  // Corporate Cards filters
  const [cardSearch, setCardSearch] = useState("");
  const [cardProfileFilter, setCardProfileFilter] = useState("");
  const [cardNetworkFilter, setCardNetworkFilter] = useState("");
  const [cardStatusFilter, setCardStatusFilter] = useState("");

  const [editing, setEditing] = useState(null); // null = closed, {} = new, profile = edit
  const [cardForm, setCardForm] = useState(null); // null = closed, {} = new card, card = edit
  const [bankForm, setBankForm] = useState(null); // null = closed, {} = new bank, bank = edit
  const [networkForm, setNetworkForm] = useState(null); // null = closed, {} = new network, network = edit
  const networks = useCardNetworks();
  const ccDepartments = useCostCenterDepartments();
  const networkFilters = useMemo(
    () => [{ value: "", label: "All Networks" }, ...networks.map((n) => ({ value: n.networkCode, label: n.networkName }))],
    [networks]
  );
  const [toDelete, setToDelete] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const data = await cardProfileApi.list();
      setProfiles(Array.isArray(data) ? data : []);
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not load card configurations."), "error");
      setProfiles([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadCards = useCallback(async () => {
    try {
      setCardsLoading(true);
      const data = await corporateCardApi.list();
      setCards(Array.isArray(data) ? data : []);
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not load corporate cards."), "error");
      setCards([]);
    } finally {
      setCardsLoading(false);
      setCardsLoaded(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (activeTab === "cards" && !cardsLoaded) loadCards();
  }, [activeTab, cardsLoaded, loadCards]);

  const shownProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((p) =>
      (!typeFilter || p.cardType === typeFilter)
      && (!statusFilter || (statusFilter === "active") === !!p.active)
      && matches(q, [p.name, p.issuingBank, networkLabel(p.network), p.currencyCode, p.costCenterCode, p.costCenterName, ccDepartments[p.costCenterId]]));
  }, [profiles, search, typeFilter, statusFilter, ccDepartments]);

  const shownCards = useMemo(() => {
    const q = cardSearch.trim().toLowerCase();
    return cards.filter((c) =>
      (!cardProfileFilter
        || (cardProfileFilter === "none" ? !c.cardProfile : c.cardProfile?.profileId === cardProfileFilter))
      && (!cardNetworkFilter || c.network === cardNetworkFilter)
      && (!cardStatusFilter || c.status === cardStatusFilter)
      && matches(q, [c.nickname, c.lastFour, c.issuingBank, c.cardProfile?.name, c.currentHolder?.employeeName, c.currentHolder?.employeeId]));
  }, [cards, cardSearch, cardProfileFilter, cardNetworkFilter, cardStatusFilter]);

  const cardProfileOptions = useMemo(
    () => [
      { value: "", label: "All Configurations" },
      ...profiles.map((p) => ({ value: p.profileId, label: p.name })),
      { value: "none", label: "No configuration" },
    ],
    [profiles]
  );

  const activeCount = profiles.filter((p) => p.active).length;
  const activeCards = cards.filter((c) => c.status === "ACTIVE").length;
  // With an employee today; a card issued from a later date is still with Finance ("Scheduled").
  const heldCards = cards.filter(isWithCardholder).length;
  const withFinance = cards.filter((c) => c.status === "ACTIVE" && !isWithCardholder(c)).length;

  const clearProfileFilters = () => {
    setSearch("");
    setTypeFilter("");
    setStatusFilter("");
  };
  const clearCardFilters = () => {
    setCardSearch("");
    setCardProfileFilter("");
    setCardNetworkFilter("");
    setCardStatusFilter("");
  };

  const toggleActive = async (p) => {
    try {
      setBusy(true);
      await cardProfileApi.setActive(p.profileId, !p.active);
      showStatusToast(p.active ? `"${p.name}" deactivated. Its cards keep working.` : `"${p.name}" activated.`, "success");
      await load();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not change the status."), "error", 8000);
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      setBusy(true);
      await cardProfileApi.remove(toDelete.profileId);
      showStatusToast(`"${toDelete.name}" deleted.`, "success");
      setToDelete(null);
      await load();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not delete the configuration."), "error", 8000);
    } finally {
      setBusy(false);
    }
  };

  // ---------------------------------------------------------------- Card Configurations table
  const profileHeaders = ["S.No", "Configuration Name", "Card Type", "Bank", "Network", "Currency", "Cost Center", "Default Limit", "Cards", "Status"];
  const profileColumns = ["serial", "name", "cardType", "bank", "network", "currency", "costCenter", "limit", "cards", "status"];
  if (canManage) {
    profileHeaders.push("Actions");
    profileColumns.push("actions");
  }

  const profileRows = shownProfiles.map((p, i) => ({
    serial: String(i + 1),
    name: (
      <div className="text-left leading-tight">
        <span className="font-semibold text-gray-900">{p.name}</span>
        {p.notes && <span className="block max-w-[16rem] truncate text-[11px] text-gray-400" title={p.notes}>{p.notes}</span>}
      </div>
    ),
    cardType: TYPE_LABEL[p.cardType] || p.cardType || "—",
    bank: p.issuingBank || "—",
    network: networkLabel(p.network) || "—",
    currency: p.currencyCode || "—",
    // Only a real cost center from the master is shown as a value. When none is
    // fixed on the configuration, show a muted "Not fixed" (with the reason in the
    // tooltip) so it can't be mistaken for another cost center.
    costCenter:
      p.costCenterCode ? (
        <span title={ccDepartments[p.costCenterId] ? `Department: ${ccDepartments[p.costCenterId]}` : p.costCenterName}>
          {p.costCenterCode}{p.costCenterName ? ` · ${p.costCenterName}` : ""}
        </span>
      ) : (
        <span
          className="text-xs italic text-gray-400"
          title={
            p.cardType === "INDIVIDUAL"
              ? "Not fixed – a named card is charged to the cardholder's own department"
              : "Not fixed – spend is charged to the cost center of the trip it is used for"
          }
        >
          Not fixed
        </span>
      ),
    limit: p.defaultCreditLimit != null ? formatCardMoney(p.defaultCreditLimit, p.currencyCode || "INR") : "—",
    cards: p.cardCount ?? 0,
    status: <StatusBadge label={p.active ? "Active" : "Inactive"} size="sm" />,
    actions: (
      <div className="flex items-center justify-center gap-1">
        <Button type="button" variant="link" size="icon" title="Edit configuration" aria-label={`Edit ${p.name}`}
          className={`${iconButton} text-blue-600 hover:bg-blue-50 hover:text-blue-800`} onClick={() => setEditing(p)} disabled={busy}>
          <Pencil size={16} />
        </Button>
        <Button type="button" variant="link" size="icon"
          title={p.active ? "Deactivate: no new cards from it; existing cards keep working" : "Activate"}
          aria-label={`${p.active ? "Deactivate" : "Activate"} ${p.name}`}
          className={`${iconButton} ${p.active ? "text-amber-600 hover:bg-amber-50" : "text-emerald-600 hover:bg-emerald-50"}`}
          onClick={() => toggleActive(p)} disabled={busy}>
          <Power size={16} />
        </Button>
        <Button type="button" variant="link" size="icon"
          title={p.cardCount > 0 ? `Used by ${p.cardCount} card(s): deactivate it instead` : "Delete configuration"}
          aria-label={`Delete ${p.name}`}
          className={`${iconButton} text-red-600 hover:bg-red-50 hover:text-red-800 disabled:opacity-40`}
          onClick={() => setToDelete(p)} disabled={busy || p.cardCount > 0}>
          <Trash2 size={16} />
        </Button>
      </div>
    ),
  }));

  // ---------------------------------------------------------------- Corporate Cards table
  const cardHeaders = ["S.No", "Card Nickname", "Card Number", "Configuration", "Card Type", "Bank", "Network", "Currency", "Card Limit", "Where the card is", "Status"];
  const cardColumns = ["serial", "name", "number", "profile", "cardType", "bank", "network", "currency", "limit", "holder", "status"];
  if (canManage) {
    cardHeaders.push("Actions");
    cardColumns.push("actions");
  }
  const cardRows = shownCards.map((c, i) => ({
    serial: String(i + 1),
    name: <span className="font-semibold text-gray-900">{c.nickname}</span>,
    number: <span className="font-mono text-xs text-gray-700">{c.maskedNumber || `•••• ${c.lastFour}`}</span>,
    profile: c.cardProfile ? c.cardProfile.name : <span className="text-xs text-gray-400">Not set</span>,
    cardType: TYPE_LABEL[c.cardType] || c.cardType || "—",
    bank: c.issuingBank || "—",
    network: networkLabel(c.network) || "—",
    currency: c.currencyCode || "—",
    limit: c.creditLimit != null ? formatCardMoney(c.creditLimit, c.currencyCode || "INR") : "—",
    holder: !c.currentHolder ? (
      <span className="text-xs text-gray-500">With Finance</span>
    ) : issueStartsLater(c.currentHolder) ? (
      <div className="leading-tight">
        <span className="text-xs text-gray-500">With Finance</span>
        <span className="block text-[11px] text-violet-700">
          Scheduled for {c.currentHolder.employeeName || c.currentHolder.employeeId} from {formatCardDate(c.currentHolder.assignedFrom)}
        </span>
      </div>
    ) : (
      `${c.currentHolder.employeeName || c.currentHolder.employeeId}${c.currentHolder.employeeName ? ` (${c.currentHolder.employeeId})` : ""}`
    ),
    status: <StatusBadge label={CARD_STATUS_LABEL[c.status] || c.status} size="sm" />,
    actions: (
      <div className="flex items-center justify-center">
        <Button type="button" variant="link" size="icon"
          title={c.status === "CLOSED" ? "A cancelled card can no longer be edited" : "Edit card"}
          aria-label={`Edit card ${c.nickname}`}
          className={`${iconButton} text-blue-600 hover:bg-blue-50 hover:text-blue-800 disabled:opacity-40`}
          onClick={() => setCardForm(c)} disabled={c.status === "CLOSED"}>
          <Pencil size={16} />
        </Button>
      </div>
    ),
  }));

  const onConfigurations = activeTab === "configurations";
  const tableLoading = onConfigurations ? loading : cardsLoading || !cardsLoaded;
  const tableRows = onConfigurations ? profileRows : cardRows;

  return (
    <div className="space-y-4">
      <Breadcrumb
        items={[
          { label: "Expense Management", to: "/expense-management/dashboard" },
          { label: "Masters", to: "/expense-management/masters/expense-categories" },
          { label: "Card Configuration" },
        ]}
      />

      <div className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-[#0a174e]">Card Configuration</h1>
          <p className="mt-1 text-sm text-gray-500">
            Configure the corporate card types, banks, networks, currency and cost center. Cards are onboarded from an active configuration.
          </p>
        </div>
        {canManage && (activeTab === "networks" ? (
          <Button onClick={() => setNetworkForm({})} variant="primary" size="medium" className="w-full whitespace-nowrap shadow-sm sm:w-auto">
            <Plus size={16} />
            Add Network
          </Button>
        ) : activeTab === "banks" ? (
          <Button onClick={() => setBankForm({})} variant="primary" size="medium" className="w-full whitespace-nowrap shadow-sm sm:w-auto">
            <Plus size={16} />
            Add Bank
          </Button>
        ) : onConfigurations ? (
          <Button onClick={() => setEditing({})} variant="primary" size="medium" className="w-full whitespace-nowrap shadow-sm sm:w-auto">
            <Plus size={16} />
            Add Card Configuration
          </Button>
        ) : (
          <Button onClick={() => setCardForm({})} variant="primary" size="medium" className="w-full whitespace-nowrap shadow-sm sm:w-auto">
            <Plus size={16} />
            Create Corporate Card
          </Button>
        ))}
      </div>

      {/* Tabs (same look as Cost Center Management) */}
      <div className="flex items-center justify-between rounded-xl border-b border-gray-200 bg-white p-2 shadow-sm">
        <div className="flex space-x-1 rounded-lg bg-gray-50 p-1" role="tablist" aria-label="Card configuration">
          {TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeTab === key}
              onClick={() => setActiveTab(key)}
              className={`flex items-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition ${
                activeTab === key ? "border-gray-200 bg-white text-blue-600 shadow-sm" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
              }`}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === "networks" ? (
        <NetworksTab canManage={canManage} networkForm={networkForm} setNetworkForm={setNetworkForm} />
      ) : activeTab === "banks" ? (
        <BanksTab canManage={canManage} bankForm={bankForm} setBankForm={setBankForm} />
      ) : (
      <>
      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-4" data-config-kpis>
        {onConfigurations ? (
          <>
            <KpiCard icon={Layers} label="Total Configurations" value={profiles.length} box="bg-blue-50 text-blue-600" />
            <KpiCard icon={CheckCircle2} label="Active Configurations" value={activeCount} box="bg-green-50 text-green-600" valueTone="text-green-600" />
            <KpiCard icon={XCircle} label="Inactive Configurations" value={profiles.length - activeCount} box="bg-red-50 text-red-600" valueTone="text-red-500" />
          </>
        ) : (
          <>
            <KpiCard icon={CreditCard} label="Total Cards" value={cards.length} box="bg-blue-50 text-blue-600" />
            <KpiCard icon={Landmark} label="With Finance" value={withFinance} box="bg-green-50 text-green-600" valueTone="text-green-600" />
            <KpiCard icon={UserCheck} label="With Employees" value={heldCards} box="bg-indigo-50 text-indigo-600" valueTone="text-indigo-600" />
            <KpiCard icon={Ban} label="Deactivated / Cancelled" value={cards.length - activeCards} box="bg-red-50 text-red-600" valueTone="text-red-500" />
          </>
        )}
      </div>

      {/* Search & filters */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        {onConfigurations ? (
          <>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
              <div className="lg:col-span-2">
                <label className="mb-1 block text-sm font-medium text-gray-700">Search</label>
                <SearchInput key="profile-search" value={search} onSearch={setSearch} placeholder="Search by configuration name, bank, network or cost center..." />
              </div>
              <FormSelect label="Card Type" name="typeFilter" value={typeFilter} options={TYPE_FILTERS} onChange={(e) => setTypeFilter(e.target.value)} />
              <FormSelect label="Status" name="statusFilter" value={statusFilter} options={PROFILE_STATUS_FILTERS} onChange={(e) => setStatusFilter(e.target.value)} />
            </div>
            <div className="mt-3 flex justify-end">
              <Button type="button" variant="outline" size="small" onClick={clearProfileFilters}>Clear Filters</Button>
            </div>
          </>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
              <div className="lg:col-span-2">
                <label className="mb-1 block text-sm font-medium text-gray-700">Search</label>
                <SearchInput key="card-search" value={cardSearch} onSearch={setCardSearch} placeholder="Search by card nickname, last 4 digits, bank or cardholder..." />
              </div>
              <FormSelect label="Configuration" name="cardProfileFilter" value={cardProfileFilter} options={cardProfileOptions} onChange={(e) => setCardProfileFilter(e.target.value)} />
              <FormSelect label="Network" name="cardNetworkFilter" value={cardNetworkFilter} options={networkFilters} onChange={(e) => setCardNetworkFilter(e.target.value)} />
              <FormSelect label="Status" name="cardStatusFilter" value={cardStatusFilter} options={CARD_STATUS_FILTERS} onChange={(e) => setCardStatusFilter(e.target.value)} />
            </div>
            <div className="mt-3 flex justify-end">
              <Button type="button" variant="outline" size="small" onClick={clearCardFilters}>Clear Filters</Button>
            </div>
          </>
        )}
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        {tableLoading ? (
          <div className="py-16">
            <LoadingSpinner text={onConfigurations ? "Loading card configurations..." : "Loading corporate cards..."} />
          </div>
        ) : tableRows.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <CreditCard className="mb-3 h-10 w-10 text-gray-300" />
            <h2 className="text-sm font-semibold text-gray-700">{onConfigurations ? "No card configurations found" : "No corporate cards found"}</h2>
            <p className="mt-1 max-w-sm text-xs text-gray-400">
              {(onConfigurations ? profiles.length : cards.length)
                ? "Nothing matches the search or filters."
                : onConfigurations
                  ? "Add a configuration for each kind of corporate card, e.g. “HDFC Corporate Visa – Pooled”."
                  : "No cards are onboarded yet. Onboard them on the Corporate Cards page."}
            </p>
          </div>
        ) : (
          <div className="w-full overflow-x-auto rounded-lg">
            {onConfigurations
              ? <GenericTable headers={profileHeaders} rows={profileRows} columns={profileColumns} />
              : <GenericTable headers={cardHeaders} rows={cardRows} columns={cardColumns} />}
          </div>
        )}
      </div>
      </>
      )}

      {editing && (
        <ProfileFormModal
          profile={editing.profileId ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
            setCardsLoaded(false);
          }}
        />
      )}

      {cardForm && (
        <CardFormModal
          card={cardForm.cardId ? cardForm : null}
          onClose={() => setCardForm(null)}
          onSaved={() => {
            setCardForm(null);
            loadCards();
            load(); // card counts per configuration
          }}
        />
      )}

      <ConfirmationModal
        isOpen={!!toDelete}
        onCancel={() => setToDelete(null)}
        onConfirm={confirmDelete}
        title="Delete card configuration"
        message={toDelete ? `Delete "${toDelete.name}"? No card uses it, so nothing else changes.` : ""}
        confirmText="Delete"
        isLoading={busy}
      />
    </div>
  );
}

// ------------------------------------------------------------------ Banks tab

const BANK_STATUS_FILTERS = PROFILE_STATUS_FILTERS;

/** Banks tab: the bank master. Configurations and cards pick their issuing bank from the active banks here. */
function BanksTab({ canManage, bankForm, setBankForm }) {
  const [banks, setBanks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [toDelete, setToDelete] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const data = await cardBankApi.list();
      setBanks(Array.isArray(data) ? data : []);
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not load banks."), "error");
      setBanks([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return banks.filter((b) => (!status || (status === "active") === !!b.active) && matches(q, [b.bankName, b.bankCode]));
  }, [banks, search, status]);

  const active = banks.filter((b) => b.active).length;
  const inUse = banks.filter((b) => b.configurationCount + b.cardCount > 0).length;

  const toggle = async (b) => {
    try {
      setBusy(true);
      await cardBankApi.setActive(b.bankId, !b.active);
      showStatusToast(b.active ? `${b.bankName} deactivated. Its configurations and cards keep it.` : `${b.bankName} activated.`, "success");
      await load();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not change the status."), "error", 8000);
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    try {
      setBusy(true);
      await cardBankApi.remove(toDelete.bankId);
      showStatusToast(`${toDelete.bankName} deleted.`, "success");
      setToDelete(null);
      await load();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not delete the bank."), "error", 8000);
    } finally {
      setBusy(false);
    }
  };

  const headers = ["S.No", "Bank Name", "Bank Code", "Configurations", "Cards", "Status"];
  const columns = ["serial", "name", "code", "configurations", "cards", "status"];
  if (canManage) {
    headers.push("Actions");
    columns.push("actions");
  }
  const rows = shown.map((b, i) => {
    const used = b.configurationCount + b.cardCount;
    return {
      serial: String(i + 1),
      name: <span className="font-semibold text-gray-900">{b.bankName}</span>,
      code: b.bankCode ? <span className="font-mono text-xs text-gray-700">{b.bankCode}</span> : "—",
      configurations: b.configurationCount ?? 0,
      cards: b.cardCount ?? 0,
      status: <StatusBadge label={b.active ? "Active" : "Inactive"} size="sm" />,
      actions: (
        <div className="flex items-center justify-center gap-1">
          <Button type="button" variant="link" size="icon" title="Edit bank" aria-label={`Edit ${b.bankName}`}
            className={`${iconButton} text-blue-600 hover:bg-blue-50 hover:text-blue-800`} onClick={() => setBankForm(b)} disabled={busy}>
            <Pencil size={16} />
          </Button>
          <Button type="button" variant="link" size="icon"
            title={b.active ? "Deactivate: it can no longer be chosen; existing configurations and cards keep it" : "Activate"}
            aria-label={`${b.active ? "Deactivate" : "Activate"} ${b.bankName}`}
            className={`${iconButton} ${b.active ? "text-amber-600 hover:bg-amber-50" : "text-emerald-600 hover:bg-emerald-50"}`}
            onClick={() => toggle(b)} disabled={busy}>
            <Power size={16} />
          </Button>
          <Button type="button" variant="link" size="icon"
            title={used > 0 ? "In use: deactivate it instead" : "Delete bank"} aria-label={`Delete ${b.bankName}`}
            className={`${iconButton} text-red-600 hover:bg-red-50 hover:text-red-800 disabled:opacity-40`}
            onClick={() => setToDelete(b)} disabled={busy || used > 0}>
            <Trash2 size={16} />
          </Button>
        </div>
      ),
    };
  });

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-4" data-bank-kpis>
        <KpiCard icon={Landmark} label="Total Banks" value={banks.length} box="bg-blue-50 text-blue-600" />
        <KpiCard icon={CheckCircle2} label="Active Banks" value={active} box="bg-green-50 text-green-600" valueTone="text-green-600" />
        <KpiCard icon={XCircle} label="Inactive Banks" value={banks.length - active} box="bg-red-50 text-red-600" valueTone="text-red-500" />
        <KpiCard icon={CreditCard} label="Banks In Use" value={inUse} box="bg-indigo-50 text-indigo-600" valueTone="text-indigo-600" />
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
          <div className="lg:col-span-3">
            <label className="mb-1 block text-sm font-medium text-gray-700">Search</label>
            <SearchInput key="bank-search" value={search} onSearch={setSearch} placeholder="Search by bank name or code..." />
          </div>
          <FormSelect label="Status" name="bankStatusFilter" value={status} options={BANK_STATUS_FILTERS} onChange={(e) => setStatus(e.target.value)} />
        </div>
        <div className="mt-3 flex justify-end">
          <Button type="button" variant="outline" size="small" onClick={() => { setSearch(""); setStatus(""); }}>Clear Filters</Button>
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        {loading ? (
          <div className="py-16"><LoadingSpinner text="Loading banks..." /></div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Landmark className="mb-3 h-10 w-10 text-gray-300" />
            <h2 className="text-sm font-semibold text-gray-700">No banks found</h2>
            <p className="mt-1 max-w-sm text-xs text-gray-400">
              {banks.length ? "Nothing matches the search or filters." : "Add the banks that issue your corporate cards."}
            </p>
          </div>
        ) : (
          <div className="w-full overflow-x-auto rounded-lg">
            <GenericTable headers={headers} rows={rows} columns={columns} />
          </div>
        )}
      </div>

      {bankForm && (
        <BankFormModal
          bank={bankForm.bankId ? bankForm : null}
          onClose={() => setBankForm(null)}
          onSaved={() => {
            setBankForm(null);
            load();
          }}
        />
      )}

      <ConfirmationModal
        isOpen={!!toDelete}
        onCancel={() => setToDelete(null)}
        onConfirm={confirmDelete}
        title="Delete bank"
        message={toDelete ? `Delete ${toDelete.bankName}? No configuration or card uses it.` : ""}
        confirmText="Delete"
        isLoading={busy}
      />
    </>
  );
}

// ------------------------------------------------------------------ Networks tab

/** Networks tab: the card network master. Configurations and cards pick their network from the active ones here. */
function NetworksTab({ canManage, networkForm, setNetworkForm }) {
  const [networks, setNetworks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [toDelete, setToDelete] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const data = await cardNetworkApi.list();
      setNetworks(Array.isArray(data) ? data : []);
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not load networks."), "error");
      setNetworks([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // After a change, reload this list and the shared copy every form and table uses for names.
  const reload = async () => {
    await load();
    loadCardNetworks(true);
  };

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return networks.filter((n) => (!status || (status === "active") === !!n.active) && matches(q, [n.networkName, n.networkCode]));
  }, [networks, search, status]);

  const active = networks.filter((n) => n.active).length;
  const inUse = networks.filter((n) => n.configurationCount + n.cardCount > 0).length;

  const toggle = async (n) => {
    try {
      setBusy(true);
      await cardNetworkApi.setActive(n.networkId, !n.active);
      showStatusToast(n.active ? `${n.networkName} deactivated. Its configurations and cards keep it.` : `${n.networkName} activated.`, "success");
      await reload();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not change the status."), "error", 8000);
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    try {
      setBusy(true);
      await cardNetworkApi.remove(toDelete.networkId);
      showStatusToast(`${toDelete.networkName} deleted.`, "success");
      setToDelete(null);
      await reload();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not delete the network."), "error", 8000);
    } finally {
      setBusy(false);
    }
  };

  const headers = ["S.No", "Network Name", "Network Code", "Configurations", "Cards", "Status"];
  const columns = ["serial", "name", "code", "configurations", "cards", "status"];
  if (canManage) {
    headers.push("Actions");
    columns.push("actions");
  }
  const rows = shown.map((n, i) => {
    const used = n.configurationCount + n.cardCount;
    return {
      serial: String(i + 1),
      name: <span className="font-semibold text-gray-900">{n.networkName}</span>,
      code: <span className="font-mono text-xs text-gray-700">{n.networkCode}</span>,
      configurations: n.configurationCount ?? 0,
      cards: n.cardCount ?? 0,
      status: <StatusBadge label={n.active ? "Active" : "Inactive"} size="sm" />,
      actions: (
        <div className="flex items-center justify-center gap-1">
          <Button type="button" variant="link" size="icon" title="Edit network" aria-label={`Edit ${n.networkName}`}
            className={`${iconButton} text-blue-600 hover:bg-blue-50 hover:text-blue-800`} onClick={() => setNetworkForm(n)} disabled={busy}>
            <Pencil size={16} />
          </Button>
          <Button type="button" variant="link" size="icon"
            title={n.active ? "Deactivate: it can no longer be chosen; existing configurations and cards keep it" : "Activate"}
            aria-label={`${n.active ? "Deactivate" : "Activate"} ${n.networkName}`}
            className={`${iconButton} ${n.active ? "text-amber-600 hover:bg-amber-50" : "text-emerald-600 hover:bg-emerald-50"}`}
            onClick={() => toggle(n)} disabled={busy}>
            <Power size={16} />
          </Button>
          <Button type="button" variant="link" size="icon"
            title={used > 0 ? "In use: deactivate it instead" : "Delete network"} aria-label={`Delete ${n.networkName}`}
            className={`${iconButton} text-red-600 hover:bg-red-50 hover:text-red-800 disabled:opacity-40`}
            onClick={() => setToDelete(n)} disabled={busy || used > 0}>
            <Trash2 size={16} />
          </Button>
        </div>
      ),
    };
  });

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-4" data-network-kpis>
        <KpiCard icon={Network} label="Total Networks" value={networks.length} box="bg-blue-50 text-blue-600" />
        <KpiCard icon={CheckCircle2} label="Active Networks" value={active} box="bg-green-50 text-green-600" valueTone="text-green-600" />
        <KpiCard icon={XCircle} label="Inactive Networks" value={networks.length - active} box="bg-red-50 text-red-600" valueTone="text-red-500" />
        <KpiCard icon={CreditCard} label="Networks In Use" value={inUse} box="bg-indigo-50 text-indigo-600" valueTone="text-indigo-600" />
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
          <div className="lg:col-span-3">
            <label className="mb-1 block text-sm font-medium text-gray-700">Search</label>
            <SearchInput key="network-search" value={search} onSearch={setSearch} placeholder="Search by network name or code..." />
          </div>
          <FormSelect label="Status" name="networkStatusFilter" value={status} options={BANK_STATUS_FILTERS} onChange={(e) => setStatus(e.target.value)} />
        </div>
        <div className="mt-3 flex justify-end">
          <Button type="button" variant="outline" size="small" onClick={() => { setSearch(""); setStatus(""); }}>Clear Filters</Button>
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        {loading ? (
          <div className="py-16"><LoadingSpinner text="Loading networks..." /></div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Network className="mb-3 h-10 w-10 text-gray-300" />
            <h2 className="text-sm font-semibold text-gray-700">No networks found</h2>
            <p className="mt-1 max-w-sm text-xs text-gray-400">
              {networks.length ? "Nothing matches the search or filters." : "Add the card networks your cards run on, e.g. Visa."}
            </p>
          </div>
        ) : (
          <div className="w-full overflow-x-auto rounded-lg">
            <GenericTable headers={headers} rows={rows} columns={columns} />
          </div>
        )}
      </div>

      {networkForm && (
        <NetworkFormModal
          network={networkForm.networkId ? networkForm : null}
          onClose={() => setNetworkForm(null)}
          onSaved={() => {
            setNetworkForm(null);
            reload();
          }}
        />
      )}

      <ConfirmationModal
        isOpen={!!toDelete}
        onCancel={() => setToDelete(null)}
        onConfirm={confirmDelete}
        title="Delete network"
        message={toDelete ? `Delete ${toDelete.networkName}? No configuration or card uses it.` : ""}
        confirmText="Delete"
        isLoading={busy}
      />
    </>
  );
}

function NetworkFormModal({ network, onClose, onSaved }) {
  const editing = !!network;
  const [code, setCode] = useState(network?.networkCode || "");
  const [name, setName] = useState(network?.networkName || "");
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const submit = async (ev) => {
    ev.preventDefault();
    const e = {};
    if (!code.trim()) e.code = "Network code is required, e.g. VISA.";
    else if (!/^[A-Za-z0-9_-]+$/.test(code.trim())) e.code = "Letters, digits, - or _ only.";
    if (!name.trim()) e.name = "Network name is required, e.g. Visa.";
    setErrors(e);
    if (Object.keys(e).length) return;
    const payload = { networkCode: code.trim().toUpperCase(), networkName: name.trim() };
    try {
      setSubmitting(true);
      if (editing) await cardNetworkApi.update(network.networkId, payload);
      else await cardNetworkApi.create(payload);
      showStatusToast(editing ? "Network updated." : "Network added.", "success");
      onSaved();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not save the network."), "error", 8000);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={editing ? "Edit network" : "Add network"}
      subtitle={editing ? "The code is stored on cards, so only the name can change." : "A card network, e.g. Visa or RuPay."}
      size="md"
      closeOnBackdrop={false}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting} className="w-full sm:w-auto">Cancel</Button>
          <Button type="submit" form="card-network-form" variant="primary" loading={submitting} loadingText="Saving..." disabled={submitting} className="w-full sm:w-auto">
            {editing ? "Save changes" : "Add network"}
          </Button>
        </div>
      }
    >
      <form id="card-network-form" onSubmit={submit} className="space-y-4 py-2">
        <FormInput label="Network code" name="networkCode" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} requiredMark
          error={errors.code} placeholder="e.g. VISA" maxLength={20} disabled={submitting || editing} />
        <FormInput label="Network name" name="networkName" value={name} onChange={(e) => setName(e.target.value)} requiredMark
          error={errors.name} placeholder="e.g. Visa" maxLength={100} disabled={submitting} />
      </form>
    </Modal>
  );
}

function BankFormModal({ bank, onClose, onSaved }) {
  const editing = !!bank;
  const [name, setName] = useState(bank?.bankName || "");
  const [code, setCode] = useState(bank?.bankCode || "");
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const used = editing ? bank.configurationCount + bank.cardCount : 0;

  const submit = async (ev) => {
    ev.preventDefault();
    const e = {};
    if (!name.trim()) e.name = "Bank name is required, e.g. “HDFC Bank”.";
    if (code && !/^[A-Za-z0-9_-]+$/.test(code.trim())) e.code = "Letters, digits, - or _ only.";
    setErrors(e);
    if (Object.keys(e).length) return;
    const payload = { bankName: name.trim(), bankCode: code.trim() || null };
    try {
      setSubmitting(true);
      if (editing) await cardBankApi.update(bank.bankId, payload);
      else await cardBankApi.create(payload);
      showStatusToast(editing ? "Bank updated." : "Bank added.", "success");
      onSaved();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not save the bank."), "error", 8000);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={editing ? "Edit bank" : "Add bank"}
      subtitle={editing && used ? `Renaming also renames it on ${bank.configurationCount} configuration(s) and ${bank.cardCount} card(s).` : "A bank that issues corporate cards."}
      size="md"
      closeOnBackdrop={false}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting} className="w-full sm:w-auto">Cancel</Button>
          <Button type="submit" form="card-bank-form" variant="primary" loading={submitting} loadingText="Saving..." disabled={submitting} className="w-full sm:w-auto">
            {editing ? "Save changes" : "Add bank"}
          </Button>
        </div>
      }
    >
      <form id="card-bank-form" onSubmit={submit} className="space-y-4 py-2">
        <FormInput label="Bank name" name="bankName" value={name} onChange={(e) => setName(e.target.value)} requiredMark error={errors.name}
          placeholder="e.g. HDFC Bank" maxLength={100} disabled={submitting} />
        <FormInput label="Bank code (optional)" name="bankCode" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} error={errors.code}
          placeholder="e.g. HDFC" maxLength={20} disabled={submitting} />
      </form>
    </Modal>
  );
}

function ProfileFormModal({ profile, onClose, onSaved }) {
  const editing = !!profile;
  const [form, setForm] = useState(() =>
    profile
      ? {
          name: profile.name || "",
          cardType: profile.cardType || "SHARED_POOL",
          network: profile.network || "VISA",
          issuingBank: profile.issuingBank || "",
          currencyId: profile.currencyId || "",
          costCenterId: profile.costCenterId || "",
          defaultCreditLimit: profile.defaultCreditLimit != null ? String(profile.defaultCreditLimit) : "",
          notes: profile.notes || "",
        }
      : EMPTY_FORM
  );
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [currencies, setCurrencies] = useState([]);
  const [costCenters, setCostCenters] = useState([]);
  const [banks, setBanks] = useState([]);
  const networks = useCardNetworks();
  const ccDepartments = useCostCenterDepartments();

  useEffect(() => {
    cardBankApi.list({ activeOnly: true }).then((d) => setBanks(Array.isArray(d) ? d : [])).catch(() => setBanks([]));
    lookupService.getActiveCurrencies().then(setCurrencies).catch(() => setCurrencies([]));
    lookupService.getActiveCostCenters().then(setCostCenters).catch(() => setCostCenters([]));
  }, []);

  // A saved currency / cost center stays selectable even if it has since been made inactive in its master.
  const currencyOptions = useMemo(() => {
    const options = currencies.map((c) => ({ value: c.currencyId, label: `${c.currencyCode}${c.currencyName ? ` · ${c.currencyName}` : ""}` }));
    if (profile?.currencyId && !options.some((o) => o.value === profile.currencyId)) {
      options.push({ value: profile.currencyId, label: `${profile.currencyCode} (inactive)` });
    }
    return [{ value: "", label: "Not set" }, ...options];
  }, [currencies, profile]);

  const costCenterOptions = useMemo(() => {
    const options = costCenters.map((c) => ({
      value: c.costCenterId,
      label: costCenterLabel(c, ccDepartments[c.costCenterId]),
    }));
    if (profile?.costCenterId && !options.some((o) => o.value === profile.costCenterId)) {
      options.push({ value: profile.costCenterId, label: `${[profile.costCenterCode, profile.costCenterName].filter(Boolean).join(" · ")} (inactive)` });
    }
    const notFixed = form.cardType === "INDIVIDUAL" ? "Not fixed (cardholder's department)" : "Not fixed (trip's cost center)";
    return [{ value: "", label: notFixed }, ...options];
  }, [costCenters, profile, ccDepartments, form.cardType]);

  const set = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: "" }));
  };
  const onInput = (e) => set(e.target.name, e.target.value);

  // Suggested name: Bank + Network + Card type (+ cost center), e.g. "HDFC Visa – Pooled – Eng".
  // A new configuration follows the suggestion until the name is typed by hand; after that (and
  // for an existing configuration) it is only offered as a "Suggested" link.
  const suggestedName = useMemo(
    () => suggestConfigurationName({ form, banks, networks, costCenters }),
    [form, banks, networks, costCenters]
  );
  const [nameEdited, setNameEdited] = useState(editing);
  useEffect(() => {
    if (!nameEdited && suggestedName && form.name !== suggestedName) {
      setForm((prev) => ({ ...prev, name: suggestedName }));
      setErrors((prev) => (prev.name ? { ...prev, name: "" } : prev));
    }
  }, [nameEdited, suggestedName, form.name]);
  const onNameInput = (e) => {
    setNameEdited(true);
    onInput(e);
  };
  const useSuggestedName = () => {
    setNameEdited(false);
    set("name", suggestedName);
  };

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = "Configuration name is required, e.g. “HDFC Corporate Visa – Pooled”.";
    if (!form.issuingBank.trim()) e.issuingBank = "Choose the issuing bank.";
    if (!form.network) e.network = "Choose the card network.";
    if (form.defaultCreditLimit && !(Number(form.defaultCreditLimit) > 0)) e.defaultCreditLimit = "Default limit must be greater than 0.";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    if (!validate()) return;
    const payload = {
      name: form.name.trim(),
      cardType: form.cardType,
      network: form.network,
      issuingBank: form.issuingBank.trim(),
      currencyId: form.currencyId || null,
      // A named card bills the cardholder's home cost center, so it never carries one.
      costCenterId: form.costCenterId || null,
      defaultCreditLimit: form.defaultCreditLimit ? Number(form.defaultCreditLimit) : null,
      notes: form.notes.trim() || null,
    };
    try {
      setSubmitting(true);
      if (editing) await cardProfileApi.update(profile.profileId, payload);
      else await cardProfileApi.create(payload);
      showStatusToast(editing ? "Card configuration updated." : "Card configuration added.", "success");
      onSaved();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not save the card configuration."), "error", 8000);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={editing ? "Edit card configuration" : "Add card configuration"}
      subtitle={editing ? `${profile.name}${profile.cardCount ? ` · used by ${profile.cardCount} card(s); changes apply to cards onboarded or edited from now on` : ""}` : "A kind of corporate card the company holds."}
      size="3xl"
      fullScreenMobile
      closeOnBackdrop={false}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting} className="w-full sm:w-auto">Cancel</Button>
          <Button type="submit" form="card-profile-form" variant="primary" loading={submitting} loadingText="Saving..." disabled={submitting} className="w-full sm:w-auto">
            {editing ? "Save changes" : "Add configuration"}
          </Button>
        </div>
      }
    >
      <form id="card-profile-form" onSubmit={submit} className="space-y-6 py-2">
        {/* Card details */}
        <section className="space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Card details</h3>
          <div>
            <FormInput label="Configuration name" name="name" labelClassName="block text-sm font-medium text-gray-700" value={form.name} onChange={onNameInput} requiredMark error={errors.name}
              placeholder="e.g. HDFC Visa – Pooled" maxLength={100} disabled={submitting} />
            {suggestedName && form.name !== suggestedName ? (
              <p className="mt-1 text-xs text-gray-500">
                Suggested:{" "}
                <button type="button" onClick={useSuggestedName} disabled={submitting}
                  className="font-medium text-[#0A0082] underline-offset-2 hover:underline">
                  {suggestedName}
                </button>
              </p>
            ) : !nameEdited && suggestedName ? (
              <p className="mt-1 text-xs text-gray-500">Filled from the bank, network, card type and cost center — you can edit it.</p>
            ) : (
              <p className="mt-1 text-xs text-gray-500">Pick the bank and network below to get a suggested name.</p>
            )}
          </div>

          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-gray-700">Card type <span className="text-red-500">*</span></legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {CARD_TYPES.map((t) => {
                const selected = form.cardType === t.value;
                return (
                  <label
                    key={t.value}
                    title={t.hint}
                    className={`flex h-full cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-3 transition ${
                      selected ? "border-[#0A0082] bg-indigo-50/60 ring-1 ring-[#0A0082]" : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
                    }`}
                  >
                    <input type="radio" name="cardType" value={t.value} checked={selected} onChange={onInput}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-[#0A0082]" disabled={submitting} />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-gray-800">{t.label}</span>
                      <span className="mt-0.5 block text-xs leading-snug text-gray-500">{TYPE_SHORT_HINT[t.value] || t.hint}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormSelect label="Issuing bank" name="issuingBank" value={form.issuingBank} onChange={onInput} required anchorOptions
              error={errors.issuingBank} placeholder="Select bank" maxVisibleOptions={8}
              options={bankOptions(banks, profile?.issuingBank)} disabled={submitting} />
            <FormSelect label="Network" name="network" value={form.network} onChange={onInput} required anchorOptions
              error={errors.network} placeholder="Select network" options={networkOptions(networks, profile?.network)} disabled={submitting} />
          </div>
        </section>

        {/* Billing defaults */}
        <section className="space-y-4 border-t border-gray-100 pt-5">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Billing defaults</h3>
            <p className="mt-0.5 text-xs text-gray-500">Pre-filled when a card is onboarded from this configuration; can be changed per card.</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <FormSelect label="Currency" name="currencyId" value={form.currencyId} onChange={onInput} anchorOptions
              placeholder="Select currency" options={currencyOptions} disabled={submitting} />
            <FormInput label="Default credit limit" name="defaultCreditLimit" labelClassName="block text-sm font-medium text-gray-700" type="number" min="0" step="0.01"
              value={form.defaultCreditLimit} onChange={onInput} error={errors.defaultCreditLimit} placeholder="e.g. 200000"
              disabled={submitting} onWheel={(e) => e.currentTarget.blur()} />
            <div>
              <FormSelect label="Cost center" name="costCenterId" value={form.costCenterId} onChange={onInput} anchorOptions
                placeholder="Select cost center" options={costCenterOptions} disabled={submitting} />
              <p className="mt-1 text-xs text-gray-500">
                {form.cardType === "INDIVIDUAL"
                  ? "Department the card belongs to; “Not fixed” uses the cardholder's own."
                  : "“Not fixed” charges each trip's cost center."}
              </p>
            </div>
          </div>

          <FormTextArea label="Notes" name="notes" value={form.notes} onChange={onInput} maxLength={500} rows={2} disabled={submitting}
            placeholder="Optional, e.g. Issued under the HDFC corporate agreement" />
        </section>
      </form>
    </Modal>
  );
}
