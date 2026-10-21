# VD Workforce — System Design & UI/UX Specification

**Document ID:** `DESIGN-VDWF-V1.0`  
**System:** VD Workforce ERP + Client Portal + Employee Mobile App + Institute Portal  
**Scope:** Design System Tokens, UI Components, UX Flows & Portal Guidelines  
**Status:** Active Design System Specification  
**Last Updated:** 21 October 2026 (Day 15 & Day 16 Complete)  

---

## 1. Design Philosophy & User Experience Principles

VD Workforce spans industrial factory floors, campus auditoriums, corporate client offices, and central recruitment back-offices. To serve these varied environments, the design system adheres to four core principles:

1. **High Information Density (Ops Panel):** Administrative operators process thousands of attendance records and deployments daily. Interfaces prioritize compact data grids, quick keyboard filters, clear status badges, and rapid bulk operations over excessive whitespace.
2. **Executive Clarity & Transparency (Client Portal):** Corporate clients need immediate visibility into deployed headcount, shift fulfillment, real-time attendance, and transparent billing. Dashboards provide clean KPI cards, instant drill-downs, and friction-free approval queues.
3. **Field Ergonomics & Sunlight Readability (Mobile App):** Factory and warehouse workers interact with mobile devices in industrial environments, bright sunlight, and with limited cellular connectivity. The mobile UI utilizes high-contrast palettes, large touch targets (minimum 48×48 dp), and clear visual state indicators.
4. **Resilient Feedback & Fail-Safe Interactions:** Destructive actions (e.g., terminating an employee, locking a payroll run, rejecting overtime) require explicit confirmation dialogs highlighting operational impact.

---

## 2. Design Tokens

### 2.1 Color Palette

```
/* Primary Brand & Structure */
--brand-primary:      #2563EB; /* Royal Blue (Action, Primary Buttons, Active Tabs) */
--brand-primary-dark: #1D4ED8; /* Darker Blue (Button Hover / Pressed) */
--brand-navy:         #0F172A; /* Deep Navy (Navigation Sidebar, Headings) */
--brand-slate:        #1E293B; /* Slate 800 (Dark Cards, Table Headers) */

/* Neutral Surfaces & Borders */
--bg-page:            #F8FAFC; /* Slate 50 (App Background) */
--bg-surface:         #FFFFFF; /* White (Card, Modal, Drawer Backgrounds) */
--bg-subtle:          #F1F5F9; /* Slate 100 (Table Hover, Input Disabled) */
--border-default:     #E2E8F0; /* Slate 200 (Card Borders, Dividers) */
--border-strong:      #CBD5E1; /* Slate 300 (Input Borders, Tab Lines) */
--text-primary:       #0F172A; /* Slate 900 (Body Text, High Contrast) */
--text-secondary:     #64748B; /* Slate 500 (Captions, Timestamps, Labels) */
--text-muted:         #94A3B8; /* Slate 400 (Placeholders, Inactive Icons) */

/* Semantic Status Colors */
--status-success-bg:  #ECFDF5; /* Emerald 50 */
--status-success-fg:  #059669; /* Emerald 600 (Present, Active, Approved, Paid) */
--status-warning-bg:  #FFFBEB; /* Amber 50 */
--status-warning-fg:  #D97706; /* Amber 600 (Pending, Overtime, Probation) */
--status-danger-bg:   #FEF2F2; /* Rose 50 */
--status-danger-fg:   #DC2626; /* Rose 600 (Absent, Terminated, Rejected, Overdue) */
--status-info-bg:     #EFF6FF; /* Blue 50 */
--status-info-fg:     #2563EB; /* Blue 600 (Sourced, In-Review, Shift Assigned) */
```

### 2.2 Typography Hierarchy

- **Primary Font Family:** `Inter`, `-apple-system`, `BlinkMacSystemFont`, `"Segoe UI"`, `Roboto`, sans-serif.
- **Monospace Font Family:** `"JetBrains Mono"`, `SFMono-Regular`, `Menlo`, `Monaco`, `Consolas`, monospace.  
  *Mandatory for:* Employee Codes (`EMP-00142`), Candidate Codes (`CAND-09812`), Masked Aadhaar (`XXXXXXXX1234`), PAN (`XXXXXX1234`), UAN, GSTIN, and Invoice Numbers.

