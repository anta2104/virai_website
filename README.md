# Virai — review người yêu cũ, có kiểm duyệt

Người dùng tra tên để xem **điểm uy tín** của một người, hoặc viết review về người yêu cũ
(để tên hoặc ẩn danh). Mọi bài qua hai lớp kiểm duyệt trước khi lên trang.

Astro 6 (SSR) trên Cloudflare Workers · D1 (Drizzle) · Workers AI · Tailwind 4.

## Chức năng

| Phần | Đường dẫn | Ghi chú |
| --- | --- | --- |
| Tra cứu | `/ho-so?q=` | Lọc theo tên, năm sinh, quê quán, trường học |
| Hồ sơ | `/ho-so/[slug]` | Điểm uy tín, 5 tiêu chí, danh sách review. `noindex` |
| Viết review | `/viet-review` | Cần đăng nhập và đã xác minh email |
| Xác minh email | `/tai-khoan/xac-minh` | OTP 6 số gửi qua email; tài khoản Google được miễn |
| Tài khoản | `/tai-khoan` | Review của tôi, trạng thái, xoá bài |
| Báo cáo / yêu cầu gỡ | `/bao-cao` | Không cần tài khoản |
| Quản trị | `/admin/*` | Hàng chờ duyệt, báo cáo, hồ sơ, người dùng |
| Quy tắc | `/quy-tac` | Quy tắc cộng đồng và cách tính điểm |

## Các quyết định thiết kế đáng biết

- **Định danh hồ sơ**: họ tên thật đầy đủ, năm sinh, quê quán, trường học (`src/lib/names.ts`).
  Không số điện thoại, không mạng xã hội.
- **Chống hồ sơ trùng** (`src/lib/similar.ts`): khi lập hồ sơ mới, hồ sơ có sẵn giống từ 80% (tên
  45%, năm sinh 20%, quê 20%, trường 10%, nơi làm việc 15%; nơi làm việc chỉ dùng để so trùng,
  không hiển thị công khai) được đưa ra hỏi "có phải người này không?".
- **Ảnh luôn mờ + gói Plus** (`src/lib/photo.ts`, `src/lib/plus.ts`): tài khoản Plus (30.000đ, trả
  một lần qua VietQR/SePay) được đính kèm một ảnh. Trình duyệt thu ảnh về lưới màu 12×12 rồi mới
  gửi; máy chủ không nhận ảnh gốc, nên không có bản rõ cho bất kỳ ai, kể cả người trả tiền.
- **Quyền lợi Plus khác**: theo dõi tới 20 hồ sơ và nhận thư khi có review mới (`src/lib/follows.ts`),
  review có hệ số 1,25 trong điểm uy tín (`PLUS_WEIGHT` trong `src/lib/trust.ts`), nhãn Plus cạnh tên.
- **Hàng đợi AI ưu tiên Plus** (`processAiQueue`): bài gửi lúc AI không chạy được sẽ chờ chấm lại,
  bài của tài khoản Plus đi trước.
- **Kiểm duyệt hai lớp** (`src/lib/moderation/`):
  - `rules.ts` — từ khoá và mẫu câu, chạy cả ở trình duyệt (báo ngay khi gõ) lẫn server.
  - `ai.ts` — Workers AI, bắt miệt thị không dùng từ cấm, mỉa mai, chỉ trích quá đà.
  - Kết quả: `block` (không lưu, phải sửa) · `review` (chờ admin) · `ok` (đăng ngay, **chỉ khi AI
    đã chấm**; AI không chạy được thì mọi bài chờ admin).
- **Điểm uy tín** (`src/lib/trust.ts`): trung bình Bayes của 5 tiêu chí, quy về 0–100; bài giọng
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
- Đăng ký bằng email trùng `ADMIN_EMAIL` để có tài khoản admin.

## Kiểm tra

```bash
npm test         # names, trust, moderation, verify, auto-migrate
npm run check    # kiểm kiểu Astro + TypeScript
npm run build
```

Deploy: xem [DEPLOY.md](./DEPLOY.md).
