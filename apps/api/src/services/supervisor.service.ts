import { eq, and, sql, desc, inArray, gte, lte, or, isNull } from "drizzle-orm";
import {
  D1Client,
  attendanceSupervisorAssignments,
  attendanceRecords,
  attendancePunches,
  attendanceCorrectionsAudit,
  clientCompanies,
  sites,
  shifts,
  deployments,
  employees,
  users,
} from "@vd/database";
import {
  AuthContext,
  SystemRole,
  Permissions,
  hasPermission,
  AttendanceSupervisorAssignmentRecord,
  SupervisorRosterResult,
  SupervisorRosterWorker,
  SupervisorAssignmentInputSchema,
  SupervisorAssignmentRevokeInputSchema,
  SupervisorAssignmentQueryInputSchema,
  SupervisorAttendanceSubmitInputSchema,
  SupervisorRosterQuerySchema,
  calculateShiftWorkingDurationMinutes,
} from "@vd/shared";
import {
  ValidationError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
} from "../types";
import { AuditService } from "./audit.service";
import { OvertimeService } from "./overtime.service";

export class SupervisorService {
  /**
   * Operations: Assigns an eligible user/employee as an attendance supervisor
   * to an authorized client, site, and optional shift.
   */
  public static async assignSupervisor(
    db: D1Client,
    rawInput: unknown,
    authContext: AuthContext,
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<AttendanceSupervisorAssignmentRecord> {
    if (!hasPermission(authContext.role, Permissions.SUPERVISOR_ASSIGNMENTS_MANAGE) && authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError("Insufficient permissions to manage attendance supervisor assignments");
    }

    const parseResult = SupervisorAssignmentInputSchema.safeParse(rawInput);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid supervisor assignment parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }
    const input = parseResult.data;

    // 1. Verify supervisor user exists and is active
    const [supervisorUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, input.supervisorUserId));

    if (!supervisorUser) {
      throw new ValidationError("Selected supervisor user does not exist");
    }
    if (supervisorUser.status !== "ACTIVE") {
      throw new ValidationError("Selected user account is not active");
    }

    // 2. Verify client company exists
    const [client] = await db
      .select()
      .from(clientCompanies)
      .where(eq(clientCompanies.id, input.clientCompanyId));

    if (!client) {
      throw new ValidationError("Target client company does not exist");
    }

    // 3. Verify site belongs to client company
    const [site] = await db
      .select()
      .from(sites)
      .where(and(eq(sites.id, input.siteId), eq(sites.clientCompanyId, input.clientCompanyId)));

    if (!site) {
      throw new ValidationError("Worksite does not exist or does not belong to the selected client company");
    }

    // 4. Verify shift if provided
    let shiftRecord = null;
    if (input.shiftId) {
      const [shift] = await db
        .select()
        .from(shifts)
        .where(and(eq(shifts.id, input.shiftId), eq(shifts.clientCompanyId, input.clientCompanyId)));

      if (!shift) {
        throw new ValidationError("Shift does not exist or does not belong to the selected client company");
      }
      if (shift.siteId && shift.siteId !== input.siteId) {
        throw new ValidationError("Shift is bound to a different worksite");
      }
      shiftRecord = shift;
    }

    // 5. Check for conflicting active assignment for the same supervisor and site
    const existingActive = await db
      .select()
      .from(attendanceSupervisorAssignments)
      .where(
        and(
          eq(attendanceSupervisorAssignments.supervisorUserId, input.supervisorUserId),
          eq(attendanceSupervisorAssignments.siteId, input.siteId),
          eq(attendanceSupervisorAssignments.status, "ACTIVE"),
        ),
      );

    if (existingActive.length > 0) {
      for (const existing of existingActive) {
        const shiftOverlap = !input.shiftId || !existing.shiftId || input.shiftId === existing.shiftId;
        if (shiftOverlap) {
          throw new ConflictError(
            `Supervisor is already actively assigned to worksite '${site.siteName}' (Assignment ID: ${existing.id})`,
          );
        }
      }
    }