| Token | Size | Weight | Line Height | Usage |
| :--- | :--- | :--- | :--- | :--- |
| `text-display` | 28px / 1.75rem | 700 (Bold) | 36px | Portal Overview Titles, Major Metrics |
| `text-h1` | 22px / 1.375rem | 600 (Semibold) | 28px | Section Headings, Page Headers |
| `text-h2` | 18px / 1.125rem | 600 (Semibold) | 24px | Card Titles, Modal Headers, Sub-sections |
| `text-h3` | 15px / 0.9375rem | 600 (Semibold) | 20px | Table Column Headers, Form Group Titles |
| `text-body` | 14px / 0.875rem | 400 (Regular) | 20px | Standard Body Text, Table Cell Content |
| `text-small` | 12px / 0.75rem | 500 (Medium) | 16px | Badges, Helper Text, Form Error Messages |
| `text-mono` | 13px / 0.8125rem | 500 (Medium) | 18px | Entity Codes, Statutory IDs, Timestamps |

### 2.3 Spacing & Elevation

- **Baseline Grid:** 4px incremental scale (4px, 8px, 12px, 16px, 20px, 24px, 32px, 48px).
- **Component Radii:**
  - `rounded-sm`: 4px (Badges, small status pills, micro tags).
  - `rounded-md`: 6px (Input fields, buttons, dropdown menus).
  - `rounded-lg`: 10px (Cards, modal dialogs, data grid containers).
  - `rounded-full`: 9999px (Avatars, attendance punch action button).
- **Shadows:**
  - `shadow-subtle`: `0 1px 2px 0 rgba(0, 0, 0, 0.05)` (Cards, clean flat layout).
  - `shadow-elevated`: `0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.1)` (Dropdowns, popovers).
  - `shadow-modal`: `0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)` (Modals, drawers).

---

## 3. Experience Guidelines by Portal

### 3.1 VD Ops Web Panel (`OPS` / `ADMIN` Roles)
- **Layout Architecture:** Fixed left sidebar (collapsed/expanded states), global top navigation bar with search shortcut (`Ctrl+K`), environment pill, and role-switcher indicator.
- **Data Table Layout:**
  - Dense row height (38px–42px).
  - Sticky table headers with ascending/descending column sorts.
  - Multi-select checkboxes for batch operations (e.g., bulk onboarding approval, mass deployment allocation).
  - Row-level quick action triggers on hover (View Profile, Edit Deployment, Download Payslip).
- **Audit Traceability in UI:**
  - Every detail view displays a discreet footer indicating `Created: 2026-10-04 10:30 by J. Doe | Last modified: 2026-10-06 14:15 by S. Rao`.

### 3.2 Client Web Portal (`CLIENT` Role)
- **Tenant Context Visuals:** Displays company name, corporate logo, and active site selector at the top level.
- **Shift & Attendance Roster:**
  - Daily site view showing scheduled headcount vs present headcount in real-time.
  - Color-coded shift coverage indicators (Green = 100% fulfilled; Amber = Understaffed).
- **Overtime & Approval Inbox:**
  - Dedicated inbox for pending Overtime Requests.
  - Summary row showing: Worker Name, Site, Shift, OT Hours Claimed, Reason, and Estimated Cost Impact.
  - One-click `Approve All Verified` with modal recap before commit.
- **Invoices & Statutory Hub:**
  - Invoices list with status pills (`PAID`, `PENDING_PAYMENT`, `OVERDUE`).
  - One-click download of itemized billing sheets and statutory EPF/ESIC compliance challans.

### 3.3 Institute Portal (`INSTITUTE` Role)
- **Campus Drive Dashboard:**
  - Upcoming and completed campus placement drives calendar.
  - Live progress counters: Registered Candidates → Screened → Offered → Joined.
- **Batch Student Uploader:**
  - Drag-and-drop CSV / Excel student roster upload.
  - Instant client-side validation parsing: Highlights invalid Aadhaar formats, missing contact numbers, or duplicate emails before submission.

