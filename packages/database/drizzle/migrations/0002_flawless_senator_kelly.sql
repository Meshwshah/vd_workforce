CREATE TABLE `sites` (
	`id` text PRIMARY KEY NOT NULL,
	`client_company_id` text NOT NULL,
	`site_name` text NOT NULL,
	`site_code` text,
	`address` text,
	`latitude` real,
	`longitude` real,
	`geofence_radius_meters` integer DEFAULT 100,
	`punch_policy` text DEFAULT 'GPS' NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`client_company_id`) REFERENCES `client_companies`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_sites_client_company_id` ON `sites` (`client_company_id`);--> statement-breakpoint
CREATE INDEX `idx_sites_status` ON `sites` (`status`);--> statement-breakpoint
CREATE TABLE `shifts` (
	`id` text PRIMARY KEY NOT NULL,
	`client_company_id` text NOT NULL,
	`site_id` text,
	`shift_name` text NOT NULL,
	`shift_code` text,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	`grace_time_minutes` integer DEFAULT 15,
	`break_duration_minutes` integer DEFAULT 60,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`client_company_id`) REFERENCES `client_companies`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_shifts_client_company_id` ON `shifts` (`client_company_id`);--> statement-breakpoint
CREATE INDEX `idx_shifts_site_id` ON `shifts` (`site_id`);--> statement-breakpoint
CREATE INDEX `idx_shifts_status` ON `shifts` (`status`);--> statement-breakpoint
CREATE TABLE `deployments` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`client_company_id` text NOT NULL,
	`site_id` text NOT NULL,
	`shift_id` text,
	`start_date` text NOT NULL,
	`end_date` text,
	`billing_rate_paise` integer NOT NULL,
	`billing_cycle` text DEFAULT 'MONTHLY' NOT NULL,
	`trade` text NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`client_company_id`) REFERENCES `client_companies`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`shift_id`) REFERENCES `shifts`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_deployments_employee_id` ON `deployments` (`employee_id`);--> statement-breakpoint
CREATE INDEX `idx_deployments_client_company_id` ON `deployments` (`client_company_id`);--> statement-breakpoint
CREATE INDEX `idx_deployments_site_id` ON `deployments` (`site_id`);--> statement-breakpoint
CREATE INDEX `idx_deployments_status` ON `deployments` (`status`);--> statement-breakpoint
CREATE INDEX `idx_deployments_dates` ON `deployments` (`start_date`,`end_date`);--> statement-breakpoint
CREATE TABLE `attendance_punches` (
	`id` text PRIMARY KEY NOT NULL,
	`attendance_record_id` text,
	`employee_id` text NOT NULL,
	`site_id` text,
	`punch_type` text NOT NULL,
	`punch_method` text NOT NULL,
	`punch_time` text NOT NULL,
	`latitude` real,
	`longitude` real,
	`device_info` text,
	`raw_payload` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`attendance_record_id`) REFERENCES `attendance_records`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_punches_emp_time` ON `attendance_punches` (`employee_id`,`punch_time`);--> statement-breakpoint
CREATE INDEX `idx_punches_record` ON `attendance_punches` (`attendance_record_id`);--> statement-breakpoint
CREATE INDEX `idx_punches_site` ON `attendance_punches` (`site_id`);--> statement-breakpoint
CREATE TABLE `attendance_records` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`deployment_id` text,
	`site_id` text,
	`attendance_date` text NOT NULL,
	`status` text DEFAULT 'PRESENT' NOT NULL,
	`first_in_time` text,
	`last_out_time` text,
	`total_work_minutes` integer DEFAULT 0,
	`overtime_minutes` integer DEFAULT 0,
	`is_late` integer DEFAULT false,
	`late_minutes` integer DEFAULT 0,
	`is_corrected` integer DEFAULT false,
	`correction_reason` text,
	`corrected_by_user_id` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`deployment_id`) REFERENCES `deployments`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`corrected_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_attendance_records_emp_date` ON `attendance_records` (`employee_id`,`attendance_date`);--> statement-breakpoint
