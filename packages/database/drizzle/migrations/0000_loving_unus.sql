CREATE TABLE `roles` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `roles_name_unique` ON `roles` (`name`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`role_id` text NOT NULL,
	`client_company_id` text,
	`institute_id` text,
	`employee_id` text,
	`email` text,
	`phone` text,
	`password_hash` text,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`last_login_at` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`client_company_id`) REFERENCES `client_companies`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_users_role_id` ON `users` (`role_id`);--> statement-breakpoint
CREATE INDEX `idx_users_client_company_id` ON `users` (`client_company_id`);--> statement-breakpoint
CREATE INDEX `idx_users_institute_id` ON `users` (`institute_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_users_employee_id_unique` ON `users` (`employee_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_users_phone_unique` ON `users` (`phone`);--> statement-breakpoint
CREATE INDEX `idx_users_status` ON `users` (`status`);--> statement-breakpoint
CREATE TABLE `client_companies` (
	`id` text PRIMARY KEY NOT NULL,
	`company_name` text NOT NULL,
	`trade_name` text,
	`pan` text,
	`gstin` text,
	`primary_contact_name` text,
	`primary_contact_email` text,
	`primary_contact_phone` text,
	`billing_address` text,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_client_companies_status` ON `client_companies` (`status`);--> statement-breakpoint
CREATE INDEX `idx_client_companies_pan` ON `client_companies` (`pan`);--> statement-breakpoint
CREATE TABLE `employees` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_code` text NOT NULL,
	`client_company_id` text,
	`candidate_id` text,
	`full_name` text NOT NULL,
	`phone` text NOT NULL,
	`email` text,
	`date_of_birth` text,
	`gender` text,
	`address` text,
	`qualification` text,
	`trade` text NOT NULL,
	`experience_years` integer DEFAULT 0 NOT NULL,
	`aadhaar_reference` text,
	`pan_reference` text,
	`bank_account_number` text,
	`bank_ifsc_code` text,
	`bank_name` text,
	`uan_reference` text,
	`esic_reference` text,
	`employment_status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`client_company_id`) REFERENCES `client_companies`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_employees_code_unique` ON `employees` (`employee_code`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_employees_candidate_id_unique` ON `employees` (`candidate_id`);--> statement-breakpoint
CREATE INDEX `idx_employees_client_company_id` ON `employees` (`client_company_id`);--> statement-breakpoint
CREATE INDEX `idx_employees_status` ON `employees` (`employment_status`);--> statement-breakpoint
CREATE INDEX `idx_employees_trade` ON `employees` (`trade`);--> statement-breakpoint
CREATE INDEX `idx_employees_phone` ON `employees` (`phone`);--> statement-breakpoint
CREATE TABLE `candidates` (
	`id` text PRIMARY KEY NOT NULL,
	`full_name` text NOT NULL,
	`phone` text NOT NULL,
	`email` text,
	`qualification` text,
	`trade` text NOT NULL,
	`experience_years` integer DEFAULT 0 NOT NULL,
	`aadhaar_reference` text,
	`pan_reference` text,
	`status` text DEFAULT 'SOURCED' NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_candidates_status` ON `candidates` (`status`);--> statement-breakpoint
CREATE INDEX `idx_candidates_trade` ON `candidates` (`trade`);--> statement-breakpoint
CREATE INDEX `idx_candidates_phone` ON `candidates` (`phone`);--> statement-breakpoint
CREATE TABLE `documents` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_type` text NOT NULL,
	`owner_id` text NOT NULL,
	`document_type` text NOT NULL,
	`r2_object_key` text NOT NULL,
	`original_filename` text NOT NULL,
	`mime_type` text NOT NULL,
	`file_size_bytes` integer NOT NULL,
	`checksum_sha256` text,
	`upload_status` text DEFAULT 'PENDING_UPLOAD' NOT NULL,
	`created_by_user_id` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_documents_r2_key_unique` ON `documents` (`r2_object_key`);--> statement-breakpoint
CREATE INDEX `idx_documents_owner` ON `documents` (`owner_type`,`owner_id`);--> statement-breakpoint
CREATE INDEX `idx_documents_type` ON `documents` (`document_type`);--> statement-breakpoint
CREATE INDEX `idx_documents_status` ON `documents` (`upload_status`);