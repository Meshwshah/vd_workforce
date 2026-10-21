ALTER TABLE `statutory_calculations` ADD COLUMN `pt_eligible` integer DEFAULT 1;
--> statement-breakpoint
ALTER TABLE `statutory_calculations` ADD COLUMN `pt_state` text DEFAULT 'GUJARAT';
--> statement-breakpoint
ALTER TABLE `statutory_calculations` ADD COLUMN `pt_slab_id` text;
--> statement-breakpoint
ALTER TABLE `statutory_calculations` ADD COLUMN `pt_paise` integer DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `statutory_calculations` ADD COLUMN `lwf_eligible` integer DEFAULT 1;
--> statement-breakpoint
ALTER TABLE `statutory_calculations` ADD COLUMN `lwf_state` text DEFAULT 'GUJARAT';
--> statement-breakpoint
ALTER TABLE `statutory_calculations` ADD COLUMN `lwf_employee_paise` integer DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `statutory_calculations` ADD COLUMN `lwf_employer_paise` integer DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `statutory_calculations` ADD COLUMN `bonus_eligible` integer DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `statutory_calculations` ADD COLUMN `bonus_paise` integer DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `statutory_calculations` ADD COLUMN `advance_recovery_paise` integer DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `statutory_calculations` ADD COLUMN `other_deductions_paise` integer DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `payroll_configurations` ADD COLUMN `bonus_applicable` integer DEFAULT 1;
--> statement-breakpoint
ALTER TABLE `payroll_configurations` ADD COLUMN `bonus_percent` real DEFAULT 8.33;
--> statement-breakpoint
ALTER TABLE `payroll_configurations` ADD COLUMN `bonus_wage_ceiling_paise` integer DEFAULT 700000;
--> statement-breakpoint
ALTER TABLE `payroll_configurations` ADD COLUMN `bonus_min_working_days` integer DEFAULT 30;
--> statement-breakpoint
ALTER TABLE `payroll_runs` ADD COLUMN `initiated_by_user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE `payroll_runs` ADD COLUMN `approved_by_user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE `payroll_runs` ADD COLUMN `approved_at` text;
--> statement-breakpoint
ALTER TABLE `payroll_runs` ADD COLUMN `rejection_reason` text;
--> statement-breakpoint
ALTER TABLE `payroll_runs` ADD COLUMN `locked_at` text;
--> statement-breakpoint
ALTER TABLE `payroll_runs` ADD COLUMN `locked_by_user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE `payroll_runs` ADD COLUMN `validation_report_json` text;
--> statement-breakpoint
ALTER TABLE `payslips` ADD COLUMN `conveyance_earned_paise` integer DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `payslips` ADD COLUMN `special_allowance_earned_paise` integer DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `payslips` ADD COLUMN `bonus_paise` integer DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `payslips` ADD COLUMN `other_deductions_paise` integer DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `payslips` ADD COLUMN `lwf_employer_paise` integer DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `payslips` ADD COLUMN `breakdown_json` text;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `employee_advances` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL REFERENCES `employees`(`id`) ON DELETE RESTRICT,
	`advance_amount_paise` integer NOT NULL,
	`disbursement_date` text NOT NULL,
	`purpose` text,
	`installment_count` integer NOT NULL DEFAULT 1,
	`installment_amount_paise` integer NOT NULL,
	`total_recovered_paise` integer NOT NULL DEFAULT 0,
	`remaining_balance_paise` integer NOT NULL,
	`status` text NOT NULL DEFAULT 'ACTIVE',
	`approved_by_user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL,
	`notes` text,
	`created_at` text NOT NULL DEFAULT (CURRENT_TIMESTAMP),
	`updated_at` text NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_employee_advances_emp` ON `employee_advances` (`employee_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_employee_advances_status` ON `employee_advances` (`status`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `advance_recovery_schedules` (
	`id` text PRIMARY KEY NOT NULL,
	`advance_id` text NOT NULL REFERENCES `employee_advances`(`id`) ON DELETE CASCADE,
	`installment_number` integer NOT NULL,
	`payroll_period_id` text REFERENCES `payroll_periods`(`id`) ON DELETE SET NULL,
	`scheduled_amount_paise` integer NOT NULL,
	`recovered_amount_paise` integer NOT NULL DEFAULT 0,
	`recovery_date` text,
	`payroll_run_id` text REFERENCES `payroll_runs`(`id`) ON DELETE SET NULL,
	`status` text NOT NULL DEFAULT 'SCHEDULED',
	`created_at` text NOT NULL DEFAULT (CURRENT_TIMESTAMP),
	`updated_at` text NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_recovery_sched_advance` ON `advance_recovery_schedules` (`advance_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_recovery_sched_period` ON `advance_recovery_schedules` (`payroll_period_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_recovery_sched_status` ON `advance_recovery_schedules` (`status`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `payroll_deductions` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL REFERENCES `employees`(`id`) ON DELETE RESTRICT,
	`deduction_category` text NOT NULL,
	`title` text NOT NULL,
	`amount_paise` integer NOT NULL,
	`effective_period_id` text REFERENCES `payroll_periods`(`id`) ON DELETE SET NULL,
	`effective_month` integer,
	`effective_year` integer,
	`status` text NOT NULL DEFAULT 'APPROVED',
	`approved_by_user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL,
	`notes` text,
	`created_at` text NOT NULL DEFAULT (CURRENT_TIMESTAMP),
	`updated_at` text NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_payroll_deductions_emp` ON `payroll_deductions` (`employee_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_payroll_deductions_period` ON `payroll_deductions` (`effective_period_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_payroll_deductions_category` ON `payroll_deductions` (`deduction_category`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `salary_ledger_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`payroll_run_id` text NOT NULL REFERENCES `payroll_runs`(`id`) ON DELETE RESTRICT,
	`payroll_period_id` text NOT NULL REFERENCES `payroll_periods`(`id`) ON DELETE RESTRICT,
	`employee_id` text NOT NULL REFERENCES `employees`(`id`) ON DELETE RESTRICT,
	`client_company_id` text REFERENCES `client_companies`(`id`) ON DELETE SET NULL,
	`entry_type` text NOT NULL,
	`component_type` text NOT NULL,
	`component_name` text NOT NULL,
	`amount_paise` integer NOT NULL,
	`effective_date` text NOT NULL,
	`reference_id` text,
	`notes` text,
	`created_at` text NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_ledger_run_emp` ON `salary_ledger_entries` (`payroll_run_id`, `employee_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_ledger_period` ON `salary_ledger_entries` (`payroll_period_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_ledger_type` ON `salary_ledger_entries` (`entry_type`, `component_type`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_ledger_client` ON `salary_ledger_entries` (`client_company_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `bank_transfer_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`payroll_run_id` text NOT NULL REFERENCES `payroll_runs`(`id`) ON DELETE RESTRICT,
	`batch_number` text NOT NULL UNIQUE,
	`bank_code` text NOT NULL DEFAULT 'HDFC',
	`payment_mode` text NOT NULL DEFAULT 'NEFT',
	`total_records` integer NOT NULL,
	`total_amount_paise` integer NOT NULL,
	`file_format` text NOT NULL DEFAULT 'CSV',
	`file_content` text,
	`status` text NOT NULL DEFAULT 'GENERATED',
	`generated_by_user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL,
	`exported_at` text,
	`created_at` text NOT NULL DEFAULT (CURRENT_TIMESTAMP),
	`updated_at` text NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_bank_batches_run` ON `bank_transfer_batches` (`payroll_run_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_bank_batches_status` ON `bank_transfer_batches` (`status`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `labour_licences` (
	`id` text PRIMARY KEY NOT NULL,
	`licence_number` text NOT NULL UNIQUE,
	`licence_type` text NOT NULL,
	`issuing_authority` text NOT NULL,
	`client_company_id` text REFERENCES `client_companies`(`id`) ON DELETE SET NULL,
	`site_id` text REFERENCES `sites`(`id`) ON DELETE SET NULL,
	`max_workers_permitted` integer NOT NULL,
	`valid_from` text NOT NULL,
	`valid_to` text NOT NULL,
	`renewal_due_date` text NOT NULL,
	`status` text NOT NULL DEFAULT 'ACTIVE',
	`document_id` text REFERENCES `documents`(`id`) ON DELETE SET NULL,
	`notes` text,
	`created_at` text NOT NULL DEFAULT (CURRENT_TIMESTAMP),
	`updated_at` text NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_labour_licences_client` ON `labour_licences` (`client_company_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_labour_licences_status` ON `labour_licences` (`status`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_labour_licences_renewal` ON `labour_licences` (`renewal_due_date`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `compliance_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`compliance_type` text NOT NULL,
	`title` text NOT NULL,
	`period_month` integer NOT NULL,
	`period_year` integer NOT NULL,
	`client_company_id` text REFERENCES `client_companies`(`id`) ON DELETE SET NULL,
	`jurisdiction_state` text NOT NULL DEFAULT 'GUJARAT',
	`due_date` text NOT NULL,
	`status` text NOT NULL DEFAULT 'PENDING',
	`total_amount_paise` integer DEFAULT 0,
	`employee_count` integer DEFAULT 0,
	`payroll_period_id` text REFERENCES `payroll_periods`(`id`) ON DELETE SET NULL,
	`payroll_run_id` text REFERENCES `payroll_runs`(`id`) ON DELETE SET NULL,
	`generated_file_data` text,
	`challan_reference` text,
	`filed_date` text,
	`assigned_user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL,
	`created_at` text NOT NULL DEFAULT (CURRENT_TIMESTAMP),
	`updated_at` text NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_compliance_tasks_type` ON `compliance_tasks` (`compliance_type`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_compliance_tasks_period` ON `compliance_tasks` (`period_year`, `period_month`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_compliance_tasks_status` ON `compliance_tasks` (`status`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_compliance_tasks_due_date` ON `compliance_tasks` (`due_date`);
