-- Đổi sản phẩm sang review trung tâm đào tạo (lái xe, tiếng Anh, dạy nghề).
-- Bảng của sản phẩm review người yêu cũ giữ nguyên, không xoá dữ liệu.
CREATE TABLE IF NOT EXISTS `centers` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`brand` text NOT NULL,
	`brand_key` text NOT NULL,
	`branch_name` text DEFAULT '' NOT NULL,
	`category` text NOT NULL,
	`city` text NOT NULL,
	`district` text DEFAULT '' NOT NULL,
	`ward` text DEFAULT '' NOT NULL,
	`address` text NOT NULL,
	`address_key` text NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`website` text DEFAULT '' NOT NULL,
	`license_number` text DEFAULT '' NOT NULL,
	`license_issuer` text DEFAULT '' NOT NULL,
	`license_date` text DEFAULT '' NOT NULL,
	`license_classes` text DEFAULT '' NOT NULL,
	`source_url` text DEFAULT '' NOT NULL,
	`source_title` text DEFAULT '' NOT NULL,
	`source_fetched_at` text DEFAULT '' NOT NULL,
	`origin` text DEFAULT 'seed' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`hidden_reason` text,
	`score` integer,
	`review_count` integer DEFAULT 0 NOT NULL,
	`last_review_at` integer,
	`created_by` text REFERENCES `users`(`id`) ON DELETE set null,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `centers_slug_unique` ON `centers` (`slug`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `centers_identity_unique` ON `centers` (`brand_key`,`address_key`,`category`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `centers_browse_idx` ON `centers` (`status`,`category`,`city`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `centers_brand_idx` ON `centers` (`brand_key`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `centers_recent_idx` ON `centers` (`status`,`last_review_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `center_reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`center_id` text NOT NULL REFERENCES `centers`(`id`) ON DELETE cascade,
	`user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE cascade,
	`anonymous` integer DEFAULT 1 NOT NULL,
	`course` text NOT NULL,
	`teacher` text DEFAULT '' NOT NULL,
	`studied_year` integer,
	`tuition` integer,
	`rating_teaching` integer NOT NULL,
	`rating_commitment` integer NOT NULL,
	`rating_fee` integer NOT NULL,
	`rating_facility` integer NOT NULL,
	`rating_support` integer NOT NULL,
	`pros` text DEFAULT '' NOT NULL,
	`content` text NOT NULL,
	`original_pros` text,
	`original_content` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`tone` text DEFAULT 'can-bang' NOT NULL,
	`flags` text DEFAULT '[]' NOT NULL,
	`ai_checked` integer DEFAULT 0 NOT NULL,
	`admin_note` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `center_reviews_center_user_unique` ON `center_reviews` (`center_id`,`user_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `center_reviews_center_status_idx` ON `center_reviews` (`center_id`,`status`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `center_reviews_status_idx` ON `center_reviews` (`status`,`created_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `center_reviews_user_idx` ON `center_reviews` (`user_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `center_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`center_id` text NOT NULL REFERENCES `centers`(`id`) ON DELETE cascade,
	`review_id` text REFERENCES `center_reviews`(`id`) ON DELETE cascade,
	`reason` text NOT NULL,
	`detail` text DEFAULT '' NOT NULL,
	`contact_email` text,
	`user_id` text REFERENCES `users`(`id`) ON DELETE set null,
	`status` text DEFAULT 'open' NOT NULL,
	`resolution` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`resolved_at` integer
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `center_reports_status_idx` ON `center_reports` (`status`,`created_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `center_reports_review_idx` ON `center_reports` (`review_id`);