### 3.4 Employee Mobile App (Flutter — Field Workers)
- **Primary View (Home):**
  - **Today's Assignment Card:** Prominent card showing Assigned Client, Site Name, Shift Window (`08:00 AM – 04:00 PM`), and Reporting Supervisor.
  - **Punch Action Button:** Large central circle button (80×80 dp).
    - States: `PUNCH IN` (Green gradient), `PUNCH OUT` (Slate gradient), `PUNCH RECORDED` (Disabled emerald check).
    - Visual GPS Geofence Pill: `Inside Factory Gate (Valid)` vs `Outside Geofence (120m away)`.
  - **Offline Indicator:** Persistent amber banner when device lacks connectivity: *"Offline Mode: Punches stored securely on device and will sync automatically upon reconnection."*
- **Self-Service Tabs:**
  - **My Payslips:** Chronological list of monthly salary slips with one-tap PDF view and download.
  - **Apply Leave:** Clean date-range picker with leave type chips (`Sick`, `Casual`, `Earned`).
  - **My Profile & Documents:** Display of verified Aadhaar (masked), PAN (masked), and UAN numbers.

---

## 4. Standard Reusable UI Components

### 4.1 Status Badge Tokens

```tsx
// Status Badge Mapping
const STATUS_VARIANTS = {
  // Employee / Deployment
  ACTIVE:     { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200", dot: "bg-emerald-500" },
  PROBATION:  { bg: "bg-amber-50",   text: "text-amber-700",   border: "border-amber-200",   dot: "bg-amber-500" },
  TERMINATED: { bg: "bg-rose-50",    text: "text-rose-700",    border: "border-rose-200",    dot: "bg-rose-500" },
  
  // Attendance
  PRESENT:    { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200", dot: "bg-emerald-500" },
  ABSENT:     { bg: "bg-rose-50",    text: "text-rose-700",    border: "border-rose-200",    dot: "bg-rose-500" },
  HALF_DAY:   { bg: "bg-amber-50",   text: "text-amber-700",   border: "border-amber-200",   dot: "bg-amber-500" },
  ON_LEAVE:   { bg: "bg-blue-50",    text: "text-blue-700",    border: "border-blue-200",    dot: "bg-blue-500" },

  // Candidate
  SOURCED:    { bg: "bg-slate-50",   text: "text-slate-700",   border: "border-slate-200",   dot: "bg-slate-400" },
  OFFERED:    { bg: "bg-indigo-50",  text: "text-indigo-700",  border: "border-indigo-200",  dot: "bg-indigo-500" },
  JOINED:     { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200", dot: "bg-emerald-500" },

  // Invoices & Approvals
  PENDING:    { bg: "bg-amber-50",   text: "text-amber-700",   border: "border-amber-200",   dot: "bg-amber-500" },
  APPROVED:   { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200", dot: "bg-emerald-500" },
  REJECTED:   { bg: "bg-rose-50",    text: "text-rose-700",    border: "border-rose-200",    dot: "bg-rose-500" },
  PAID:       { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200", dot: "bg-emerald-500" },
};
```

### 4.2 Statutory PII Reveal Control
- **Default State:** Statutory numbers display masked (`XXXXXXXX1234`) with a discreet eye icon.
- **Action:** Clicking the eye triggers an explicit API request to `/api/v1/employees/:id/pii?field=aadhaar`.
- **Security & Audit Requirement:** An audit log record (`action: 'PII_REVEAL'`) is generated immediately in `audit_logs` before the full value is decrypted and rendered in the DOM.

### 4.3 Monetary Value Formatting
- **Database / API Model:** `net_pay = 2145000` (integer paise).
- **Component Implementation:** Formatted uniformly via shared utility:
  ```ts
  formatPaiseToRupees(2145000); // Renders: "₹21,450.00"
  ```
- Floating-point calculations are banned in component templates to avoid display anomalies (`₹21,450.0000000002`).

### 4.4 Web Application Shell & Layout System (Day 5 Foundation)
- **Header:** Brand mark (`VD WORKFORCE`), environment badge (`DEV / EDGE`), portal title (`Ops Control Panel`, `Client Corporate Portal`, `Institute Placement Portal`), user profile avatar & ID, tenant company name (for Client users), and Sign Out action.
- **Sidebar:** Collapsible navigation drawer featuring role-specific routes:
  - Ops: 15 operational modules.
  - Client: 8 corporate modules.
  - Institute: 6 campus placement modules.
  - Coming-soon pills indicating future implementation days without dead links.
