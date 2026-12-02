/**
 * Điểm uy tín của một hồ sơ, thang 0-100.
 *
 * Cách tính:
 * 1. Mỗi review cho 5 tiêu chí, mỗi tiêu chí 1-5 sao. Điểm của review là trung
 *    bình 5 tiêu chí.
 * 2. Review giọng gay gắt được tính nhẹ hơn (hệ số 0,6): người viết lúc đang
 *    giận thường chấm thấp hơn thực tế.
 * 2b. Review của tài khoản Plus được tính nặng hơn (hệ số 1,25). Hệ số nhân với
 *    hệ số giọng văn, nên bài Plus gay gắt (0,75) vẫn nhẹ hơn bài thường cân bằng (1).
 * 3. Trung bình có "điểm đệm" (Bayes): coi như hồ sơ nào cũng có sẵn 2 review
 *    trung tính 3 sao. Nhờ vậy một review duy nhất không kéo điểm về 0 hay 100;
 *    càng nhiều review thì điểm đệm càng mất ảnh hưởng.
 * 4. Quy đổi 1-5 sao sang 0-100.
 *
 * Module thuần, không chạm database, để test được.
 */

export const CRITERIA = [
  { key: 'respect', label: 'Tôn trọng', hint: 'Cách cư xử, lời nói, tôn trọng ranh giới của bạn' },
  { key: 'honesty', label: 'Trung thực', hint: 'Nói thật, giữ lời, không giấu giếm chuyện quan trọng' },
  { key: 'loyalty', label: 'Chung thuỷ', hint: 'Rõ ràng trong các mối quan hệ khác' },
  { key: 'communication', label: 'Giao tiếp', hint: 'Lắng nghe, nói chuyện thẳng thắn khi có mâu thuẫn' },
  { key: 'breakup', label: 'Chia tay văn minh', hint: 'Cách kết thúc và cư xử sau khi chia tay' },
] as const;

export type CriterionKey = (typeof CRITERIA)[number]['key'];
export type Ratings = Record<CriterionKey, number>;
export type Tone = 'can-bang' | 'gay-gat' | 'qua-da';

export const PRIOR_MEAN = 3;
export const PRIOR_WEIGHT = 2;
/** Hệ số cho review của tài khoản Plus. Giữ nhỏ để tiền không lấn át số đông. */
export const PLUS_WEIGHT = 1.25;

const TONE_WEIGHT: Record<Tone, number> = {
  'can-bang': 1,
  'gay-gat': 0.6,
  // Review quá đà chỉ lên trang khi admin đã duyệt tay; vẫn tính nhẹ nhất
  'qua-da': 0.4,
};

export interface ScoredReview {
  ratings: Ratings;
  tone: Tone;
  /** Người viết có gói Plus */
  plus?: boolean;
}

export type Confidence = 'chua-co' | 'thap' | 'vua' | 'cao';

export interface TrustResult {
  /** 0-100, null khi chưa có review */
  score: number | null;
  count: number;
  confidence: Confidence;
  /** Trung bình từng tiêu chí (1-5, một chữ số thập phân), null khi chưa có review */
  criteria: Record<CriterionKey, number> | null;
}

export function isValidRating(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5;
}

/** Trung bình 5 tiêu chí của một review (1-5). */
export function reviewAverage(ratings: Ratings): number {
  const total = CRITERIA.reduce((sum, criterion) => sum + ratings[criterion.key], 0);
  return total / CRITERIA.length;
}

export function confidenceOf(count: number): Confidence {
  if (count <= 0) return 'chua-co';
  if (count <= 2) return 'thap';
  if (count <= 5) return 'vua';
  return 'cao';
}

export function trustScore(reviews: ScoredReview[]): TrustResult {
  if (reviews.length === 0) {
    return { score: null, count: 0, confidence: 'chua-co', criteria: null };
  }

  let weightedSum = PRIOR_MEAN * PRIOR_WEIGHT;
  let weightTotal = PRIOR_WEIGHT;
  const criteriaSum = Object.fromEntries(CRITERIA.map((c) => [c.key, 0])) as Record<CriterionKey, number>;

  for (const review of reviews) {
    const weight = (TONE_WEIGHT[review.tone] ?? 1) * (review.plus ? PLUS_WEIGHT : 1);
    weightedSum += reviewAverage(review.ratings) * weight;
    weightTotal += weight;
    for (const criterion of CRITERIA) {
      criteriaSum[criterion.key] += review.ratings[criterion.key];
    }
  }

  const average = weightedSum / weightTotal;
  const score = Math.round(((average - 1) / 4) * 100);
  const criteria = Object.fromEntries(
    CRITERIA.map((c) => [c.key, Math.round((criteriaSum[c.key] / reviews.length) * 10) / 10]),
  ) as Record<CriterionKey, number>;

  return {
    score: Math.max(0, Math.min(100, score)),
    count: reviews.length,
    confidence: confidenceOf(reviews.length),
    criteria,
  };
}

export interface Tier {
  label: string;
  /** Class Tailwind cho chữ và nền của nhãn */
  badge: string;
  /** Màu nét vòng điểm */
  stroke: string;
}

export function tierOf(score: number | null): Tier {
  if (score === null) {
    return { label: 'Chưa có điểm', badge: 'bg-cream-200 text-ink-500', stroke: '#a89c84' };
  }
  if (score >= 80) return { label: 'Đáng tin cậy', badge: 'bg-sage-100 text-sage-700', stroke: '#3f8a4a' };
  if (score >= 60) return { label: 'Khá ổn', badge: 'bg-sky-100 text-sky-800', stroke: '#2f6f8f' };
  if (score >= 40) return { label: 'Cần cân nhắc', badge: 'bg-amber-100 text-amber-800', stroke: '#c98a04' };
  return { label: 'Nhiều cảnh báo', badge: 'bg-clay-100 text-clay-800', stroke: '#d6402b' };
}

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  'chua-co': 'Chưa có review nào',
  thap: 'Độ tin cậy thấp — mới có ít review',
  vua: 'Độ tin cậy vừa',
  cao: 'Độ tin cậy cao',
};

export const TONE_LABEL: Record<Tone, string> = {
  'can-bang': 'Giọng cân bằng',
  'gay-gat': 'Giọng gay gắt',
  'qua-da': 'Chỉ trích quá đà',
};
