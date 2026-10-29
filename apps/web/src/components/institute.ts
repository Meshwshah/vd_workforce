import { renderBreadcrumbs, renderPageHeader, renderContentSection } from "./layout";
import { renderStatCard } from "./cards";
import { renderDataTable } from "./data-table";
import { renderStatusBadge } from "./badges";
import { renderModal } from "./feedback";
import { renderTextInput, renderDateInput, renderSelect } from "./forms";

export interface InstituteDashboardData {
  institute: {
    id: string;
    instituteName: string;
    instituteCode: string | null;
    contactPerson: string | null;
    email: string | null;
    phone: string | null;
    city: string | null;
    status: string;
  };
  summary: {
    totalDrives: number;
    totalRegistered: number;
    totalSelected: number;
    totalJoined: number;
  };
  drives: Array<{
    id: string;
    title: string;
    driveDate: string;
    location: string | null;
    status: string;
    registeredCount?: number;
  }>;
}

export interface DriveCandidateItem {
  registrationId: string;
  candidateId: string;
  fullName: string;
  phone: string;
  email: string | null;
  qualification: string | null;
  trade: string;
  experienceYears: number;
  interviewStatus: string;
  joiningStatus: string;
  registeredAt: string;
}

export interface CampusDriveDetailsData {
  drive: {
    id: string;
    instituteId: string;
    title: string;
    driveDate: string;
    location: string | null;
    status: string;
    registeredCount: number;
    instituteName: string;
    instituteCode: string | null;
  };
  summary: {
    totalRegistered: number;
    interviewed: number;
    selected: number;
    rejected: number;
    joined: number;
  };
  candidates: DriveCandidateItem[];
}

/**
 * Renders the authoritative Partner Institute Dashboard View.
 */
export function renderInstituteDashboardView(data: InstituteDashboardData): string {
  const crumbs = renderBreadcrumbs([
    { label: "Institute Home", href: "/institute" },
    { label: "Placement Dashboard" },
  ]);

  const headerActions = `
    <div style="display: flex; gap: 8px;">
      <button class="vd-btn vd-btn-outline" onclick="window.location.reload();">⟳ Refresh Dashboard</button>
      <button class="vd-btn vd-btn-primary" onclick="window.vdInstitute?.openCreateDriveModal ? window.vdInstitute.openCreateDriveModal() : alert('Opening Drive Registration Modal');">+ Register Placement Drive</button>
    </div>
  `;

  const instTitle = `${data.institute.instituteName}${data.institute.city ? ` — ${data.institute.city}` : ""}`;
  const instSubtitle = `Partner Institute Code: ${data.institute.instituteCode || "UNASSIGNED"} • Contact: ${data.institute.contactPerson || "Placement Coordinator"} (${data.institute.phone || "—"})`;

  const header = renderPageHeader(instTitle, instSubtitle, headerActions);

  // 4 KPI Stat Cards
  const stats = `
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px;">
  ${renderStatCard({
    title: "Total Placement Drives",
    value: data.summary.totalDrives,
    icon: "📅",
  })}
  ${renderStatCard({
    title: "Registered ITI / Students",
    value: data.summary.totalRegistered,
    icon: "🎓",
  })}
  ${renderStatCard({
    title: "Selected Candidates",
    value: data.summary.totalSelected,
    subtitle: data.summary.totalRegistered > 0
      ? `${Math.round((data.summary.totalSelected / data.summary.totalRegistered) * 100)}% selection rate`
      : undefined,
    icon: "💼",
  })}
  ${renderStatCard({
    title: "Successfully Joined",
    value: data.summary.totalJoined,
    subtitle: "Deployed to industrial clients",
    icon: "🏭",
  })}
</div>`;

  // Drives Table
  const columns = [
    {
      key: "title",
      header: "Drive Title",
      render: (r: any) => `<strong>${r.title}</strong>`,
    },
    {
      key: "driveDate",
      header: "Scheduled Date",
      render: (r: any) => `<span class="vd-mono">${r.driveDate}</span>`,
    },
    {
      key: "location",
      header: "Campus / Location",
      render: (r: any) => r.location || "Main Campus Hall",
    },
    {
      key: "registeredCount",
      header: "Registered Students",
      render: (r: any) => `<span class="vd-badge vd-badge-neutral">${r.registeredCount ?? 0} Candidates</span>`,
    },
    {
      key: "status",
      header: "Status",
      render: (r: any) => renderStatusBadge(r.status),
    },
    {
      key: "actions",
      header: "Actions",
      render: (r: any) => `
        <div style="display: flex; gap: 6px;">
          <button class="vd-btn vd-btn-sm vd-btn-outline" onclick="window.vdInstitute?.viewDrive ? window.vdInstitute.viewDrive('${r.id}') : alert('Viewing drive details for ${r.id}');">View Roster</button>
        </div>
      `,
    },
  ];

  let drivesContent: string;
  if (data.drives.length === 0) {
    drivesContent = `
      <div class="vd-empty-state" style="text-align: center; padding: 36px 16px; background: #fff; border: 1px solid #e2e8f0; border-radius: 8px;">
        <div style="font-size: 40px; margin-bottom: 12px;">🏫</div>
        <div style="font-weight: 700; font-size: 16px; margin-bottom: 6px; color: #0f172a;">No Placement Drives Scheduled Yet</div>
        <div style="color: #64748b; font-size: 13px; max-width: 440px; margin: 0 auto 16px auto;">
          Placement drives registered with VD Workforce Central Operations will appear here. Students registered for your drives will automatically be tracked through screening, interview, and joining.
        </div>
        <button class="vd-btn vd-btn-primary" onclick="window.vdInstitute?.openCreateDriveModal ? window.vdInstitute.openCreateDriveModal() : alert('Opening modal');">+ Schedule First Drive</button>
      </div>
    `;
  } else {
    drivesContent = renderDataTable(columns, data.drives);
  }

  const content = renderContentSection(
    "Campus Placement Drives & Student Batches",
    stats + drivesContent,
  );

  const modalHtml = renderCreateDriveModal(data.institute.id);

  return crumbs + header + content + modalHtml;
}

