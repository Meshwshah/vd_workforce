/**
 * VD Workforce - Sensitive Data Display & PII Protection System
 * Day 8 Implementation: Masked Aadhaar, PAN, Bank Details, Phone, Email with server-side authorization enforcement
 */

import {
  maskAadhaar,
  maskPan,
  maskBankAccount,
  maskPhone,
  maskEmail,
  SystemRole,
  SystemRoleType,
} from "@vd/shared";

/**
 * Determine if a user role possesses server-side clearance to request PII unmasking.
 * Only OPS administrative roles are eligible. CLIENT, INSTITUTE, and generic users are blocked.
 */
export function canUserViewSensitivePii(
  role: SystemRoleType | string | null | undefined,
): boolean {
  if (!role) return false;
  return role === SystemRole.OPS;
}

export interface MaskedFieldOptions {
  entityId?: string;
  userRole?: SystemRoleType | string | null;
  label?: string;
}

/**
 * Render Masked Aadhaar Component
 */
export function renderMaskedAadhaar(
  rawOrMaskedValue: string,
  options: MaskedFieldOptions = {},
): string {
  const masked = maskAadhaar(rawOrMaskedValue);
  const isAuthorized = canUserViewSensitivePii(options.userRole);
  const entityId = options.entityId;

  return `
<div class="vd-pii-container" data-field="aadhaar">
  <span class="vd-pii-value vd-mono" aria-label="Masked Aadhaar Number">${masked}</span>
  ${
    isAuthorized && entityId
      ? `<button 
           type="button" 
           class="vd-pii-reveal-btn" 
           title="Request Aadhaar Reveal (Audit Logged)" 
           data-employee-id="${entityId}"
           data-field="aadhaar"
           aria-label="Reveal Aadhaar (Logged)"
         >👁️</button>`
      : `<span class="vd-pii-locked" title="PII Restricted" aria-hidden="true">🔒</span>`
  }
</div>
`;
}

/**
 * Render Masked PAN Component
 */
export function renderMaskedPan(
  rawOrMaskedValue: string,
  options: MaskedFieldOptions = {},
): string {
  const masked = maskPan(rawOrMaskedValue);
  const isAuthorized = canUserViewSensitivePii(options.userRole);
  const entityId = options.entityId;

  return `
<div class="vd-pii-container" data-field="pan">
  <span class="vd-pii-value vd-mono" aria-label="Masked PAN Number">${masked}</span>
  ${
    isAuthorized && entityId
      ? `<button 
           type="button" 
           class="vd-pii-reveal-btn" 
           title="Request PAN Reveal (Audit Logged)" 
           data-employee-id="${entityId}"
           data-field="pan"
           aria-label="Reveal PAN (Logged)"
         >👁️</button>`
      : `<span class="vd-pii-locked" title="PII Restricted" aria-hidden="true">🔒</span>`
  }
</div>
`;
}

/**
 * Render Masked Bank Account Component
 */
export function renderMaskedBankAccount(
  rawOrMaskedValue: string,
  options: MaskedFieldOptions = {},
): string {
  const masked = maskBankAccount(rawOrMaskedValue);
  const isAuthorized = canUserViewSensitivePii(options.userRole);
  const entityId = options.entityId;

  return `
<div class="vd-pii-container" data-field="bank_account">
  <span class="vd-pii-value vd-mono" aria-label="Masked Bank Account Number">${masked}</span>
  ${
    isAuthorized && entityId
      ? `<button 
           type="button" 
           class="vd-pii-reveal-btn" 
           title="Request Bank Details Reveal (Audit Logged)" 
           data-employee-id="${entityId}"
           data-field="bank_account"
           aria-label="Reveal Bank Account (Logged)"
         >👁️</button>`
      : `<span class="vd-pii-locked" title="PII Restricted" aria-hidden="true">🔒</span>`
  }
</div>
`;
}

/**
 * Render Masked Mobile Phone Component
 */
export function renderMaskedPhone(phone: string): string {
  const masked = maskPhone(phone);
  return `<span class="vd-masked-phone vd-mono">${masked}</span>`;
}

/**
 * Render Masked Email Component
 */
export function renderMaskedEmail(email: string): string {
  const masked = maskEmail(email);
  return `<span class="vd-masked-email">${masked}</span>`;
}

/**
 * Formats monetary integer paise into INR formatted currency string
 * e.g., 2145000 -> "₹21,450.00"
 */
export function formatPaiseToRupees(paise: number): string {
  if (isNaN(paise) || !isFinite(paise)) return "₹0.00";
  const rupees = Math.floor(Math.abs(paise) / 100);
  const remPaise = Math.abs(paise) % 100;
  const sign = paise < 0 ? "-" : "";

  // Format integer part with Indian Numbering System (e.g., 12,34,567)
  const rupeeStr = rupees.toString();
  let lastThree = rupeeStr.substring(rupeeStr.length - 3);
  const otherNumbers = rupeeStr.substring(0, rupeeStr.length - 3);
  if (otherNumbers !== "") {
    lastThree = "," + lastThree;
  }
  const formattedRupees =
    otherNumbers.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + lastThree;
  const formattedPaise = remPaise.toString().padStart(2, "0");

  return `${sign}₹${formattedRupees}.${formattedPaise}`;
}
