import * as XLSX from "xlsx";

/**
 * TDS section master import: reads the first sheet of an Excel / CSV file in the browser and turns each row into the
 * same values the "New TDS section" form sends. Nothing is decided here: the backend validates every row, finds
 * duplicates and overlaps, and creates NEW rows as PENDING_APPROVAL. This module only maps columns and values.
 */

/** Template / accepted columns. `aliases` are other headers accepted for the same field (first match wins). */
export const TDS_IMPORT_COLUMNS = [
  { key: "sectionCode", header: "Section Code", required: true, aliases: ["section code", "new section", "section", "code"] },
  { key: "oldSection", header: "Old Section", aliases: ["old section", "old section reference"] },
  { key: "sectionName", header: "Section Name", required: true, aliases: ["section name", "name"] },
  { key: "natureOfPayment", header: "Nature of Payment", aliases: ["nature of payment", "payment nature", "nature"] },
  { key: "description", header: "Description", aliases: ["description"] },
  { key: "tdsRate", header: "TDS Rate (%)", required: true, aliases: ["tds rate (%)", "tds rate", "rate (%)", "rate"] },
  { key: "rateWithoutPan", header: "Rate Without PAN (%)", aliases: ["rate without pan (%)", "rate without pan", "no pan rate"] },
  { key: "panRequired", header: "PAN Required (Yes/No)", aliases: ["pan required (yes/no)", "pan required"] },
  { key: "thresholdAmount", header: "Threshold Amount (INR)", aliases: ["threshold amount (inr)", "threshold amount", "threshold"] },
  { key: "thresholdType", header: "Threshold Type", required: true, aliases: ["threshold type"] },
  { key: "calculationBasis", header: "Calculation Basis", required: true, aliases: ["calculation basis", "basis"] },
  {
    key: "lowerDeductionAllowed",
    header: "Lower Deduction Allowed (Yes/No)",
    aliases: ["lower deduction allowed (yes/no)", "lower deduction allowed", "lower/nil deduction allowed", "lower deduction"],
  },
  { key: "deductionConditions", header: "Deduction Conditions", aliases: ["deduction conditions", "conditions"] },
  { key: "effectiveFrom", header: "Effective From (YYYY-MM-DD)", required: true, aliases: ["effective from (yyyy-mm-dd)", "effective from"] },
  { key: "effectiveTo", header: "Effective To (YYYY-MM-DD)", aliases: ["effective to (yyyy-mm-dd)", "effective to"] },
];

export const TDS_IMPORT_MAX_ROWS = 500;

const norm = (h) => String(h ?? "").replace(/\s+/g, " ").trim().toLowerCase();
const text = (v) => (v === null || v === undefined ? "" : String(v).trim());

/** "10%", "10", 10 -> "10"; "₹50,000" -> "50000"; blank / dash -> "". A non-number is kept so it is reported. */
export const toNumberText = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  const s = text(v).replace(/[₹,%\s]/g, "").replace(/^(rs\.?|inr)/i, "");
  if (s === "" || /^[-–—]+$/.test(s)) return "";
  return s;
};

/** Yes / No, True / False, Y / N, 1 / 0; blank = not given (the backend default applies). */
export const toBool = (v) => {
  if (typeof v === "boolean") return v;
  const s = norm(v);
  if (s === "") return null;
  if (["yes", "y", "true", "1"].includes(s)) return true;
  if (["no", "n", "false", "0"].includes(s)) return false;
  return undefined; // unreadable
};

