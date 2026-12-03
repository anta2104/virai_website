-- Link hồ sơ kiểu cũ chứa họ tên đầy đủ ("dinh-quoc-hung-abc123"). Đổi sang
-- tên gọi + chữ cái đầu của họ + 6 ký tự đuôi cũ ("hung-d-abc123"), để link
-- không làm lộ họ tên. Giữ đuôi cũ nên link cũ vẫn chuyển hướng được.
--
-- Tên gọi = từ cuối của name_key: rtrim(name_key, <các chữ không phải dấu cách>)
-- cho ra phần đầu tới dấu cách cuối; bỏ phần đó đi là còn từ cuối.
UPDATE `ex_profiles`
SET `slug` = replace(`name_key`, rtrim(`name_key`, replace(`name_key`, ' ', '')), '')
  || '-' || substr(`name_key`, 1, 1)
  || '-' || substr(`slug`, -6)
WHERE instr(`name_key`, ' ') > 0
  AND `slug` = replace(`name_key`, ' ', '-') || '-' || substr(`slug`, -6);
