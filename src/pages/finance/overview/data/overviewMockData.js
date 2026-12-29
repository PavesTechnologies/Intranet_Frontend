/**
 * ILLUSTRATIVE sample data for the Financial Overview dashboard.
 *
 * Nothing here is a real company, person or financial figure. Records are
 * generated once, at module load, from a fixed seed — so every render and every
 * page reload shows exactly the same numbers. No backend API is called.
 *
 * Shape (all amounts are INR numbers; dates are ISO strings):
 *   arInvoices    — customer invoices with their receipts
 *   arReceipts    — every customer payment (cash in)
 *   apInvoices    — vendor invoices with their payments
 *   apPayments    — every vendor payment (cash out)
 *   expenseClaims — employee expense claims
 *   budgets       — monthly expense budget per department
 *
 * KPI cards, charts and tables all derive from these same records through
 * ./overviewSelectors.js, which is what keeps every total consistent.
 */
import { AS_OF, DATA_START, addDays, diffDays, fyStartYear, monthEnd, monthsBetween } from "./periods";

// ---------------------------------------------------------------------------
// Seeded random source (mulberry32) — deterministic by design.
// ---------------------------------------------------------------------------
function createRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    between: (min, max) => min + next() * (max - min),
    int: (min, max) => Math.floor(min + next() * (max - min + 1)),
    chance: (p) => next() < p,
    pick: (list) => list[Math.floor(next() * list.length)],
    weighted: (entries) => {
      const total = entries.reduce((s, [, w]) => s + w, 0);
      let r = next() * total;
      for (const [value, w] of entries) {
        r -= w;
        if (r <= 0) return value;
      }
      return entries[entries.length - 1][0];
    },
    normal: (mean, sd) => {
      const u = 1 - next();
      const v = next();
      return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
  };
}

const round = (value, step) => Math.round(value / step) * step;
const fyCode = (iso) => {
  const fy = fyStartYear(iso);
  return `${String(fy).slice(2)}${String(fy + 1).slice(2)}`;
};
/** Seasonality index by calendar month (Mar year-end peak, Aug/Dec dip). */
const SEASON = [1.0, 0.97, 1.18, 0.92, 0.96, 1.0, 1.02, 0.9, 1.04, 1.06, 1.08, 0.94];
const season = (iso) => SEASON[Number(iso.slice(5, 7)) - 1];
const growth = (iso) => 1 + 0.011 * monthsBetween(DATA_START, iso).length;
const dayIn = (rng, month) => {
  const last = Number(monthEnd(month).slice(8, 10));
  return `${month.slice(0, 8)}${String(rng.int(1, last)).padStart(2, "0")}`;
};

// ---------------------------------------------------------------------------
// Master data
// ---------------------------------------------------------------------------
export const DEPARTMENTS = [
  "Engineering",
  "Sales",
  "Marketing",
  "Operations",
  "Customer Success",
  "Finance",
  "Human Resources",
  "Administration",
];

