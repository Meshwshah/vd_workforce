import { eq } from "drizzle-orm";
import { D1Client, documents, Document } from "@vd/database";
import {
  AuthContext,
  SystemRole,
  validateUploadFile,
  generateSafeR2Key,
  DocumentUploadSchema,
} from "@vd/shared";
import {
  ValidationError,
  ForbiddenError,
  NotFoundError,
} from "../types";
import { AuditService } from "./audit.service";
import { ScopeService } from "./scope.service";

/**
 * Cloudflare R2 Bucket Interface
 */
export interface R2ObjectBody {
  body: ReadableStream;
  arrayBuffer(): Promise<ArrayBuffer>;
  text(): Promise<string>;
  json<T>(): Promise<T>;
  blob(): Promise<Blob>;
}

export interface R2Object {
  key: string;
  version: string;
  size: number;
  etag: string;
  httpEtag: string;
  uploaded: Date;
  httpMetadata?: Record<string, string>;
  customMetadata?: Record<string, string>;
}

export interface R2Bucket {
  get(key: string): Promise<(R2Object & R2ObjectBody) | null>;
  put(
    key: string,
    value:
      | ReadableStream
      | ArrayBuffer
      | ArrayBufferView
      | string
      | null
      | Blob,
    options?: {
      httpMetadata?: {
        contentType?: string;
        contentLanguage?: string;
        contentDisposition?: string;
        contentEncoding?: string;
        cacheControl?: string;
        cacheExpiry?: Date;
      };
      customMetadata?: Record<string, string>;
    },
  ): Promise<R2Object>;
  delete(keys: string | string[]): Promise<void>;
  head(key: string): Promise<R2Object | null>;
}

export interface UploadDocumentParams {
  ownerType: string;
  ownerId: string;
  documentType: string;
  filename: string;
  mimeType: string;
  fileBytes: Uint8Array;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface SanitizedDocumentMetadata {
  id: string;
  ownerType: string;
  ownerId: string;
  documentType: string;
  originalFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  checksumSha256: string | null;
  uploadStatus: string;
  createdAt: string;
}

export class DocumentService {
  /**
   * Upload a new document to private Cloudflare R2 and create database metadata.
   */
  static async uploadDocument(
    db: D1Client,
    r2Bucket: R2Bucket,
    authContext: AuthContext,
    params: UploadDocumentParams,
  ): Promise<SanitizedDocumentMetadata> {
    if (!r2Bucket) {
      throw new Error("Private document storage (R2) is not configured");
    }

    // 1. Authorize upload action based on role and tenant boundary
    if (authContext.role === SystemRole.EMPLOYEE) {
      throw new ForbiddenError(
        "Employee document operations are restricted to the mobile app",
      );
    }

    if (authContext.role === SystemRole.CLIENT) {
      if (!authContext.clientCompanyId) {
        throw new ForbiddenError(
          "Access denied: Client user is not associated with any client company",
        );
      }
      if (
        params.ownerType !== "CLIENT" ||
        params.ownerId.toLowerCase() !==
          authContext.clientCompanyId.toLowerCase()
      ) {
        throw new ForbiddenError(
          "Tenant boundary violation: Client users may only upload documents for their own company",
        );
      }
    }

    if (authContext.role === SystemRole.INSTITUTE) {
      if (!authContext.instituteId) {
        throw new ForbiddenError(
          "Access denied: Institute user is not associated with any partner institute",
        );
      }
      if (
        params.ownerType !== "INSTITUTE" ||
        params.ownerId.toLowerCase() !== authContext.instituteId.toLowerCase()
      ) {
        throw new ForbiddenError(
          "Tenant boundary violation: Institute users may only upload documents for their own institute",
        );
      }
    }

    // 2. Validate metadata input with Zod
    const parsedMetadata = DocumentUploadSchema.safeParse({
      ownerType: params.ownerType,
      ownerId: params.ownerId,
      documentType: params.documentType,
    });

    if (!parsedMetadata.success) {
      throw new ValidationError(
        "Invalid document upload metadata",
        parsedMetadata.error.format(),
      );
    }

    // 3. Centralized file validation (type, size, extension, dangerous names, magic bytes)
    const fileValidation = validateUploadFile({
      filename: params.filename,
      fileSizeBytes: params.fileBytes.byteLength,
      mimeType: params.mimeType,
      fileBytes: params.fileBytes,
    });

    if (!fileValidation.valid) {
      throw new ValidationError(fileValidation.error || "File validation failed");
    }

    // 4. Compute SHA-256 checksum using Web Crypto
    const hashBuffer = await crypto.subtle.digest(
      "SHA-256",
      params.fileBytes as unknown as ArrayBuffer,
    );
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const checksumSha256 = hashArray
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    // 5. Generate secure server-controlled R2 object key
    const documentId = crypto.randomUUID();
    const r2ObjectKey = generateSafeR2Key(
      params.ownerType,
      params.ownerId,
      fileValidation.extension!,
      documentId,
    );

    // 6. Upload file to private R2
    await r2Bucket.put(r2ObjectKey, params.fileBytes, {
      httpMetadata: {
        contentType: fileValidation.mimeType,
      },
      customMetadata: {
        documentId,
        ownerType: params.ownerType,
        ownerId: params.ownerId,
        uploadedBy: authContext.userId,
      },
    });

    // 7. Persist metadata in database
    await db.insert(documents).values({
      id: documentId,
      ownerType: params.ownerType,
      ownerId: params.ownerId,
      documentType: params.documentType,
      r2ObjectKey,
      originalFilename: fileValidation.normalizedFilename!,
      mimeType: fileValidation.mimeType!,
      fileSizeBytes: params.fileBytes.byteLength,
      checksumSha256,
      uploadStatus: "UPLOADED",
      createdByUserId: authContext.userId,
    });

    // 8. Record audit log
    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: authContext.clientCompanyId,
      entityType: "DOCUMENT",
      entityId: documentId,
      action: "DOCUMENT_UPLOAD",
      requestId: authContext.requestId,
      status: "SUCCESS",
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      afterState: {
        documentId,
        ownerType: params.ownerType,
        ownerId: params.ownerId,
        documentType: params.documentType,
        filename: fileValidation.normalizedFilename,
        sizeBytes: params.fileBytes.byteLength,
      },
    });

