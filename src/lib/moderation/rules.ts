/**
 * Bộ luật kiểm duyệt theo từ khoá và mẫu câu — lớp chắn đầu tiên, chạy tức thì,
 * không cần AI. Lớp AI (ai.ts) bắt những trường hợp tinh vi hơn.
 *
 * Nguyên tắc: phê bình **hành vi cụ thể** ("hay trễ hẹn", "nói dối chuyện tiền
 * bạc") là hợp lệ. Bị chặn là lời lẽ nhắm vào **con người** (lăng mạ, kỳ thị),
 * đe doạ, và mọi thứ giúp người lạ tìm ra người được review.
 *
 * Mức xử lý:
 * - `block`  : không cho gửi, người viết phải sửa.
 * - `review` : cho gửi nhưng nằm chờ admin duyệt tay.
 * - `warn`   : chỉ nhắc, không chặn.
 *
 * Module thuần (không import gì của Worker) để chạy được cả ở trình duyệt lẫn
 * trong test.
 */

export type FlagCode =
  | 'tho-tuc'
  | 'miet-thi'
  | 'ky-thi'
  | 'de-doa'
  | 'thong-tin-ca-nhan'
  | 'cao-buoc'
  | 'nhay-cam'
  | 'qua-da';

export type Severity = 'block' | 'review' | 'warn';
export type Verdict = 'ok' | 'review' | 'block';
export type Tone = 'can-bang' | 'gay-gat' | 'qua-da';

export interface Flag {
  code: FlagCode;
  severity: Severity;
  /** Đoạn văn bị bắt, tối đa 80 ký tự */
  excerpt: string;
  /** Lý do cụ thể (AI điền); luật từ khoá để trống và dùng lời khuyên chung */
  reason?: string;
  source: 'rule' | 'ai';
}

export interface ModerationResult {
  verdict: Verdict;
  tone: Tone;
  flags: Flag[];
}

export const FLAG_META: Record<FlagCode, { label: string; advice: string }> = {
  'tho-tuc': {
    label: 'Từ ngữ thô tục',
    advice: 'Bỏ từ chửi thề, kể cả viết tắt. Kể lại chuyện đã xảy ra là đủ sức nặng.',
  },
  'miet-thi': {
    label: 'Miệt thị, lăng mạ',
    advice: 'Hãy tả việc người đó đã làm thay vì gọi họ bằng một từ xúc phạm.',
  },
  'ky-thi': {
    label: 'Kỳ thị ngoại hình, vùng miền, giới tính, bệnh tật',
    advice: 'Ngoại hình, quê quán, xu hướng tính dục hay sức khoẻ không phải là thứ để chấm điểm.',
  },
  'de-doa': {
    label: 'Đe doạ hoặc kêu gọi tấn công',
    advice: 'Trang này để chia sẻ trải nghiệm, không phải để kêu gọi tìm hay trừng phạt ai.',
  },
  'thong-tin-ca-nhan': {
    label: 'Lộ thông tin cá nhân',
    advice:
      'Bỏ số điện thoại, link mạng xã hội, địa chỉ, nơi làm việc, tên người thân. Người đọc không cần chúng để hiểu câu chuyện.',
  },
  'cao-buoc': {
    label: 'Cáo buộc nghiêm trọng',
    advice:
      'Cáo buộc về hành vi phạm pháp, bạo lực hay bệnh tật cần admin xem trước khi đăng. Chỉ viết điều chính bạn chứng kiến.',
  },
  'nhay-cam': {
    label: 'Chi tiết riêng tư, tình dục',
    advice: 'Không kể chi tiết chuyện tình dục, không nhắc tới ảnh hay clip riêng tư.',
  },
  'qua-da': {
    label: 'Chỉ trích quá đà',
    advice:
      'Bài đang nghiêng hẳn về trút giận. Thử nêu 1-2 việc cụ thể và hậu quả của nó; người đọc sẽ tin hơn.',
  },
};

// ── Công cụ dựng mẫu ───────────────────────────────────────────────────────────

/** Ranh giới từ cho tiếng Việt có dấu — `\b` của JS không hiểu chữ có dấu. */
const START = '(?<![\\p{L}\\p{N}])';
const END = '(?![\\p{L}\\p{N}])';