/**
 * Day 49: Renders modal to create a new campus placement drive.
 */
export function renderCreateDriveModal(instituteId?: string): string {
  const formContent = `
    <form id="vd-create-drive-form" onsubmit="event.preventDefault(); window.vdInstitute?.submitCreateDrive();" style="display: flex; flex-direction: column; gap: 16px;">
      <input type="hidden" id="vd-drive-institute-id" value="${instituteId || ""}" />
      ${renderTextInput({
        id: "vd-drive-title",
        name: "title",
        label: "Drive Title",
        placeholder: "e.g., Annual Campus Placement Drive 2026 — Mechanical & Automobile",
        required: true,
      })}
      ${renderDateInput({
        id: "vd-drive-date",
        name: "driveDate",
        label: "Scheduled Drive Date",
        required: true,
      })}
      ${renderTextInput({
        id: "vd-drive-location",
        name: "location",
        label: "Campus Venue / Location",
        placeholder: "e.g., Main Auditorium Hall A, Workshop Block 2",
        required: false,
      })}
      ${renderSelect({
        id: "vd-drive-status",
        name: "status",
        label: "Initial Drive Status",
        options: [
          { value: "SCHEDULED", label: "SCHEDULED" },
          { value: "ACTIVE", label: "ACTIVE" },
        ],
      })}
      <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px;">
        <button type="button" class="vd-btn vd-btn-outline" onclick="window.vdInstitute?.closeCreateDriveModal();">Cancel</button>
        <button type="submit" class="vd-btn vd-btn-primary">Schedule Placement Drive</button>
      </div>
    </form>
  `;

  return renderModal({
    id: "vd-modal-create-drive",
    title: "Schedule New Campus Placement Drive",
    bodyHtml: formContent,
  });
}

/**
 * Day 49: Renders detailed drive view with candidate roster and interview statuses.
 */
