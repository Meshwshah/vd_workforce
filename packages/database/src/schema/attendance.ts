import {
  sqliteTable,
  text,
  integer,
  real,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { employees } from "./employees";
import { deployments } from "./deployments";
import { sites } from "./sites";
import { shifts } from "./shifts";
import { clientCompanies } from "./clients";
import { users } from "./users";
import { leaveRequests } from "./leaves";

export const attendanceRecords = sqliteTable(
  "attendance_records",
  {
    id: text("id").primaryKey(), // UUID v4
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    deploymentId: text("deployment_id").references(() => deployments.id, {
      onDelete: "restrict",
    }),
    clientCompanyId: text("client_company_id").references(
      () => clientCompanies.id,
      { onDelete: "restrict" },
    ),
    siteId: text("site_id").references(() => sites.id, {
      onDelete: "restrict",
    }),
    shiftId: text("shift_id").references(() => shifts.id, {
      onDelete: "restrict",
    }),
    attendanceDate: text("attendance_date").notNull(), // 'YYYY-MM-DD'
    status: text("status").notNull().default("PRESENT"), // 'PRESENT', 'ABSENT', 'HALF_DAY', 'ON_LEAVE', 'WEEKLY_OFF', 'HOLIDAY'
    firstInTime: text("first_in_time"), // ISO-8601 UTC timestamp
    lastOutTime: text("last_out_time"), // ISO-8601 UTC timestamp
    totalWorkMinutes: integer("total_work_minutes").default(0),
    overtimeMinutes: integer("overtime_minutes").default(0),
    isLate: integer("is_late", { mode: "boolean" }).default(false),
    lateMinutes: integer("late_minutes").default(0),
    isCorrected: integer("is_corrected", { mode: "boolean" }).default(false),
    correctionReason: text("correction_reason"),
    correctedByUserId: text("corrected_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    isPaid: integer("is_paid", { mode: "boolean" }).notNull().default(true),
    leaveRequestId: text("leave_request_id").references(() => leaveRequests.id, {
      onDelete: "set null",
    }),
    entrySource: text("entry_source").notNull().default("SELF"), // 'SELF', 'SUPERVISOR', 'BIOMETRIC', 'OPS_CORRECTION'
    recordedByUserId: text("recorded_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    totalBreakMinutes: integer("total_break_minutes").notNull().default(0),
    breakIntervals: text("break_intervals"), // JSON array of break intervals
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_attendance_records_emp_date").on(
      table.employeeId,
      table.attendanceDate,
    ),
    index("idx_attendance_records_deployment").on(table.deploymentId),
    index("idx_attendance_records_client").on(table.clientCompanyId),
    index("idx_attendance_records_site_date").on(
      table.siteId,
      table.attendanceDate,
    ),
    index("idx_attendance_records_shift").on(table.shiftId),
    index("idx_attendance_records_status").on(table.status),
    index("idx_attendance_records_entry_source").on(table.entrySource),
  ],
);

export const attendancePunches = sqliteTable(
  "attendance_punches",
  {
    id: text("id").primaryKey(), // UUID v4
    attendanceRecordId: text("attendance_record_id").references(
      () => attendanceRecords.id,
      {
        onDelete: "cascade",
      },
    ),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    deploymentId: text("deployment_id").references(() => deployments.id, {
      onDelete: "restrict",
    }),
    clientCompanyId: text("client_company_id").references(
      () => clientCompanies.id,
      { onDelete: "restrict" },
    ),
    siteId: text("site_id").references(() => sites.id, {
      onDelete: "restrict",
    }),
    punchType: text("punch_type").notNull(), // 'IN', 'OUT'
    punchMethod: text("punch_method").notNull(), // 'GPS', 'QR', 'FACE', 'BIOMETRIC'
    punchTime: text("punch_time").notNull(), // Server-authoritative ISO-8601 timestamp
    latitude: real("latitude"),
    longitude: real("longitude"),
    deviceInfo: text("device_info"), // Hardware / App client information
    idempotencyKey: text("idempotency_key"), // Prevent duplicate punch replay
    verified: integer("verified", { mode: "boolean" }).notNull().default(true),
    verificationDetails: text("verification_details"), // JSON payload of verification metadata
    rawPayload: text("raw_payload"), // Original biometric / scanner telemetry packet
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_punches_emp_time").on(table.employeeId, table.punchTime),
    index("idx_punches_record").on(table.attendanceRecordId),
    index("idx_punches_site").on(table.siteId),
    index("idx_punches_client").on(table.clientCompanyId),
    index("idx_punches_idempotency").on(table.idempotencyKey),
  ],
);

// Biometric Devices Master Table (Day 22)
export const biometricDevices = sqliteTable(
  "biometric_devices",
  {
    id: text("id").primaryKey(), // UUID v4
    clientCompanyId: text("client_company_id")
      .notNull()
      .references(() => clientCompanies.id, { onDelete: "restrict" }),
    siteId: text("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "restrict" }),
    deviceName: text("device_name").notNull(),
    deviceSerial: text("device_serial").notNull(), // Unique hardware serial number
    deviceModel: text("device_model").notNull(), // e.g. 'ZKTECO_IN01', 'MANTRA_MFSTAB2', 'REALTIME_T52'
    apiKeyHash: text("api_key_hash").notNull(), // Salted SHA-256 hash of device integration key
    ipAddress: text("ip_address"),
    status: text("status").notNull().default("ACTIVE"), // 'ACTIVE', 'INACTIVE', 'OFFLINE'
    lastHeartbeatAt: text("last_heartbeat_at"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_biometric_device_serial").on(table.deviceSerial),
    index("idx_biometric_device_client").on(table.clientCompanyId),
    index("idx_biometric_device_site").on(table.siteId),
    index("idx_biometric_device_status").on(table.status),
  ],
);

// Biometric Device Worker Enrollment Mapping (Day 22)
export const biometricDeviceWorkers = sqliteTable(
  "biometric_device_workers",
  {
    id: text("id").primaryKey(), // UUID v4
    deviceId: text("device_id")
      .notNull()
      .references(() => biometricDevices.id, { onDelete: "cascade" }),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    biometricUserId: text("biometric_user_id").notNull(), // User pin/ID on the physical hardware terminal
    enrolledAt: text("enrolled_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_dev_worker_unique").on(
      table.deviceId,
      table.employeeId,
    ),
    uniqueIndex("idx_dev_biometric_uid").on(
      table.deviceId,
      table.biometricUserId,
    ),
    index("idx_dev_worker_emp").on(table.employeeId),
  ],
);

// Biometric Sync, Retry & Duplicate Processing Log (Day 23)
export const biometricSyncLogs = sqliteTable(
  "biometric_sync_logs",
  {
    id: text("id").primaryKey(), // UUID v4
    deviceId: text("device_id")
      .notNull()
      .references(() => biometricDevices.id, { onDelete: "restrict" }),
    eventId: text("event_id").notNull(), // Terminal log sequence ID
    syncStatus: text("sync_status").notNull().default("SUCCESS"), // 'SUCCESS', 'FAILED', 'RETRYING', 'IGNORED_DUPLICATE'
    retryCount: integer("retry_count").notNull().default(0),
    errorMessage: text("error_message"),
    payloadHash: text("payload_hash").notNull(),
    syncedAt: text("synced_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_sync_log_dev_event").on(table.deviceId, table.eventId),
    index("idx_sync_log_status").on(table.syncStatus),
  ],
);

// Site Dynamic QR Token / Nonces (Day 21)
export const siteQrNonces = sqliteTable(
  "site_qr_nonces",
  {
    id: text("id").primaryKey(), // UUID v4
    siteId: text("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "restrict" }),
    nonce: text("nonce").notNull(),
    expiresAt: text("expires_at").notNull(), // ISO-8601 expiry timestamp
    isUsed: integer("is_used", { mode: "boolean" }).notNull().default(false),
    usedByEmployeeId: text("used_by_employee_id").references(
      () => employees.id,
      { onDelete: "set null" },
    ),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_site_qr_nonce").on(table.nonce),
    index("idx_site_qr_site_exp").on(table.siteId, table.expiresAt),
  ],
);

// Attendance Corrections Audit Table (Day 24)
export const attendanceCorrectionsAudit = sqliteTable(
  "attendance_corrections_audit",
  {
    id: text("id").primaryKey(), // UUID v4
    attendanceRecordId: text("attendance_record_id")
      .notNull()
      .references(() => attendanceRecords.id, { onDelete: "cascade" }),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    clientCompanyId: text("client_company_id").references(
      () => clientCompanies.id,
      { onDelete: "restrict" },
    ),
    previousStatus: text("previous_status").notNull(),
    newStatus: text("new_status").notNull(),
    previousWorkMinutes: integer("previous_work_minutes").notNull(),
    newWorkMinutes: integer("new_work_minutes").notNull(),
    reason: text("reason").notNull(),
    correctedByUserId: text("corrected_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_corr_audit_record").on(table.attendanceRecordId),
    index("idx_corr_audit_emp").on(table.employeeId),
    index("idx_corr_audit_created").on(table.createdAt),
  ],
);

export type AttendanceRecord = typeof attendanceRecords.$inferSelect;
export type NewAttendanceRecord = typeof attendanceRecords.$inferInsert;
export type AttendancePunch = typeof attendancePunches.$inferSelect;
export type NewAttendancePunch = typeof attendancePunches.$inferInsert;
export type BiometricDevice = typeof biometricDevices.$inferSelect;
export type NewBiometricDevice = typeof biometricDevices.$inferInsert;
export type BiometricDeviceWorker = typeof biometricDeviceWorkers.$inferSelect;
export type NewBiometricDeviceWorker = typeof biometricDeviceWorkers.$inferInsert;
export type BiometricSyncLog = typeof biometricSyncLogs.$inferSelect;
export type NewBiometricSyncLog = typeof biometricSyncLogs.$inferInsert;
export type SiteQrNonce = typeof siteQrNonces.$inferSelect;
export type NewSiteQrNonce = typeof siteQrNonces.$inferInsert;
export type AttendanceCorrectionAudit = typeof attendanceCorrectionsAudit.$inferSelect;
export type NewAttendanceCorrectionAudit = typeof attendanceCorrectionsAudit.$inferInsert;