- **Main Content:** Breadcrumb trail, page header with H1 title, and responsive container.

### 4.5 System States & Document Management UI (Day 5 Foundation)
- **Reusable System States:**
  - `LoadingState`: Centered accessible spinner with status text.
  - `UnauthorizedState` (401): Login required prompt with redirection action.
  - `ForbiddenState` (403): Access denied dialog detailing administrative restrictions.
  - `NotFoundState` (404): Path not found card with return-to-home button.
  - `ErrorState` (500): Server error card displaying correlation `requestId` for support triage without leaking internal stack traces.
  - `EmployeeMobileNotice`: Controlled view informing placed workers to use the Flutter Android application for punches and payslips.
- **Secure Document Upload UI:**
  - Form dialog accepting file classification (`AADHAAR`, `PAN`, `BANK_PASSBOOK`, `RESUME`, `CLIENT_CONTRACT`, etc.).
  - File picker restricted to `.pdf`, `.jpg`, `.jpeg`, `.png` (up to 10MB).
  - Document table displaying file type, sanitized name, formatted size (`formatFileSize`), status badge, upload date, and secure streaming link.

### 4.6 Employee Mobile App UI System (Day 6 Foundation)
- **Visual Identity:** Adheres to the corporate design system using Flutter Material 3 with brand colors:
  - Deep Navy primary (`#0F172A`), Slate Dark (`#1E293B`), Accent Blue (`#2563EB`), Slate background (`#F8FAFC`), Surface cards (`#FFFFFF`).
- **Mobile Navigation Shell (`EmployeeShell`):**
  - Persistent 4-tab bottom navigation bar: `Home` (`Icons.home_rounded`), `Attendance` (`Icons.fingerprint_rounded`), `Payslips` (`Icons.receipt_long_rounded`), `Profile` (`Icons.person_rounded`).
- **Reusable Mobile Componentry:**
  - `AppButton`: Supports `primary`, `secondary`, `outline`, and `danger` variants with integrated progress indicator states.
  - `AppCard`: Rounded 12dp container with 1dp border and optional splash ink response.
  - `StatusBadge`: Maps business states (`ACTIVE`, `PENDING`, `TERMINATED`, `UNASSIGNED`) to corporate semantic backgrounds and high-contrast typography.
- **Resilient Mobile System States:**
  - `LoadingView`: Accessible centered circular indicator with state caption.
  - `ErrorView`: Human-readable error presentations for network disconnects, server outages, and forbidden access with retry callback.
  - `EmptyView`: Structured, iconography-backed empty placeholders preventing fake data rendering.
  - `OfflineBanner`: Dynamic top bar warning when offline or reconnecting.
- **Login Shell (`LoginScreen`):** Phone input card with +91 country prefix, automatic non-digit stripping, client-side validation, and transition to OTP verification.

### 4.7 Employee Mobile OTP Verification Screen (Day 7 Foundation)
- **Visual Presentation:** Clean security verification layout featuring a shield verification icon in accent blue pill (`#2563EB` with 15% opacity), deep navy header (`Verify Code`), and statutory masked phone number display (`+91 ******3210`).
- **6-Digit PIN Entry:** Center-aligned, high-contrast monospace numeric input with 8dp letter spacing and 24sp font size (`#0F172A`). Restricts input strictly to digits and exactly 6 characters.
- **Cooldown & Resend Interaction:**
  - Real-time countdown timer label (`Resend OTP in 00:XX`) displayed in muted slate (`#94A3B8`).
  - Upon reaching zero, smoothly transitions into an active, high-contrast text button (`Resend Code`) with circular progress feedback during network dispatch.
- **Resilient Error State Banners:**
  - Standard danger container (`#FEE2E2` background, `#DC2626` text and border) displaying human-readable rejection messages (e.g. invalid OTP, locked request, or connection loss).
- **Navigation Safety:** Includes a secondary link (`Use a different mobile number`) allowing the worker to return to the phone entry screen without session artifacts.

