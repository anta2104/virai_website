/**
 * Xác minh email bằng mã OTP.
 *
 * Tài khoản phải xác minh email mới được lập hồ sơ và viết review, để review
 * nào cũng truy được về một hộp thư có người đọc. Tài khoản đăng nhập bằng
 * Google coi như đã xác minh: callback chỉ nhận email mà Google đã xác thực.
 *
 * Giới hạn đã biết: email tạo được miễn phí, nên cách này không chặn được một
 * người lập nhiều tài khoản như xác minh số điện thoại. Chủ dự án chọn email
 * ngày 02/12/2026 để không phải dựng cổng SMS; nếu bị lạm dụng thì cân nhắc lại.
 */
import { and, desc, eq, gte, isNull } from 'drizzle-orm';
import type { DB } from './db';
import { emailOtps, users, type User } from './db/schema';
import { sendEmail, verificationCodeEmail } from './email';
import { timingSafeEqual } from './guards';
import { newId } from './ids';
import { isDisposableEmail } from './verify-rules';

export const OTP_TTL_SECONDS = 10 * 60;
export const OTP_MAX_ATTEMPTS = 5;
const RESEND_WAIT_SECONDS = 60;
const MAX_PER_HOUR = 5;

const nowSeconds = () => Math.floor(Date.now() / 1000);

export function isVerified(user: Pick<User, 'emailVerifiedAt' | 'googleId'>): boolean {
  return Boolean(user.emailVerifiedAt || user.googleId);
}

async function hmacHex(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function randomCode(): string {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return String(buffer[0]! % 1_000_000).padStart(6, '0');
}

export type RequestOtpResult = { ok: true; devCode?: string } | { ok: false; error: string };

/** Gửi mã 6 số tới email của tài khoản. */
export async function requestOtp(db: DB, env: Env, user: User): Promise<RequestOtpResult> {
  if (isDisposableEmail(user.email)) {
    return {
      ok: false,
      error: 'Email dùng một lần không xác minh được. Bạn tạo tài khoản bằng email thường dùng nhé.',
    };
  }

  const now = nowSeconds();
  const recent = await db
    .select({ createdAt: emailOtps.createdAt })
    .from(emailOtps)
    .where(and(eq(emailOtps.userId, user.id), gte(emailOtps.createdAt, now - 3600)))
    .orderBy(desc(emailOtps.createdAt));
  if (recent[0] && now - recent[0].createdAt < RESEND_WAIT_SECONDS) {
    return {
      ok: false,
      error: `Bạn chờ ${RESEND_WAIT_SECONDS - (now - recent[0].createdAt)} giây nữa rồi yêu cầu mã mới nhé.`,
    };
  }
  if (recent.length >= MAX_PER_HOUR) {
    return { ok: false, error: 'Bạn đã yêu cầu nhiều mã trong một giờ. Thử lại sau nhé.' };
  }

  const code = randomCode();
  const id = newId();
  let devCode: string | undefined;

  if (!env.RESEND_API_KEY && import.meta.env.DEV) {
    // Dev chưa cấu hình Resend: hiện mã ngay trên trang cho tiện thử
    console.log(`[verify] (dev) Mã xác minh cho ${user.email}: ${code}`);
    devCode = code;
  } else {
    const message = verificationCodeEmail({ userName: user.name, code, minutesValid: OTP_TTL_SECONDS / 60 });
    const sent = await sendEmail(env, { ...message, to: user.email });
    if (!sent.ok) {
      console.error('[verify] Không gửi được mã:', sent.error);
      return { ok: false, error: 'Chưa gửi được email xác minh. Bạn thử lại sau ít phút nhé.' };
    }
  }

  await db.insert(emailOtps).values({
    id,
    userId: user.id,
    codeHash: await hmacHex(env.SESSION_SECRET, `otp:${id}:${code}`),
    expiresAt: now + OTP_TTL_SECONDS,
  });
  return { ok: true, devCode };
}

export type VerifyOtpResult = { ok: true } | { ok: false; error: string };

export async function verifyOtp(db: DB, env: Env, user: User, rawCode: string): Promise<VerifyOtpResult> {
  const code = rawCode.replace(/\D/g, '');
  if (code.length !== 6) return { ok: false, error: 'Mã gồm 6 chữ số.' };

  const now = nowSeconds();
  const otp = await db
    .select()
    .from(emailOtps)
    .where(and(eq(emailOtps.userId, user.id), isNull(emailOtps.usedAt)))
    .orderBy(desc(emailOtps.createdAt))
    .get();
  if (!otp || otp.expiresAt < now) return { ok: false, error: 'Mã đã hết hạn. Bạn yêu cầu mã mới nhé.' };
  if (otp.attempts >= OTP_MAX_ATTEMPTS) {
    return { ok: false, error: 'Bạn nhập sai quá nhiều lần. Yêu cầu mã mới nhé.' };
  }

  const expected = await hmacHex(env.SESSION_SECRET, `otp:${otp.id}:${code}`);
  if (!timingSafeEqual(expected, otp.codeHash)) {
    await db.update(emailOtps).set({ attempts: otp.attempts + 1 }).where(eq(emailOtps.id, otp.id));
    const left = OTP_MAX_ATTEMPTS - otp.attempts - 1;
    return {
      ok: false,
      error: left > 0 ? `Mã chưa đúng. Bạn còn ${left} lần thử.` : 'Mã chưa đúng. Yêu cầu mã mới nhé.',
    };
  }

  await db.update(users).set({ emailVerifiedAt: now }).where(eq(users.id, user.id));
  await db.update(emailOtps).set({ usedAt: now }).where(eq(emailOtps.id, otp.id));
  return { ok: true };
}
