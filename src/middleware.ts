import { defineMiddleware } from 'astro:middleware';
import { describeDbError, getDb } from './lib/db';
import { SESSION_COOKIE, resolveSession } from './lib/auth';
import { env } from './lib/env';
import { ensureMigrations } from './lib/db/auto-migrate';
import { PAGE_TTL_SECONDS, edgeCache, isCacheablePath } from './lib/cache';
import { users } from './lib/db/schema';
import { isOwner, ownerEmail } from './lib/owner';
import { eq } from 'drizzle-orm';

/** Route cần đăng nhập. */
const PROTECTED = /^\/(tai-khoan|viet-review)(\/|$)/;
/** Route chỉ dành cho admin. */
const ADMIN_ONLY = /^\/admin(\/|$)/;

export const onRequest = defineMiddleware(async (context, next) => {
  context.locals.user = null;
  context.locals.owner = false;

  // Khách chưa đăng nhập xem trang công khai: trả bản đã cache ở biên Cloudflare nếu có,
  // không chạm D1 (xem lib/cache.ts). Có cookie phiên thì luôn render mới.
  const cache = edgeCache();
  const anonymous = !context.cookies.get(SESSION_COOKIE)?.value;
  const cacheable =
    cache !== null && anonymous && context.request.method === 'GET' && isCacheablePath(context.url.pathname);
  const cacheKey = cacheable ? new Request(context.url.toString(), { method: 'GET' }) : null;
  if (cache && cacheKey) {
    const hit = await cache.match(cacheKey);
    // Bản từ cache có header bất biến; tạo Response mới để Astro còn ghi thêm header/cookie được
    if (hit) {
      const fresh = new Response(hit.body, hit);
      // Trình duyệt không được tự giữ trang (Cloudflare tự thêm max-age 4 giờ nếu để 'public'):
      // khách vừa đăng nhập phải thấy ngay bản có tài khoản.
      fresh.headers.set('Cache-Control', 'private, no-cache');
      return fresh;
    }
  }

  // Bảng mới phải có trước khi bất kỳ truy vấn nào chạy (xem auto-migrate.ts)
  if (env.DB) {
    await ensureMigrations(env.DB);
  }

  if (env.DB && env.SESSION_SECRET) {
    const cookie = context.cookies.get(SESSION_COOKIE)?.value;
    if (cookie) {
      try {
        const db = getDb(env.DB);
        const user = await resolveSession(db, cookie, env.SESSION_SECRET);
        context.locals.user = user;
        // Admin tổng luôn có quyền quản trị, kể cả khi cột `role` từng bị đổi
        if (user && isOwner(user, ownerEmail(env.ADMIN_EMAIL))) {
          context.locals.owner = true;
          if (user.role !== 'admin') {
            user.role = 'admin';
            await db.update(users).set({ role: 'admin' }).where(eq(users.id, user.id));
          }
        }
      } catch (error) {
        // Đọc cả `cause` để thấy thông báo thật của D1, không chỉ câu truy vấn
        console.error('[middleware] Không đọc được session:', describeDbError(error));
      }
    }
  }

  const { pathname } = context.url;

  if (!context.locals.user && (PROTECTED.test(pathname) || ADMIN_ONLY.test(pathname))) {
    const next = encodeURIComponent(pathname + context.url.search);
    return context.redirect(`/dang-nhap?next=${next}`);
  }

  if (ADMIN_ONLY.test(pathname) && context.locals.user?.role !== 'admin') {
    return new Response('Không tìm thấy trang', { status: 404 });
  }

  // Ghi lại nguyên nhân thật của mọi lỗi chưa xử lý rồi ném lại để Astro hiện
  // trang 500. Không đọc `cause` thì lúc D1 hỏng log chỉ có câu truy vấn.
  try {
    const response = await next();
    if (cache && cacheKey && shouldStore(response)) {
      const copy = new Response(response.clone().body, response);
      copy.headers.set('Cache-Control', `public, s-maxage=${PAGE_TTL_SECONDS}`);
      copy.headers.delete('x-virai-degraded');
      await cache.put(cacheKey, copy);
    }
    response.headers.delete('x-virai-degraded');
    if (cacheKey && !response.headers.has('Cache-Control')) response.headers.set('Cache-Control', 'private, no-cache');
    return response;
  } catch (error) {
    console.error(`[middleware] Lỗi chưa xử lý tại ${pathname}:`, describeDbError(error));
    throw error;
  }
});

/** Chỉ cache trang 200 đầy đủ dữ liệu, không đặt cookie, dạng HTML/XML. */
function shouldStore(response: Response): boolean {
  if (response.status !== 200) return false;
  if (response.headers.has('set-cookie') || response.headers.has('x-virai-degraded')) return false;
  const type = response.headers.get('content-type') ?? '';
  return /text\/html|xml/.test(type);
}
