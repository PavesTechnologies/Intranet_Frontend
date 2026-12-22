import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { name: "Admin" }, hasRole: (roles) => roles.includes("Admin") }),
}));
vi.mock("@/components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));
// The real FormSelect opens an anchored (floating) list that is very slow in jsdom; a native select keeps these
// tests about the page, not the dropdown widget.
vi.mock("@/components/forms/FormSelect", () => ({
  default: ({ label, name, value, onChange, options = [], disabled }) => (
    <label>
      {label || name}
      <select name={name} value={value ?? ""} disabled={disabled} onChange={(e) => onChange({ target: { name, value: e.target.value } })}>
        {!options.some((o) => o.value === "") && <option value="">Select</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  ),
}));
vi.mock("@/pages/expense-management/api/expenseReportsApi", () => ({
  lookupService: {
    getActiveCurrencies: vi.fn(() => Promise.resolve([{ currencyId: "cur-inr", currencyCode: "INR", currencyName: "Indian Rupee" }])),
    getActiveCostCenters: vi.fn(() => Promise.resolve([{ costCenterId: "cc-mkt", costCenterCode: "MKT", costCenterName: "Marketing", departmentUuid: "d-mkt" }])),
  },
}));
// Departments master (Employee Onboarding) for the cost center's department name.
vi.mock("@/api/axiosInstance", () => ({
  default: { get: vi.fn(() => Promise.resolve({ data: [{ department_uuid: "d-mkt", department_name: "Marketing Dept" }] })) },
}));
vi.mock("@/pages/expense-management/api/corporateCardApi", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    cardProfileApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), setActive: vi.fn(), remove: vi.fn() },
    corporateCardApi: { list: vi.fn() },
    cardBankApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), setActive: vi.fn(), remove: vi.fn() },
    cardNetworkApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), setActive: vi.fn(), remove: vi.fn() },
    // The shared network copy: fixed names here instead of a request.
    useCardNetworks: () => NETWORKS,
    networkLabel: (code) => NETWORKS.find((n) => n.networkCode === code)?.networkName || code || "",
    loadCardNetworks: vi.fn(),
  };
});

import CardConfigurationPage from "../CardConfigurationPage";
import { cardBankApi, cardNetworkApi, cardProfileApi, corporateCardApi } from "@/pages/expense-management/api/corporateCardApi";

const NETWORKS = [
  { networkId: "n1", networkCode: "VISA", networkName: "Visa", active: true, configurationCount: 1, cardCount: 3 },
  { networkId: "n2", networkCode: "AMEX", networkName: "American Express", active: true, configurationCount: 1, cardCount: 0 },
  { networkId: "n3", networkCode: "JCB", networkName: "JCB", active: true, configurationCount: 0, cardCount: 0 },
];

const pooled = {
  profileId: "p1", name: "HDFC Corporate Visa – Pooled", cardType: "SHARED_POOL", network: "VISA", issuingBank: "HDFC Bank",
  currencyId: "cur-inr", currencyCode: "INR", costCenterId: "cc-mkt", costCenterCode: "MKT", costCenterName: "Marketing",
  defaultCreditLimit: 200000, active: true, cardCount: 2,
};
const named = {
  profileId: "p2", name: "ICICI Amex – Named", cardType: "INDIVIDUAL", network: "AMEX", issuingBank: "ICICI Bank",
  currencyId: "cur-inr", currencyCode: "INR", defaultCreditLimit: null, active: false, cardCount: 0,
};

