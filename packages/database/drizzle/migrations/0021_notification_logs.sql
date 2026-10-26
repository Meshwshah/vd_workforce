CREATE TABLE `notification_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`recipient` text NOT NULL,
	`channel` text NOT NULL,
	`template_id` text NOT NULL,
	`template_payload_json` text,
	`rendered_message` text NOT NULL,
	`status` text DEFAULT 'DELIVERED' NOT NULL,
	`provider` text DEFAULT 'MOCK' NOT NULL,
	`provider_message_id` text,
	`error_message` text,
	`sent_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_notification_logs_recipient` ON `notification_logs` (`recipient`);
--> statement-breakpoint
CREATE INDEX `idx_notification_logs_channel` ON `notification_logs` (`channel`);
--> statement-breakpoint
CREATE INDEX `idx_notification_logs_status` ON `notification_logs` (`status`);
--> statement-breakpoint
CREATE INDEX `idx_notification_logs_template` ON `notification_logs` (`template_id`);
--> statement-breakpoint
CREATE INDEX `idx_notification_logs_sent_at` ON `notification_logs` (`sent_at`);
