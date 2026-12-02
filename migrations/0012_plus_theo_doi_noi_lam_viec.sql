CREATE TABLE `profile_follows` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`profile_id` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`profile_id`) REFERENCES `ex_profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `profile_follows_user_profile_unique` ON `profile_follows` (`user_id`,`profile_id`);--> statement-breakpoint
CREATE INDEX `profile_follows_profile_idx` ON `profile_follows` (`profile_id`);--> statement-breakpoint
ALTER TABLE `ex_profiles` ADD `workplace` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `ex_profiles` ADD `workplace_key` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `reviews` ADD `followers_notified` integer DEFAULT 0 NOT NULL;