/** Payment behaviour: `delay` = average days paid after due date. */
export const CUSTOMERS = [
  { id: "C-1001", name: "Northwind Retail Pvt Ltd", city: "Mumbai", terms: 30, base: 1250000, perMonth: 1.6, delay: 4, sd: 6, partial: 0.08, currency: "INR" },
  { id: "C-1002", name: "Apex Logistics Ltd", city: "Chennai", terms: 45, base: 980000, perMonth: 1.3, delay: 18, sd: 10, partial: 0.15, currency: "INR" },
  { id: "C-1003", name: "Bluepeak Healthcare", city: "Bengaluru", terms: 30, base: 760000, perMonth: 1.2, delay: 2, sd: 4, partial: 0.05, currency: "INR" },
  { id: "C-1004", name: "Crescent Telecom Services", city: "Gurugram", terms: 60, base: 1520000, perMonth: 1.0, delay: 26, sd: 14, partial: 0.2, currency: "INR", badDebt: 0.05 },
  { id: "C-1005", name: "Vertex Manufacturing Co", city: "Pune", terms: 45, base: 640000, perMonth: 1.1, delay: 9, sd: 8, partial: 0.1, currency: "INR" },
  { id: "C-1006", name: "Silverline Pharma Ltd", city: "Hyderabad", terms: 30, base: 880000, perMonth: 1.0, delay: -1, sd: 3, partial: 0.04, currency: "INR" },
  { id: "C-1007", name: "Orbit Fintech Solutions", city: "Singapore", terms: 30, base: 1100000, perMonth: 0.9, delay: 6, sd: 6, partial: 0.06, currency: "USD", fx: 84.2 },
  { id: "C-1008", name: "Meridian Hospitality Group", city: "Goa", terms: 45, base: 420000, perMonth: 1.0, delay: 34, sd: 16, partial: 0.25, currency: "INR", badDebt: 0.06 },
  { id: "C-1009", name: "Greenfield Agro Industries", city: "Indore", terms: 60, base: 520000, perMonth: 0.8, delay: 12, sd: 9, partial: 0.12, currency: "INR" },
  { id: "C-1010", name: "Helix Energy Systems", city: "Ahmedabad", terms: 30, base: 1340000, perMonth: 0.7, delay: 3, sd: 5, partial: 0.05, currency: "INR" },
  { id: "C-1011", name: "Summit EdTech Pvt Ltd", city: "Noida", terms: 30, base: 360000, perMonth: 1.2, delay: 15, sd: 12, partial: 0.14, currency: "INR" },
  { id: "C-1012", name: "Atlas Insurance Brokers", city: "London", terms: 45, base: 900000, perMonth: 0.6, delay: 5, sd: 5, partial: 0.05, currency: "USD", fx: 84.2 },
];

/**
 * Sample projects billed to each customer. An invoice's project is picked in
 * rotation (no random draw), so adding projects leaves every other figure unchanged.
 */
export const CUSTOMER_PROJECTS = {
  "C-1001": ["POS Modernisation", "E-commerce Replatform"],
  "C-1002": ["Fleet Tracking Portal", "Warehouse Automation"],
  "C-1003": ["Patient Records System", "Telehealth App"],
  "C-1004": ["Billing System Upgrade", "Network Monitoring Suite"],
  "C-1005": ["ERP Implementation", "Shop-floor IoT"],
  "C-1006": ["Clinical Trials Portal", "Compliance Reporting"],
  "C-1007": ["Payments Gateway", "KYC Automation"],
  "C-1008": ["Booking Engine", "Guest Loyalty App"],
  "C-1009": ["Supply Chain Dashboard", "Farmer Mobile App"],
  "C-1010": ["Smart Grid Analytics", "Asset Maintenance System"],
  "C-1011": ["Learning Platform", "Exam Proctoring"],
  "C-1012": ["Claims Processing System", "Broker Portal"],
};

/** Every client project, and the teams whose expense claims are charged to one. */
const ALL_CLIENT_PROJECTS = Object.values(CUSTOMER_PROJECTS).flat();
const CLIENT_FACING = new Set(["Engineering", "Sales", "Customer Success", "Operations"]);

