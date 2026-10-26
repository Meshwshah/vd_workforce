import { z } from "zod";

export const NotificationChannelSchema = z.enum(["SMS", "WHATSAPP", "EMAIL"]);
export type NotificationChannel = z.infer<typeof NotificationChannelSchema>;

export const NotificationStatusSchema = z.enum(["PENDING", "DELIVERED", "FAILED"]);
export type NotificationStatus = z.infer<typeof NotificationStatusSchema>;

export const NotificationTemplateIdSchema = z.enum([
  "OTP_LOGIN",
  "DEPLOYMENT_ASSIGNED",
  "OVERTIME_APPROVED",
  "PAYSLIP_GENERATED",
  "COMPLIANCE_REMINDER",
]);
export type NotificationTemplateId = z.infer<typeof NotificationTemplateIdSchema>;

export const NOTIFICATION_TEMPLATES: Record<
  NotificationTemplateId,
  {
    subject?: string;
    channels: NotificationChannel[];
    templateText: string;
  }
> = {
  OTP_LOGIN: {
    channels: ["SMS", "WHATSAPP"],
    templateText:
      "Your VD Workforce verification code is {otp}. Valid for 10 minutes. Do not share this code with anyone.",
  },
  DEPLOYMENT_ASSIGNED: {
    subject: "VD Workforce: New Deployment Assignment",
    channels: ["SMS", "WHATSAPP", "EMAIL"],
    templateText:
      "Hello {employeeName}, you have been deployed to {siteName} starting {startDate} for shift {shiftName}. Check your VD Workforce mobile app for details.",
  },
  OVERTIME_APPROVED: {
    subject: "VD Workforce: Overtime Approved",
    channels: ["SMS", "WHATSAPP", "EMAIL"],
    templateText:
      "Hello {employeeName}, your overtime of {otHours} hrs on {attendanceDate} has been approved.",
  },
  PAYSLIP_GENERATED: {
    subject: "VD Workforce: Payslip Generated",
    channels: ["SMS", "WHATSAPP", "EMAIL"],
    templateText:
      "Dear {employeeName}, your payslip for {periodMonth}/{periodYear} is now available in the employee portal. Net take-home: ₹{netPay}.",
  },
  COMPLIANCE_REMINDER: {
    subject: "VD Workforce Compliance Alert: Statutory Filing Due",
    channels: ["EMAIL", "WHATSAPP"],
    templateText:
      "Compliance Alert: Upcoming statutory filing for {periodMonth}/{periodYear} is due on {dueDate}. Please ensure all registers are audited.",
  },
};

/**
 * Interpolates `{variable}` placeholders inside templateText with variables dictionary.
 */
export function renderNotificationTemplate(
  templateText: string,
  variables: Record<string, any>,
): string {
  return templateText.replace(/{([a-zA-Z0-9_-]+)}/g, (match, key) => {
    return variables[key] !== undefined ? String(variables[key]) : match;
  });
}

export const SendNotificationRequestSchema = z.object({
  recipient: z.string().min(3).max(100),
  channel: NotificationChannelSchema,
  templateId: NotificationTemplateIdSchema,
  payload: z.record(z.any()),
});
export type SendNotificationRequest = z.infer<typeof SendNotificationRequestSchema>;

export const NotificationLogFilterSchema = z.object({
  channel: NotificationChannelSchema.optional(),
  status: NotificationStatusSchema.optional(),
  templateId: z.string().optional(),
  recipient: z.string().optional(),
  limit: z.coerce.number().min(1).max(200).default(50),
  offset: z.coerce.number().min(0).default(0),
});
export type NotificationLogFilter = z.infer<typeof NotificationLogFilterSchema>;
