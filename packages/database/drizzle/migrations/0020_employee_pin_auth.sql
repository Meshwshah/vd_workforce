CREATE TABLE `employee_pin_credentials` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`employee_id` text NOT NULL,
	`pin_hash` text NOT NULL,
	`pin_salt` text NOT NULL,
	`failed_attempts` integer DEFAULT 0 NOT NULL,
	`locked_until` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_pin_cred_user_id` ON `employee_pin_credentials` (`user_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_pin_cred_employee_id` ON `employee_pin_credentials` (`employee_id`);
--> statement-breakpoint
CREATE INDEX `idx_pin_cred_locked_until` ON `employee_pin_credentials` (`locked_until`);