/** `fixed` vendors bill one near-constant invoice every month (rent, cloud, etc.). */
export const VENDORS = [
  { id: "V-2001", name: "CloudNest Hosting Pvt Ltd", category: "Cloud & Hosting", department: "Engineering", terms: 30, base: 720000, fixed: true, delay: -2 },
  { id: "V-2002", name: "TechServe IT Solutions", category: "IT Services", department: "Engineering", terms: 45, base: 540000, perMonth: 1.4, delay: 3 },
  { id: "V-2003", name: "Urban Workspace Realty", category: "Rent & Facilities", department: "Administration", terms: 15, base: 1150000, fixed: true, delay: 0 },
  { id: "V-2004", name: "Skyline Facility Services", category: "Rent & Facilities", department: "Administration", terms: 30, base: 310000, fixed: true, delay: 6 },
  { id: "V-2005", name: "DataBridge Analytics", category: "Software Licences", department: "Engineering", terms: 30, base: 260000, perMonth: 0.9, delay: 2 },
  { id: "V-2006", name: "SecureNet Cyber Labs", category: "IT Services", department: "Operations", terms: 45, base: 430000, perMonth: 0.6, delay: 9, disputeProne: true },
  { id: "V-2007", name: "Metro Corporate Travels", category: "Travel", department: "Sales", terms: 15, base: 180000, perMonth: 2.2, delay: 4 },
  { id: "V-2008", name: "BrightPath Consulting LLP", category: "Professional Services", department: "Finance", terms: 30, base: 650000, perMonth: 0.6, delay: 12 },
  { id: "V-2009", name: "NextGen Hardware Traders", category: "Hardware", department: "Operations", terms: 30, base: 390000, perMonth: 0.8, delay: 5, disputeProne: true },
  { id: "V-2010", name: "Spark Digital Marketing", category: "Marketing", department: "Marketing", terms: 30, base: 470000, perMonth: 1.1, delay: 8 },
  { id: "V-2011", name: "LegalEdge Associates", category: "Professional Services", department: "Finance", terms: 30, base: 240000, perMonth: 0.5, delay: 15 },
  { id: "V-2012", name: "PrimeTalent Staffing", category: "Staffing", department: "Human Resources", terms: 30, base: 560000, perMonth: 0.9, delay: 3 },
];

export const EMPLOYEES = [
  ["E-301", "Aarav Mehta", "Engineering"], ["E-302", "Priya Nair", "Engineering"], ["E-303", "Rohan Gupta", "Engineering"],
  ["E-304", "Sneha Reddy", "Engineering"], ["E-305", "Karthik Iyer", "Engineering"], ["E-306", "Vikram Singh", "Sales"],
  ["E-307", "Ananya Sharma", "Sales"], ["E-308", "Rahul Verma", "Sales"], ["E-309", "Neha Kapoor", "Sales"],
  ["E-310", "Arjun Rao", "Sales"], ["E-311", "Ishita Bose", "Marketing"], ["E-312", "Dev Malhotra", "Marketing"],
  ["E-313", "Kavya Menon", "Marketing"], ["E-314", "Siddharth Joshi", "Operations"], ["E-315", "Pooja Desai", "Operations"],
  ["E-316", "Manish Tiwari", "Operations"], ["E-317", "Ritika Saxena", "Customer Success"], ["E-318", "Aditya Kulkarni", "Customer Success"],
  ["E-319", "Meera Pillai", "Customer Success"], ["E-320", "Suresh Babu", "Finance"], ["E-321", "Lakshmi Krishnan", "Finance"],
  ["E-322", "Farhan Qureshi", "Human Resources"], ["E-323", "Divya Agarwal", "Human Resources"], ["E-324", "Nikhil Chawla", "Administration"],
  ["E-325", "Tanvi Shah", "Administration"], ["E-326", "Harish Patil", "Sales"], ["E-327", "Zoya Khan", "Engineering"],
].map(([id, name, department]) => ({ id, name, department }));

export const DEPARTMENT_HEADS = {
  Engineering: "Sanjay Raghavan",
  Sales: "Deepa Menon",
  Marketing: "Alok Banerjee",
  Operations: "Ravi Shankar",
  "Customer Success": "Shalini Gupta",
  Finance: "Prakash Venkat",
  "Human Resources": "Nandini Rao",
  Administration: "Gopal Krishnan",
};

export const EXPENSE_CATEGORIES = [
  { name: "Travel", min: 6000, max: 48000 },
  { name: "Accommodation", min: 4500, max: 36000 },
  { name: "Meals & Entertainment", min: 900, max: 9000 },
  { name: "Client Entertainment", min: 4000, max: 42000 },
  { name: "Local Conveyance", min: 300, max: 3500 },
  { name: "Software & Subscriptions", min: 1500, max: 28000 },
  { name: "Training & Certification", min: 8000, max: 65000 },
  { name: "Office Supplies", min: 500, max: 12000 },
  { name: "Telecom & Internet", min: 600, max: 3000 },
];

