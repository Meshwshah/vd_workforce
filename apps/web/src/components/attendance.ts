/**
 * VD Workforce - Operations Live Attendance & Biometrics UI Components
 * Days 19–25 Implementation: Live Attendance Table, Geofence & Device Status,
 * QR Code Generator, Biometric Scanner Registration, Audited Corrections,
 * and Punch-Based Overtime Integration.
 */

import {
  AttendanceRecord,
  AttendanceLiveSummaryMetrics,
  BiometricDeviceRecord,
  SystemRole,
} from "@vd/shared";
import { WebAppContext } from "../types";
import {
  renderBreadcrumbs,
  renderPageHeader,
  renderPageContainer,
  renderContentSection,
} from "./layout";
import {
  renderDataTable,
  renderTableToolbar,
  renderSearchField,
  renderFilterSelect,
  renderPagination,
  DataTableColumn,
} from "./data-table";
import { renderStatusBadge } from "./badges";
import { renderStatCard } from "./cards";
import { renderModal, renderAlert } from "./feedback";
import { renderSkeletonTable } from "./loading";
import { renderForbiddenState } from "./states";

export interface AttendancePageOptions {
  attendanceRecords: AttendanceRecord[];
  summaryMetrics?: AttendanceLiveSummaryMetrics;
  total: number;
  page: number;
  limit: number;
  search?: string;
  clientFilter?: string;
  siteFilter?: string;
  statusFilter?: string;
  isLateFilter?: string;
  dateFilter?: string;
  isLoading?: boolean;
  errorMessage?: string | null;
  selectedRecord?: AttendanceRecord | null;
  activeModal?: "CORRECTION" | "QR_CODE" | "DEVICE_REGISTER" | "PUNCH_POLICY" | null;
  clientsList?: { id: string; name: string; punchPolicy?: string }[];
  sitesList?: { id: string; name: string; siteCode: string; radiusMeters?: number }[];
  biometricDevices?: BiometricDeviceRecord[];
}

