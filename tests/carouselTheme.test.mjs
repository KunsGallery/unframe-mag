import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CAROUSEL_COLORS, DEFAULT_THEME, TITLE_SIZES, contrastRatio, extractPalette, normalizeTheme, themeColors,
} from '../src/lib/carouselTheme.js';

const HEX = /^#[0-9a-f]{6}$/;

test('preset colours are the UNFRAME key colour first, then 6 to 8 pastels', () => {
  assert.equal(CAROUSEL_COLORS[0].hex, '#004aad');
  const pastels = CAROUSEL_COLORS.slice(1);
  assert.ok(pastels.length >= 6 && pastels.length <= 8, `${pastels.length} pastels`);
  for (const { hex, label } of CAROUSEL_COLORS) { assert.match(hex, HEX); assert.ok(label); }
  assert.equal(new Set(CAROUSEL_COLORS.map((c) => c.hex)).size, CAROUSEL_COLORS.length);
  assert.equal(DEFAULT_THEME.color, '#004aad');
});

test('text on every preset and on any colour stays readable', () => {
  for (const { hex } of CAROUSEL_COLORS) {
    const { surface, ink, accent } = themeColors(hex);
    assert.equal(surface, hex);
    assert.ok(contrastRatio(ink, surface) >= 4.5, `${hex} ink`);
    assert.ok(contrastRatio(accent, '#f6f4ef') >= 4.5, `${hex} accent on paper`);
  }
  assert.equal(themeColors('#004aad').ink, '#ffffff');
  assert.equal(themeColors('#004aad').accent, '#004aad');
  assert.equal(themeColors('#f4cfd8').ink, '#111111');
  for (const hex of ['#ffff00', '#ff8800', '#00ffff', '#777777', '#ffffff', '#000000']) {
    const { surface, ink, accent } = themeColors(hex);
    assert.ok(contrastRatio(ink, surface) >= 4.5, `${hex} ink`);
    assert.ok(contrastRatio(accent, '#f6f4ef') >= 4.5, `${hex} accent`);
  }
});

test('normalizeTheme keeps valid colours and falls back to the key colour', () => {
  assert.deepEqual(normalizeTheme(null), { color: '#004aad', palette: [], titleSize: 'normal' });
  assert.deepEqual(normalizeTheme({ color: '#ABCDEF', palette: ['#112233', 'red', '#112233', '#445566'] }), { color: '#abcdef', palette: ['#112233', '#445566'], titleSize: 'normal' });
  assert.deepEqual(normalizeTheme({ color: 'blue' }).color, '#004aad');
  assert.equal(normalizeTheme({ palette: Array.from({ length: 9 }, (_, i) => `#00000${i}`) }).palette.length, 5);
});

function pixels(blocks) {
  const out = [];
  for (const [[r, g, b], count, alpha = 255] of blocks) for (let i = 0; i < count; i += 1) out.push(r, g, b, alpha);
  return new Uint8ClampedArray(out);
}
const distance = (hex, [r, g, b]) => {
  const n = parseInt(hex.slice(1), 16);
  return Math.hypot(((n >> 16) & 255) - r, ((n >> 8) & 255) - g, (n & 255) - b);
};

test('extractPalette finds the main colours of a poster, most used first', () => {
  const red = [220, 40, 50]; const cream = [245, 235, 210]; const navy = [20, 30, 90]; const green = [40, 150, 90];
  const palette = extractPalette(pixels([[cream, 5000], [red, 3000], [navy, 1500], [green, 500]]));
  assert.ok(palette.length >= 3 && palette.length <= 5, `${palette.length}`);
  for (const hex of palette) assert.match(hex, HEX);
  assert.ok(distance(palette[0], cream) < 20, palette[0]);
  for (const colour of [cream, red, navy, green]) assert.ok(palette.some((hex) => distance(hex, colour) < 20), `${colour}`);
});

test('extractPalette merges near-identical shades and ignores transparent pixels', () => {
  const palette = extractPalette(pixels([[[200, 60, 60], 2000], [[203, 62, 58], 2000], [[30, 30, 30], 1000], [[0, 200, 0], 4000, 0]]));
  assert.ok(palette.every((hex) => distance(hex, [0, 200, 0]) > 60), 'transparent green ignored');
  const reds = palette.filter((hex) => distance(hex, [201, 61, 59]) < 20);
  assert.equal(reds.length, 1);
});

test('extractPalette ignores specks and copes with plain or empty images', () => {
  const palette = extractPalette(pixels([[[250, 250, 250], 9990], [[255, 0, 0], 10]]));
  assert.ok(palette.every((hex) => distance(hex, [255, 0, 0]) > 60), 'a 0.1% speck is not a main colour');
  assert.equal(palette.length, 1);
  assert.deepEqual(extractPalette(new Uint8ClampedArray(0)), []);
  assert.ok(extractPalette(pixels([[[10, 20, 30], 1]])).length === 1);
});

test('the tint over a background photo keeps the original blue and follows other colours', () => {
  assert.equal(themeColors(null).overlay, 'rgba(0,51,125,.68)');
  assert.equal(themeColors('#004aad').overlay, 'rgba(0,51,125,.68)');
  assert.equal(themeColors('#1f3a78').overlay, 'rgba(31,58,120,.68)');
  assert.equal(themeColors('#f4cfd8').overlay, 'rgba(244,207,216,.82)');
});

test('the cover title size is small, normal or large and defaults to normal', () => {
  assert.deepEqual(Object.keys(TITLE_SIZES), ['small', 'normal', 'large']);
  assert.equal(normalizeTheme({ titleSize: 'large' }).titleSize, 'large');
  assert.equal(normalizeTheme({ titleSize: 'small' }).titleSize, 'small');
  assert.equal(normalizeTheme({ titleSize: 'huge' }).titleSize, 'normal');
  assert.equal(normalizeTheme({}).titleSize, 'normal');
});
