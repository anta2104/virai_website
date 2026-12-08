# Virai — review trung tâm lái xe, tiếng Anh, dạy nghề

Học viên tra một cơ sở đào tạo để xem **điểm uy tín** và review của người học trước, hoặc viết
review về nơi mình đã học (để tên hoặc ẩn danh). Phạm vi hiện tại: TP. Hồ Chí Minh và Hà Nội.
Mọi bài qua hai lớp kiểm duyệt trước khi lên trang.

Astro 6 (SSR) trên Cloudflare Workers · D1 (Drizzle) · Workers AI · Tailwind 4.

## Chức năng

| Phần | Đường dẫn | Ghi chú |
| --- | --- | --- |
| Tra cứu | `/trung-tam?q=&nganh=&tp=&quan=&xep=` | Tìm theo tên hoặc tên đường; lọc ngành, thành phố, quận |
| Cơ sở | `/trung-tam/[slug]` | Điểm uy tín, 5 tiêu chí, học phí thực trả, nguồn thông tin, review |
| Viết review | `/viet-review?trung-tam=slug` | Cần đăng nhập và đã xác minh email |
| Thêm cơ sở | `/them-trung-tam` | Cơ sở người dùng thêm chờ admin xác nhận |
| Xác minh email | `/tai-khoan/xac-minh` | OTP 6 số gửi qua email; tài khoản Google được miễn |
| Tài khoản | `/tai-khoan` | Review của tôi, trạng thái, xoá bài |
| Báo cáo | `/bao-cao` | Báo sai thông tin, báo review; không cần tài khoản |
| Quản trị | `/admin/*` | Hàng chờ duyệt, báo cáo, cơ sở, người dùng |
| Quy tắc | `/quy-tac` | Quy tắc cộng đồng và cách tính điểm |
| Sitemap | `/sitemap.xml` | Mọi cơ sở đang hiển thị |

## Các quyết định thiết kế đáng biết

- **Đơn vị review là cơ sở, không phải thương hiệu** (`src/lib/centers.ts`): cùng tên nhưng khác
  địa chỉ là hai dòng trong bảng `centers`, khoá trùng là (tên bỏ dấu, địa chỉ bỏ dấu, ngành).
  Các cơ sở cùng `brand_key` được liệt kê chéo trên trang của nhau.
- **Dữ liệu cơ sở** nằm ở `data/centers.json`, mỗi dòng có `sourceUrl`. Chỉ lấy từ tài liệu công
  khai của cơ quan quản lý; không cào Google Maps, không chép review nơi khác. Nạp vào D1 bằng
  migration sinh tự động: `node scripts/build-seed.mjs 0017 ten_dot_nap` (id và slug tính từ nội
  dung, `INSERT OR IGNORE`, nên nạp bổ sung không tạo dòng trùng).
- **Giáo viên** chỉ là một trường tuỳ chọn trong review, hiện dạng rút gọn ("Minh N."). Không có
  trang riêng và không tra cứu được theo tên giáo viên.
- **Bảng của sản phẩm review người yêu cũ** (`ex_profiles`, `reviews`, `reports`...) vẫn nằm trong
  D1 và trong `schema.ts`; code không còn đọc.
- **Hàng đợi AI** (`processAiQueue`): bài gửi lúc AI không chạy được sẽ chờ chấm lại, bài cũ đi trước.
- **Kiểm duyệt hai lớp** (`src/lib/moderation/`):
  - `rules.ts` — từ khoá và mẫu câu, chạy cả ở trình duyệt (báo ngay khi gõ) lẫn server.
  - `ai.ts` — Workers AI, bắt miệt thị không dùng từ cấm, mỉa mai, chỉ trích quá đà.
  - Kết quả: `block` (không lưu, phải sửa) · `review` (chờ admin) · `ok` (đăng ngay, **chỉ khi AI
    đã chấm**; AI không chạy được thì mọi bài chờ admin).
- **Điểm uy tín** (`src/lib/trust.ts`): trung bình Bayes của 5 tiêu chí (chất lượng dạy, đúng cam kết, học phí minh bạch, cơ sở vật chất, chăm sóc học viên), quy về 0–100; bài giọng
  gay gắt tính nhẹ hơn. Công thức công bố ở `/quy-tac`.
- **Xác minh email** (`src/lib/verify.ts`): OTP qua Resend. Email tạo được miễn phí nên không chặn
  được một người lập nhiều tài khoản; chủ dự án chọn cách này thay cho SMS ngày 02/12/2026.
- **Bảng của sản phẩm cũ** (tưởng niệm thú cưng, TikTok, người mẫu ảo) vẫn nằm trong D1; định
  nghĩa giữ ở `src/lib/db/legacy.ts` để drizzle-kit không sinh `DROP TABLE`. Code không dùng nữa.

## Chạy local

```bash
cp .dev.vars.example .dev.vars   # điền SESSION_SECRET, ADMIN_EMAIL
npm install
npm run db:migrate:local
npm run dev                      # http://localhost:4321
```

- Chưa đặt `RESEND_API_KEY` thì khi dev mã OTP hiện ngay trên trang xác minh.
- Workers AI cần kết nối remote: `CF_REMOTE=1 npm run dev` (phải `wrangler login`). Không có thì
  lớp AI bị bỏ qua và mọi review vào hàng chờ duyệt ở `/admin/kiem-duyet`.
- Đăng ký bằng email trùng `ADMIN_EMAIL` rồi xác minh email để thành admin tổng (quyền cao nhất, duy nhất được cấp/thu hồi admin).

## Kiểm tra

```bash
npm test         # names, trust, moderation, verify, auto-migrate
npm run check    # kiểm kiểu Astro + TypeScript
npm run build
```

Deploy: xem [DEPLOY.md](./DEPLOY.md).
