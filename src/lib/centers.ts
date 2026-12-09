/**
 * Cơ sở đào tạo và review của học viên.
 *
 * Đơn vị được review là CƠ SỞ (một địa chỉ cụ thể), không phải thương hiệu:
 * cùng tên nhưng khác địa chỉ là hai trang riêng, vì chất lượng mỗi cơ sở khác nhau.
 */
import { and, asc, desc, eq, gte, isNotNull, ne, sql, type SQL } from 'drizzle-orm';
import type { DB } from './db';
import { centerReviews, centers, users, type Center, type CenterReview, type User } from './db/schema';
import { newId, shortSuffix } from './ids';
import {
  checkText,
  joinReviewText,
  moderate,
  moderateReview,
  statusFor,
  type Flag,
  type FullModeration,
  type ReviewStatus,
} from './moderation';
import { shortName, stripDiacritics } from './names';
import { isVerified } from './verify';
import { CRITERIA, isValidRating, trustScore, type Ratings, type Tone } from './trust';

// ── Danh mục ───────────────────────────────────────────────────────────────────

export const CATEGORIES = {
  'lai-xe': {
    label: 'Trung tâm dạy lái xe',
    short: 'Lái xe',
    blurb: 'Học phí trọn gói, số giờ thực hành thật, phí phát sinh ngoài hợp đồng.',
    coursePlaceholder: 'Ví dụ: Lái xe hạng B số tự động',
  },
  'tieng-anh': {
    label: 'Trung tâm tiếng Anh',
    short: 'Tiếng Anh',
    blurb: 'Sĩ số lớp, giáo viên, cam kết đầu ra IELTS/TOEIC có đúng như tư vấn.',
    coursePlaceholder: 'Ví dụ: IELTS mục tiêu 6.5',
  },
  'day-nghe': {
    label: 'Trung tâm dạy nghề',
    short: 'Dạy nghề',
    blurb: 'Thời lượng thực hành, thiết bị, chứng chỉ và việc làm sau khoá học.',
    coursePlaceholder: 'Ví dụ: Sửa chữa điện lạnh 3 tháng',
  },
  'luyen-thi': {
    label: 'Trung tâm bồi dưỡng văn hoá và luyện thi',
    short: 'Luyện thi',
    blurb: 'Sĩ số lớp, giáo viên, tài liệu, kết quả thi có đúng như quảng cáo.',
    coursePlaceholder: 'Ví dụ: Luyện thi vào lớp 10 môn Toán',
  },
} as const;

export type CategoryKey = keyof typeof CATEGORIES;
export const CATEGORY_KEYS = Object.keys(CATEGORIES) as CategoryKey[];

export const CITIES = {
  'ho-chi-minh': 'TP. Hồ Chí Minh',
  'ha-noi': 'Hà Nội',
  'da-nang': 'Đà Nẵng',
  'hai-phong': 'Hải Phòng',
} as const;

export type CityKey = keyof typeof CITIES;

/** Tên ngắn cho chỗ chật (thẻ ngành, chip): "TP.HCM". */
export const CITY_SHORT: Record<CityKey, string> = {
  'ho-chi-minh': 'TP.HCM',
  'ha-noi': 'Hà Nội',
  'da-nang': 'Đà Nẵng',
  'hai-phong': 'Hải Phòng',
};

