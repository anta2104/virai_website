import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OWNER_EMAIL, isOwner, ownerEmail, roleChangeError } from '../src/lib/owner.ts';

const base = { emailVerifiedAt: null, googleId: null };
const owner = { ...base, id: 'o', email: 'chu@example.com', emailVerifiedAt: 1 };
const admin = { ...base, id: 'a', email: 'admin@example.com', emailVerifiedAt: 1 };
const member = { ...base, id: 'm', email: 'm@example.com', emailVerifiedAt: 1 };
const SECRET = ' Chu@Example.com ';

test('admin tổng: email trùng ADMIN_EMAIL, không phân biệt hoa thường', () => {
  assert.equal(isOwner(owner, SECRET), true);
  assert.equal(isOwner(admin, SECRET), false);
});

test('admin tổng: chưa xác minh email thì chưa có quyền', () => {
  assert.equal(isOwner({ ...owner, emailVerifiedAt: null }, SECRET), false);
  assert.equal(isOwner({ ...owner, emailVerifiedAt: null, googleId: 'g' }, SECRET), true);
});

test('admin tổng: chưa đặt ADMIN_EMAIL thì không ai là admin tổng', () => {
  assert.equal(isOwner(owner, undefined), false);
  assert.equal(isOwner({ ...owner, email: '' }, ''), false);
});

test('đổi quyền: chỉ admin tổng làm được', () => {
  assert.equal(roleChangeError(owner, member, SECRET), null);
  assert.equal(roleChangeError(owner, admin, SECRET), null);
  assert.match(roleChangeError(admin, member, SECRET) ?? '', /Chỉ admin tổng/);
});

test('đổi quyền: không ai đổi được quyền của admin tổng', () => {
  assert.match(roleChangeError(admin, owner, SECRET) ?? '', /Chỉ admin tổng/);
  assert.match(roleChangeError(owner, owner, SECRET) ?? '', /Không đổi được/);
});

test('email admin tổng trong code thắng secret', () => {
  assert.equal(OWNER_EMAIL, 'tanvn@virai.com.vn');
  assert.equal(ownerEmail('khac@example.com'), 'tanvn@virai.com.vn');
  assert.equal(ownerEmail(undefined), 'tanvn@virai.com.vn');
});
