/**
 * Hồ sơ và review: đọc, ghi, tính lại điểm.
 *
 * Mọi thay đổi trạng thái review đều đi qua `recomputeProfile` để điểm uy tín
 * và số review trên hồ sơ luôn khớp với những gì đang hiển thị.
 */
import { and, asc, desc, eq, gte, like, ne, or, sql } from 'drizzle-orm';
import type { DB } from './db';
import { exProfiles, reviews, users, type ExProfile, type Review, type User } from './db/schema';
import { newId, shortSuffix } from './ids';
import {
  cityKey,
  cleanCity,
  cleanSchool,
  cleanWorkplace,
  isFullName,
  mentionsFullName,
  parseName,
  slugStem,
  schoolKey,
  workplaceKey,
} from './names';
import { joinReviewText, moderate, moderateReview, statusFor, type Flag, type FullModeration, type ReviewStatus } from './moderation';
import { isValidPhoto } from './photo';
import { isPlus } from './plus';
import { SIMILAR_THRESHOLD, similarity } from './similar';
import { isVerified } from './verify';
import { CRITERIA, isValidRating, trustScore, type Ratings, type Tone } from './trust';

export const RELATIONSHIPS: Record<string, string> = {
  'nguoi-yeu': 'Người yêu',
  'vo-chong': 'Vợ / chồng cũ',
  'tim-hieu': 'Đang tìm hiểu',
};

export const DURATIONS: Record<string, string> = {
  'duoi-6-thang': 'Dưới 6 tháng',
  '6-12-thang': '6 tháng – 1 năm',
  '1-3-nam': '1 – 3 năm',
  'tren-3-nam': 'Trên 3 năm',
};

export const CONTENT_MIN = 80;
export const CONTENT_MAX = 2000;
export const PROS_MAX = 500;
/** Mỗi tài khoản viết tối đa bấy nhiêu review trong 24 giờ */
export const DAILY_LIMIT = 3;

const nowSeconds = () => Math.floor(Date.now() / 1000);

// ── Đọc form ──────────────────────────────────────────────────────────────────

export interface ReviewInput {
  /** Slug hồ sơ có sẵn; rỗng nếu tạo hồ sơ mới từ các trường bên dưới */
  profileSlug: string;
  name: string;
  birthYear: number;
  /** Quê quán (tỉnh thành) */
  hometown: string;
  /** Trường đã học — không bắt buộc */
  school: string;
  /** Nơi làm việc hiện tại — không bắt buộc, chỉ dùng để so trùng, không hiển thị */
  workplace: string;
  gender: string;
  anonymous: boolean;
  relationship: string;
  duration: string;
  endedYear: number | null;
  ratings: Partial<Ratings>;
  pros: string;
  content: string;
  /** Ảnh đã làm mờ ở trình duyệt (lưới màu dạng hex), rỗng nếu không đính kèm */
  photo: string;
  /** Người viết đã xem các hồ sơ gần giống và khẳng định đây là người khác */
  confirmNew: boolean;
  /** Người viết xác nhận đây là trải nghiệm của chính mình */
  confirmed: boolean;
}