/** "TP. Hồ Chí Minh, Hà Nội, Đà Nẵng và Hải Phòng" — dùng trong câu mô tả. */
export const CITY_LIST_TEXT = (() => {
  const names = Object.values(CITIES) as string[];
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} và ${names[names.length - 1]}` : names[0];
})();
export const CITY_KEYS = Object.keys(CITIES) as CityKey[];

export const isCategory = (value: string): value is CategoryKey => value in CATEGORIES;
export const isCity = (value: string): value is CityKey => value in CITIES;

export const CONTENT_MIN = 80;
export const CONTENT_MAX = 2000;
export const PROS_MAX = 500;
export const COURSE_MAX = 80;
export const TEACHER_MAX = 40;
/** Giới hạn số review mỗi tài khoản trong 24 giờ */
export const DAILY_LIMIT = 3;
export const PAGE_SIZE = 20;

const REWRITE_LIMITS = { contentMin: CONTENT_MIN, contentMax: CONTENT_MAX, prosMax: PROS_MAX };
const nowSeconds = () => Math.floor(Date.now() / 1000);

// ── Chuẩn hoá ──────────────────────────────────────────────────────────────────

/** Bỏ dấu, viết thường, chỉ giữ chữ và số cách nhau một dấu cách. Dùng để tìm và so trùng. */
export function textKey(raw: string): string {
  return stripDiacritics(raw)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function clean(raw: string, max: number): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, max);
}

/** "Trung tâm Anh ngữ ABC", "Quận 3" → "trung-tam-anh-ngu-abc-quan-3-x7k2mq" */
export function centerSlug(brand: string, place: string): string {
  const stem = textKey(`${brand} ${place}`).replace(/ /g, '-').slice(0, 70).replace(/-+$/, '');
  return `${stem || 'trung-tam'}-${shortSuffix(6)}`;
}

export function centerPath(slug: string): string {
  return `/trung-tam/${slug}`;
}

export function centerTitle(center: Pick<Center, 'brand' | 'branchName'>): string {
  return center.branchName ? `${center.brand} – ${center.branchName}` : center.brand;
}

/** Dòng địa bàn ngắn cho thẻ danh sách: "Quận 3 · TP. Hồ Chí Minh". */
export function centerPlace(center: Pick<Center, 'district' | 'city'>): string {
  const city = isCity(center.city) ? CITIES[center.city] : center.city;
  return center.district ? `${center.district} · ${city}` : city;
}

/** Tên giáo viên trên trang công khai: "Nguyễn Văn Minh" → "Minh N.", "Minh" giữ nguyên. */
export function teacherLabel(teacher: string): string {
  return shortName(teacher.replace(/^(thầy|cô|thay|co|mr|ms|mrs)\.?\s+/i, ''));
}

export function formatTuition(amount: number | null): string | null {
  if (!amount) return null;
  return `${amount.toLocaleString('vi-VN')} đ`;
}

// ── Tra cứu ────────────────────────────────────────────────────────────────────

export const SORTS = {
  'nhieu-review': 'Nhiều review nhất',
  diem: 'Điểm cao nhất',
  'diem-thap': 'Điểm thấp nhất',
  moi: 'Mới có review',
  ten: 'Tên A → Z',
} as const;
export type SortKey = keyof typeof SORTS;
export const isSort = (value: string): value is SortKey => value in SORTS;

export interface CenterQuery {
  q?: string;
  category?: string;
  city?: string;
  district?: string;
  sort?: string;
  page?: number;
}

function browseFilter(query: CenterQuery): SQL {
  const conditions: SQL[] = [eq(centers.status, 'active')];
  if (query.category && isCategory(query.category)) conditions.push(eq(centers.category, query.category));
  if (query.city && isCity(query.city)) conditions.push(eq(centers.city, query.city));
  if (query.district) conditions.push(eq(centers.district, query.district));
  // Mỗi từ phải xuất hiện trong tên hoặc địa chỉ; từ đã qua textKey nên chỉ còn a-z0-9
  for (const token of textKey(query.q ?? '').split(' ').filter(Boolean).slice(0, 6)) {
    conditions.push(sql`(${centers.brandKey} || ' ' || ${centers.addressKey}) like ${`%${token}%`}`);
  }
  return and(...conditions)!;
}

function orderOf(sort: string | undefined): SQL[] {
  switch (sort) {
    case 'diem':
      return [sql`${centers.score} is null`, desc(centers.score), desc(centers.reviewCount)];
    case 'diem-thap':
      return [sql`${centers.score} is null`, asc(centers.score), desc(centers.reviewCount)];
    case 'moi':
      // Cơ sở chưa có review thì nơi có logo (thông tin đầy đủ hơn) đứng trước
      return [sql`${centers.lastReviewAt} is null`, desc(centers.lastReviewAt), sql`${centers.logo} = ''`, asc(centers.brandKey)];
    case 'ten':
      return [asc(centers.brandKey), asc(centers.addressKey)];
    default:
      return [desc(centers.reviewCount), sql`${centers.logo} = ''`, asc(centers.brandKey), asc(centers.addressKey)];
  }
}

export interface CenterPage {
  rows: Center[];
  total: number;
  page: number;
  pages: number;
}

export async function searchCenters(db: DB, query: CenterQuery): Promise<CenterPage> {
  const where = browseFilter(query);
  const counted = await db.select({ n: sql<number>`count(*)` }).from(centers).where(where).get();
  const total = Number(counted?.n ?? 0);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(query.page ?? 1) || 1), pages);
  const rows = await db
    .select()
    .from(centers)
    .where(where)
    .orderBy(...orderOf(query.sort))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  return { rows, total, page, pages };
}

/** Các quận/huyện có cơ sở, để dựng bộ lọc. */
export async function districtsOf(db: DB, city: string, category?: string): Promise<string[]> {
  if (!isCity(city)) return [];
  const conditions: SQL[] = [eq(centers.status, 'active'), eq(centers.city, city), ne(centers.district, '')];
  if (category && isCategory(category)) conditions.push(eq(centers.category, category));
  const rows = await db
    .selectDistinct({ district: centers.district })
    .from(centers)
    .where(and(...conditions))
    .orderBy(asc(centers.district))
    .limit(80);
  return rows.map((row) => row.district);
}

export async function getCenterBySlug(db: DB, slug: string): Promise<Center | null> {
  if (!slug) return null;
  return (await db.select().from(centers).where(eq(centers.slug, slug)).get()) ?? null;
}

/** Các cơ sở khác cùng thương hiệu. */
export async function siblingCenters(db: DB, center: Center, limit = 12): Promise<Center[]> {
  return db
    .select()
    .from(centers)
    .where(and(eq(centers.brandKey, center.brandKey), eq(centers.status, 'active'), ne(centers.id, center.id)))
    .orderBy(desc(centers.reviewCount), asc(centers.addressKey))
    .limit(limit);
}

export type CountTable = Record<CategoryKey, Record<CityKey, number>>;

export async function categoryCounts(db: DB): Promise<CountTable> {
  const table = Object.fromEntries(
    CATEGORY_KEYS.map((category) => [category, Object.fromEntries(CITY_KEYS.map((city) => [city, 0]))]),
  ) as CountTable;
  const rows = await db
    .select({ category: centers.category, city: centers.city, n: sql<number>`count(*)` })
    .from(centers)
    .where(eq(centers.status, 'active'))
    .groupBy(centers.category, centers.city);
  for (const row of rows) {
    if (isCategory(row.category) && isCity(row.city)) table[row.category][row.city] = Number(row.n);
  }
  return table;
}

/** Danh sách nổi bật ở trang chủ. Chỉ lấy cơ sở đã có review để điểm có nghĩa. */
export async function featuredCenters(db: DB, kind: 'top' | 'can-nhac' | 'moi', limit = 6): Promise<Center[]> {
  const reviewed = and(eq(centers.status, 'active'), isNotNull(centers.score));
  if (kind === 'moi') {
    return db.select().from(centers).where(reviewed).orderBy(desc(centers.lastReviewAt)).limit(limit);
  }
  if (kind === 'top') {
    return db
      .select()
      .from(centers)
      .where(and(reviewed, gte(centers.score, 60)))
      .orderBy(desc(centers.score), desc(centers.reviewCount))
      .limit(limit);
  }
  return db
    .select()
    .from(centers)
    .where(and(reviewed, sql`${centers.score} < 40`))
    .orderBy(asc(centers.score), desc(centers.reviewCount))
    .limit(limit);
}

// ── Người dùng thêm cơ sở ──────────────────────────────────────────────────────

export interface CenterInput {
  brand: string;
  branchName: string;
  category: string;
  city: string;
  district: string;
  address: string;
  website: string;
}

export function readCenterForm(form: FormData): CenterInput {
  const field = (name: string) => String(form.get(name) ?? '').trim();
  return {
    brand: field('brand'),
    branchName: field('branchName'),
    category: field('category'),
    city: field('city'),
    district: field('district'),
    address: field('address'),
    website: field('website'),
  };
}

export type CenterResult = { ok: true; center: Center; existed: boolean } | { ok: false; error: string };

/**
 * Người dùng đề xuất một cơ sở chưa có. Cơ sở mới ở trạng thái chờ duyệt: chưa
 * hiện trong tra cứu cho tới khi admin xác nhận nó có thật.
 */
export async function proposeCenter(db: DB, user: User, input: CenterInput): Promise<CenterResult> {
  if (!isVerified(user)) return { ok: false, error: 'Bạn cần xác minh email trước khi thêm trung tâm.' };
  const brand = clean(input.brand, 120);
  const address = clean(input.address, 200);
  if (brand.length < 3) return { ok: false, error: 'Nhập tên trung tâm, ít nhất 3 ký tự.' };
  if (!isCategory(input.category)) return { ok: false, error: 'Bạn chọn giúp loại trung tâm.' };
  if (!isCity(input.city)) return { ok: false, error: `Hiện chỉ nhận trung tâm ở ${CITY_LIST_TEXT}.` };
  if (address.length < 8) return { ok: false, error: 'Nhập địa chỉ cơ sở: số nhà, đường, phường/quận.' };
  const website = clean(input.website, 200);
  if (website && !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(website)) {
    return { ok: false, error: 'Website phải bắt đầu bằng http:// hoặc https://.' };
  }
  for (const value of [brand, address, input.branchName, input.district]) {
    if (checkText(value).verdict === 'block') return { ok: false, error: 'Thông tin trung tâm có từ ngữ không phù hợp.' };
  }

  const brandKey = textKey(brand);
  const addressKey = textKey(address);
  const existing = await db
    .select()
    .from(centers)
    .where(and(eq(centers.brandKey, brandKey), eq(centers.addressKey, addressKey), eq(centers.category, input.category)))
    .get();
  if (existing) {
    if (existing.status === 'hidden') return { ok: false, error: 'Cơ sở này đã bị gỡ khỏi trang.' };
    return { ok: true, center: existing, existed: true };
  }

  const today = await db
    .select({ n: sql<number>`count(*)` })
    .from(centers)
    .where(and(eq(centers.createdBy, user.id), gte(centers.createdAt, nowSeconds() - 86400)))
    .get();
  if (Number(today?.n ?? 0) >= 5) return { ok: false, error: 'Mỗi tài khoản thêm tối đa 5 cơ sở trong 24 giờ.' };

  const id = newId();
  const district = clean(input.district, 60);
  await db.insert(centers).values({
    id,
    slug: centerSlug(brand, district || input.city),
    brand,
    brandKey,
    branchName: clean(input.branchName, 80),
    category: input.category,
    city: input.city,
    district,
    address,
    addressKey,
    website,
    origin: 'user',
    status: 'pending',
    createdBy: user.id,
  });
  const center = (await db.select().from(centers).where(eq(centers.id, id)).get())!;
  return { ok: true, center, existed: false };
}

// ── Review ─────────────────────────────────────────────────────────────────────

export interface ReviewInput {
  centerSlug: string;
  anonymous: boolean;
  course: string;
  teacher: string;
  studiedYear: number | null;
  tuition: number | null;
  ratings: Partial<Ratings>;
  pros: string;
  content: string;
  confirmed: boolean;
}

function intOf(value: FormDataEntryValue | null): number {
  const parsed = Number.parseInt(String(value ?? '').replace(/[^\d-]/g, ''), 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function readReviewForm(form: FormData): ReviewInput {
  const ratings: Partial<Ratings> = {};
  for (const criterion of CRITERIA) {
    const value = intOf(form.get(`rating_${criterion.key}`));
    if (value) ratings[criterion.key] = value;
  }
  return {
    centerSlug: String(form.get('centerSlug') ?? '').trim(),
    anonymous: form.get('anonymous') !== 'no',
    course: clean(String(form.get('course') ?? ''), COURSE_MAX + 1),
    teacher: clean(String(form.get('teacher') ?? ''), TEACHER_MAX + 1),
    studiedYear: intOf(form.get('studiedYear')) || null,
    tuition: intOf(form.get('tuition')) || null,
    ratings,
    pros: String(form.get('pros') ?? '').trim(),
    content: String(form.get('content') ?? '').trim(),
    confirmed: form.get('confirmed') === 'yes',
  };
}

export function validateReview(input: ReviewInput): string | null {
  const year = new Date().getFullYear();
  if (input.course.length < 2) return 'Bạn cho biết đã học khoá nào ở đây.';
  if (input.course.length > COURSE_MAX) return `Tên khoá học dài tối đa ${COURSE_MAX} ký tự.`;
  if (input.teacher.length > TEACHER_MAX) return `Tên giáo viên dài tối đa ${TEACHER_MAX} ký tự.`;
  if (input.teacher && !/^[\p{L}\s.]+$/u.test(input.teacher)) return 'Tên giáo viên chỉ gồm chữ cái.';
  if (input.studiedYear !== null && (input.studiedYear < 2000 || input.studiedYear > year)) {
    return 'Năm học không hợp lệ.';
  }
  if (input.tuition !== null && (input.tuition < 0 || input.tuition > 2_000_000_000)) {
    return 'Học phí không hợp lệ. Nhập số tiền bằng đồng, ví dụ 18000000.';
  }
  for (const criterion of CRITERIA) {
    if (!isValidRating(input.ratings[criterion.key])) return `Bạn chưa chấm tiêu chí "${criterion.label}".`;
  }
  if (input.content.length < CONTENT_MIN) {
    return `Phần trải nghiệm cần ít nhất ${CONTENT_MIN} ký tự — hãy kể một hai việc cụ thể.`;
  }
  if (input.content.length > CONTENT_MAX) return `Phần trải nghiệm dài tối đa ${CONTENT_MAX} ký tự.`;
  if (input.pros.length > PROS_MAX) return `Phần điểm tốt dài tối đa ${PROS_MAX} ký tự.`;
  if (!input.confirmed) return 'Bạn cần xác nhận mình đã thật sự học ở cơ sở này.';
  return null;
}

export function ratingsOf(review: CenterReview): Ratings {
  return {
    teaching: review.ratingTeaching,
    commitment: review.ratingCommitment,
    fee: review.ratingFee,
    facility: review.ratingFacility,
    support: review.ratingSupport,
  };
}

export function parseFlags(json: string): Flag[] {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as Flag[]) : [];
  } catch {
    return [];
  }
}

/** Tính lại điểm, số review và thời điểm review mới nhất của một cơ sở. */
export async function recomputeCenter(db: DB, centerId: string): Promise<void> {
  const published = await db
    .select()
    .from(centerReviews)
    .where(and(eq(centerReviews.centerId, centerId), eq(centerReviews.status, 'published')));
  const trust = trustScore(published.map((review) => ({ ratings: ratingsOf(review), tone: review.tone as Tone })));
  const lastReviewAt = published.reduce<number | null>(
    (latest, review) => (latest === null || review.createdAt > latest ? review.createdAt : latest),
    null,
  );
  await db
    .update(centers)
    .set({ score: trust.score, reviewCount: trust.count, lastReviewAt, updatedAt: nowSeconds() })
    .where(eq(centers.id, centerId));
}

export interface PublicReview {
  review: CenterReview;
  /** Tên người viết, hoặc null nếu ẩn danh */
  authorName: string | null;
}

export async function listPublished(db: DB, centerId: string): Promise<PublicReview[]> {
  const rows = await db
    .select({ review: centerReviews, name: users.name })
    .from(centerReviews)
    .innerJoin(users, eq(users.id, centerReviews.userId))
    .where(and(eq(centerReviews.centerId, centerId), eq(centerReviews.status, 'published')))
    .orderBy(desc(centerReviews.createdAt))
    .limit(100);
  return rows.map((row) => ({ review: row.review, authorName: row.review.anonymous ? null : shortName(row.name) }));
}

export interface FeedItem extends PublicReview {
  center: Center;
}

/** Review mới nhất toàn trang, cho trang chủ. */
export async function latestReviews(db: DB, limit = 6): Promise<FeedItem[]> {
  const rows = await db
    .select({ review: centerReviews, center: centers, name: users.name })
    .from(centerReviews)
    .innerJoin(centers, eq(centers.id, centerReviews.centerId))
    .innerJoin(users, eq(users.id, centerReviews.userId))
    .where(and(eq(centerReviews.status, 'published'), eq(centers.status, 'active')))
    .orderBy(desc(centerReviews.createdAt))
    .limit(limit);
  return rows.map((row) => ({
    review: row.review,
    center: row.center,
    authorName: row.review.anonymous ? null : shortName(row.name),
  }));
}

export type SubmitResult =
  | { ok: true; review: CenterReview; center: Center; status: ReviewStatus; moderation: FullModeration; rewritten: boolean }
  | { ok: false; error: string; moderation?: FullModeration };

export async function submitReview(db: DB, ai: Ai | undefined, user: User, input: ReviewInput): Promise<SubmitResult> {
  if (!isVerified(user)) return { ok: false, error: 'Bạn cần xác minh email trước khi viết review.' };
  const invalid = validateReview(input);
  if (invalid) return { ok: false, error: invalid };

  const center = await getCenterBySlug(db, input.centerSlug);
  if (!center) return { ok: false, error: 'Không tìm thấy cơ sở này.' };
  if (center.status === 'hidden' || center.status === 'closed') {
    return { ok: false, error: 'Cơ sở này không còn nhận review mới.' };
  }
  // Cơ sở chờ duyệt chỉ nhận review của chính người đề xuất nó
  if (center.status === 'pending' && center.createdBy !== user.id) {
    return { ok: false, error: 'Cơ sở này đang chờ admin xác nhận, chưa nhận review.' };
  }

  const recent = await db
    .select({ n: sql<number>`count(*)` })
    .from(centerReviews)
    .where(and(eq(centerReviews.userId, user.id), gte(centerReviews.createdAt, nowSeconds() - 86400)))
    .get();
  if (Number(recent?.n ?? 0) >= DAILY_LIMIT) {
    return { ok: false, error: `Mỗi tài khoản viết tối đa ${DAILY_LIMIT} review trong 24 giờ. Bạn quay lại sau nhé.` };
  }

  const duplicate = await db
    .select({ id: centerReviews.id })
    .from(centerReviews)
    .where(and(eq(centerReviews.centerId, center.id), eq(centerReviews.userId, user.id)))
    .get();
  if (duplicate) {
    return {
      ok: false,
      error: 'Bạn đã viết review cho cơ sở này rồi. Muốn viết lại thì xoá bài cũ ở trang "Review của tôi".',
    };
  }

  if (checkText(`${input.course}\n${input.teacher}`).verdict === 'block') {
    return { ok: false, error: 'Tên khoá học hoặc tên giáo viên có nội dung không phù hợp.' };
  }

  const moderated = await moderateReview({ pros: input.pros, content: input.content }, ai, REWRITE_LIMITS);
  const { moderation } = moderated;
  if (moderation.verdict === 'block') {
    return {
      ok: false,
      error: 'Bài chưa gửi được vì có nội dung vi phạm quy tắc. Bạn sửa các chỗ được đánh dấu bên dưới rồi gửi lại nhé.',
      moderation,
    };
  }

  const ratings = input.ratings as Ratings;
  // Review cho cơ sở chưa được duyệt thì cũng chờ, kể cả khi nội dung sạch
  const status: ReviewStatus = center.status === 'pending' ? 'pending' : statusFor(moderation);
  const id = newId();
  await db.insert(centerReviews).values({
    id,
    centerId: center.id,
    userId: user.id,
    anonymous: input.anonymous ? 1 : 0,
    course: input.course,
    teacher: input.teacher,
    studiedYear: input.studiedYear,
    tuition: input.tuition,
    ratingTeaching: ratings.teaching,
    ratingCommitment: ratings.commitment,
    ratingFee: ratings.fee,
    ratingFacility: ratings.facility,
    ratingSupport: ratings.support,
    pros: moderated.text.pros,
    content: moderated.text.content,
    originalPros: moderated.original ? moderated.original.pros : null,
    originalContent: moderated.original ? moderated.original.content : null,
    status,
    tone: moderation.tone,
    flags: JSON.stringify(moderation.flags),
    aiChecked: moderation.aiChecked ? 1 : 0,
  });
  if (status === 'published') await recomputeCenter(db, center.id);

  const review = (await db.select().from(centerReviews).where(eq(centerReviews.id, id)).get())!;
  return { ok: true, review, center, status, moderation, rewritten: Boolean(moderated.original) };
}

// ── Hàng đợi AI ────────────────────────────────────────────────────────────────

export interface QueueResult {
  processed: number;
  published: number;
  remaining: number;
  /** Dừng giữa chừng vì AI không trả lời */
  stopped: boolean;
}

const waitingForAi = and(eq(centerReviews.status, 'pending'), eq(centerReviews.aiChecked, 0));

export async function countAiQueue(db: DB): Promise<number> {
  const row = await db.select({ total: sql<number>`count(*)` }).from(centerReviews).where(waitingForAi).get();
  return Number(row?.total ?? 0);
}

/** Chấm lại các bài chưa được AI đọc (AI bận lúc gửi). Bài cũ nhất trước. */
export async function processAiQueue(db: DB, ai: Ai | undefined, limit = 5): Promise<QueueResult> {
  const rows = await db
    .select({ review: centerReviews, centerStatus: centers.status })
    .from(centerReviews)
    .innerJoin(centers, eq(centers.id, centerReviews.centerId))
    .where(waitingForAi)
    .orderBy(asc(centerReviews.createdAt))
    .limit(limit);

  const result: QueueResult = { processed: 0, published: 0, remaining: 0, stopped: false };
  for (const { review, centerStatus } of rows) {
    // Bài đã được AI sửa một lần thì chỉ chấm lại, không sửa chồng lên bản đã sửa
    const moderated = review.originalContent
      ? { moderation: await moderate(joinReviewText(review), ai), text: review, original: null }
      : await moderateReview({ pros: review.pros, content: review.content }, ai, REWRITE_LIMITS);
    const { moderation } = moderated;
    if (!moderation.aiChecked) {
      result.stopped = true;
      break;
    }
    const status: ReviewStatus = moderation.verdict === 'ok' && centerStatus === 'active' ? 'published' : 'pending';
    await db
      .update(centerReviews)
      .set({
        status,
        tone: moderation.tone,
        flags: JSON.stringify(moderation.flags),
        aiChecked: 1,
        updatedAt: nowSeconds(),
        ...(moderated.original
          ? {
              pros: moderated.text.pros,
              content: moderated.text.content,
              originalPros: moderated.original.pros,
              originalContent: moderated.original.content,
            }
          : {}),
      })
      .where(eq(centerReviews.id, review.id));
    result.processed++;
    if (status === 'published') {
      result.published++;
      await recomputeCenter(db, review.centerId);
    }
  }
  result.remaining = await countAiQueue(db);
  return result;
}

// ── Tài khoản ──────────────────────────────────────────────────────────────────

export interface OwnReview {
  review: CenterReview;
  center: Center;
}

export async function myReviews(db: DB, userId: string): Promise<OwnReview[]> {
  return db
    .select({ review: centerReviews, center: centers })
    .from(centerReviews)
    .innerJoin(centers, eq(centers.id, centerReviews.centerId))
    .where(eq(centerReviews.userId, userId))
    .orderBy(desc(centerReviews.createdAt));
}

export async function deleteOwnReview(db: DB, reviewId: string, userId: string): Promise<boolean> {
  const review = await db
    .select()
    .from(centerReviews)
    .where(and(eq(centerReviews.id, reviewId), eq(centerReviews.userId, userId)))
    .get();
  if (!review) return false;
  await db.delete(centerReviews).where(eq(centerReviews.id, reviewId));
  await recomputeCenter(db, review.centerId);
  return true;
}

// ── Quản trị ───────────────────────────────────────────────────────────────────

export interface AdminReview {
  review: CenterReview;
  center: Center;
  authorName: string;
  authorEmail: string;
}

export async function reviewsByStatus(db: DB, status: ReviewStatus, limit = 100): Promise<AdminReview[]> {
  return db
    .select({
      review: centerReviews,
      center: centers,
      authorName: users.name,
      authorEmail: users.email,
    })
    .from(centerReviews)
    .innerJoin(centers, eq(centers.id, centerReviews.centerId))
    .innerJoin(users, eq(users.id, centerReviews.userId))
    .where(eq(centerReviews.status, status))
    .orderBy(desc(centerReviews.createdAt))
    .limit(limit);
}

export async function setReviewStatus(
  db: DB,
  reviewId: string,
  status: ReviewStatus,
  adminNote: string | null = null,
): Promise<boolean> {
  const review = await db.select().from(centerReviews).where(eq(centerReviews.id, reviewId)).get();
  if (!review) return false;
  await db
    .update(centerReviews)
    .set({ status, adminNote, updatedAt: nowSeconds() })
    .where(eq(centerReviews.id, reviewId));
  await recomputeCenter(db, review.centerId);
  return true;
}

export type CenterStatus = 'active' | 'pending' | 'hidden' | 'closed';

export async function setCenterStatus(
  db: DB,
  centerId: string,
  status: CenterStatus,
  reason: string | null = null,
): Promise<boolean> {
  const center = await db.select().from(centers).where(eq(centers.id, centerId)).get();
  if (!center) return false;
  await db
    .update(centers)
    .set({ status, hiddenReason: status === 'hidden' ? reason : null, updatedAt: nowSeconds() })
    .where(eq(centers.id, centerId));
  return true;
}

export async function adminCenters(db: DB, status: CenterStatus, q = '', limit = 100): Promise<Center[]> {
  const conditions: SQL[] = [eq(centers.status, status)];
  for (const token of textKey(q).split(' ').filter(Boolean).slice(0, 6)) {
    conditions.push(sql`(${centers.brandKey} || ' ' || ${centers.addressKey}) like ${`%${token}%`}`);
  }
  return db
    .select()
    .from(centers)
    .where(and(...conditions))
    .orderBy(desc(centers.updatedAt))
    .limit(limit);
}

/** Số cơ sở đang hiển thị theo từng cặp ngành × thành phố, khoá dạng "lai-xe|ha-noi". */
export async function countsByCategoryCity(db: DB): Promise<Record<string, number>> {
  const rows = await db
    .select({ category: centers.category, city: centers.city, n: sql<number>`count(*)` })
    .from(centers)
    .where(eq(centers.status, 'active'))
    .groupBy(centers.category, centers.city)
    .all();
  const out: Record<string, number> = {};
  for (const row of rows) out[`${row.category}|${row.city}`] = Number(row.n);
  return out;
}

export async function siteStats(db: DB) {
  const [centerRow, pendingCenters, published, pending, userRow] = await Promise.all([
    db.select({ n: sql<number>`count(*)` }).from(centers).where(eq(centers.status, 'active')).get(),
    db.select({ n: sql<number>`count(*)` }).from(centers).where(eq(centers.status, 'pending')).get(),
    db.select({ n: sql<number>`count(*)` }).from(centerReviews).where(eq(centerReviews.status, 'published')).get(),
    db.select({ n: sql<number>`count(*)` }).from(centerReviews).where(eq(centerReviews.status, 'pending')).get(),
    db.select({ n: sql<number>`count(*)` }).from(users).get(),
  ]);
  return {
    centers: Number(centerRow?.n ?? 0),
    pendingCenters: Number(pendingCenters?.n ?? 0),
    published: Number(published?.n ?? 0),
    pending: Number(pending?.n ?? 0),
    users: Number(userRow?.n ?? 0),
  };
}
