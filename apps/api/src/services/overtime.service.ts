import {
  D1Client,
  overtimeRequests,
  attendanceRecords,
  deployments,
  employees,
  clientCompanies,
  sites,
  shifts,
  users,
} from "@vd/database";
import { eq, and, sql, desc, inArray } from "drizzle-orm";
import {
  AuthContext,
  OvertimeRecord,
  OvertimeListResult,
  OvertimeCalculationBreakdown,
  OvertimeSummaryMetrics,
  OvertimeCalculateSchema,
  OvertimeQuerySchema,
  OvertimeApprovalSchema,
  OvertimeRejectionSchema,
  OvertimeBatchApprovalSchema,
  SystemRole,
  OvertimeStatus,
  Permissions,
  hasPermission,
} from "@vd/shared";
import {
  NotFoundError,
  ForbiddenError,
  ValidationError,
} from "../types";
import { AuditService } from "./audit.service";

export const MIN_OVERTIME_THRESHOLD_MINUTES = 30; // Minimum 30 minutes excess before OT qualifies

export interface OvertimeCalculationInput {
  actualWorkMinutes: number;
  scheduledMinutes: number;
  breakDurationMinutes?: number;
  hourlyRatePaise?: number;
  rateMultiplier?: number;
}

export class OvertimeService {
  /**
   * Pure calculation engine: Determines eligible overtime minutes,
   * decimal hours, and integer paise compensation.
   */
  public static calculateOvertime(
    params: OvertimeCalculationInput,
  ): OvertimeCalculationBreakdown {
    const breakMinutes = params.breakDurationMinutes ?? 0;
    const scheduledMinutes = Math.max(0, params.scheduledMinutes);
    const actualWorkMinutes = Math.max(0, params.actualWorkMinutes);
    const hourlyRatePaise = Math.max(0, params.hourlyRatePaise ?? 0);
    const rateMultiplier = Math.max(1.0, params.rateMultiplier ?? 2.0);

    // Raw excess minutes worked beyond scheduled shift duration
    const rawExcessMinutes = Math.max(0, actualWorkMinutes - scheduledMinutes);

    // Threshold evaluation: Must exceed minimum threshold (30 minutes)
    if (rawExcessMinutes < MIN_OVERTIME_THRESHOLD_MINUTES) {
      return {
        actualWorkMinutes,
        scheduledMinutes,
        breakDurationMinutes: breakMinutes,
        netScheduledMinutes: scheduledMinutes,
        rawExcessMinutes,
        thresholdMinutes: MIN_OVERTIME_THRESHOLD_MINUTES,
        eligibleOtMinutes: 0,
        otHours: 0,
        hourlyRatePaise,
        rateMultiplier,
        estimatedPayPaise: 0,
        isEligible: false,
        ruleApplied: "BELOW_THRESHOLD_RULE",
        reason: `Excess work duration (${rawExcessMinutes}m) is below the minimum ${MIN_OVERTIME_THRESHOLD_MINUTES}-minute threshold`,
      };
    }

    // Rounding policy: Standard 15-minute block rounding down
    const eligibleOtMinutes = Math.floor(rawExcessMinutes / 15) * 15;
    const otHours = Math.round((eligibleOtMinutes / 60) * 100) / 100;

    // Integer Paise financial calculation: (minutes / 60) * rate * multiplier
    const estimatedPayPaise = Math.round(
      (eligibleOtMinutes / 60) * hourlyRatePaise * rateMultiplier,
    );

    return {
      actualWorkMinutes,
      scheduledMinutes,
      breakDurationMinutes: breakMinutes,
      netScheduledMinutes: scheduledMinutes,
      rawExcessMinutes,
      thresholdMinutes: MIN_OVERTIME_THRESHOLD_MINUTES,
      eligibleOtMinutes,
      otHours,
      hourlyRatePaise,
      rateMultiplier,
      estimatedPayPaise,
      isEligible: true,
      ruleApplied: "STANDARD_FACTORIES_ACT_2X_OVERTIME",
    };
  }