CREATE INDEX `idx_attendance_records_deployment` ON `attendance_records` (`deployment_id`);--> statement-breakpoint
CREATE INDEX `idx_attendance_records_site_date` ON `attendance_records` (`site_id`,`attendance_date`);--> statement-breakpoint
CREATE INDEX `idx_attendance_records_status` ON `attendance_records` (`status`);--> statement-breakpoint
CREATE TABLE `overtime_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`deployment_id` text,
	`attendance_record_id` text,
	`overtime_date` text NOT NULL,
	`ot_hours` real NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`approved_by_user_id` text,
	`approved_at` text,
	`rejection_reason` text,
	`notes` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`deployment_id`) REFERENCES `deployments`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`attendance_record_id`) REFERENCES `attendance_records`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`approved_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_ot_employee_id` ON `overtime_requests` (`employee_id`);--> statement-breakpoint
CREATE INDEX `idx_ot_deployment_id` ON `overtime_requests` (`deployment_id`);--> statement-breakpoint
CREATE INDEX `idx_ot_status` ON `overtime_requests` (`status`);--> statement-breakpoint
CREATE INDEX `idx_ot_date` ON `overtime_requests` (`overtime_date`);--> statement-breakpoint
CREATE TABLE `leave_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`leave_type` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`days_count` real NOT NULL,
	`reason` text NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`approved_by_user_id` text,
	`approved_at` text,
	`rejection_reason` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`approved_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_leave_employee_id` ON `leave_requests` (`employee_id`);--> statement-breakpoint
CREATE INDEX `idx_leave_status` ON `leave_requests` (`status`);--> statement-breakpoint
CREATE INDEX `idx_leave_dates` ON `leave_requests` (`start_date`,`end_date`);--> statement-breakpoint
CREATE TABLE `payroll_periods` (
	`id` text PRIMARY KEY NOT NULL,
	`period_month` integer NOT NULL,
	`period_year` integer NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`total_calendar_days` integer NOT NULL,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_payroll_period_month_year` ON `payroll_periods` (`period_month`,`period_year`);--> statement-breakpoint
CREATE INDEX `idx_payroll_period_status` ON `payroll_periods` (`status`);--> statement-breakpoint
CREATE TABLE `payroll_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`payroll_period_id` text NOT NULL,
	`run_number` integer DEFAULT 1 NOT NULL,
	`run_type` text DEFAULT 'REGULAR' NOT NULL,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`total_employees` integer DEFAULT 0,
	`total_gross_paise` integer DEFAULT 0,
	`total_deductions_paise` integer DEFAULT 0,
	`total_net_paise` integer DEFAULT 0,
	`finalized_by_user_id` text,
	`finalized_at` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`payroll_period_id`) REFERENCES `payroll_periods`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`finalized_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_payroll_runs_period` ON `payroll_runs` (`payroll_period_id`);--> statement-breakpoint
