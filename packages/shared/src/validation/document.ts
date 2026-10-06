import { z } from "zod";

/**
 * Authoritative Document Storage Configuration
 * Day 5 Security Baseline
 */
export const ALLOWED_DOCUMENT_EXTENSIONS = [
  ".pdf",
  ".jpg",
  ".jpeg",
  ".png",
] as const;

export type AllowedDocumentExtension =
  (typeof ALLOWED_DOCUMENT_EXTENSIONS)[number];

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;

export type AllowedDocumentMimeType =
  (typeof ALLOWED_DOCUMENT_MIME_TYPES)[number];

export const MAX_DOCUMENT_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 Megabytes

export const PROHIBITED_EXTENSIONS = [
  ".exe",
  ".bat",
  ".cmd",
  ".sh",
  ".js",
  ".msi",
  ".php",
  ".py",
  ".svg",
  ".html",
  ".htm",
  ".vbs",
  ".ps1",
  ".dll",
  ".scr",
  ".jar",
  ".com",
  ".pif",
  ".reg",
] as const;

/**
 * File binary signatures (Magic Bytes)
 */
export const FILE_SIGNATURES = {
  PDF: [0x25, 0x50, 0x44, 0x46, 0x2d], // %PDF-
  JPEG: [0xff, 0xd8, 0xff], // SOI + Marker
  PNG: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], // \x89PNG\r\n\x1a\n
} as const;

/**
 * Sanitize filename to prevent directory traversal and injection.
 */
export function sanitizeFilename(filename: string): string {
  if (!filename || typeof filename !== "string") {
    return "document";
  }

  // Extract basename (remove Unix and Windows path components)
  let base = filename.replace(/^.*[\\/]/, "");

  // Remove control characters and non-printable characters
  base = base.replace(/[\x00-\x1f\x7f]/g, "");

  // Replace spaces and special characters with safe characters
  base = base.replace(/[^a-zA-Z0-9._-]/g, "_");

  // Prevent multiple consecutive dots (e.g. file..pdf)
  base = base.replace(/\.{2,}/g, ".");

  // Remove leading dots or dashes
  base = base.replace(/^[.-]+/, "");

  return base.trim() || "document";
}

/**
 * Check if the filename contains dangerous path traversal or prohibited extensions.
 */
export function isPathTraversal(filename: string): boolean {
  if (!filename) return false;
  return (
    filename.includes("..") ||
    filename.includes("/") ||
    filename.includes("\\") ||
    filename.includes("\0") ||
    /^[a-zA-Z]:/.test(filename)
  );
}

/**
 * Check if extension is explicitly prohibited (executable, script, etc.).
 */
