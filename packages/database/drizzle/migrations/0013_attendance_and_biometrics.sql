ALTER TABLE `client_companies` ADD COLUMN `punch_policy` text DEFAULT 'GPS' NOT NULL;--> statement-breakpoint
ALTER TABLE `attendance_records` ADD COLUMN `client_company_id` text REFERENCES `client_companies`(`id`) ON UPDATE no action ON DELETE restrict;--> statement-breakpoint
ALTER TABLE `attendance_records` ADD COLUMN `shift_id` text REFERENCES `shifts`(`id`) ON UPDATE no action ON DELETE restrict;--> statement-breakpoint
CREATE INDEX `idx_attendance_records_client` ON `attendance_records` (`client_company_id`);--> statement-breakpoint
CREATE INDEX `idx_attendance_records_shift` ON `attendance_records` (`shift_id`);--> statement-breakpoint
ALTER TABLE `attendance_punches` ADD COLUMN `client_company_id` text REFERENCES `client_companies`(`id`) ON UPDATE no action ON DELETE restrict;--> statement-breakpoint
ALTER TABLE `attendance_punches` ADD COLUMN `deployment_id` text REFERENCES `deployments`(`id`) ON UPDATE no action ON DELETE restrict;--> statement-breakpoint
ALTER TABLE `attendance_punches` ADD COLUMN `idempotency_key` text;--> statement-breakpoint
ALTER TABLE `attendance_punches` ADD COLUMN `verified` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `attendance_punches` ADD COLUMN `verification_details` text;--> statement-breakpoint
CREATE INDEX `idx_punches_idempotency` ON `attendance_punches` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `idx_punches_client` ON `attendance_punches` (`client_company_id`);--> statement-breakpoint
CREATE TABLE `biometric_devices` (
	`id` text PRIMARY KEY NOT NULL,
	`client_company_id` text NOT NULL,
	`site_id` text NOT NULL,
	`device_name` text NOT NULL,
	`device_serial` text NOT NULL,
	`device_model` text NOT NULL,
	`api_key_hash` text NOT NULL,
	`ip_address` text,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`last_heartbeat_at` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`client_company_id`) REFERENCES `client_companies`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE restrict
);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_biometric_device_serial` ON `biometric_devices` (`device_serial`);--> statement-breakpoint
CREATE INDEX `idx_biometric_device_client` ON `biometric_devices` (`client_company_id`);--> statement-breakpoint
CREATE INDEX `idx_biometric_device_site` ON `biometric_devices` (`site_id`);--> statement-breakpoint
CREATE INDEX `idx_biometric_device_status` ON `biometric_devices` (`status`);--> statement-breakpoint
CREATE TABLE `biometric_device_workers` (
	`id` text PRIMARY KEY NOT NULL,
	`device_id` text NOT NULL,
	`employee_id` text NOT NULL,
	`biometric_user_id` text NOT NULL,
	`enrolled_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`device_id`) REFERENCES `biometric_devices`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_dev_worker_unique` ON `biometric_device_workers` (`device_id`, `employee_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_dev_biometric_uid` ON `biometric_device_workers` (`device_id`, `biometric_user_id`);--> statement-breakpoint
CREATE INDEX `idx_dev_worker_emp` ON `biometric_device_workers` (`employee_id`);--> statement-breakpoint
CREATE TABLE `biometric_sync_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`device_id` text NOT NULL,
	`event_id` text NOT NULL,
	`sync_status` text DEFAULT 'SUCCESS' NOT NULL,
	`retry_count` integer DEFAULT 0 NOT NULL,
	`error_message` text,
	`payload_hash` text NOT NULL,
	`synced_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`device_id`) REFERENCES `biometric_devices`(`id`) ON UPDATE no action ON DELETE restrict
);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_sync_log_dev_event` ON `biometric_sync_logs` (`device_id`, `event_id`);--> statement-breakpoint
CREATE INDEX `idx_sync_log_status` ON `biometric_sync_logs` (`sync_status`);--> statement-breakpoint
CREATE TABLE `site_qr_nonces` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`nonce` text NOT NULL,
	`expires_at` text NOT NULL,
	`is_used` integer DEFAULT 0 NOT NULL,
	`used_by_employee_id` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`used_by_employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE set null
);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_site_qr_nonce` ON `site_qr_nonces` (`nonce`);--> statement-breakpoint
CREATE INDEX `idx_site_qr_site_exp` ON `site_qr_nonces` (`site_id`, `expires_at`);--> statement-breakpoint
CREATE TABLE `attendance_corrections_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`attendance_record_id` text NOT NULL,
	`employee_id` text NOT NULL,
	`client_company_id` text,
	`previous_status` text NOT NULL,
	`new_status` text NOT NULL,
	`previous_work_minutes` integer NOT NULL,
	`new_work_minutes` integer NOT NULL,
	`reason` text NOT NULL,
	`corrected_by_user_id` text NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`attendance_record_id`) REFERENCES `attendance_records`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`client_company_id`) REFERENCES `client_companies`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`corrected_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);--> statement-breakpoint
CREATE INDEX `idx_corr_audit_record` ON `attendance_corrections_audit` (`attendance_record_id`);--> statement-breakpoint
CREATE INDEX `idx_corr_audit_emp` ON `attendance_corrections_audit` (`employee_id`);--> statement-breakpoint
CREATE INDEX `idx_corr_audit_created` ON `attendance_corrections_audit` (`created_at`);