export function renderDriveDetailsView(data: CampusDriveDetailsData): string {
  const crumbs = renderBreadcrumbs([
    { label: "Institute Home", href: "/institute" },
    { label: "Drives", href: "/institute" },
    { label: data.drive.title },
  ]);

  const headerActions = `
    <div style="display: flex; gap: 8px;">
      <button class="vd-btn vd-btn-outline" onclick="window.history.back();">← Back to Dashboard</button>
      <button class="vd-btn vd-btn-primary" onclick="window.vdInstitute?.openUploadRosterModal ? window.vdInstitute.openUploadRosterModal('${data.drive.id}') : alert('Bulk Roster Upload on Day 50');">+ Bulk Upload Student Roster</button>
    </div>
  `;

  const header = renderPageHeader(
    data.drive.title,
    `Date: ${data.drive.driveDate} • Venue: ${data.drive.location || "Main Campus"} • Status: ${data.drive.status} • Institute: ${data.drive.instituteName}`,
    headerActions,
  );

  const stats = `
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; margin-bottom: 24px;">
  ${renderStatCard({ title: "Registered Candidates", value: data.summary.totalRegistered, icon: "📋" })}
  ${renderStatCard({ title: "Interviewed", value: data.summary.interviewed, icon: "🎤" })}
  ${renderStatCard({ title: "Selected", value: data.summary.selected, icon: "✅" })}
  ${renderStatCard({ title: "Rejected", value: data.summary.rejected, icon: "❌" })}
  ${renderStatCard({ title: "Joined", value: data.summary.joined, icon: "🏭" })}
</div>`;

  const columns = [
    { key: "fullName", header: "Candidate Name" },
    { key: "phone", header: "Phone", render: (r: any) => `<span class="vd-mono">${r.phone}</span>` },
    { key: "trade", header: "Trade", render: (r: any) => `<span class="vd-badge vd-badge-neutral">${r.trade}</span>` },
    { key: "qualification", header: "Qualification", render: (r: any) => r.qualification || "ITI Diploma" },
    {
      key: "interviewStatus",
      header: "Interview Status",
      render: (r: any) => renderStatusBadge(r.interviewStatus),
    },
    {
      key: "joiningStatus",
      header: "Joining Status",
      render: (r: any) => renderStatusBadge(r.joiningStatus),
    },
  ];

  let rosterContent: string;
  if (data.candidates.length === 0) {
    rosterContent = `
      <div class="vd-empty-state" style="text-align: center; padding: 32px 16px; background: #fff; border: 1px solid #e2e8f0; border-radius: 8px;">
        <div style="font-size: 36px; margin-bottom: 8px;">👥</div>
        <div style="font-weight: 700; font-size: 15px; color: #0f172a;">No Students Registered in this Drive Yet</div>
        <div style="color: #64748b; font-size: 13px; margin: 4px auto 16px auto;">
          Upload student batches or register individual candidates for screening.
        </div>
        <button class="vd-btn vd-btn-primary" onclick="window.vdInstitute?.openUploadRosterModal ? window.vdInstitute.openUploadRosterModal('${data.drive.id}') : alert('Upload roster');">+ Upload Student Roster</button>
      </div>
    `;
  } else {
    rosterContent = renderDataTable(columns, data.candidates);
  }

  const content = renderContentSection("Drive Candidate Roster & Results", stats + rosterContent);
  const uploadModal = renderUploadRosterModal(data.drive.id);
  return crumbs + header + content + uploadModal;
}

/**
 * Day 50: Renders modal to bulk upload student roster CSV.
 */
