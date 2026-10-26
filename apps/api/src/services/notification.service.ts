import { eq, and, desc, sql } from "drizzle-orm";
import {
  D1Client,
  notificationLogs,
  NotificationLog,
} from "@vd/database";
import {
  AuthContext,
  SystemRole,
  NotificationChannel,
  NOTIFICATION_TEMPLATES,
  renderNotificationTemplate,
  SendNotificationRequest,
  NotificationLogFilter,
} from "@vd/shared";
import { ForbiddenError, ValidationError } from "../types";
import { AuditService } from "./audit.service";

export interface NotificationProviderResult {
  success: boolean;
  providerMessageId?: string;
  error?: string;
}

export interface NotificationProvider {
  send(message: {
    to: string;
    channel: NotificationChannel;
    content: string;
    subject?: string;
  }): Promise<NotificationProviderResult>;
}

/**
 * Default Mock Provider for development, testing, and CI environments.
 * Simulates real provider latency and logs payloads. Fails if recipient contains "fail".
 */
export class MockNotificationProvider implements NotificationProvider {
  async send(message: {
    to: string;
    channel: NotificationChannel;
    content: string;
    subject?: string;
  }): Promise<NotificationProviderResult> {
    if (message.to.toLowerCase().includes("fail")) {
      return {
        success: false,
        error: `Simulated gateway failure for recipient: ${message.to}`,
      };
    }

    return {
      success: true,
      providerMessageId: `mock-msg-${crypto.randomUUID()}`,
    };
  }
}

export class NotificationService {
  private static defaultProvider: NotificationProvider = new MockNotificationProvider();

  /**
   * Configures a custom notification provider (e.g. for testing or production gateway).
   */
  public static setProvider(provider: NotificationProvider) {
    this.defaultProvider = provider;
  }

  public static resetProvider() {
    this.defaultProvider = new MockNotificationProvider();
  }

  /**
   * Day 53: Dispatches a template-based notification to SMS, WhatsApp, or Email.
   */
  public static async dispatchNotification(
    db: D1Client,
    input: SendNotificationRequest,
    authContext?: AuthContext,
    meta?: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<NotificationLog> {
    const templateDef = NOTIFICATION_TEMPLATES[input.templateId];
    if (!templateDef) {
      throw new ValidationError(`Unknown notification template: '${input.templateId}'`);
    }

    if (!templateDef.channels.includes(input.channel)) {
      throw new ValidationError(
        `Channel '${input.channel}' is not supported for template '${input.templateId}'. Supported: ${templateDef.channels.join(", ")}`,
      );
    }

    // Render message body
    const renderedMessage = renderNotificationTemplate(templateDef.templateText, input.payload);
    const subject = templateDef.subject;

    // Deduplication check: Check if identical notification was dispatched within past 60 seconds
    const payloadStr = JSON.stringify(input.payload);
    const oneMinuteAgo = new Date(Date.now() - 60000).toISOString();

    const existingRecent = await db
      .select()
      .from(notificationLogs)
      .where(
        and(
          eq(notificationLogs.recipient, input.recipient),
          eq(notificationLogs.channel, input.channel),
          eq(notificationLogs.templateId, input.templateId),
          eq(notificationLogs.status, "DELIVERED"),
          sql`${notificationLogs.sentAt} >= ${oneMinuteAgo}`,
        ),
      )
      .limit(1);

    if (existingRecent.length > 0 && existingRecent[0]!.templatePayloadJson === payloadStr) {
      return existingRecent[0]!;
    }

    // Dispatch through provider
    const dispatchResult = await this.defaultProvider.send({
      to: input.recipient,
      channel: input.channel,
      content: renderedMessage,
      subject,
    });

    const logId = crypto.randomUUID();
    const sentAt = new Date().toISOString();
    const status = dispatchResult.success ? "DELIVERED" : "FAILED";

    const [inserted] = await db
      .insert(notificationLogs)
      .values({
        id: logId,
        recipient: input.recipient,
        channel: input.channel,
        templateId: input.templateId,
        templatePayloadJson: payloadStr,
        renderedMessage,
        status,
        provider: "MOCK",
        providerMessageId: dispatchResult.providerMessageId || null,
        errorMessage: dispatchResult.error || null,
        sentAt,
      })
      .returning();

    // Record audit if authContext is present
    if (authContext) {
      await AuditService.record(db, {
        actorUserId: authContext.userId,
        actorRole: authContext.role,
        action: "NOTIFICATION_DISPATCHED",
        entityType: "NOTIFICATION",
        entityId: logId,
        reason: `Dispatched ${input.channel} to ${input.recipient} using template ${input.templateId} (${status})`,
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
      });
    }

    return inserted!;
  }

  /**
   * Day 53: Queries historical notification logs with filtering and pagination.
   */
  public static async listNotificationLogs(
    db: D1Client,
    filter: NotificationLogFilter,
    authContext: AuthContext,
  ): Promise<{ items: NotificationLog[]; total: number; limit: number; offset: number }> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError("Only Operations staff can view notification dispatch logs");
    }

    const conditions = [];
    if (filter.channel) {
      conditions.push(eq(notificationLogs.channel, filter.channel));
    }
    if (filter.status) {
      conditions.push(eq(notificationLogs.status, filter.status));
    }
    if (filter.templateId) {
      conditions.push(eq(notificationLogs.templateId, filter.templateId));
    }
    if (filter.recipient) {
      conditions.push(eq(notificationLogs.recipient, filter.recipient));
    }

    const baseQuery = db.select().from(notificationLogs);
    const countQuery = db
      .select({ count: sql<number>`count(*)` })
      .from(notificationLogs);

    const [items, countResult] = await Promise.all([
      conditions.length > 0
        ? baseQuery
            .where(and(...conditions))
            .orderBy(desc(notificationLogs.sentAt))
            .limit(filter.limit)
            .offset(filter.offset)
        : baseQuery
            .orderBy(desc(notificationLogs.sentAt))
            .limit(filter.limit)
            .offset(filter.offset),
      conditions.length > 0
        ? countQuery.where(and(...conditions))
        : countQuery,
    ]);

    const total = Number(countResult[0]?.count ?? 0);

    return {
      items,
      total,
      limit: filter.limit,
      offset: filter.offset,
    };
  }
}
