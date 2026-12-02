import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SIMILAR_THRESHOLD, nameSimilarity, similarity } from '../src/lib/similar.ts';

const base = { nameKey: 'nguyen van minh', birthYear: 1998, hometownKey: 'ha noi', schoolKey: 'dai hoc thuong mai' };

test('giống hệt là 1', () => assert.equal(similarity(base, { ...base }), 1));

test('khác trường nhưng trùng tên, năm sinh, quê thì vượt ngưỡng', () => {
  assert.ok(similarity(base, { ...base, schoolKey: 'thpt viet duc' }) >= SIMILAR_THRESHOLD);
});

test('một bên không ghi trường thì không bị trừ điểm', () => {
  assert.equal(similarity(base, { ...base, schoolKey: '' }), 1);
});

test('thiếu tên đệm, lệch một năm sinh vẫn vượt ngưỡng', () => {
  assert.ok(similarity(base, { ...base, nameKey: 'nguyen minh', birthYear: 1999 }) >= SIMILAR_THRESHOLD);
});

test('gõ nhầm một chữ trong tên vẫn vượt ngưỡng', () => {
  assert.ok(nameSimilarity('nguyen van minh', 'nguyen van mimh') >= 0.85);
  assert.ok(similarity(base, { ...base, nameKey: 'nguyen van mimh' }) >= SIMILAR_THRESHOLD);
});

test('chỉ trùng tên gọi, khác họ thì dưới ngưỡng', () => {
  assert.ok(similarity(base, { ...base, nameKey: 'tran duc minh' }) < SIMILAR_THRESHOLD);
});

test('trùng tên nhưng khác năm sinh và quê thì dưới ngưỡng', () => {
  assert.ok(similarity(base, { ...base, birthYear: 1990, hometownKey: 'da nang' }) < SIMILAR_THRESHOLD);
});

test('cùng nơi làm việc kéo điểm lên, khác nơi làm việc kéo xuống', () => {
  const other = { ...base, schoolKey: 'thpt viet duc', workplaceKey: 'fpt software' };
  const same = similarity({ ...base, workplaceKey: 'fpt software' }, other);
  const none = similarity(base, other);
  const different = similarity({ ...base, workplaceKey: 'viettel' }, other);
  assert.ok(same > none && none > different);
});

test('trùng tên, năm sinh, nơi làm việc nhưng khác quê thì vẫn hỏi lại', () => {
  const a = { ...base, schoolKey: '', workplaceKey: 'fpt software' };
  assert.ok(similarity(a, { ...a, hometownKey: 'ha tinh' }) >= SIMILAR_THRESHOLD);
});

test('tên khác hẳn thì dưới ngưỡng dù trùng mọi thứ còn lại', () => {
  assert.ok(similarity(base, { ...base, nameKey: 'le thi hoa' }) < SIMILAR_THRESHOLD);
});
