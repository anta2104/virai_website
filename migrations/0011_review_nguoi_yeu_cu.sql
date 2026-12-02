CREATE TABLE `email_otps` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`code_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`used_at` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `email_otps_user_idx` ON `email_otps` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `ex_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`display_name` text NOT NULL,
	`name_key` text NOT NULL,
	`birth_year` integer NOT NULL,
	`hometown` text NOT NULL,
	`hometown_key` text NOT NULL,
	`school` text DEFAULT '' NOT NULL,
	`school_key` text DEFAULT '' NOT NULL,
	`gender` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`hidden_reason` text,
	`score` integer,
	`review_count` integer DEFAULT 0 NOT NULL,
	`created_by` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ex_profiles_slug_unique` ON `ex_profiles` (`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `ex_profiles_identity_unique` ON `ex_profiles` (`name_key`,`birth_year`,`hometown_key`,`school_key`);--> statement-breakpoint
CREATE INDEX `ex_profiles_name_idx` ON `ex_profiles` (`name_key`);--> statement-breakpoint
CREATE INDEX `ex_profiles_status_idx` ON `ex_profiles` (`status`,`updated_at`);--> statement-breakpoint
CREATE TABLE `plus_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`payment_code` text NOT NULL,
	`amount` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`note` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`paid_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plus_orders_code_unique` ON `plus_orders` (`payment_code`);--> statement-breakpoint
CREATE INDEX `plus_orders_user_idx` ON `plus_orders` (`user_id`,`status`);--> statement-breakpoint
CREATE TABLE `reports` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`review_id` text,
	`reason` text NOT NULL,
	`detail` text DEFAULT '' NOT NULL,
	`contact_email` text,
	`user_id` text,
	`status` text DEFAULT 'open' NOT NULL,
	`resolution` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`resolved_at` integer,
	FOREIGN KEY (`profile_id`) REFERENCES `ex_profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`review_id`) REFERENCES `reviews`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `reports_status_idx` ON `reports` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `reports_review_idx` ON `reports` (`review_id`);--> statement-breakpoint
CREATE TABLE `reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`user_id` text NOT NULL,
	`anonymous` integer DEFAULT 1 NOT NULL,
	`relationship` text NOT NULL,
	`duration` text NOT NULL,
	`ended_year` integer,
	`rating_respect` integer NOT NULL,
	`rating_honesty` integer NOT NULL,
	`rating_loyalty` integer NOT NULL,
	`rating_communication` integer NOT NULL,
	`rating_breakup` integer NOT NULL,
	`photo` text,
	`pros` text DEFAULT '' NOT NULL,
	`content` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`tone` text DEFAULT 'can-bang' NOT NULL,
	`flags` text DEFAULT '[]' NOT NULL,
	`ai_checked` integer DEFAULT 0 NOT NULL,
	`admin_note` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `ex_profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reviews_profile_user_unique` ON `reviews` (`profile_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `reviews_profile_status_idx` ON `reviews` (`profile_id`,`status`);--> statement-breakpoint
CREATE INDEX `reviews_status_idx` ON `reviews` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `reviews_user_idx` ON `reviews` (`user_id`);--> statement-breakpoint
ALTER TABLE `users` ADD `email_verified_at` integer;--> statement-breakpoint
ALTER TABLE `users` ADD `plus_at` integer;