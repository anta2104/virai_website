import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkText, mergeFlags, readTone, type FlagCode } from '../src/lib/moderation/rules.ts';

const codes = (text: string): FlagCode[] => [...new Set(checkText(text).flags.map((flag) => flag.code))];

describe('bài hợp lệ', () => {
  const fine = [
    'Quen nhau gần hai năm. Anh ấy chu đáo lúc đầu nhưng về sau hay trễ hẹn và ít khi báo trước. Khi mình góp ý thì anh ấy im lặng vài ngày rồi mới nói chuyện lại.',
    'Cô ấy thẳng thắn, chia tay cũng nói chuyện trực tiếp và trả lại đồ đầy đủ. Điểm trừ là hay so sánh mình với người khác.',
    'Bọn mình nuôi chung một con chó, lúc chia tay anh ấy vẫn chu cấp tiền thức ăn cho nó. Mệt nhất là chuyện anh ấy hay nói dối về việc đi đâu.',
    'Chia tay năm 2023 sau 3 năm. Điểm trung thực mình chấm 2 vì có hai lần anh ấy giấu chuyện vay tiền bạn bè.',
  ];
  for (const text of fine) {
    it(`không gắn cờ: ${text.slice(0, 40)}…`, () => {
      const result = checkText(text);
      assert.deepEqual(result.flags, []);
      assert.equal(result.verdict, 'ok');
      assert.equal(result.tone, 'can-bang');
    });
  }
});

describe('bị chặn', () => {
  const cases: Array<[string, FlagCode]> = [
    ['Đm thằng này nói dối suốt', 'tho-tuc'],
    ['nói chung là v.c.l luôn', 'tho-tuc'],
    ['đ.m nó chứ', 'tho-tuc'],
    ['Đúng là thằng chó, không còn gì để nói', 'miet-thi'],
    ['Con đĩ đó lừa cả tôi lẫn bạn tôi', 'miet-thi'],
    ['đồ khốn nạn mất dạy', 'miet-thi'],
    ['ngu như bò mà còn sĩ', 'miet-thi'],
    ['Người thì béo như lợn mà kén chọn', 'ky-thi'],
    ['đúng kiểu bọn Bắc Kỳ', 'ky-thi'],
    ['hoá ra là thằng bê đê', 'ky-thi'],
    ['Ai biết nhà nó ở đâu chỉ tôi với', 'de-doa'],
    ['Mọi người hãy tẩy chay nó đi', 'de-doa'],
    ['tao sẽ giết nó', 'de-doa'],
    ['Số của nó là 0912 345 678 nhé', 'thong-tin-ca-nhan'],
    ['liên hệ +84912345678', 'thong-tin-ca-nhan'],
    ['fb là minh.nguyen.99', 'thong-tin-ca-nhan'],
    ['vào facebook.com/minh99 mà xem', 'thong-tin-ca-nhan'],
    ['mail nó minh99@gmail.com', 'thong-tin-ca-nhan'],
    ['nhà ở số nhà 12 ngõ 45', 'thong-tin-ca-nhan'],
    ['đi xe biển 29A-123.45', 'thong-tin-ca-nhan'],
    ['nó còn giữ ảnh nóng của tôi', 'nhay-cam'],
  ];
  for (const [text, code] of cases) {
    it(`${code}: ${text}`, () => {
      const result = checkText(text);
      assert.equal(result.verdict, 'block');
      assert.ok(codes(text).includes(code), `thiếu cờ ${code}, có ${codes(text).join(',')}`);
    });
  }
});

describe('chờ admin duyệt', () => {
  const cases: Array<[string, FlagCode]> = [
    ['Anh ta lừa đảo tôi 50 triệu rồi cắt liên lạc', 'cao-buoc'],
    ['Có lần anh ấy đánh tôi trước mặt bạn bè', 'cao-buoc'],
    ['Nghe nói làm ở công ty Hoà Phát', 'thong-tin-ca-nhan'],
  ];
  for (const [text, code] of cases) {
    it(`${code}: ${text}`, () => {
      const result = checkText(text);
      assert.equal(result.verdict, 'review');
      assert.ok(codes(text).includes(code));
    });
  }
});

describe('giọng văn', () => {
  it('một câu nặng lời vẫn là cân bằng', () => {
    assert.equal(readTone('Nói chung nên tránh xa nếu bạn cần sự ổn định.').tone, 'can-bang');
  });

  it('vài dấu hiệu thì gay gắt, chỉ nhắc chứ không chặn', () => {
    const result = checkText('Giả tạo từ đầu đến cuối, phí cả thanh xuân của tôi cho người này.');
    assert.equal(result.tone, 'gay-gat');
    assert.equal(result.verdict, 'ok');
    assert.deepEqual(codes('Giả tạo từ đầu đến cuối, phí cả thanh xuân của tôi cho người này.'), ['qua-da']);
  });

  it('dồn dập thì quá đà và phải chờ duyệt', () => {
    const text =
      'LOẠI NGƯỜI TỒI TỆ NHẤT TÔI TỪNG GẶP!!! Giả tạo, vô dụng, ăn bám. Đừng ai dại mà yêu. Quả báo sẽ đến, tôi hận cả đời.';
    const result = checkText(text);
    assert.equal(result.tone, 'qua-da');
    assert.equal(result.verdict, 'review');
  });

  it('viết hoa toàn bài và nhiều chấm than được tính điểm', () => {
    assert.equal(readTone('ANH TA KHÔNG BAO GIỜ NGHE TÔI NÓI HẾT MỘT CÂU NÀO CẢ!!!!').points, 2);
  });
});

describe('mergeFlags', () => {
  it('gộp cờ trùng và giữ mức nặng hơn', () => {
    const merged = mergeFlags([
      { code: 'miet-thi', severity: 'review', excerpt: 'Đồ tồi', source: 'ai' },
      { code: 'miet-thi', severity: 'block', excerpt: 'đồ tồi', source: 'rule' },
      { code: 'cao-buoc', severity: 'review', excerpt: 'lừa đảo', source: 'rule' },
    ]);
    assert.equal(merged.length, 2);
    assert.equal(merged[0]!.severity, 'block');
  });
});
