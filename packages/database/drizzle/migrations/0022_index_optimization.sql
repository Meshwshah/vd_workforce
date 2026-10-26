CREATE INDEX IF NOT EXISTS `idx_attendance_client_date` ON `attendance_records` (`client_company_id`, `attendance_date`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_attendance_site_date` ON `attendance_records` (`site_id`, `attendance_date`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_deployments_client_status` ON `deployments` (`client_company_id`, `status`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_deployments_employee_status` ON `deployments` (`employee_id`, `status`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_payslips_run_employee` ON `payslips` (`payroll_run_id`, `employee_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_campus_registrations_drive_status` ON `campus_registrations` (`campus_drive_id`, `interview_status`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_notification_logs_channel_status_date` ON `notification_logs` (`channel`, `status`, `sent_at`);
