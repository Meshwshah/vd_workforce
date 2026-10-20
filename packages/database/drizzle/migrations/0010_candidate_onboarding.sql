CREATE TABLE `candidate_onboarding` (
	`id` text PRIMARY KEY NOT NULL,
	`candidate_id` text NOT NULL,
	`status` text DEFAULT 'INITIATED' NOT NULL,
	`initiated_by_user_id` text,
	`reviewed_by_user_id` text,
	`review_notes` text,
	`joining_date` text NOT NULL,
	`reporting_location` text NOT NULL,
	`emergency_contact_name` text,
	`emergency_contact_phone` text,
	`emergency_contact_relation` text,
	`bank_account_number` text,
	`bank_ifsc_code` text,
	`bank_name` text,
	`uan_number` text,
	`esic_number` text,
	`identity_verified` integer DEFAULT 0 NOT NULL,
	`address_proof_verified` integer DEFAULT 0 NOT NULL,
	`bank_details_verified` integer DEFAULT 0 NOT NULL,
	`statutory_forms_signed` integer DEFAULT 0 NOT NULL,
	`medical_fitness_verified` integer DEFAULT 0 NOT NULL,
	`joining_kit_issued` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`initiated_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`reviewed_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_onboarding_candidate_unique` ON `candidate_onboarding` (`candidate_id`);
--> statement-breakpoint
CREATE INDEX `idx_onboarding_status` ON `candidate_onboarding` (`status`);
--> statement-breakpoint
CREATE INDEX `idx_onboarding_joining_date` ON `candidate_onboarding` (`joining_date`);
