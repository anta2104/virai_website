-- Sinh bởi scripts/build-logos.mjs (chỉ các dòng mới so với các migration logo trước). Không sửa tay.
UPDATE `centers` SET `logo` = '/logos/iecs.vn.png' WHERE `id` IN ('seed-396b7194e6cfe1ebe854');
--> statement-breakpoint
UPDATE `centers` SET `logo` = '/logos/mathnasium.edu.vn.png' WHERE `id` IN ('seed-be4e0ff9dfc1c6f6e112','seed-1509f32afff7ef61d09d','seed-115df65bc0c21d2ab944','seed-8d634d726df5b6870334','seed-82a0342836122f090b02','seed-f8891c5c647ff236e027');
