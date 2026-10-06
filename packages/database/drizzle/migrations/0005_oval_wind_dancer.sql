CREATE TABLE `otp_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`phone` text NOT NULL,
	`otp_hash` text NOT NULL,
	`salt` text NOT NULL,
	`expires_at` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`max_attempts` integer DEFAULT 3 NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`request_id` text,
	`consumed_at` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_otp_requests_phone` ON `otp_requests` (`phone`);--> statement-breakpoint
CREATE INDEX `idx_otp_requests_user_id` ON `otp_requests` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_otp_requests_expires_at` ON `otp_requests` (`expires_at`);--> statement-breakpoint
CREATE INDEX `idx_otp_requests_status` ON `otp_requests` (`status`);--> statement-breakpoint
CREATE INDEX `idx_otp_requests_created_at` ON `otp_requests` (`created_at`);