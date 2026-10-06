ALTER TABLE `audit_logs` ADD `request_id` text;--> statement-breakpoint
ALTER TABLE `audit_logs` ADD `status` text DEFAULT 'SUCCESS' NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_audit_request_id` ON `audit_logs` (`request_id`);