### 4.8 Reusable Web Design System Component Library (Day 8 Foundation)
- **Design Tokens & Theme Stylesheet (`apps/web/src/styles/theme.css`):**
  - Defines CSS variables for brand colors (`--brand-primary: #2563EB`, `--brand-navy: #0F172A`), surfaces, borders, text, and semantic status variants.
  - Implements responsive breakpoints: Desktop (≥1024px), Tablet (768px–1023px), Mobile Web (<768px), Compact Mobile (<480px).
  - Accessibility standards: `:focus-visible` high-contrast outline (`2px solid var(--brand-primary)` with 2px offset), `.sr-only` utility, touch targets minimum 44×44px on mobile viewports.
- **Layout & Landmarks (`apps/web/src/components/layout.ts`):**
  - `renderBreadcrumbs`: Generates `<nav aria-label="Breadcrumb">` with accessible `/` separators and `aria-current="page"`.
  - `renderPageHeader`: Renders title, subtitle, and action bar.
  - `renderPageContainer`: Constrains layout width (`1280px`) with responsive padding.
  - `renderContentSection`: Semantic `<section>` with `aria-labelledby`.
  - `renderMobileNav`: Responsive mobile drawer (`role="dialog"`, `aria-modal="true"`) with role-scoped navigation items.
- **Data Tables & Data Presentation (`apps/web/src/components/data-table.ts`):**
  - `renderDataTable`: Responsive table with sorting indicators (`▲`/`▼`), selection checkboxes, zebra striping, and empty state fallback.
  - `renderTableToolbar`: Toolbar container holding search, filters, and action buttons.
  - `renderSearchField`: Accessible search input with search icon.
  - `renderFilterSelect`: Dropdown select filter.
  - `renderPagination`: Accessible pagination showing item ranges, page buttons, and disabled previous/next controls.
- **Form Controls & Inputs (`apps/web/src/components/forms.ts`):**
  - Standardized form controls: `renderTextInput`, `renderSelect`, `renderDateInput`, `renderNumberInput`, `renderCheckbox`, `renderRadioGroup`, `renderToggle`, `renderFileUpload`.
  - `renderPhoneInput`: Dedicated Indian phone input with `+91` prefix badge, `[6-9][0-9]{9}` pattern, and numeric input mode.
  - `renderValidationMessage`: Accessible validation errors linked via `aria-describedby` and `role="alert"`.
- **Feedback & Dialog System (`apps/web/src/components/feedback.ts`):**
  - `renderAlert`: 4 semantic variants (`info`, `success`, `warning`, `danger`) with dismiss support.
  - `renderModal`: Accessible modal dialog with backdrop, title, and body.
  - `renderConfirmationDialog`: Destructive action dialog with `vd-btn-danger`.
  - `renderToast` & `renderToastContainer`: Floating notification stack.
- **Business Badges & Sensitive PII Presentation (`apps/web/src/components/badges.ts`, `sensitive.ts`):**
  - `renderStatusBadge`: Maps all domain statuses to semantic pills (`ACTIVE`, `PROBATION`, `TERMINATED`, `PRESENT`, `ABSENT`, `PENDING`, `APPROVED`, `VERIFIED`, etc.).
  - `renderRoleBadge`: Maps 14 system roles to visual role pills.
  - `renderMaskedAadhaar`, `renderMaskedPan`, `renderMaskedBankAccount`, `renderMaskedPhone`, `renderMaskedEmail`.
  - `canUserViewSensitivePii`: Restricts reveal buttons strictly to `OPS` roles.
  - `formatPaiseToRupees`: Precise Indian numbering system formatting without floating point errors.
- **Skeleton Loaders (`apps/web/src/components/loading.ts`):**
  - `renderSkeletonTable`, `renderSkeletonCard`, `renderSkeletonStat`: Non-blocking pulse loaders.

### 4.9 Client Management & Commercial UI Patterns (Day 9 Foundation)
*Stitch MCP tooling was evaluated to establish visual tokens for enterprise contract grids and commercial rate cards.*
- **KPI Summary Grid:** Four top-level stat cards computing real-time counts from client records:
  - Total Client Companies (registered staffing partners)
  - Active Contracts (currently operational agreements)
  - Expired / Terminated Contracts (actionable renewal queue)
  - Average Monthly Billing Rate (derived from active client rate cards via `formatPaiseToRupees`)
