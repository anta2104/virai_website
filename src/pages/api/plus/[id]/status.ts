import type { APIRoute } from 'astro';
import { getDb } from '../../../../lib/db';
import { env } from '../../../../lib/env';
import { jsonResponse } from '../../../../lib/guards';
import { getOwnedPlusOrder } from '../../../../lib/plus';

/** Trang thanh toán gọi endpoint này mỗi 5 giây để biết tiền đã vào chưa. */
export const GET: APIRoute = async ({ params, locals }) => {
  const user = locals.user;
  if (!user) return jsonResponse({ error: 'Bạn cần đăng nhập.' }, 401);

  const order = await getOwnedPlusOrder(getDb(env.DB), params.id!, user.id);
  if (!order) return jsonResponse({ error: 'Không tìm thấy đơn.' }, 404);

  return new Response(JSON.stringify({ status: order.status, paidAt: order.paidAt }), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
};
