import { useRef, useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { showStatusToast } from "../../../../components/toastfy/toast";
import { Dialog } from "../payments/PaymentUI";
import { getErrorMessage } from "../../services/incomingEmailService";
import { previewTdsSectionImport, importTdsSections } from "../../services/taxComplianceService";
import { parseSectionRows, readSheetRows, downloadSectionTemplate } from "./tdsSectionImport";

const OUTCOME_STYLE = {
  NEW: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  DUPLICATE: "bg-slate-100 text-slate-600 ring-slate-200",
  ERROR: "bg-rose-50 text-rose-700 ring-rose-200",
};
const OUTCOME_LABEL = { NEW: "New", DUPLICATE: "Already exists", ERROR: "Error" };

/**
 * Upload an Excel / CSV of TDS sections: the file is read in the browser, every row is checked by the backend
 * (preview saves nothing), and only when no row has an error can the NEW rows be imported — each one becomes a
 * PENDING_APPROVAL section that a Finance Manager other than the maker approves. Rows that already exist are skipped.
 */
export default function TdsSectionImportDialog({ open, onClose, onImported }) {
  const inputRef = useRef(null);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState([]); // parsed rows sent to the backend
  const [localProblems, setLocalProblems] = useState([]); // [{ rowNumber, sectionCode, messages }]
  const [fileError, setFileError] = useState(null);
  const [preview, setPreview] = useState(null); // TdsSectionImportResult
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setFileName("");
    setRows([]);
    setLocalProblems([]);
    setFileError(null);
    setPreview(null);
    if (inputRef.current) inputRef.current.value = "";
  };
  const close = () => {
    if (busy) return;
    reset();
    onClose?.();
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    reset();
    setFileName(file.name);
    setBusy(true);
    try {
      const parsed = parseSectionRows(await readSheetRows(file));
      if (parsed.fileError) {
        setFileError(parsed.fileError);
        return;
      }
      const problems = parsed.rows
        .filter((r) => r.problems.length)
        .map((r) => ({ rowNumber: r.rowNumber, sectionCode: r.values.sectionCode, messages: r.problems }));
      setRows(parsed.rows);
      setLocalProblems(problems);
      if (problems.length) return; // fix the file first; nothing is sent
      setPreview(await previewTdsSectionImport(file.name, parsed.rows));
    } catch (err) {
      setFileError(getErrorMessage(err, "The file could not be read or checked."));
    } finally {
      setBusy(false);
    }
  };

  const onImport = async () => {
    setBusy(true);
    try {
      const result = await importTdsSections(fileName, rows);
      showStatusToast(
        `${result?.newRows ?? 0} TDS section(s) imported and submitted for approval${result?.duplicateRows ? `; ${result.duplicateRows} already existed and were skipped` : ""}.`,
        "success",
      );
      reset();
      onImported?.(result);
      onClose?.();
    } catch (err) {
      showStatusToast(getErrorMessage(err, "The TDS sections could not be imported."), "error");
    } finally {
      setBusy(false);
    }
  };

  const resultRows = localProblems.length
    ? localProblems.map((p) => ({ ...p, outcome: "ERROR" }))
    : (preview?.rows || []);
  const errors = localProblems.length || preview?.errorRows || 0;
  const canImport = Boolean(preview) && errors === 0 && (preview.newRows || 0) > 0 && !busy;

  return (
    <Dialog
      open={open}
      title="Upload TDS sections from Excel"
      onClose={close}
      busy={busy}
      size="xl"
      footer={
        <>
          <Button variant="outline" size="small" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" size="small" onClick={onImport} disabled={!canImport}>
            {busy && preview ? "Importing…" : `Import ${preview?.newRows || 0} new section(s)`}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <p className="text-slate-600">
          Upload an .xlsx, .xls or .csv file with one TDS section per row (first sheet, first row = column headers). Every row is checked first and
          nothing is saved until you import. Imported sections are <strong>Pending approval</strong> until a Finance Manager other than you approves
          them. Sections that already exist with the same values are skipped.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={onFile}
            disabled={busy}
            aria-label="TDS section file"
            className="block text-sm file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-medium hover:file:bg-slate-200"
          />
          <Button variant="outline" size="small" onClick={downloadSectionTemplate} disabled={busy}>
            <Download className="h-3.5 w-3.5" /> Download template
          </Button>
        </div>

        {busy && !preview && fileName && <p className="text-slate-500">Checking {fileName}…</p>}
        {fileError && (
          <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-rose-700">
            {fileError}
          </p>
        )}

        {(preview || localProblems.length > 0) && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="flex items-center gap-1 font-medium text-slate-700">
                <FileSpreadsheet className="h-3.5 w-3.5" /> {fileName}
              </span>
              <span>{rows.length} row(s)</span>
              {preview && <span className="text-emerald-700">{preview.newRows} new</span>}
              {preview && <span className="text-slate-600">{preview.duplicateRows} already exist</span>}
              <span className={errors ? "font-semibold text-rose-700" : "text-slate-600"}>{errors} with errors</span>
            </div>
            {errors > 0 && (
              <p role="alert" className="rounded-md bg-amber-50 px-3 py-2 text-amber-800">
                Fix the rows marked Error in the file and upload it again. Nothing is imported while any row has an error.
              </p>
            )}
            <div className="max-h-[50vh] overflow-auto rounded-md border border-slate-200">
              <table className="min-w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Row</th>
                    <th className="px-3 py-2">Section</th>
                    <th className="px-3 py-2">Result</th>
                    <th className="px-3 py-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {resultRows.map((r) => (
                    <tr key={r.rowNumber}>
                      <td className="px-3 py-2 tabular-nums">{r.rowNumber}</td>
                      <td className="px-3 py-2 font-mono">{r.sectionCode || "—"}</td>
                      <td className="px-3 py-2">
                        <span className={`rounded-full px-2 py-0.5 ring-1 ${OUTCOME_STYLE[r.outcome] || ""}`}>{OUTCOME_LABEL[r.outcome] || r.outcome}</span>
                      </td>
                      <td className="px-3 py-2 text-slate-600">{(r.messages || []).join(" ") || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