/** Which categories each department claims most. */
const DEPT_CATEGORY_WEIGHTS = {
  Engineering: { "Software & Subscriptions": 4, "Training & Certification": 3, Travel: 2, "Telecom & Internet": 2, "Meals & Entertainment": 1 },
  Sales: { Travel: 5, Accommodation: 4, "Client Entertainment": 4, "Local Conveyance": 3, "Meals & Entertainment": 2 },
  Marketing: { Travel: 2, "Client Entertainment": 2, "Software & Subscriptions": 2, "Office Supplies": 1, Accommodation: 1 },
  Operations: { "Local Conveyance": 3, Travel: 2, "Office Supplies": 2, "Telecom & Internet": 1 },
  "Customer Success": { Travel: 3, Accommodation: 2, "Meals & Entertainment": 2, "Local Conveyance": 2 },
  Finance: { "Training & Certification": 2, "Local Conveyance": 1, "Office Supplies": 1, "Meals & Entertainment": 1 },
  "Human Resources": { "Training & Certification": 2, "Meals & Entertainment": 2, "Office Supplies": 1, Travel: 1 },
  Administration: { "Office Supplies": 3, "Local Conveyance": 2, "Telecom & Internet": 2 },
};

/** Only these categories can plausibly carry ₹50,000+ claims. */
const HIGH_VALUE_CATEGORIES = new Set(["Travel", "Accommodation", "Training & Certification", "Client Entertainment", "Software & Subscriptions"]);

const POLICY_RULES = [
  "Exceeds per-diem limit",
  "Missing itemised receipt",
  "Submitted after 30-day window",
  "Possible duplicate claim",
  "Non-preferred vendor used",
];

const PAYMENT_MODES_IN = ["NEFT", "RTGS", "NEFT", "Wire transfer", "Cheque", "UPI"];
const PAYMENT_MODES_OUT = ["NEFT", "RTGS", "NEFT", "NEFT"];

// ---------------------------------------------------------------------------
// Accounts Receivable
// ---------------------------------------------------------------------------
function generateAr() {
  const rng = createRng(20261211);
  const drafts = [];
  for (const month of monthsBetween(DATA_START, AS_OF)) {
    for (const customer of CUSTOMERS) {
      const expected = customer.perMonth * 2 * season(month);
      const count = Math.floor(expected) + (rng.chance(expected % 1) ? 1 : 0);
      for (let i = 0; i < count; i += 1) {
        const invoiceDate = dayIn(rng, month);
        if (invoiceDate > AS_OF) continue;
        const raw = (customer.base / 2) * rng.between(0.55, 1.35) * growth(month);
        let amount;
        let foreignAmount = null;
        if (customer.currency === "USD") {
          foreignAmount = round(raw / customer.fx, 10);
          amount = Math.round(foreignAmount * customer.fx);
        } else {
          amount = round(raw * 1.18, 100); // incl. 18% GST
        }
        drafts.push({ customer, invoiceDate, amount, foreignAmount });
      }
    }
  }
  drafts.sort((a, b) => (a.invoiceDate < b.invoiceDate ? -1 : a.invoiceDate > b.invoiceDate ? 1 : a.customer.id < b.customer.id ? -1 : 1));

  const counters = {};
  const invoices = [];
  const receipts = [];
  for (const d of drafts) {
    const code = fyCode(d.invoiceDate);
    counters[code] = (counters[code] ?? 0) + 1;
    const number = `INV-${code}-${String(counters[code]).padStart(4, "0")}`;
    const { customer } = d;
    const projects = CUSTOMER_PROJECTS[customer.id] ?? ["General services"];
    const project = projects[counters[code] % projects.length];
    const dueDate = addDays(d.invoiceDate, customer.terms);
    const age = diffDays(AS_OF, d.invoiceDate);
    const awaitingApproval = age <= 10 && rng.chance(0.6);
    const approvedDate = awaitingApproval ? null : addDays(d.invoiceDate, rng.int(0, 1));

    const payments = [];
    if (!awaitingApproval && !(customer.badDebt && rng.chance(customer.badDebt))) {
      const payDate = addDays(dueDate, Math.max(Math.round(rng.normal(customer.delay, customer.sd)), -customer.terms + 3));
      const schedule = rng.chance(customer.partial)
        ? [
            [addDays(payDate, -rng.int(5, 15)), round(d.amount * rng.between(0.4, 0.65), 100)],
            [addDays(payDate, rng.int(18, 45)), null],
          ]
        : [[payDate, null]];
      let paid = 0;
      for (const [date, part] of schedule) {
        if (date > AS_OF) break;
        const value = part ?? d.amount - paid;
        paid += value;
        payments.push({ date, amount: value });
      }
    }

    const paidAmount = payments.reduce((s, p) => s + p.amount, 0);
    const balance = d.amount - paidAmount;
    let status;
    if (awaitingApproval) status = "Pending Approval";
    else if (balance <= 0) status = "Paid";
    else if (dueDate < AS_OF) status = "Overdue";
    else if (paidAmount > 0) status = "Partially Paid";
    else status = "Open";

    const invoice = {
      id: number,
      number,
      customerId: customer.id,
      customer: customer.name,
      project,
      city: customer.city,
      currency: customer.currency,
      foreignAmount: d.foreignAmount,
      amount: d.amount,
      invoiceDate: d.invoiceDate,
      dueDate,
      terms: `Net ${customer.terms}`,
      approvedDate,
      payments,
      paidAmount,
      balance: awaitingApproval ? d.amount : balance,
      lastPaymentDate: payments.length ? payments[payments.length - 1].date : null,
      status,
    };
    invoices.push(invoice);
    payments.forEach((p, idx) =>
      receipts.push({
        id: `RCPT-${number.slice(4)}${payments.length > 1 ? `-${idx + 1}` : ""}`,
        date: p.date,
        amount: p.amount,
        invoiceId: number,
        party: customer.name,
        partyId: customer.id,
        mode: rng.pick(PAYMENT_MODES_IN),
      })
    );
  }
  receipts.sort((a, b) => (a.date < b.date ? 1 : -1));
  return { invoices, receipts };
}

