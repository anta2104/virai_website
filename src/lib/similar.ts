/**
 * Độ giống nhau giữa hai hồ sơ, 0-1. Dùng để hỏi người viết "có phải người này
 * không?" trước khi tạo hồ sơ mới, tránh một người bị tách thành nhiều hồ sơ.
 *
 * Trọng số: tên 45%, năm sinh 20%, quê 20%, trường 10%, nơi làm việc 15%. Trường
 * hoặc nơi làm việc để trống ở một trong hai bên thì coi là "không biết": bỏ
 * khỏi phép tính, chia lại trọng số.
 *
 * Module thuần, nhận các khoá đã chuẩn hoá (không dấu, chữ thường).
 */

export const SIMILAR_THRESHOLD = 0.8;

export interface Identity {
  nameKey: string;
  birthYear: number;
  hometownKey: string;
  schoolKey: string;
  workplaceKey?: string;
}

function levenshtein(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const current = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length]!;
}

export function nameSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const wordsA = a.split(' ');
  const wordsB = b.split(' ');
  // Tên gọi (từ cuối) là phần quan trọng nhất của tên người Việt
  if (wordsA.at(-1) === wordsB.at(-1)) {
    // Cùng họ, cùng tên, khác hoặc thiếu tên đệm: "Nguyễn Minh" ~ "Nguyễn Văn Minh"
    return wordsA[0] === wordsB[0] ? 0.85 : 0.5;
  }
  // Gõ nhầm một hai chữ
  const ratio = 1 - levenshtein(a, b) / Math.max(a.length, b.length);
  return ratio >= 0.85 ? ratio : 0;
}

function wordOverlap(a: string, b: string): number {
  if (a === b) return 1;
  const setA = new Set(a.split(' '));
  const setB = new Set(b.split(' '));
  let shared = 0;
  for (const word of setA) if (setB.has(word)) shared++;
  return shared / (setA.size + setB.size - shared);
}

export function similarity(a: Identity, b: Identity): number {
  let total = 0.45 * nameSimilarity(a.nameKey, b.nameKey);
  let weight = 0.45;

  const gap = Math.abs(a.birthYear - b.birthYear);
  total += 0.2 * (gap === 0 ? 1 : gap === 1 ? 0.5 : 0);
  weight += 0.2;

  total += 0.2 * (a.hometownKey === b.hometownKey ? 1 : 0);
  weight += 0.2;

  if (a.schoolKey && b.schoolKey) {
    total += 0.1 * wordOverlap(a.schoolKey, b.schoolKey);
    weight += 0.1;
  }
  if (a.workplaceKey && b.workplaceKey) {
    total += 0.15 * wordOverlap(a.workplaceKey, b.workplaceKey);
    weight += 0.15;
  }
  return total / weight;
}
