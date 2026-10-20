ALTER TABLE `candidates` ADD `aadhaar_hash` text;--> statement-breakpoint
ALTER TABLE `candidates` ADD `sourcing_channel` text DEFAULT 'WALK_IN' NOT NULL;--> statement-breakpoint
ALTER TABLE `candidates` ADD `referred_by` text;--> statement-breakpoint
ALTER TABLE `candidates` ADD `drive_name` text;--> statement-breakpoint
ALTER TABLE `candidates` ADD `drive_location` text;--> statement-breakpoint
ALTER TABLE `candidates` ADD `institute_id` text REFERENCES institutes(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `candidates` ADD `notes` text;--> statement-breakpoint
DROP INDEX IF EXISTS `idx_candidates_phone`;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_candidates_phone` ON `candidates` (`phone`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_candidates_aadhaar_hash` ON `candidates` (`aadhaar_hash`);--> statement-breakpoint
CREATE INDEX `idx_candidates_sourcing_channel` ON `candidates` (`sourcing_channel`);--> statement-breakpoint
CREATE INDEX `idx_candidates_institute_id` ON `candidates` (`institute_id`);
