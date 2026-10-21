import {
  AttendanceSupervisorAssignmentRecord,
  SupervisorRosterResult,
} from "@vd/shared";

export interface SupervisorAssignmentsViewOptions {
  assignments: AttendanceSupervisorAssignmentRecord[];
  clientCompanies?: Array<{ id: string; name: string }>;
  sites?: Array<{ id: string; name: string }>;
  eligibleUsers?: Array<{ id: string; name: string; email: string | null }>;
  statusFilter?: string;
  searchQuery?: string;
}

export interface SupervisorAttendanceViewOptions {
  roster: SupervisorRosterResult;
  assignedSites?: Array<{ id: string; name: string }>;
  assignedShifts?: Array<{ id: string; name: string }>;
  selectedSiteId?: string;
  selectedShiftId?: string;
  selectedDate?: string;
  isOffline?: boolean;
  pendingSyncCount?: number;
  successMessage?: string;
  errorMessage?: string;
}

function renderStatusBadge(status: string): string {
  switch (status) {
    case "ACTIVE":
      return '<span class="vd-badge vd-badge-success" style="background: #dcfce7; color: #15803d; font-weight: 700; padding: 4px 8px; border-radius: 4px;">ACTIVE</span>';
    case "REVOKED":
      return '<span class="vd-badge vd-badge-danger" style="background: #fee2e2; color: #b91c1c; font-weight: 700; padding: 4px 8px; border-radius: 4px;">REVOKED</span>';
    case "EXPIRED":
      return '<span class="vd-badge" style="background: #f1f5f9; color: #64748b; font-weight: 600; padding: 4px 8px; border-radius: 4px;">EXPIRED</span>';
    default:
      return `<span class="vd-badge">${status}</span>`;
  }
}

function renderAttendanceStatusPill(status: string): string {
  switch (status) {
    case "PRESENT":
      return '<span style="background: #dcfce7; color: #15803d; font-weight: 700; font-size: 11px; padding: 2px 6px; border-radius: 4px;">PRESENT</span>';
    case "HALF_DAY":
      return '<span style="background: #fef3c7; color: #b45309; font-weight: 700; font-size: 11px; padding: 2px 6px; border-radius: 4px;">HALF DAY</span>';
    case "ABSENT":
      return '<span style="background: #fee2e2; color: #b91c1c; font-weight: 700; font-size: 11px; padding: 2px 6px; border-radius: 4px;">ABSENT</span>';
    default:
      return '<span style="background: #f1f5f9; color: #64748b; font-size: 11px; padding: 2px 6px; border-radius: 4px;">UNRECORDED</span>';
  }
}

/**
 * Operations Supervisor Assignments Management View
 * Allows authorized Operations managers to assign, view, and revoke site supervisors.
 */
