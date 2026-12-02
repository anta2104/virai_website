# Deploy

Production (`virai.com.vn`) tự build và deploy mỗi khi nhánh `main` đổi. Migration D1 được Worker
tự áp ở request đầu tiên (`src/lib/db/auto-migrate.ts`), không cần chạy lệnh tay.

**Không push lên `main` bản chưa kiểm tra.** Làm trên nhánh, chạy `npm test && npm run check &&
npm run build`, thử local, rồi mới gộp.

## Secret cần có trên Worker

Đặt bằng `npx wrangler secret put <TÊN>` hoặc trong dashboard Cloudflare → Workers → Settings →
Variables and Secrets.

| Tên | Bắt buộc | Dùng cho |
| --- | --- | --- |
| `SESSION_SECRET` | Có | Ký session và băm mã OTP |
| `ADMIN_EMAIL` | Có | Email này đăng ký sẽ thành admin |
| `RESEND_API_KEY` | Có | Email mã xác minh và đặt lại mật khẩu |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Không | Đăng nhập bằng Google |
| `BANK_CODE`, `BANK_ACCOUNT_NUMBER`, `BANK_ACCOUNT_NAME` | Có nếu bán Plus | Tài khoản nhận tiền trên mã VietQR |
| `PAYMENT_WEBHOOK_SECRET` | Có nếu bán Plus | Xác thực webhook SePay ở `/api/webhook/payment` |
| `QR_PROVIDER`, `PAYMENT_CODE_PREFIX` | Không | Nguồn ảnh QR (`local`/`sepay`), tiền tố mã đơn (mặc định theo SePay) |
| `QUEUE_SECRET` | Không | Khoá riêng cho `/api/queue/run`; không đặt thì dùng `SESSION_SECRET` |

Secret của sản phẩm cũ (`CRON_SECRET`, `TIKTOK_PROVIDER`, `APIFY_TOKEN`, `IMAGE_PROVIDER`) không còn
được đọc; có thể xoá.

## Gói Plus (30.000đ, trả một lần)

Plus cho phép đính kèm một ảnh vào review. Ảnh được trình duyệt thu về lưới màu 12×12 trước khi
gửi; máy chủ chỉ nhận đúng định dạng đó (`src/lib/photo.ts`), không lưu ảnh gốc, nên không có bản
rõ để hiển thị cho bất kỳ ai.

Thanh toán: `/tai-khoan/plus` tạo đơn → trang QR → SePay gọi webhook → `users.plus_at` được ghi.
Tiền vào mà webhook không khớp thì xác nhận tay ở `/admin/don-hang`.

## Email xác minh (OTP)

Mã 6 số gửi qua Resend bằng `RESEND_API_KEY`, từ địa chỉ `fromEmail` trong `src/lib/site.ts`. Tên
miền gửi phải được xác thực trên Resend, nếu không thư không đi hoặc rơi vào Spam.

Chưa đặt `RESEND_API_KEY` trên production thì tài khoản đăng ký bằng email **không xác minh được,
tức không viết được review** (tài khoản đăng nhập bằng Google vẫn viết được). Trang `/admin` hiện
cảnh báo khi thiếu.

## Workers AI

Lớp kiểm duyệt AI dùng binding `AI` trong `wrangler.jsonc`. Nếu AI lỗi hoặc quá 15 giây, bài không
bị chặn oan mà chuyển sang hàng chờ duyệt ở `/admin/kiem-duyet`.

Các bài đó nằm trong hàng đợi AI (`processAiQueue` trong `src/lib/reviews.ts`): bài của tài khoản
Plus được chấm trước, rồi tới bài cũ nhất. Cron Trigger của Worker tự chạy hàng đợi mỗi 10
phút (`triggers.crons` trong `wrangler.jsonc`, handler gắn bởi `scripts/postbuild.mjs`); nút ở
`/admin/kiem-duyet` để chạy ngay không cần chờ.

## Hạn mức gói miễn phí và khi nào cần nâng

Số liệu tra từ tài liệu Cloudflare ngày 02/12/2026 (xem lại trước khi dựa vào):

| Tài nguyên | Miễn phí | Workers Paid (5 USD/tháng) |
| --- | --- | --- |
| Request tới Worker | 100.000/ngày | 10 triệu/tháng, sau đó tính thêm |
| CPU mỗi request | 10 ms | mặc định 30 giây |
| D1 đọc / ghi | 5 triệu / 100.000 dòng mỗi ngày | 25 tỷ / 50 triệu dòng mỗi tháng |
| Workers AI | 10.000 neuron/ngày | 10.000 neuron/ngày, sau đó trả theo lượng dùng |

Worker tự co giãn theo số request đồng thời; thứ chạm trần là hạn mức theo ngày. Nâng gói là thao
tác thanh toán trong dashboard Cloudflare, code không tự làm được.

## Việc vận hành hằng ngày

- `/admin/kiem-duyet` — duyệt hoặc từ chối bài đang chờ.
- `/admin/bao-cao` — xử lý báo cáo; yêu cầu gỡ hồ sơ nằm trên cùng.
- `/admin/don-hang` — đơn Plus; xác nhận tay khi tiền đã vào mà đơn chưa tự chuyển trạng thái.

## Dữ liệu của sản phẩm cũ

Bảng D1 (trang kỷ niệm, đơn hàng, tín chỉ, phân tích TikTok…) và bucket R2 `virai-memorial-media`
vẫn còn nguyên, chỉ là không còn code nào đọc. Cron Trigger đã bỏ khỏi `wrangler.jsonc`. Muốn xoá
hẳn dữ liệu cũ thì viết migration `DROP TABLE` riêng và xoá `src/lib/db/legacy.ts` cùng lúc.
