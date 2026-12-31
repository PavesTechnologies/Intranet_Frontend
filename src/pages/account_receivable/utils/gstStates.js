/**
 * GST state codes (the first two digits of a GSTIN) → state / union territory names, for display only.
 * The backend decides the place of supply and the treatment; this only puts a name to the code it sends.
 */
export const GST_STATE_NAMES = {
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  10: "Bihar",
  11: "Sikkim",
  12: "Arunachal Pradesh",
  13: "Nagaland",
  14: "Manipur",
  15: "Mizoram",
  16: "Tripura",
  17: "Meghalaya",
  18: "Assam",
  19: "West Bengal",
  20: "Jharkhand",
  21: "Odisha",
  22: "Chhattisgarh",
  23: "Madhya Pradesh",
  24: "Gujarat",
  25: "Daman and Diu",
  26: "Dadra and Nagar Haveli and Daman and Diu",
  27: "Maharashtra",
  28: "Andhra Pradesh (old)",
  29: "Karnataka",
  30: "Goa",
  31: "Lakshadweep",
  32: "Kerala",
  33: "Tamil Nadu",
  34: "Puducherry",
  35: "Andaman and Nicobar Islands",
  36: "Telangana",
  37: "Andhra Pradesh",
  38: "Ladakh",
  96: "Outside India",
  97: "Other Territory",
};

/** The backend's place-of-supply code for a supply outside India. */
export const OUTSIDE_INDIA_STATE_CODE = "96";

const normalizeCode = (code) => {
  const s = String(code ?? "").trim();
  return /^\d{1,2}$/.test(s) ? s.padStart(2, "0") : s;
};

/** "36" → "Telangana"; an unknown code is shown as sent; null/blank → null. */
export const gstStateName = (code) => {
  const c = normalizeCode(code);
  if (!c) return null;
  return GST_STATE_NAMES[c] || GST_STATE_NAMES[Number(c)] || c;
};