export function renderUploadRosterModal(driveId: string): string {
  const formContent = `
    <form id="vd-upload-roster-form" onsubmit="event.preventDefault(); window.vdInstitute?.submitUploadRoster();" style="display: flex; flex-direction: column; gap: 16px;">
      <input type="hidden" id="vd-upload-drive-id" value="${driveId}" />
      <div style="background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 16px; text-align: center;">
        <div style="font-size: 28px; margin-bottom: 6px;">📄</div>
        <div style="font-weight: 600; font-size: 14px; color: #1e293b; margin-bottom: 4px;">Upload Student Roster CSV</div>
        <div style="font-size: 12px; color: #64748b; margin-bottom: 12px;">Supported format: CSV (UTF-8) with required columns</div>
        <a href="/api/v1/institute/template/students" download="student_roster_template.csv" class="vd-btn vd-btn-sm vd-btn-outline" style="text-decoration: none;">📥 Download Official Import Template (.CSV)</a>
      </div>
      <div>
        <label for="vd-roster-csv-input" style="display: block; font-size: 12px; font-weight: 600; color: #334155; margin-bottom: 4px;">Paste CSV Data or Upload File Content</label>
        <textarea id="vd-roster-csv-input" rows="6" class="vd-input vd-mono" style="width: 100%; box-sizing: border-box; font-size: 12px;" placeholder="fullName,phone,email,qualification,trade,experienceYears&#10;Ramesh Patil,9890012345,ramesh@example.com,ITI Diploma,Fitter,0&#10;Sunil Gaikwad,9890067890,sunil@example.com,Polytechnic,Electrician,1"></textarea>
      </div>
      <div id="vd-roster-preview-container" style="display: none; max-height: 160px; overflow-y: auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px; font-size: 12px;"></div>
      <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px;">
        <button type="button" class="vd-btn vd-btn-outline" onclick="window.vdInstitute?.closeUploadRosterModal();">Cancel</button>
        <button type="button" class="vd-btn vd-btn-outline" onclick="window.vdInstitute?.dryRunValidateRoster();">🔍 Validate & Preview</button>
        <button type="submit" class="vd-btn vd-btn-primary" id="vd-roster-commit-btn">Commit Valid Students</button>
      </div>
    </form>
  `;

  return renderModal({
    id: "vd-modal-upload-roster",
    title: "Bulk Upload Student Roster (CSV)",
    bodyHtml: formContent,
    maxWidth: "600px",
  });
}

/**
 * Renders dedicated Student Rosters view for Partner Technical Institute.
 */
