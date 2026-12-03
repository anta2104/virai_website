import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/** Mốc thời gian lưu dưới dạng unix epoch (giây) cho gọn trên D1. */
const createdAt = () =>
  integer('created_at')
    .notNull()
    .default(sql`(unixepoch())`);

export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    name: text('name').notNull(),
    /** 'user' | 'admin' */
    role: text('role').notNull().default('user'),
    createdAt: createdAt(),
    /**
     * `sub` của tài khoản Google đã liên kết, null nếu chưa liên kết.
     *
     * `password_hash` cố ý **vẫn là NOT NULL**. Cho phép NULL thì drizzle-kit
     * sinh migration xoá và dựng lại bảng `users` — trên database đang phục vụ
     * người dùng thật, với sessions/memorials/orders đều tham chiếu tới nó.
     * Tài khoản chỉ dùng Google lưu giá trị đánh dấu `google-only`; verifyPassword
     * chỉ chấp nhận chuỗi đúng định dạng `pbkdf2$...` nên nó không đăng nhập
     * bằng mật khẩu được.
     */
    googleId: text('google_id'),
    /**
     * Thời điểm xác minh email bằng mã OTP. Tài khoản đăng nhập bằng Google coi
     * như đã xác minh (Google đã xác thực email) — xem `isVerified` ở lib/verify.ts.
     */
    emailVerifiedAt: integer('email_verified_at'),
    /** Gói Plus đã gỡ ngày 03/12/2026. Cột giữ lại để không mất dữ liệu cũ; code không còn đọc. */
    plusAt: integer('plus_at'),
  },
  (t) => [
    uniqueIndex('users_email_unique').on(t.email),
    uniqueIndex('users_google_id_unique').on(t.googleId),
  ],
);

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: integer('expires_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

/**
 * Token đặt lại mật khẩu.
 *
 * `id` là SHA-256 (hex) của token gửi trong email, không phải token thô: ai đọc
 * được database cũng không dựng lại được đường link trong hộp thư của người dùng.
 */
export const passwordResetTokens = sqliteTable(
  'password_reset_tokens',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: integer('expires_at').notNull(),
    /** Null khi chưa dùng; đặt một lần rồi thôi để token không dùng lại được */
    usedAt: integer('used_at'),
    createdAt: createdAt(),
  },
  (t) => [index('password_reset_tokens_user_idx').on(t.userId)],
);


/**
 * Mã OTP xác minh email. Chỉ lưu hash của mã.
 */
export const emailOtps = sqliteTable(
  'email_otps',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull(),
    expiresAt: integer('expires_at').notNull(),
    /** Số lần nhập sai; quá ngưỡng thì mã bị huỷ */
    attempts: integer('attempts').notNull().default(0),
    usedAt: integer('used_at'),
    createdAt: createdAt(),
  },
  (t) => [index('email_otps_user_idx').on(t.userId, t.createdAt)],
);

/**
 * Hồ sơ của người được review.
 *
 * Định danh bằng họ tên thật, năm sinh, quê quán và trường học. Không có ảnh,
 * số điện thoại, mạng xã hội hay địa chỉ — đây là người không tự đăng ký vào
 * hệ thống.
 */
export const exProfiles = sqliteTable(
  'ex_profiles',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull(),
    /** Họ tên đầy đủ, ví dụ "Nguyễn Văn Minh" */
    displayName: text('display_name').notNull(),
    /** Họ tên bỏ dấu, viết thường ("nguyen van minh") — dùng để tìm và chống trùng */
    nameKey: text('name_key').notNull(),
    birthYear: integer('birth_year').notNull(),
    /** Quê quán (tỉnh thành) như người dùng nhập */
    hometown: text('hometown').notNull(),
    hometownKey: text('hometown_key').notNull(),
    /** Trường đã học; chuỗi rỗng nếu không rõ (không dùng NULL để unique index có tác dụng) */
    school: text('school').notNull().default(''),
    schoolKey: text('school_key').notNull().default(''),
    /**
     * Nơi làm việc do người viết cung cấp. CHỈ dùng để so trùng hồ sơ, không
     * hiển thị ở bất kỳ trang công khai nào.
     */
    workplace: text('workplace').notNull().default(''),
    workplaceKey: text('workplace_key').notNull().default(''),
    /** 'nam' | 'nu' | 'khac' | '' */
    gender: text('gender').notNull().default(''),
    /** 'active' | 'hidden' (gỡ theo yêu cầu hoặc do admin) */
    status: text('status').notNull().default('active'),
    hiddenReason: text('hidden_reason'),
    /** Điểm uy tín 0-100, null khi chưa có review nào được đăng */
    score: integer('score'),
    /** Số review đang hiển thị */
    reviewCount: integer('review_count').notNull().default(0),
    createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: integer('updated_at')
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    uniqueIndex('ex_profiles_slug_unique').on(t.slug),
    uniqueIndex('ex_profiles_identity_unique').on(t.nameKey, t.birthYear, t.hometownKey, t.schoolKey),
    index('ex_profiles_name_idx').on(t.nameKey),
    index('ex_profiles_status_idx').on(t.status, t.updatedAt),
  ],
);

