import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GRID, PHOTO_HEX_LENGTH, isValidPhoto, photoCells, pixelsToHex } from '../src/lib/photo.ts';

test('pixelsToHex bỏ kênh alpha và cho đúng độ dài', () => {
  const rgba = new Uint8ClampedArray(GRID * GRID * 4);
  rgba.set([255, 0, 16, 255], 0);
  const hex = pixelsToHex(rgba);
  assert.equal(hex.length, PHOTO_HEX_LENGTH);
  assert.equal(hex.slice(0, 6), 'ff0010');
  assert.ok(isValidPhoto(hex));
});

test('isValidPhoto từ chối mọi thứ không phải lưới màu', () => {
  assert.equal(isValidPhoto(''), false);
  assert.equal(isValidPhoto(null), false);
  assert.equal(isValidPhoto('a'.repeat(PHOTO_HEX_LENGTH - 1)), false);
  assert.equal(isValidPhoto('a'.repeat(PHOTO_HEX_LENGTH + 6)), false);
  assert.equal(isValidPhoto('g'.repeat(PHOTO_HEX_LENGTH)), false);
  assert.equal(isValidPhoto('data:image/png;base64,' + 'a'.repeat(PHOTO_HEX_LENGTH - 22)), false);
});

test('photoCells trả đủ số ô màu', () => {
  const cells = photoCells('0a1b2c'.repeat(GRID * GRID));
  assert.equal(cells.length, GRID * GRID);
  assert.equal(cells[0], '#0a1b2c');
});
