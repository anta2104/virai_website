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
