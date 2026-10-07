ALTER TABLE `client_companies` ADD `contract_start_date` text;--> statement-breakpoint
ALTER TABLE `client_companies` ADD `contract_end_date` text;--> statement-breakpoint
ALTER TABLE `client_companies` ADD `contract_reference` text;--> statement-breakpoint
ALTER TABLE `client_companies` ADD `contract_status` text DEFAULT 'ACTIVE' NOT NULL;--> statement-breakpoint
ALTER TABLE `client_companies` ADD `contract_terms` text;--> statement-breakpoint
ALTER TABLE `client_companies` ADD `billing_rate_paise` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `client_companies` ADD `billing_unit` text DEFAULT 'MONTHLY' NOT NULL;--> statement-breakpoint
ALTER TABLE `client_companies` ADD `payment_terms_days` integer DEFAULT 30 NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_client_companies_contract_status` ON `client_companies` (`contract_status`);