- **Interactive Management Data Table:**
  - Standard columns: Company Enterprise (name + trade + GSTIN), Primary Contact (+91 mobile), Contract Terms (reference badge, validity range), Billing Rate (integer paise converted to ₹ e.g. `₹28,500.00 / MONTHLY`, payment terms), Account Status badge, and inline Actions (`View` details, `Edit` contract).
  - Multi-criteria toolbar: Search input (company name, GSTIN, contact), Account Status filter dropdown, and Contract Status filter dropdown.
  - Pagination controls with total count and page range indicator.
- **Add Client Modal Dialog:** Accessible dialog featuring 3 structured fieldsets:
  1. *Company Profile:* Company Legal Name, Trade Name, Corporate GSTIN, Corporate PAN, Primary Contact Person, Official Contact Email, Contact Mobile (+91 prefix), Billing Address.
  2. *Contract Terms:* Contract Reference / SLA Code, Contract Status select, Start Date, End Date (validated `>= Start Date`), Terms & Notes.
  3. *Billing Configuration:* Billing Rate in ₹ Rupees (with clear helper text explaining integer paise persistence: Rupees × 100), Billing Unit select (`MONTHLY`, `HOURLY`, `DAILY`), Payment Terms (Net Days), and Account Status.
- **Edit Client Modal Dialog:** Pre-populates all existing client fields with an advisory warning alert (`Downstream Workforce & Billing Impact: Modifying contract dates or billing rate cards directly affects upcoming deployment rosters, attendance timesheets, and automated invoice calculations`).
- **Client Details Drawer (Zero Fake Data Guarantee):**
  - Header with enterprise name, trade brand, UUID, and badges.
  - Corporate & Tax Identifiers card.
  - Contract Terms & Commercial Rate Card card.
  - Downstream Operational Modules panel with explicit empty state cards for Physical Sites (Phase 4 / Day 15), Workforce Deployments (Phase 4 / Day 15), and Invoices & Billing (Phase 5 / Day 35).

### 4.10 Worksites Management & Geofencing UI Patterns (Day 15)
- **Directory & KPI Grid (`renderSiteManagementView`):**
  - 4 Stat Cards: Total Worksites, Active Worksites, GPS Geofenced Sites, Inactive Sites.
  - Search field (site name, code, address) and filter dropdowns (status, punch policy).
  - Responsive data table rendering Site Identity, Owning Client, Geographic Coordinates, Geofence Radius (`100m`), Punch Policy badge (`GPS`, `QR`, `FACE`, `BIOMETRIC`), and Operational Status.
  - Empty state with direct "Add First Worksite" action.
- **Add Worksite Modal (`renderAddSiteModal`):**
  - Client selection dropdown, Site Name, Site Code, Address.
  - Latitude, Longitude, and Radius (meters) fields with helper text.
  - Punch Policy radio selector and Operational Status toggle.

### 4.11 Work Shifts Master UI Patterns (Day 16)
- **Shifts Directory & KPI Grid (`renderShiftManagementView`):**
  - 4 Stat Cards: Configured Shifts, Active Shifts, Overnight Shifts (with 🌙 indicator), Client Default Shifts.
  - Shifts Data Table rendering Shift Name & Code, Owning Client, Worksite Scope (Client-Wide vs Site-Specific), Timings (`09:00 → 18:00`), Duration (Working vs Gross Hours), Break Duration, Grace Time, and Status badge.
  - Visual overnight indicator badge (`🌙 Overnight`) for shifts crossing midnight.
- **Create Shift Modal (`renderCreateShiftModal`):**
  - Client dropdown and Worksite scope dropdown.
  - Shift Name, Code, Start Time (`time` input), End Time (`time` input), Break Duration (minutes), Grace Period (minutes).
  - Client-side helper text explaining automatic overnight identification when end time is earlier than start time.