const renderPage = () => render(<MemoryRouter><CardConfigurationPage /></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  cardProfileApi.list.mockResolvedValue([pooled, named]);
  cardProfileApi.create.mockResolvedValue({});
  cardProfileApi.setActive.mockResolvedValue({});
  cardBankApi.list.mockResolvedValue([
    { bankId: "b1", bankName: "Axis Bank", bankCode: "AXIS", active: true, configurationCount: 0, cardCount: 0 },
    { bankId: "b2", bankName: "HDFC Bank", bankCode: "HDFC", active: true, configurationCount: 1, cardCount: 2 },
  ]);
  cardBankApi.create.mockResolvedValue({});
  cardNetworkApi.list.mockResolvedValue(NETWORKS);
  cardNetworkApi.create.mockResolvedValue({});
  corporateCardApi.list.mockResolvedValue([
    { cardId: "c1", nickname: "Travel Pool 1", lastFour: "4321", maskedNumber: "•••• 4321", cardType: "SHARED_POOL", network: "VISA",
      issuingBank: "HDFC Bank", currencyCode: "INR", creditLimit: 200000, status: "ACTIVE",
      cardProfile: { profileId: "p1", name: "HDFC Corporate Visa – Pooled" },
      currentHolder: { employeeId: "5100023", employeeName: "Rama Durgam" } },
    { cardId: "c2", nickname: "Old card", lastFour: "9999", maskedNumber: "•••• 9999", cardType: "INDIVIDUAL", network: "RUPAY",
      issuingBank: "SBI Card", status: "BLOCKED", cardProfile: null, currentHolder: null },
    { cardId: "c3", nickname: "Future trip card", lastFour: "1234", maskedNumber: "•••• 1234", cardType: "SHARED_POOL", network: "VISA",
      issuingBank: "HDFC Bank", status: "ACTIVE", cardProfile: null,
      currentHolder: { employeeId: "5100014", employeeName: "Sindhu Yanala", assignedFrom: "2999-01-20" } },
  ]);
});