    // 9. Return sanitized metadata (never exposing raw R2 credentials or internal paths)
    return {
      id: documentId,
      ownerType: params.ownerType,
      ownerId: params.ownerId,
      documentType: params.documentType,
      originalFilename: fileValidation.normalizedFilename!,
      mimeType: fileValidation.mimeType!,
      fileSizeBytes: params.fileBytes.byteLength,
      checksumSha256,
      uploadStatus: "UPLOADED",
      createdAt: new Date().toISOString(),
    };
  }

  /**
   * Verify document access authorization and return document metadata.
   * Throws ForbiddenError if caller violates tenant boundaries (IDOR prevention).
   */
  static async verifyDocumentAccess(
    db: D1Client,
    authContext: AuthContext,
    documentId: string,
    action: "READ" | "DOWNLOAD" = "READ",
    ipAddress?: string | null,
    userAgent?: string | null,
  ): Promise<Document> {
    const [doc] = await db
      .select()
      .from(documents)
      .where(eq(documents.id, documentId))
      .limit(1);

    if (!doc) {
      throw new NotFoundError(`Document with ID '${documentId}' not found`);
    }

    // Enforce role-based tenant isolation
    let hasAccess = false;

    if (authContext.role === SystemRole.OPS) {
      // Internal OPS staff has global read access
      hasAccess = true;
    } else if (authContext.role === SystemRole.CLIENT) {
      if (authContext.clientCompanyId) {
        if (
          doc.ownerType === "CLIENT" &&
          doc.ownerId.toLowerCase() ===
            authContext.clientCompanyId.toLowerCase()
        ) {
          hasAccess = true;
        } else if (doc.ownerType === "EMPLOYEE") {
          // Client can access employee documents only if employee is deployed to them
          hasAccess = await ScopeService.verifyClientEmployeeAccess(
            db,
            authContext.clientCompanyId,
            doc.ownerId,
          );
        }
      }
    } else if (authContext.role === SystemRole.INSTITUTE) {
      if (
        authContext.instituteId &&
        doc.ownerType === "INSTITUTE" &&
        doc.ownerId.toLowerCase() === authContext.instituteId.toLowerCase()
      ) {
        hasAccess = true;
      }
    }

    if (!hasAccess) {
      // Audit log the denied document access attempt (IDOR defense)
      await AuditService.record(db, {
        actorUserId: authContext.userId,
        actorRole: authContext.role,
        clientCompanyId: authContext.clientCompanyId,
        entityType: "DOCUMENT",
        entityId: documentId,
        action: "DOCUMENT_ACCESS_DENIED",
        requestId: authContext.requestId,
        status: "DENIED",
        ipAddress,
        userAgent,
        reason: `Unauthorized attempt to ${action.toLowerCase()} document owned by ${doc.ownerType}:${doc.ownerId}`,
      });

      throw new ForbiddenError(
        "Access denied: You do not have permission to view or download this document",
      );
    }

    return doc;
  }

  /**
   * Retrieve document for download from private R2 storage.
   */
  static async getDocumentForDownload(
    db: D1Client,
    r2Bucket: R2Bucket,
    authContext: AuthContext,
    documentId: string,
    ipAddress?: string | null,
    userAgent?: string | null,
  ): Promise<{
    object: R2Object & R2ObjectBody;
    document: Document;
  }> {
    if (!r2Bucket) {
      throw new Error("Private document storage (R2) is not configured");
    }

    // 1. Check authorization & tenant scope
    const doc = await this.verifyDocumentAccess(
      db,
      authContext,
      documentId,
      "DOWNLOAD",
      ipAddress,
      userAgent,
    );

    // 2. Fetch object from private R2
    const r2Object = await r2Bucket.get(doc.r2ObjectKey);
    if (!r2Object) {
      throw new NotFoundError(
        "Document storage object not found in private bucket",
      );
    }

    // 3. Record download audit event
    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: authContext.clientCompanyId,
      entityType: "DOCUMENT",
      entityId: documentId,
      action: "DOCUMENT_DOWNLOAD",
      requestId: authContext.requestId,
      status: "SUCCESS",
      ipAddress,
      userAgent,
    });

    return {
      object: r2Object,
      document: doc,
    };
  }

  /**
   * Retrieve sanitized document metadata.
   */
  static async getDocumentMetadata(
    db: D1Client,
    authContext: AuthContext,
    documentId: string,
    ipAddress?: string | null,
    userAgent?: string | null,
  ): Promise<SanitizedDocumentMetadata> {
    const doc = await this.verifyDocumentAccess(
      db,
      authContext,
      documentId,
      "READ",
      ipAddress,
      userAgent,
    );

    return {
      id: doc.id,
      ownerType: doc.ownerType,
      ownerId: doc.ownerId,
      documentType: doc.documentType,
      originalFilename: doc.originalFilename,
      mimeType: doc.mimeType,
      fileSizeBytes: doc.fileSizeBytes,
      checksumSha256: doc.checksumSha256,
      uploadStatus: doc.uploadStatus,
      createdAt: doc.createdAt,
    };
  }
}