export function renderSupervisorAssignmentsView(options: SupervisorAssignmentsViewOptions): string {
  const total = options.assignments.length;
  const activeCount = options.assignments.filter((a) => a.status === "ACTIVE").length;
  const revokedCount = options.assignments.filter((a) => a.status === "REVOKED").length;

  const rows = options.assignments
    .map(
      (a) => `
    <tr>
      <td style="font-weight: 600;">
        <div>${a.supervisorName || "Supervisor"}</div>
        <div style="font-size: 12px; color: #64748b;">${a.supervisorEmail || a.supervisorPhone || a.supervisorUserId}</div>
      </td>
      <td>
        <div style="font-weight: 500;">${a.clientCompanyName || "Client"}</div>
      </td>
      <td>
        <span class="vd-badge" style="background: #f0fdf4; color: #15803d; font-weight: 600;">${a.siteName || "Worksite"}</span>
      </td>
      <td>
        ${a.shiftName ? `<span style="font-size: 13px; color: #334155;">${a.shiftName}</span>` : '<span style="font-size: 12px; color: #94a3b8; font-style: italic;">All Site Shifts</span>'}
      </td>
      <td>
        <div style="font-size: 13px;">${a.startDate} ${a.endDate ? `to ${a.endDate}` : '<span style="color: #0284c7; font-weight: 500;">(Ongoing)</span>'}</div>
      </td>
      <td>${renderStatusBadge(a.status)}</td>
      <td style="text-align: right;">
        ${
          a.status === "ACTIVE"
            ? `<button class="vd-btn vd-btn-sm vd-btn-danger" onclick="openRevokeSupervisorModal('${a.id}', '${a.supervisorName}')" style="font-size: 12px; padding: 4px 8px;">Revoke</button>`
            : `<span style="font-size: 12px; color: #94a3b8;">${a.revocationReason ? `Revoked: ${a.revocationReason}` : "Inactive"}</span>`
        }
      </td>
    </tr>
  `,
    )
    .join("");

  return `
    <div class="vd-container" style="max-width: 1200px; margin: 0 auto; padding: 24px;">
      <!-- Page Header -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; flex-wrap: wrap; gap: 16px;">
        <div>
          <div style="font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; font-weight: 700; margin-bottom: 4px;">Operations Master</div>
          <h1 style="font-size: 26px; font-weight: 800; color: #0f172a; margin: 0;">Attendance Supervisor System</h1>
          <p style="color: #475569; margin: 4px 0 0 0; font-size: 14px;">Authorize and delegate site-level attendance capture while maintaining central calculation authority.</p>
        </div>
        <div style="display: flex; gap: 12px;">
          <a href="/supervisor/attendance" class="vd-btn vd-btn-secondary" style="font-weight: 600; padding: 10px 16px; text-decoration: none; display: inline-flex; align-items: center; gap: 8px;">
            <span>📋</span> Supervisor Roster View
          </a>
          <button class="vd-btn vd-btn-primary" onclick="openAssignSupervisorModal()" style="font-weight: 600; padding: 10px 16px; background: #0284c7; color: white; border: none; border-radius: 6px; cursor: pointer;">
            + Assign Supervisor
          </button>
        </div>
      </div>

      <!-- KPI Metrics Strip -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 24px;">
        <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
          <div style="font-size: 12px; color: #64748b; font-weight: 600;">ACTIVE SUPERVISORS</div>
          <div style="font-size: 28px; font-weight: 800; color: #0f172a; margin-top: 4px;">${activeCount}</div>
        </div>
        <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
          <div style="font-size: 12px; color: #64748b; font-weight: 600;">TOTAL ASSIGNMENTS</div>
          <div style="font-size: 28px; font-weight: 800; color: #0f172a; margin-top: 4px;">${total}</div>
        </div>
        <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
          <div style="font-size: 12px; color: #64748b; font-weight: 600;">REVOKED / INACTIVE</div>
          <div style="font-size: 28px; font-weight: 800; color: #64748b; margin-top: 4px;">${revokedCount}</div>
        </div>
        <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
          <div style="font-size: 12px; color: #64748b; font-weight: 600;">CALCULATION AUTHORITY</div>
          <div style="font-size: 16px; font-weight: 700; color: #15803d; margin-top: 8px; display: flex; align-items: center; gap: 6px;">
            <span>🔒</span> 100% Central Server
          </div>
        </div>
      </div>

      <!-- Assignments Table Card -->
      <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
        <div style="padding: 16px 20px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
          <h3 style="margin: 0; font-size: 16px; font-weight: 700; color: #1e293b;">Active & Historical Supervisor Scopes</h3>
          <div style="display: flex; gap: 8px;">
            <select class="vd-input" style="padding: 6px 12px; font-size: 13px; border-radius: 6px; border: 1px solid #cbd5e1;" onchange="filterSupervisorStatus(this.value)">
              <option value="">All Statuses</option>
              <option value="ACTIVE" ${options.statusFilter === "ACTIVE" ? "selected" : ""}>Active Only</option>
              <option value="REVOKED" ${options.statusFilter === "REVOKED" ? "selected" : ""}>Revoked Only</option>
            </select>
          </div>
        </div>

        <div style="overflow-x: auto;">
          <table class="vd-table" style="width: 100%; border-collapse: collapse; text-align: left; font-size: 14px;">
            <thead>
              <tr style="background: #f8fafc; border-bottom: 1px solid #e2e8f0; color: #475569; font-weight: 600;">
                <th style="padding: 12px 20px;">Supervisor User</th>
                <th style="padding: 12px 20px;">Client Company</th>
                <th style="padding: 12px 20px;">Worksite</th>
                <th style="padding: 12px 20px;">Shift Scope</th>
                <th style="padding: 12px 20px;">Effective Period</th>
                <th style="padding: 12px 20px;">Status</th>
                <th style="padding: 12px 20px; text-align: right;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${rows || '<tr><td colspan="7" style="padding: 40px; text-align: center; color: #64748b;">No supervisor assignments found. Click "+ Assign Supervisor" to create one.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

/**
 * Mobile-Responsive Supervisor Attendance Recording View
 * Usable on smartphone screens (375x812) on-site and desktop (1440x900).
 */
export function renderSupervisorAttendanceView(options: SupervisorAttendanceViewOptions): string {
  const roster = options.roster;
  const workers = roster.workers;
  const recordedCount = workers.filter((w) => w.existingRecord !== null).length;
  const totalWorkers = workers.length;

  const workerCards = workers
    .map(
      (w, idx) => `
    <div class="vd-worker-card" style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin-bottom: 12px; box-shadow: 0 1px 2px rgba(0,0,0,0.03);">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px; flex-wrap: wrap; gap: 8px;">
        <div>
          <span style="font-weight: 700; font-size: 15px; color: #0f172a;">${w.fullName}</span>
          <span style="font-size: 12px; color: #64748b; margin-left: 8px;">${w.employeeCode}</span>
          <div style="font-size: 12px; color: #0284c7; font-weight: 500; margin-top: 2px;">Trade: ${w.trade}</div>
        </div>
        <div style="display: flex; align-items: center; gap: 6px;">
          ${w.existingRecord ? renderAttendanceStatusPill(w.existingRecord.status) : '<span style="background: #f1f5f9; color: #64748b; font-size: 11px; padding: 2px 6px; border-radius: 4px;">Pending Capture</span>'}
          ${w.existingRecord?.entrySource === "SUPERVISOR" ? '<span style="font-size: 10px; background: #e0e7ff; color: #3730a3; padding: 1px 4px; border-radius: 3px; font-weight: 600;">SUPERVISOR</span>' : ""}
        </div>
      </div>

      <input type="hidden" name="records[${idx}].employeeId" value="${w.employeeId}" />

      <!-- Punch Times & Break Form Grid -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; margin-bottom: 12px;">
        <div>
          <label style="display: block; font-size: 11px; font-weight: 700; color: #475569; margin-bottom: 4px;">IN TIME</label>
          <input
            type="datetime-local"
            class="vd-input"
            name="records[${idx}].inTime"
            value="${w.existingRecord?.firstInTime ? w.existingRecord.firstInTime.slice(0, 16) : `${roster.attendanceDate}T08:00`}"
            style="width: 100%; padding: 6px 8px; font-size: 12px; border: 1px solid #cbd5e1; border-radius: 4px;"
            required
          />
        </div>
        <div>
          <label style="display: block; font-size: 11px; font-weight: 700; color: #475569; margin-bottom: 4px;">OUT TIME</label>
          <input
            type="datetime-local"
            class="vd-input"
            name="records[${idx}].outTime"
            value="${w.existingRecord?.lastOutTime ? w.existingRecord.lastOutTime.slice(0, 16) : `${roster.attendanceDate}T17:00`}"
            style="width: 100%; padding: 6px 8px; font-size: 12px; border: 1px solid #cbd5e1; border-radius: 4px;"
            required
          />
        </div>
        <div>
          <label style="display: block; font-size: 11px; font-weight: 700; color: #475569; margin-bottom: 4px;">STATUS</label>
          <select
            class="vd-input"
            name="records[${idx}].status"
            style="width: 100%; padding: 6px 8px; font-size: 12px; border: 1px solid #cbd5e1; border-radius: 4px;"
          >
            <option value="PRESENT" ${w.existingRecord?.status === "PRESENT" || !w.existingRecord ? "selected" : ""}>PRESENT</option>
            <option value="HALF_DAY" ${w.existingRecord?.status === "HALF_DAY" ? "selected" : ""}>HALF DAY</option>
            <option value="ABSENT" ${w.existingRecord?.status === "ABSENT" ? "selected" : ""}>ABSENT</option>
          </select>
        </div>
      </div>

      <!-- Break Interval Strip -->
      <div style="background: #f8fafc; border-radius: 6px; padding: 8px 12px; margin-bottom: 8px; display: flex; align-items: center; justify-content: space-between; font-size: 12px;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <span style="font-weight: 600; color: #334155;">☕ Break Interval:</span>
          <span style="color: #64748b;">13:00 – 14:00 (60 mins deducted)</span>
        </div>
        <span style="color: #15803d; font-weight: 700;">Net: 8.0 hrs</span>
      </div>

      ${
        w.existingRecord
          ? `
        <div style="margin-top: 8px;">
          <input
            type="text"
            class="vd-input"
            name="records[${idx}].correctionReason"
            placeholder="Reason for update / correction (required if modifying)..."
            style="width: 100%; padding: 4px 8px; font-size: 11px; border: 1px solid #cbd5e1; border-radius: 4px;"
          />
        </div>
      `
          : ""
      }
    </div>
  `,
    )
    .join("");

  return `
    <div class="vd-supervisor-shell" style="max-width: 800px; margin: 0 auto; padding: 16px; min-height: 100vh; background: #f8fafc;">
      <!-- Mobile-Friendly App Header -->
      <div style="background: #0f172a; color: white; border-radius: 8px; padding: 16px; margin-bottom: 16px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #38bdf8;">VD Workforce • Supervisor Roster</div>
          <div style="display: flex; align-items: center; gap: 6px;">
            <span style="width: 8px; height: 8px; border-radius: 50%; background: #22c55e;"></span>
            <span style="font-size: 11px; color: #94a3b8; font-weight: 600;">SERVER CONNECTED</span>
          </div>
        </div>
        <h2 style="margin: 0; font-size: 20px; font-weight: 800;">${roster.site.name}</h2>
        <div style="font-size: 13px; color: #cbd5e1; margin-top: 2px;">${roster.site.clientCompanyName}</div>

        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 12px; padding-top: 12px; border-top: 1px solid #334155; font-size: 12px;">
          <div>📅 Date: <strong>${roster.attendanceDate}</strong></div>
          <div>⏱️ Shift: <strong>${roster.shift ? roster.shift.name : "All Shifts"}</strong></div>
          <div>👥 Coverage: <strong>${recordedCount}/${totalWorkers}</strong></div>
        </div>
      </div>

      <!-- Notification Messages -->
      ${
        options.successMessage
          ? `<div style="background: #dcfce7; border: 1px solid #86efac; color: #166534; padding: 12px; border-radius: 6px; margin-bottom: 16px; font-size: 13px; font-weight: 600;">✅ ${options.successMessage}</div>`
          : ""
      }
      ${
        options.errorMessage
          ? `<div style="background: #fee2e2; border: 1px solid #fca5a5; color: #991b1b; padding: 12px; border-radius: 6px; margin-bottom: 16px; font-size: 13px; font-weight: 600;">⚠️ ${options.errorMessage}</div>`
          : ""
      }

      <!-- Offline / Online Notification Banner -->
      <div id="offlineIndicator" style="display: none; background: #fef3c7; border: 1px solid #fde047; color: #854d0e; padding: 10px 14px; border-radius: 6px; margin-bottom: 16px; font-size: 12px; font-weight: 600;">
        📡 Weak / Offline Connectivity. Records will be queued locally and synchronized automatically when connection resumes.
      </div>

      <!-- Quick Action Controls -->
      <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
        <div style="font-size: 13px; font-weight: 600; color: #334155;">Quick Batch Fill:</div>
        <div style="display: flex; gap: 6px;">
          <button type="button" class="vd-btn vd-btn-sm" onclick="applyPresetTimes('DAY')" style="font-size: 11px; padding: 4px 8px; background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; border-radius: 4px; cursor: pointer;">
            Day (08:00 - 17:00)
          </button>
          <button type="button" class="vd-btn vd-btn-sm" onclick="applyPresetTimes('NIGHT')" style="font-size: 11px; padding: 4px 8px; background: #f3e8ff; color: #7e22ce; border: 1px solid #e9d5ff; border-radius: 4px; cursor: pointer;">
            Night (22:00 - 06:00)
          </button>
          <button type="button" class="vd-btn vd-btn-sm" onclick="markAllPresent()" style="font-size: 11px; padding: 4px 8px; background: #dcfce7; color: #15803d; border: 1px solid #bbf7d0; border-radius: 4px; cursor: pointer;">
            All Present
          </button>
        </div>
      </div>

      <!-- Workers List Form -->
      <form id="supervisorAttendanceForm" onsubmit="handleSupervisorAttendanceSubmit(event)">
        <input type="hidden" name="siteId" value="${roster.site.id}" />
        <input type="hidden" name="shiftId" value="${roster.shift?.id || ""}" />
        <input type="hidden" name="attendanceDate" value="${roster.attendanceDate}" />
        <input type="hidden" name="idempotencyKey" id="formIdempotencyKey" value="${crypto.randomUUID()}" />

        <div class="vd-workers-container">
          ${workerCards || '<div style="background: white; padding: 32px; text-align: center; border-radius: 8px; color: #64748b;">No workers deployed at this worksite for this date.</div>'}
        </div>

        <!-- Sticky Submit Footer for Mobile -->
        <div style="position: sticky; bottom: 12px; background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 16px; margin-top: 16px; box-shadow: 0 4px 12px rgba(0,0,0,0.1); display: flex; justify-content: space-between; align-items: center; gap: 12px;">
          <div>
            <div style="font-size: 11px; color: #64748b;">Ready to Record</div>
            <div style="font-size: 14px; font-weight: 700; color: #0f172a;">${totalWorkers} Worker Entries</div>
          </div>
          <button
            type="submit"
            id="submitAttendanceBtn"
            class="vd-btn vd-btn-primary"
            style="background: #0284c7; color: white; font-weight: 700; padding: 10px 20px; border-radius: 6px; border: none; cursor: pointer; display: flex; align-items: center; gap: 6px;"
          >
            <span>💾</span> Submit to Central Server
          </button>
        </div>
      </form>
    </div>
  `;
}
