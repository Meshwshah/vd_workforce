ALTER TABLE `overtime_requests` ADD `client_company_id` text REFERENCES `client_companies`(`id`) ON UPDATE no action ON DELETE restrict;--> statement-breakpoint
ALTER TABLE `overtime_requests` ADD `site_id` text REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE restrict;--> statement-breakpoint
ALTER TABLE `overtime_requests` ADD `shift_id` text REFERENCES `shifts`(`id`) ON UPDATE no action ON DELETE restrict;--> statement-breakpoint
ALTER TABLE `overtime_requests` ADD `ot_minutes` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `overtime_requests` ADD `hourly_rate_paise` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `overtime_requests` ADD `rate_multiplier` real DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE `overtime_requests` ADD `estimated_pay_paise` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `overtime_requests` ADD `approval_channel` text;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_ot_client_id` ON `overtime_requests` (`client_company_id`);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `idx_ot_attendance_record` ON `overtime_requests` (`attendance_record_id`);