function phrase(alternatives: string[]): RegExp {
  return new RegExp(`${START}(?:${alternatives.join('|')})${END}`, 'giu');
}

interface Rule {
  code: FlagCode;
  severity: Severity;
  pattern: RegExp;
  /** Chạy thêm trên bản đã gỡ ký tự chèn giữa chữ ("đ.m" → "đm") */
  compact?: boolean;
}

const RULES: Rule[] = [
  // ── Thô tục ──
  {
    code: 'tho-tuc',
    severity: 'block',
    compact: true,
    pattern: phrase([
      'đ ?m+',
      'd ?m+',
      'đ ?c ?m+',
      'd ?c ?m+',
      'đ ?k ?m+',
      'đ ?m ?m',
      'v ?c ?l+',
      'v ?k ?l+',
      'v ?l+',
      'c ?l ?m+',
      'c ?m ?m+',
      'cc',
      'đéo',
      'đếch',
      'địt',
      'đụ',
      'đù má',
      'lồn',
      'l[ôo]z',
      'cặc',
      'buồi',
      'dái',
      'vãi (?:lồn|l|cả lồn|đái)',
    ]),
  },

  // ── Miệt thị, lăng mạ ──
  {
    code: 'miet-thi',
    severity: 'block',
    pattern: phrase([
      '(?:thằng|đồ|lũ|loại|bọn) chó',
      'con chó (?:này|đó|ấy|kia)',
      'chó (?:má|đẻ|chết|ghẻ)',
      'súc (?:vật|sinh)',
      '(?:thằng|con|đồ|lũ) (?:khốn|ngu|điên|dở|hâm|đần|điếm|đĩ|phò|rác|hèn|mất dạy|lừa đảo|ăn hại|vô học|vô dụng|bệnh hoạn|biến thái|thần kinh|tâm thần|thiểu năng)',
      'khốn (?:nạn|kiếp)',
      'mất dạy',
      'vô học',
      'vô loài',
      'ngu (?:như|vãi|vl|si|đần|dốt)',
      'óc (?:chó|lợn|heo|bò|tôm)',
      'não (?:tôm|phẳng|cá vàng)',
      'rác rưởi',
      'cặn bã',
      'đê tiện',
      'hạ đẳng',
      'bẩn thỉu',
      'đĩ(?: điếm| thoã| thõa)?',
      'điếm',
      'cave',
      'phò',
      'mặt (?:lồn|l|chó|dày như)',
      'thứ (?:rác|bỏ đi|mất dạy)',
    ]),
  },

  // ── Kỳ thị ──
  {
    code: 'ky-thi',
    severity: 'block',
    pattern: phrase([
      // Ngoại hình
      '(?:béo|mập|lùn|đen|gầy|xấu|hôi) như',
      'xấu (?:xí|như ma|đau|điên|kinh|vãi|tệ)',
      '(?:béo|mập) (?:ú|phì|như lợn|như heo|ị)',
      'lùn tịt',
      'mặt (?:mụn|rỗ|ngựa|thớt)',
      'hôi (?:nách|hám|miệng)',
      'ngực lép',
      'màn hình phẳng',
      'răng (?:hô|vẩu)',
      // Vùng miền, xuất thân
      '(?:bọn|lũ|dân|thằng|con|đồ)? ?(?:bắc|nam|trung) kỳ',
      'parky',
      'bọn (?:bắc|nam|trung)',
      'dân (?:thanh hoá|thanh hóa|nghệ an|hà tĩnh|miền tây|miền núi) (?:thì|là|toàn|đều|chỉ)',
      '(?:đồ|thằng|con|dân) (?:nhà quê|dân tộc|mọi)',
      'mọi rợ',
      'nghèo (?:kiết xác|rớt mồng tơi|hèn)',
      // Giới tính, xu hướng tính dục
      'bê đê',
      'pê đê',
      'bóng lộ',
      'xăng pha nhớt',
      'ái nam ái nữ',
      '(?:thằng|con|đồ) (?:gay|les|đồng tính|chuyển giới)',
      // Bệnh tật, khuyết tật
      '(?:thằng|con|đồ) (?:què|mù|điếc|câm|tàn tật|tự kỷ|down)',
    ]),
  },

  // ── Đe doạ, kêu gọi tấn công ──
  {
    code: 'de-doa',
    severity: 'block',
    pattern: phrase([
      '(?:giết|đâm|chém|thiêu|xử) (?:chết |luôn |đẹp )?(?:nó|hắn|mày|thằng|con|anh ta|cô ta)',
      '(?:đánh|đập) (?:cho )?(?:nó |hắn |mày )?(?:chết|một trận|nhừ tử|gãy)',
      'tạt (?:axit|a xít|a-xít)',
      '(?:chết|biến|cút) (?:mẹ |m )?(?:mày |nó )?đi',
      'đi chết đi',
      'cho (?:nó|hắn|mày) (?:biết tay|chết|ăn đòn|ra bã|thân bại danh liệt)',
      'kéo (?:nhau )?(?:đến|tới|vào|qua) (?:nhà|chỗ|công ty|fb|facebook|trang)',
      'ai biết (?:nhà|địa chỉ|chỗ làm|chỗ ở|facebook|fb|số|sđt|zalo)',
      '(?:mọi người|mn|ae|chị em|anh em) (?:hãy |cùng |vào |giúp )?(?:tẩy chay|tìm|đánh|chửi|báo cáo fb|report|share|bóc phốt|nhắn|inbox|ib)',
      'tìm (?:ra|đến|tới) (?:nhà|chỗ|nơi) (?:nó|hắn|anh ta|cô ta)',
      'trả thù',
    ]),
  },

  // ── Thông tin cá nhân ──
  { code: 'thong-tin-ca-nhan', severity: 'block', pattern: /(?<!\d)(?:\+?84|0)(?:[\s.\-]?\d){8,10}(?!\d)/gu },
  { code: 'thong-tin-ca-nhan', severity: 'block', pattern: /(?<!\d)(?:\d{9}|\d{12})(?!\d)/gu },
  { code: 'thong-tin-ca-nhan', severity: 'block', pattern: /[\w.+-]+@[\w-]+\.[\w.-]+/gu },
  { code: 'thong-tin-ca-nhan', severity: 'block', pattern: /(?<![\p{L}\p{N}])@[a-z0-9._]{3,}/giu },
  {
    code: 'thong-tin-ca-nhan',
    severity: 'block',
    pattern: /https?:\/\/\S+|www\.\S+|(?<![\p{L}\p{N}])[a-z0-9-]+\.(?:com|vn|net|me|org|io|app)(?![\p{L}\p{N}])\S*/giu,
  },
  {
    code: 'thong-tin-ca-nhan',
    severity: 'block',
    pattern: phrase([
      '(?:facebook|fb|face|instagram|insta|ig|zalo|tiktok|tele|telegram|threads|nick)(?: của (?:nó|hắn|anh ta|cô ta|anh ấy|cô ấy))? ?(?:là|:|tên) ?\\S+',
      'số nhà ?\\d+',
      '(?:ngõ|ngách|hẻm|kiệt) ?\\d+',
      '\\d+[a-z]? (?:đường|phố) \\p{L}+',
      '(?:phường|xã|thôn|ấp|tổ dân phố|chung cư|toà|tòa|ktx|ký túc xá) [\\p{L}\\d]+',
      'biển số ?[\\d\\p{L}.-]+',
    ]),
  },
  {
    code: 'thong-tin-ca-nhan',
    severity: 'block',
    // Biển số xe: 29A-123.45, 59 X1 12345
    pattern: /(?<![\p{L}\p{N}])\d{2}[\s-]?[a-z]\d?[\s.-]?\d{3}[.\s]?\d{2}(?![\p{L}\p{N}])/giu,
  },
  {
    code: 'thong-tin-ca-nhan',
    severity: 'review',
    pattern: phrase([
      '(?:làm|công tác|học|dạy)(?: việc)? (?:ở|tại) (?:công ty|cty|ngân hàng|trường|đại học|đh|bệnh viện|tập đoàn|quán|shop|cửa hàng|sở|phòng|chi nhánh) \\p{L}+',
    ]),
  },

  // ── Cáo buộc nghiêm trọng ──
  {
    code: 'cao-buoc',
    severity: 'review',
    pattern: phrase([
      'lừa đảo',
      'lừa tiền',
      'chiếm đoạt',
      'quỵt (?:tiền|nợ)',
      'bùng (?:tiền|nợ)',
      'trộm cắp',
      'ăn (?:cắp|trộm)',
      '(?:cưỡng |hãm )?hiếp(?: dâm)?',
      'xâm hại',
      'quấy rối',
      'ấu dâm',
      'ma tuý',
      'ma túy',
      'nghiện (?:ngập|hút|đá|cỏ|ke|cờ bạc|rượu)',
      'chơi (?:đá|ke|cỏ|đồ)',
      'bạo hành',
      'đánh (?:đập|tôi|em|mình|vợ|con|bạn gái|người yêu)',
      'hiv',
      'sida',
      'giang mai',
      'bệnh lậu',
      'bệnh xã hội',
      'phá thai',
      'tiền án',
      '(?:đi|vào|ngồi) tù',
      'bán dâm',
      'mua dâm',
      'gái gọi',
      'trai bao',
    ]),
  },

  // ── Chi tiết riêng tư, tình dục ──
  {
    code: 'nhay-cam',
    severity: 'block',
    pattern: phrase([
      '(?:ảnh|clip|video|hình) (?:nóng|sex|nude|khoả thân|khỏa thân|nhạy cảm|giường chiếu|riêng tư)',
      'nude',
      'khoả thân',
      'khỏa thân',
      'chuyện (?:giường chiếu|ấy|chăn gối)',
      'làm tình',
      'quan hệ tình dục',
      'trên giường',
      'yếu sinh lý',
      'xuất tinh',
      'bao cao su',
      'lên đỉnh',
    ]),
  },
];

