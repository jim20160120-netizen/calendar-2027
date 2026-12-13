import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cellRect, daysInMonth } from '../js/layout.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('Jan 1 2027 (Friday) sits in column 6 of row 1 on desktop', () => {
  const r = cellRect(0, 1, 'desktop');
  near(r.left, (1808 + 5 * 107) / 2560 * 100);
  near(r.top, 609 / 1440 * 100);
  near(r.width, 107 / 2560 * 100);
  near(r.height, 92.6 / 1440 * 100);
});

test('May 31 2027 lands on the sixth row, second column, on mobile', () => {
  const r = cellRect(4, 31, 'mobile');
  near(r.left, (330 + 44) / 640 * 100);
  near(r.top, (863 + 5 * 38) / 1138 * 100);
});

test('daysInMonth knows February 2027 has 28 days', () => {
  assert.equal(daysInMonth(1), 28);
  assert.equal(daysInMonth(11), 31);
});
