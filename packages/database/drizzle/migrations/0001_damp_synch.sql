PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_employees` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_code` text NOT NULL,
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
	FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_employees`("id", "employee_code", "candidate_id", "full_name", "phone", "email", "date_of_birth", "gender", "address", "qualification", "trade", "experience_years", "aadhaar_reference", "pan_reference", "bank_account_number", "bank_ifsc_code", "bank_name", "uan_reference", "esic_reference", "employment_status", "created_at", "updated_at") SELECT "id", "employee_code", "candidate_id", "full_name", "phone", "email", "date_of_birth", "gender", "address", "qualification", "trade", "experience_years", "aadhaar_reference", "pan_reference", "bank_account_number", "bank_ifsc_code", "bank_name", "uan_reference", "esic_reference", "employment_status", "created_at", "updated_at" FROM `employees`;--> statement-breakpoint
DROP TABLE `employees`;--> statement-breakpoint
ALTER TABLE `__new_employees` RENAME TO `employees`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_employees_code_unique` ON `employees` (`employee_code`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_employees_candidate_id_unique` ON `employees` (`candidate_id`);--> statement-breakpoint
CREATE INDEX `idx_employees_status` ON `employees` (`employment_status`);--> statement-breakpoint
CREATE INDEX `idx_employees_trade` ON `employees` (`trade`);--> statement-breakpoint
CREATE INDEX `idx_employees_phone` ON `employees` (`phone`);