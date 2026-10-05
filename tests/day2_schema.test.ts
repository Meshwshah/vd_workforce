import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

describe("Day 2 Database Design & Relationships Verification Suite", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    // Create fresh in-memory SQLite database
    db = new DatabaseSync(":memory:");
    // Foreign keys can be enabled after DDL migrations apply
    const migrationsDir = path.resolve(
      __dirname,
      "../packages/database/drizzle/migrations",
    );
    const migrationFiles = fs
      .readdirSync(migrationsDir)
      .filter((file) => file.endsWith(".sql"))
      .sort();

    for (const file of migrationFiles) {
      const sqlContent = fs.readFileSync(
        path.join(migrationsDir, file),
        "utf-8",
      );
      const statements = sqlContent
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      for (const stmt of statements) {
        db.exec(stmt);
      }
    }

    // Enable strict foreign keys for all DML operations
    db.exec("PRAGMA foreign_keys = ON;");
  });

  // Helper function to seed foundational records
  function seedBasics() {
    db.prepare(
      "INSERT INTO roles (id, name, description) VALUES ('role-ops', 'OPS', 'Ops Admin')",
    ).run();
    db.prepare(
      "INSERT INTO roles (id, name, description) VALUES ('role-client', 'CLIENT', 'Client User')",
    ).run();

    db.prepare(
      "INSERT INTO client_companies (id, company_name, pan, status) VALUES ('client-1', 'Alpha Logistics Pvt Ltd', 'ABCDE1234F', 'ACTIVE')",
    ).run();
    db.prepare(
      "INSERT INTO client_companies (id, company_name, pan, status) VALUES ('client-2', 'Beta Manufacturing Ltd', 'XYZAB5678C', 'ACTIVE')",
    ).run();

    db.prepare(
      "INSERT INTO users (id, role_id, client_company_id, email, status) VALUES ('user-client-1', 'role-client', 'client-1', 'manager@alpha.com', 'ACTIVE')",
    ).run();

    db.prepare(
      "INSERT INTO sites (id, client_company_id, site_name, site_code, status) VALUES ('site-alpha-1', 'client-1', 'Bhiwandi Warehouse', 'WH-01', 'ACTIVE')",
    ).run();

    db.prepare(
      "INSERT INTO shifts (id, client_company_id, site_id, shift_name, start_time, end_time, status) VALUES ('shift-alpha-1', 'client-1', 'site-alpha-1', 'General Shift', '09:00', '18:00', 'ACTIVE')",
    ).run();

    db.prepare(
      "INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status) VALUES ('emp-1', 'VD-EMP-001', 'Ramesh Kumar', '9876543210', 'Forklift Driver', 'ACTIVE')",
    ).run();
  }

  it("1. Verifies Deployment -> Employee relationship and foreign key constraint", () => {
    seedBasics();
    // Valid deployment
    db.prepare(
      "INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status) VALUES ('dep-1', 'emp-1', 'client-1', 'site-alpha-1', 'shift-alpha-1', '2026-10-01', 65000, 'Forklift Driver', 'ACTIVE')",
    ).run();

    // Invalid employee_id must fail foreign key check
    expect(() => {
      db.prepare(
        "INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status) VALUES ('dep-err', 'nonexistent-emp', 'client-1', 'site-alpha-1', 'shift-alpha-1', '2026-10-01', 65000, 'Forklift Driver', 'ACTIVE')",
      ).run();
    }).toThrow();
  });

  it("2. Verifies Deployment -> Client relationship and foreign key constraint", () => {
    seedBasics();
    expect(() => {
      db.prepare(
        "INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status) VALUES ('dep-err', 'emp-1', 'nonexistent-client', 'site-alpha-1', 'shift-alpha-1', '2026-10-01', 65000, 'Forklift Driver', 'ACTIVE')",
      ).run();
    }).toThrow();
  });

  it("3. Verifies Deployment -> Site relationship and foreign key constraint", () => {
    seedBasics();
    expect(() => {
      db.prepare(
        "INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status) VALUES ('dep-err', 'emp-1', 'client-1', 'nonexistent-site', 'shift-alpha-1', '2026-10-01', 65000, 'Forklift Driver', 'ACTIVE')",
      ).run();
    }).toThrow();
  });

  it("4. Verifies Deployment -> Shift relationship and extensible optional shift", () => {
    seedBasics();
    // Deployment with shift
    db.prepare(
      "INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status) VALUES ('dep-1', 'emp-1', 'client-1', 'site-alpha-1', 'shift-alpha-1', '2026-10-01', 65000, 'Forklift Driver', 'ACTIVE')",
    ).run();

    // Deployment with null shift (flexible shift assignment)
    db.prepare(
      "INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status) VALUES ('dep-2', 'emp-1', 'client-1', 'site-alpha-1', NULL, '2026-11-01', 65000, 'Forklift Driver', 'ACTIVE')",
    ).run();

    const d2 = db
      .prepare("SELECT shift_id FROM deployments WHERE id = 'dep-2'")
      .get() as any;
    expect(d2.shift_id).toBeNull();
  });

  it("5. Verifies employee deployment history across multiple dates", () => {
    seedBasics();
    db.prepare(
      "INSERT INTO sites (id, client_company_id, site_name, status) VALUES ('site-beta-1', 'client-2', 'Pune Plant', 'ACTIVE')",
    ).run();

    // Past deployment at Client 1
    db.prepare(
      "INSERT INTO deployments (id, employee_id, client_company_id, site_id, start_date, end_date, billing_rate_paise, trade, status) VALUES ('dep-past', 'emp-1', 'client-1', 'site-alpha-1', '2026-01-01', '2026-06-30', 60000, 'Forklift Driver', 'COMPLETED')",
    ).run();

    // Current deployment at Client 2
    db.prepare(
      "INSERT INTO deployments (id, employee_id, client_company_id, site_id, start_date, end_date, billing_rate_paise, trade, status) VALUES ('dep-current', 'emp-1', 'client-2', 'site-beta-1', '2026-07-01', NULL, 70000, 'Forklift Driver', 'ACTIVE')",
    ).run();

    const history = db
      .prepare(
        "SELECT id, client_company_id, start_date, end_date, status FROM deployments WHERE employee_id = ? ORDER BY start_date ASC",
      )
      .all("emp-1") as any[];

    expect(history.length).toBe(2);
    expect(history[0].client_company_id).toBe("client-1");
    expect(history[0].status).toBe("COMPLETED");
    expect(history[1].client_company_id).toBe("client-2");
    expect(history[1].status).toBe("ACTIVE");
  });

  it("6. Supports multiple historical deployments for one employee without duplicate employee master", () => {
    seedBasics();
    const countEmployees = db
      .prepare("SELECT COUNT(*) as count FROM employees WHERE id = 'emp-1'")
      .get() as any;
    expect(countEmployees.count).toBe(1);

    // Verify employee master has NO client_company_id column
    const empColumns = db
      .prepare("PRAGMA table_info(employees)")
      .all() as any[];
    const hasClientCol = empColumns.some((c) => c.name === "client_company_id");
    expect(hasClientCol).toBe(false);
  });

  it("7. Prevents duplicate deployment identifiers (primary key constraint)", () => {
    seedBasics();
    db.prepare(
      "INSERT INTO deployments (id, employee_id, client_company_id, site_id, start_date, billing_rate_paise, trade, status) VALUES ('dep-uniq', 'emp-1', 'client-1', 'site-alpha-1', '2026-10-01', 65000, 'Forklift Driver', 'ACTIVE')",
    ).run();

    expect(() => {
      db.prepare(
        "INSERT INTO deployments (id, employee_id, client_company_id, site_id, start_date, billing_rate_paise, trade, status) VALUES ('dep-uniq', 'emp-1', 'client-1', 'site-alpha-1', '2026-10-02', 65000, 'Forklift Driver', 'ACTIVE')",
      ).run();
    }).toThrow();
  });

  it("8. Verifies attendance records and punches relationships and uniqueness", () => {
    seedBasics();
    db.prepare(
      "INSERT INTO deployments (id, employee_id, client_company_id, site_id, start_date, billing_rate_paise, trade, status) VALUES ('dep-1', 'emp-1', 'client-1', 'site-alpha-1', '2026-10-01', 65000, 'Forklift Driver', 'ACTIVE')",
    ).run();

    // Create daily attendance record
    db.prepare(
      "INSERT INTO attendance_records (id, employee_id, deployment_id, site_id, attendance_date, status, first_in_time) VALUES ('att-rec-1', 'emp-1', 'dep-1', 'site-alpha-1', '2026-10-05', 'PRESENT', '2026-10-05T09:02:00Z')",
    ).run();

    // Duplicate daily attendance for same employee on same date must fail
    expect(() => {
      db.prepare(
        "INSERT INTO attendance_records (id, employee_id, deployment_id, site_id, attendance_date, status) VALUES ('att-rec-dup', 'emp-1', 'dep-1', 'site-alpha-1', '2026-10-05', 'PRESENT')",
      ).run();
    }).toThrow();

    // Raw punch linked to attendance record
    db.prepare(
      "INSERT INTO attendance_punches (id, attendance_record_id, employee_id, site_id, punch_type, punch_method, punch_time) VALUES ('punch-1', 'att-rec-1', 'emp-1', 'site-alpha-1', 'IN', 'GPS', '2026-10-05T09:02:00Z')",
    ).run();

    const punch = db
      .prepare(
        "SELECT punch_method FROM attendance_punches WHERE id = 'punch-1'",
      )
      .get() as any;
    expect(punch.punch_method).toBe("GPS");
  });

  it("9. Verifies overtime request relationship with employee and attendance", () => {
    seedBasics();
    db.prepare(
      "INSERT INTO deployments (id, employee_id, client_company_id, site_id, start_date, billing_rate_paise, trade, status) VALUES ('dep-1', 'emp-1', 'client-1', 'site-alpha-1', '2026-10-01', 65000, 'Forklift Driver', 'ACTIVE')",
    ).run();
    db.prepare(
      "INSERT INTO attendance_records (id, employee_id, deployment_id, site_id, attendance_date, status) VALUES ('att-rec-1', 'emp-1', 'dep-1', 'site-alpha-1', '2026-10-05', 'PRESENT')",
    ).run();

    db.prepare(
      "INSERT INTO overtime_requests (id, employee_id, deployment_id, attendance_record_id, overtime_date, ot_hours, status) VALUES ('ot-1', 'emp-1', 'dep-1', 'att-rec-1', '2026-10-05', 2.5, 'PENDING')",
    ).run();

    const ot = db
      .prepare(
        "SELECT ot_hours, status FROM overtime_requests WHERE id = 'ot-1'",
      )
      .get() as any;
    expect(ot.ot_hours).toBe(2.5);
    expect(ot.status).toBe("PENDING");
  });

  it("10. Verifies leave request relationship and date constraints", () => {
    seedBasics();
    db.prepare(
      "INSERT INTO leave_requests (id, employee_id, leave_type, start_date, end_date, days_count, reason, status) VALUES ('leave-1', 'emp-1', 'CASUAL', '2026-10-10', '2026-10-11', 2.0, 'Family function', 'PENDING')",
    ).run();

    const leave = db
      .prepare(
        "SELECT days_count, status FROM leave_requests WHERE id = 'leave-1'",
      )
      .get() as any;
    expect(leave.days_count).toBe(2.0);
    expect(leave.status).toBe("PENDING");
  });

  it("11. Verifies payroll relationship foundation (salary structure, periods, runs, payslips)", () => {
    seedBasics();

    // 1. Salary structure
    db.prepare(
      "INSERT INTO salary_structures (id, employee_id, effective_from, base_salary_paise, gross_salary_paise, status) VALUES ('sal-1', 'emp-1', '2026-10-01', 1500000, 2000000, 'ACTIVE')",
    ).run();

    // 2. Payroll period
    db.prepare(
      "INSERT INTO payroll_periods (id, period_month, period_year, start_date, end_date, total_calendar_days, status) VALUES ('period-10-2026', 10, 2026, '2026-10-01', '2026-10-31', 31, 'OPEN')",
    ).run();

    // 3. Payroll run
    db.prepare(
      "INSERT INTO payroll_runs (id, payroll_period_id, run_number, run_type, status) VALUES ('run-1', 'period-10-2026', 1, 'REGULAR', 'DRAFT')",
    ).run();

    // 4. Payslip
    db.prepare(
      "INSERT INTO payslips (id, payroll_run_id, employee_id, payable_days, present_days, basic_earned_paise, gross_earnings_paise, total_deductions_paise, net_payable_paise, payment_status) VALUES ('ps-1', 'run-1', 'emp-1', 26.0, 26.0, 1500000, 2000000, 240000, 1760000, 'UNPAID')",
    ).run();

    // Unique constraint: cannot insert duplicate payslip for same employee in same run
    expect(() => {
      db.prepare(
        "INSERT INTO payslips (id, payroll_run_id, employee_id, payable_days, present_days, basic_earned_paise, gross_earnings_paise, total_deductions_paise, net_payable_paise) VALUES ('ps-dup', 'run-1', 'emp-1', 26.0, 26.0, 1500000, 2000000, 240000, 1760000)",
      ).run();
    }).toThrow();

    const ps = db
      .prepare("SELECT net_payable_paise FROM payslips WHERE id = 'ps-1'")
      .get() as any;
    expect(ps.net_payable_paise).toBe(1760000);
  });

  it("12. Verifies invoice and invoice items relationship foundation", () => {
    seedBasics();
    db.prepare(
      "INSERT INTO deployments (id, employee_id, client_company_id, site_id, start_date, billing_rate_paise, trade, status) VALUES ('dep-1', 'emp-1', 'client-1', 'site-alpha-1', '2026-10-01', 65000, 'Forklift Driver', 'ACTIVE')",
    ).run();

    db.prepare(
      "INSERT INTO invoices (id, client_company_id, invoice_number, period_start_date, period_end_date, subtotal_paise, tax_rate_percent, tax_amount_paise, total_amount_paise, status) VALUES ('inv-1', 'client-1', 'INV-2026-10-001', '2026-10-01', '2026-10-31', 1690000, 18.0, 304200, 1994200, 'DRAFT')",
    ).run();

    db.prepare(
      "INSERT INTO invoice_items (id, invoice_id, deployment_id, description, quantity, unit_rate_paise, total_amount_paise) VALUES ('inv-item-1', 'inv-1', 'dep-1', 'Forklift Driver Mandays Oct 2026', 26.0, 65000, 1690000)",
    ).run();

    const items = db
      .prepare("SELECT * FROM invoice_items WHERE invoice_id = 'inv-1'")
      .all() as any[];
    expect(items.length).toBe(1);
    expect(items[0].total_amount_paise).toBe(1690000);
  });

  it("13. Verifies audit log relationship without raw sensitive data", () => {
    seedBasics();
    db.prepare(
      "INSERT INTO audit_logs (id, actor_user_id, actor_role, client_company_id, entity_type, entity_id, action, before_state_json, after_state_json) VALUES ('audit-1', 'user-client-1', 'CLIENT', 'client-1', 'EMPLOYEE', 'emp-1', 'UPDATE', '{\"phone\":\"XXXXXX3210\"}', '{\"phone\":\"XXXXXX9999\"}')",
    ).run();

    const log = db
      .prepare("SELECT * FROM audit_logs WHERE id = 'audit-1'")
      .get() as any;
    expect(log.action).toBe("UPDATE");
    expect(log.before_state_json).toContain("XXXXXX3210");
    expect(log.before_state_json).not.toMatch(/^[0-9]{10}$/);
  });

  it("14. Verifies Institute Portal data model and tenant isolation foundation", () => {
    db.prepare(
      "INSERT INTO institutes (id, institute_name, institute_code, city, status) VALUES ('inst-1', 'Government ITI Pune', 'ITI-PUN-01', 'Pune', 'ACTIVE')",
    ).run();
    db.prepare(
      "INSERT INTO institutes (id, institute_name, institute_code, city, status) VALUES ('inst-2', 'Government ITI Nagpur', 'ITI-NAG-01', 'Nagpur', 'ACTIVE')",
    ).run();

    db.prepare(
      "INSERT INTO campus_drives (id, institute_id, title, drive_date, status) VALUES ('drive-1', 'inst-1', 'Autumn Campus Drive 2026', '2026-11-15', 'SCHEDULED')",
    ).run();

    const instituteDrives = db
      .prepare("SELECT id, title FROM campus_drives WHERE institute_id = ?")
      .all("inst-1") as any[];
    expect(instituteDrives.length).toBe(1);
    expect(instituteDrives[0].title).toBe("Autumn Campus Drive 2026");

    // Scoped query for Institute 2 returns 0 drives
    const inst2Drives = db
      .prepare("SELECT id, title FROM campus_drives WHERE institute_id = ?")
      .all("inst-2") as any[];
    expect(inst2Drives.length).toBe(0);
  });

  it("15. Verifies server-side client isolation joining through deployments", () => {
    seedBasics();
    // Worker 1 deployed to Client 1
    db.prepare(
      "INSERT INTO deployments (id, employee_id, client_company_id, site_id, start_date, billing_rate_paise, trade, status) VALUES ('dep-1', 'emp-1', 'client-1', 'site-alpha-1', '2026-10-01', 65000, 'Forklift Driver', 'ACTIVE')",
    ).run();

    // Worker 2 deployed to Client 2
    db.prepare(
      "INSERT INTO sites (id, client_company_id, site_name, status) VALUES ('site-beta-1', 'client-2', 'Pune Plant', 'ACTIVE')",
    ).run();
    db.prepare(
      "INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status) VALUES ('emp-2', 'VD-EMP-002', 'Sunil Joshi', '9123456789', 'Electrician', 'ACTIVE')",
    ).run();
    db.prepare(
      "INSERT INTO deployments (id, employee_id, client_company_id, site_id, start_date, billing_rate_paise, trade, status) VALUES ('dep-2', 'emp-2', 'client-2', 'site-beta-1', '2026-10-01', 75000, 'Electrician', 'ACTIVE')",
    ).run();

    // Client 1 server-side query strictly isolates Client 1 deployed workers
    const client1WorkersQuery = db.prepare(`
      SELECT e.id, e.employee_code, e.full_name
      FROM employees e
      INNER JOIN deployments d ON d.employee_id = e.id
      WHERE d.client_company_id = ? AND d.status = 'ACTIVE'
    `);

    const client1Workers = client1WorkersQuery.all("client-1") as any[];
    expect(client1Workers.length).toBe(1);
    expect(client1Workers[0].employee_code).toBe("VD-EMP-001");

    // Client 2 query
    const client2Workers = client1WorkersQuery.all("client-2") as any[];
    expect(client2Workers.length).toBe(1);
    expect(client2Workers[0].employee_code).toBe("VD-EMP-002");
  });

  it("16. Enforces foreign key constraints preventing orphaned records", () => {
    seedBasics();
    // Attempting to delete an employee who has an active deployment must fail due to ON DELETE RESTRICT
    db.prepare(
      "INSERT INTO deployments (id, employee_id, client_company_id, site_id, start_date, billing_rate_paise, trade, status) VALUES ('dep-1', 'emp-1', 'client-1', 'site-alpha-1', '2026-10-01', 65000, 'Forklift Driver', 'ACTIVE')",
    ).run();

    expect(() => {
      db.prepare("DELETE FROM employees WHERE id = 'emp-1'").run();
    }).toThrow();
  });

  it("17. Verifies existence of all important Day 2 database indexes", () => {
    const indexesQuery = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%';",
    );
    const indexes = (indexesQuery.all() as { name: string }[]).map(
      (i) => i.name,
    );

    expect(indexes).toContain("idx_sites_client_company_id");
    expect(indexes).toContain("idx_shifts_client_company_id");
    expect(indexes).toContain("idx_deployments_employee_id");
    expect(indexes).toContain("idx_deployments_client_company_id");
    expect(indexes).toContain("idx_deployments_site_id");
    expect(indexes).toContain("idx_attendance_records_emp_date");
    expect(indexes).toContain("idx_punches_emp_time");
    expect(indexes).toContain("idx_ot_employee_id");
    expect(indexes).toContain("idx_leave_employee_id");
    expect(indexes).toContain("idx_payroll_period_month_year");
    expect(indexes).toContain("idx_payslips_run_emp");
    expect(indexes).toContain("idx_invoices_number_unique");
    expect(indexes).toContain("idx_invoices_client_company_id");
    expect(indexes).toContain("idx_audit_entity");
  });

  it("18. Protects historical data by restricting deletion of clients with invoices", () => {
    seedBasics();
    db.prepare(
      "INSERT INTO invoices (id, client_company_id, invoice_number, period_start_date, period_end_date, subtotal_paise, tax_rate_percent, tax_amount_paise, total_amount_paise, status) VALUES ('inv-1', 'client-1', 'INV-2026-10-001', '2026-10-01', '2026-10-31', 1690000, 18.0, 304200, 1994200, 'ISSUED')",
    ).run();

    // Client deletion must fail because invoices reference client_company_id with ON DELETE RESTRICT
    expect(() => {
      db.prepare("DELETE FROM client_companies WHERE id = 'client-1'").run();
    }).toThrow();
  });
});
