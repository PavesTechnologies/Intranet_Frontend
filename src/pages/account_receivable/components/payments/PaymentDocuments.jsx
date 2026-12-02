import { useRef, useState } from "react";
import { Upload } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { AttachmentList } from "../inbox/InboxUI";
import { formatDisplayDateTime } from "../../utils/format";
import { getErrorMessage } from "../../services/incomingEmailService";
import { uploadPaymentDocument, fetchPaymentDocument } from "../../services/paymentTrackingService";

/**
 * Supporting documents of a payment: list with authenticated preview/download
 * and a multipart upload with progress. The backend inspects every file and
 * rejects types or sizes it does not accept; its message is shown.
 */
export default function PaymentDocuments({ paymentId, documents, canUpload, onUploaded }) {
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);
  const busyRef = useRef(false);

  const upload = async () => {
    if (!file || busyRef.current) return;
    busyRef.current = true;
    setError(null);
    setProgress(0);
    try {
      const detail = await uploadPaymentDocument(paymentId, file, setProgress);
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      onUploaded(detail);
    } catch (err) {
      setError(getErrorMessage(err, "The document could not be uploaded."));
    } finally {
      busyRef.current = false;
      setProgress(null);
    }
  };

  return (
    <div className="space-y-3">
      <AttachmentList
        items={documents}
        idKey="documentId"
        fetchFile={(d) => fetchPaymentDocument(paymentId, d)}
        emptyMessage="No supporting document uploaded."
        renderExtra={(d) => (
          <span className="text-[11px] text-slate-500">
            {d.uploadedBy || "—"} · {formatDisplayDateTime(d.createdAt)}
          </span>
        )}
      />
      {canUpload && (
        <div className="rounded-lg border border-dashed border-slate-300 p-3">
          <label className="block text-xs font-semibold text-slate-600">
            Upload supporting document
            <input
              ref={inputRef}
              type="file"
              onChange={(e) => {
                setFile(e.target.files?.[0] || null);
                setError(null);
              }}
              disabled={progress !== null}
              className="mt-1 block w-full text-xs text-slate-600 file:mr-3 file:rounded file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium"
            />
          </label>
          <div className="mt-2 flex items-center gap-3">
            <Button variant="outline" size="small" onClick={upload} disabled={!file || progress !== null}>
              <Upload className="h-3.5 w-3.5" /> Upload
            </Button>
            {progress !== null && (
              <div className="flex flex-1 items-center gap-2" aria-label="Upload progress">
                <div className="h-1.5 flex-1 overflow-hidden rounded bg-slate-200">
                  <div className="h-full bg-blue-600 transition-all" style={{ width: `${progress}%` }} />
                </div>
                <span className="text-[11px] tabular-nums text-slate-500">{progress}%</span>
              </div>
            )}
          </div>
          {error && (
            <p className="mt-2 text-xs text-red-600" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
