import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cityKey, cleanCity, cleanSchool, isFullName, parseName, schoolKey } from '../src/lib/names.ts';

describe('parseName', () => {
  it('chuẩn hoá họ tên đầy đủ', () => {
    assert.deepEqual(parseName('Nguyễn Văn Minh'), { display: 'Nguyễn Văn Minh', key: 'nguyen van minh', words: 3 });
    assert.equal(parseName('  trần   thị THU hà ')?.display, 'Trần Thị Thu Hà');
    assert.equal(parseName('Đỗ Đức')?.key, 'do duc');
  });

  it('tên một từ hợp lệ để tìm kiếm nhưng chưa đủ để lập hồ sơ', () => {
    const single = parseName('Minh')!;
    assert.equal(single.display, 'Minh');
    assert.equal(isFullName(single), false);
    assert.equal(isFullName(parseName('Lê Minh')!), true);
  });

  it('từ chối nick, số, ký hiệu, chữ viết tắt và chuỗi rỗng', () => {
    for (const bad of ['', '  ', 'minh_99', 'Minh 2k', '@minh', 'M', 'Minh N.', 'https://fb.com/minh', '0912345678']) {
      assert.equal(parseName(bad), null, bad);
    }
  });
});

describe('cityKey / cleanCity', () => {
  it('coi các cách viết cùng một thành phố là một', () => {
    assert.equal(cityKey('TP. Hồ Chí Minh'), cityKey('thành phố Hồ Chí Minh'));
    assert.equal(cityKey('Hà Nội'), 'ha noi');
    assert.equal(cityKey(''), '');
  });

  it('từ chối thứ không giống địa danh', () => {
    assert.equal(cleanCity('Số 12 ngõ 3'), null);
    assert.equal(cleanCity('  Đà  Nẵng '), 'Đà Nẵng');
    assert.equal(cleanCity(''), '');
  });
});

describe('trường học', () => {
  it('coi các cách viết cùng một trường là một', () => {
    assert.equal(schoolKey('Trường Đại học Thương mại'), 'dai hoc thuong mai');
    assert.equal(schoolKey('ĐH Thương Mại'), 'dai hoc thuong mai');
    assert.equal(schoolKey(''), '');
  });

  it('cho bỏ trống, từ chối link và ký tự lạ', () => {
    assert.equal(cleanSchool(''), '');
    assert.equal(cleanSchool(' THPT  Việt Đức '), 'THPT Việt Đức');
    assert.equal(cleanSchool('fb.com/abc?x=1'), null);
    assert.equal(cleanSchool('ab'), null);
  });
});
