import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isDisposableEmail, maskEmail } from '../src/lib/verify-rules.ts';

describe('isDisposableEmail', () => {
  it('chặn tên miền email dùng một lần, không phân biệt hoa thường', () => {
    assert.equal(isDisposableEmail('abc@mailinator.com'), true);
    assert.equal(isDisposableEmail(' ABC@YopMail.com '), true);
  });

  it('cho qua email thông thường', () => {
    for (const email of ['a@gmail.com', 'b@fpt.com', 'c@yahoo.com.vn', 'd@outlook.com']) {
      assert.equal(isDisposableEmail(email), false, email);
    }
  });
});

describe('maskEmail', () => {
  it('che phần tên, giữ tên miền', () => {
    assert.equal(maskEmail('nguyen.minh@gmail.com'), 'ng•••••••••@gmail.com');
    assert.equal(maskEmail('a@b.vn'), 'a•••@b.vn');
  });
});