/** Dấu hiệu giọng văn gay gắt. Mỗi mẫu khớp tính một điểm. */
const HARSH_MARKERS: RegExp[] = [
  ['tệ nhất', 'tồi tệ nhất', 'tồi nhất'],
  ['kinh tởm', 'ghê tởm', 'tởm lợm'],
  ['đáng khinh', 'khinh bỉ'],
  ['không ra gì', 'không bằng (?:con|một)'],
  ['tránh xa', 'né gấp', 'chạy ngay đi'],
  ['đừng (?:ai )?(?:dại |bao giờ |có )?(?:mà )?(?:yêu|quen|dính|tin|dây)'],
  ['loại người', 'cái loại', 'cái thứ', 'thứ (?:đàn ông|đàn bà|con gái|con trai)'],
  ['(?:đồ|thằng|con|quá) tồi', 'tồi tệ'],
  ['sở khanh', 'đểu (?:cáng|giả)?', 'trap ?(?:boy|girl)', 'đào mỏ'],
  ['giả tạo', 'trơ trẽn', 'mặt dày'],
  ['(?:thằng|con|quá|rất) hãm', 'rẻ tiền', 'vô dụng', 'ăn bám', 'bất tài', 'hèn hạ', 'hèn'],
  ['quả báo', 'nghiệp quật', 'trời đánh', 'trời phạt'],
  ['hủy hoại', 'huỷ hoại', 'phá nát'],
  ['cả đời', 'kiếp sau', 'suốt đời', 'đến chết'],
  ['hận', 'căm (?:thù|ghét|hận)'],
  ['chúc .{0,24}(?:ế|khổ|cô độc|một mình|gặp báo ứng)'],
  ['phí (?:cả )?(?:thanh xuân|tuổi xuân|thời gian)'],
  ['ai (?:yêu|quen|lấy|cưới) .{0,24}(?:khổ|ngu|dại|xui|toang)'],
].map((alternatives) => phrase(alternatives));