describe("Card Configuration master", () => {
  it("lists configurations with their masters, card counts and status", async () => {
    renderPage();
    expect(await screen.findByText("HDFC Corporate Visa – Pooled")).toBeInTheDocument();
    expect(screen.getByText("MKT · Marketing")).toBeInTheDocument();
    expect(await screen.findByTitle("Department: Marketing Dept")).toBeInTheDocument();
    expect(screen.queryByText(/Dept:/)).not.toBeInTheDocument();
    expect(screen.getAllByText("Not fixed").length).toBeGreaterThan(0);
    expect(screen.getByText("American Express")).toBeInTheDocument();
    // In use: delete is disabled (deactivate instead); unused: delete allowed.
    expect(screen.getByRole("button", { name: "Delete HDFC Corporate Visa – Pooled" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delete ICICI Amex – Named" })).toBeEnabled();
  });

  it("activates an inactive configuration", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Activate ICICI Amex – Named" }));
    await waitFor(() => expect(cardProfileApi.setActive).toHaveBeenCalledWith("p2", true));
  });

  it("adds a pooled configuration with currency and cost center from the masters", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("HDFC Corporate Visa – Pooled");
    await user.click(screen.getByRole("button", { name: /Add Card Configuration/ }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/Configuration name/), "Axis Visa – Pooled");
    await user.selectOptions(within(dialog).getByLabelText(/Issuing bank/), "Axis Bank");
    await user.selectOptions(within(dialog).getByLabelText(/^Network/), "VISA");
    await user.type(within(dialog).getByLabelText(/Default credit limit/), "50000");
    await user.click(within(dialog).getByRole("button", { name: "Add configuration" }));
    await waitFor(() => expect(cardProfileApi.create).toHaveBeenCalledWith(expect.objectContaining({
      name: "Axis Visa – Pooled", issuingBank: "Axis Bank", cardType: "SHARED_POOL", network: "VISA", defaultCreditLimit: 50000,
    })));
  });

  it("suggests the configuration name from bank, network, type and cost center until it is typed by hand", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("HDFC Corporate Visa – Pooled");
    await user.click(screen.getByRole("button", { name: /Add Card Configuration/ }));
    const dialog = await screen.findByRole("dialog");
    const name = within(dialog).getByLabelText(/Configuration name/);
    await user.selectOptions(within(dialog).getByLabelText(/Issuing bank/), "HDFC Bank");
    await user.selectOptions(within(dialog).getByLabelText(/^Network/), "VISA");
    await waitFor(() => expect(name).toHaveValue("HDFC Visa – Pooled"));
    await user.selectOptions(within(dialog).getByLabelText(/^Cost center/), "cc-mkt");
    await waitFor(() => expect(name).toHaveValue("HDFC Visa – Pooled – MKT"));
    // Typed by hand: the suggestion stops overwriting and is offered instead.
    await user.clear(name);
    await user.type(name, "Marketing events card");
    await user.click(within(dialog).getByLabelText(/Named card/));
    expect(name).toHaveValue("Marketing events card");
    await user.click(within(dialog).getByRole("button", { name: "HDFC Visa – Named – MKT" }));
    expect(name).toHaveValue("HDFC Visa – Named – MKT");
  });

  it("lists every corporate card with its configuration on the second tab", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("HDFC Corporate Visa – Pooled");
    expect(corporateCardApi.list).not.toHaveBeenCalled();
    await user.click(screen.getByRole("tab", { name: /Corporate Cards/ }));
    expect(await screen.findByText("Travel Pool 1")).toBeInTheDocument();
    expect(screen.getByText("Rama Durgam (5100023)")).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getByText("Deactivated")).toBeInTheDocument();
    // Issued from a later date: still with Finance until then, not counted as with an employee.
    expect(screen.getByText(/Scheduled for Sindhu Yanala from/)).toBeInTheDocument();
    const kpis = document.querySelector("[data-config-kpis]");
    expect(within(kpis).getByText("With Finance").nextSibling).toHaveTextContent("1");
    expect(within(kpis).getByText("With Employees").nextSibling).toHaveTextContent("1");
    expect(screen.getAllByText("Not set")).toHaveLength(2);
    // This tab creates cards instead of configurations; it opens the onboard form.
    expect(screen.queryByRole("button", { name: /Add Card Configuration/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Create Corporate Card/ }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Onboard corporate card");
    expect(screen.getByRole("button", { name: "Edit card Travel Pool 1" })).toBeInTheDocument();
  });

  it("manages the bank master on the Banks tab", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("HDFC Corporate Visa – Pooled");
    await user.click(screen.getByRole("tab", { name: /Banks/ }));
    expect(await screen.findByText("Axis Bank")).toBeInTheDocument();
    // In use: delete off; unused: delete allowed.
    expect(screen.getByRole("button", { name: "Delete HDFC Bank" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delete Axis Bank" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /Add Bank/ }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/Bank name/), "Kotak Mahindra Bank");
    await user.type(within(dialog).getByLabelText(/Bank code/), "kotak");
    await user.click(within(dialog).getByRole("button", { name: "Add bank" }));
    await waitFor(() => expect(cardBankApi.create).toHaveBeenCalledWith({ bankName: "Kotak Mahindra Bank", bankCode: "KOTAK" }));
  });

  it("manages the network master on the Networks tab", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("HDFC Corporate Visa – Pooled");
    await user.click(screen.getByRole("tab", { name: /Networks/ }));
    expect(await screen.findByRole("button", { name: "Edit JCB" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete Visa" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delete JCB" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /Add Network/ }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/Network code/), "discover");
    await user.type(within(dialog).getByLabelText(/Network name/), "Discover");
    await user.click(within(dialog).getByRole("button", { name: "Add network" }));
    await waitFor(() => expect(cardNetworkApi.create).toHaveBeenCalledWith({ networkCode: "DISCOVER", networkName: "Discover" }));
  });

  it("asks for the required fields", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("HDFC Corporate Visa – Pooled");
    await user.click(screen.getByRole("button", { name: /Add Card Configuration/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Add configuration" }));
    expect(await within(dialog).findByText(/Configuration name is required/)).toBeInTheDocument();
    expect(cardProfileApi.create).not.toHaveBeenCalled();
  });
});