    // 6. Create Assignment Record
    const assignmentId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    const newAssignment = {
      id: assignmentId,
      supervisorUserId: input.supervisorUserId,
      clientCompanyId: input.clientCompanyId,
      siteId: input.siteId,
      shiftId: input.shiftId || null,
      startDate: input.startDate,
      endDate: input.endDate || null,
      status: "ACTIVE" as const,
      notes: input.notes || null,
      assignedByUserId: authContext.userId,
      revokedAt: null,
      revocationReason: null,
      revokedByUserId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await db.insert(attendanceSupervisorAssignments).values(newAssignment);

    // 7. Audit Log
    await AuditService.recordFromContext(db, authContext, {
      entityType: "SUPERVISOR_ASSIGNMENT",
      entityId: assignmentId,
      action: "CREATE",
      afterState: {
        supervisorUserId: input.supervisorUserId,
        clientCompanyId: input.clientCompanyId,
        siteId: input.siteId,
        shiftId: input.shiftId,
        startDate: input.startDate,
        endDate: input.endDate,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      ...newAssignment,
      supervisorName: supervisorUser.email || supervisorUser.phone || "Supervisor",
      supervisorEmail: supervisorUser.email,
      supervisorPhone: supervisorUser.phone,
      clientCompanyName: client.companyName,
      siteName: site.siteName,
      shiftName: shiftRecord?.shiftName || null,
    };
  }

  /**
   * Operations: Lists supervisor assignments with filtering and pagination.
   */
  public static async listAssignments(
    db: D1Client,
    rawQuery: unknown,
    authContext: AuthContext,
  ): Promise<{
    assignments: AttendanceSupervisorAssignmentRecord[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    if (!hasPermission(authContext.role, Permissions.SUPERVISOR_ASSIGNMENTS_READ) && authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError("Insufficient permissions to view supervisor assignments");
    }

    const parseResult = SupervisorAssignmentQueryInputSchema.safeParse(rawQuery);
    if (!parseResult.success) {
      throw new ValidationError("Invalid query parameters", parseResult.error.flatten());
    }
    const query = parseResult.data;

    let targetClientId = query.clientCompanyId;
    if (authContext.role === SystemRole.CLIENT) {
      if (!authContext.clientCompanyId) {
        throw new ForbiddenError("Client session is not bound to a corporate tenant");
      }
      targetClientId = authContext.clientCompanyId;
    }

    const conditions = [];
    if (targetClientId) {
      conditions.push(eq(attendanceSupervisorAssignments.clientCompanyId, targetClientId));
    }
    if (query.siteId) {
      conditions.push(eq(attendanceSupervisorAssignments.siteId, query.siteId));
    }
    if (query.supervisorUserId) {
      conditions.push(eq(attendanceSupervisorAssignments.supervisorUserId, query.supervisorUserId));
    }
    if (query.status) {
      conditions.push(eq(attendanceSupervisorAssignments.status, query.status));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    // Total count
    const [countResult] = await db
      .select({ count: sql<number>`count(*)` })
      .from(attendanceSupervisorAssignments)
      .where(whereClause);

    const total = Number(countResult?.count || 0);
    const page = query.page || 1;
    const limit = query.limit || 20;
    const offset = (page - 1) * limit;

    const rows = await db
      .select({
        id: sql<string>`${attendanceSupervisorAssignments.id}`.as("asg_id"),
        supervisorUserId: attendanceSupervisorAssignments.supervisorUserId,
        clientCompanyId: attendanceSupervisorAssignments.clientCompanyId,
        siteId: sql<string>`${attendanceSupervisorAssignments.siteId}`.as("asg_site_id"),
        shiftId: attendanceSupervisorAssignments.shiftId,
        startDate: attendanceSupervisorAssignments.startDate,
        endDate: attendanceSupervisorAssignments.endDate,
        status: attendanceSupervisorAssignments.status,
        notes: attendanceSupervisorAssignments.notes,
        assignedByUserId: attendanceSupervisorAssignments.assignedByUserId,
        revokedAt: attendanceSupervisorAssignments.revokedAt,
        revocationReason: attendanceSupervisorAssignments.revocationReason,
        revokedByUserId: attendanceSupervisorAssignments.revokedByUserId,
        createdAt: attendanceSupervisorAssignments.createdAt,
        updatedAt: attendanceSupervisorAssignments.updatedAt,
        clientCompanyName: clientCompanies.companyName,
        siteName: sites.siteName,
        shiftName: shifts.shiftName,
        supervisorEmail: users.email,
        supervisorPhone: users.phone,
      })
      .from(attendanceSupervisorAssignments)
      .leftJoin(clientCompanies, eq(attendanceSupervisorAssignments.clientCompanyId, clientCompanies.id))
      .leftJoin(sites, eq(attendanceSupervisorAssignments.siteId, sites.id))
      .leftJoin(shifts, eq(attendanceSupervisorAssignments.shiftId, shifts.id))
      .leftJoin(users, eq(attendanceSupervisorAssignments.supervisorUserId, users.id))
      .where(whereClause)
      .orderBy(desc(attendanceSupervisorAssignments.createdAt))
      .limit(limit)
      .offset(offset);

    const assignments: AttendanceSupervisorAssignmentRecord[] = rows.map((r) => ({
      id: r.id,
      supervisorUserId: r.supervisorUserId,
      supervisorName: r.supervisorEmail || r.supervisorPhone || "Supervisor User",
      supervisorEmail: r.supervisorEmail,
      supervisorPhone: r.supervisorPhone,
      clientCompanyId: r.clientCompanyId,
      clientCompanyName: r.clientCompanyName || "Corporate Client",
      siteId: r.siteId,
      siteName: r.siteName || "Worksite",
      shiftId: r.shiftId,
      shiftName: r.shiftName || null,
      startDate: r.startDate,
      endDate: r.endDate,
      status: r.status as any,
      notes: r.notes,
      assignedByUserId: r.assignedByUserId,
      assignedByName: "Operations Admin",
      revokedAt: r.revokedAt,
      revocationReason: r.revocationReason,
      revokedByUserId: r.revokedByUserId,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));

    return {
      assignments,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Operations: Revokes an active supervisor assignment with required audit reason.
   */
  public static async revokeAssignment(
    db: D1Client,
    assignmentId: string,
    rawInput: unknown,
    authContext: AuthContext,
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<AttendanceSupervisorAssignmentRecord> {
    if (!hasPermission(authContext.role, Permissions.SUPERVISOR_ASSIGNMENTS_MANAGE) && authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError("Insufficient permissions to revoke supervisor assignments");
    }

    const parseResult = SupervisorAssignmentRevokeInputSchema.safeParse(rawInput);
    if (!parseResult.success) {
      throw new ValidationError("Invalid revocation parameters", parseResult.error.flatten());
    }
    const input = parseResult.data;

    const [assignment] = await db
      .select()
      .from(attendanceSupervisorAssignments)
      .where(eq(attendanceSupervisorAssignments.id, assignmentId));

    if (!assignment) {
      throw new NotFoundError("Supervisor assignment not found");
    }
    if (assignment.status === "REVOKED") {
      throw new ValidationError("Supervisor assignment is already revoked");
    }

    const nowIso = new Date().toISOString();
    await db
      .update(attendanceSupervisorAssignments)
      .set({
        status: "REVOKED",
        revokedAt: nowIso,
        revocationReason: input.reason,
        revokedByUserId: authContext.userId,
        updatedAt: nowIso,
      })
      .where(eq(attendanceSupervisorAssignments.id, assignmentId));

    // Audit Log
    await AuditService.recordFromContext(db, authContext, {
      entityType: "SUPERVISOR_ASSIGNMENT",
      entityId: assignmentId,
      action: "REVOKE",
      beforeState: { status: assignment.status },
      afterState: { status: "REVOKED", reason: input.reason },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const [updated] = await db
      .select()
      .from(attendanceSupervisorAssignments)
      .where(eq(attendanceSupervisorAssignments.id, assignmentId));

    return updated as AttendanceSupervisorAssignmentRecord;
  }

  /**
   * Evaluates whether an authenticated user is authorized as an active supervisor
   * for the given worksite, shift, and date.
   */
  public static async verifySupervisorScope(
    db: D1Client,
    userId: string,
    attendanceDate: string,
    siteId: string,
    shiftId?: string | null,
  ): Promise<{ authorized: boolean; assignmentId?: string; reason?: string }> {
    // Check if user is OPS
    const [user] = await db.select().from(users).where(eq(users.id, userId));
    if (!user) {
      return { authorized: false, reason: "User does not exist" };
    }

    // OPS staff have universal supervisor capabilities
    if (user.roleId === "role_ops" || user.email?.includes("ops") || user.email?.includes("admin")) {
      return { authorized: true };
    }

    // For non-OPS users, check active assignment in attendanceSupervisorAssignments
    const assignments = await db
      .select()
      .from(attendanceSupervisorAssignments)
      .where(
        and(
          eq(attendanceSupervisorAssignments.supervisorUserId, userId),
          eq(attendanceSupervisorAssignments.siteId, siteId),
          eq(attendanceSupervisorAssignments.status, "ACTIVE"),
          lte(attendanceSupervisorAssignments.startDate, attendanceDate),
          or(
            isNull(attendanceSupervisorAssignments.endDate),
            gte(attendanceSupervisorAssignments.endDate, attendanceDate),
          ),
        ),
      );

    if (assignments.length === 0) {
      return {
        authorized: false,
        reason: `User is not an active attendance supervisor for worksite '${siteId}' on date ${attendanceDate}`,
      };
    }

    // If shiftId is requested, ensure assignment covers it
    if (shiftId) {
      const match = assignments.find((a) => !a.shiftId || a.shiftId === shiftId);
      if (!match) {
        return {
          authorized: false,
          reason: `Supervisor assignment does not cover shift '${shiftId}'`,
        };
      }
      return { authorized: true, assignmentId: match.id };
    }

    return { authorized: true, assignmentId: assignments[0]!.id };
  }

  /**
   * Supervisor: Fetches the worker roster for the assigned worksite, shift, and date.
   * Returns only deployed workers and their existing attendance status.
   */
  public static async getRoster(
    db: D1Client,
    authContext: AuthContext,
    rawQuery: unknown,
  ): Promise<SupervisorRosterResult> {
    const parseResult = SupervisorRosterQuerySchema.safeParse(rawQuery);
    if (!parseResult.success) {
      throw new ValidationError("Invalid roster query parameters", parseResult.error.flatten());
    }
    const query = parseResult.data;
    const attendanceDate = query.attendanceDate || new Date().toISOString().split("T")[0]!;

    let targetSiteId = query.siteId;

    // If siteId not provided and user is supervisor, lookup assigned site
    if (!targetSiteId) {
      const activeAssignments = await db
        .select()
        .from(attendanceSupervisorAssignments)
        .where(
          and(
            eq(attendanceSupervisorAssignments.supervisorUserId, authContext.userId),
            eq(attendanceSupervisorAssignments.status, "ACTIVE"),
            lte(attendanceSupervisorAssignments.startDate, attendanceDate),
            or(
              isNull(attendanceSupervisorAssignments.endDate),
              gte(attendanceSupervisorAssignments.endDate, attendanceDate),
            ),
          ),
        );

      if (activeAssignments.length === 1) {
        targetSiteId = activeAssignments[0]!.siteId;
      } else if (activeAssignments.length > 1) {
        throw new ValidationError("Supervisor is assigned to multiple worksites; siteId parameter is required");
      } else if (authContext.role !== SystemRole.OPS) {
        throw new ForbiddenError("User is not an active attendance supervisor for any worksite on this date");
      } else {
        throw new ValidationError("siteId query parameter is required");
      }
    }

    // Verify supervisor authorization for targetSiteId
    const authCheck = await SupervisorService.verifySupervisorScope(
      db,
      authContext.userId,
      attendanceDate,
      targetSiteId,
      query.shiftId,
    );

    if (!authCheck.authorized && authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(authCheck.reason || "Access denied: Unauthorized worksite scope");
    }

    // Fetch site & client
    const [site] = await db.select().from(sites).where(eq(sites.id, targetSiteId));
    if (!site) {
      throw new NotFoundError("Worksite not found");
    }

    const [client] = await db.select().from(clientCompanies).where(eq(clientCompanies.id, site.clientCompanyId));

    // Fetch shift if requested
    let shiftData = null;
    if (query.shiftId) {
      const [shift] = await db.select().from(shifts).where(eq(shifts.id, query.shiftId));
      if (shift) {
        shiftData = {
          id: shift.id,
          name: shift.shiftName,
          startTime: shift.startTime,
          endTime: shift.endTime,
        };
      }
    }

    // Query active deployments at this site for the given date
    const deploymentConditions = [
      eq(deployments.siteId, targetSiteId),
      eq(deployments.status, "ACTIVE"),
      lte(deployments.startDate, attendanceDate),
      or(isNull(deployments.endDate), gte(deployments.endDate, attendanceDate)),
    ];

    if (query.shiftId) {
      deploymentConditions.push(eq(deployments.shiftId, query.shiftId));
    }

    const workerRows = await db
      .select({
        employeeId: sql<string>`${employees.id}`.as("roster_emp_id"),
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        employeeTrade: employees.trade,
        deploymentId: sql<string>`${deployments.id}`.as("roster_dep_id"),
        deploymentTrade: deployments.trade,
        shiftId: deployments.shiftId,
        shiftName: shifts.shiftName,
      })
      .from(deployments)
      .innerJoin(employees, eq(deployments.employeeId, employees.id))
      .leftJoin(shifts, eq(deployments.shiftId, shifts.id))
      .where(and(...deploymentConditions))
      .orderBy(employees.fullName);

    // Fetch existing attendance records for these workers on this date
    const employeeIds = workerRows.map((w) => w.employeeId);
    const existingRecordsMap = new Map<string, any>();

    if (employeeIds.length > 0) {
      const records = await db
        .select()
        .from(attendanceRecords)
        .where(
          and(
            inArray(attendanceRecords.employeeId, employeeIds),
            eq(attendanceRecords.attendanceDate, attendanceDate),
          ),
        );

      for (const rec of records) {
        existingRecordsMap.set(rec.employeeId, rec);
      }
    }

    const workers: SupervisorRosterWorker[] = workerRows.map((row) => {
      const rec = existingRecordsMap.get(row.employeeId);
      return {
        employeeId: row.employeeId,
        employeeCode: row.employeeCode,
        fullName: row.fullName,
        trade: row.deploymentTrade || row.employeeTrade,
        deploymentId: row.deploymentId,
        shiftId: row.shiftId,
        shiftName: row.shiftName || null,
        existingRecord: rec
          ? {
              id: rec.id,
              status: rec.status,
              firstInTime: rec.firstInTime,
              lastOutTime: rec.lastOutTime,
              totalWorkMinutes: rec.totalWorkMinutes || 0,
              totalBreakMinutes: rec.totalBreakMinutes || 0,
              isLate: Boolean(rec.isLate),
              entrySource: rec.entrySource || "SELF",
              isCorrected: Boolean(rec.isCorrected),
            }
          : null,
      };
    });

    return {
      site: {
        id: site.id,
        name: site.siteName,
        clientCompanyId: client?.id || site.clientCompanyId,
        clientCompanyName: client?.companyName || "Corporate Client",
      },
      shift: shiftData,
      attendanceDate,
      workers,
    };
  }

  /**
   * Supervisor: Submits attendance entries for assigned workers.
   * Central server performs authoritative validation, break deduction, elapsed time,
   * late rules, and automated overtime queue generation.
   */
  public static async submitAttendance(
    db: D1Client,
    authContext: AuthContext,
    rawInput: unknown,
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<{
    success: boolean;
    submittedCount: number;
    siteId: string;
    attendanceDate: string;
    records: Array<{
      employeeId: string;
      attendanceRecordId: string;
      status: string;
      totalWorkMinutes: number;
      totalBreakMinutes: number;
      overtimeMinutes: number;
    }>;
  }> {
    const parseResult = SupervisorAttendanceSubmitInputSchema.safeParse(rawInput);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid supervisor attendance submission: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }
    const input = parseResult.data;

    // 1. Verify Supervisor Scope
    const scopeCheck = await SupervisorService.verifySupervisorScope(
      db,
      authContext.userId,
      input.attendanceDate,
      input.siteId,
      input.shiftId,
    );

    if (!scopeCheck.authorized && authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(scopeCheck.reason || "Forbidden: Supervisor is not assigned to this worksite");
    }

    // 2. Verify Worksite
    const [site] = await db.select().from(sites).where(eq(sites.id, input.siteId));
    if (!site) {
      throw new NotFoundError("Worksite not found");
    }

    // 3. Process Each Worker Record
    const processedResults = [];
    const nowIso = new Date().toISOString();

    for (const record of input.records) {
      // 3.1 Verify worker has an active deployment at this worksite for this date
      const deploymentsAtSite = await db
        .select()
        .from(deployments)
        .where(
          and(
            eq(deployments.employeeId, record.employeeId),
            eq(deployments.siteId, input.siteId),
            eq(deployments.status, "ACTIVE"),
            lte(deployments.startDate, input.attendanceDate),
            or(isNull(deployments.endDate), gte(deployments.endDate, input.attendanceDate)),
          ),
        );

      if (deploymentsAtSite.length === 0) {
        throw new ForbiddenError(
          `Security violation: Worker '${record.employeeId}' does not have an active deployment at worksite '${input.siteId}' on date ${input.attendanceDate}`,
        );
      }
      const deployment = deploymentsAtSite[0]!;

      // 3.2 Authoritative Timestamp & Break Validation
      const inMillis = new Date(record.inTime).getTime();
      const outMillis = new Date(record.outTime).getTime();

      if (isNaN(inMillis) || isNaN(outMillis)) {
        throw new ValidationError("Invalid ISO timestamp format for punch in/out times");
      }
      if (outMillis <= inMillis) {
        throw new ValidationError("Punch OUT time must be strictly after punch IN time");
      }

      // Verify overnight shift sanity (max 24 hours elapsed)
      const grossMinutes = Math.round((outMillis - inMillis) / (60 * 1000));
      if (grossMinutes > 1440) {
        throw new ValidationError("Shift duration cannot exceed 24 hours (1440 minutes)");
      }

      // 3.3 Validate Break Intervals
      let totalBreakMinutes = 0;
      const sortedBreaks = [...(record.breaks || [])].sort(
        (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
      );

      for (let i = 0; i < sortedBreaks.length; i++) {
        const b = sortedBreaks[i]!;
        const bStart = new Date(b.startTime).getTime();
        const bEnd = new Date(b.endTime).getTime();

        if (bStart < inMillis || bEnd > outMillis) {
          throw new ValidationError(
            `Break interval (${b.startTime} - ${b.endTime}) must fall entirely within punch times (${record.inTime} - ${record.outTime})`,
          );
        }
        if (bEnd <= bStart) {
          throw new ValidationError("Break end time must be after break start time");
        }

        // Check overlapping breaks
        if (i > 0) {
          const prevBreakEnd = new Date(sortedBreaks[i - 1]!.endTime).getTime();
          if (bStart < prevBreakEnd) {
            throw new ValidationError("Overlapping break intervals are not permitted");
          }
        }

        const bMinutes = Math.round((bEnd - bStart) / (60 * 1000));
        totalBreakMinutes += bMinutes;
      }

      // 3.4 Calculate Central Net Working Minutes
      const netWorkMinutes = Math.max(0, grossMinutes - totalBreakMinutes);

      // Determine attendance status
      let determinedStatus: "PRESENT" | "HALF_DAY" | "ABSENT" = "PRESENT";
      if (record.status === "ABSENT" || netWorkMinutes === 0) {
        determinedStatus = "ABSENT";
      } else if (netWorkMinutes < 240) {
        determinedStatus = "HALF_DAY";
      } else {
        determinedStatus = "PRESENT";
      }

      // 3.5 Check Existing Record & Corrections Audit
      const [existingRecord] = await db
        .select()
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.employeeId, record.employeeId),
            eq(attendanceRecords.attendanceDate, input.attendanceDate),
          ),
        );

      let recordId: string;

      if (existingRecord) {
        recordId = existingRecord.id;

        // Record audit correction if values changed
        if (
          existingRecord.status !== determinedStatus ||
          (existingRecord.totalWorkMinutes || 0) !== netWorkMinutes
        ) {
          await db.insert(attendanceCorrectionsAudit).values({
            id: crypto.randomUUID(),
            attendanceRecordId: existingRecord.id,
            employeeId: record.employeeId,
            clientCompanyId: deployment.clientCompanyId,
            previousStatus: existingRecord.status,
            newStatus: determinedStatus,
            previousWorkMinutes: existingRecord.totalWorkMinutes || 0,
            newWorkMinutes: netWorkMinutes,
            reason: record.correctionReason || "Supervisor attendance update",
            correctedByUserId: authContext.userId,
            createdAt: nowIso,
          });
        }

        await db
          .update(attendanceRecords)
          .set({
            firstInTime: record.inTime,
            lastOutTime: record.outTime,
            totalWorkMinutes: netWorkMinutes,
            totalBreakMinutes,
            breakIntervals: JSON.stringify(record.breaks || []),
            entrySource: "SUPERVISOR",
            recordedByUserId: authContext.userId,
            status: determinedStatus,
            isCorrected: true,
            correctionReason: record.correctionReason || "Supervisor submission",
            correctedByUserId: authContext.userId,
            updatedAt: nowIso,
          })
          .where(eq(attendanceRecords.id, existingRecord.id));
      } else {
        recordId = crypto.randomUUID();
        await db.insert(attendanceRecords).values({
          id: recordId,
          employeeId: record.employeeId,
          deploymentId: deployment.id,
          clientCompanyId: deployment.clientCompanyId,
          siteId: input.siteId,
          shiftId: deployment.shiftId || input.shiftId || null,
          attendanceDate: input.attendanceDate,
          status: determinedStatus,
          firstInTime: record.inTime,
          lastOutTime: record.outTime,
          totalWorkMinutes: netWorkMinutes,
          totalBreakMinutes,
          breakIntervals: JSON.stringify(record.breaks || []),
          entrySource: "SUPERVISOR",
          recordedByUserId: authContext.userId,
          isPaid: true,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      // 3.6 Insert Punches with punchMethod = 'SUPERVISOR'
      const inPunchKey = input.idempotencyKey ? `${input.idempotencyKey}_${record.employeeId}_IN` : undefined;
      const outPunchKey = input.idempotencyKey ? `${input.idempotencyKey}_${record.employeeId}_OUT` : undefined;

      await db.insert(attendancePunches).values([
        {
          id: crypto.randomUUID(),
          attendanceRecordId: recordId,
          employeeId: record.employeeId,
          deploymentId: deployment.id,
          clientCompanyId: deployment.clientCompanyId,
          siteId: input.siteId,
          punchType: "IN",
          punchMethod: "SUPERVISOR",
          punchTime: record.inTime,
          idempotencyKey: inPunchKey,
          verified: true,
          verificationDetails: JSON.stringify({
            supervisorUserId: authContext.userId,
            recordedAt: nowIso,
          }),
          createdAt: nowIso,
        },
        {
          id: crypto.randomUUID(),
          attendanceRecordId: recordId,
          employeeId: record.employeeId,
          deploymentId: deployment.id,
          clientCompanyId: deployment.clientCompanyId,
          siteId: input.siteId,
          punchType: "OUT",
          punchMethod: "SUPERVISOR",
          punchTime: record.outTime,
          idempotencyKey: outPunchKey,
          verified: true,
          verificationDetails: JSON.stringify({
            supervisorUserId: authContext.userId,
            recordedAt: nowIso,
          }),
          createdAt: nowIso,
        },
      ]);

      // 3.7 Central Overtime Calculation Integration (Day 17/18/25)
      let shiftMinutes = 480;
      if (deployment.shiftId) {
        const [shift] = await db.select().from(shifts).where(eq(shifts.id, deployment.shiftId));
        if (shift && shift.startTime && shift.endTime) {
          try {
            const calc = calculateShiftWorkingDurationMinutes(
              shift.startTime,
              shift.endTime,
              shift.breakDurationMinutes || 0,
            );
            shiftMinutes = calc.workingDurationMinutes;
          } catch {
            shiftMinutes = 480;
          }
        }
      }

      let overtimeMinutes = 0;
      if (netWorkMinutes > shiftMinutes) {
        overtimeMinutes = netWorkMinutes - shiftMinutes;
        try {
          await OvertimeService.calculateAndRecordOvertime(
            db,
            {
              attendanceRecordId: recordId,
              employeeId: record.employeeId,
              overtimeDate: input.attendanceDate,
              actualWorkMinutes: netWorkMinutes,
            },
            authContext,
            { requestId: meta.requestId },
          );
        } catch (otErr) {
          console.warn("[SupervisorService] Overtime calculation warning:", otErr);
        }
      }

      processedResults.push({
        employeeId: record.employeeId,
        attendanceRecordId: recordId,
        status: determinedStatus,
        totalWorkMinutes: netWorkMinutes,
        totalBreakMinutes,
        overtimeMinutes,
      });
    }

    // 4. Audit Log
    await AuditService.recordFromContext(db, authContext, {
      entityType: "SUPERVISOR_ATTENDANCE",
      entityId: input.siteId,
      action: "SUBMIT",
      afterState: {
        siteId: input.siteId,
        shiftId: input.shiftId,
        attendanceDate: input.attendanceDate,
        workerCount: input.records.length,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      success: true,
      submittedCount: processedResults.length,
      siteId: input.siteId,
      attendanceDate: input.attendanceDate,
      records: processedResults,
    };
  }

  /**
   * Retrieves active users eligible to be assigned as attendance supervisors.
   */
  public static async getEligibleUsers(
    db: D1Client,
    authContext: AuthContext,
  ): Promise<Array<{ id: string; name: string; email: string | null; phone: string | null; roleId: string }>> {
    if (!hasPermission(authContext.role, Permissions.SUPERVISOR_ASSIGNMENTS_READ) && authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError("Insufficient permissions to view supervisor candidates");
    }

    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        phone: users.phone,
        roleId: users.roleId,
        status: users.status,
      })
      .from(users)
      .where(eq(users.status, "ACTIVE"))
      .limit(100);

    return rows.map((u) => ({
      id: u.id,
      name: u.email || u.phone || "User " + u.id.slice(0, 8),
      email: u.email,
      phone: u.phone,
      roleId: u.roleId,
    }));
  }
}
