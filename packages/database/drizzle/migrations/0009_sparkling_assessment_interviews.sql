CREATE TABLE `candidate_assessments` (
	`id` text PRIMARY KEY NOT NULL,
	`candidate_id` text NOT NULL,
	`assessor_user_id` text,
	`trade` text NOT NULL,
	`assessment_date` text NOT NULL,
	`technical_knowledge_score` integer NOT NULL,
	`practical_skill_score` integer NOT NULL,
	`safety_awareness_score` integer NOT NULL,
	`reliability_attitude_score` integer NOT NULL,
	`total_score` integer NOT NULL,
	`outcome` text NOT NULL,
	`notes` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`assessor_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_assessments_candidate_id` ON `candidate_assessments` (`candidate_id`);
--> statement-breakpoint
CREATE INDEX `idx_assessments_trade` ON `candidate_assessments` (`trade`);
--> statement-breakpoint
CREATE INDEX `idx_assessments_outcome` ON `candidate_assessments` (`outcome`);
--> statement-breakpoint
CREATE INDEX `idx_assessments_date` ON `candidate_assessments` (`assessment_date`);
--> statement-breakpoint
CREATE TABLE `candidate_interviews` (
	`id` text PRIMARY KEY NOT NULL,
	`candidate_id` text NOT NULL,
	`assessment_id` text,
	`interviewer_user_id` text,
	`interview_type` text DEFAULT 'TECHNICAL' NOT NULL,
	`scheduled_at` text NOT NULL,
	`status` text DEFAULT 'SCHEDULED' NOT NULL,
	`outcome` text DEFAULT 'PENDING' NOT NULL,
	`feedback` text,
	`rating` integer,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`assessment_id`) REFERENCES `candidate_assessments`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`interviewer_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_interviews_candidate_id` ON `candidate_interviews` (`candidate_id`);
--> statement-breakpoint
CREATE INDEX `idx_interviews_interviewer` ON `candidate_interviews` (`interviewer_user_id`);
--> statement-breakpoint
CREATE INDEX `idx_interviews_status` ON `candidate_interviews` (`status`);
--> statement-breakpoint
CREATE INDEX `idx_interviews_scheduled_at` ON `candidate_interviews` (`scheduled_at`);
