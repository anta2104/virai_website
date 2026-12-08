import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { confidenceOf, reviewAverage, starsOf, tierOf, trustScore, type Ratings, type ScoredReview } from '../src/lib/trust.ts';

const all = (value: number): Ratings => ({
  teaching: value,
  commitment: value,
  fee: value,
  facility: value,
  support: value,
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
      { ratings: { ...all(4), commitment: 2 }, tone: 'can-bang' },
      { ratings: { ...all(4), commitment: 3 }, tone: 'can-bang' },
    ]);
    assert.equal(result.criteria?.commitment, 2.5);
    assert.equal(result.criteria?.teaching, 4);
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
    assert.equal(reviewAverage({ teaching: 5, commitment: 4, fee: 3, facility: 2, support: 1 }), 3);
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

describe('starsOf', () => {
  it('quy điểm 0-100 về thang 1-5 sao', () => {
    assert.equal(starsOf(null), null);
    assert.equal(starsOf(0), 1);
    assert.equal(starsOf(100), 5);
    assert.equal(starsOf(50), 3);
    assert.equal(starsOf(74), 4);
  });
});
