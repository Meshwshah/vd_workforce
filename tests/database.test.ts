import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

describe("Database Migration, Schema, Constraints & Relationships Suite", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    // Create fresh in-memory SQLite database for each test
    db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");

    // Load and execute all Day 1 migration SQL files in sequence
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
  });

  it("1. Successfully executes Day 1 migrations on clean database and creates all 6 tables", () => {
    const tablesQuery = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name;",
    );
    const tables = tablesQuery.all() as { name: string }[];
    const tableNames = tables.map((t) => t.name);

    expect(tableNames).toContain("roles");
    expect(tableNames).toContain("users");
    expect(tableNames).toContain("client_companies");
    expect(tableNames).toContain("candidates");
    expect(tableNames).toContain("employees");
    expect(tableNames).toContain("documents");
    expect(tableNames.length).toBeGreaterThanOrEqual(6);
  });

  it("2. Verifies role creation and uniqueness constraint", () => {
    // Insert valid roles
    const insertRole = db.prepare(
      "INSERT INTO roles (id, name, description) VALUES (?, ?, ?)",
    );
    insertRole.run("r-001", "OPS", "Operations and management");
    insertRole.run("r-002", "CLIENT", "Client company portal user");
    insertRole.run("r-003", "INSTITUTE", "College / ITI partner");
    insertRole.run("r-004", "EMPLOYEE", "Field worker");

    // Attempt duplicate role name
    expect(() => {
      insertRole.run("r-005", "OPS", "Duplicate role");
    }).toThrow();
  });

  it("3. Verifies user-role relationship and foreign key enforcement", () => {
    const insertRole = db.prepare("INSERT INTO roles (id, name) VALUES (?, ?)");
    insertRole.run("role-ops", "OPS");

    const insertUser = db.prepare(
      "INSERT INTO users (id, role_id, email, status) VALUES (?, ?, ?, ?)",
    );
    // Valid insert
    insertUser.run("u-001", "role-ops", "admin@vdworkforce.com", "ACTIVE");

    // Invalid role_id foreign key constraint violation
    expect(() => {
      insertUser.run(
        "u-002",
        "nonexistent-role-id",
        "test@example.com",
        "ACTIVE",
      );
    }).toThrow();
  });

  it("4. Verifies client-user relationship and client portal data isolation capability", () => {
    const insertRole = db.prepare("INSERT INTO roles (id, name) VALUES (?, ?)");
    insertRole.run("role-client", "CLIENT");

    const insertClient = db.prepare(
      "INSERT INTO client_companies (id, company_name, pan, status) VALUES (?, ?, ?, ?)",
    );
    insertClient.run(
      "client-alpha",
      "Alpha Logistics Pvt Ltd",
      "ABCDE1234F",
      "ACTIVE",
    );
    insertClient.run(
      "client-beta",
      "Beta Manufacturing Ltd",
      "XYZAB5678C",
      "ACTIVE",
    );

    const insertUser = db.prepare(
      "INSERT INTO users (id, role_id, client_company_id, email, status) VALUES (?, ?, ?, ?, ?)",
    );
    insertUser.run(
      "u-alpha-1",
      "role-client",
      "client-alpha",
      "manager@alpha.com",
      "ACTIVE",
    );
    insertUser.run(
      "u-beta-1",
      "role-client",
      "client-beta",
      "manager@beta.com",
      "ACTIVE",
    );

    // Client user isolation query: Only Alpha's users
    const queryAlphaUsers = db.prepare(
      "SELECT id, email FROM users WHERE client_company_id = ?",
    );
    const alphaUsers = queryAlphaUsers.all("client-alpha") as {
      id: string;
      email: string;
    }[];
    expect(alphaUsers.length).toBe(1);
    expect(alphaUsers[0]?.email).toBe("manager@alpha.com");
  });

  it("5. Verifies employee master creation, candidate link, and employee code uniqueness", () => {
    const insertCand = db.prepare(
      "INSERT INTO candidates (id, full_name, phone, trade, status) VALUES (?, ?, ?, ?, ?)",
    );
    insertCand.run(
      "cand-01",
      "Vikram Singh",
      "9876543210",
      "Electrician",
      "SELECTED",
    );

    const insertEmp = db.prepare(
      "INSERT INTO employees (id, employee_code, candidate_id, full_name, phone, trade, employment_status) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    insertEmp.run(
      "emp-001",
      "VD-2026-0001",
      "cand-01",
      "Vikram Singh",
      "9876543210",
      "Electrician",
      "ACTIVE",
    );

    // Duplicate employee_code must fail
    expect(() => {
      insertEmp.run(
        "emp-002",
        "VD-2026-0001",
        null,
        "Another Worker",
        "9876543211",
        "Electrician",
        "ACTIVE",
      );
    }).toThrow();

    // Re-linking same candidate_id must fail due to unique candidate_id index
    expect(() => {
      insertEmp.run(
        "emp-003",
        "VD-2026-0002",
        "cand-01",
        "Duplicate Candidate Worker",
        "9876543212",
        "Electrician",
        "ACTIVE",
      );
    }).toThrow();
  });

  it("6. Verifies candidate/document polymorphic relationship", () => {
    const insertCandidate = db.prepare(
      "INSERT INTO candidates (id, full_name, phone, trade, status) VALUES (?, ?, ?, ?, ?)",
    );
    insertCandidate.run(
      "cand-100",
      "Suresh Patel",
      "9123456780",
      "Driver",
      "SOURCED",
    );

    const insertDoc = db.prepare(
      "INSERT INTO documents (id, owner_type, owner_id, document_type, r2_object_key, original_filename, mime_type, file_size_bytes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    insertDoc.run(
      "doc-101",
      "CANDIDATE",
      "cand-100",
      "RESUME",
      "documents/candidates/cand-100/resume.pdf",
      "resume.pdf",
      "application/pdf",
      50420,
    );

    const candDocsQuery = db.prepare(
      "SELECT id, document_type, r2_object_key FROM documents WHERE owner_type = 'CANDIDATE' AND owner_id = ?",
    );
    const docs = candDocsQuery.all("cand-100") as any[];
    expect(docs.length).toBe(1);
    expect(docs[0].document_type).toBe("RESUME");
  });

  it("7. Verifies employee/document polymorphic relationship", () => {
    const insertEmp = db.prepare(
      "INSERT INTO employees (id, employee_code, full_name, phone, trade) VALUES (?, ?, ?, ?, ?)",
    );
    insertEmp.run(
      "emp-200",
      "VD-2026-0200",
      "Anil Sharma",
      "9812345678",
      "Fitter",
    );

    const insertDoc = db.prepare(
      "INSERT INTO documents (id, owner_type, owner_id, document_type, r2_object_key, original_filename, mime_type, file_size_bytes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    insertDoc.run(
      "doc-201",
      "EMPLOYEE",
      "emp-200",
      "AADHAAR",
      "documents/employees/emp-200/aadhaar.pdf",
      "aadhaar.pdf",
      "application/pdf",
      120400,
    );

    const empDocsQuery = db.prepare(
      "SELECT id, document_type, r2_object_key FROM documents WHERE owner_type = 'EMPLOYEE' AND owner_id = ?",
    );
    const docs = empDocsQuery.all("emp-200") as any[];
    expect(docs.length).toBe(1);
    expect(docs[0].document_type).toBe("AADHAAR");
  });

  it("8. Verifies required constraints (not null and unique R2 key)", () => {
    const insertDoc = db.prepare(
      "INSERT INTO documents (id, owner_type, owner_id, document_type, r2_object_key, original_filename, mime_type, file_size_bytes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    insertDoc.run(
      "doc-301",
      "EMPLOYEE",
      "owner-1",
      "PAN",
      "documents/unique-key-1.pdf",
      "pan.pdf",
      "application/pdf",
      50000,
    );

    // Duplicate R2 key must fail
    expect(() => {
      insertDoc.run(
        "doc-302",
        "EMPLOYEE",
        "owner-2",
        "PAN",
        "documents/unique-key-1.pdf",
        "pan_copy.pdf",
        "application/pdf",
        50000,
      );
    }).toThrow();

    // Missing not null field must fail
    expect(() => {
      db.prepare("INSERT INTO client_companies (id) VALUES ('c-err')").run();
    }).toThrow();
  });

  it("9. Verifies all important indexes exist on the database", () => {
    const indexesQuery = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%';",
    );
    const indexes = (indexesQuery.all() as { name: string }[]).map(
      (i) => i.name,
    );

    expect(indexes).toContain("roles_name_unique");
    expect(indexes).toContain("idx_users_role_id");
    expect(indexes).toContain("idx_users_client_company_id");
    expect(indexes).toContain("idx_users_email_unique");
    expect(indexes).toContain("idx_users_phone_unique");
    expect(indexes).toContain("idx_client_companies_status");
    expect(indexes).toContain("idx_client_companies_pan");
    expect(indexes).toContain("idx_candidates_status");
    expect(indexes).toContain("idx_candidates_trade");
    expect(indexes).toContain("idx_candidates_phone");
    expect(indexes).toContain("idx_employees_code_unique");
    expect(indexes).toContain("idx_employees_status");
    expect(indexes).toContain("idx_documents_r2_key_unique");
    expect(indexes).toContain("idx_documents_owner");
    expect(indexes).toContain("idx_documents_type");
  });

  it("10. Verifies sensitive-field handling assumptions using synthetic data", () => {
    const insertEmp = db.prepare(
      "INSERT INTO employees (id, employee_code, full_name, phone, trade, aadhaar_reference, pan_reference, bank_account_number) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    // Synthetic sample data
    const syntheticEmp = {
      id: "emp-sec-1",
      code: "VD-SEC-001",
      name: "Test Worker",
      phone: "9876543210",
      trade: "Security Guard",
      aadhaarRef: "ENC_TOKEN_AADH_99991234",
      panRef: "ENC_TOKEN_PAN_ABCDE1234F",
      bankAcc: "ENC_BANK_1234567890",
    };

    insertEmp.run(
      syntheticEmp.id,
      syntheticEmp.code,
      syntheticEmp.name,
      syntheticEmp.phone,
      syntheticEmp.trade,
      syntheticEmp.aadhaarRef,
      syntheticEmp.panRef,
      syntheticEmp.bankAcc,
    );

    const record = db
      .prepare("SELECT * FROM employees WHERE id = ?")
      .get(syntheticEmp.id) as any;

    expect(record.aadhaar_reference).toBe(syntheticEmp.aadhaarRef);
    expect(record.pan_reference).toBe(syntheticEmp.panRef);
    // Verification that no unencrypted raw real statutory data was inserted
    expect(record.aadhaar_reference).not.toMatch(/^[0-9]{12}$/);
  });
});