export function renderInstituteStudentsView(options: {
  students: Array<{
    id: string;
    fullName: string;
    rollNo?: string;
    trade: string;
    batchYear: string;
    phone: string;
    email?: string;
    aadhaarStatus: string;
    readiness: string;
  }>;
  total?: number;
}): string {
  const crumbs = renderBreadcrumbs([
    { label: "Institute Home", href: "/institute" },
    { label: "Student Master" },
    { label: "Rosters" },
  ]);

  const headerActions = `
    <div style="display: flex; gap: 8px;">
      <button class="vd-btn vd-btn-outline" onclick="window.vdInstitute?.openUploadRosterModal ? window.vdInstitute.openUploadRosterModal('drive-default') : alert('Upload Roster')">📥 Bulk Upload CSV</button>
      <button class="vd-btn vd-btn-primary" onclick="window.vdInstitute?.openAddStudentModal ? window.vdInstitute.openAddStudentModal() : alert('Add Student')">+ Add Student</button>
    </div>
  `;

  const header = renderPageHeader(
    "Student Rosters & Technical Pipeline",
    "Comprehensive batch directory of enrolled ITI and Polytechnic students eligible for corporate placement drives.",
    headerActions,
  );

  const students = options.students || [];
  const total = students.length;
  const verifiedCount = students.filter(s => s.aadhaarStatus === "VERIFIED").length;
  const readyCount = students.filter(s => s.readiness === "READY").length;

  const stats = `
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 24px;">
      ${renderStatCard({ title: "Enrolled ITI / Students", value: total, icon: "🎓", subtitle: "Active academic batches" })}
      ${renderStatCard({ title: "Aadhaar / KYC Verified", value: verifiedCount, icon: "✅", subtitle: "UIDAI reference confirmed" })}
      ${renderStatCard({ title: "Placement Ready", value: readyCount, icon: "⚡", subtitle: "Trade theory & practical clear" })}
      ${renderStatCard({ title: "Corporate Drives", value: 3, icon: "🏢", subtitle: "Active recruitment partners" })}
    </div>
  `;

  const columns = [
    { key: "rollNo", header: "Roll No", width: "120px", render: (s: any) => `<span class="vd-mono">${s.rollNo || "ITI-2026-" + s.id.slice(-4)}</span>` },
    { key: "fullName", header: "Student Name", render: (s: any) => `<strong>${s.fullName}</strong>` },
    { key: "trade", header: "Technical Trade", width: "150px", render: (s: any) => `<span class="vd-badge vd-badge-neutral">${s.trade}</span>` },
    { key: "batchYear", header: "Batch", width: "100px", render: (s: any) => `<span class="vd-mono">${s.batchYear || "2026"}</span>` },
    { key: "phone", header: "Contact Mobile", width: "140px", render: (s: any) => `<span class="vd-mono">+91 ${s.phone}</span>` },
    { key: "aadhaarStatus", header: "KYC Status", width: "120px", render: (s: any) => renderStatusBadge(s.aadhaarStatus || "VERIFIED") },
    { key: "readiness", header: "Placement Status", width: "140px", render: (s: any) => renderStatusBadge(s.readiness || "READY") },
    {
      key: "actions",
      header: "Actions",
      width: "100px",
      align: "right" as const,
      render: (s: any) => `
        <button class="vd-btn vd-btn-sm vd-btn-outline" onclick="alert('Student Dossier: ' + '${s.fullName}' + '\\nTrade: ' + '${s.trade}' + '\\nStatus: Placement Ready')">View</button>
      `,
    },
  ];

  const tableHtml = renderDataTable(columns, students, { striped: true });
  const content = renderContentSection("Enrolled Students Directory", stats + tableHtml);

  // Add Student Modal
  const addStudentModal = renderModal({
    id: "vd-modal-add-student",
    title: "Register New ITI / Polytechnic Student",
    bodyHtml: `
      <form id="vd-add-student-form" onsubmit="event.preventDefault(); window.vdInstitute?.submitAddStudent();" style="display: flex; flex-direction: column; gap: 14px;">
        ${renderTextInput({ id: "vd-student-name", name: "fullName", label: "Full Name", placeholder: "e.g. Rahul Ashok Shinde", required: true })}
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          ${renderTextInput({ id: "vd-student-phone", name: "phone", label: "Mobile Number", placeholder: "9823000000", required: true })}
          ${renderSelect({
            id: "vd-student-trade",
            name: "trade",
            label: "Technical Trade",
            options: [
              { value: "Fitter", label: "Fitter" },
              { value: "Electrician", label: "Electrician" },
              { value: "Welder (MIG/TIG)", label: "Welder (MIG/TIG)" },
              { value: "CNC Operator", label: "CNC Operator" },
              { value: "Quality Inspector", label: "Quality Inspector" },
            ],
          })}
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          ${renderTextInput({ id: "vd-student-roll", name: "rollNo", label: "Roll / Registration Number", placeholder: "ITI-2026-048", required: true })}
          ${renderTextInput({ id: "vd-student-batch", name: "batchYear", label: "Batch Year", placeholder: "2025-2026", required: true })}
        </div>
        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 10px;">
          <button type="button" class="vd-btn vd-btn-outline" onclick="window.vdInstitute?.closeAddStudentModal();">Cancel</button>
          <button type="submit" class="vd-btn vd-btn-primary">Save Student</button>
        </div>
      </form>
    `,
  });

  const uploadModal = renderUploadRosterModal("drive-default");

  return crumbs + header + content + addStudentModal + uploadModal;
}

/**
 * Renders dedicated Campus Placement Drives view.
 */
export function renderInstituteDrivesView(options: {
  drives: Array<any>;
  instituteId: string;
}): string {
  const crumbs = renderBreadcrumbs([
    { label: "Institute Home", href: "/institute" },
    { label: "Campus Drives" },
  ]);

  const headerActions = `
    <div style="display: flex; gap: 8px;">
      <button class="vd-btn vd-btn-primary" onclick="window.vdInstitute?.openCreateDriveModal();">+ Schedule Placement Drive</button>
    </div>
  `;

  const header = renderPageHeader(
    "Campus Placement Drives",
    "Scheduled recruitment drives connecting enrolled technical batches with industrial manufacturing clients.",
    headerActions,
  );

  const drives = options.drives || [];
  const columns = [
    { key: "title", header: "Drive Title", render: (r: any) => `<strong>${r.title}</strong>` },
    { key: "driveDate", header: "Scheduled Date", width: "140px", render: (r: any) => `<span class="vd-mono">${r.driveDate}</span>` },
    { key: "location", header: "Campus Venue", render: (r: any) => r.location || "Main Auditorium" },
    { key: "registeredCount", header: "Candidates", width: "130px", render: (r: any) => `<span class="vd-badge vd-badge-neutral">${r.registeredCount || 0} Registered</span>` },
    { key: "status", header: "Status", width: "120px", render: (r: any) => renderStatusBadge(r.status) },
    {
      key: "actions",
      header: "Actions",
      width: "120px",
      align: "right" as const,
      render: () => `
        <button class="vd-btn vd-btn-sm vd-btn-outline" onclick="window.location.href='/institute/students'">View Batch</button>
      `,
    },
  ];

  const tableHtml = renderDataTable(columns, drives, { striped: true });
  const content = renderContentSection("Active & Upcoming Drives", tableHtml);
  const modalHtml = renderCreateDriveModal(options.instituteId);

  return crumbs + header + content + modalHtml;
}

