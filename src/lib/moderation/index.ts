/**
 * Kiểm duyệt một bài review: bộ luật từ khoá trước, AI sau, gộp kết quả.
 *
 * Kết quả quyết định số phận bài (xem `statusFor`):
 * - `block`  → không lưu, trả lại cho người viết sửa.
 * - `review` → lưu ở trạng thái chờ admin duyệt.
 * - `ok`     → đăng ngay, **chỉ khi AI đã chấm**. AI không chạy được thì bài
 *              sạch theo từ khoá vẫn phải chờ admin, vì từ khoá không đủ để
 *              tự tin cho lên trang.
 */
import { checkWithAi } from './ai';
import { rewriteOffensive, type ReviewText, type RewriteLimits } from './rewrite';
import {
  checkText,
  harsherTone,
  mergeFlags,
  shouldRewrite,
  verdictOf,
  type ModerationResult,
} from './rules';

export * from './rules';
export type { ReviewText, RewriteLimits } from './rewrite';

export interface FullModeration extends ModerationResult {
  aiChecked: boolean;
}

export async function moderate(text: string, ai?: Ai, options: { skipAi?: boolean } = {}): Promise<FullModeration> {
  const byRules = checkText(text);

  // Đã bị chặn bởi từ khoá thì không tốn một lượt gọi AI
  if (byRules.verdict === 'block' || options.skipAi) {
    return { ...byRules, aiChecked: false };
  }

  const byAi = await checkWithAi(ai, text);
  if (!byAi) return { ...byRules, aiChecked: false };

  const tone = harsherTone(byRules.tone, byAi.tone);
  const flags = mergeFlags([...byRules.flags, ...byAi.flags]);
  return { verdict: verdictOf(flags, tone), tone, flags, aiChecked: true };
}

/** Nối hai phần của bài thành một đoạn để kiểm duyệt. */
export function joinReviewText(text: ReviewText): string {
  return [text.pros, text.content].filter(Boolean).join('\n\n');
}

export interface ModeratedReview {
  /** Kết quả kiểm duyệt của văn bản sẽ được lưu (bản viết lại nếu có) */
  moderation: FullModeration;
  /** Văn bản sẽ được lưu */
  text: ReviewText;
  /** Bản gốc của người viết, chỉ có khi AI đã viết lại */
  original: ReviewText | null;
}

/**
 * Kiểm duyệt, và nếu bài có lời lẽ công kích thì để AI viết lại đúng các đoạn
 * đó rồi kiểm duyệt lại bản mới từ đầu. Bản viết lại chỉ được dùng khi nó
 * không còn bị chặn; còn lại trả về kết quả của bản gốc như chưa từng viết lại.
 */
export async function moderateReview(text: ReviewText, ai: Ai | undefined, limits: RewriteLimits): Promise<ModeratedReview> {
  const first = await moderate(joinReviewText(text), ai);
  const unchanged: ModeratedReview = { moderation: first, text, original: null };
  if (!ai || !shouldRewrite(first.flags)) return unchanged;

  const rewritten = await rewriteOffensive(ai, text, first.flags, limits);
  if (!rewritten) return unchanged;

  const second = await moderate(joinReviewText(rewritten), ai);
  if (second.verdict === 'block') return unchanged;

  return { moderation: second, text: rewritten, original: text };
}

export type ReviewStatus = 'published' | 'pending' | 'rejected' | 'hidden';

/** Trạng thái lưu cho một bài đã qua kiểm duyệt (bài `block` không được lưu). */
export function statusFor(result: FullModeration): ReviewStatus {
  return result.verdict === 'ok' && result.aiChecked ? 'published' : 'pending';
}
