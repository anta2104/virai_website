/** Mốc unix (giây) → '20/03/2025 14:05' theo giờ Việt Nam. */
export function formatDateTime(seconds: number | null | undefined): string {
  if (!seconds) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(seconds * 1000));
}

/** Mốc unix (giây) → 'tháng 3, 2025'. Cố ý không hiện ngày giờ chính xác của review. */
export function formatMonth(seconds: number | null | undefined): string {
  if (!seconds) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(seconds * 1000));
}

/** Cắt chuỗi cho meta description / OG. */
export function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}
