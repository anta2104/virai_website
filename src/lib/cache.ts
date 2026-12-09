/**
 * Hai lớp cache để giảm số dòng D1 phải đọc (gói miễn phí giới hạn số dòng đọc mỗi ngày;
 * ngày 09/12/2026 site vượt giới hạn vì bot duyệt hàng nghìn trang và mỗi trang chủ đếm lại cả bảng).
 *
 * 1. memo(): giữ kết quả truy vấn tổng hợp (số cơ sở, thống kê) trong bộ nhớ của isolate.
 * 2. Cache trang HTML cho khách chưa đăng nhập bằng Cache API của Cloudflare (xem middleware).
 */

const store = new Map<string, { until: number; value: Promise<unknown> }>();

/** Trả kết quả đã có nếu còn hạn; lỗi thì không giữ lại để lần sau thử lại. */
export function memo<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = store.get(key);
  if (hit && hit.until > now) return hit.value as Promise<T>;
  const value = load();
  store.set(key, { until: now + ttlMs, value });
  value.catch(() => store.delete(key));
  return value;
}

/** Thời gian giữ trang HTML ở cache biên cho khách chưa đăng nhập. */
export const PAGE_TTL_SECONDS = 600;

/** Trang có nội dung riêng theo người dùng hoặc form: không bao giờ cache. */
const PRIVATE_PATH =
  /^\/(tai-khoan|viet-review|admin|api|dang-nhap|dang-ky|dang-xuat|quen-mat-khau|dat-lai-mat-khau|them-trung-tam|bao-cao)(\/|$)/;

export function isCacheablePath(pathname: string): boolean {
  return !PRIVATE_PATH.test(pathname);
}

/** Lấy cache mặc định của Cloudflare nếu runtime có (Workers, workerd khi dev). */
export function edgeCache(): Cache | null {
  const caches = (globalThis as { caches?: CacheStorage & { default?: Cache } }).caches;
  return caches?.default ?? null;
}
