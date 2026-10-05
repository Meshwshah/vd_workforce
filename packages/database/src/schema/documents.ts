import {
  sqliteTable,
  text,
  integer,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { users } from "./users";

export const documents = sqliteTable(
  "documents",
  {
    id: text("id").primaryKey(), // UUID v4
    ownerType: text("owner_type").notNull(), // 'CANDIDATE', 'EMPLOYEE', 'CLIENT', 'INSTITUTE'
    ownerId: text("owner_id").notNull(), // UUID of the owning entity
    documentType: text("document_type").notNull(), // 'AADHAAR', 'PAN', 'BANK_PASSBOOK', 'PASSPORT_PHOTO', 'RESUME', etc.
    r2ObjectKey: text("r2_object_key").notNull(), // Encrypted Cloudflare R2 object path
    originalFilename: text("original_filename").notNull(),
    mimeType: text("mime_type").notNull(),
    fileSizeBytes: integer("file_size_bytes").notNull(),
    checksumSha256: text("checksum_sha256"),
    uploadStatus: text("upload_status").notNull().default("PENDING_UPLOAD"), // 'PENDING_UPLOAD', 'UPLOADED', 'VERIFIED', 'REJECTED'
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_documents_r2_key_unique").on(table.r2ObjectKey),
    index("idx_documents_owner").on(table.ownerType, table.ownerId),
    index("idx_documents_type").on(table.documentType),
    index("idx_documents_status").on(table.uploadStatus),
  ],
);

export type Document = typeof documents.$inferSelect;
export type NewDocument = typeof documents.$inferInsert;
