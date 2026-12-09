-- Giảm số dòng D1 phải đọc (gói miễn phí giới hạn số dòng đọc mỗi ngày; 09/12/2026 đã vượt).
-- Trước đây "cơ sở khác cùng thương hiệu" dùng index theo status nên đọc hết bảng centers cho mỗi trang chi tiết.
CREATE INDEX IF NOT EXISTS `centers_brand_status_idx` ON `centers` (`brand_key`,`status`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `centers_city_district_idx` ON `centers` (`status`,`city`,`district`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `center_reviews_center_pub_idx` ON `center_reviews` (`center_id`,`status`,`created_at`);
