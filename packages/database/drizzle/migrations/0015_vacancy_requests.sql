CREATE TABLE IF NOT EXISTS `vacancy_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`client_company_id` text NOT NULL REFERENCES `client_companies`(`id`) ON UPDATE no action ON DELETE restrict,
	`site_id` text NOT NULL REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE restrict,
	`trade` text NOT NULL,
	`required_count` integer NOT NULL,
	`fulfilled_count` integer DEFAULT 0 NOT NULL,
	`experience_years` real DEFAULT 0,
	`requested_start_date` text NOT NULL,
	`urgency` text DEFAULT 'STANDARD' NOT NULL,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`notes` text,
	`created_by_user_id` text NOT NULL REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_vacancy_client` ON `vacancy_requests` (`client_company_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_vacancy_site` ON `vacancy_requests` (`site_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_vacancy_status` ON `vacancy_requests` (`status`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_vacancy_trade` ON `vacancy_requests` (`trade`);
