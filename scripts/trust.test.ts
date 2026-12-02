import { PLUS_WEIGHT } from '../src/lib/trust.ts';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { confidenceOf, reviewAverage, tierOf, trustScore, type Ratings, type ScoredReview } from '../src/lib/trust.ts';

const all = (value: number): Ratings => ({
  respect: value,
  honesty: value,
  loyalty: value,
  communication: value,
  breakup: value,
});
const review = (value: number, tone: ScoredReview['tone'] = 'can-bang'): ScoredReview => ({ ratings: all(value), tone });

describe('trustScore', () => {
  it('chưa có review thì chưa có điểm', () => {
    assert.deepEqual(trustScore([]), { score: null, count: 0, confidence: 'chua-co', criteria: null });
  });

  it('một review toàn 1 sao không kéo điểm về 0', () => {
    // (3*2 + 1) / 3 = 2,33 → (2,33 - 1) / 4 = 33
    assert.equal(trustScore([review(1)]).score, 33);
    // (3*2 + 5) / 3 = 3,67 → 67
    assert.equal(trustScore([review(5)]).score, 67);
  });

  it('càng nhiều review cùng chiều thì điểm càng tiến về giá trị thật', () => {
    const scores = [1, 3, 10, 40].map((n) => trustScore(Array.from({ length: n }, () => review(5))).score!);
    assert.deepEqual([...scores].sort((a, b) => a - b), scores);
    assert.ok(scores[3]! >= 95);
  });

  it('review giọng gay gắt nặng ký ít hơn review cân bằng', () => {
    const calm = trustScore([review(1), review(5)]).score!;
    const angry = trustScore([review(1, 'gay-gat'), review(5)]).score!;
    assert.ok(angry > calm);
  });

  it('trả trung bình từng tiêu chí', () => {
    const result = trustScore([
      { ratings: { ...all(4), honesty: 2 }, tone: 'can-bang' },
      { ratings: { ...all(4), honesty: 3 }, tone: 'can-bang' },
    ]);
    assert.equal(result.criteria?.honesty, 2.5);
    assert.equal(result.criteria?.respect, 4);
    assert.equal(result.count, 2);
  });

  it('điểm luôn nằm trong 0-100', () => {
    for (const value of [1, 2, 3, 4, 5]) {
      const score = trustScore(Array.from({ length: 200 }, () => review(value))).score!;
      assert.ok(score >= 0 && score <= 100);
    }
  });
});

describe('phụ trợ', () => {
  it('reviewAverage là trung bình 5 tiêu chí', () => {
    assert.equal(reviewAverage({ respect: 5, honesty: 4, loyalty: 3, communication: 2, breakup: 1 }), 3);
  });

  it('độ tin cậy tăng theo số review', () => {
    assert.deepEqual([0, 1, 2, 3, 5, 6, 50].map(confidenceOf), ['chua-co', 'thap', 'thap', 'vua', 'vua', 'cao', 'cao']);
  });

  it('xếp hạng theo ngưỡng điểm', () => {
    assert.equal(tierOf(null).label, 'Chưa có điểm');
    assert.equal(tierOf(85).label, 'Đáng tin cậy');
    assert.equal(tierOf(60).label, 'Khá ổn');
    assert.equal(tierOf(40).label, 'Cần cân nhắc');
    assert.equal(tierOf(39).label, 'Nhiều cảnh báo');
  });
});

it('review của tài khoản Plus kéo điểm mạnh hơn, nhưng không lấn át số đông', () => {
  const low = { respect: 1, honesty: 1, loyalty: 1, communication: 1, breakup: 1 };
  const high = { respect: 5, honesty: 5, loyalty: 5, communication: 5, breakup: 5 };
  const normal = trustScore([{ ratings: low, tone: 'can-bang' }]).score!;
  const plus = trustScore([{ ratings: low, tone: 'can-bang', plus: true }]).score!;
  assert.ok(plus < normal);
  assert.ok(PLUS_WEIGHT <= 1.5);
  // Một bài Plus 1 sao không thắng được hai bài thường 5 sao
  const mixed = trustScore([
    { ratings: low, tone: 'can-bang', plus: true },
    { ratings: high, tone: 'can-bang' },
    { ratings: high, tone: 'can-bang' },
  ]).score!;
  assert.ok(mixed > 50);
});
