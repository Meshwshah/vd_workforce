/**
 * Sensitive Data Masking Utilities
 * Enforces security requirements: No plaintext Aadhaar, PAN, or Bank Details
 * displayed on generic screens or logged in application logs.
 */

/**
 * Masks a 12-digit Aadhaar number to display only the last 4 digits.
 * Input: 12 digits (with or without spaces/hyphens)
 * Output: XXXX-XXXX-1234
 */
export function maskAadhaar(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (/^X{4}-X{4}-\d{4}$/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  const cleaned = raw.replace(/\D/g, "");
  if (cleaned.length !== 12) {
    return "XXXX-XXXX-XXXX";
  }
  const last4 = cleaned.slice(-4);
  return `XXXX-XXXX-${last4}`;
}

/**
 * Masks a 10-character Indian Permanent Account Number (PAN).
 * Input: 10 chars (e.g., ABCDE1234F)
 * Output: XXXXX1234F
 */
export function maskPan(raw: string | null | undefined): string {
  if (!raw) return "";
  const cleaned = raw.trim().toUpperCase();
  if (/^X{5}[A-Z0-9]{5}$/i.test(cleaned)) {
    return cleaned;
  }
  if (cleaned.length !== 10) {
    return "XXXXXXXXXX";
  }
  const last5 = cleaned.slice(-5);
  return `XXXXX${last5}`;
}

/**
 * Masks a bank account number, keeping only the last 3-4 digits.
 * Input: 9 to 18 digits
 * Output: XXXXXXXX1234
 */
export function maskBankAccount(raw: string | null | undefined): string {
  if (!raw) return "";
  const cleaned = raw.replace(/\s+/g, "");
  if (cleaned.length < 4) {
    return "XXXX";
  }
  const last4 = cleaned.slice(-4);
  const maskedLength = Math.max(cleaned.length - 4, 4);
  return `${"X".repeat(maskedLength)}${last4}`;
}

/**
 * Masks a 10-digit mobile phone number, showing only the last 4 digits.
 * Input: 10 digits
 * Output: XXXXXX1234
 */
export function maskPhone(raw: string | null | undefined): string {
  if (!raw) return "";
  const cleaned = raw.replace(/\D/g, "");
  if (cleaned.length < 4) return "XXXX";
  const last4 = cleaned.slice(-4);
  return `XXXXXX${last4}`;
}

/**
 * Masks an email address: e.g. user@example.com -> u***r@example.com
 */
export function maskEmail(raw: string | null | undefined): string {
  if (!raw) return "";
  const parts = raw.trim().split("@");
  if (parts.length !== 2) return "*****";
  const [local, domain] = parts;
  if (!local || !domain) return "*****";
  if (local.length <= 2) {
    return `${local[0] || "*"}***@${domain}`;
  }
  return `${local[0]}***${local[local.length - 1]}@${domain}`;
}
