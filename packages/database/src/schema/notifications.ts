import { sqliteTable, text, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const notificationLogs = sqliteTable(
  "notification_logs",
  {
    id: text("id").primaryKey(), // UUID v4
    recipient: text("recipient").notNull(), // Phone number (e.g. +919876543210) or email
    channel: text("channel").notNull(), // 'SMS', 'WHATSAPP', 'EMAIL'
    templateId: text("template_id").notNull(), // e.g. 'OTP_LOGIN', 'DEPLOYMENT_ASSIGNED', 'OVERTIME_APPROVED', 'PAYSLIP_GENERATED', 'COMPLIANCE_REMINDER'
    templatePayloadJson: text("template_payload_json"), // JSON payload used for template interpolation
    renderedMessage: text("rendered_message").notNull(), // Evaluated message body sent to recipient
    status: text("status").notNull().default("DELIVERED"), // 'PENDING', 'DELIVERED', 'FAILED'
    provider: text("provider").notNull().default("MOCK"), // 'MOCK', 'TWILIO', 'GUPSHUP', 'SENDGRID'
    providerMessageId: text("provider_message_id"),
    errorMessage: text("error_message"),
    sentAt: text("sent_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_notification_logs_recipient").on(table.recipient),
    index("idx_notification_logs_channel").on(table.channel),
    index("idx_notification_logs_status").on(table.status),
    index("idx_notification_logs_template").on(table.templateId),
    index("idx_notification_logs_sent_at").on(table.sentAt),
  ],
);

export type NotificationLog = typeof notificationLogs.$inferSelect;
export type NewNotificationLog = typeof notificationLogs.$inferInsert;
