CREATE TABLE IF NOT EXISTS `statutory_calculations` (
	`id` text PRIMARY KEY NOT NULL,
	`payroll_period_id` text NOT NULL REFERENCES `payroll_periods`(`id`) ON DELETE RESTRICT,
	`employee_id` text NOT NULL REFERENCES `employees`(`id`) ON DELETE RESTRICT,
	`payroll_config_id` text NOT NULL REFERENCES `payroll_configurations`(`id`) ON DELETE RESTRICT,
	`salary_structure_id` text NOT NULL REFERENCES `salary_structures`(`id`) ON DELETE RESTRICT,
	`client_company_id` text REFERENCES `client_companies`(`id`) ON DELETE SET NULL,
	`period_month` integer NOT NULL,
	`period_year` integer NOT NULL,
	`total_calendar_days` integer NOT NULL,
	`total_payable_days` real NOT NULL,
	`basic_earned_paise` integer NOT NULL,
	`hra_earned_paise` integer NOT NULL DEFAULT 0,
	`conveyance_earned_paise` integer NOT NULL DEFAULT 0,
	`special_allowance_earned_paise` integer NOT NULL DEFAULT 0,
	`ot_pay_paise` integer NOT NULL DEFAULT 0,
	`gross_earnings_paise` integer NOT NULL,
	`pf_eligible` integer NOT NULL DEFAULT 1,
	`pf_ineligibility_reason` text,
	`pf_wages_paise` integer NOT NULL DEFAULT 0,
	`pf_capped_at_ceiling` integer NOT NULL DEFAULT 0,
	`pf_employee_percent` real NOT NULL DEFAULT 12.0,
	`pf_employee_paise` integer NOT NULL DEFAULT 0,
	`pf_employer_percent` real NOT NULL DEFAULT 12.0,
	`pf_employer_paise` integer NOT NULL DEFAULT 0,
	`pf_employer_eps_paise` integer NOT NULL DEFAULT 0,
	`pf_employer_epf_paise` integer NOT NULL DEFAULT 0,
	`pf_employer_edli_paise` integer NOT NULL DEFAULT 0,
	`pf_admin_charges_paise` integer NOT NULL DEFAULT 0,
	`esic_eligible` integer NOT NULL DEFAULT 1,
	`esic_ineligibility_reason` text,
	`esic_wages_paise` integer NOT NULL DEFAULT 0,
	`esic_employee_percent` real NOT NULL DEFAULT 0.75,
	`esic_employee_paise` integer NOT NULL DEFAULT 0,
	`esic_employer_percent` real NOT NULL DEFAULT 3.25,
	`esic_employer_paise` integer NOT NULL DEFAULT 0,
	`total_employee_deductions_paise` integer NOT NULL DEFAULT 0,
	`total_employer_contributions_paise` integer NOT NULL DEFAULT 0,
	`net_salary_paise` integer NOT NULL,
	`status` text NOT NULL DEFAULT 'CALCULATED',
	`calculation_details_json` text,
	`calculated_by_user_id` text REFERENCES `users`(`id`) ON DELETE SET NULL,
	`created_at` text NOT NULL DEFAULT (CURRENT_TIMESTAMP),
	`updated_at` text NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `idx_statutory_calc_period_emp` ON `statutory_calculations` (`payroll_period_id`, `employee_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_statutory_calc_period` ON `statutory_calculations` (`period_year`, `period_month`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_statutory_calc_client` ON `statutory_calculations` (`client_company_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_statutory_calc_emp` ON `statutory_calculations` (`employee_id`);
--> statement-breakpoint
ALTER TABLE `payroll_configurations` ADD COLUMN `pf_restrict_to_ceiling` integer DEFAULT 1;
--> statement-breakpoint
ALTER TABLE `payroll_configurations` ADD COLUMN `pf_eps_percent` real DEFAULT 8.33;
--> statement-breakpoint
ALTER TABLE `payroll_configurations` ADD COLUMN `pf_edli_percent` real DEFAULT 0.50;
--> statement-breakpoint
ALTER TABLE `payroll_configurations` ADD COLUMN `pf_admin_percent` real DEFAULT 0.50;
--> statement-breakpoint
ALTER TABLE `payroll_configurations` ADD COLUMN `esic_rounding_rule` text DEFAULT 'ROUND_UP_RUPEE';
--> statement-breakpoint
ALTER TABLE `payroll_configurations` ADD COLUMN `esic_daily_wage_exemption_paise` integer DEFAULT 17600;
--> statement-breakpoint
ALTER TABLE `payroll_configurations` ADD COLUMN `is_legally_approved` integer DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `payroll_configurations` ADD COLUMN `legal_reference_notes` text;