// ---------------------------------------------------------------------------
// Accounts Payable
// ---------------------------------------------------------------------------
function generateAp() {
  const rng = createRng(4512);
  const drafts = [];
  for (const month of monthsBetween(DATA_START, AS_OF)) {
    for (const vendor of VENDORS) {
      const count = vendor.fixed ? 1 : Math.floor(vendor.perMonth * season(month)) + (rng.chance((vendor.perMonth * season(month)) % 1) ? 1 : 0);
      for (let i = 0; i < count; i += 1) {
        const invoiceDate = vendor.fixed ? `${month.slice(0, 8)}0${rng.int(1, 5)}` : dayIn(rng, month);
        if (invoiceDate > AS_OF) continue;
        const spread = vendor.fixed ? rng.between(0.97, 1.04) : rng.between(0.5, 1.45);
        drafts.push({ vendor, invoiceDate, amount: round(vendor.base * spread * (vendor.fixed ? 1 : growth(month)) * 1.18, 100) });
      }
    }
  }
  drafts.sort((a, b) => (a.invoiceDate < b.invoiceDate ? -1 : a.invoiceDate > b.invoiceDate ? 1 : a.vendor.id < b.vendor.id ? -1 : 1));

  const counters = {};
  const invoices = [];
  const payments = [];
  for (const d of drafts) {
    const { vendor } = d;
    const code = fyCode(d.invoiceDate);
    counters[code] = (counters[code] ?? 0) + 1;
    const id = `AP-${code}-${String(counters[code]).padStart(5, "0")}`;
    const vendorRef = `${vendor.id.slice(2)}/${code.slice(0, 2)}-${code.slice(2)}/${String(rng.int(100, 999))}`;
    const receivedDate = addDays(d.invoiceDate, rng.int(0, 3));
    const dueDate = addDays(d.invoiceDate, vendor.terms);

    // Processing timeline: capture → OCR review → approval → payment.
    const reviewedDate = addDays(receivedDate, rng.int(1, 5));
    const returned = rng.chance(0.06);
    const approvedDate = addDays(reviewedDate, rng.int(2, 9) + (returned ? rng.int(3, 8) : 0));
    const rejected = rng.chance(0.02);
    const disputed = !rejected && diffDays(AS_OF, d.invoiceDate) <= 100 && rng.chance(vendor.disputeProne ? 0.45 : 0.06);
    const ocrFailed = rng.chance(0.08);

    const invoicePayments = [];
    if (!rejected && !disputed) {
      // Most invoices are paid on or just before the due date; a few vendors run late.
      const target = addDays(dueDate, Math.round(rng.normal(vendor.delay - 5, 4)));
      const payDate = target < addDays(approvedDate, 1) ? addDays(approvedDate, rng.int(1, 3)) : target;
      const schedule = rng.chance(0.06)
        ? [
            [payDate, round(d.amount * rng.between(0.4, 0.6), 100)],
            [addDays(payDate, rng.int(15, 35)), null],
          ]
        : [[payDate, null]];
      let paid = 0;
      for (const [date, part] of schedule) {
        if (date > AS_OF) break;
        const value = part ?? d.amount - paid;
        paid += value;
        invoicePayments.push({ date, amount: value });
      }
    }
    const paidAmount = invoicePayments.reduce((s, p) => s + p.amount, 0);
    const balance = d.amount - paidAmount;

    let status;
    let exception = null;
    if (AS_OF < reviewedDate) {
      status = ocrFailed ? "OCR Failed" : "OCR Review Pending";
      if (ocrFailed) exception = "Document could not be read — re-upload or key in manually";
    } else if (rejected && AS_OF >= approvedDate) {
      status = "Rejected";
    } else if (AS_OF < approvedDate) {
      status = returned && diffDays(AS_OF, reviewedDate) <= 5 ? "Returned for Review" : "Pending Approval";
      if (status === "Returned for Review") exception = "Returned by approver — PO amount mismatch";
    } else if (disputed) {
      status = "Disputed";
      exception = rng.pick(["Quantity billed exceeds goods received", "Rate differs from PO", "Duplicate of an earlier invoice"]);
    } else if (balance <= 0) {
      status = "Paid";
    } else if (paidAmount > 0) {
      status = "Partially Paid";
    } else if (diffDays(dueDate, AS_OF) <= 10) {
      status = "Ready for Payment";
    } else {
      status = "Approved";
    }

    // Liability is recognised once an invoice is approved (Disputed stays on the books).
    const recognised = ["Approved", "Ready for Payment", "Partially Paid", "Paid", "Disputed"].includes(status);
    invoices.push({
      id,
      number: id,
      vendorRef,
      vendorId: vendor.id,
      vendor: vendor.name,
      project: `Internal · ${vendor.department}`,
      category: vendor.category,
      department: vendor.department,
      currency: "INR",
      amount: d.amount,
      invoiceDate: d.invoiceDate,
      receivedDate,
      dueDate,
      terms: `Net ${vendor.terms}`,
      approvedDate: recognised ? approvedDate : null,
      // When the approve/reject decision was taken (null while still in the queue).
      decisionDate: recognised || status === "Rejected" ? approvedDate : null,
      payments: invoicePayments,
      paidAmount,
      balance: recognised ? balance : d.amount,
      recognised,
      lastPaymentDate: invoicePayments.length ? invoicePayments[invoicePayments.length - 1].date : null,
      status,
      exception,
    });
    invoicePayments.forEach((p, idx) =>
      payments.push({
        id: `PAY-${id.slice(3)}${invoicePayments.length > 1 ? `-${idx + 1}` : ""}`,
        date: p.date,
        amount: p.amount,
        invoiceId: id,
        party: vendor.name,
        partyId: vendor.id,
        department: vendor.department,
        mode: rng.pick(PAYMENT_MODES_OUT),
      })
    );
  }
  payments.sort((a, b) => (a.date < b.date ? 1 : -1));
  return { invoices, payments };
}

