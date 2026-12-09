import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  centerSlug,
  centerTitle,
  formatTuition,
  isCategory,
  isCity,
  readReviewForm,
  teacherLabel,
  textKey,
  validateReview,
  type ReviewInput,
} from '../src/lib/centers.ts';

test('textKey: bỏ dấu, viết thường, gộp ký tự lạ', () => {
  assert.equal(textKey('  Trung tâm Anh ngữ  Việt-Mỹ (CS2) '), 'trung tam anh ngu viet my cs2');
  assert.equal(textKey('123/4A Đường Lê Lợi, P. Bến Nghé'), '123 4a duong le loi p ben nghe');
});

test('cùng tên khác địa chỉ cho khoá địa chỉ khác nhau', () => {
  assert.notEqual(textKey('12 Lê Lợi, Quận 1'), textKey('45 Nguyễn Trãi, Quận 5'));
});

test('centerSlug: không dấu, có hậu tố ngẫu nhiên', () => {
  const slug = centerSlug('Trường dạy lái xe Thành Công', 'Quận 10');
  assert.match(slug, /^truong-day-lai-xe-thanh-cong-quan-10-[a-z0-9]{6}$/);
  assert.match(centerSlug('!!!', ''), /^trung-tam-[a-z0-9]{6}$/);
});

test('centerTitle ghép tên cơ sở khi có', () => {
  assert.equal(centerTitle({ brand: 'ABC', branchName: '' }), 'ABC');
  assert.equal(centerTitle({ brand: 'ABC', branchName: 'Cơ sở 2' }), 'ABC – Cơ sở 2');
});

test('teacherLabel không để lộ họ tên đầy đủ', () => {
  assert.equal(teacherLabel('thầy Minh'), 'Minh');
  assert.equal(teacherLabel('Nguyễn Văn Minh'), 'Minh N.');
  assert.equal(teacherLabel('Cô Trần Thị Lan'), 'Lan T.');
});

test('formatTuition', () => {
  assert.equal(formatTuition(null), null);
  assert.equal(formatTuition(0), null);
  assert.match(formatTuition(18000000) ?? '', /^18\.000\.000 đ$/);
});

test('danh mục và thành phố hợp lệ', () => {
  assert.equal(isCategory('lai-xe'), true);
  assert.equal(isCategory('yoga'), false);
  assert.equal(isCity('ha-noi'), true);
  assert.equal(isCity('da-nang'), true);
  assert.equal(isCity('can-tho'), false);
});

const valid: ReviewInput = {
  centerSlug: 'x',
  anonymous: true,
  course: 'IELTS 6.5',
  teacher: '',
  studiedYear: 2025,
  tuition: 18_000_000,
  ratings: { teaching: 4, commitment: 3, fee: 2, facility: 4, support: 5 },
  pros: '',
  content: 'Lớp tư vấn 12 người nhưng thực tế 25 người, giáo viên chữa bài kỹ nhưng hay đổi lịch sát giờ học.',
  confirmed: true,
};

test('validateReview: bài hợp lệ qua', () => {
  assert.equal(validateReview(valid), null);
});

test('validateReview: bắt thiếu khoá học, thiếu tiêu chí, bài quá ngắn, chưa xác nhận', () => {
  assert.match(validateReview({ ...valid, course: '' }) ?? '', /khoá nào/);
  assert.match(validateReview({ ...valid, ratings: { ...valid.ratings, fee: undefined } }) ?? '', /Học phí minh bạch/);
  assert.match(validateReview({ ...valid, content: 'ngắn quá' }) ?? '', /ít nhất/);
  assert.match(validateReview({ ...valid, confirmed: false }) ?? '', /xác nhận/);
  assert.match(validateReview({ ...valid, studiedYear: 1990 }) ?? '', /Năm học/);
  assert.match(validateReview({ ...valid, teacher: 'Minh 0912345678' }) ?? '', /chữ cái/);
});

test('readReviewForm: đọc học phí có dấu chấm ngăn cách', () => {
  const form = new FormData();
  form.set('centerSlug', 'abc');
  form.set('tuition', '18.000.000');
  form.set('rating_teaching', '5');
  form.set('anonymous', 'no');
  const input = readReviewForm(form);
  assert.equal(input.tuition, 18000000);
  assert.equal(input.ratings.teaching, 5);
  assert.equal(input.anonymous, false);
});

// ── Công cụ nạp dữ liệu ──
import { calmCaps, fixPhone, fixWebsite, toRows, toSql, textKey as seedKey } from './build-seed.mjs';

test('seed: textKey của công cụ nạp khớp với textKey của web', () => {
  for (const sample of ['Trung tâm Anh ngữ Việt-Mỹ (CS2)', '123/4A Đường Lê Lợi, P. Bến Nghé', 'ĐÀO TẠO LÁI XE']) {
    assert.equal(seedKey(sample), textKey(sample));
  }
});

test('seed: tên toàn chữ hoa được viết lại, chữ viết tắt giữ nguyên', () => {
  assert.equal(calmCaps('TRUNG TÂM GDNN-GDTX QUẬN 11'), 'Trung Tâm GDNN-GDTX Quận 11');
  assert.equal(calmCaps('CÔNG TY CP ĐT-XD VÀ PHÁT TRIỂN'), 'Công Ty CP ĐT-XD và Phát Triển');
  assert.equal(calmCaps('Trung tâm ngoại ngữ ISSHIN'), 'Trung tâm ngoại ngữ ISSHIN');
});

test('seed: sửa số điện thoại mất số 0, bỏ email điền nhầm ô website', () => {
  assert.equal(fixPhone('911722468'), '0911722468');
  assert.equal(fixPhone('028.38100481'), '028.38100481');
  assert.equal(fixWebsite('abc@gmail.com'), '');
  assert.equal(fixWebsite('www.abc.edu.vn'), 'https://www.abc.edu.vn');
});

test('seed: bỏ dòng thiếu nguồn, gộp dòng trùng, cùng tên khác địa chỉ là hai dòng', () => {
  const base = { brand: 'Trung tâm A', category: 'lai-xe', city: 'ha-noi', sourceUrl: 'https://example.gov.vn/ds' };
  const { rows, skipped } = toRows([
    { ...base, address: '1 Phố Huế, Hà Nội' },
    { ...base, address: '1 Phố Huế, Hà Nội' },
    { ...base, address: '9 Cầu Giấy, Hà Nội' },
    { ...base, address: '5 Láng Hạ, Hà Nội', sourceUrl: '' },
    { ...base, address: '5 Láng Hạ, Hà Nội', city: 'can-tho' },
  ]);
  assert.equal(rows.length, 2);
  assert.deepEqual(skipped.map((item) => item.reason).sort(), ['sai thành phố', 'thiếu nguồn', 'trùng']);
  assert.notEqual(rows[0]!.slug, rows[1]!.slug);
  assert.equal(toRows([{ ...base, address: '1 Phố Huế, Hà Nội' }]).rows[0]!.id, rows[0]!.id);
});

test('seed: SQL thoát dấu nháy đơn', () => {
  const { rows } = toRows([
    { brand: "Trung tâm O'Brien", category: 'tieng-anh', city: 'ha-noi', address: '1 Phố Huế, Hà Nội', sourceUrl: 'https://example.gov.vn' },
  ]);
  assert.match(toSql(rows), /'Trung tâm O''Brien'/);
});