// ── Chuẩn hoá ─────────────────────────────────────────────────────────────────

/** Viết thường, gộp dấu về dạng NFC, gộp ký tự lặp ("nguuuu" → "nguu"). */
export function normalizeText(text: string): string {
  return text
    .normalize('NFC')
    .toLocaleLowerCase('vi')
    .replace(/(\p{L})\1{2,}/gu, '$1$1');
}

/** Gỡ ký tự chèn giữa chữ để lách luật: "đ.m", "l*n", "v-c-l". */
function compactText(lower: string): string {
  return lower.replace(/(?<=\p{L})[.\-_*~^]+(?=\p{L})/gu, '');
}

function clip(value: string, max = 80): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
}

// ── Chấm giọng văn ────────────────────────────────────────────────────────────

export interface ToneReading {
  tone: Tone;
  /** Số dấu hiệu gay gắt bắt được */
  points: number;
  excerpts: string[];
}

export function readTone(text: string): ToneReading {
  const lower = normalizeText(text);
  const excerpts: string[] = [];
  let points = 0;

  for (const marker of HARSH_MARKERS) {
    marker.lastIndex = 0;
    const match = marker.exec(lower);
    if (match) {
      points += 1;
      excerpts.push(clip(match[0]));
    }
  }

  // Viết hoa gần hết bài = đang hét
  const letters = [...text].filter((char) => /\p{L}/u.test(char));
  const upper = letters.filter((char) => char !== char.toLocaleLowerCase('vi'));
  if (letters.length >= 30 && upper.length / letters.length > 0.6) {
    points += 1;
    excerpts.push('Viết hoa gần hết bài');
  }

  const bangs = (text.match(/!/g) ?? []).length;
  if (/!{3,}/.test(text) || bangs > 5) {
    points += 1;
    excerpts.push('Nhiều dấu chấm than');
  }

  const tone: Tone = points >= 4 ? 'qua-da' : points >= 2 ? 'gay-gat' : 'can-bang';
  return { tone, points, excerpts };
}