  /**
   * Helper to format a raw database row into a strongly typed OvertimeRecord.
   */
  public static toOvertimeRecord(
    row: typeof overtimeRequests.$inferSelect,
    meta?: {
      employeeCode?: string;
      employeeName?: string;
      employeeTrade?: string;
      clientCompanyName?: string;
      siteName?: string;
      shiftName?: string;
      approvedByName?: string | null;
    },
  ): OvertimeRecord {
    return {
      id: row.id,
      employeeId: row.employeeId,
      employeeCode: meta?.employeeCode,
      employeeName: meta?.employeeName,
      employeeTrade: meta?.employeeTrade,
      deploymentId: row.deploymentId,
      attendanceRecordId: row.attendanceRecordId,
      clientCompanyId: row.clientCompanyId,
      clientCompanyName: meta?.clientCompanyName,
      siteId: row.siteId,
      siteName: meta?.siteName,
      shiftId: row.shiftId,
      shiftName: meta?.shiftName,
      overtimeDate: row.overtimeDate,
      otMinutes: row.otMinutes,
      otHours: row.otHours,
      hourlyRatePaise: row.hourlyRatePaise,
      rateMultiplier: row.rateMultiplier,
      estimatedPayPaise: row.estimatedPayPaise,
      status: row.status as OvertimeStatus,
      approvedByUserId: row.approvedByUserId,
      approvedByName: meta?.approvedByName ?? null,
      approvedAt: row.approvedAt,
      rejectionReason: row.rejectionReason,
      notes: row.notes,
      approvalChannel: row.approvalChannel as "CLIENT" | "OPS" | null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  /**
   * Day 17: Calculates and records overtime for an employee attendance entry.
   * Enforces strict eligibility, shift validation, rate derivation, and idempotency.
   */
  public static async calculateAndRecordOvertime(
    db: D1Client,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      requestId: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ): Promise<{
    overtimeRequest: OvertimeRecord | null;
    breakdown: OvertimeCalculationBreakdown;
  }> {
    // Operations staff or authorized attendance supervisor can trigger overtime calculation
    if (
      authContext.role !== SystemRole.OPS &&
      !hasPermission(authContext.role, Permissions.SUPERVISOR_ATTENDANCE_RECORD) &&
      !hasPermission(authContext.role, Permissions.ATTENDANCE_MANAGE)
    ) {
      throw new ForbiddenError(
        "Only authorized operations or supervisor staff have authorization to calculate and record overtime",
      );
    }

    const parseResult = OvertimeCalculateSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid overtime calculation parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }

    const data = parseResult.data;

    // 1. Verify Employee Master exists and is active
    const employee = await db.query.employees.findFirst({
      where: eq(employees.id, data.employeeId),
    });

    if (!employee) {
      throw new NotFoundError(`Employee Master record not found: ${data.employeeId}`);
    }

    if (employee.employmentStatus === "TERMINATED" || employee.employmentStatus === "RESIGNED") {
      throw new ValidationError(
        `Cannot calculate overtime for inactive or terminated employee (${employee.employmentStatus})`,
      );
    }

    // 2. Verify Active Deployment covering the overtime date
    const activeDeployments = await db.query.deployments.findMany({
      where: and(
        eq(deployments.employeeId, data.employeeId),
        sql`${deployments.startDate} <= ${data.overtimeDate}`,
        sql`(${deployments.endDate} IS NULL OR ${deployments.endDate} >= ${data.overtimeDate})`,
        eq(deployments.status, "ACTIVE"),
      ),
    });

    if (activeDeployments.length === 0) {
      throw new ValidationError(
        `Employee has no active deployment on overtime date ${data.overtimeDate}`,
      );
    }

    const deployment = activeDeployments[0]!;

    // 3. Resolve Scheduled Shift Duration and break minutes
    let scheduledMinutes = data.scheduledMinutes ?? 480; // Default standard 8 hours (480m)
    let breakDurationMinutes = 60;
    let shiftId = deployment.shiftId;

    if (deployment.shiftId) {
      const shift = await db.query.shifts.findFirst({
        where: eq(shifts.id, deployment.shiftId),
      });

      if (shift) {
        breakDurationMinutes = shift.breakDurationMinutes ?? 60;
        // Compute scheduled net working duration
        const [startH, startM] = shift.startTime.split(":").map(Number);
        const [endH, endM] = shift.endTime.split(":").map(Number);
        const startTotal = (startH || 0) * 60 + (startM || 0);
        const endTotal = (endH || 0) * 60 + (endM || 0);
        let grossMinutes = endTotal - startTotal;
        if (grossMinutes < 0) {
          grossMinutes += 1440; // Overnight shift spanning midnight
        }
        scheduledMinutes = Math.max(30, grossMinutes - breakDurationMinutes);
      }
    }

    // 4. Resolve Actual Worked Minutes
    let actualWorkMinutes = data.actualWorkMinutes;
    let attendanceRecordId = data.attendanceRecordId ?? null;

    if (attendanceRecordId) {
      const attRecord = await db.query.attendanceRecords.findFirst({
        where: eq(attendanceRecords.id, attendanceRecordId),
      });

      if (!attRecord) {
        throw new NotFoundError(
          `Attendance Record not found: ${attendanceRecordId}`,
        );
      }

      if (attRecord.employeeId !== data.employeeId) {
        throw new ValidationError(
          "Attendance record employee mismatch: record does not belong to specified employee",
        );
      }

      if (actualWorkMinutes === undefined) {
        actualWorkMinutes = attRecord.totalWorkMinutes ?? 0;
      }
    }

    if (actualWorkMinutes === undefined || actualWorkMinutes <= 0) {
      throw new ValidationError(
        "Cannot calculate overtime: Attendance record has zero or missing worked minutes. Reconcile punches first.",
      );
    }

    // 5. Derive Hourly Wage Rate in integer paise
    let hourlyRatePaise = data.hourlyRatePaise;
    if (hourlyRatePaise === undefined) {
      if (deployment.billingCycle === "HOURLY") {
        hourlyRatePaise = deployment.billingRatePaise;
      } else if (deployment.billingCycle === "DAILY") {
        hourlyRatePaise = Math.round(deployment.billingRatePaise / 8);
      } else {
        // MONTHLY billing rate: standard 26 days, 8 hours/day = 208 working hours
        hourlyRatePaise = Math.round(deployment.billingRatePaise / (26 * 8));
      }
    }

    // 6. Execute Calculation Engine
    const breakdown = OvertimeService.calculateOvertime({
      actualWorkMinutes,
      scheduledMinutes,
      breakDurationMinutes,
      hourlyRatePaise,
      rateMultiplier: data.rateMultiplier,
    });

    // If overtime threshold was not met, return breakdown without creating OT request
    if (!breakdown.isEligible || breakdown.eligibleOtMinutes <= 0) {
      return {
        overtimeRequest: null,
        breakdown,
      };
    }

    // 7. Idempotent Persistence & Duplicate Prevention
    // Check if an overtime request already exists for this attendance record or (employee, date)
    let existingRecord = null;
    if (attendanceRecordId) {
      existingRecord = await db.query.overtimeRequests.findFirst({
        where: eq(overtimeRequests.attendanceRecordId, attendanceRecordId),
      });
    }

    if (!existingRecord) {
      existingRecord = await db.query.overtimeRequests.findFirst({
        where: and(
          eq(overtimeRequests.employeeId, data.employeeId),
          eq(overtimeRequests.overtimeDate, data.overtimeDate),
        ),
      });
    }

    const now = new Date().toISOString();
    let requestIdStr: string;

    if (existingRecord) {
      // Recalculate and update existing request
      requestIdStr = existingRecord.id;
      await db
        .update(overtimeRequests)
        .set({
          deploymentId: deployment.id,
          attendanceRecordId,
          clientCompanyId: deployment.clientCompanyId,
          siteId: deployment.siteId,
          shiftId,
          otMinutes: breakdown.eligibleOtMinutes,
          otHours: breakdown.otHours,
          hourlyRatePaise: breakdown.hourlyRatePaise,
          rateMultiplier: breakdown.rateMultiplier,
          estimatedPayPaise: breakdown.estimatedPayPaise,
          notes: data.notes ?? existingRecord.notes,
          updatedAt: now,
        })
        .where(eq(overtimeRequests.id, requestIdStr));

      await AuditService.record(db, {
        actorUserId: authContext.userId,
        actorRole: authContext.role,
        clientCompanyId: deployment.clientCompanyId,
        entityType: "OVERTIME",
        entityId: requestIdStr,
        action: "OVERTIME_RECALCULATED",
        status: "SUCCESS",
        beforeState: {
          otHours: existingRecord.otHours,
          estimatedPayPaise: existingRecord.estimatedPayPaise,
          status: existingRecord.status,
        },
        afterState: {
          otHours: breakdown.otHours,
          estimatedPayPaise: breakdown.estimatedPayPaise,
          status: existingRecord.status,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        requestId: meta.requestId,
      });
    } else {
      // Create new overtime request
      requestIdStr = crypto.randomUUID();
      await db.insert(overtimeRequests).values({
        id: requestIdStr,
        employeeId: data.employeeId,
        deploymentId: deployment.id,
        attendanceRecordId,
        clientCompanyId: deployment.clientCompanyId,
        siteId: deployment.siteId,
        shiftId,
        overtimeDate: data.overtimeDate,
        otMinutes: breakdown.eligibleOtMinutes,
        otHours: breakdown.otHours,
        hourlyRatePaise: breakdown.hourlyRatePaise,
        rateMultiplier: breakdown.rateMultiplier,
        estimatedPayPaise: breakdown.estimatedPayPaise,
        status: "PENDING",
        notes: data.notes ?? null,
        createdAt: now,
        updatedAt: now,
      });

      await AuditService.record(db, {
        actorUserId: authContext.userId,
        actorRole: authContext.role,
        clientCompanyId: deployment.clientCompanyId,
        entityType: "OVERTIME",
        entityId: requestIdStr,
        action: "OVERTIME_CALCULATED",
        status: "SUCCESS",
        afterState: {
          id: requestIdStr,
          employeeId: data.employeeId,
          overtimeDate: data.overtimeDate,
          otHours: breakdown.otHours,
          estimatedPayPaise: breakdown.estimatedPayPaise,
          status: "PENDING",
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        requestId: meta.requestId,
      });
    }

    const createdRecord = await OvertimeService.getOvertimeById(
      db,
      requestIdStr,
      authContext,
    );

    return {
      overtimeRequest: createdRecord,
      breakdown,
    };
  }

  /**
   * Retrieves single overtime request by ID with multi-tenant IDOR protection.
   */
  public static async getOvertimeById(
    db: D1Client,
    id: string,
    authContext: AuthContext,
  ): Promise<OvertimeRecord> {
    const row = await db.query.overtimeRequests.findFirst({
      where: eq(overtimeRequests.id, id),
    });

    if (!row) {
      throw new NotFoundError(`Overtime request not found: ${id}`);
    }

    // Tenant isolation check
    if (
      authContext.role === SystemRole.CLIENT &&
      row.clientCompanyId !== authContext.clientCompanyId
    ) {
      throw new ForbiddenError("Access denied: You cannot view overtime records for another client");
    }

    // Resolve correlated display names
    let employeeCode, employeeName, employeeTrade;
    const emp = await db.query.employees.findFirst({
      where: eq(employees.id, row.employeeId),
    });
    if (emp) {
      employeeCode = emp.employeeCode;
      employeeName = emp.fullName;
      employeeTrade = emp.trade;
    }

    let clientCompanyName;
    if (row.clientCompanyId) {
      const client = await db.query.clientCompanies.findFirst({
        where: eq(clientCompanies.id, row.clientCompanyId),
      });
      if (client) clientCompanyName = client.companyName;
    }

    let siteName;
    if (row.siteId) {
      const site = await db.query.sites.findFirst({
        where: eq(sites.id, row.siteId),
      });
      if (site) siteName = site.siteName;
    }

    let shiftName;
    if (row.shiftId) {
      const sh = await db.query.shifts.findFirst({
        where: eq(shifts.id, row.shiftId),
      });
      if (sh) shiftName = sh.shiftName;
    }

    let approvedByName: string | null = null;
    if (row.approvedByUserId) {
      const u = await db.query.users.findFirst({
        where: eq(users.id, row.approvedByUserId),
      });
      if (u) approvedByName = u.email;
    }

    return OvertimeService.toOvertimeRecord(row, {
      employeeCode,
      employeeName,
      employeeTrade,
      clientCompanyName,
      siteName,
      shiftName,
      approvedByName,
    });
  }

  /**
   * Lists overtime requests with multi-tenant filtering, pagination, and status checks.
   */
  public static async listOvertime(
    db: D1Client,
    rawQuery: unknown,
    authContext: AuthContext,
  ): Promise<OvertimeListResult> {
    const parseResult = OvertimeQuerySchema.safeParse(rawQuery);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid query parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }

    const q = parseResult.data;

    // Strict multi-tenant isolation: CLIENT role is locked to own clientCompanyId
    let effectiveClientCompanyId = q.clientCompanyId;
    if (authContext.role === SystemRole.CLIENT) {
      if (!authContext.clientCompanyId) {
        throw new ForbiddenError("Client user session is not bound to a corporate tenant");
      }
      effectiveClientCompanyId = authContext.clientCompanyId;
    }

    const conditions = [];

    if (effectiveClientCompanyId) {
      conditions.push(eq(overtimeRequests.clientCompanyId, effectiveClientCompanyId));
    }

    if (q.status && q.status !== "ALL") {
      conditions.push(eq(overtimeRequests.status, q.status));
    }

    if (q.siteId) {
      conditions.push(eq(overtimeRequests.siteId, q.siteId));
    }

    if (q.employeeId) {
      conditions.push(eq(overtimeRequests.employeeId, q.employeeId));
    }

    if (q.startDate) {
      conditions.push(sql`${overtimeRequests.overtimeDate} >= ${q.startDate}`);
    }

    if (q.endDate) {
      conditions.push(sql`${overtimeRequests.overtimeDate} <= ${q.endDate}`);
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    // Count query
    const countResult = await db
      .select({ count: sql<number>`count(*)` })
      .from(overtimeRequests)
      .where(whereClause);
    const total = Number(countResult[0]?.count ?? 0);

    const offset = (q.page - 1) * q.limit;
    const totalPages = Math.ceil(total / q.limit) || 1;

    // Sort order
    let sortCol = overtimeRequests.overtimeDate;
    if (q.sortBy === "otHours") sortCol = overtimeRequests.otHours as any;
    else if (q.sortBy === "estimatedPayPaise") sortCol = overtimeRequests.estimatedPayPaise as any;
    else if (q.sortBy === "createdAt") sortCol = overtimeRequests.createdAt as any;
    else if (q.sortBy === "status") sortCol = overtimeRequests.status as any;

    const rows = await db
      .select()
      .from(overtimeRequests)
      .where(whereClause)
      .orderBy(q.sortOrder === "asc" ? sortCol : desc(sortCol))
      .limit(q.limit)
      .offset(offset);

    // Fetch related names for presentation
    const empIds = [...new Set(rows.map((r) => r.employeeId))];
    const clientIds = [...new Set(rows.map((r) => r.clientCompanyId).filter(Boolean))] as string[];
    const siteIds = [...new Set(rows.map((r) => r.siteId).filter(Boolean))] as string[];
    const shiftIds = [...new Set(rows.map((r) => r.shiftId).filter(Boolean))] as string[];

    const empMap = new Map();
    if (empIds.length > 0) {
      const empRows = await db
        .select()
        .from(employees)
        .where(inArray(employees.id, empIds));
      for (const e of empRows) {
        empMap.set(e.id, e);
      }
    }

    const clientMap = new Map();
    if (clientIds.length > 0) {
      const clientRows = await db
        .select()
        .from(clientCompanies)
        .where(inArray(clientCompanies.id, clientIds));
      for (const c of clientRows) {
        clientMap.set(c.id, c.companyName);
      }
    }

    const siteMap = new Map();
    if (siteIds.length > 0) {
      const siteRows = await db
        .select()
        .from(sites)
        .where(inArray(sites.id, siteIds));
      for (const s of siteRows) {
        siteMap.set(s.id, s.siteName);
      }
    }

    const shiftMap = new Map();
    if (shiftIds.length > 0) {
      const shiftRows = await db
        .select()
        .from(shifts)
        .where(inArray(shifts.id, shiftIds));
      for (const sh of shiftRows) {
        shiftMap.set(sh.id, sh.shiftName);
      }
    }

    const resultItems: OvertimeRecord[] = rows.map((r) => {
      const emp = empMap.get(r.employeeId);
      return OvertimeService.toOvertimeRecord(r, {
        employeeCode: emp?.employeeCode,
        employeeName: emp?.fullName,
        employeeTrade: emp?.trade,
        clientCompanyName: r.clientCompanyId ? clientMap.get(r.clientCompanyId) : undefined,
        siteName: r.siteId ? siteMap.get(r.siteId) : undefined,
        shiftName: r.shiftId ? shiftMap.get(r.shiftId) : undefined,
      });
    });

    return {
      overtimeRequests: resultItems,
      total,
      page: q.page,
      limit: q.limit,
      totalPages,
    };
  }

  /**
   * Consolidates overtime summary metrics scoped by tenant.
   */
  public static async getOvertimeSummary(
    db: D1Client,
    authContext: AuthContext,
  ): Promise<OvertimeSummaryMetrics> {
    const conditions = [];

    if (authContext.role === SystemRole.CLIENT) {
      if (!authContext.clientCompanyId) {
        throw new ForbiddenError("Client session not bound to corporate tenant");
      }
      conditions.push(eq(overtimeRequests.clientCompanyId, authContext.clientCompanyId));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const rows = await db
      .select({
        status: overtimeRequests.status,
        otHours: overtimeRequests.otHours,
        estimatedPayPaise: overtimeRequests.estimatedPayPaise,
      })
      .from(overtimeRequests)
      .where(whereClause);

    let totalRequests = rows.length;
    let pendingCount = 0;
    let approvedCount = 0;
    let rejectedCount = 0;
    let totalOtHours = 0;
    let totalEstimatedPayPaise = 0;

    for (const r of rows) {
      if (r.status === "PENDING") pendingCount++;
      else if (r.status === "APPROVED") {
        approvedCount++;
        totalOtHours += r.otHours;
        totalEstimatedPayPaise += r.estimatedPayPaise;
      } else if (r.status === "REJECTED") rejectedCount++;
    }

    totalOtHours = Math.round(totalOtHours * 100) / 100;

    return {
      totalRequests,
      pendingCount,
      approvedCount,
      rejectedCount,
      totalOtHours,
      totalEstimatedPayPaise,
    };
  }

  // ============================================================================
  // DAY 18: APPROVAL WORKFLOW ENGINE
  // ============================================================================

  /**
   * Approves a single overtime request (OPS or authorized Client Supervisor).
   */
  public static async approveOvertime(
    db: D1Client,
    id: string,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      requestId: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ): Promise<OvertimeRecord> {
    // RBAC: OPS or CLIENT with approval permission
    if (authContext.role !== SystemRole.OPS && authContext.role !== SystemRole.CLIENT) {
      throw new ForbiddenError("You do not have authorization to approve overtime requests");
    }

    const parseResult = OvertimeApprovalSchema.safeParse(rawBody || {});
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid approval parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }

    const data = parseResult.data;

    const existing = await db.query.overtimeRequests.findFirst({
      where: eq(overtimeRequests.id, id),
    });

    if (!existing) {
      throw new NotFoundError(`Overtime request not found: ${id}`);
    }

    // Tenant isolation check
    if (
      authContext.role === SystemRole.CLIENT &&
      existing.clientCompanyId !== authContext.clientCompanyId
    ) {
      throw new ForbiddenError(
        "Access denied: You cannot approve overtime for another client's workers",
      );
    }

    // Terminal state defense: Cannot approve already rejected request without formal reset
    if (existing.status === "REJECTED") {
      throw new ValidationError(
        "Cannot approve a rejected overtime request without an operational recalculation or reset",
      );
    }

    const now = new Date().toISOString();
    let verifiedOtHours = existing.otHours;
    let verifiedOtMinutes = existing.otMinutes;
    let verifiedEstimatedPay = existing.estimatedPayPaise;

    if (data.verifiedOtHours !== undefined) {
      verifiedOtHours = data.verifiedOtHours;
      verifiedOtMinutes = Math.round(verifiedOtHours * 60);
      verifiedEstimatedPay = Math.round(
        verifiedOtHours * existing.hourlyRatePaise * existing.rateMultiplier,
      );
    }

    const approvalChannel = authContext.role === SystemRole.CLIENT ? "CLIENT" : "OPS";

    await db
      .update(overtimeRequests)
      .set({
        status: "APPROVED",
        otHours: verifiedOtHours,
        otMinutes: verifiedOtMinutes,
        estimatedPayPaise: verifiedEstimatedPay,
        approvedByUserId: authContext.userId,
        approvedAt: now,
        approvalChannel,
        notes: data.notes ?? existing.notes,
        updatedAt: now,
      })
      .where(eq(overtimeRequests.id, id));

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: existing.clientCompanyId ?? undefined,
      entityType: "OVERTIME",
      entityId: id,
      action: "OVERTIME_APPROVED",
      status: "SUCCESS",
      beforeState: {
        status: existing.status,
        otHours: existing.otHours,
        estimatedPayPaise: existing.estimatedPayPaise,
      },
      afterState: {
        status: "APPROVED",
        otHours: verifiedOtHours,
        estimatedPayPaise: verifiedEstimatedPay,
        approvedByUserId: authContext.userId,
        approvalChannel,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return OvertimeService.getOvertimeById(db, id, authContext);
  }

  /**
   * Rejects an overtime request with mandatory rejection reason.
   */
  public static async rejectOvertime(
    db: D1Client,
    id: string,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      requestId: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ): Promise<OvertimeRecord> {
    if (authContext.role !== SystemRole.OPS && authContext.role !== SystemRole.CLIENT) {
      throw new ForbiddenError("You do not have authorization to reject overtime requests");
    }

    const parseResult = OvertimeRejectionSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid rejection parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }

    const data = parseResult.data;

    const existing = await db.query.overtimeRequests.findFirst({
      where: eq(overtimeRequests.id, id),
    });

    if (!existing) {
      throw new NotFoundError(`Overtime request not found: ${id}`);
    }

    // Tenant isolation check
    if (
      authContext.role === SystemRole.CLIENT &&
      existing.clientCompanyId !== authContext.clientCompanyId
    ) {
      throw new ForbiddenError(
        "Access denied: You cannot reject overtime for another client's workers",
      );
    }

    const now = new Date().toISOString();
    const approvalChannel = authContext.role === SystemRole.CLIENT ? "CLIENT" : "OPS";

    await db
      .update(overtimeRequests)
      .set({
        status: "REJECTED",
        rejectionReason: data.rejectionReason,
        approvedByUserId: authContext.userId,
        approvedAt: now,
        approvalChannel,
        updatedAt: now,
      })
      .where(eq(overtimeRequests.id, id));

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: existing.clientCompanyId ?? undefined,
      entityType: "OVERTIME",
      entityId: id,
      action: "OVERTIME_REJECTED",
      status: "SUCCESS",
      beforeState: { status: existing.status },
      afterState: {
        status: "REJECTED",
        rejectionReason: data.rejectionReason,
        rejectedByUserId: authContext.userId,
        approvalChannel,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return OvertimeService.getOvertimeById(db, id, authContext);
  }

  /**
   * Batch approves multiple pending overtime requests in one operation.
   */
  public static async batchApproveOvertime(
    db: D1Client,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      requestId: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ): Promise<{
    approvedCount: number;
    requestIds: string[];
  }> {
    if (authContext.role !== SystemRole.OPS && authContext.role !== SystemRole.CLIENT) {
      throw new ForbiddenError("You do not have authorization to batch approve overtime");
    }

    const parseResult = OvertimeBatchApprovalSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid batch approval parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }

    const data = parseResult.data;

    // Load all targeted requests
    const targeted = await db
      .select()
      .from(overtimeRequests)
      .where(inArray(overtimeRequests.id, data.requestIds));

    if (targeted.length === 0) {
      throw new NotFoundError("None of the specified overtime requests were found");
    }

    // Verify tenant boundaries for all requests
    if (authContext.role === SystemRole.CLIENT) {
      for (const r of targeted) {
        if (r.clientCompanyId !== authContext.clientCompanyId) {
          throw new ForbiddenError(
            `Cross-tenant violation: request ${r.id} belongs to a different client company`,
          );
        }
      }
    }

    // Filter to only those in PENDING state
    const pendingIds = targeted
      .filter((r) => r.status === "PENDING")
      .map((r) => r.id);

    if (pendingIds.length === 0) {
      throw new ValidationError(
        "None of the selected requests are in PENDING state ready for approval",
      );
    }

    const now = new Date().toISOString();
    const approvalChannel = authContext.role === SystemRole.CLIENT ? "CLIENT" : "OPS";

    await db
      .update(overtimeRequests)
      .set({
        status: "APPROVED",
        approvedByUserId: authContext.userId,
        approvedAt: now,
        approvalChannel,
        updatedAt: now,
      })
      .where(inArray(overtimeRequests.id, pendingIds));

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: authContext.clientCompanyId ?? undefined,
      entityType: "OVERTIME",
      entityId: pendingIds.join(","),
      action: "OVERTIME_BATCH_APPROVED",
      status: "SUCCESS",
      afterState: {
        approvedCount: pendingIds.length,
        requestIds: pendingIds,
        approvedByUserId: authContext.userId,
        approvalChannel,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return {
      approvedCount: pendingIds.length,
      requestIds: pendingIds,
    };
  }
}
