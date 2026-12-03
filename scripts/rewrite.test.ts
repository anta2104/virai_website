import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { moderateReview } from '../src/lib/moderation/index.ts';
import { checkText, shouldRewrite, type Flag } from '../src/lib/moderation/rules.ts';

const LIMITS = { contentMin: 80, contentMax: 3000, prosMax: 500 };

const DIRTY =
  'Quen nhau hai năm. Đúng là thằng chó, anh ấy nói dối chuyện tiền bạc ba lần và hay trễ hẹn mà không báo trước. Lúc chia tay thì nhắn một tin rồi chặn luôn.';
const CLEAN =
  'Quen nhau hai năm. Anh ấy nói dối chuyện tiền bạc ba lần và hay trễ hẹn mà không báo trước. Lúc chia tay thì nhắn một tin rồi chặn luôn.';

interface FakeOptions {
  /** Bản AI "viết lại" trả về; null = AI viết lại hỏng */
  rewrite: { diem_tot: string; trai_nghiem: string } | null;
}

/** AI giả: phân biệt lượt chấm và lượt viết lại bằng system prompt. */
function fakeAi(options: FakeOptions) {
  const calls = { check: 0, rewrite: 0 };
  const ai = {
    async run(_model: string, params: { messages: Array<{ role: string; content: string }> }) {
      const system = params.messages[0]!.content;
      if (system.includes('biên tập')) {
        calls.rewrite++;
        if (!options.rewrite) throw new Error('hết hạn mức');
        return { response: options.rewrite };
      }
      calls.check++;
      return { response: { tone: 'can-bang', issues: [] } };
    },
  };
  return { ai: ai as unknown as Ai, calls };
}

const flag = (code: Flag['code'], severity: Flag['severity']): Flag => ({ code, severity, excerpt: 'x', source: 'rule' });

describe('shouldRewrite', () => {
  it('viết lại khi có lời lẽ công kích', () => {
    assert.equal(shouldRewrite([flag('miet-thi', 'block')]), true);
    assert.equal(shouldRewrite([flag('tho-tuc', 'block'), flag('cao-buoc', 'review')]), true);
  });
  it('không viết lại khi kèm vi phạm nội dung mức chặn', () => {
    assert.equal(shouldRewrite([flag('miet-thi', 'block'), flag('thong-tin-ca-nhan', 'block')]), false);
    assert.equal(shouldRewrite([flag('tho-tuc', 'block'), flag('de-doa', 'block')]), false);
  });
  it('không viết lại khi không có lời lẽ công kích', () => {
    assert.equal(shouldRewrite([]), false);
    assert.equal(shouldRewrite([flag('qua-da', 'warn')]), false);
    assert.equal(shouldRewrite([flag('cao-buoc', 'review')]), false);
  });
});

describe('moderateReview', () => {
  it('bài mẫu bị bộ luật chặn vì miệt thị', () => {
    assert.equal(checkText(DIRTY).verdict, 'block');
    assert.equal(checkText(CLEAN).verdict, 'ok');
  });

  it('viết lại đoạn công kích, giữ bản gốc, đăng được', async () => {
    const { ai, calls } = fakeAi({ rewrite: { diem_tot: '', trai_nghiem: CLEAN } });
    const result = await moderateReview({ pros: '', content: DIRTY }, ai, LIMITS);
    assert.equal(result.text.content, CLEAN);
    assert.deepEqual(result.original, { pros: '', content: DIRTY });
    assert.equal(result.moderation.verdict, 'ok');
    assert.equal(result.moderation.aiChecked, true);
    assert.equal(calls.rewrite, 1);
  });

  it('bài sạch thì không gọi viết lại', async () => {
    const { ai, calls } = fakeAi({ rewrite: { diem_tot: '', trai_nghiem: CLEAN } });
    const result = await moderateReview({ pros: '', content: CLEAN }, ai, LIMITS);
    assert.equal(result.original, null);
    assert.equal(result.text.content, CLEAN);
    assert.equal(calls.rewrite, 0);
  });

  it('bản viết lại vẫn còn lời miệt thị thì giữ kết quả chặn của bản gốc', async () => {
    const { ai } = fakeAi({ rewrite: { diem_tot: '', trai_nghiem: DIRTY.replace('Đúng là', 'Quả là') } });
    const result = await moderateReview({ pros: '', content: DIRTY }, ai, LIMITS);
    assert.equal(result.original, null);
    assert.equal(result.text.content, DIRTY);
    assert.equal(result.moderation.verdict, 'block');
  });

  it('AI viết lại hỏng hoặc không có AI thì bài vẫn bị chặn', async () => {
    const broken = await moderateReview({ pros: '', content: DIRTY }, fakeAi({ rewrite: null }).ai, LIMITS);
    assert.equal(broken.original, null);
    assert.equal(broken.moderation.verdict, 'block');
    const none = await moderateReview({ pros: '', content: DIRTY }, undefined, LIMITS);
    assert.equal(none.original, null);
    assert.equal(none.moderation.verdict, 'block');
  });

  it('bỏ bản viết lại khi AI cắt quá tay hoặc viết thêm', async () => {
    const short = 'Anh ấy nói dối chuyện tiền bạc ba lần và hay trễ hẹn mà không báo trước, nói chung là vậy.'.slice(0, 82);
    const cut = await moderateReview({ pros: '', content: DIRTY + ' ' + CLEAN }, fakeAi({ rewrite: { diem_tot: '', trai_nghiem: short } }).ai, LIMITS);
    assert.equal(cut.original, null);
    const grown = await moderateReview(
      { pros: '', content: DIRTY },
      fakeAi({ rewrite: { diem_tot: '', trai_nghiem: `${CLEAN} ${CLEAN}` } }).ai,
      LIMITS,
    );
    assert.equal(grown.original, null);
  });

  it('không cho AI tự viết ra phần điểm tốt khi bản gốc để trống', async () => {
    const { ai } = fakeAi({ rewrite: { diem_tot: 'Anh ấy rất tốt bụng.', trai_nghiem: CLEAN } });
    const result = await moderateReview({ pros: '', content: DIRTY }, ai, LIMITS);
    assert.equal(result.text.pros, '');
    assert.equal(result.text.content, CLEAN);
  });
});