export function renderAttendanceManagementView(
  ctx: WebAppContext,
  options: AttendancePageOptions,
): string {
  // Authorization check: OPS or CLIENT
  if (!ctx.user || (ctx.user.roleName !== SystemRole.OPS && ctx.user.roleName !== SystemRole.CLIENT)) {
    return renderForbiddenState(
      "Access Restricted: Only Operations Staff and Authorized Client Representatives have access to Workforce Attendance Management.",
    );
  }

  const isOps = ctx.user.roleName === SystemRole.OPS;
  const metrics = options.summaryMetrics || {
    totalDeployedToday: options.total || 0,
    presentCount: options.attendanceRecords.filter((r) => r.status === "PRESENT").length,
    absentCount: options.attendanceRecords.filter((r) => r.status === "ABSENT").length,
    lateCount: options.attendanceRecords.filter((r) => r.isLate).length,
    onLeaveCount: options.attendanceRecords.filter((r) => r.status === "ON_LEAVE").length,
    attendancePercentage: options.total > 0 ? Math.round((options.attendanceRecords.filter((r) => r.status === "PRESENT").length / options.total) * 100) : 0,
  };

  // 1. Breadcrumbs
  const breadcrumbsHtml = renderBreadcrumbs([
    { label: "Home", href: isOps ? "/ops" : "/client" },
    { label: "Workforce Operations", href: isOps ? "/ops/attendance" : "/client/attendance" },
    { label: "Attendance & Biometrics" },
  ]);

  // 2. Action Toolbar
  const headerActionsHtml = isOps
    ? `
    <div style="display: flex; gap: 8px; flex-wrap: wrap;">
      <button
        type="button"
        class="vd-btn vd-btn-secondary"
        onclick="window.openQrModal && window.openQrModal()"
        data-action="open-qr-modal"
        style="display: inline-flex; align-items: center; gap: 6px;"
      >
        <span>📱 Worksite QR</span>
      </button>
      <button
        type="button"
        class="vd-btn vd-btn-secondary"
        onclick="window.openDeviceModal && window.openDeviceModal()"
        data-action="open-device-modal"
        style="display: inline-flex; align-items: center; gap: 6px;"
      >
        <span>📟 Biometric Terminals</span>
      </button>
      <button
        type="button"
        class="vd-btn vd-btn-primary"
        onclick="window.triggerAutoAbsence && window.triggerAutoAbsence()"
        data-action="auto-mark-absences"
        style="display: inline-flex; align-items: center; gap: 6px;"
      >
        <span>⏱️ Auto-Mark Absences</span>
      </button>
    </div>
  `
    : ``;

  const headerHtml = renderPageHeader(
    isOps ? "Attendance & Biometric Operations" : "Live Worksite Attendance",
    isOps
      ? "Real-time workforce punch validation, geofencing enforcement, biometric synchronization, and shift compliance."
      : "Live daily attendance reporting and worker verification for contracted workforce deployments.",
    headerActionsHtml,
  );

  // 3. KPI Metric Cards
  const kpisHtml = `
    <div class="vd-stat-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; margin-bottom: 24px;">
      ${renderStatCard({
        title: "Total Deployed",
        value: String(metrics.totalDeployedToday),
        subtitle: "Active roster today",
        icon: "👷",
      })}
      ${renderStatCard({
        title: "Present On Site",
        value: String(metrics.presentCount),
        subtitle: "Verified punches",
        icon: "✅",
      })}
      ${renderStatCard({
        title: "Absent",
        value: String(metrics.absentCount),
        subtitle: "No shift arrival",
        icon: "❌",
      })}
      ${renderStatCard({
        title: "Late Arrivals",
        value: String(metrics.lateCount),
        subtitle: "Past grace period",
        icon: "⏳",
      })}
      ${renderStatCard({
        title: "On Leave",
        value: String(metrics.onLeaveCount),
        subtitle: "Authorized absence",
        icon: "🏖️",
      })}
      ${renderStatCard({
        title: "Attendance %",
        value: `${metrics.attendancePercentage}%`,
        subtitle: "Compliance rate",
        icon: "📊",
      })}
    </div>
  `;

  // 4. Search & Filters Toolbar
  const searchInputHtml = renderSearchField(
    "att-search",
    "Search worker by name, code, trade...",
    options.search || "",
  );

  const statusFilterOptions = [
    { value: "ALL", label: "All Statuses" },
    { value: "PRESENT", label: "Present" },
    { value: "ABSENT", label: "Absent" },
    { value: "HALF_DAY", label: "Half Day" },
    { value: "ON_LEAVE", label: "On Leave" },
  ];

  const statusFilterHtml = renderFilterSelect(
    "att-status-filter",
    "Status",
    statusFilterOptions,
    options.statusFilter || "ALL",
  );

  const siteFilterOptions = [
    { value: "", label: "All Worksites" },
    ...(options.sitesList || []).map((s) => ({ value: s.id, label: `${s.name} (${s.siteCode})` })),
  ];

  const siteFilterHtml = renderFilterSelect(
    "att-site-filter",
    "Worksite",
    siteFilterOptions,
    options.siteFilter || "",
  );

  const toolbarHtml = renderTableToolbar(
    searchInputHtml,
    [siteFilterHtml, statusFilterHtml].join(""),
  );

  // 5. Table Columns
  const columns: DataTableColumn<AttendanceRecord>[] = [
    {
      key: "employee",
      header: "Worker",
      render: (record: AttendanceRecord) => `
        <div style="display: flex; flex-direction: column;">
          <span style="font-weight: 600; color: #0f172a;">${record.employeeName || "Worker " + record.employeeId.slice(0, 8)}</span>
          <span style="font-size: 11px; font-family: monospace; color: #64748b;">${record.employeeCode || "---"} • ${record.employeeTrade || "GENERAL"}</span>
        </div>
      `,
    },
    {
      key: "assignment",
      header: "Worksite & Client",
      render: (record: AttendanceRecord) => `
        <div style="display: flex; flex-direction: column;">
          <span style="font-weight: 500; font-size: 13px;">${record.siteName || "Site Unassigned"}</span>
          <span style="font-size: 11px; color: #64748b;">${record.clientCompanyName || "VD Operations"}</span>
        </div>
      `,
    },
    {
      key: "shift",
      header: "Shift & Timings",
      render: (record: AttendanceRecord) => `
        <div style="display: flex; flex-direction: column;">
          <span style="font-size: 12px; font-weight: 500;">${record.shiftName || "Standard Shift"}</span>
          <span style="font-size: 11px; font-family: monospace; color: #64748b;">
            IN: ${record.firstInTime ? record.firstInTime.split("T")[1]?.substring(0, 5) : "--:--"} • 
            OUT: ${record.lastOutTime ? record.lastOutTime.split("T")[1]?.substring(0, 5) : "--:--"}
          </span>
        </div>
      `,
    },
    {
      key: "duration",
      header: "Work Duration",
      render: (record: AttendanceRecord) => {
        const mins = record.totalWorkMinutes || 0;
        const hrs = Math.floor(mins / 60);
        const remMins = mins % 60;
        return `
          <div style="display: flex; flex-direction: column;">
            <span style="font-family: monospace; font-weight: 700; font-size: 13px;">${hrs}h ${remMins}m</span>
            ${record.overtimeMinutes && record.overtimeMinutes > 0 ? `<span style="font-size: 11px; font-weight: 600; color: #d97706;">+${record.overtimeMinutes}m OT</span>` : ""}
          </div>
        `;
      },
    },
    {
      key: "status",
      header: "Status",
      render: (record: AttendanceRecord) => `
        <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
          ${renderStatusBadge(record.status)}
          ${record.isLate ? `<span class="vd-badge" style="background: #fef3c7; color: #92400e; font-size: 10px; font-weight: 700;">LATE</span>` : ""}
          ${record.isCorrected ? `<span class="vd-badge" style="background: #f3e8ff; color: #6b21a8; font-size: 10px; font-weight: 700;" title="Corrected: ${record.correctionReason || ""}">CORRECTED</span>` : ""}
        </div>
      `,
    },
    {
      key: "actions",
      header: "Actions",
      render: (record: AttendanceRecord) => {
        if (!isOps) {
          return `<span style="font-size: 11px; color: #94a3b8;">View Only</span>`;
        }

        return `
          <div style="display: flex; gap: 6px;">
            <button
              type="button"
              class="vd-btn vd-btn-ghost"
              style="padding: 4px 8px; font-size: 11px;"
              onclick="window.openCorrectionModal && window.openCorrectionModal('${record.id}')"
              data-record-id="${record.id}"
            >
              Correct
            </button>
            <button
              type="button"
              class="vd-btn vd-btn-ghost"
              style="padding: 4px 8px; font-size: 11px; color: #d97706;"
              onclick="window.calculateOvertime && window.calculateOvertime('${record.id}')"
              data-record-id="${record.id}"
            >
              Calc OT
            </button>
          </div>
        `;
      },
    },
  ];

  let tableContent = "";
  if (options.isLoading) {
    tableContent = renderSkeletonTable(6, 6);
  } else if (options.attendanceRecords.length === 0) {
    tableContent = `
      <div style="text-align: center; padding: 48px 24px; background: white; border: 1px solid #e2e8f0; border-radius: 8px;">
        <div style="font-size: 36px; margin-bottom: 12px;">📋</div>
        <h3 style="margin: 0 0 8px 0; color: #0f172a;">No Attendance Records Found</h3>
        <p style="color: #64748b; max-width: 440px; margin: 0 auto;">No worker punch logs match the selected filter criteria.</p>
      </div>
    `;
  } else {
    const tableHtml = renderDataTable(columns, options.attendanceRecords);
    const totalPages = Math.ceil(options.total / options.limit) || 1;
    const paginationHtml = renderPagination(
      options.page,
      totalPages,
      options.total,
      options.limit,
    );
    tableContent = tableHtml + paginationHtml;
  }

  const alertHtml = options.errorMessage
    ? renderAlert({ variant: "danger", title: "Error", message: options.errorMessage })
    : "";

  const tableSectionHtml = renderContentSection(
    "Live Daily Attendance Register",
    toolbarHtml + tableContent,
    "Real-time punch records verified through GPS, QR, Face, and Biometric sensors",
  );

  // Modals - Always rendered in DOM with display: none for instant client modal triggers
  const activeRecord: AttendanceRecord = options.selectedRecord || options.attendanceRecords[0] || ({
    id: "att-default",
    employeeId: "emp-001",
    employeeCode: "VDWF-2026-0042",
    employeeName: "Anand Verma",
    deploymentId: "dep-001",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    siteId: "site-001",
    siteName: "Chakan Complex",
    shiftId: "shift-001",
    shiftName: "General Shift",
    attendanceDate: new Date().toISOString().split("T")[0],
    status: "PRESENT",
    firstInTime: "08:55",
    lastOutTime: "18:05",
    totalWorkMinutes: 480,
    totalBreakMinutes: 60,
    overtimeMinutes: 0,
    isLate: false,
    lateMinutes: 0,
    entrySource: "BIOMETRIC",
    verificationConfidence: 99,
    isCorrected: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as any);

  const modalsHtml = `
    ${renderCorrectionModal(activeRecord)}
    ${renderSiteQrModal(options.sitesList || [])}
    ${renderBiometricDeviceModal(options.clientsList || [], options.sitesList || [])}
  `;

  return renderPageContainer(
    breadcrumbsHtml + headerHtml + alertHtml + kpisHtml + tableSectionHtml + modalsHtml,
  );
}

/**
 * Attendance Record Audited Correction Modal (Day 24)
 */
export function renderCorrectionModal(record: AttendanceRecord): string {
  const bodyHtml = `
    <div style="display: flex; flex-direction: column; gap: 16px;">
      <div style="padding: 12px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 6px; font-size: 12px; color: #92400e; line-height: 1.5;">
        <strong>Mandatory Audit Trail Invariant:</strong> All manual adjustments to worker attendance timestamps or status require a verified operational justification. This action is permanently logged to the central immutable audit log.
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
        <div>
          <label style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 4px;">Worker Name</label>
          <input type="text" disabled value="${record.employeeName || 'Worker'}" style="width: 100%; background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 13px;" />
        </div>
        <div>
          <label style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 4px;">Attendance Date</label>
          <input type="text" disabled value="${record.attendanceDate}" style="width: 100%; background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 13px; font-family: monospace;" />
        </div>
      </div>

      <div>
        <label for="corr-status" style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 4px;">Corrected Status *</label>
        <select id="corr-status" name="status" style="width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 13px;">
          <option value="PRESENT" ${record.status === "PRESENT" ? "selected" : ""}>PRESENT - Verified on site</option>
          <option value="ABSENT" ${record.status === "ABSENT" ? "selected" : ""}>ABSENT - Missed shift</option>
          <option value="HALF_DAY" ${record.status === "HALF_DAY" ? "selected" : ""}>HALF DAY - 4+ hours shift</option>
          <option value="ON_LEAVE" ${record.status === "ON_LEAVE" ? "selected" : ""}>ON LEAVE - Authorized leave</option>
          <option value="WEEKLY_OFF" ${record.status === "WEEKLY_OFF" ? "selected" : ""}>WEEKLY OFF - Scheduled rest day</option>
        </select>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
        <div>
          <label for="corr-in" style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 4px;">First IN Time</label>
          <input type="text" id="corr-in" name="firstInTime" value="${record.firstInTime || ''}" placeholder="2026-10-21T08:00:00.000Z" style="width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 13px; font-family: monospace;" />
        </div>
        <div>
          <label for="corr-out" style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 4px;">Last OUT Time</label>
          <input type="text" id="corr-out" name="lastOutTime" value="${record.lastOutTime || ''}" placeholder="2026-10-21T17:00:00.000Z" style="width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 13px; font-family: monospace;" />
        </div>
      </div>

      <div>
        <label for="corr-work-mins" style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 4px;">Total Work Minutes</label>
        <input type="number" id="corr-work-mins" name="totalWorkMinutes" value="${record.totalWorkMinutes || 0}" min="0" max="1440" style="width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 13px; font-family: monospace;" />
      </div>

      <div>
        <label for="corr-reason" style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 4px;">Operational Justification * (Min 3 chars)</label>
        <textarea id="corr-reason" name="reason" rows="3" required placeholder="Explain why this correction is necessary (e.g. Turnstile power fault; physical muster roll confirmed shift completion by site engineer)" style="width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 13px;"></textarea>
      </div>
    </div>
  `;

  const footerHtml = `
    <button type="button" class="vd-btn vd-btn-secondary" onclick="window.closeModal && window.closeModal()">
      Cancel
    </button>
    <button type="button" class="vd-btn vd-btn-primary" onclick="window.submitCorrection && window.submitCorrection()">
      Save & Record Audit Trail
    </button>
  `;

  return renderModal({
    id: "correction-modal",
    title: "Audited Attendance Correction",
    bodyHtml,
    footerHtml,
  });
}

/**
 * Dynamic Worksite QR Code Generator Modal (Day 21)
 */
export function renderSiteQrModal(sites: { id: string; name: string; siteCode: string }[]): string {
  const optionsHtml = sites
    .map((s) => `<option value="${s.id}">${s.name} (${s.siteCode})</option>`)
    .join("");

  const bodyHtml = `
    <div style="display: flex; flex-direction: column; gap: 16px;">
      <div>
        <label for="qr-site" style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 4px;">Select Worksite</label>
        <select id="qr-site" style="width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 13px;">
          ${optionsHtml}
        </select>
      </div>

      <div>
        <label for="qr-validity" style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 4px;">Token Validity Duration</label>
        <select id="qr-validity" style="width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 13px;">
          <option value="30">30 Minutes (Recommended)</option>
          <option value="60" selected>60 Minutes (Standard Shift Entrance)</option>
          <option value="120">2 Hours</option>
          <option value="240">4 Hours (Full Shift Window)</option>
        </select>
      </div>

      <div style="padding: 24px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;">
        <div id="qr-canvas-box" style="width: 190px; height: 190px; background: white; border: 1px solid #cbd5e1; border-radius: 8px; display: flex; align-items: center; justify-content: center; padding: 12px; margin-bottom: 12px;">
          <svg style="width: 150px; height: 150px; color: #0f172a;" viewBox="0 0 24 24" fill="currentColor">
            <path d="M2 2h8v8H2V2zm2 2v4h4V4H4zm10-2h8v8h-8V2zm2 2v4h4V4h-4zM2 14h8v8H2v-8zm2 2v4h4v-4H4zm14 0h4v2h-4v-2zm-4-2h2v4h-2v-4zm6 6h2v2h-2v-2zm-4 0h2v2h-2v-2zm2-2h2v2h-2v-2zm-2-2h2v2h-2v-2zm4-2h2v2h-2v-2z"/>
          </svg>
        </div>
        <div style="font-size: 11px; font-family: monospace; color: #64748b; margin-bottom: 4px;">SCAN VIA MOBILE APP • SINGLE-USE SECURE NONCE</div>
        <div style="font-size: 12px; color: #059669; font-weight: 600;">Active Token: Nonce Verified & Signed</div>
      </div>
    </div>
  `;

  const footerHtml = `
    <button type="button" class="vd-btn vd-btn-secondary" onclick="window.closeModal && window.closeModal()">
      Close
    </button>
    <button type="button" class="vd-btn vd-btn-primary" onclick="window.refreshQrNonce && window.refreshQrNonce()">
      Regenerate New Nonce
    </button>
  `;

  return renderModal({
    id: "qr-modal",
    title: "Worksite Dynamic QR Code Station",
    bodyHtml,
    footerHtml,
  });
}

/**
 * Biometric Terminal Scanner Registration Modal (Day 22)
 */
export function renderBiometricDeviceModal(
  clients: { id: string; name: string }[],
  sites: { id: string; name: string }[],
): string {
  const clientOptions = clients.map((c) => `<option value="${c.id}">${c.name}</option>`).join("");
  const siteOptions = sites.map((s) => `<option value="${s.id}">${s.name}</option>`).join("");

  const bodyHtml = `
    <div style="display: flex; flex-direction: column; gap: 16px;">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
        <div>
          <label for="dev-client" style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 4px;">Corporate Client *</label>
          <select id="dev-client" name="clientCompanyId" required style="width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 13px;">
            ${clientOptions}
          </select>
        </div>
        <div>
          <label for="dev-site" style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 4px;">Worksite *</label>
          <select id="dev-site" name="siteId" required style="width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 13px;">
            ${siteOptions}
          </select>
        </div>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
        <div>
          <label for="dev-name" style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 4px;">Terminal Device Name *</label>
          <input type="text" id="dev-name" name="deviceName" required placeholder="Main Turnstile South Gate" style="width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 13px;" />
        </div>
        <div>
          <label for="dev-model" style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 4px;">Hardware Model *</label>
          <select id="dev-model" name="deviceModel" required style="width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 13px;">
            <option value="ZKTECO_IN01">ZKTeco IN01 (Optical Biometric + RFID)</option>
            <option value="MANTRA_MFSTAB2">Mantra mFSTAB2 (Android Biometric Terminal)</option>
            <option value="REALTIME_T52">Realtime T52 (Face + Fingerprint Scanner)</option>
            <option value="ANVIZ_EP300">Anviz EP300 Pro (TCP/IP Turnstile)</option>
          </select>
        </div>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
        <div>
          <label for="dev-serial" style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 4px;">Hardware Serial Number *</label>
          <input type="text" id="dev-serial" name="deviceSerial" required placeholder="SN-ZKT-998822" style="width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 13px; font-family: monospace;" />
        </div>
        <div>
          <label for="dev-ip" style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 4px;">Static IP / DNS (Optional)</label>
          <input type="text" id="dev-ip" name="ipAddress" placeholder="192.168.1.150" style="width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 13px; font-family: monospace;" />
        </div>
      </div>

      <div>
        <label for="dev-key" style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 4px;">Terminal Integration Key * (Min 16 chars)</label>
        <input type="text" id="dev-key" name="apiKey" required minlength="16" value="bio_sec_${Math.random().toString(36).substring(2, 10)}_${Math.random().toString(36).substring(2, 10)}" style="width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 13px; font-family: monospace; background: #f8fafc;" />
        <p style="font-size: 11px; color: #64748b; margin-top: 4px;">This key is hashed using SHA-256 before storage. Configure this key on your physical terminal synchronization service.</p>
      </div>
    </div>
  `;

  const footerHtml = `
    <button type="button" class="vd-btn vd-btn-secondary" onclick="window.closeModal && window.closeModal()">
      Cancel
    </button>
    <button type="button" class="vd-btn vd-btn-primary" onclick="window.submitDeviceRegistration && window.submitDeviceRegistration()">
      Register Scanner Terminal
    </button>
  `;

  return renderModal({
    id: "device-modal",
    title: "Register Biometric Scanner Terminal",
    bodyHtml,
    footerHtml,
  });
}