CREATE INDEX `idx_payroll_runs_status` ON `payroll_runs` (`status`);--> statement-breakpoint
CREATE TABLE `payslips` (
	`id` text PRIMARY KEY NOT NULL,
	`payroll_run_id` text NOT NULL,
	`employee_id` text NOT NULL,
	`payable_days` real NOT NULL,
	`present_days` real NOT NULL,
	`paid_leave_days` real DEFAULT 0,
	`absent_days` real DEFAULT 0,
	`weekly_off_days` real DEFAULT 0,
	`holiday_days` real DEFAULT 0,
	`ot_hours` real DEFAULT 0,
	`basic_earned_paise` integer NOT NULL,
	`hra_earned_paise` integer DEFAULT 0,
	`ot_pay_paise` integer DEFAULT 0,
	`gross_earnings_paise` integer NOT NULL,
	`pf_employee_paise` integer DEFAULT 0,
	`pf_employer_paise` integer DEFAULT 0,
	`esic_employee_paise` integer DEFAULT 0,
	`esic_employer_paise` integer DEFAULT 0,
	`pt_paise` integer DEFAULT 0,
	`lwf_paise` integer DEFAULT 0,
	`advances_deduction_paise` integer DEFAULT 0,
	`total_deductions_paise` integer NOT NULL,
	`net_payable_paise` integer NOT NULL,
	`payment_status` text DEFAULT 'UNPAID' NOT NULL,
	`document_id` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`payroll_run_id`) REFERENCES `payroll_runs`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_payslips_run_emp` ON `payslips` (`payroll_run_id`,`employee_id`);--> statement-breakpoint
CREATE INDEX `idx_payslips_employee_id` ON `payslips` (`employee_id`);--> statement-breakpoint
CREATE TABLE `salary_structures` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`effective_from` text NOT NULL,
	`effective_to` text,
	`base_salary_paise` integer NOT NULL,
	`hra_paise` integer DEFAULT 0,
	`conveyance_paise` integer DEFAULT 0,
	`special_allowance_paise` integer DEFAULT 0,
	`gross_salary_paise` integer NOT NULL,
	`pf_applicable` integer DEFAULT true,
	`esic_applicable` integer DEFAULT true,
	`pt_applicable` integer DEFAULT true,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_salary_structures_emp` ON `salary_structures` (`employee_id`,`status`);--> statement-breakpoint
CREATE TABLE `compliance_records` (
	`id` text PRIMARY KEY NOT NULL,
	`client_company_id` text,
	`site_id` text,
	`compliance_type` text NOT NULL,
	`period_month` integer,
	`period_year` integer,
	`license_number` text,
	`valid_from` text,
	`valid_to` text,
	`due_date` text,
	`filed_date` text,
	`challan_amount_paise` integer,
	`challan_reference_number` text,
	`document_id` text,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`client_company_id`) REFERENCES `client_companies`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_compliance_type_status` ON `compliance_records` (`compliance_type`,`status`);--> statement-breakpoint
CREATE INDEX `idx_compliance_client_company_id` ON `compliance_records` (`client_company_id`);--> statement-breakpoint
CREATE INDEX `idx_compliance_due_date` ON `compliance_records` (`due_date`);--> statement-breakpoint
CREATE TABLE `invoice_items` (
	`id` text PRIMARY KEY NOT NULL,
	`invoice_id` text NOT NULL,
	`deployment_id` text,
	`description` text NOT NULL,
	`quantity` real NOT NULL,
	`unit_rate_paise` integer NOT NULL,
	`total_amount_paise` integer NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`deployment_id`) REFERENCES `deployments`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_invoice_items_invoice_id` ON `invoice_items` (`invoice_id`);--> statement-breakpoint
CREATE INDEX `idx_invoice_items_deployment_id` ON `invoice_items` (`deployment_id`);--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` text PRIMARY KEY NOT NULL,
	`client_company_id` text NOT NULL,
	`invoice_number` text NOT NULL,
	`billing_period_id` text,
	`period_start_date` text NOT NULL,
	`period_end_date` text NOT NULL,
	`subtotal_paise` integer NOT NULL,
	`tax_rate_percent` real DEFAULT 18 NOT NULL,
	`tax_amount_paise` integer NOT NULL,
	`total_amount_paise` integer NOT NULL,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`due_date` text,
	`issued_date` text,
	`document_id` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`client_company_id`) REFERENCES `client_companies`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`billing_period_id`) REFERENCES `payroll_periods`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_invoices_number_unique` ON `invoices` (`invoice_number`);--> statement-breakpoint
