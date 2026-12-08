/**
 * Báo cáo vi phạm và yêu cầu gỡ hồ sơ.
 *
 * Ai cũng gửi được, không cần đăng nhập — người bị review thường không có tài
 * khoản. Vì thế báo cáo ẩn danh không tự động ẩn được bài (ai cũng bấm được ba
 * lần); chỉ báo cáo từ tài khoản khác nhau mới kích hoạt việc tạm ẩn chờ admin.
 */
import { and, desc, eq, gte, isNotNull, sql } from 'drizzle-orm';
import type { DB } from './db';
import {
  centerReports as reports,
  centerReviews as reviews,
  centers,
  type Center,
  type CenterReport as Report,
  type CenterReview as Review,
} from './db/schema';
import { newId } from './ids';
import { validateEmail } from './auth';
import { setCenterStatus, setReviewStatus } from './centers';

export const REPORT_REASONS: Record<string, string> = {
  'dai-dien': 'Tôi đại diện trung tâm — muốn phản hồi hoặc yêu cầu gỡ',
  'sai-thong-tin': 'Thông tin cơ sở sai (địa chỉ, tên, đã đóng cửa)',
  'xuc-pham': 'Xúc phạm, miệt thị',
  'lo-thong-tin': 'Lộ thông tin cá nhân',
  'sai-su-that': 'Nội dung sai sự thật',
  'gia-mao': 'Review giả: tự khen, hoặc đối thủ viết để chê',
  khac: 'Lý do khác',
};

export const DETAIL_MAX = 1000;
/** Số tài khoản khác nhau báo cáo thì bài bị tạm ẩn chờ admin */
export const AUTO_HIDE_THRESHOLD = 3;
const DAILY_LIMIT_PER_USER = 10;

const nowSeconds = () => Math.floor(Date.now() / 1000);

export interface ReportInput {
  centerId: string;
  reviewId: string | null;
  reason: string;
  detail: string;
  contactEmail: string;
  userId: string | null;
}

export type ReportResult = { ok: true; autoHidden: boolean } | { ok: false; error: string };

export async function createReport(db: DB, input: ReportInput): Promise<ReportResult> {
  if (!REPORT_REASONS[input.reason]) return { ok: false, error: 'Bạn chọn giúp một lý do.' };
  if (input.detail.length > DETAIL_MAX) return { ok: false, error: `Phần mô tả dài tối đa ${DETAIL_MAX} ký tự.` };
  if (input.reason === 'dai-dien' && !input.contactEmail) {
    return { ok: false, error: 'Yêu cầu của đại diện trung tâm cần một email để chúng tôi liên hệ xác minh.' };
  }
  if (input.contactEmail) {
    const emailError = validateEmail(input.contactEmail);
    if (emailError) return { ok: false, error: emailError };
  }

  if (input.userId) {
    const recent = await db
      .select({ n: sql<number>`count(*)` })
      .from(reports)
      .where(and(eq(reports.userId, input.userId), gte(reports.createdAt, nowSeconds() - 86400)))
      .get();
    if (Number(recent?.n ?? 0) >= DAILY_LIMIT_PER_USER) {
      return { ok: false, error: 'Bạn đã gửi nhiều báo cáo hôm nay. Chúng tôi sẽ xử lý các báo cáo trước đã.' };
    }
  }

  await db.insert(reports).values({
    id: newId(),
    centerId: input.centerId,
    reviewId: input.reviewId,
    reason: input.reason,
    detail: input.detail,
    contactEmail: input.contactEmail || null,
    userId: input.userId,
  });

  let autoHidden = false;
  if (input.reviewId && input.userId) {
    const reporters = await db
      .select({ n: sql<number>`count(distinct ${reports.userId})` })
      .from(reports)
      .where(and(eq(reports.reviewId, input.reviewId), eq(reports.status, 'open'), isNotNull(reports.userId)))
      .get();
    if (Number(reporters?.n ?? 0) >= AUTO_HIDE_THRESHOLD) {
      const review = await db.select().from(reviews).where(eq(reviews.id, input.reviewId)).get();
      if (review?.status === 'published') {
        await setReviewStatus(db, review.id, 'pending', 'Tạm ẩn tự động vì nhiều báo cáo');
        autoHidden = true;
      }
    }
  }
  return { ok: true, autoHidden };
}

export interface AdminReport {
  report: Report;
  center: Center;
  review: Review | null;
}

export async function openReports(db: DB, limit = 100): Promise<AdminReport[]> {
  return db
    .select({ report: reports, center: centers, review: reviews })
    .from(reports)
    .innerJoin(centers, eq(centers.id, reports.centerId))
    .leftJoin(reviews, eq(reviews.id, reports.reviewId))
    .where(eq(reports.status, 'open'))
    // Yêu cầu gỡ hồ sơ lên đầu
    .orderBy(sql`(${reports.reason} = 'dai-dien') desc`, desc(reports.createdAt))
    .limit(limit);
}

export async function countOpenReports(db: DB): Promise<number> {
  const row = await db.select({ n: sql<number>`count(*)` }).from(reports).where(eq(reports.status, 'open')).get();
  return Number(row?.n ?? 0);
}

export type ReportAction = 'dismiss' | 'hide-review' | 'hide-center';

/** Xử lý một báo cáo. Trả false nếu báo cáo không còn mở. */
export async function resolveReport(db: DB, reportId: string, action: ReportAction): Promise<boolean> {
  const report = await db.select().from(reports).where(eq(reports.id, reportId)).get();
  if (!report || report.status !== 'open') return false;
  if (action === 'hide-review' && !report.reviewId) return false;

  let resolution = 'Giữ nguyên nội dung';
  if (action === 'hide-review') {
    if (!report.reviewId) return false;
    await setReviewStatus(db, report.reviewId, 'hidden', `Ẩn theo báo cáo: ${REPORT_REASONS[report.reason] ?? report.reason}`);
    resolution = 'Đã ẩn review';
  } else if (action === 'hide-center') {
    await setCenterStatus(db, report.centerId, 'hidden', REPORT_REASONS[report.reason] ?? report.reason);
    resolution = 'Đã gỡ cơ sở';
  }

  const closing = { status: action === 'dismiss' ? 'dismissed' : 'resolved', resolution, resolvedAt: nowSeconds() };
  if (action === 'dismiss') {
    await db.update(reports).set(closing).where(eq(reports.id, reportId));
  } else {
    // Đóng luôn các báo cáo khác về cùng đối tượng — chúng đã được giải quyết
    const sameTarget =
      action === 'hide-center'
        ? eq(reports.centerId, report.centerId)
        : eq(reports.reviewId, report.reviewId!);
    await db.update(reports).set(closing).where(and(eq(reports.status, 'open'), sameTarget));
  }
  return true;
}