export const reviews = sqliteTable(
  'reviews',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => exProfiles.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** 1 = ẩn tên người viết ở trang công khai (admin vẫn biết ai viết) */
    anonymous: integer('anonymous').notNull().default(1),
    /** 'nguoi-yeu' | 'vo-chong' | 'tim-hieu' */
    relationship: text('relationship').notNull(),
    /** 'duoi-6-thang' | '6-12-thang' | '1-3-nam' | 'tren-3-nam' */
    duration: text('duration').notNull(),
    endedYear: integer('ended_year'),

    // Năm tiêu chí, mỗi tiêu chí 1-5
    ratingRespect: integer('rating_respect').notNull(),
    ratingHonesty: integer('rating_honesty').notNull(),
    ratingLoyalty: integer('rating_loyalty').notNull(),
    ratingCommunication: integer('rating_communication').notNull(),
    ratingBreakup: integer('rating_breakup').notNull(),

    /** Điểm tốt của người kia — không bắt buộc */
    /**
     * Ảnh đã làm mờ (lưới màu 12×12 dạng hex) của tính năng đính ảnh, đã gỡ ngày
     * 03/12/2026 cùng gói Plus. Cột giữ lại; code không còn đọc hay hiển thị.
     */
    photo: text('photo'),
    pros: text('pros').notNull().default(''),
    content: text('content').notNull(),
    /**
     * Bản gốc của người viết khi AI đã viết lại các đoạn công kích (xem
     * lib/moderation/rewrite.ts). Null = bài chưa bị viết lại. Chỉ người viết và
     * admin xem được.
     */
    originalPros: text('original_pros'),
    originalContent: text('original_content'),

    /** 'published' | 'pending' (chờ admin) | 'rejected' | 'hidden' */
    status: text('status').notNull().default('pending'),
    /** 'can-bang' | 'gay-gat' | 'qua-da' — giọng văn theo bộ kiểm duyệt */
    tone: text('tone').notNull().default('can-bang'),
    /** JSON mảng các cờ kiểm duyệt (xem moderation/rules.ts → Flag) */
    flags: text('flags').notNull().default('[]'),
    /** 1 nếu AI đã chấm; 0 nghĩa là chỉ có bộ luật từ khoá */
    aiChecked: integer('ai_checked').notNull().default(0),
    /** 1 khi đã gửi thư cho người theo dõi hồ sơ về bài này */
    followersNotified: integer('followers_notified').notNull().default(0),
    adminNote: text('admin_note'),
    createdAt: createdAt(),
    updatedAt: integer('updated_at')
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    uniqueIndex('reviews_profile_user_unique').on(t.profileId, t.userId),
    index('reviews_profile_status_idx').on(t.profileId, t.status),
    index('reviews_status_idx').on(t.status, t.createdAt),
    index('reviews_user_idx').on(t.userId),
  ],
);

/** Báo cáo vi phạm và yêu cầu gỡ hồ sơ. */
export const reports = sqliteTable(
  'reports',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => exProfiles.id, { onDelete: 'cascade' }),
    /** Null khi báo cáo cả hồ sơ */
    reviewId: text('review_id').references(() => reviews.id, { onDelete: 'cascade' }),
    /** Xem REPORT_REASONS trong lib/reports.ts */
    reason: text('reason').notNull(),
    detail: text('detail').notNull().default(''),
    contactEmail: text('contact_email'),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    /** 'open' | 'resolved' | 'dismissed' */
    status: text('status').notNull().default('open'),
    resolution: text('resolution'),
    createdAt: createdAt(),
    resolvedAt: integer('resolved_at'),
  },
  (t) => [
    index('reports_status_idx').on(t.status, t.createdAt),
    index('reports_review_idx').on(t.reviewId),
  ],
);

/** Đơn nâng gói Plus. Gói Plus đã gỡ ngày 03/12/2026; bảng giữ lại làm sổ các đơn cũ, code không còn đọc. */
export const plusOrders = sqliteTable(
  'plus_orders',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Mã ghi trong nội dung chuyển khoản, xem lib/payment-code.ts */
    paymentCode: text('payment_code').notNull(),
    /** Số tiền chốt lúc tạo đơn (VND) */
    amount: integer('amount').notNull(),
    /** 'pending' | 'paid' */
    status: text('status').notNull().default('pending'),
    note: text('note'),
    createdAt: createdAt(),
    paidAt: integer('paid_at'),
  },
  (t) => [
    uniqueIndex('plus_orders_code_unique').on(t.paymentCode),
    index('plus_orders_user_idx').on(t.userId, t.status),
  ],
);

/** Theo dõi hồ sơ (quyền lợi Plus, đã gỡ ngày 03/12/2026). Bảng giữ lại, code không còn đọc. */
export const profileFollows = sqliteTable(
  'profile_follows',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    profileId: text('profile_id')
      .notNull()
      .references(() => exProfiles.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('profile_follows_user_profile_unique').on(t.userId, t.profileId),
    index('profile_follows_profile_idx').on(t.profileId),
  ],
);

export type User = typeof users.$inferSelect;
export type PlusOrder = typeof plusOrders.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;
export type EmailOtp = typeof emailOtps.$inferSelect;
export type ExProfile = typeof exProfiles.$inferSelect;
export type Review = typeof reviews.$inferSelect;
export type Report = typeof reports.$inferSelect;