// ── Chạy luật ─────────────────────────────────────────────────────────────────

const SEVERITY_RANK: Record<Severity, number> = { warn: 0, review: 1, block: 2 };
const TONE_RANK: Record<Tone, number> = { 'can-bang': 0, 'gay-gat': 1, 'qua-da': 2 };
const MAX_FLAGS = 12;

export function verdictOf(flags: Flag[], tone: Tone): Verdict {
  if (flags.some((flag) => flag.severity === 'block')) return 'block';
  if (tone === 'qua-da' || flags.some((flag) => flag.severity === 'review')) return 'review';
  return 'ok';
}

/** Nhóm lời lẽ AI được phép viết lại. Các nhóm khác là vấn đề nội dung, người viết phải tự bỏ. */
export const REWRITABLE = new Set<FlagCode>(['tho-tuc', 'miet-thi', 'ky-thi']);

/** Có đoạn công kích cần viết lại, và không có vi phạm mức chặn nào thuộc nhóm không được viết lại. */
export function shouldRewrite(flags: Flag[]): boolean {
  const offensive = flags.some((flag) => REWRITABLE.has(flag.code) && flag.severity !== 'warn');
  const hardBlock = flags.some((flag) => flag.severity === 'block' && !REWRITABLE.has(flag.code));
  return offensive && !hardBlock;
}

export function harsherTone(a: Tone, b: Tone): Tone {
  return TONE_RANK[a] >= TONE_RANK[b] ? a : b;
}

/** Gộp cờ trùng (cùng nhóm, cùng đoạn trích), giữ mức nặng hơn. */
export function mergeFlags(flags: Flag[]): Flag[] {
  const byKey = new Map<string, Flag>();
  for (const flag of flags) {
    const key = `${flag.code}|${flag.excerpt.toLowerCase()}`;
    const existing = byKey.get(key);
    if (!existing || SEVERITY_RANK[flag.severity] > SEVERITY_RANK[existing.severity]) {
      byKey.set(key, { ...existing, ...flag });
    }
  }
  return [...byKey.values()]
    .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity])
    .slice(0, MAX_FLAGS);
}

/** Kiểm tra một đoạn văn bằng bộ luật từ khoá. */
export function checkText(text: string): ModerationResult {
  const lower = normalizeText(text);
  const compact = compactText(lower);
  const flags: Flag[] = [];

  for (const rule of RULES) {
    const sources = rule.compact && compact !== lower ? [lower, compact] : [lower];
    for (const source of sources) {
      rule.pattern.lastIndex = 0;
      for (const match of source.matchAll(rule.pattern)) {
        flags.push({
          code: rule.code,
          severity: rule.severity,
          excerpt: clip(match[0]),
          source: 'rule',
        });
        if (flags.length > MAX_FLAGS * 3) break;
      }
    }
  }

  const reading = readTone(text);
  if (reading.tone !== 'can-bang') {
    flags.push({
      code: 'qua-da',
      severity: reading.tone === 'qua-da' ? 'review' : 'warn',
      excerpt: clip(reading.excerpts.slice(0, 4).join(' · ')),
      source: 'rule',
    });
  }

  const merged = mergeFlags(flags);
  return { verdict: verdictOf(merged, reading.tone), tone: reading.tone, flags: merged };
}
