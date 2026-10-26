import { renderBreadcrumbs, renderPageHeader, renderContentSection } from "./layout";
import { renderStatCard } from "./cards";
import { renderDataTable } from "./data-table";
import { renderStatusBadge } from "./badges";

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

/**
 * Renders the authoritative Day 48 Partner Institute Dashboard View.
 */
export function renderInstituteDashboardView(data: InstituteDashboardData): string {
  const crumbs = renderBreadcrumbs([
    { label: "Institute Home", href: "/institute" },
    { label: "Placement Dashboard" },
  ]);

  const headerActions = `
    <div style="display: flex; gap: 8px;">
      <button class="vd-btn vd-btn-outline" onclick="window.location.reload();">⟳ Refresh Dashboard</button>
      <button class="vd-btn vd-btn-primary" onclick="alert('Campus Drive Management opens on Day 49');">+ Register Placement Drive</button>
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
    { key: "title", header: "Drive Title" },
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
        <button class="vd-btn vd-btn-primary" onclick="alert('Placement drive scheduling opens on Day 49');">+ Schedule First Drive</button>
      </div>
    `;
  } else {
    drivesContent = renderDataTable(columns, data.drives);
  }

  const content = renderContentSection(
    "Campus Placement Drives & Student Batches",
    stats + drivesContent,
  );

  return crumbs + header + content;
}