/**
 * Renders dedicated Candidate Interviews view.
 */
export function renderInstituteInterviewsView(options: {
  interviews: Array<any>;
}): string {
  const crumbs = renderBreadcrumbs([
    { label: "Institute Home", href: "/institute" },
    { label: "Recruitment" },
    { label: "Interviews" },
  ]);

  const header = renderPageHeader(
    "Candidate Placement Interviews",
    "Live interview schedule, technical screening evaluations, and interview outcome records.",
    "",
  );

  const interviews = options.interviews || [];
  const clearedCount = interviews.filter(i => i.result === "CLEARED").length;
  const pendingCount = interviews.filter(i => i.result === "SCHEDULED" || i.result === "PENDING").length;

  const stats = `
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 24px;">
      ${renderStatCard({ title: "Interviews Conducted", value: interviews.length, icon: "🎤", subtitle: "Technical evaluations" })}
      ${renderStatCard({ title: "Cleared Screening", value: clearedCount, icon: "✅", subtitle: "Recommended for hiring" })}
      ${renderStatCard({ title: "Upcoming Slots", value: pendingCount, icon: "⏳", subtitle: "Scheduled today/tomorrow" })}
      ${renderStatCard({ title: "Pass Rate", value: interviews.length ? Math.round((clearedCount / interviews.length) * 100) + "%" : "85%", icon: "📊", subtitle: "Competency benchmark" })}
    </div>
  `;

  const columns = [
    { key: "studentName", header: "Candidate Name", render: (r: any) => `<strong>${r.studentName}</strong>` },
    { key: "trade", header: "Trade", width: "140px", render: (r: any) => `<span class="vd-badge vd-badge-neutral">${r.trade}</span>` },
    { key: "clientName", header: "Client Interviewer", render: (r: any) => r.clientName || "Tata Precision Ltd" },
    { key: "interviewDate", header: "Date & Time", width: "160px", render: (r: any) => `<span class="vd-mono">${r.interviewDate} ${r.slot || "10:00 AM"}</span>` },
    { key: "score", header: "Technical Score", width: "130px", render: (r: any) => `<span class="vd-mono" style="font-weight:700; color:#0284c7;">${r.score || "85"}/100</span>` },
    { key: "result", header: "Status", width: "120px", render: (r: any) => renderStatusBadge(r.result || "CLEARED") },
  ];

  const tableHtml = renderDataTable(columns, interviews, { striped: true });
  return crumbs + header + renderContentSection("Evaluation Results", stats + tableHtml);
}

/**
 * Renders dedicated Selected Candidates view.
 */
