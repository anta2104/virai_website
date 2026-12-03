/**
 * Admin tổng: tài khoản có email trùng secret `ADMIN_EMAIL` và đã xác minh email.
 *
 * Quyền này tính từ secret mỗi lần có request, không lưu trong database, nên
 * không admin nào thu hồi được và đổi người giữ quyền chỉ bằng cách đổi secret
 * trên Cloudflare. Bắt buộc đã xác minh: nếu không, ai biết email này cũng
 * đăng ký được tài khoản mang nó rồi nhận quyền cao nhất.
 *
 * Module thuần, không chạm database, để test được.
 */

/**
 * Email của admin tổng, đặt thẳng trong code theo yêu cầu của chủ dự án.
 * Để chuỗi rỗng thì web dùng secret `ADMIN_EMAIL` như trước.
 *
 * Repo này công khai nên email này ai cũng đọc được. Biết email không đủ để có
 * quyền: phải đăng nhập được vào tài khoản đó và đã xác minh email.
 */
export const OWNER_EMAIL = 'tanvn@virai.com.vn';

/** Email admin tổng đang có hiệu lực: giá trị trong code thắng secret. */
export function ownerEmail(secret: string | undefined | null): string | undefined {
  return OWNER_EMAIL.trim() || secret?.trim() || undefined;
}

export interface RoleSubject {
  id: string;
  email: string;
  emailVerifiedAt: number | null;
  googleId: string | null;
}

export function isOwner(user: RoleSubject, adminEmail: string | undefined | null): boolean {
  const owner = adminEmail?.trim().toLowerCase();
  if (!owner) return false;
  if (user.email.trim().toLowerCase() !== owner) return false;
  return Boolean(user.emailVerifiedAt || user.googleId);
}

/** Lý do không được đổi quyền, hoặc null nếu được. */
export function roleChangeError(
  actor: RoleSubject,
  target: RoleSubject,
  adminEmail: string | undefined | null,
): string | null {
  if (!isOwner(actor, adminEmail)) return 'Chỉ admin tổng mới cấp hoặc thu hồi quyền quản trị.';
  if (target.id === actor.id || isOwner(target, adminEmail)) return 'Không đổi được quyền của admin tổng.';
  return null;
}
