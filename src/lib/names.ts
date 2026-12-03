/**
 * Xử lý tên người được review.
 *
 * Hồ sơ lưu và hiển thị họ tên thật đầy đủ ("Nguyễn Văn Minh") theo quyết định
 * của chủ dự án ngày 02/12/2026. Tên được chuẩn hoá cách viết hoa và khoảng
 * trắng; khoá tìm kiếm là tên bỏ dấu, viết thường.
 */

/** Bỏ dấu tiếng Việt, giữ nguyên hoa/thường. */
export function stripDiacritics(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

function capitalize(word: string): string {
  const lower = word.toLocaleLowerCase('vi');
  return lower.charAt(0).toLocaleUpperCase('vi') + lower.slice(1);
}

export interface ParsedName {
  /** "Nguyễn Văn Minh" */
  display: string;
  /** "nguyen van minh" */
  key: string;
  /** Số từ trong tên */
  words: number;
}

/**
 * Chuẩn hoá một cái tên. Trả null nếu không phải tên hợp lệ (có số, ký hiệu,
 * quá dài, hoặc có từ chỉ một chữ cái).
 *
 * - "  nguyễn   văn MINH " → "Nguyễn Văn Minh"
 * - "Minh" → "Minh" (hợp lệ để tìm kiếm; lập hồ sơ thì cần đủ họ tên, xem `isFullName`)
 */
export function parseName(raw: string): ParsedName | null {
  const cleaned = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length > 60) return null;

  const tokens = cleaned.split(' ');
  // Chỉ nhận chữ cái: có số hay ký hiệu thì nhiều khả năng là nick mạng xã hội
  if (tokens.length > 6) return null;
  if (!tokens.every((token) => /^\p{L}{2,10}$/u.test(token))) return null;

  const display = tokens.map(capitalize).join(' ');
  return { display, key: stripDiacritics(display).toLowerCase(), words: tokens.length };
}

/**
 * Tên hiện ở trang công khai: tên gọi kèm chữ cái đầu của họ.
 * "Đinh Quốc Hưng" → "Hưng Đ.". Họ tên đầy đủ chỉ dùng để khớp khi tra cứu và
 * chỉ admin xem được, để người đọc không nhận ra một người cụ thể từ hồ sơ.
 */
export function shortName(display: string): string {
  const tokens = display.trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return tokens[0] ?? '';
  return `${tokens[tokens.length - 1]} ${tokens[0]!.charAt(0)}.`;
}

/** Phần đầu của slug hồ sơ: "dinh quoc hung" → "hung-d". Không chứa họ tên đầy đủ. */
export function slugStem(nameKey: string): string {
  const tokens = nameKey.trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return tokens[0] ?? 'ho-so';
  return `${tokens[tokens.length - 1]}-${tokens[0]!.charAt(0)}`;
}

/** Văn bản có chứa nguyên họ tên này không (không phân biệt dấu, hoa thường, khoảng trắng). */
export function mentionsFullName(text: string, nameKey: string): boolean {
  if (!nameKey.includes(' ')) return false;
  const haystack = stripDiacritics(text.normalize('NFC')).toLowerCase().replace(/[^a-z]+/g, ' ');
  return ` ${haystack} `.includes(` ${nameKey} `);
}

/** Lập hồ sơ cần cả họ và tên (ít nhất hai từ). */
export function isFullName(name: ParsedName): boolean {
  return name.words >= 2;
}

/** Khoá so sánh cho tỉnh thành: bỏ dấu, viết thường, bỏ tiền tố "TP", "tỉnh". */
export function cityKey(raw: string): string {
  return stripDiacritics(raw)
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\b(tp|thanh pho|tinh)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Chuẩn hoá tên tỉnh thành để hiển thị; trả null nếu trông không giống địa danh. */
export function cleanCity(raw: string): string | null {
  const value = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!value) return '';
  if (value.length > 40 || !/^[\p{L} .'-]+$/u.test(value)) return null;
  return value;
}

/** Chuẩn hoá tên trường để hiển thị; trả null nếu có ký tự lạ. Chuỗi rỗng = không rõ. */
export function cleanSchool(raw: string): string | null {
  const value = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!value) return '';
  if (value.length < 3 || value.length > 70 || !/^[\p{L}\p{N} .,'&()-]+$/u.test(value)) return null;
  return value;
}

/** Khoá so sánh cho tên trường: bỏ dấu, viết thường, bỏ chữ "trường" ở đầu. */
export function schoolKey(raw: string): string {
  return stripDiacritics(raw)
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^truong /, '')
    .replace(/^(dh|d h) /, 'dai hoc ');
}

/** Nơi làm việc: cùng quy tắc ký tự với tên trường. Chỉ dùng để so trùng hồ sơ. */
export const cleanWorkplace = cleanSchool;

export function workplaceKey(raw: string): string {
  return stripDiacritics(raw)
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(cong ty|cty|tap doan|ngan hang) /, '')
    .replace(/^(tnhh|co phan|cp) /, '');
}

/** Gợi ý tỉnh thành cho ô nhập (không bắt buộc chọn trong danh sách). */
export const CITY_SUGGESTIONS = [
  'Hà Nội',
  'TP. Hồ Chí Minh',
  'Đà Nẵng',
  'Hải Phòng',
  'Cần Thơ',
  'Huế',
  'Nha Trang',
  'Đà Lạt',
  'Vũng Tàu',
  'Biên Hoà',
  'Thủ Đức',
  'Bình Dương',
  'Quảng Ninh',
  'Bắc Ninh',
  'Thanh Hoá',
  'Nghệ An',
  'Nước ngoài',
] as const;

export const GENDER_LABEL: Record<string, string> = {
  nam: 'Nam',
  nu: 'Nữ',
  khac: 'Khác',
};
