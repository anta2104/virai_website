/**
 * Ảnh đại diện đã làm mờ.
 *
 * Ảnh gốc không bao giờ rời trình duyệt của người đăng: trang viết review thu
 * ảnh về một lưới GRID×GRID ô màu rồi chỉ gửi lưới đó lên (GRID*GRID*3 byte,
 * viết dạng hex). Server chỉ nhận đúng định dạng này, nên dù ai gọi thẳng API
 * cũng không đưa được nhiều thông tin hơn một lưới màu — việc "làm mờ" không
 * gỡ lại được vì chi tiết chưa từng được lưu.
 *
 * Module thuần, dùng chung cho trình duyệt, server và test.
 */

export const GRID = 12;
export const PHOTO_HEX_LENGTH = GRID * GRID * 6;

export function isValidPhoto(value: unknown): value is string {
  return typeof value === 'string' && value.length === PHOTO_HEX_LENGTH && /^[0-9a-f]+$/.test(value);
}

/** Đổi dữ liệu RGBA của canvas GRID×GRID sang chuỗi hex RGB. */
export function pixelsToHex(rgba: ArrayLike<number>): string {
  let hex = '';
  for (let i = 0; i < GRID * GRID; i++) {
    for (let channel = 0; channel < 3; channel++) {
      hex += (rgba[i * 4 + channel] ?? 0).toString(16).padStart(2, '0');
    }
  }
  return hex;
}

/** Màu từng ô, theo hàng: ['#aabbcc', ...] */
export function photoCells(hex: string): string[] {
  const cells: string[] = [];
  for (let i = 0; i < hex.length; i += 6) cells.push(`#${hex.slice(i, i + 6)}`);
  return cells;
}
