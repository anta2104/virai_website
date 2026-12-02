/**
 * Chạy một lượt hàng đợi AI. Dành cho bộ hẹn giờ bên ngoài (Cron Trigger hoặc
 * dịch vụ gọi URL định kỳ). Xác thực bằng header `Authorization: Bearer <QUEUE_SECRET>`.
 */
import type { APIRoute } from 'astro';
import { getDb } from '../../../lib/db';
import { env } from '../../../lib/env';
import { notifyFollowers } from '../../../lib/follows';
import { processAiQueue } from '../../../lib/reviews';

export const prerender = false;

function sameSecret(given: string, expected: string): boolean {
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export const GET: APIRoute = async ({ request }) => {
  const secret = env.QUEUE_SECRET;
  const given = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!secret || !sameSecret(given, secret)) return new Response('Unauthorized', { status: 401 });
  const db = getDb(env.DB);
  const result = await processAiQueue(db, env.AI, 5);
  const emailed = await notifyFollowers(db, env);
  return Response.json({ ...result, emailed });
};
