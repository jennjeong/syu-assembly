-- ballot_voters는 행 번호로 투표 순서가 드러나지 않도록 WITHOUT ROWID로 만든다.
CREATE TABLE `ballot_counts` (
	`choice` text PRIMARY KEY NOT NULL,
	`votes` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ballot_voters` (
	`account` text PRIMARY KEY NOT NULL,
	`token` text NOT NULL,
	`consentVersion` text NOT NULL
) WITHOUT ROWID;
--> statement-breakpoint
ALTER TABLE `settings` ADD `voteOpens` integer;--> statement-breakpoint
ALTER TABLE `settings` ADD `voteCloses` integer;--> statement-breakpoint
ALTER TABLE `settings` ADD `voteShown` integer;