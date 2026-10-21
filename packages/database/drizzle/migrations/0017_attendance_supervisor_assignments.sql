CREATE TABLE IF NOT EXISTS `attendance_supervisor_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`supervisor_user_id` text NOT NULL REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	`client_company_id` text NOT NULL REFERENCES `client_companies`(`id`) ON UPDATE no action ON DELETE restrict,
	`site_id` text NOT NULL REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE restrict,
	`shift_id` text REFERENCES `shifts`(`id`) ON UPDATE no action ON DELETE set null,
	`start_date` text NOT NULL,
	`end_date` text,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`notes` text,
	`assigned_by_user_id` text NOT NULL REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	`revoked_at` text,
	`revocation_reason` text,
	`revoked_by_user_id` text REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_sup_assign_user` ON `attendance_supervisor_assignments` (`supervisor_user_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_sup_assign_site` ON `attendance_supervisor_assignments` (`site_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_sup_assign_client` ON `attendance_supervisor_assignments` (`client_company_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_sup_assign_status` ON `attendance_supervisor_assignments` (`status`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_sup_assign_dates` ON `attendance_supervisor_assignments` (`start_date`, `end_date`);--> statement-breakpoint
ALTER TABLE `attendance_records` ADD COLUMN `entry_source` text DEFAULT 'SELF' NOT NULL;--> statement-breakpoint
ALTER TABLE `attendance_records` ADD COLUMN `recorded_by_user_id` text REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null;--> statement-breakpoint
ALTER TABLE `attendance_records` ADD COLUMN `total_break_minutes` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `attendance_records` ADD COLUMN `break_intervals` text;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_attendance_records_entry_source` ON `attendance_records` (`entry_source`);