function intOf(value: FormDataEntryValue | null): number {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function readReviewForm(form: FormData): ReviewInput {
  const ratings: Partial<Ratings> = {};
  for (const criterion of CRITERIA) {
    const value = intOf(form.get(`rating_${criterion.key}`));
    if (value) ratings[criterion.key] = value;
  }
  const endedYear = intOf(form.get('endedYear'));
  return {
    // Nút "Đúng, là người này" ở khối hồ sơ gần giống gửi kèm pickSlug
    profileSlug: String(form.get('pickSlug') || form.get('profileSlug') || '').trim(),
    name: String(form.get('name') ?? '').trim(),
    birthYear: intOf(form.get('birthYear')),
    hometown: String(form.get('hometown') ?? '').trim(),
    school: String(form.get('school') ?? '').trim(),
    workplace: String(form.get('workplace') ?? '').trim(),
    gender: String(form.get('gender') ?? '').trim(),
    anonymous: form.get('anonymous') !== 'no',
    relationship: String(form.get('relationship') ?? ''),
    duration: String(form.get('duration') ?? ''),
    endedYear: endedYear || null,
    ratings,
    pros: String(form.get('pros') ?? '').trim(),
    content: String(form.get('content') ?? '').trim(),
    photo: String(form.get('photo') ?? '').trim().toLowerCase(),
    confirmNew: form.get('confirmNew') === 'yes',
    confirmed: form.get('confirmed') === 'yes',
  };
}

/** Trả về lỗi đầu tiên của phần review (không gồm phần hồ sơ), hoặc null. */
const REWRITE_LIMITS = { contentMin: CONTENT_MIN, contentMax: CONTENT_MAX, prosMax: PROS_MAX };

export function validateReview(input: ReviewInput): string | null {
  const year = new Date().getFullYear();
  if (!RELATIONSHIPS[input.relationship]) return 'Bạn chọn giúp mối quan hệ giữa hai người.';
  if (!DURATIONS[input.duration]) return 'Bạn chọn giúp hai người đã quen nhau bao lâu.';
  if (input.endedYear !== null && (input.endedYear < 1990 || input.endedYear > year)) {
    return 'Năm kết thúc không hợp lệ.';
  }
  for (const criterion of CRITERIA) {
    if (!isValidRating(input.ratings[criterion.key])) {
      return `Bạn chưa chấm tiêu chí "${criterion.label}".`;
    }
  }
  if (input.content.length < CONTENT_MIN) {
    return `Phần trải nghiệm cần ít nhất ${CONTENT_MIN} ký tự — hãy kể một hai việc cụ thể.`;
  }
  if (input.content.length > CONTENT_MAX) return `Phần trải nghiệm dài tối đa ${CONTENT_MAX} ký tự.`;
  if (input.pros.length > PROS_MAX) return `Phần điểm tốt dài tối đa ${PROS_MAX} ký tự.`;
  if (!input.confirmed) return 'Bạn cần xác nhận đây là trải nghiệm của chính mình.';
  return null;
}

// ── Hồ sơ ─────────────────────────────────────────────────────────────────────

export type ProfileResult = { ok: true; profile: ExProfile } | { ok: false; error: string };

const FULL_NAME_MESSAGE =
  'Bài có nhắc nguyên họ tên của người được review. Trang công khai không hiện họ tên đầy đủ, nên bạn thay bằng "anh ấy", "cô ấy" hoặc tên gọi rồi gửi lại nhé.';

export const PROFILE_REMOVED_MESSAGE =
  'Hồ sơ này đã được gỡ theo yêu cầu nên không nhận review mới.';

/** Tìm hồ sơ trùng (tên + năm sinh + quê quán + trường) hoặc tạo mới. */
export async function ensureProfile(
  db: DB,
  input: Pick<ReviewInput, 'name' | 'birthYear' | 'hometown' | 'school' | 'workplace' | 'gender'>,
  userId: string,
): Promise<ProfileResult> {
  const name = parseName(input.name);
  if (!name || !isFullName(name)) {
    return {
      ok: false,
      error: 'Nhập đầy đủ họ và tên thật, chỉ gồm chữ cái, ví dụ "Nguyễn Văn Minh". Không dùng nick mạng xã hội.',
    };
  }

  const year = new Date().getFullYear();
  if (!input.birthYear) return { ok: false, error: 'Bạn cho biết năm sinh của người ấy để phân biệt với người trùng tên.' };
  if (input.birthYear < 1950 || input.birthYear > year - 18) {
    return { ok: false, error: 'Năm sinh không hợp lệ. Chỉ review người đã đủ 18 tuổi.' };
  }

  const hometown = cleanCity(input.hometown);
  if (!hometown) return { ok: false, error: 'Bạn cho biết quê quán (tỉnh thành) của người ấy, chỉ gồm chữ cái.' };
  const hometownKey = cityKey(hometown);

  const school = cleanSchool(input.school);
  if (school === null) return { ok: false, error: 'Tên trường không hợp lệ. Ví dụ: "Đại học Thương mại" hoặc "THPT Việt Đức".' };
  const schoolKeyValue = schoolKey(school);
  const workplace = cleanWorkplace(input.workplace);
  if (workplace === null) return { ok: false, error: 'Tên nơi làm việc không hợp lệ. Ví dụ: "FPT Software". Có thể để trống.' };
  const gender = ['nam', 'nu', 'khac'].includes(input.gender) ? input.gender : '';

  const identity = and(
    eq(exProfiles.nameKey, name.key),
    eq(exProfiles.birthYear, input.birthYear),
    eq(exProfiles.hometownKey, hometownKey),
    eq(exProfiles.schoolKey, schoolKeyValue),
  );

  const existing = await db.select().from(exProfiles).where(identity).get();
  if (existing) {
    if (existing.status !== 'active') return { ok: false, error: PROFILE_REMOVED_MESSAGE };
    return { ok: true, profile: existing };
  }

  const id = newId();
  await db
    .insert(exProfiles)
    .values({
      id,
      // Slug không chứa họ tên đầy đủ, để link hồ sơ không làm lộ tên
      slug: `${slugStem(name.key)}-${shortSuffix(6)}`,
      displayName: name.display,
      nameKey: name.key,
      birthYear: input.birthYear,
      hometown,
      hometownKey,
      school,
      schoolKey: schoolKeyValue,
      workplace,
      workplaceKey: workplaceKey(workplace),
      gender,
      createdBy: userId,
    })
    // Hai người cùng tạo một lúc: người sau dùng hồ sơ của người trước
    .onConflictDoNothing();

  const profile = await db.select().from(exProfiles).where(identity).get();
  if (!profile) return { ok: false, error: 'Không tạo được hồ sơ, bạn thử lại nhé.' };
  if (profile.status !== 'active') return { ok: false, error: PROFILE_REMOVED_MESSAGE };
  return { ok: true, profile };
}

export interface SimilarProfile {
  profile: ExProfile;
  /** 80-99 */
  percent: number;
}

/**
 * Hồ sơ đang hiển thị giống thông tin vừa nhập từ 80% trở lên (không tính hồ sơ
 * trùng khớp hoàn toàn — trường hợp đó `ensureProfile` tự dùng lại).
 */
export async function findSimilarProfiles(
  db: DB,
  input: Pick<ReviewInput, 'name' | 'birthYear' | 'hometown' | 'school' | 'workplace'>,
): Promise<SimilarProfile[]> {
  const name = parseName(input.name);
  const hometown = cleanCity(input.hometown);
  if (!name || !isFullName(name) || !hometown || !input.birthYear) return [];
  const identity = {
    nameKey: name.key,
    birthYear: input.birthYear,
    hometownKey: cityKey(hometown),
    schoolKey: schoolKey(cleanSchool(input.school) ?? ''),
    workplaceKey: workplaceKey(cleanWorkplace(input.workplace) ?? ''),
  };
  const givenName = name.key.split(' ').at(-1)!;

  // Ứng viên: cùng tên gọi, hoặc cùng năm sinh và quê (bắt trường hợp gõ nhầm tên)
  const candidates = await db
    .select()
    .from(exProfiles)
    .where(
      and(
        eq(exProfiles.status, 'active'),
        or(
          like(exProfiles.nameKey, `% ${givenName}`),
          and(eq(exProfiles.birthYear, identity.birthYear), eq(exProfiles.hometownKey, identity.hometownKey)),
        ),
      ),
    )
    .limit(300);

  return candidates
    .map((profile) => ({ profile, score: similarity(identity, profile) }))
    .filter((item) => item.score >= SIMILAR_THRESHOLD && item.score < 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((item) => ({ profile: item.profile, percent: Math.min(99, Math.round(item.score * 100)) }));
}

export async function getProfileBySlug(db: DB, slug: string): Promise<ExProfile | null> {
  if (!/^[a-z0-9-]{3,80}$/.test(slug)) return null;
  return (await db.select().from(exProfiles).where(eq(exProfiles.slug, slug)).get()) ?? null;
}

/**
 * Link hồ sơ kiểu cũ chứa họ tên đầy đủ ("dinh-quoc-hung-abc123"). Slug mới giữ
 * nguyên 6 ký tự đuôi, nên tìm lại được hồ sơ để chuyển hướng sang link mới.
 */
export async function getProfileByOldSlug(db: DB, slug: string): Promise<ExProfile | null> {
  const match = /^[a-z]+(?:-[a-z]+)+-([a-z0-9]{6})$/.exec(slug);
  if (!match) return null;
  return (await db.select().from(exProfiles).where(like(exProfiles.slug, `%-${match[1]}`)).get()) ?? null;
}

export interface ProfileQuery {
  name: string;
  birthYear?: number;
  hometown?: string;
  school?: string;
}

/**
 * Tìm hồ sơ theo họ tên, thu hẹp bằng năm sinh, quê quán, trường học.
 *
 * Chỉ khớp khi gõ đúng nguyên họ tên (không phân biệt dấu, hoa thường). Gõ mỗi
 * tên gọi thì không ra gì: người tra phải biết sẵn họ tên, trang không tự liệt
 * kê ai cả.
 */
export async function searchProfiles(db: DB, query: ProfileQuery, limit = 30): Promise<ExProfile[]> {
  const name = parseName(query.name);
  if (!name || !isFullName(name)) return [];

  const conditions = [
    eq(exProfiles.status, 'active'),
    sql`${exProfiles.reviewCount} > 0`,
    eq(exProfiles.nameKey, name.key),
  ];
  if (query.birthYear) conditions.push(eq(exProfiles.birthYear, query.birthYear));
  const hometownKey = query.hometown ? cityKey(query.hometown) : '';
  if (hometownKey) conditions.push(eq(exProfiles.hometownKey, hometownKey));
  const schoolKeyValue = query.school ? schoolKey(query.school) : '';
  // Trường gõ một phần cũng khớp: "thuong mai" khớp "dai hoc thuong mai"
  if (schoolKeyValue) conditions.push(like(exProfiles.schoolKey, `%${schoolKeyValue.replace(/[%_]/g, '')}%`));

  return db
    .select()
    .from(exProfiles)
    .where(and(...conditions))
    .orderBy(desc(exProfiles.reviewCount))
    .limit(limit);
}

// ── Điểm uy tín ───────────────────────────────────────────────────────────────

export function ratingsOf(review: Review): Ratings {
  return {
    respect: review.ratingRespect,
    honesty: review.ratingHonesty,
    loyalty: review.ratingLoyalty,
    communication: review.ratingCommunication,
    breakup: review.ratingBreakup,
  };
}

export function parseFlags(json: string): Flag[] {
  try {
    const value = JSON.parse(json) as unknown;
    return Array.isArray(value) ? (value as Flag[]) : [];
  } catch {
    return [];
  }
}

export interface WeightedReview {
  review: Review;
  /** Người viết có gói Plus: bài được tính nặng hơn trong điểm uy tín */
  plus: boolean;
}

async function publishedOf(db: DB, profileId: string): Promise<WeightedReview[]> {
  const rows = await db
    .select({ review: reviews, plusAt: users.plusAt })
    .from(reviews)
    .innerJoin(users, eq(users.id, reviews.userId))
    .where(and(eq(reviews.profileId, profileId), eq(reviews.status, 'published')))
    .orderBy(desc(reviews.createdAt));
  return rows.map((row) => ({ review: row.review, plus: Boolean(row.plusAt) }));
}

export function trustOf(published: WeightedReview[]) {
  return trustScore(
    published.map(({ review, plus }) => ({ ratings: ratingsOf(review), tone: review.tone as Tone, plus })),
  );
}

/** Tính lại điểm mọi hồ sơ mà tài khoản này có bài đang hiển thị (gọi khi tài khoản lên Plus). */
export async function recomputeForUser(db: DB, userId: string): Promise<void> {
  const rows = await db
    .select({ profileId: reviews.profileId })
    .from(reviews)
    .where(and(eq(reviews.userId, userId), eq(reviews.status, 'published')));
  for (const row of rows) await recomputeProfile(db, row.profileId);
}

/** Tính lại điểm và số review của hồ sơ từ các review đang hiển thị. */
export async function recomputeProfile(db: DB, profileId: string): Promise<void> {
  const trust = trustOf(await publishedOf(db, profileId));
  await db
    .update(exProfiles)
    .set({ score: trust.score, reviewCount: trust.count, updatedAt: nowSeconds() })
    .where(eq(exProfiles.id, profileId));
}

// ── Review ────────────────────────────────────────────────────────────────────

export interface PublicReview {
  review: Review;
  /** Tên người viết, hoặc null nếu ẩn danh */
  authorName: string | null;
  /** Người viết để tên và có gói Plus */
  authorPlus: boolean;
  /** Có gói Plus (kể cả khi ẩn danh) — chỉ dùng để tính điểm, không hiển thị */
  plus: boolean;
}

export async function listPublished(db: DB, profileId: string): Promise<PublicReview[]> {
  const rows = await db
    .select({ review: reviews, name: users.name, plusAt: users.plusAt })
    .from(reviews)
    .innerJoin(users, eq(users.id, reviews.userId))
    .where(and(eq(reviews.profileId, profileId), eq(reviews.status, 'published')))
    .orderBy(desc(reviews.createdAt))
    .limit(100);
  return rows.map((row) => ({
    review: row.review,
    authorName: row.review.anonymous ? null : row.name,
    authorPlus: !row.review.anonymous && Boolean(row.plusAt),
    plus: Boolean(row.plusAt),
  }));
}

export type SubmitResult =
  | {
      ok: true;
      review: Review;
      profile: ExProfile;
      status: ReviewStatus;
      moderation: FullModeration;
      /** AI đã viết lại các đoạn công kích trước khi lưu */
      rewritten: boolean;
    }
  | { ok: false; error: string; moderation?: FullModeration; similar?: SimilarProfile[] };

export async function submitReview(
  db: DB,
  ai: Ai | undefined,
  user: User,
  input: ReviewInput,
): Promise<SubmitResult> {
  if (!isVerified(user)) {
    return { ok: false, error: 'Bạn cần xác minh email trước khi viết review.' };
  }
  const invalid = validateReview(input);
  if (invalid) return { ok: false, error: invalid };
  if (input.photo) {
    if (!isPlus(user)) return { ok: false, error: 'Đính kèm ảnh là quyền của gói Plus.' };
    // Chỉ nhận đúng định dạng lưới màu đã làm mờ; không bao giờ nhận ảnh gốc
    if (!isValidPhoto(input.photo)) return { ok: false, error: 'Ảnh không hợp lệ. Bạn chọn lại ảnh nhé.' };
  }

  const recent = await db
    .select({ n: sql<number>`count(*)` })
    .from(reviews)
    .where(and(eq(reviews.userId, user.id), gte(reviews.createdAt, nowSeconds() - 86400)))
    .get();
  if (Number(recent?.n ?? 0) >= DAILY_LIMIT) {
    return { ok: false, error: `Mỗi tài khoản viết tối đa ${DAILY_LIMIT} review trong 24 giờ. Bạn quay lại sau nhé.` };
  }

  // Sắp tạo hồ sơ mới: hỏi lại nếu đã có hồ sơ gần giống
  if (!input.profileSlug && !input.confirmNew) {
    const similar = await findSimilarProfiles(db, input);
    if (similar.length > 0) {
      return {
        ok: false,
        error: 'Đã có hồ sơ gần giống người bạn vừa nhập. Bạn xem có phải cùng một người không nhé — bài của bạn chưa mất.',
        similar,
      };
    }
  }

  const writtenText = joinReviewText({ pros: input.pros, content: input.content });

  // Kiểm duyệt trước khi chạm vào hồ sơ: bài bị chặn thì không để lại dấu vết gì
  // Bài có lời lẽ công kích được AI viết lại đúng các đoạn đó; bản gốc lưu riêng
  const moderated = await moderateReview({ pros: input.pros, content: input.content }, ai, REWRITE_LIMITS);
  const { moderation } = moderated;
  if (moderation.verdict === 'block') {
    return {
      ok: false,
      error: 'Bài chưa gửi được vì có nội dung vi phạm quy tắc. Bạn sửa các chỗ được đánh dấu bên dưới rồi gửi lại nhé.',
      moderation,
    };
  }

  let profile: ExProfile;
  if (input.profileSlug) {
    const found = await getProfileBySlug(db, input.profileSlug);
    if (!found) return { ok: false, error: 'Không tìm thấy hồ sơ này.' };
    if (found.status !== 'active') return { ok: false, error: PROFILE_REMOVED_MESSAGE };
    if (mentionsFullName(writtenText, found.nameKey)) return { ok: false, error: FULL_NAME_MESSAGE };
    profile = found;
    // Hồ sơ chưa có nơi làm việc thì bổ sung, để lần so trùng sau chính xác hơn
    const workplace = cleanWorkplace(input.workplace);
    if (workplace && !found.workplace) {
      await db
        .update(exProfiles)
        .set({ workplace, workplaceKey: workplaceKey(workplace) })
        .where(eq(exProfiles.id, found.id));
    }
  } else {
    // Kiểm trước khi tạo hồ sơ: bài bị trả về thì không để lại hồ sơ rỗng
    const typed = parseName(input.name);
    if (typed && mentionsFullName(writtenText, typed.key)) return { ok: false, error: FULL_NAME_MESSAGE };
    const ensured = await ensureProfile(db, input, user.id);
    if (!ensured.ok) return { ok: false, error: ensured.error };
    profile = ensured.profile;
  }

  const duplicate = await db
    .select({ id: reviews.id })
    .from(reviews)
    .where(and(eq(reviews.profileId, profile.id), eq(reviews.userId, user.id)))
    .get();
  if (duplicate) {
    return {
      ok: false,
      error: 'Bạn đã viết review cho hồ sơ này rồi. Muốn viết lại thì xoá bài cũ ở trang "Review của tôi".',
    };
  }

  const ratings = input.ratings as Ratings;
  const status = statusFor(moderation);
  const id = newId();
  await db.insert(reviews).values({
    id,
    profileId: profile.id,
    userId: user.id,
    anonymous: input.anonymous ? 1 : 0,
    relationship: input.relationship,
    duration: input.duration,
    endedYear: input.endedYear,
    ratingRespect: ratings.respect,
    ratingHonesty: ratings.honesty,
    ratingLoyalty: ratings.loyalty,
    ratingCommunication: ratings.communication,
    ratingBreakup: ratings.breakup,
    pros: moderated.text.pros,
    content: moderated.text.content,
    originalPros: moderated.original ? moderated.original.pros : null,
    originalContent: moderated.original ? moderated.original.content : null,
    photo: input.photo || null,
    status,
    tone: moderation.tone,
    flags: JSON.stringify(moderation.flags),
    aiChecked: moderation.aiChecked ? 1 : 0,
  });

  if (status === 'published') await recomputeProfile(db, profile.id);

  const review = (await db.select().from(reviews).where(eq(reviews.id, id)).get())!;
  return { ok: true, review, profile, status, moderation, rewritten: Boolean(moderated.original) };
}

export interface QueueResult {
  /** Số bài AI đã chấm xong trong lượt này */
  processed: number;
  published: number;
  /** Số bài còn chờ AI sau lượt này */
  remaining: number;
  /** AI không trả lời (hết hạn mức hoặc lỗi) nên dừng sớm */
  stopped: boolean;
}

const waitingForAi = and(eq(reviews.status, 'pending'), eq(reviews.aiChecked, 0));

export async function countAiQueue(db: DB): Promise<number> {
  const row = await db.select({ total: sql<number>`count(*)` }).from(reviews).where(waitingForAi).get();
  return row?.total ?? 0;
}

/**
 * Hàng đợi chấm lại bằng AI. Bài vào hàng đợi khi lúc gửi AI không chạy được
 * (hết hạn mức ngày, quá tải, lỗi). Thứ tự: tài khoản Plus trước, rồi bài cũ
 * trước. AI vẫn chưa chạy được thì dừng ngay để không đốt request.
 */
export async function processAiQueue(db: DB, ai: Ai | undefined, limit = 5): Promise<QueueResult> {
  const rows = await db
    .select({ review: reviews })
    .from(reviews)
    .innerJoin(users, eq(users.id, reviews.userId))
    .where(waitingForAi)
    .orderBy(sql`${users.plusAt} is null`, asc(reviews.createdAt))
    .limit(limit);

  const result: QueueResult = { processed: 0, published: 0, remaining: 0, stopped: false };
  for (const { review } of rows) {
    // Bài đã từng được viết lại thì không viết lại lần nữa, để bản gốc lưu lại luôn là lời người viết
    const moderated = review.originalContent
      ? { moderation: await moderate(joinReviewText(review), ai), text: review, original: null }
      : await moderateReview({ pros: review.pros, content: review.content }, ai, REWRITE_LIMITS);
    const { moderation } = moderated;
    if (!moderation.aiChecked) {
      result.stopped = true;
      break;
    }
    // Bài AI thấy có vấn đề (kể cả mức chặn) ở lại chờ admin xem, không tự xoá
    const status: ReviewStatus = moderation.verdict === 'ok' ? 'published' : 'pending';
    await db
      .update(reviews)
      .set({
        status,
        tone: moderation.tone,
        flags: JSON.stringify(moderation.flags),
        aiChecked: 1,
        ...(moderated.original
          ? {
              pros: moderated.text.pros,
              content: moderated.text.content,
              originalPros: moderated.original.pros,
              originalContent: moderated.original.content,
            }
          : {}),
      })
      .where(eq(reviews.id, review.id));
    result.processed++;
    if (status === 'published') {
      result.published++;
      await recomputeProfile(db, review.profileId);
    }
  }
  result.remaining = await countAiQueue(db);
  return result;
}

export interface OwnReview {
  review: Review;
  profile: ExProfile;
}

export async function myReviews(db: DB, userId: string): Promise<OwnReview[]> {
  return db
    .select({ review: reviews, profile: exProfiles })
    .from(reviews)
    .innerJoin(exProfiles, eq(exProfiles.id, reviews.profileId))
    .where(eq(reviews.userId, userId))
    .orderBy(desc(reviews.createdAt));
}

/** Người viết tự xoá bài của mình. Trả false nếu bài không thuộc về họ. */
export async function deleteOwnReview(db: DB, reviewId: string, userId: string): Promise<boolean> {
  const review = await db
    .select()
    .from(reviews)
    .where(and(eq(reviews.id, reviewId), eq(reviews.userId, userId)))
    .get();
  if (!review) return false;
  await db.delete(reviews).where(eq(reviews.id, review.id));
  await recomputeProfile(db, review.profileId);
  return true;
}

// ── Quản trị ──────────────────────────────────────────────────────────────────

export interface AdminReview {
  review: Review;
  profile: ExProfile;
  authorName: string;
  authorEmail: string;
}

export async function reviewsByStatus(db: DB, status: ReviewStatus, limit = 100): Promise<AdminReview[]> {
  return db
    .select({ review: reviews, profile: exProfiles, authorName: users.name, authorEmail: users.email })
    .from(reviews)
    .innerJoin(exProfiles, eq(exProfiles.id, reviews.profileId))
    .innerJoin(users, eq(users.id, reviews.userId))
    .where(eq(reviews.status, status))
    .orderBy(desc(reviews.createdAt))
    .limit(limit);
}

export async function setReviewStatus(
  db: DB,
  reviewId: string,
  status: ReviewStatus,
  note: string | null = null,
): Promise<boolean> {
  const review = await db.select().from(reviews).where(eq(reviews.id, reviewId)).get();
  if (!review) return false;
  await db
    .update(reviews)
    .set({ status, adminNote: note || review.adminNote, updatedAt: nowSeconds() })
    .where(eq(reviews.id, reviewId));
  await recomputeProfile(db, review.profileId);
  return true;
}

/** Ẩn hoặc mở lại cả hồ sơ. Hồ sơ ẩn trả 404 và không nhận review mới. */
export async function setProfileStatus(
  db: DB,
  profileId: string,
  status: 'active' | 'hidden',
  reason: string | null = null,
): Promise<void> {
  await db
    .update(exProfiles)
    .set({ status, hiddenReason: status === 'hidden' ? reason : null, updatedAt: nowSeconds() })
    .where(eq(exProfiles.id, profileId));
}

export async function adminProfiles(db: DB, limit = 200): Promise<ExProfile[]> {
  return db.select().from(exProfiles).orderBy(desc(exProfiles.updatedAt)).limit(limit);
}

export async function siteStats(db: DB) {
  const count = async (query: Promise<{ n: number } | undefined>) => Number((await query)?.n ?? 0);
  const n = sql<number>`count(*)`;
  const [profiles, published, pending, userCount] = await Promise.all([
    count(db.select({ n }).from(exProfiles).where(ne(exProfiles.status, 'hidden')).get()),
    count(db.select({ n }).from(reviews).where(eq(reviews.status, 'published')).get()),
    count(db.select({ n }).from(reviews).where(eq(reviews.status, 'pending')).get()),
    count(db.select({ n }).from(users).get()),
  ]);
  return { profiles, published, pending, users: userCount };
}