// ---------------------------------------------------------------------------
// Expense Management
// ---------------------------------------------------------------------------
function generateExpenses() {
  const rng = createRng(77031);
  const claims = [];
  const counters = {};
  const categoryByName = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c.name, c]));

  for (const month of monthsBetween(DATA_START, AS_OF)) {
    const count = Math.round(44 * season(month) * growth(month) * rng.between(0.92, 1.08));
    const monthClaims = [];
    for (let i = 0; i < count; i += 1) {
      const claimDate = dayIn(rng, month);
      if (claimDate > AS_OF) continue;
      const employee = rng.pick(EMPLOYEES);
      const category = categoryByName[rng.weighted(Object.entries(DEPT_CATEGORY_WEIGHTS[employee.department]))];
      const highValue = rng.chance(0.04) && HIGH_VALUE_CATEGORIES.has(category.name);
      const amount = round(highValue ? rng.between(52000, 145000) : rng.between(category.min, category.max), 10);
      monthClaims.push({ claimDate, employee, category, amount });
    }
    monthClaims.sort((a, b) => (a.claimDate < b.claimDate ? -1 : 1));

    for (const c of monthClaims) {
      const code = fyCode(c.claimDate);
      counters[code] = (counters[code] ?? 0) + 1;
      const ref = `EXP-${code}-${String(counters[code]).padStart(4, "0")}`;
      const project = CLIENT_FACING.has(c.employee.department)
        ? ALL_CLIENT_PROJECTS[counters[code] % ALL_CLIENT_PROJECTS.length]
        : `Internal · ${c.employee.department}`;
      const violation = rng.chance(0.065) ? rng.pick(POLICY_RULES) : null;
      const rejected = rng.chance(violation ? 0.4 : 0.05);
      const managerDate = addDays(c.claimDate, rng.int(2, 8));
      const financeDate = addDays(managerDate, rng.int(2, 6));
      const reimbursedDate = addDays(financeDate, rng.int(4, 12));

      let status;
      if (AS_OF < managerDate) status = "Pending Approval";
      else if (rejected) status = "Rejected";
      else if (AS_OF < financeDate) status = "Pending Finance";
      else if (AS_OF < reimbursedDate) status = "Approved";
      else status = "Reimbursed";

      claims.push({
        id: ref,
        ref,
        employeeId: c.employee.id,
        employee: c.employee.name,
        department: c.employee.department,
        project,
        approver: DEPARTMENT_HEADS[c.employee.department],
        category: c.category.name,
        currency: "INR",
        amount: c.amount,
        expenseDate: addDays(c.claimDate, -rng.int(1, 9)),
        claimDate: c.claimDate,
        approvedDate: ["Approved", "Reimbursed"].includes(status) ? financeDate : null,
        rejectedDate: status === "Rejected" ? managerDate : null,
        reimbursedDate: status === "Reimbursed" ? reimbursedDate : null,
        status,
        violation,
        description: `${c.category.name} — ${rng.pick(["client visit", "project delivery", "quarterly review", "team offsite", "conference", "customer onboarding", "vendor audit"])}`,
      });
    }
  }
  return claims;
}

