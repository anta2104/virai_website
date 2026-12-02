/**
 * Gói Plus: trả một lần, mở quyền gắn ảnh đại diện (đã làm mờ) vào review.
 *
 * Thanh toán chuyển khoản như bản cũ: tạo đơn có mã riêng, khách quét VietQR,
 * SePay gọi webhook khi tiền vào (api/webhook/payment.ts), đơn chuyển sang
 * 'paid' và tài khoản được gắn `plusAt`.
 */
import { and, desc, eq } from 'drizzle-orm';
import type { DB } from './db';
import { plusOrders, users, type PlusOrder, type User } from './db/schema';
import { newId } from './ids';
import { newPaymentCode } from './payment-code';

export const PLUS_PRICE = 30_000;

const nowSeconds = () => Math.floor(Date.now() / 1000);

export function isPlus(user: Pick<User, 'plusAt'>): boolean {
  return Boolean(user.plusAt);
}

export function formatVnd(amount: number): string {
  return `${amount.toLocaleString('vi-VN')}đ`;
}

/** Tái dùng đơn đang chờ nếu có, để bấm lại không sinh ra nhiều mã chuyển khoản. */
export async function getOrCreatePlusOrder(db: DB, env: Env, userId: string): Promise<PlusOrder> {
  const pending = await db
    .select()
    .from(plusOrders)
    .where(and(eq(plusOrders.userId, userId), eq(plusOrders.status, 'pending')))
    .orderBy(desc(plusOrders.createdAt))
    .get();
  if (pending) return pending;

  const id = newId();
  await db.insert(plusOrders).values({ id, userId, paymentCode: newPaymentCode(env), amount: PLUS_PRICE });
  return (await db.select().from(plusOrders).where(eq(plusOrders.id, id)).get())!;
}

export async function getOwnedPlusOrder(db: DB, id: string, userId: string): Promise<PlusOrder | null> {
  const order = await db
    .select()
    .from(plusOrders)
    .where(and(eq(plusOrders.id, id), eq(plusOrders.userId, userId)))
    .get();
  return order ?? null;
}

export async function findPlusOrderByCode(db: DB, code: string): Promise<PlusOrder | null> {
  return (await db.select().from(plusOrders).where(eq(plusOrders.paymentCode, code)).get()) ?? null;
}

/** Đánh dấu đã thanh toán và mở Plus cho tài khoản. Gọi lại nhiều lần vẫn an toàn. */
export async function markPlusOrderPaid(db: DB, order: PlusOrder, note: string): Promise<void> {
  const now = nowSeconds();
  await db
    .update(plusOrders)
    .set({ status: 'paid', paidAt: now, note: note.slice(0, 1000) })
    .where(and(eq(plusOrders.id, order.id), eq(plusOrders.status, 'pending')));
  await db.update(users).set({ plusAt: now }).where(and(eq(users.id, order.userId)));
}

export interface AdminPlusOrder {
  order: PlusOrder;
  userName: string;
  userEmail: string;
}

export async function listPlusOrders(db: DB, limit = 200): Promise<AdminPlusOrder[]> {
  return db
    .select({ order: plusOrders, userName: users.name, userEmail: users.email })
    .from(plusOrders)
    .innerJoin(users, eq(users.id, plusOrders.userId))
    .orderBy(desc(plusOrders.createdAt))
    .limit(limit);
}