/** Threshold type: the AR values plus the names used elsewhere (e.g. AP's AGGREGATE_PERIOD). */
export const toThresholdType = (v, amount) => {
  const s = norm(v).replace(/[\s/-]+/g, "_").toUpperCase();
  if (s === "") return amount === "" ? "NONE" : null;
  if (["NONE", "NIL", "NO_THRESHOLD"].includes(s)) return "NONE";
  if (["PER_TRANSACTION", "TRANSACTION", "PER_INVOICE", "PER_PAYMENT", "SINGLE"].includes(s)) return "PER_TRANSACTION";
  if (["FINANCIAL_YEAR_AGGREGATE", "AGGREGATE_PERIOD", "AGGREGATE", "FY_AGGREGATE", "TAX_YEAR_AGGREGATE", "ANNUAL"].includes(s)) {
    return "FINANCIAL_YEAR_AGGREGATE";
  }
  return undefined;
};

/** Calculation basis: enum names or plain words ("Taxable value (excluding GST)"). */
export const toCalculationBasis = (v) => {
  const s = norm(v).toUpperCase();
  if (s === "") return null;
  if (s === "TAXABLE_VALUE_EXCLUDING_GST" || s.includes("EXCLUD")) return "TAXABLE_VALUE_EXCLUDING_GST";
  if (s === "INVOICE_VALUE_INCLUDING_GST" || s.includes("INCLUD")) return "INVOICE_VALUE_INCLUDING_GST";
  return undefined;
};

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const iso = (y, m, d) => {
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return undefined;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};

/** Excel date serial, Date, YYYY-MM-DD, DD-MM-YYYY / DD/MM/YYYY (day first, as used in India) or "01 Apr 2026". */
export const toIsoDate = (v) => {
  if (v === null || v === undefined || text(v) === "") return "";
  if (v instanceof Date && !Number.isNaN(v.getTime())) return iso(v.getFullYear(), v.getMonth() + 1, v.getDate());
  if (typeof v === "number") {
    const p = XLSX.SSF.parse_date_code(v);
    return p ? iso(p.y, p.m, p.d) : undefined;
  }
  const s = text(v);
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) return iso(+m[3], +m[2], +m[1]);
  m = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s-,]+(\d{4})$/);
  if (m && MONTHS[m[2].toLowerCase()]) return iso(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  return undefined;
};

/** Finds each column's index from the header row. */
export const mapHeaders = (headerRow) => {
  const headers = headerRow.map(norm);
  const index = {};
  const used = new Set();
  for (const col of TDS_IMPORT_COLUMNS) {
    for (const alias of [norm(col.header), ...col.aliases]) {
      const i = headers.findIndex((h, at) => h === alias && !used.has(at));
      if (i >= 0) {
        index[col.key] = i;
        used.add(i);
        break;
      }
    }
  }
  const missing = TDS_IMPORT_COLUMNS.filter((c) => c.required && index[c.key] === undefined).map((c) => c.header);
  return { index, missing };
};

/**
 * Sheet rows (array of arrays, first non-empty row = headers) -> { rows: [{ rowNumber, values, problems }], fileError }.
 * rowNumber is the spreadsheet row number. problems are values this module could not read (the row is not sent
 * as an import until they are fixed); everything else is validated by the backend.
 */
