import { eq, and, sql, desc, inArray, gte, lte } from "drizzle-orm";
import {
  D1Client,
  leaveRequests,
  employeeLeaveBalances,
  employees,
  users,
} from "@vd/database";
import {
  AuthContext,
  SystemRole,
  LeaveType,
  LeaveStatus,
  LeaveRequestRecord,
  LeaveBalanceRecord,
  LeaveListResult,
  LeaveApplySchema,
  LeaveQuerySchema,
  LeaveDecisionSchema,
} from "@vd/shared";
import {
  ValidationError,
  ForbiddenError,
  NotFoundError,
} from "../types";
import { AuditService } from "./audit.service";

/**
 * Default annual leave allocation quotas (Days 28-29)
 * Policy config note: Policy details unconfigured in official documents are marked REQUIRES CONFIRMATION.
 * Baseline statutory / standard quotas: Casual (12), Sick (12), Earned (15).
 */
export const DEFAULT_LEAVE_QUOTAS: Record<Exclude<LeaveType, "UNPAID">, number> = {
  CASUAL: 12.0,
  SICK: 12.0,
  EARNED: 15.0,
};

export class LeaveService {
  /**
   * Retrieves or initializes annual leave balances for an employee.
   */
  public static async getLeaveBalances(
    db: D1Client,
    employeeId: string,
    year?: number,
  ): Promise<LeaveBalanceRecord[]> {
    const activeYear = year || new Date().getFullYear();

    // 1. Fetch existing balances for this year
    const existingBalances = await db
      .select()
      .from(employeeLeaveBalances)
      .where(
        and(
          eq(employeeLeaveBalances.employeeId, employeeId),
          eq(employeeLeaveBalances.year, activeYear),
        ),
      );

    const balanceMap = new Map<string, typeof employeeLeaveBalances.$inferSelect>();
    for (const b of existingBalances) {
      balanceMap.set(b.leaveType, b);
    }

    const leaveTypes: LeaveType[] = ["CASUAL", "SICK", "EARNED", "UNPAID"];
    const results: LeaveBalanceRecord[] = [];

    for (const lt of leaveTypes) {
      if (lt === "UNPAID") {
        // Unpaid leave does not have a strict quota ceiling
        const unpaidRequests = await db
          .select()
          .from(leaveRequests)
          .where(
            and(
              eq(leaveRequests.employeeId, employeeId),
              eq(leaveRequests.leaveType, "UNPAID"),
              sql`strftime('%Y', ${leaveRequests.startDate}) = ${activeYear.toString()}`,
            ),
          );

        const usedDays = unpaidRequests
          .filter((r) => r.status === "APPROVED")
          .reduce((acc, r) => acc + r.daysCount, 0);
        const pendingDays = unpaidRequests
          .filter((r) => r.status === "PENDING")
          .reduce((acc, r) => acc + r.daysCount, 0);

        results.push({
          id: `unpaid-${employeeId}-${activeYear}`,
          employeeId,
          year: activeYear,
          leaveType: "UNPAID",
          allocatedDays: 0,
          usedDays,
          pendingDays,
          availableDays: 999, // Effectively unlimited unpaid / LOP
        });
        continue;
      }

      let row = balanceMap.get(lt);
      if (!row) {
        // Initialize default annual allocation
        const quota = DEFAULT_LEAVE_QUOTAS[lt];
        const newBalanceId = crypto.randomUUID();
        const nowIso = new Date().toISOString();

        await db.insert(employeeLeaveBalances).values({
          id: newBalanceId,
          employeeId,
          year: activeYear,
          leaveType: lt,
          allocatedDays: quota,
          usedDays: 0,
          pendingDays: 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        });

        row = {
          id: newBalanceId,
          employeeId,
          year: activeYear,
          leaveType: lt,
          allocatedDays: quota,
          usedDays: 0,
          pendingDays: 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
      }

      const available = Math.max(
        0,
        row.allocatedDays - row.usedDays - row.pendingDays,
      );

      results.push({
        id: row.id,
        employeeId: row.employeeId,
        year: row.year,
        leaveType: row.leaveType as LeaveType,
        allocatedDays: row.allocatedDays,
        usedDays: row.usedDays,
        pendingDays: row.pendingDays,
        availableDays: available,
      });
    }

    return results;
  }

  /**
   * Applies for employee leave with balance deduction and date-overlap checks.
   */
  public static async applyLeave(
    db: D1Client,
    rawInput: unknown,
    authContext: AuthContext,
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<LeaveRequestRecord> {
    const parseResult = LeaveApplySchema.safeParse(rawInput);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid leave application parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }
    const input = parseResult.data;

    // Resolve target employee
    let targetEmployeeId = authContext.employeeId;
    if (authContext.role === SystemRole.OPS) {
      const explicitEmpId = (rawInput as any).employeeId;
      if (explicitEmpId) targetEmployeeId = explicitEmpId;
    }

    if (!targetEmployeeId) {
      throw new ValidationError("Target employee ID is required for leave application");
    }

    // 1. Verify employee exists and is active
    const employeeRows = await db
      .select()
      .from(employees)
      .where(eq(employees.id, targetEmployeeId));

    if (employeeRows.length === 0) {
      throw new NotFoundError(`Employee with ID ${targetEmployeeId} not found`);
    }
    const emp = employeeRows[0]!;
    if (emp.employmentStatus !== "ACTIVE") {
      throw new ValidationError(
        `Employee ${emp.employeeCode} is currently ${emp.employmentStatus} and cannot apply for leave`,
      );
    }

    // 2. Overlap check: ensure no active PENDING or APPROVED leave on overlapping dates
    const overlappingLeaves = await db
      .select()
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.employeeId, targetEmployeeId),
          inArray(leaveRequests.status, ["PENDING", "APPROVED"]),
          sql`${leaveRequests.startDate} <= ${input.endDate}`,
          sql`${leaveRequests.endDate} >= ${input.startDate}`,
        ),
      );

    if (overlappingLeaves.length > 0) {
      const conflict = overlappingLeaves[0]!;
      throw new ValidationError(
        `Leave request overlaps with an existing leave application (${conflict.startDate} to ${conflict.endDate}, status: ${conflict.status})`,
      );
    }

    const startYear = parseInt(input.startDate.split("-")[0]!, 10);

    // 3. Balance verification for paid leaves
    if (input.leaveType !== "UNPAID") {
      const balances = await this.getLeaveBalances(db, targetEmployeeId, startYear);
      const targetBalance = balances.find((b) => b.leaveType === input.leaveType);

      if (!targetBalance || targetBalance.availableDays < input.daysCount) {
        throw new ValidationError(
          `Insufficient ${input.leaveType} balance. Available: ${targetBalance?.availableDays ?? 0} days, requested: ${input.daysCount} days`,
        );
      }

      // Reserve balance by updating pending_days
      await db
        .update(employeeLeaveBalances)
        .set({
          pendingDays: sql`${employeeLeaveBalances.pendingDays} + ${input.daysCount}`,
          updatedAt: new Date().toISOString(),
        })
        .where(
          and(
            eq(employeeLeaveBalances.employeeId, targetEmployeeId),
            eq(employeeLeaveBalances.year, startYear),
            eq(employeeLeaveBalances.leaveType, input.leaveType),
          ),
        );
    }

    // 4. Record Leave Request
    const requestId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const isPaid = input.leaveType !== "UNPAID";

    const newRequestPayload = {
      id: requestId,
      employeeId: targetEmployeeId,
      leaveType: input.leaveType,
      startDate: input.startDate,
      endDate: input.endDate,
      daysCount: input.daysCount,
      isPaid,
      reason: input.reason,
      status: "PENDING" as LeaveStatus,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await db.insert(leaveRequests).values(newRequestPayload);

    // 5. Audit Log
    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "LEAVE_APPLIED",
      entityType: "LEAVE_REQUEST",
      entityId: requestId,
      reason: `Employee ${emp.employeeCode} (${emp.fullName}) submitted ${input.leaveType} leave for ${input.daysCount} day(s) from ${input.startDate} to ${input.endDate}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      afterState: newRequestPayload,
    });

    return {
      ...newRequestPayload,
      employeeName: emp.fullName,
      employeeCode: emp.employeeCode,
    };
  }

  /**
   * Cancels a pending leave request (by employee or ops), restoring reserved balance.
   */
  public static async cancelLeave(
    db: D1Client,
    leaveId: string,
    authContext: AuthContext,
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<LeaveRequestRecord> {
    const rows = await db
      .select()
      .from(leaveRequests)
      .where(eq(leaveRequests.id, leaveId));

    if (rows.length === 0) {
      throw new NotFoundError(`Leave request ${leaveId} not found`);
    }
    const record = rows[0]!;

    if (record.status !== "PENDING") {
      throw new ValidationError(`Cannot cancel leave request in '${record.status}' status. Only PENDING requests can be cancelled.`);
    }

    // Ownership check for employees
    if (authContext.role === SystemRole.EMPLOYEE && record.employeeId !== authContext.employeeId) {
      throw new ForbiddenError("Cannot cancel another employee's leave request");
    }

    const startYear = parseInt(record.startDate.split("-")[0]!, 10);
    const nowIso = new Date().toISOString();

    // Restore pending balance for paid leaves
    if (record.leaveType !== "UNPAID") {
      await db
        .update(employeeLeaveBalances)
        .set({
          pendingDays: sql`MAX(0, ${employeeLeaveBalances.pendingDays} - ${record.daysCount})`,
          updatedAt: nowIso,
        })
        .where(
          and(
            eq(employeeLeaveBalances.employeeId, record.employeeId),
            eq(employeeLeaveBalances.year, startYear),
            eq(employeeLeaveBalances.leaveType, record.leaveType),
          ),
        );
    }

    // Update status to CANCELLED
    await db
      .update(leaveRequests)
      .set({
        status: "CANCELLED",
        updatedAt: nowIso,
      })
      .where(eq(leaveRequests.id, leaveId));

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "LEAVE_CANCELLED",
      entityType: "LEAVE_REQUEST",
      entityId: leaveId,
      reason: `Leave request ${leaveId} cancelled by user ${authContext.userId}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      beforeState: { status: "PENDING" },
      afterState: { status: "CANCELLED" },
    });

    return {
      ...record,
      status: "CANCELLED",
      leaveType: record.leaveType as LeaveType,
      updatedAt: nowIso,
    };
  }

  /**
   * Lists leave requests with pagination and role-based tenant filtering.
   */
  public static async listLeaveRequests(
    db: D1Client,
    rawQuery: unknown,
    authContext: AuthContext,
  ): Promise<LeaveListResult> {
    const parseResult = LeaveQuerySchema.safeParse(rawQuery);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid leave query parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }
    const q = parseResult.data;

    let targetEmployeeId = q.employeeId;
    if (authContext.role === SystemRole.EMPLOYEE) {
      if (!authContext.employeeId) {
        throw new ForbiddenError("Employee session is not linked to a master employee profile");
      }
      targetEmployeeId = authContext.employeeId;
    }

    const conditions: any[] = [];
    if (targetEmployeeId) {
      conditions.push(eq(leaveRequests.employeeId, targetEmployeeId));
    }
    if (q.status && q.status !== "ALL") {
      conditions.push(eq(leaveRequests.status, q.status));
    }
    if (q.leaveType && q.leaveType !== "ALL") {
      conditions.push(eq(leaveRequests.leaveType, q.leaveType));
    }
    if (q.year) {
      conditions.push(sql`strftime('%Y', ${leaveRequests.startDate}) = ${q.year.toString()}`);
    }
    if (q.startDate) {
      conditions.push(gte(leaveRequests.startDate, q.startDate));
    }
    if (q.endDate) {
      conditions.push(lte(leaveRequests.endDate, q.endDate));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    // Count total
    const countRes = await db
      .select({ count: sql<number>`count(*)` })
      .from(leaveRequests)
      .where(whereClause);
    const total = Number(countRes[0]?.count || 0);

    const offset = (q.page - 1) * q.limit;
    const rows = await db
      .select({
        req: leaveRequests,
        empName: employees.fullName,
        empCode: employees.employeeCode,
        approverEmail: users.email,
      })
      .from(leaveRequests)
      .leftJoin(employees, eq(leaveRequests.employeeId, employees.id))
      .leftJoin(users, eq(leaveRequests.approvedByUserId, users.id))
      .where(whereClause)
      .orderBy(desc(leaveRequests.createdAt))
      .limit(q.limit)
      .offset(offset);

    const resultItems: LeaveRequestRecord[] = rows.map((r) => ({
      ...r.req,
      leaveType: r.req.leaveType as LeaveType,
      status: r.req.status as LeaveStatus,
      employeeName: r.empName || undefined,
      employeeCode: r.empCode || undefined,
      approvedByName: r.approverEmail || undefined,
    }));

    return {
      leaveRequests: resultItems,
      total,
      page: q.page,
      limit: q.limit,
      totalPages: Math.ceil(total / q.limit) || 1,
    };
  }

  /**
   * Day 29: Decides on a pending leave request (Approve / Reject).
   */
  public static async decideLeave(
    db: D1Client,
    leaveId: string,
    rawInput: unknown,
    authContext: AuthContext,
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<LeaveRequestRecord> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError("Only Operations staff can approve or reject leave requests");
    }

    const parseResult = LeaveDecisionSchema.safeParse(rawInput);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid leave decision parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }
    const input = parseResult.data;

    const rows = await db
      .select()
      .from(leaveRequests)
      .where(eq(leaveRequests.id, leaveId));

    if (rows.length === 0) {
      throw new NotFoundError(`Leave request ${leaveId} not found`);
    }
    const record = rows[0]!;

    if (record.status !== "PENDING") {
      throw new ValidationError(`Cannot decide on leave request in '${record.status}' status`);
    }

    const startYear = parseInt(record.startDate.split("-")[0]!, 10);
    const nowIso = new Date().toISOString();

    if (input.action === "APPROVE") {
      // 1. Move from pending to used in balance
      if (record.leaveType !== "UNPAID") {
        await db
          .update(employeeLeaveBalances)
          .set({
            pendingDays: sql`MAX(0, ${employeeLeaveBalances.pendingDays} - ${record.daysCount})`,
            usedDays: sql`${employeeLeaveBalances.usedDays} + ${record.daysCount}`,
            updatedAt: nowIso,
          })
          .where(
            and(
              eq(employeeLeaveBalances.employeeId, record.employeeId),
              eq(employeeLeaveBalances.year, startYear),
              eq(employeeLeaveBalances.leaveType, record.leaveType),
            ),
          );
      }

      await db
        .update(leaveRequests)
        .set({
          status: "APPROVED",
          approvedByUserId: authContext.userId,
          approvedAt: nowIso,
          updatedAt: nowIso,
        })
        .where(eq(leaveRequests.id, leaveId));

      await AuditService.record(db, {
        actorUserId: authContext.userId,
        actorRole: authContext.role,
        action: "LEAVE_APPROVED",
        entityType: "LEAVE_REQUEST",
        entityId: leaveId,
        reason: `Leave request ${leaveId} approved by ${authContext.userId}`,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        beforeState: { status: "PENDING" },
        afterState: { status: "APPROVED", approvedByUserId: authContext.userId, approvedAt: nowIso },
      });

      return {
        ...record,
        status: "APPROVED",
        leaveType: record.leaveType as LeaveType,
        approvedByUserId: authContext.userId,
        approvedAt: nowIso,
        updatedAt: nowIso,
      };
    } else {
      // REJECT
      if (record.leaveType !== "UNPAID") {
        await db
          .update(employeeLeaveBalances)
          .set({
            pendingDays: sql`MAX(0, ${employeeLeaveBalances.pendingDays} - ${record.daysCount})`,
            updatedAt: nowIso,
          })
          .where(
            and(
              eq(employeeLeaveBalances.employeeId, record.employeeId),
              eq(employeeLeaveBalances.year, startYear),
              eq(employeeLeaveBalances.leaveType, record.leaveType),
            ),
          );
      }

      await db
        .update(leaveRequests)
        .set({
          status: "REJECTED",
          rejectionReason: input.rejectionReason,
          updatedAt: nowIso,
        })
        .where(eq(leaveRequests.id, leaveId));

      await AuditService.record(db, {
        actorUserId: authContext.userId,
        actorRole: authContext.role,
        action: "LEAVE_REJECTED",
        entityType: "LEAVE_REQUEST",
        entityId: leaveId,
        reason: `Leave request ${leaveId} rejected by ${authContext.userId}: ${input.rejectionReason}`,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        beforeState: { status: "PENDING" },
        afterState: { status: "REJECTED", rejectionReason: input.rejectionReason },
      });

      return {
        ...record,
        status: "REJECTED",
        leaveType: record.leaveType as LeaveType,
        rejectionReason: input.rejectionReason,
        updatedAt: nowIso,
      };
    }
  }
}