export function isProhibitedExtension(filename: string): boolean {
  const lower = filename.toLowerCase();
  return PROHIBITED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/**
 * Verify binary magic bytes for supported formats.
 */
export function verifyMagicBytes(
  bytes: Uint8Array,
  expectedMime: string,
): { valid: boolean; detectedFormat?: string } {
  if (!bytes || bytes.length < 4) {
    return { valid: false };
  }

  // Check PDF
  if (
    bytes.length >= 5 &&
    bytes[0] === FILE_SIGNATURES.PDF[0] &&
    bytes[1] === FILE_SIGNATURES.PDF[1] &&
    bytes[2] === FILE_SIGNATURES.PDF[2] &&
    bytes[3] === FILE_SIGNATURES.PDF[3] &&
    bytes[4] === FILE_SIGNATURES.PDF[4]
  ) {
    return {
      valid: expectedMime === "application/pdf",
      detectedFormat: "PDF",
    };
  }

  // Check PNG
  if (
    bytes.length >= 8 &&
    bytes[0] === FILE_SIGNATURES.PNG[0] &&
    bytes[1] === FILE_SIGNATURES.PNG[1] &&
    bytes[2] === FILE_SIGNATURES.PNG[2] &&
    bytes[3] === FILE_SIGNATURES.PNG[3] &&
    bytes[4] === FILE_SIGNATURES.PNG[4] &&
    bytes[5] === FILE_SIGNATURES.PNG[5] &&
    bytes[6] === FILE_SIGNATURES.PNG[6] &&
    bytes[7] === FILE_SIGNATURES.PNG[7]
  ) {
    return {
      valid: expectedMime === "image/png",
      detectedFormat: "PNG",
    };
  }

  // Check JPEG
  if (
    bytes.length >= 3 &&
    bytes[0] === FILE_SIGNATURES.JPEG[0] &&
    bytes[1] === FILE_SIGNATURES.JPEG[1] &&
    bytes[2] === FILE_SIGNATURES.JPEG[2]
  ) {
    return {
      valid: expectedMime === "image/jpeg",
      detectedFormat: "JPEG",
    };
  }

  return { valid: false };
}

export interface FileValidationResult {
  valid: boolean;
  error?: string;
  normalizedFilename?: string;
  extension?: string;
  mimeType?: string;
}

/**
 * Centralized upload validation rule engine.
 */
export function validateUploadFile(file: {
  filename: string;
  fileSizeBytes: number;
  mimeType: string;
  fileBytes?: Uint8Array;
}): FileValidationResult {
  // 1. Filename presence
  if (!file.filename || file.filename.trim().length === 0) {
    return { valid: false, error: "Filename is required" };
  }

  // 2. Reject path traversal
  if (isPathTraversal(file.filename)) {
    return {
      valid: false,
      error: "Path traversal or directory separators detected in filename",
    };
  }

  // 3. Reject prohibited extensions
  if (isProhibitedExtension(file.filename)) {
    return {
      valid: false,
      error:
        "Executable, script, and dangerous file formats are strictly prohibited",
    };
  }

  // 4. File size validation
  if (file.fileSizeBytes <= 0) {
    return { valid: false, error: "Uploaded file is empty (0 bytes)" };
  }

  if (file.fileSizeBytes > MAX_DOCUMENT_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `File size exceeds the maximum limit of ${MAX_DOCUMENT_FILE_SIZE_BYTES / (1024 * 1024)}MB`,
    };
  }

  // 5. Extract extension
  const dotIndex = file.filename.lastIndexOf(".");
  if (dotIndex === -1) {
    return {
      valid: false,
      error: "File must have an extension (.pdf, .jpg, .jpeg, .png)",
    };
  }

  const ext = file.filename.substring(dotIndex).toLowerCase();
  if (
    !ALLOWED_DOCUMENT_EXTENSIONS.includes(ext as AllowedDocumentExtension)
  ) {
    return {
      valid: false,
      error: `File extension '${ext}' is not permitted. Allowed: ${ALLOWED_DOCUMENT_EXTENSIONS.join(", ")}`,
    };
  }

  // 6. MIME type validation
  const lowerMime = file.mimeType.toLowerCase();
  if (
    !ALLOWED_DOCUMENT_MIME_TYPES.includes(lowerMime as AllowedDocumentMimeType)
  ) {
    return {
      valid: false,
      error: `MIME type '${file.mimeType}' is not permitted. Allowed: ${ALLOWED_DOCUMENT_MIME_TYPES.join(", ")}`,
    };
  }

  // Ensure extension matches MIME type
  if (ext === ".pdf" && lowerMime !== "application/pdf") {
    return { valid: false, error: "Extension .pdf does not match MIME type" };
  }
  if (
    (ext === ".jpg" || ext === ".jpeg") &&
    lowerMime !== "image/jpeg"
  ) {
    return {
      valid: false,
      error: "Extension .jpg/.jpeg does not match MIME type image/jpeg",
    };
  }
  if (ext === ".png" && lowerMime !== "image/png") {
    return { valid: false, error: "Extension .png does not match MIME type image/png" };
  }

  // 7. Binary signature verification if bytes are provided
  if (file.fileBytes && file.fileBytes.length > 0) {
    const sigCheck = verifyMagicBytes(file.fileBytes, lowerMime);
    if (!sigCheck.valid) {
      return {
        valid: false,
        error:
          "File binary signature does not match the declared file type",
      };
    }
  }

  return {
    valid: true,
    normalizedFilename: sanitizeFilename(file.filename),
    extension: ext,
    mimeType: lowerMime,
  };
}

/**
 * Generate a server-controlled safe R2 object key.
 * Path structure: documents/{ownerType}/{ownerId}/{documentId}{extension}
 * Never trusts user-supplied keys or directory paths.
 */
export function generateSafeR2Key(
  ownerType: string,
  ownerId: string,
  extension: string,
  documentId: string,
): string {
  const safeType = ownerType.toLowerCase().replace(/[^a-z0-9_-]/g, "");
  const safeOwner = ownerId.toLowerCase().replace(/[^a-z0-9_-]/g, "");
  const safeDoc = documentId.toLowerCase().replace(/[^a-z0-9_-]/g, "");
  const safeExt = extension.toLowerCase().replace(/[^a-z0-9.]/g, "");

  if (!safeType || !safeOwner || !safeDoc) {
    throw new Error("Invalid parameters for R2 object key generation");
  }

  return `documents/${safeType}/${safeOwner}/${safeDoc}${safeExt}`;
}

/**
 * Zod schema for document upload metadata
 */
export const DocumentUploadSchema = z.object({
  ownerType: z.enum(["CANDIDATE", "EMPLOYEE", "CLIENT", "INSTITUTE"]),
  ownerId: z.string().uuid("ownerId must be a valid UUID"),
  documentType: z.enum([
    "AADHAAR",
    "PAN",
    "BANK_PASSBOOK",
    "PASSPORT_PHOTO",
    "RESUME",
    "VOTER_ID",
    "DRIVING_LICENSE",
    "EDUCATION_CERTIFICATE",
    "POLICE_VERIFICATION",
    "CLIENT_CONTRACT",
    "ESTABLISHMENT_LICENSE",
    "OTHER",
  ]),
});