### 4.12 Workforce Deployments & Employee Master Dossier UI Patterns (Day 15 & Day 16)
- **Deployments Control Room (`renderDeploymentManagementView`):**
  - 4 Stat Cards: Total Deployments, Active Workers, Completed / Ended Assignments, Transferred Workers.
  - Deployment Data Table rendering Worker Name & Code, Client & Worksite, Deployed Trade, Billing Rate formatted in rupees (e.g. `₹50,000.00 / monthly`), Tenure Dates, Status badge (`ACTIVE`, `TRANSFERRED`, `COMPLETED`, `TERMINATED`), and inline actions (`Transfer`, `End`, `Timeline`).
- **Assign Worker Modal (`renderAssignDeploymentModal`):**
  - Employee Master Worker selection with code and trade display.
  - Cascading Client and Worksite dropdowns.
  - Billable Rate in Rupees with integer paise persistence helper, Billing Cycle select, Start/End dates, and Assignment Notes.
- **Employee Master Directory (`renderEmployeeMasterView`):**
  - Lifelong employee roster completely free of client company columns.
  - Displays Employee Code, Full Name, Contact (+91 mobile), Trade & Qualification, Experience, Current Client Assignment pill (if actively deployed), and Employment Status badge.
  - Action buttons: `👤 Dossier` and `📜 Timeline`.
- **Employee Dossier Modal (`renderEmployeeDossierModal`):**
  - Employee header with initials avatar, full name, code, trade, and employment status.
  - Statutory & Personal Identifiers with strict PII masking: Masked Phone, Masked Email, Masked Aadhaar (`XXXX-XXXX-1234 🔒`), Masked PAN (`XXXXX1234F`), Masked Bank Account (`XXXXXX7890`), UAN, and ESIC.
  - Complete Employment & Deployment Timeline: chronological multi-client history showing transitions between clients, sites, trades, and billing rates with status badges.

### 4.13 Attendance Supervisor System UI Patterns (Priority Milestone Post-Day 32)
- **Operations Supervisor Assignments Dashboard (`renderSupervisorAssignmentsView`):**
  - 4 Stat Cards: Total Assignments, Active Supervisors, Assigned Worksites, Revoked Assignments.
  - Assignments Data Table rendering Supervisor Name & Email, Corporate Client, Worksite Scope, Shift Scope, Assignment Date Range, Operational Status (`ACTIVE`, `REVOKED`, `EXPIRED`), and Revoke action button.
  - Assign Supervisor Modal trigger with cascading client/site/shift dropdowns and supervisor user selection.
- **Supervisor Mobile & Desktop Attendance Roster (`renderSupervisorAttendanceView`):**
  - Responsive container adapting smoothly from 375×812 mobile viewports on-site to 1440×900 desktop screens.
  - Sticky mobile-friendly header with Worksite Name, Client Identity, Date, Shift Name, Live Connectivity indicator (`SERVER CONNECTED`), and Roster Coverage counter.
  - Quick Batch Fill Controls: Day Preset (08:00 - 17:00), Night Preset (22:00 - 06:00), All Present batch toggle.
  - Worker Attendance Cards rendering Worker Name, Code, Trade, Status Pills (`PRESENT`, `HALF DAY`, `ABSENT`), Entry Source tagging (`SUPERVISOR`), IN/OUT datetime inputs, break interval deduction preview, and correction reason field (conditionally rendered for modifications).
  - Sticky bottom action bar with total worker count and "Submit to Central Server" button.

### 4.14 Statutory PF & ESIC Calculation Engine UI Patterns (Day 33)
- **Operations Statutory Breakdown & Compliance View (`renderStatutoryBreakdownView`):**
  - Statutory Legal Baseline Callout Banner detailing EPF Act 1952 (EPS ₹1,250 monthly cap) and ESI Act 1948 (₹21,000 threshold excluding OT, Rule 57 next-rupee rounding, daily wage exemption $\le$ ₹176).
  - 4 Executive Stat Cards: PF Employee (12% and base wages), Employer PF Split (total and EPS/EPF breakdown), ESIC Total (0.75% + 3.25% split), Total Net Disbursal (net take-home vs gross earnings).
  - Authoritative Worker Breakdown Table displaying Worker Name & Code, Earned Gross & Approved OT, PF Wages & Employee 12%, Employer PF Split (EPS/EPF/EDLI/Admin), ESIC Status (Eligible, Wage Ceiling Exceeded, or Daily Wage Exempt), ESIC Employee & Employer shares, Net Take-Home Pay, and Status Badges.
  - Recalculate Period button with idempotent execution and audit logging.
