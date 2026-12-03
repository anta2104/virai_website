/**
 * Theo dõi hồ sơ (quyền lợi gói Plus): nhận thư khi hồ sơ có review mới được đăng.
 *
 * Thư chỉ báo "có review mới" kèm link, không chép nội dung review vào thư.
 */
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import type { DB } from './db';
import { exProfiles, profileFollows, reviews, users, type ExProfile, type User } from './db/schema';
import { newReviewEmail, sendEmail } from './email';
import { newId } from './ids';
import { isPlus } from './plus';
import { profilePath, site } from './site';
import { shortName } from './names';

export const FOLLOW_LIMIT = 20;

export async function isFollowing(db: DB, userId: string, profileId: string): Promise<boolean> {
  const row = await db
    .select({ id: profileFollows.id })
    .from(profileFollows)
    .where(and(eq(profileFollows.userId, userId), eq(profileFollows.profileId, profileId)))
    .get();
  return Boolean(row);
}

export async function follow(db: DB, user: User, profile: ExProfile): Promise<string | null> {
  if (!isPlus(user)) return 'Theo dõi hồ sơ là quyền lợi của gói Plus.';
  if (profile.status !== 'active') return 'Hồ sơ này không còn hiển thị.';
  const count = await db
    .select({ n: sql<number>`count(*)` })
    .from(profileFollows)
    .where(eq(profileFollows.userId, user.id))
    .get();
  if (Number(count?.n ?? 0) >= FOLLOW_LIMIT) return `Bạn theo dõi tối đa ${FOLLOW_LIMIT} hồ sơ. Bỏ bớt rồi thử lại nhé.`;
  await db.insert(profileFollows).values({ id: newId(), userId: user.id, profileId: profile.id }).onConflictDoNothing();
  return null;
}

export async function unfollow(db: DB, userId: string, profileId: string): Promise<void> {
  await db
    .delete(profileFollows)
    .where(and(eq(profileFollows.userId, userId), eq(profileFollows.profileId, profileId)));
}

export async function myFollows(db: DB, userId: string): Promise<ExProfile[]> {
  const rows = await db
    .select({ profile: exProfiles })
    .from(profileFollows)
    .innerJoin(exProfiles, eq(exProfiles.id, profileFollows.profileId))
    .where(and(eq(profileFollows.userId, userId), eq(exProfiles.status, 'active')))
    .orderBy(desc(profileFollows.createdAt));
  return rows.map((row) => row.profile);
}

/**
 * Gửi thư cho người theo dõi về các review vừa được đăng mà chưa báo. Gọi sau
 * mọi thao tác có thể đăng bài (gửi bài, admin duyệt, hàng đợi AI). Mỗi bài chỉ
 * được báo một lần nhờ cờ `followers_notified`.
 */
export async function notifyFollowers(db: DB, env: Env): Promise<number> {
  const fresh = await db
    .select({ review: reviews, profile: exProfiles })
    .from(reviews)
    .innerJoin(exProfiles, eq(exProfiles.id, reviews.profileId))
    .where(and(eq(reviews.status, 'published'), eq(reviews.followersNotified, 0)))
    .limit(10);

  let sent = 0;
  for (const { review, profile } of fresh) {
    // Đánh dấu trước khi gửi: thà sót một thư còn hơn gửi lặp
    await db.update(reviews).set({ followersNotified: 1 }).where(eq(reviews.id, review.id));
    if (profile.status !== 'active') continue;

    const followers = await db
      .select({ name: users.name, email: users.email })
      .from(profileFollows)
      .innerJoin(users, eq(users.id, profileFollows.userId))
      .where(and(eq(profileFollows.profileId, profile.id), ne(profileFollows.userId, review.userId)))
      .limit(40);

    for (const follower of followers) {
      const message = newReviewEmail({
        userName: follower.name,
        profileName: shortName(profile.displayName),
        profileUrl: `${site.url}${profilePath(profile.slug)}`,
      });
      const result = await sendEmail(env, { ...message, to: follower.email });
      if (result.ok) sent++;
      else console.warn('[follows] Không gửi được thư báo review mới:', result.error);
    }
  }
  return sent;
}