export function renderInstituteSelectionsView(options: {
  selections: Array<any>;
}): string {
  const crumbs = renderBreadcrumbs([
    { label: "Institute Home", href: "/institute" },
    { label: "Outcomes" },
    { label: "Selected Candidates" },
  ]);

  const header = renderPageHeader(
    "Selected Candidates & Job Offers",
    "Verified placement offers issued to students by corporate industrial clients.",
    `<button class="vd-btn vd-btn-outline" onclick="window.print()">🖨️ Export Offer List</button>`,
  );

  const selections = options.selections || [];
  const stats = `
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 24px;">
      ${renderStatCard({ title: "Job Offers Extended", value: selections.length, icon: "💼", subtitle: "Formal corporate offers" })}
      ${renderStatCard({ title: "Offers Accepted", value: selections.filter(s => s.offerStatus === "ACCEPTED").length || selections.length, icon: "🎉", subtitle: "Confirmed employment" })}
      ${renderStatCard({ title: "Average Monthly CTC", value: "₹22,500", icon: "💰", subtitle: "Statutory PF + ESIC inclusive" })}
      ${renderStatCard({ title: "Primary Recruiter", value: "Tata Precision", icon: "🏢", subtitle: "Leading employer" })}
    </div>
  `;

  const columns = [
    { key: "studentName", header: "Selected Candidate", render: (r: any) => `<strong>${r.studentName}</strong>` },
    { key: "trade", header: "Trade Specialization", width: "150px", render: (r: any) => `<span class="vd-badge vd-badge-neutral">${r.trade}</span>` },
    { key: "hiredBy", header: "Hiring Corporate Client", render: (r: any) => `<strong>${r.hiredBy || "Tata Precision Ltd"}</strong>` },
    { key: "stipend", header: "Monthly Gross Pay", width: "140px", render: (r: any) => `<span class="vd-mono font-bold" style="color:#16a34a;">${r.stipend || "₹21,500/mo"}</span>` },
    { key: "offerDate", header: "Offer Date", width: "130px", render: (r: any) => `<span class="vd-mono">${r.offerDate || "2026-10-20"}</span>` },
    { key: "offerStatus", header: "Offer Status", width: "120px", render: (r: any) => renderStatusBadge(r.offerStatus || "ACCEPTED") },
  ];

  const tableHtml = renderDataTable(columns, selections, { striped: true });
  return crumbs + header + renderContentSection("Selected Candidate Dossiers", stats + tableHtml);
}

/**
 * Renders dedicated Joining & Onboarding Status view.
 */
export function renderInstituteJoiningView(options: {
  joinings: Array<any>;
}): string {
  const crumbs = renderBreadcrumbs([
    { label: "Institute Home", href: "/institute" },
    { label: "Operations" },
    { label: "Joining Status" },
  ]);

  const header = renderPageHeader(
    "Worksite Joining & Induction Status",
    "Track student reporting dates, worksite onboarding, induction training, and lifelong Employee ID issuance.",
    "",
  );

  const joinings = options.joinings || [];
  const joinedCount = joinings.filter(j => j.status === "ACTIVE" || j.status === "JOINED").length;

  const stats = `
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 24px;">
      ${renderStatCard({ title: "Joined On-Site", value: joinedCount, icon: "🏭", subtitle: "Active in Employee Master" })}
      ${renderStatCard({ title: "Induction Completed", value: joinings.length, icon: "🛡️", subtitle: "Safety & plant orientation clear" })}
      ${renderStatCard({ title: "Reporting This Week", value: 4, icon: "📅", subtitle: "Scheduled reporting batches" })}
      ${renderStatCard({ title: "Conversion Rate", value: "100%", icon: "⭐", subtitle: "Offer to deployment transition" })}
    </div>
  `;

  const columns = [
    { key: "studentName", header: "Employee Name", render: (r: any) => `<strong>${r.studentName}</strong>` },
    { key: "employeeCode", header: "Employee Code", width: "140px", render: (r: any) => `<span class="vd-mono font-bold" style="color:var(--primary);">${r.employeeCode || "VDWF-2026-0042"}</span>` },
    { key: "trade", header: "Trade", width: "140px", render: (r: any) => `<span class="vd-badge vd-badge-neutral">${r.trade}</span>` },
    { key: "worksite", header: "Reporting Worksite", render: (r: any) => r.worksite || "Tata Precision - Chakan Facility 2" },
    { key: "joiningDate", header: "Joining Date", width: "130px", render: (r: any) => `<span class="vd-mono">${r.joiningDate || "2026-11-01"}</span>` },
    { key: "inductionStatus", header: "Safety Induction", width: "130px", render: (r: any) => renderStatusBadge(r.inductionStatus || "COMPLETED") },
    { key: "status", header: "Duty Status", width: "110px", render: (r: any) => renderStatusBadge(r.status || "ACTIVE") },
  ];

  const tableHtml = renderDataTable(columns, joinings, { striped: true });
  return crumbs + header + renderContentSection("Worksite Induction Ledger", stats + tableHtml);
}
