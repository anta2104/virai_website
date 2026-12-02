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
import {
  checkText,
  harsherTone,
  mergeFlags,
  verdictOf,
  type ModerationResult,
} from './rules';

export * from './rules';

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

export type ReviewStatus = 'published' | 'pending' | 'rejected' | 'hidden';

/** Trạng thái lưu cho một bài đã qua kiểm duyệt (bài `block` không được lưu). */
export function statusFor(result: FullModeration): ReviewStatus {
  return result.verdict === 'ok' && result.aiChecked ? 'published' : 'pending';
}
