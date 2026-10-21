ALTER TABLE `leave_requests` ADD COLUMN `is_paid` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `attendance_records` ADD COLUMN `is_paid` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `attendance_records` ADD COLUMN `leave_request_id` text REFERENCES `leave_requests`(`id`) ON UPDATE no action ON DELETE set null;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `employee_leave_balances` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict,
	`year` integer NOT NULL,
	`leave_type` text NOT NULL,
	`allocated_days` real DEFAULT 0 NOT NULL,
	`used_days` real DEFAULT 0 NOT NULL,
	`pending_days` real DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `idx_leave_balances_emp_year_type` ON `employee_leave_balances` (`employee_id`,`year`,`leave_type`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_leave_balances_employee_id` ON `employee_leave_balances` (`employee_id`);
