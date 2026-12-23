import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import * as XLSX from "xlsx";

vi.mock("../../../api/axiosInstance", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock("../../../components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));

import api from "../../../api/axiosInstance";
import { showStatusToast } from "../../../components/toastfy/toast";
import TdsSectionImportDialog from "../components/tax/TdsSectionImportDialog";
import { parseSectionRows, toIsoDate, toNumberText, toThresholdType, toCalculationBasis, TDS_IMPORT_COLUMNS } from "../components/tax/tdsSectionImport";

const ok = (data) => Promise.resolve({ data: { success: true, message: "ok", data } });

const HEADERS = ["Section Code", "Old Section", "Section Name", "TDS Rate (%)", "Rate Without PAN (%)", "PAN Required", "Threshold", "Threshold Type", "Calculation Basis", "Lower Deduction Allowed", "Effective From"];
const ROW = ["393(1)-6(iii)-FTS", "194J", "Fees for technical services", "2%", "20%", "Yes", "₹50,000", "AGGREGATE_PERIOD", "Taxable value (excluding GST)", "Yes", "01-04-2026"];

describe("TDS section import parsing", () => {
  it("maps aliased headers and normalises values to the form shape", () => {
    const { rows, fileError } = parseSectionRows([HEADERS, ROW, ["", "", ""]]);
    expect(fileError).toBeNull();
    expect(rows).toHaveLength(1);
    expect(rows[0].rowNumber).toBe(2);
    expect(rows[0].problems).toEqual([]);
    expect(rows[0].values).toMatchObject({
      sectionCode: "393(1)-6(iii)-FTS",
      oldSection: "194J",
      tdsRate: "2",
      rateWithoutPan: "20",
      panRequired: true,
      thresholdAmount: "50000",
      thresholdType: "FINANCIAL_YEAR_AGGREGATE",
      calculationBasis: "TAXABLE_VALUE_EXCLUDING_GST",
      lowerDeductionAllowed: true,
      effectiveFrom: "2026-04-01",
      effectiveTo: "",
    });
  });

  it("reports missing required columns and unreadable values", () => {
    expect(parseSectionRows([["Section Code", "Section Name"], ["X", "Y"]]).fileError).toMatch(/Missing column\(s\): TDS Rate/);
    const bad = [...ROW];
    bad[3] = "two";
    bad[5] = "maybe";
    bad[10] = "31-02-2026";
    const { rows } = parseSectionRows([HEADERS, bad]);
    expect(rows[0].problems.join(" ")).toMatch(/PAN required: "maybe"/);
    expect(rows[0].problems.join(" ")).toMatch(/Effective from: "31-02-2026"/);
    expect(rows[0].problems.join(" ")).toMatch(/TDS rate: "two" is not a number/);
  });

  it("reads Excel serial dates, plain-word values and blanks", () => {
    expect(toIsoDate(46113)).toBe("2026-04-01");
    expect(toIsoDate("1 Apr 2026")).toBe("2026-04-01");
    expect(toIsoDate("2026-04-01")).toBe("2026-04-01");
    expect(toNumberText("Rs. 1,00,000")).toBe("100000");
    expect(toNumberText("-")).toBe("");
    expect(toThresholdType("", "")).toBe("NONE");
    expect(toThresholdType("Per transaction", "30000")).toBe("PER_TRANSACTION");
    expect(toCalculationBasis("Invoice value including GST")).toBe("INVOICE_VALUE_INCLUDING_GST");
    expect(TDS_IMPORT_COLUMNS.filter((c) => c.required).map((c) => c.key)).toEqual(
      ["sectionCode", "sectionName", "tdsRate", "thresholdType", "calculationBasis", "effectiveFrom"],
    );
  });
});

const xlsxFile = (aoa) => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(aoa), "S");
  const bytes = XLSX.write(book, { type: "array", bookType: "xlsx" });
  const file = new File([bytes], "sections.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  file.arrayBuffer = () => Promise.resolve(bytes instanceof ArrayBuffer ? bytes : new Uint8Array(bytes).buffer);
  return file;
};

const result = (over = {}) => ({
  fileName: "sections.xlsx", imported: false, totalRows: 2, newRows: 1, duplicateRows: 1, errorRows: 0,
  rows: [
    { rowNumber: 2, sectionCode: "393(1)-6(iii)-FTS", outcome: "NEW", messages: [], tdsSectionId: null },
    { rowNumber: 3, sectionCode: "393(1)", outcome: "DUPLICATE", messages: ["Already exists as APPROVED; skipped."], tdsSectionId: "s-1" },
  ],
  ...over,
});

describe("TDS section import dialog", () => {
  beforeEach(() => vi.clearAllMocks());

  it("previews first, then imports only the new rows as pending approval", async () => {
    api.post.mockImplementation((url) => (url.endsWith("/import/preview") ? ok(result()) : ok(result({ imported: true }))));
    const onImported = vi.fn();
    const onClose = vi.fn();
    render(<TdsSectionImportDialog open onClose={onClose} onImported={onImported} />);

    const second = [...ROW];
    second[0] = "393(1)";
    fireEvent.change(screen.getByLabelText("TDS section file"), { target: { files: [xlsxFile([HEADERS, ROW, second])] } });

    await screen.findByText("Already exists as APPROVED; skipped.");
    const [previewUrl, previewBody] = api.post.mock.calls[0];
    expect(previewUrl).toMatch(/\/tax\/tds-sections\/import\/preview$/);
    expect(previewBody.fileName).toBe("sections.xlsx");
    expect(previewBody.rows.map((r) => r.rowNumber)).toEqual([2, 3]);
    expect(previewBody.rows[0].section).toMatchObject({ sectionCode: "393(1)-6(III)-FTS", oldSection: "194J", tdsRate: 2, thresholdType: "FINANCIAL_YEAR_AGGREGATE" });

    fireEvent.click(screen.getByRole("button", { name: "Import 1 new section(s)" }));
    await waitFor(() => expect(onImported).toHaveBeenCalled());
    expect(api.post.mock.calls[1][0]).toMatch(/\/tax\/tds-sections\/import$/);
    expect(showStatusToast).toHaveBeenCalledWith(expect.stringMatching(/1 TDS section\(s\) imported and submitted for approval; 1 already existed/), "success");
  });

  it("blocks the import while any row has an error", async () => {
    api.post.mockImplementation(() =>
      ok(result({ newRows: 1, duplicateRows: 0, errorRows: 1, rows: [
        { rowNumber: 2, sectionCode: "393(1)-6(iii)-FTS", outcome: "NEW", messages: [] },
        { rowNumber: 3, sectionCode: "393(1)", outcome: "ERROR", messages: ["Overlaps the APPROVED version of 393(1)."] },
      ] })),
    );
    render(<TdsSectionImportDialog open onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("TDS section file"), { target: { files: [xlsxFile([HEADERS, ROW, ROW])] } });
    await screen.findByText("Overlaps the APPROVED version of 393(1).");
    expect(screen.getByRole("button", { name: "Import 1 new section(s)" })).toBeDisabled();
  });

  it("does not call the backend when the file has unreadable values", async () => {
    const bad = [...ROW];
    bad[7] = "monthly";
    render(<TdsSectionImportDialog open onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("TDS section file"), { target: { files: [xlsxFile([HEADERS, bad])] } });
    await screen.findByText(/Threshold type: "monthly" is not valid/);
    expect(api.post).not.toHaveBeenCalled();
  });
});
