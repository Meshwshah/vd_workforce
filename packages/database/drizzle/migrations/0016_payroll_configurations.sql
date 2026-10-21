CREATE TABLE IF NOT EXISTS `payroll_configurations` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text DEFAULT 'Standard Operational Policy' NOT NULL,
	`pay_cycle_start_day` integer DEFAULT 1 NOT NULL,
	`pay_cycle_end_day` integer DEFAULT 31 NOT NULL,
	`payable_days_mode` text DEFAULT 'CALENDAR_DAYS' NOT NULL,
	`work_hours_per_day` real DEFAULT 8.0 NOT NULL,
	`ot_multiplier` real DEFAULT 2.0 NOT NULL,
	`pf_employee_percent` real DEFAULT 12.0 NOT NULL,
	`pf_employer_percent` real DEFAULT 12.0 NOT NULL,
	`pf_wage_ceiling_paise` integer DEFAULT 1500000 NOT NULL,
	`esic_employee_percent` real DEFAULT 0.75 NOT NULL,
	`esic_employer_percent` real DEFAULT 3.25 NOT NULL,
	`esic_wage_ceiling_paise` integer DEFAULT 2100000 NOT NULL,
	`pt_slabs_json` text DEFAULT '[]',
	`lwf_settings_json` text DEFAULT '{}',
	`is_default` integer DEFAULT 1,
	`updated_by_user_id` text REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_payroll_config_default` ON `payroll_configurations` (`is_default`);
