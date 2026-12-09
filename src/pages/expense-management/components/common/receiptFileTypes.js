// Receipt file types for expense line items. Must match ReceiptServiceImpl.ALLOWED_EXTENSIONS on the backend.
export const RECEIPT_EXTENSIONS = ["pdf", "png", "jpg", "jpeg", "webp"];

// For <input type="file" accept=...>, so the picker only offers files the upload will accept.
export const RECEIPT_ACCEPT = RECEIPT_EXTENSIONS.map((ext) => `.${ext}`).join(",");

export const RECEIPT_TYPES_LABEL = "PDF, PNG, JPG or WEBP";

export const isAllowedReceiptFile = (file) =>
  RECEIPT_EXTENSIONS.includes((file?.name || "").split(".").pop().toLowerCase());
