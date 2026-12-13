import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickAccent, themeVars } from '../js/theme.js';

const pixels = (...colors) => new Uint8ClampedArray(colors.flatMap(c => [...c, 255]));

test('pickAccent finds the coloured month number among dark background pixels', () => {
  const px = pixels(...Array(50).fill([10, 12, 20]), ...Array(50).fill([120, 200, 255]));
  assert.deepEqual(pickAccent(px), [120, 200, 255]);
});

test('pickAccent prefers saturated pixels over white highlights', () => {
  const px = pixels(...Array(80).fill([250, 250, 250]), ...Array(20).fill([255, 110, 100]));
  assert.deepEqual(pickAccent(px), [255, 110, 100]);
});

test('pickAccent falls back to soft blue when everything is dark', () => {
  assert.deepEqual(pickAccent(pixels(...Array(10).fill([5, 5, 5]))), [160, 180, 255]);
});

test('themeVars mixes the panel colour 12% accent into the dark base', () => {
  assert.deepEqual(themeVars([100, 200, 50]), {
    '--accent': 'rgb(100,200,50)',
    '--accent-soft': 'rgba(100,200,50,0.18)',
    '--panel': 'rgb(22,35,27)',
  });
});
