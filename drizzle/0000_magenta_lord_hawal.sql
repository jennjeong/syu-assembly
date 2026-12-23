CREATE TABLE `signatures` (
	`account` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`opinion` text NOT NULL,
	`signed` integer NOT NULL,
	`consentVersion` text NOT NULL
);