// ---------------------------------------------------------------------------
// Department budgets (monthly) — set relative to each department's typical
// spend so some departments run under and some over budget.
// ---------------------------------------------------------------------------
const BUDGET_FACTOR = {
  Engineering: 1.12,
  Sales: 0.93,
  Marketing: 1.04,
  Operations: 0.97,
  "Customer Success": 1.08,
  Finance: 1.25,
  "Human Resources": 1.15,
  Administration: 1.02,
};

function buildBudgets(claims) {
  const sample = claims.filter((c) => c.claimDate >= "2025-04-01" && c.claimDate <= "2026-03-31" && c.status !== "Rejected");
  return DEPARTMENTS.map((department) => {
    const spend = sample.filter((c) => c.department === department).reduce((s, c) => s + c.amount, 0);
    return { department, monthly: round((spend / 12) * BUDGET_FACTOR[department] * 1.06, 5000) };
  });
}

// ---------------------------------------------------------------------------
const ar = generateAr();
const ap = generateAp();
const expenseClaims = generateExpenses();

export const OVERVIEW_DATA = Object.freeze({
  asOf: AS_OF,
  currency: "INR",
  arInvoices: ar.invoices,
  arReceipts: ar.receipts,
  apInvoices: ap.invoices,
  apPayments: ap.payments,
  expenseClaims,
  budgets: buildBudgets(expenseClaims),
});