- **Operations Statutory Configuration Management View (`renderPayrollConfigView`):**
  - Dedicated EPF Act 1952 Section: Employee %, Employer %, Monthly Wage Ceiling, Pension Scheme (EPS) Share %, EDLI Insurance %, EPF Admin Charges %.
  - Dedicated ESI Act 1948 Section: Employee %, Employer %, Monthly Wage Ceiling, Daily Wage Exemption Limit, Rounding Rule Selector (ESI Rule 57 next higher rupee, half-up to nearest rupee, exact nearest paise).
  - Compliance indicators and legal reference notes.

### 4.15 Payroll Register, Payslips & Statutory Compliance Tracker UI Patterns (Days 34–40)
- **Authoritative Payroll Register & Audit Ledger View (`renderPayrollRegisterView`):**
  - Header with lifecycle badge (`DRAFT`, `PENDING_APPROVAL`, `FINALIZED`, `LOCKED`, `REJECTED`) and period details.
  - Checker Rejection Alert: Conditionally renders rejection reason banner when a run was rejected by a checker.
  - Maker-Checker Action Bar: "Submit for Checker Approval" (Maker), "Approve & Finalize" (Checker), "Reject Run" (Checker with reason modal), "Lock Payroll" (after finalization), and "Export NEFT CSV".
  - 4 Executive KPI Cards: Total Headcount, Total Gross Wages, Total Deductions, and Total Net Payout.
  - Comprehensive Data Table: Employee details, Bank & IFSC, Payable Days, Gross Pay, PF (12%), ESIC (0.75%), PT, Advances Deduction, Total Deductions, Net Pay, Employer Liabilities, and Payslip Link.
  - Client Scoping: Client Portal users view strictly their own deployed workers with masked bank accounts (`XXXXXXXX5544`) and masked PAN (`XXXXXX234A`).
- **Print-Ready Payslip Generator (`renderPayslipHtml`):**
  - Dual-column layout: Gross Earnings Breakdown (Basic, HRA, Conveyance, Allowances, OT, Bonus) on left; Employee Deductions (PF, ESIC, PT, LWF, Advances, Other Deductions) on right.
  - Employer Header with Establishment Details, Worker Trade, UAN, ESIC Number, PAN, and Bank Details.
  - Net Payable Callout with Indian Numbering System formatting and Currency in Words ("Rupees ... Only").
  - Statutory compliance footer and computer-generated non-signature notice.
- **Operations Statutory Compliance Tracker (`renderComplianceTrackerView`):**
  - Summary KPI Cards: Active Licences (Green), Expiring Soon Licences (Amber), Pending Returns (Blue), Overdue Filings (Red), and Complied Items (Green).
  - Labour Licences Table: Licence Number, Licence Type (CLRA Contractor, Factory Act, etc.), Issuing Authority, Worker Capacity, Validity Period, Status pill (`ACTIVE`, `EXPIRING_SOON`, `EXPIRED`), and Countdown ("25 days left").
  - Statutory Returns Table: Obligation Title, Period, Due Date, Status pill (`PENDING`, `SUBMITTED`, `COMPLIED`, `OVERDUE`), Challan Reference Number, and Action Buttons ("Download ECR Text", "Download ESIC CSV", "Download Form C").

---

## 5. Accessibility & Performance Standards

1. **Accessibility (WCAG 2.1 AA):** All form controls feature explicit labels and `aria-describedby` associations for error messages. Minimum contrast ratio of 4.5:1 for regular text and 3:1 for large text.
2. **Keyboard Navigation:** In Ops grids, full row navigation is possible via `Tab`, `ArrowUp`, and `ArrowDown`, with `Space` selecting rows and `Enter` opening the detail drawer.
3. **Optimistic UI with Background Sync (Mobile App):** Punching attendance registers immediately in the mobile UI with a timestamp and local SQLite receipt; network dispatch occurs asynchronously with zero UI freezing.