CREATE INDEX `idx_invoices_client_company_id` ON `invoices` (`client_company_id`);--> statement-breakpoint
CREATE INDEX `idx_invoices_status` ON `invoices` (`status`);--> statement-breakpoint
CREATE TABLE `announcements` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`content` text NOT NULL,
	`audience_scope` text DEFAULT 'ALL' NOT NULL,
	`client_company_id` text,
	`target_trade` text,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`published_at` text,
	`created_by_user_id` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`client_company_id`) REFERENCES `client_companies`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_announcements_status` ON `announcements` (`status`);--> statement-breakpoint
CREATE INDEX `idx_announcements_audience` ON `announcements` (`audience_scope`);--> statement-breakpoint
CREATE INDEX `idx_announcements_client` ON `announcements` (`client_company_id`);--> statement-breakpoint
CREATE TABLE `employee_trainings` (
	`id` text PRIMARY KEY NOT NULL,
	`training_id` text NOT NULL,
	`employee_id` text NOT NULL,
	`status` text DEFAULT 'ASSIGNED' NOT NULL,
	`completion_date` text,
	`certificate_document_id` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`training_id`) REFERENCES `trainings`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`certificate_document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_emp_trainings_unique` ON `employee_trainings` (`training_id`,`employee_id`);--> statement-breakpoint
CREATE INDEX `idx_emp_trainings_employee` ON `employee_trainings` (`employee_id`);--> statement-breakpoint
CREATE INDEX `idx_emp_trainings_status` ON `employee_trainings` (`status`);--> statement-breakpoint
CREATE TABLE `trainings` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`trade` text,
	`duration_hours` real DEFAULT 0,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_trainings_status` ON `trainings` (`status`);--> statement-breakpoint
CREATE INDEX `idx_trainings_trade` ON `trainings` (`trade`);--> statement-breakpoint
CREATE TABLE `campus_drives` (
	`id` text PRIMARY KEY NOT NULL,
	`institute_id` text NOT NULL,
	`title` text NOT NULL,
	`drive_date` text NOT NULL,
	`location` text,
	`status` text DEFAULT 'SCHEDULED' NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`institute_id`) REFERENCES `institutes`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_campus_drives_institute` ON `campus_drives` (`institute_id`);--> statement-breakpoint
CREATE INDEX `idx_campus_drives_date` ON `campus_drives` (`drive_date`);--> statement-breakpoint
CREATE TABLE `campus_registrations` (
	`id` text PRIMARY KEY NOT NULL,
	`campus_drive_id` text NOT NULL,
	`candidate_id` text NOT NULL,
	`interview_status` text DEFAULT 'REGISTERED' NOT NULL,
	`joining_status` text DEFAULT 'PENDING' NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`campus_drive_id`) REFERENCES `campus_drives`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_campus_reg_drive_cand` ON `campus_registrations` (`campus_drive_id`,`candidate_id`);--> statement-breakpoint
CREATE INDEX `idx_campus_reg_drive` ON `campus_registrations` (`campus_drive_id`);--> statement-breakpoint
CREATE INDEX `idx_campus_reg_interview` ON `campus_registrations` (`interview_status`);--> statement-breakpoint
CREATE TABLE `institutes` (
	`id` text PRIMARY KEY NOT NULL,
	`institute_name` text NOT NULL,
	`institute_code` text,
	`contact_person` text,
	`email` text,
	`phone` text,
	`city` text,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `institutes_institute_code_unique` ON `institutes` (`institute_code`);--> statement-breakpoint
CREATE INDEX `idx_institutes_status` ON `institutes` (`status`);--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_user_id` text,
	`actor_role` text NOT NULL,
	`client_company_id` text,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`action` text NOT NULL,
	`before_state_json` text,
	`after_state_json` text,
	`reason` text,
	`ip_address` text,
	`user_agent` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`client_company_id`) REFERENCES `client_companies`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_audit_entity` ON `audit_logs` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `idx_audit_actor_created` ON `audit_logs` (`actor_user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_audit_client` ON `audit_logs` (`client_company_id`);--> statement-breakpoint
CREATE INDEX `idx_audit_action` ON `audit_logs` (`action`);