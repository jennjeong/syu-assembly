ALTER TABLE `settings` ADD `latest` integer;--> statement-breakpoint
ALTER TABLE `settings` ADD `goal` integer DEFAULT 270 NOT NULL;--> statement-breakpoint
ALTER TABLE `signatures` ADD `studentNo` text DEFAULT '' NOT NULL;