export const parseSectionRows = (sheetRows) => {
  const all = (sheetRows || []).map((r, i) => ({ cells: Array.isArray(r) ? r : [], rowNumber: i + 1 }));
  const filled = all.filter((r) => r.cells.some((c) => text(c) !== ""));
  if (filled.length === 0) return { rows: [], fileError: "The file is empty." };
  const [header, ...data] = filled;
  const { index, missing } = mapHeaders(header.cells);
  if (missing.length) {
    return { rows: [], fileError: `Missing column(s): ${missing.join(", ")}. Download the template for the expected columns.` };
  }
  if (data.length === 0) return { rows: [], fileError: "The file has headers but no section rows." };
  if (data.length > TDS_IMPORT_MAX_ROWS) return { rows: [], fileError: `At most ${TDS_IMPORT_MAX_ROWS} rows can be imported at once.` };

  const rows = data.map(({ cells, rowNumber }) => {
    const cell = (key) => (index[key] === undefined ? "" : cells[index[key]]);
    const problems = [];
    const thresholdAmount = toNumberText(cell("thresholdAmount"));
    const values = {
      sectionCode: text(cell("sectionCode")),
      oldSection: text(cell("oldSection")),
      sectionName: text(cell("sectionName")),
      natureOfPayment: text(cell("natureOfPayment")),
      description: text(cell("description")),
      tdsRate: toNumberText(cell("tdsRate")),
      rateWithoutPan: toNumberText(cell("rateWithoutPan")),
      thresholdAmount,
      deductionConditions: text(cell("deductionConditions")),
    };
    const check = (key, label, value, hint) => {
      if (value === undefined) problems.push(`${label}: "${text(cell(key))}" is not valid${hint ? ` (${hint})` : ""}.`);
      return value === undefined ? null : value;
    };
    values.panRequired = check("panRequired", "PAN required", toBool(cell("panRequired")), "Yes or No");
    values.lowerDeductionAllowed = check("lowerDeductionAllowed", "Lower deduction allowed", toBool(cell("lowerDeductionAllowed")), "Yes or No");
    values.thresholdType = check(
      "thresholdType",
      "Threshold type",
      toThresholdType(cell("thresholdType"), thresholdAmount),
      "NONE, PER_TRANSACTION or FINANCIAL_YEAR_AGGREGATE",
    );
    values.calculationBasis = check(
      "calculationBasis",
      "Calculation basis",
      toCalculationBasis(cell("calculationBasis")),
      "TAXABLE_VALUE_EXCLUDING_GST or INVOICE_VALUE_INCLUDING_GST",
    );
    values.effectiveFrom = check("effectiveFrom", "Effective from", toIsoDate(cell("effectiveFrom")), "a date, e.g. 2026-04-01");
    values.effectiveTo = check("effectiveTo", "Effective to", toIsoDate(cell("effectiveTo")), "a date, e.g. 2027-03-31");
    for (const [key, label] of [["tdsRate", "TDS rate"], ["rateWithoutPan", "Rate without PAN"], ["thresholdAmount", "Threshold amount"]]) {
      if (values[key] !== "" && !Number.isFinite(Number(values[key]))) problems.push(`${label}: "${values[key]}" is not a number.`);
    }
    return { rowNumber, values, problems };
  });
  return { rows, fileError: null };
};

/** Reads the first sheet of an .xlsx / .xls / .csv File into sheet rows (array of arrays). */
export const readSheetRows = async (file) => {
  const buffer = await file.arrayBuffer();
  const book = XLSX.read(buffer, { type: "array", cellDates: false });
  const sheet = book.Sheets[book.SheetNames[0]];
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: "", blankrows: true });
};

/** Downloads an empty template with the expected columns and one example row. */
export const downloadSectionTemplate = () => {
  const example = {
    sectionCode: "393(1)-6(iii)-FTS",
    oldSection: "194J",
    sectionName: "Fees for technical services",
    natureOfPayment: "Fees for technical services (not being professional services) - Table Sl. No. 6(iii)",
    description: "",
    tdsRate: 2,
    rateWithoutPan: 20,
    panRequired: "Yes",
    thresholdAmount: 50000,
    thresholdType: "FINANCIAL_YEAR_AGGREGATE",
    calculationBasis: "TAXABLE_VALUE_EXCLUDING_GST",
    lowerDeductionAllowed: "Yes",
    deductionConditions: "",
    effectiveFrom: "2026-04-01",
    effectiveTo: "",
  };
  const sheet = XLSX.utils.aoa_to_sheet([
    TDS_IMPORT_COLUMNS.map((c) => c.header),
    TDS_IMPORT_COLUMNS.map((c) => example[c.key]),
  ]);
  sheet["!cols"] = TDS_IMPORT_COLUMNS.map((c) => ({ wch: Math.max(14, c.header.length + 2) }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "TDS Sections");
  XLSX.writeFile(book, "AR_TDS_Section_Import_Template.xlsx");
};
